// Lever adapter (jobs.lever.co/<company>/<id>).
(() => {
  const G = JA.adapters.generic;
  JA.adapters.lever = {
    name: 'lever',
    matches() {
      return /(^|\.)lever\.co$/.test(location.hostname)
        || !!JA.dom.q('form[action*="lever"], form.application-form, .postings-btn');
    },
    getForm() {
      return JA.dom.q('form[action*="lever"], form.application-form, form[method="POST"]') || G.getForm();
    },
    getSubmitButton() {
      return JA.dom.q('button.template-btn-submit, button.postings-btn, button[type=submit]')
        || G._submitIn(JA.adapters.lever.getForm() || document);
    },
    getJob() {
      const title = JA.dom.text(JA.dom.q('.posting-headline h2, h2'));
      const company = location.pathname.split('/').filter(Boolean)[0] || G.getJob().company;
      const description = (JA.dom.text(JA.dom.q('[data-qa="job-description"], .posting-description, .section-wrapper .section, .content'))
        || G.getJob().description).slice(0, 4000);
      return { title, company, description, url: location.href };
    },
  };
})();
