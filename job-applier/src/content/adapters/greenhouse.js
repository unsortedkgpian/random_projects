// Greenhouse adapter (boards.greenhouse.io / job-boards.greenhouse.io).
(() => {
  const G = JA.adapters.generic;
  JA.adapters.greenhouse = {
    name: 'greenhouse',
    matches() {
      return /greenhouse\.io$/.test(location.hostname)
        || !!JA.dom.q('#application_form, #application-form, .application--form');
    },
    getForm() {
      return JA.dom.q('#application_form, #application-form, .application--form, form[action*="greenhouse"]')
        || G.getForm();
    },
    getSubmitButton() {
      return JA.dom.q('#submit_app, button#submit_app')
        || G._submitIn(JA.adapters.greenhouse.getForm() || document);
    },
    getJob() {
      const title = JA.dom.text(JA.dom.q('.app-title, h1.app-title, .job__title h1, h1'));
      const company = JA.dom.text(JA.dom.q('.company-name, .job__company'))
        || (location.pathname.split('/').filter(Boolean)[0] || G.getJob().company);
      const description = (JA.dom.text(JA.dom.q('#content, .job__description, [class*="job__description"], .body'))
        || G.getJob().description).slice(0, 4000);
      return { title, company, description, url: location.href };
    },
  };
})();
