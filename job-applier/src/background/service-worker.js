// Background service worker (ES module): the message hub.
// - ANSWER_QUESTION : RAG-retrieve + Gemini-generate a tailored answer / cover letter
// - PARSE_RESUME    : extract text + profile fields from an uploaded resume
// - SYNC_NOW        : refresh the RAG index (broadcasts SYNC_PROGRESS)
// - GET_STATE       : snapshot for the popup/options UI
// - JOB_DETECTED    : notification + badge when a content script finds an application form
// - LOG_APPLICATION : append to the application log
import { generateText, extractFromFile } from '../lib/gemini.js';
import {
  loadSettings, loadProfile, loadResume, saveResume, profileToText,
} from '../lib/profile.js';
import { get, set, KEYS } from '../lib/storage.js';
import { retrieve, buildContext } from '../lib/rag/retrieve.js';
import { hashString } from '../lib/rag/chunk.js';
import * as store from '../lib/rag/vectorstore.js';
import { runSync, scheduleSync, handleAlarm } from '../lib/rag/sync.js';

// ---------- lifecycle ----------
chrome.runtime.onInstalled.addListener((details) => {
  scheduleSync().catch(() => {});
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => scheduleSync().catch(() => {}));
chrome.alarms.onAlarm.addListener(handleAlarm);
chrome.notifications.onClicked.addListener((id) => chrome.notifications.clear(id));

// ---------- helpers ----------
function extractJson(s) {
  if (!s) return null;
  let t = s.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch { return null; }
}

// ---------- handlers ----------
async function generateAnswer({ question, job = {}, kind = 'answer', maxLength = 0 }) {
  if (!question) return { ok: false, error: 'No question provided' };
  const settings = await loadSettings();
  if (!settings.geminiApiKey) return { ok: false, error: 'Set your Gemini API key in Options.' };
  const profile = await loadProfile();
  const resume = await loadResume();

  const cacheKey = hashString(`${kind}|${job.company || ''}|${job.title || ''}|${question}`);
  const cache = await get(KEYS.answerCache, {});
  if (cache[cacheKey]) return { ok: true, answer: cache[cacheKey].answer, cached: true };

  const query = [job.title, job.company, (job.description || '').slice(0, 600), question]
    .filter(Boolean).join('\n');
  let context = '';
  try {
    const hits = await retrieve({
      apiKey: settings.geminiApiKey, embedModel: settings.embedModel, query, k: 6,
    });
    context = buildContext(hits);
  } catch (e) {
    console.warn('[JobApplier] retrieval skipped:', e.message);
  }

  const isCover = kind === 'coverletter' || /cover letter/i.test(question);
  const lengthHint = isCover
    ? 'Write 150-220 words in 2-3 short paragraphs.'
    : maxLength > 0
      ? `Keep it under ${Math.max(40, Math.floor(maxLength * 0.85))} characters.`
      : 'Keep it to 2-5 sentences.';

  const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'the candidate';
  const system = [
    `You are helping ${name} apply for a job.`,
    'Write in the first person. Be specific, concrete and truthful.',
    'Only use facts found in the candidate profile, resume and projects provided — never invent employers, dates, or technologies.',
    'When the question is about experience or projects, cite the most relevant real GitHub project(s) by name.',
    'Output plain text only: no markdown, no headings, and no preamble such as "Sure" or "Here is".',
  ].join(' ');

  const prompt = [
    `JOB: ${job.title || 'role'}${job.company ? ` at ${job.company}` : ''}`,
    job.description ? `JOB DESCRIPTION (excerpt):\n${job.description.slice(0, 1500)}` : '',
    `\nCANDIDATE PROFILE:\n${profileToText(profile, resume)}`,
    context ? `\nMOST RELEVANT PROJECTS / RESUME SNIPPETS (retrieved):\n${context}` : '',
    `\nQUESTION TO ANSWER:\n${question}`,
    `\nINSTRUCTIONS: ${lengthHint} Answer as the candidate.`,
  ].filter(Boolean).join('\n');

  const answer = await generateText({
    apiKey: settings.geminiApiKey, model: settings.geminiModel,
    system, prompt, temperature: isCover ? 0.7 : 0.5,
    maxOutputTokens: isCover ? 700 : 400,
  });

  cache[cacheKey] = { answer, ts: Date.now() };
  await set(KEYS.answerCache, cache);
  return { ok: true, answer };
}

async function parseResume({ name, mimeType, base64, text }) {
  const settings = await loadSettings();
  if (!settings.geminiApiKey) return { ok: false, error: 'Set your Gemini API key in Options.' };
  const instruction =
    'Read this resume and return ONLY a minified JSON object (no code fences) with keys: '
    + 'text (full extracted plain text of the resume), firstName, lastName, email, phone, city, '
    + 'state, country, currentTitle, currentCompany, yearsExperience, skills (array of strings, max 25), '
    + 'summary (a 2-3 sentence professional summary). Use "" or [] when unknown.';

  const isBinary = /pdf|image|officedocument|msword/i.test(mimeType || '');
  let raw;
  try {
    if (!isBinary && text) {
      raw = await generateText({
        apiKey: settings.geminiApiKey, model: settings.geminiModel,
        temperature: 0.1, maxOutputTokens: 4096,
        prompt: `${instruction}\n\nRESUME:\n${text}`,
      });
    } else {
      raw = await extractFromFile({
        apiKey: settings.geminiApiKey, model: settings.geminiModel, base64, mimeType, instruction,
      });
    }
  } catch (e) {
    return { ok: false, error: e.message };
  }

  const parsed = extractJson(raw) || {};
  const resumeText = (parsed.text || text || raw || '').trim();
  await saveResume({ name, mimeType, dataBase64: base64, text: resumeText });

  const patch = {};
  for (const k of ['firstName', 'lastName', 'email', 'phone', 'city', 'state', 'country',
    'currentTitle', 'currentCompany', 'yearsExperience', 'summary']) {
    if (parsed[k]) patch[k] = parsed[k];
  }
  if (Array.isArray(parsed.skills) && parsed.skills.length) patch.skills = parsed.skills;
  return { ok: true, text: resumeText, profile: patch };
}

async function doSync({ force = false }) {
  try {
    const result = await runSync({
      force,
      onProgress: (p) => { chrome.runtime.sendMessage({ type: 'SYNC_PROGRESS', ...p }).catch(() => {}); },
    });
    return { ok: true, ...result };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function getState() {
  const settings = await loadSettings();
  const profile = await loadProfile();
  const resume = await loadResume();
  const meta = await get(KEYS.syncMeta, {});
  const apps = await get(KEYS.applications, []);
  let projects = [];
  let chunks = 0;
  try { projects = await store.listProjects(); chunks = await store.count(); } catch { /* db not ready */ }
  return {
    ok: true,
    configured: !!settings.geminiApiKey,
    hasGithub: !!settings.githubUsername,
    hasResume: !!resume?.text,
    hasProfile: !!(profile.firstName || profile.email),
    autoSubmit: settings.autoSubmit,
    reviewSeconds: settings.reviewSeconds,
    lastSync: meta.lastSync || null,
    excludedRepos: meta.excludedRepos || [],
    indexedChunks: chunks,
    projects,
    applications: apps.slice(-15).reverse(),
  };
}

async function setExcluded({ repo, excluded }) {
  const meta = await get(KEYS.syncMeta, {});
  const ex = new Set(meta.excludedRepos || []);
  if (excluded) ex.add(repo); else ex.delete(repo);
  meta.excludedRepos = [...ex];
  await set(KEYS.syncMeta, meta);
  return { ok: true };
}

async function clearIndex() {
  await store.clearAll();
  const meta = await get(KEYS.syncMeta, {});
  meta.repos = {};
  meta.resumeHash = null;
  await set(KEYS.syncMeta, meta);
  return { ok: true };
}

async function logApplication({ job = {} }) {
  const apps = await get(KEYS.applications, []);
  apps.push({
    company: job.company || '', title: job.title || '', url: job.url || '',
    date: new Date().toISOString(), status: 'applied',
  });
  await set(KEYS.applications, apps);
  return { ok: true };
}

function notifyDetected({ job = {} }, sender) {
  chrome.notifications.create(`ja-${Date.now()}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: 'Job application detected',
    message: `${job.title || 'A role'}${job.company ? ` at ${job.company}` : ''} — open the page and click “Apply”.`,
    priority: 1,
  });
  const tabId = sender?.tab?.id;
  if (tabId != null) {
    chrome.action.setBadgeBackgroundColor({ color: '#4f46e5', tabId });
    chrome.action.setBadgeText({ text: '•', tabId });
  }
  return { ok: true };
}

// ---------- dispatch ----------
async function dispatch(msg, sender) {
  switch (msg?.type) {
    case 'ANSWER_QUESTION': return generateAnswer(msg);
    case 'PARSE_RESUME': return parseResume(msg);
    case 'SYNC_NOW': return doSync(msg);
    case 'GET_STATE': return getState();
    case 'GET_PROJECTS': return { ok: true, projects: await store.listProjects().catch(() => []) };
    case 'SET_EXCLUDED': return setExcluded(msg);
    case 'CLEAR_INDEX': return clearIndex();
    case 'LOG_APPLICATION': return logApplication(msg);
    case 'JOB_DETECTED': return notifyDetected(msg, sender);
    default: return { ok: false, error: `Unknown message type: ${msg?.type}` };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  dispatch(msg, sender)
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: e.message }));
  return true; // keep the channel open for the async response
});
