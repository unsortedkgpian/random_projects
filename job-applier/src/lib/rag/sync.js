// Sync orchestration: refresh the RAG index from GitHub + resume, re-embedding only what
// changed (per repo `pushed_at` / resume hash), and schedule a periodic background sync.
import { loadSettings, loadResume } from '../profile.js';
import { get, set, KEYS } from '../storage.js';
import { fetchRepos, fetchReadme, repoSummaryText } from './ingest-github.js';
import { resumeToDocs } from './ingest-resume.js';
import { chunkText, hashString } from './chunk.js';
import { embedDocuments } from './embed.js';
import * as store from './vectorstore.js';

export const ALARM = 'rag-sync';

function repoToDocs(repo, readme) {
  const base = {
    source: 'github', repo: repo.name, title: repo.name,
    url: repo.homepage || repo.html_url, repoUrl: repo.html_url,
    live: !!repo.homepage, pushedAt: repo.pushed_at,
  };
  const docs = [{ ...base, id: `gh:${repo.name}:summary`, section: 'summary', text: repoSummaryText(repo) }];
  chunkText(readme, { maxChars: 1100, overlap: 120 }).forEach((text, i) => {
    docs.push({ ...base, id: `gh:${repo.name}:r${i}`, section: `readme#${i}`, text: `Project ${repo.name} — README:\n${text}` });
  });
  return docs;
}

export async function runSync({ force = false, onProgress = () => {} } = {}) {
  const settings = await loadSettings();
  if (!settings.geminiApiKey) throw new Error('Set your Gemini API key in Options first.');
  const resume0 = await loadResume();
  if (!settings.githubUsername && !resume0?.text) {
    throw new Error('Add a GitHub username and/or a resume in Options first.');
  }

  const meta = await get(KEYS.syncMeta, {});
  meta.repos = meta.repos || {};
  const excluded = new Set(meta.excludedRepos || []);
  let changed = 0;

  // ---- GitHub ----
  if (settings.githubUsername) {
    onProgress({ phase: 'github', message: 'Fetching repositories…' });
    const repos = await fetchRepos({
      username: settings.githubUsername,
      token: settings.githubToken,
      includeForks: settings.includeForks,
    });
    const seen = new Set();
    for (const repo of repos) {
      seen.add(repo.name);
      if (excluded.has(repo.name)) continue;
      const prev = meta.repos[repo.name];
      if (!force && prev && prev.pushed_at === repo.pushed_at) continue; // unchanged → skip re-embed
      onProgress({ phase: 'github', message: `Indexing ${repo.name}…` });
      const readme = await fetchReadme({ owner: repo.owner.login, repo: repo.name, token: settings.githubToken });
      const records = await embedDocuments({
        apiKey: settings.geminiApiKey, model: settings.embedModel, docs: repoToDocs(repo, readme),
      });
      await store.deleteByRepo(repo.name);
      await store.putRecords(records);
      meta.repos[repo.name] = { pushed_at: repo.pushed_at, hash: hashString(readme) };
      changed++;
    }
    // Drop repos that disappeared or were excluded since last sync.
    for (const name of Object.keys(meta.repos)) {
      if (!seen.has(name) || excluded.has(name)) {
        await store.deleteByRepo(name);
        delete meta.repos[name];
      }
    }
  }

  // ---- Resume ----
  const resume = await loadResume();
  if (resume?.text) {
    const h = hashString(resume.text);
    if (force || h !== meta.resumeHash) {
      onProgress({ phase: 'resume', message: 'Indexing resume…' });
      const records = await embedDocuments({
        apiKey: settings.geminiApiKey, model: settings.embedModel, docs: resumeToDocs(resume),
      });
      await store.deleteBySource('resume');
      await store.putRecords(records);
      meta.resumeHash = h;
      changed++;
    }
  } else if (meta.resumeHash) {
    await store.deleteBySource('resume');
    meta.resumeHash = null;
  }

  meta.lastSync = Date.now();
  await set(KEYS.syncMeta, meta);
  const total = await store.count();
  onProgress({ phase: 'done', message: `Done — ${changed} item(s) updated, ${total} chunks indexed.` });
  return { changed, total, lastSync: meta.lastSync };
}

export async function scheduleSync() {
  const settings = await loadSettings();
  const minutes = Math.max(60, (settings.syncIntervalHours || 24) * 60);
  chrome.alarms.create(ALARM, { periodInMinutes: minutes, delayInMinutes: minutes });
}

export function handleAlarm(alarm) {
  if (alarm.name !== ALARM) return;
  runSync({ force: false }).catch((e) => console.warn('[JobApplier] scheduled sync failed:', e.message));
}
