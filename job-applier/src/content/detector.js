// Detection entry point: pick an adapter, and when there's a real application form, notify +
// show the Apply banner. Re-runs on SPA DOM/URL changes. Also answers popup triggers.
(() => {
  if (JA.__started) return; // guard against double-injection
  JA.__started = true;

  const adapters = () => [
    JA.adapters.greenhouse, JA.adapters.lever, JA.adapters.ashby, JA.adapters.generic,
  ].filter(Boolean);

  let lastKey = '';
  let dismissedKey = '';

  function pickAdapter() {
    for (const a of adapters()) {
      try { if (a.matches()) return a; } catch { /* ignore adapter errors */ }
    }
    return null;
  }

  function detect() {
    const adapter = pickAdapter();
    if (!adapter) return;
    if (!adapter.getForm()) return; // only prompt when there's actually a form to fill

    let job;
    try { job = adapter.getJob(); } catch { job = {}; }
    job.url = location.href;

    const key = `${location.href}::${job.title || ''}`;
    if (key === lastKey || key === dismissedKey) return;
    lastKey = key;
    JA.current = { adapter, job };
    JA.log('detected application via', adapter.name, '—', job.title || '(untitled)');

    JA.send({ type: 'JOB_DETECTED', job });
    JA.banner.prompt(job, {
      onApply: () => JA.autofill.run(adapter, job),
      onDismiss: () => { dismissedKey = key; },
    });
  }

  function debounce(fn, ms) {
    let t;
    return () => { clearTimeout(t); t = setTimeout(fn, ms); };
  }
  const debounced = debounce(detect, 800);

  // Initial pass + observe SPA mutations.
  detect();
  try {
    new MutationObserver(debounced).observe(document.documentElement, { childList: true, subtree: true });
  } catch { /* document not ready */ }

  // Catch SPA route changes that don't mutate much.
  let href = location.href;
  setInterval(() => {
    if (location.href !== href) { href = location.href; lastKey = ''; debounced(); }
  }, 1200);

  // Popup / external triggers.
  chrome.runtime.onMessage.addListener((msg, _sender, send) => {
    if (msg && msg.type === 'GET_DETECTION') {
      send({ ok: true, job: JA.current ? JA.current.job : null });
      return true;
    }
    if (msg && msg.type === 'TRIGGER_APPLY') {
      if (JA.current) {
        JA.autofill.run(JA.current.adapter, JA.current.job);
        send({ ok: true });
      } else {
        const a = pickAdapter();
        if (a && a.getForm()) {
          const job = a.getJob(); job.url = location.href;
          JA.current = { adapter: a, job };
          JA.autofill.run(a, job);
          send({ ok: true });
        } else {
          send({ ok: false, error: 'No application form found on this page.' });
        }
      }
      return true;
    }
    if (msg && msg.type === 'SCAN') {
      lastKey = ''; dismissedKey = '';
      detect();
      send({ ok: true, job: JA.current ? JA.current.job : null });
      return true;
    }
    return false;
  });
})();
