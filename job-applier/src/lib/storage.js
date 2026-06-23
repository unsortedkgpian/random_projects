// Thin wrappers around chrome.storage.local with canonical keys.
// Everything the extension persists (settings, profile, resume, app log, caches) lives here.

export const KEYS = {
  settings: 'settings',
  profile: 'profile',
  resume: 'resume',
  applications: 'applications', // array of {company,title,url,date,status}
  answerCache: 'answerCache',   // { questionHash: { answer, ts } }
  syncMeta: 'syncMeta',         // { lastSync, repoEtag, repos: { name: {pushed_at, hash} } }
};

export async function get(key, fallback = null) {
  const r = await chrome.storage.local.get(key);
  return key in r ? r[key] : fallback;
}

export async function set(key, value) {
  await chrome.storage.local.set({ [key]: value });
  return value;
}

export async function getMany(keys) {
  return chrome.storage.local.get(keys);
}

export async function update(key, fn, fallback = null) {
  const cur = await get(key, fallback);
  const next = fn(cur);
  await set(key, next);
  return next;
}

export async function remove(key) {
  await chrome.storage.local.remove(key);
}
