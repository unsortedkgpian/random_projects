// Options page: edit settings + profile (stored directly), upload/parse resume, and drive the
// RAG sync (via the background worker). Imports profile helpers; messages the worker for actions.
import {
  loadSettings, saveSettings, loadProfile, saveProfile, loadResume,
} from '../lib/profile.js';
import { scheduleSync } from '../lib/rag/sync.js';

const $ = (id) => document.getElementById(id);
const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false })));

const SETTING_TEXT = ['geminiApiKey', 'geminiModel', 'embedModel', 'githubUsername', 'githubToken'];
const PROFILE_TEXT = [
  'firstName', 'lastName', 'email', 'phone', 'addressLine', 'city', 'state', 'postalCode',
  'country', 'linkedin', 'github', 'portfolio', 'website', 'currentTitle', 'currentCompany',
  'yearsExperience', 'workAuthorization', 'salaryExpectation', 'noticePeriod', 'pronouns',
  'summary', 'gender', 'race', 'veteranStatus', 'disabilityStatus',
];
const TRI = ['requireSponsorship', 'willRelocate'];

function triToVal(v) { return v === '' ? null : v === 'true'; }
function valToTri(v) { return v === true ? 'true' : v === false ? 'false' : ''; }

function setStatus(id, text, kind = '') {
  const el = $(id);
  el.textContent = text || '';
  el.className = `status${kind ? ` ${kind}` : ''}`;
}

// ---------- populate ----------
async function populate() {
  const s = await loadSettings();
  for (const k of SETTING_TEXT) $(`f-${k}`).value = s[k] || '';
  $('f-syncIntervalHours').value = s.syncIntervalHours;
  $('f-reviewSeconds').value = s.reviewSeconds;
  $('f-includeForks').checked = !!s.includeForks;
  $('f-autoSubmit').checked = !!s.autoSubmit;

  const p = await loadProfile();
  for (const k of PROFILE_TEXT) $(`f-${k}`).value = p[k] || '';
  for (const k of TRI) $(`f-${k}`).value = valToTri(p[k]);
  $('f-skills').value = (p.skills || []).join(', ');

  const resume = await loadResume();
  if (resume?.name) $('resumeName').textContent = `Current: ${resume.name} (${(resume.text || '').length.toLocaleString()} chars)`;

  $('globalStatus').textContent = s.geminiApiKey ? '' : 'Add your Gemini key →';
  await renderKB();
}

// ---------- save ----------
async function save() {
  const sPatch = {};
  for (const k of SETTING_TEXT) sPatch[k] = $(`f-${k}`).value.trim();
  sPatch.syncIntervalHours = Math.max(1, parseInt($('f-syncIntervalHours').value, 10) || 24);
  sPatch.reviewSeconds = Math.max(3, parseInt($('f-reviewSeconds').value, 10) || 5);
  sPatch.includeForks = $('f-includeForks').checked;
  sPatch.autoSubmit = $('f-autoSubmit').checked;
  await saveSettings(sPatch);

  const pPatch = {};
  for (const k of PROFILE_TEXT) pPatch[k] = $(`f-${k}`).value.trim();
  for (const k of TRI) pPatch[k] = triToVal($(`f-${k}`).value);
  pPatch.skills = $('f-skills').value.split(',').map((x) => x.trim()).filter(Boolean);
  await saveProfile(pPatch);

  await scheduleSync(); // apply any change to the sync interval
  setStatus('saveStatus', 'Saved ✓', 'ok');
  setTimeout(() => setStatus('saveStatus', ''), 2000);
  $('globalStatus').textContent = sPatch.geminiApiKey ? '' : 'Add your Gemini key →';
}

// ---------- resume upload ----------
function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function onResume(e) {
  const file = e.target.files[0];
  if (!file) return;
  $('resumeName').textContent = `Selected: ${file.name}`;
  setStatus('resumeStatus', 'Reading & extracting with Gemini…');
  try {
    const base64 = await readAsBase64(file);
    const isText = /text|markdown/.test(file.type) || /\.(txt|md)$/i.test(file.name);
    const text = isText ? await file.text() : undefined;
    const r = await send({ type: 'PARSE_RESUME', name: file.name, mimeType: file.type || 'application/octet-stream', base64, text });
    if (!r.ok) { setStatus('resumeStatus', r.error || 'Could not parse resume.', 'err'); return; }
    setStatus('resumeStatus', `Imported ✓ — ${r.text.length.toLocaleString()} chars. Click "Sync now" to index it.`, 'ok');
    $('resumeName').textContent = `Current: ${file.name} (${r.text.length.toLocaleString()} chars)`;
    // Pre-fill only empty profile fields, then persist.
    if (r.profile && Object.keys(r.profile).length) {
      for (const [k, v] of Object.entries(r.profile)) {
        if (k === 'skills') { if (!$('f-skills').value.trim()) $('f-skills').value = (v || []).join(', '); continue; }
        const el = $(`f-${k}`);
        if (el && !el.value.trim()) el.value = v;
      }
      await save();
      setStatus('resumeStatus', `Imported ✓ and pre-filled your profile. Review above, then Sync.`, 'ok');
    }
  } catch (err) {
    setStatus('resumeStatus', err.message, 'err');
  }
}

// ---------- knowledge base ----------
async function renderKB() {
  const st = await send({ type: 'GET_STATE' });
  if (!st || !st.ok) return;
  const excluded = new Set(st.excludedRepos || []);
  const ul = $('projects');
  const projects = st.projects || [];
  const last = st.lastSync ? new Date(st.lastSync).toLocaleString() : 'never';
  setStatus('syncStatus', `${st.indexedChunks || 0} chunks indexed · last sync ${last}`);
  if (!projects.length) {
    ul.innerHTML = '<li class="muted">Nothing indexed yet — add a GitHub username and Sync.</li>';
    return;
  }
  ul.innerHTML = '';
  for (const pr of projects) {
    const li = document.createElement('li');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !excluded.has(pr.repo);
    cb.title = 'Include in knowledge base';
    cb.onchange = async () => {
      await send({ type: 'SET_EXCLUDED', repo: pr.repo, excluded: !cb.checked });
      await send({ type: 'SYNC_NOW', force: false }); // prune/restore immediately
      renderKB();
    };
    const name = document.createElement('div');
    name.className = 'name';
    name.innerHTML = pr.url
      ? `<a href="${pr.url}" target="_blank" rel="noreferrer">${esc(pr.title)}</a>`
      : esc(pr.title);
    const badge = document.createElement('span');
    badge.className = `badge${pr.live ? ' live' : ''}`;
    badge.textContent = pr.live ? 'live' : `${pr.chunks}×`;
    li.append(cb, name, badge);
    ul.appendChild(li);
  }
}

async function runSyncUI(force) {
  const btn = force ? $('resyncBtn') : $('syncBtn');
  const label = btn.textContent;
  btn.disabled = true; $('syncBtn').disabled = true; $('resyncBtn').disabled = true;
  setStatus('syncStatus', 'Starting sync…');
  const r = await send({ type: 'SYNC_NOW', force });
  $('syncBtn').disabled = false; $('resyncBtn').disabled = false; btn.textContent = label;
  if (!r.ok) setStatus('syncStatus', r.error || 'Sync failed.', 'err');
  await renderKB();
}

async function clearIndex() {
  if (!confirm('Clear the entire knowledge base? You can re-sync afterwards.')) return;
  await send({ type: 'CLEAR_INDEX' });
  await renderKB();
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// progress messages from the worker during a sync
chrome.runtime.onMessage.addListener((m) => {
  if (m && m.type === 'SYNC_PROGRESS') setStatus('syncStatus', m.message);
});

// ---------- wire up ----------
$('saveBtn').onclick = save;
$('resumeFile').onchange = onResume;
$('syncBtn').onclick = () => runSyncUI(false);
$('resyncBtn').onclick = () => runSyncUI(true);
$('clearBtn').onclick = clearIndex;

populate();
