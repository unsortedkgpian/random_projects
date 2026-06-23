// Resume ingestion: chunk the extracted resume text into documents.
// (PDF -> text extraction happens in Options via Gemini and is stored as resume.text.)
import { chunkText } from './chunk.js';

export function resumeToDocs(resume) {
  if (!resume?.text) return [];
  const chunks = chunkText(resume.text, { maxChars: 1100, overlap: 120 });
  return chunks.map((text, i) => ({
    id: `resume:${i}`,
    source: 'resume',
    repo: null,
    title: 'Resume',
    url: null,
    repoUrl: null,
    live: false,
    pushedAt: null,
    section: `resume#${i}`,
    text,
  }));
}
