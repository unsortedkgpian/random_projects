// Autofill engine: map profile -> fields, inject resume, ask the AI layer for free-text
// answers, then submit (after the review countdown, unless auto-submit is on).
(() => {
  // React/Vue-safe value setter.
  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value');
    if (setter && setter.set) setter.set.call(el, value); else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function isEmpty(el) {
    if (el.tagName === 'SELECT') return !el.value || el.selectedIndex <= 0;
    return !el.value || !el.value.trim();
  }

  function fillSelect(select, value) {
    const v = value.toLowerCase().trim();
    const opts = Array.from(select.options);
    let m = opts.find((o) => o.textContent.trim().toLowerCase() === v || (o.value || '').toLowerCase() === v);
    if (!m && v.length > 1) m = opts.find((o) => o.textContent.trim().toLowerCase().includes(v));
    if (!m && (v === 'yes' || v === 'no')) m = opts.find((o) => o.textContent.trim().toLowerCase().startsWith(v));
    if (m) { select.value = m.value; select.dispatchEvent(new Event('change', { bubbles: true })); return true; }
    return false;
  }

  function fillChoice(group, value) {
    const v = value.toLowerCase().trim();
    for (const el of group) {
      const lbl = JA.dom.labelFor(el).toLowerCase();
      if (lbl === v || (v.length > 1 && lbl.includes(v)) || (el.value || '').toLowerCase() === v) {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    }
    return false;
  }

  const QUESTION_RE = /\?|why|describe|tell us|what (makes|interests|excites|motivates)|how (would|do|did)|cover letter|motivat|passion|interest in|experience with|proud of|biggest challenge|about yourself|in your own words/i;
  function looksLikeQuestion(label, el) {
    if (el.tagName === 'TEXTAREA') return true;
    const ml = parseInt(el.getAttribute('maxlength') || '0', 10);
    if (ml && ml >= 120) return true;
    return !!label && QUESTION_RE.test(label);
  }

  function injectResume(form, resume) {
    const fileInput = form.querySelector('input[type="file"]') || document.querySelector('input[type="file"]');
    if (!fileInput || !resume || !resume.dataBase64) return false;
    try {
      const bin = atob(resume.dataBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], resume.name || 'resume.pdf', { type: resume.mimeType || 'application/octet-stream' });
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch (e) { JA.warn('resume inject failed:', e.message); return false; }
  }

  async function run(adapter, job) {
    const stored = await JA.getStored(['profile', 'resume', 'settings']);
    const profile = stored.profile || {};
    const resume = stored.resume || null;
    const settings = stored.settings || {};

    if (!profile.firstName && !profile.email) {
      JA.banner.done('Set up your profile in the extension Options first, then try again.');
      return;
    }

    const form = adapter.getForm() || document.body;
    JA.banner.status('Filling your details…');

    const fields = JA.dom.fillableFields(form);
    const groups = {};
    for (const el of fields) {
      const t = (el.getAttribute('type') || '').toLowerCase();
      if ((t === 'radio' || t === 'checkbox') && el.name) (groups[el.name] = groups[el.name] || []).push(el);
    }

    const done = new Set();
    const aiQueue = [];
    let filled = 0;
    let skipped = 0;

    for (const el of fields) {
      const type = (el.getAttribute('type') || el.tagName).toLowerCase();
      const label = JA.dom.labelFor(el);

      if (type === 'radio' || type === 'checkbox') {
        if (!el.name || done.has(el.name)) continue;
        done.add(el.name);
        const m = JA.fieldmap.match(label);
        if (m) {
          const val = JA.fieldmap.valueFor(m.field, profile);
          if (val && fillChoice(groups[el.name], val)) filled++;
        }
        continue;
      }

      if (!isEmpty(el)) continue; // never overwrite what you've typed

      if (el.tagName === 'SELECT') {
        const m = JA.fieldmap.match(label);
        if (m) {
          const val = JA.fieldmap.valueFor(m.field, profile);
          if (val && fillSelect(el, val)) filled++;
        }
        continue;
      }

      const m = JA.fieldmap.match(label);
      if (m) {
        const val = JA.fieldmap.valueFor(m.field, profile);
        if (val) { setNativeValue(el, val); filled++; continue; }
      }

      if (looksLikeQuestion(label, el)) aiQueue.push({ el, label });
      else skipped++;
    }

    injectResume(form, resume);

    let answered = 0;
    if (aiQueue.length) {
      JA.banner.status(`Writing ${aiQueue.length} tailored answer${aiQueue.length > 1 ? 's' : ''} from your projects…`);
      for (const { el, label } of aiQueue) {
        const ml = parseInt(el.getAttribute('maxlength') || '0', 10);
        const resp = await JA.send({ type: 'ANSWER_QUESTION', question: label, job, maxLength: ml });
        if (resp && resp.ok && resp.answer) { setNativeValue(el, resp.answer); answered++; }
      }
    }

    const summary = `Filled ${filled} field${filled !== 1 ? 's' : ''}`
      + (answered ? `, wrote ${answered} answer${answered !== 1 ? 's' : ''}` : '')
      + (skipped ? `, ${skipped} left for you` : '') + '.';

    const submit = () => doSubmit(adapter, job, summary);
    if (settings.autoSubmit) {
      submit();
    } else {
      JA.banner.countdown(Math.max(3, settings.reviewSeconds || 5), {
        onSubmitNow: submit,
        onCancel: () => JA.banner.done(`${summary} Cancelled — review and submit yourself.`),
      });
    }
  }

  function doSubmit(adapter, job, summary) {
    JA.banner.status(`${summary} Submitting…`);
    try {
      const btn = adapter.getSubmitButton();
      if (btn) btn.click();
      else {
        const f = adapter.getForm();
        if (f && f.requestSubmit) f.requestSubmit();
        else if (f && f.submit) f.submit();
      }
    } catch (e) { JA.warn('submit failed:', e.message); }
    JA.send({ type: 'LOG_APPLICATION', job });
    setTimeout(() => JA.banner.done(
      `Applied to ${job.title || 'the role'}${job.company ? ` at ${job.company}` : ''} — logged ✓`,
    ), 1200);
  }

  JA.autofill = { run };
})();
