// In-page "Apply?" card. Rendered in a shadow root so page CSS can't touch it.
(() => {
  const HOST_ID = 'ja-banner-host';
  let host = null;
  let root = null;
  let els = {};
  let timer = null;

  function ensure() {
    if (host && document.documentElement.contains(host)) return;
    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;bottom:18px;right:18px;';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .card{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;width:320px;background:#fff;
          color:#111827;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.20);overflow:hidden}
        .hd{display:flex;align-items:center;gap:8px;padding:11px 14px;background:#4f46e5;color:#fff}
        .hd b{font-size:13px;font-weight:600;flex:1}
        .x{cursor:pointer;opacity:.85;font-size:18px;line-height:1;user-select:none}
        .x:hover{opacity:1}
        .bd{padding:12px 14px;font-size:13px;line-height:1.45}
        .ttl{font-weight:600;margin-bottom:2px}
        .co{color:#6b7280;font-size:12px}
        .st{margin-top:8px;color:#374151;white-space:pre-wrap;min-height:18px}
        .row{display:flex;gap:8px;margin-top:12px}
        button{font:inherit;font-size:13px;font-weight:600;border-radius:9px;padding:8px 12px;cursor:pointer;border:1px solid transparent}
        .primary{background:#4f46e5;color:#fff;flex:1}.primary:hover{background:#4338ca}
        .ghost{background:#f3f4f6;color:#374151}.ghost:hover{background:#e5e7eb}
      </style>
      <div class="card">
        <div class="hd"><b>AI Job Applier</b><span class="x" id="x">×</span></div>
        <div class="bd">
          <div class="ttl" id="ttl"></div>
          <div class="co" id="co"></div>
          <div class="st" id="st"></div>
          <div class="row" id="row"></div>
        </div>
      </div>`;
    (document.body || document.documentElement).appendChild(host);
    els = {
      ttl: root.getElementById('ttl'),
      co: root.getElementById('co'),
      st: root.getElementById('st'),
      row: root.getElementById('row'),
    };
    root.getElementById('x').onclick = () => JA.banner.close();
  }

  function buttons(defs) {
    els.row.innerHTML = '';
    for (const d of defs) {
      const b = document.createElement('button');
      b.textContent = d.label;
      b.className = d.kind === 'primary' ? 'primary' : 'ghost';
      b.onclick = d.onClick;
      els.row.appendChild(b);
    }
  }

  function clearTimer() { if (timer) { clearInterval(timer); timer = null; } }

  JA.banner = {
    prompt(job, { onApply, onDismiss }) {
      ensure();
      els.ttl.textContent = job.title || 'Job application detected';
      els.co.textContent = job.company || '';
      els.st.textContent = 'Auto-fill this application from your profile + GitHub projects?';
      buttons([
        { label: 'Apply', kind: 'primary', onClick: onApply },
        { label: 'Dismiss', kind: 'ghost', onClick: () => { onDismiss && onDismiss(); JA.banner.close(); } },
      ]);
    },
    status(text) { ensure(); clearTimer(); els.st.textContent = text; els.row.innerHTML = ''; },
    countdown(seconds, { onSubmitNow, onCancel }) {
      ensure();
      clearTimer();
      let n = seconds;
      const tick = () => { els.st.textContent = `Review the filled form — submitting in ${n}s…`; };
      tick();
      buttons([
        { label: 'Submit now', kind: 'primary', onClick: () => { clearTimer(); onSubmitNow(); } },
        { label: 'Cancel', kind: 'ghost', onClick: () => { clearTimer(); onCancel(); } },
      ]);
      timer = setInterval(() => {
        n -= 1;
        if (n <= 0) { clearTimer(); onSubmitNow(); return; }
        tick();
      }, 1000);
    },
    done(text) {
      ensure();
      clearTimer();
      els.st.textContent = text;
      buttons([{ label: 'Close', kind: 'ghost', onClick: () => JA.banner.close() }]);
    },
    close() {
      clearTimer();
      if (host && host.parentNode) host.parentNode.removeChild(host);
      host = null;
    },
  };
})();
