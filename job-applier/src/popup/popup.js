// Popup: shows setup status, the current tab's detected application, KB stats, and recent apps.
const $ = (id) => document.getElementById(id);

const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false })));
const tabSend = (tabId, msg) => new Promise((res) => {
  chrome.tabs.sendMessage(tabId, msg, (r) => res(chrome.runtime.lastError ? null : r));
});

// Content bundle, in the same order as manifest.json — injected on demand for non-ATS sites.
const CONTENT_FILES = [
  'src/content/namespace.js', 'src/content/fieldmap.js',
  'src/content/adapters/generic.js', 'src/content/adapters/greenhouse.js',
  'src/content/adapters/lever.js', 'src/content/adapters/ashby.js',
  'src/content/ui/banner.js', 'src/content/autofill.js', 'src/content/detector.js',
];

// Make sure the content scripts are present on this tab (auto-injected only on known ATS domains;
// activeTab lets us inject anywhere else when the user explicitly clicks).
async function ensureContent(tab) {
  if (await tabSend(tab.id, { type: 'GET_DETECTION' })) return true;
  if (!/^https?:/.test(tab.url || '')) return false;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: CONTENT_FILES });
    return true;
  } catch (e) {
    return false;
  }
}

function relTime(ts) {
  if (!ts) return 'never';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function renderApps(apps) {
  const ul = $('appsList');
  if (!apps || !apps.length) { ul.innerHTML = '<li class="muted">None yet.</li>'; return; }
  ul.innerHTML = '';
  for (const a of apps) {
    const li = document.createElement('li');
    const when = new Date(a.date).toLocaleDateString();
    li.innerHTML = `<div class="t">${esc(a.title || 'Role')}</div>`
      + `<div class="m">${esc(a.company || '')} · ${when}</div>`;
    ul.appendChild(li);
  }
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

async function refreshState() {
  const st = await send({ type: 'GET_STATE' });
  if (!st || !st.ok) return;
  const ready = st.configured && (st.hasGithub || st.hasResume);
  $('statusDot').classList.toggle('ok', !!ready);
  $('setupBox').classList.toggle('hide', !!st.configured);
  if (!st.configured) {
    $('setupMsg').textContent = 'Add your Gemini API key to start. GitHub + resume power the tailored answers.';
  }
  $('sProjects').textContent = (st.projects || []).length;
  $('sChunks').textContent = st.indexedChunks ?? 0;
  $('sSync').textContent = relTime(st.lastSync);
  renderApps(st.applications);
}

async function refreshDetection() {
  const tab = await getActiveTab();
  if (!tab || !tab.id) return;
  const r = await tabSend(tab.id, { type: 'GET_DETECTION' });
  const job = r && r.ok ? r.job : null;
  if (job) {
    $('detected').classList.remove('hide');
    $('notDetected').classList.add('hide');
    $('dTitle').textContent = job.title || 'Application form';
    $('dCo').textContent = job.company || '';
  } else {
    $('detected').classList.add('hide');
    $('notDetected').classList.remove('hide');
  }
}

async function applyNow() {
  const tab = await getActiveTab();
  if (!tab) return;
  await ensureContent(tab);
  const r = await tabSend(tab.id, { type: 'TRIGGER_APPLY' });
  if (r && r.ok) window.close();
  else $('dCo').textContent = (r && r.error) || 'Could not start on this page.';
}

async function scan() {
  const tab = await getActiveTab();
  if (!tab) return;
  const injected = await ensureContent(tab);
  if (!injected) { $('notDetected').querySelector('p').textContent = 'Cannot scan this page (browser/internal page).'; return; }
  await tabSend(tab.id, { type: 'SCAN' });
  setTimeout(refreshDetection, 500);
}

async function syncNow() {
  const btn = $('syncBtn');
  btn.disabled = true; btn.textContent = 'Syncing…';
  const r = await send({ type: 'SYNC_NOW', force: false });
  btn.disabled = false; btn.textContent = 'Sync now';
  if (r && !r.ok && r.error) { btn.textContent = 'Sync failed'; setTimeout(() => (btn.textContent = 'Sync now'), 2500); }
  refreshState();
}

$('applyBtn').onclick = applyNow;
$('scanBtn').onclick = scan;
$('scanBtn2').onclick = scan;
$('syncBtn').onclick = syncNow;
$('openOptions').onclick = () => chrome.runtime.openOptionsPage();
$('openOptions2').onclick = () => chrome.runtime.openOptionsPage();

refreshState();
refreshDetection();
