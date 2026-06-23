// Shared DOM helpers (JA.dom) + the generic, site-agnostic adapter used as a fallback.
(() => {
  JA.dom = {
    isVisible(el) {
      if (!el) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    },
    text(el) { return (el?.textContent || '').replace(/\s+/g, ' ').trim(); },
    q(sel, root = document) { try { return root.querySelector(sel); } catch { return null; } },
    qa(sel, root = document) { try { return Array.from(root.querySelectorAll(sel)); } catch { return []; } },

    // Best-effort human label / question text for a field.
    labelFor(input) {
      const lb = input.getAttribute('aria-labelledby');
      if (lb) {
        const parts = lb.split(/\s+/).map((id) => JA.dom.text(document.getElementById(id))).filter(Boolean);
        if (parts.length) return parts.join(' ');
      }
      const al = input.getAttribute('aria-label');
      if (al) return al.trim();
      if (input.id) {
        const l = JA.dom.q(`label[for="${CSS.escape(input.id)}"]`);
        if (l) return JA.dom.text(l);
      }
      const wrap = input.closest('label');
      if (wrap) return JA.dom.text(wrap);
      const container = input.closest('.field, .form-field, [class*="field"], [class*="question"], fieldset, .application-question, li, p, div');
      if (container) {
        const lab = container.querySelector('label, legend, .label, [class*="label"]');
        if (lab && !lab.contains(input)) {
          const t = JA.dom.text(lab);
          if (t) return t;
        }
      }
      return input.getAttribute('placeholder') || input.getAttribute('name') || '';
    },

    fillableFields(root = document) {
      return JA.dom.qa('input, select, textarea', root).filter((el) => {
        if (!JA.dom.isVisible(el)) return false;
        if (el.disabled || el.readOnly) return false;
        const type = (el.getAttribute('type') || '').toLowerCase();
        return !['hidden', 'submit', 'button', 'reset', 'image'].includes(type);
      });
    },
  };

  JA.adapters.generic = {
    name: 'generic',
    _submitIn(root) {
      const cands = JA.dom.qa('button, input[type=submit], a[role=button]', root);
      return cands.find((b) => /submit application|submit|apply now|send application|^apply$/i
        .test((JA.dom.text(b) || b.value || '').trim())) || null;
    },
    getForm() {
      const forms = JA.dom.qa('form').filter(JA.dom.isVisible);
      let best = null;
      let bestScore = 0;
      for (const f of forms) {
        const fields = JA.dom.fillableFields(f).length;
        const hasFile = f.querySelector('input[type="file"]') ? 3 : 0;
        const hasSubmit = JA.adapters.generic._submitIn(f) ? 2 : 0;
        const score = fields + hasFile + hasSubmit;
        if (score > bestScore) { bestScore = score; best = f; }
      }
      if (best && bestScore >= 3) return best;
      // Formless React apps: a body with several fields under an "apply" context.
      if (JA.dom.fillableFields(document).length >= 4 && /apply|application/i.test(document.body?.innerText || '')) {
        return document.body;
      }
      return null;
    },
    getSubmitButton() {
      const form = JA.adapters.generic.getForm();
      return form ? JA.adapters.generic._submitIn(form) : null;
    },
    getJob() {
      const meta = (p) => JA.dom.q(`meta[property="${p}"], meta[name="${p}"]`)?.content;
      const title = (meta('og:title') || JA.dom.text(JA.dom.q('h1')) || document.title || '').trim();
      let company = meta('og:site_name') || '';
      if (!company) {
        const host = location.hostname.replace(/^www\./, '').split('.')[0] || '';
        company = host ? host.charAt(0).toUpperCase() + host.slice(1) : '';
      }
      const descEl = JA.dom.q('[class*="description"], [class*="job"], main, article');
      return { title, company: company.trim(), description: JA.dom.text(descEl).slice(0, 4000), url: location.href };
    },
  };
})();
