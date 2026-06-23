// Shared namespace for the content-script bundle. Content scripts in the same isolated world
// share global scope but NOT top-level lexical bindings, so everything hangs off globalThis.JA.
(() => {
  globalThis.JA = globalThis.JA || {};
  if (!JA.log) {
    JA.log = (...a) => console.debug('%c[JobApplier]', 'color:#6366f1', ...a);
    JA.warn = (...a) => console.warn('[JobApplier]', ...a);
  }
  JA.adapters = JA.adapters || {};

  // Ask the background worker for something (returns a Promise of the response).
  JA.send = (message) => new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (resp) => {
        if (chrome.runtime.lastError) {
          JA.warn('sendMessage error:', chrome.runtime.lastError.message);
          resolve({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          resolve(resp || { ok: false, error: 'no response' });
        }
      });
    } catch (e) {
      resolve({ ok: false, error: e.message });
    }
  });

  // Read profile/resume/settings straight from storage (content scripts have access).
  JA.getStored = (keys) => new Promise((resolve) => {
    chrome.storage.local.get(keys, (r) => resolve(r || {}));
  });
})();
