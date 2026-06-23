// Profile + settings schema and load/save helpers, layered over storage.js.
import { KEYS, get, set } from './storage.js';

export const DEFAULT_SETTINGS = {
  geminiApiKey: '',
  geminiModel: 'gemini-2.0-flash',
  embedModel: 'text-embedding-004',
  githubUsername: '',
  githubToken: '',          // optional PAT: private/pinned repos + higher rate limit
  autoSubmit: false,        // false => fill + countdown; true => submit without countdown
  reviewSeconds: 5,         // countdown before auto-submit
  syncIntervalHours: 24,    // RAG freshness sync cadence
  includeForks: false,      // index forked repos too?
};

export const DEFAULT_PROFILE = {
  firstName: '', lastName: '', email: '', phone: '',
  addressLine: '', city: '', state: '', postalCode: '', country: '',
  linkedin: '', github: '', portfolio: '', website: '',
  currentTitle: '', currentCompany: '', yearsExperience: '',
  workAuthorization: '',     // free text, e.g. "Authorized to work in the US"
  requireSponsorship: null,  // true / false / null(unknown)
  willRelocate: null,        // true / false / null
  salaryExpectation: '',
  noticePeriod: '',
  pronouns: '',
  // EEO / demographic (all optional, left blank by default)
  gender: '', race: '', veteranStatus: '', disabilityStatus: '',
  summary: '',               // short professional summary (also used for RAG)
  skills: [],                // array of strings
  links: {},                 // extra labeled links { label: url }
  defaultAnswers: {},        // { canonicalQuestion: answerOverride }
};

// Optional gitignored override: copy local-config.example.js -> local-config.js and drop in
// the same Gemini key you use in the job-tracker, so you never type it in the UI. Missing file
// is fine (we swallow the import error). Precedence: DEFAULT < local-config < saved settings.
let _localPromise;
function localDefaults() {
  if (!_localPromise) {
    _localPromise = import('./local-config.js').then((m) => m.default || {}).catch(() => ({}));
  }
  return _localPromise;
}

export async function loadSettings() {
  const [local, stored] = [await localDefaults(), await get(KEYS.settings, {})];
  return { ...DEFAULT_SETTINGS, ...local, ...stored };
}

export async function saveSettings(patch) {
  const next = { ...(await loadSettings()), ...patch };
  await set(KEYS.settings, next);
  return next;
}

export async function loadProfile() {
  return { ...DEFAULT_PROFILE, ...(await get(KEYS.profile, {})) };
}

export async function saveProfile(patch) {
  const next = { ...(await loadProfile()), ...patch };
  await set(KEYS.profile, next);
  return next;
}

// Resume is stored separately (it can be large): { name, mimeType, dataBase64, text }
export async function loadResume() {
  return get(KEYS.resume, null);
}

export async function saveResume(resume) {
  await set(KEYS.resume, resume);
  return resume;
}

// Compact, human-readable profile string for prompting the model.
export function profileToText(profile, resume) {
  const p = profile || {};
  const lines = [];
  const name = [p.firstName, p.lastName].filter(Boolean).join(' ');
  if (name) lines.push(`Name: ${name}`);
  if (p.currentTitle || p.currentCompany) {
    lines.push(`Current role: ${[p.currentTitle, p.currentCompany].filter(Boolean).join(' at ')}`);
  }
  if (p.yearsExperience) lines.push(`Experience: ${p.yearsExperience} years`);
  const loc = [p.city, p.state, p.country].filter(Boolean).join(', ');
  if (loc) lines.push(`Location: ${loc}`);
  if (p.skills?.length) lines.push(`Skills: ${p.skills.join(', ')}`);
  if (p.summary) lines.push(`Summary: ${p.summary}`);
  const links = [
    p.github && `GitHub ${p.github}`,
    p.linkedin && `LinkedIn ${p.linkedin}`,
    p.portfolio && `Portfolio ${p.portfolio}`,
  ].filter(Boolean);
  if (links.length) lines.push(`Links: ${links.join(' | ')}`);
  if (resume?.text) lines.push(`\nResume:\n${resume.text.slice(0, 6000)}`);
  return lines.join('\n');
}
