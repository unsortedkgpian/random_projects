// Canonical form fields + label synonyms used by the generic autofill matcher.
// JA.fieldmap.match(labelText) -> { field, score } ; JA.fieldmap.valueFor(field, profile)
(() => {
  const ynToText = (v) => (v === true ? 'Yes' : v === false ? 'No' : '');

  const FIELDS = [
    { key: 'firstName', labels: ['first name', 'given name', 'forename', 'legal first name'], get: (p) => p.firstName },
    { key: 'lastName', labels: ['last name', 'family name', 'surname', 'legal last name'], get: (p) => p.lastName },
    { key: 'fullName', labels: ['full name', 'your name', 'candidate name', 'legal name', 'name'], get: (p) => [p.firstName, p.lastName].filter(Boolean).join(' ') },
    { key: 'preferredName', labels: ['preferred name', 'nickname', 'preferred first name'], get: (p) => p.firstName },
    { key: 'email', labels: ['email', 'e-mail', 'email address'], get: (p) => p.email },
    { key: 'phone', labels: ['phone', 'mobile', 'telephone', 'phone number', 'cell', 'contact number'], get: (p) => p.phone },
    { key: 'linkedin', labels: ['linkedin', 'linkedin profile', 'linkedin url'], get: (p) => p.linkedin },
    { key: 'github', labels: ['github', 'github profile', 'github url', 'git hub'], get: (p) => p.github },
    { key: 'portfolio', labels: ['portfolio', 'personal website', 'portfolio url', 'personal site', 'website url'], get: (p) => p.portfolio || p.website },
    { key: 'website', labels: ['website', 'url', 'web site'], get: (p) => p.website || p.portfolio },
    { key: 'addressLine', labels: ['address', 'street address', 'address line', 'mailing address'], get: (p) => p.addressLine },
    { key: 'city', labels: ['city', 'town', 'city/town'], get: (p) => p.city },
    { key: 'state', labels: ['state', 'province', 'region', 'state/province'], get: (p) => p.state },
    { key: 'postalCode', labels: ['zip', 'postal code', 'zip code', 'postcode'], get: (p) => p.postalCode },
    { key: 'country', labels: ['country', 'nation'], get: (p) => p.country },
    { key: 'location', labels: ['location', 'current location', 'where are you located', 'where are you based'], get: (p) => [p.city, p.state, p.country].filter(Boolean).join(', ') },
    { key: 'currentTitle', labels: ['current title', 'job title', 'current role', 'most recent title', 'title'], get: (p) => p.currentTitle },
    { key: 'currentCompany', labels: ['current company', 'company', 'employer', 'current employer', 'most recent company'], get: (p) => p.currentCompany },
    { key: 'salary', labels: ['salary', 'expected salary', 'salary expectation', 'compensation', 'desired salary', 'expected compensation', 'salary requirement'], get: (p) => p.salaryExpectation },
    { key: 'noticePeriod', labels: ['notice period', 'availability', 'when can you start', 'start date', 'available start date'], get: (p) => p.noticePeriod },
    { key: 'yearsExperience', labels: ['years of experience', 'years experience', 'total experience', 'how many years'], get: (p) => p.yearsExperience },
    { key: 'pronouns', labels: ['pronouns', 'preferred pronouns'], get: (p) => p.pronouns },
    { key: 'requireSponsorship', labels: ['require sponsorship', 'need sponsorship', 'visa sponsorship', 'require visa', 'sponsorship now or in the future', 'will you require'], get: (p) => ynToText(p.requireSponsorship) },
    { key: 'workAuthorization', labels: ['work authorization', 'authorized to work', 'legally authorized', 'eligible to work', 'right to work', 'work authorized'], get: (p) => p.workAuthorization || (p.requireSponsorship === false ? 'Yes' : '') },
    { key: 'willRelocate', labels: ['relocate', 'willing to relocate', 'open to relocation'], get: (p) => ynToText(p.willRelocate) },
    { key: 'gender', labels: ['gender'], get: (p) => p.gender },
    { key: 'race', labels: ['race', 'ethnicity', 'race/ethnicity'], get: (p) => p.race },
    { key: 'veteranStatus', labels: ['veteran', 'veteran status', 'protected veteran'], get: (p) => p.veteranStatus },
    { key: 'disabilityStatus', labels: ['disability', 'disability status'], get: (p) => p.disabilityStatus },
  ];

  const normalize = (s) => (s || '')
    .toLowerCase()
    .replace(/[*:()/\\?.,]/g, ' ')
    .replace(/required|optional/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  function scoreField(field, text) {
    const t = normalize(text);
    if (!t) return 0;
    let best = 0;
    for (const lbl of field.labels) {
      const l = normalize(lbl);
      if (t === l) { best = Math.max(best, 1); continue; }
      if (t.includes(l)) { best = Math.max(best, 0.9 - Math.min(0.3, (t.length - l.length) / 120)); continue; }
      const lTokens = l.split(' ');
      const tTokens = new Set(t.split(' '));
      const overlap = lTokens.filter((w) => tTokens.has(w)).length / lTokens.length;
      if (overlap >= 0.75) best = Math.max(best, 0.6 * overlap);
    }
    return best;
  }

  JA.fieldmap = {
    fields: FIELDS,
    // Best canonical field for a given label text, or null if nothing matches well enough.
    match(text) {
      let bestField = null;
      let bestScore = 0;
      for (const f of FIELDS) {
        const s = scoreField(f, text);
        if (s > bestScore) { bestScore = s; bestField = f; }
      }
      return bestScore >= 0.6 ? { field: bestField, score: bestScore } : null;
    },
    valueFor(field, profile) {
      try { return (field.get(profile) ?? '').toString(); } catch { return ''; }
    },
  };
})();
