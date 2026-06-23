// Ashby adapter (jobs.ashbyhq.com/<company>/<id>). Ashby is a React SPA; the application form
// often renders after clicking "Apply", so detection re-fires via the MutationObserver.
(() => {
  const G = JA.adapters.generic;
  JA.adapters.ashby = {
    name: 'ashby',
    matches() {
      return /ashbyhq\.com$/.test(location.hostname) || !!JA.dom.q('[class*="ashby"]');
    },
    getForm() {
      return JA.dom.qa('form').find((f) => JA.dom.fillableFields(f).length >= 2) || G.getForm();
    },
    getSubmitButton() {
      return JA.dom.qa('button').find((b) => /submit application|submit/i.test(JA.dom.text(b)))
        || G.getSubmitButton();
    },
    getJob() {
      const title = JA.dom.text(JA.dom.q('h1, [class*="_title"], [class*="jobTitle"]'));
      const company = location.pathname.split('/').filter(Boolean)[0] || G.getJob().company;
      const description = (JA.dom.text(JA.dom.q('[class*="_descriptionText"], [class*="description"], main'))
        || G.getJob().description).slice(0, 4000);
      return { title, company, description, url: location.href };
    },
  };
})();
