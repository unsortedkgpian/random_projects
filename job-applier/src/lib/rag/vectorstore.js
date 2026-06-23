// IndexedDB-backed vector store. Corpus is small (tens of repos), so similarity search just
// loads all records and ranks by cosine in JS — no external vector DB needed.
//
// Record shape:
// { id, source:'github'|'resume', repo, title, url, repoUrl, live, pushedAt, section, text, vector:[...] }

const DB_NAME = 'job-applier-rag';
const STORE = 'vectors';
const VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const os = db.createObjectStore(STORE, { keyPath: 'id' });
        os.createIndex('source', 'source', { unique: false });
        os.createIndex('repo', 'repo', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putRecords(records) {
  if (!records?.length) return;
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const os = t.objectStore(STORE);
      for (const r of records) os.put(r);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export async function getAll() {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function deleteWhere(pred) {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const req = t.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (cur) { if (pred(cur.value)) cur.delete(); cur.continue(); }
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const deleteByRepo = (repo) => deleteWhere((v) => v.repo === repo);
export const deleteBySource = (source) => deleteWhere((v) => v.source === source);

export async function clearAll() {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).clear();
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

function dot(a, b) {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}
function norm(a) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  return Math.sqrt(s) || 1;
}

export async function search(queryVector, k = 6, filter = null) {
  const all = await getAll();
  const qn = norm(queryVector);
  const scored = [];
  for (const rec of all) {
    if (filter && !filter(rec)) continue;
    if (!rec.vector?.length) continue;
    scored.push({ ...rec, score: dot(queryVector, rec.vector) / (qn * norm(rec.vector)) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}

export async function listProjects() {
  const all = await getAll();
  const byRepo = new Map();
  for (const r of all) {
    if (r.source !== 'github' || !r.repo) continue;
    if (!byRepo.has(r.repo)) {
      byRepo.set(r.repo, {
        repo: r.repo, title: r.title || r.repo, url: r.url,
        live: !!r.live, pushedAt: r.pushedAt, chunks: 0,
      });
    }
    byRepo.get(r.repo).chunks++;
  }
  return [...byRepo.values()].sort((a, b) => String(b.pushedAt || '').localeCompare(String(a.pushedAt || '')));
}

export async function count() {
  return (await getAll()).length;
}
