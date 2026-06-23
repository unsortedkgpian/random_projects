// Turn documents into stored records (with vectors) and embed retrieval queries.
import { embedBatch, embedText } from '../gemini.js';

// docs: [{ id, source, repo, title, url, repoUrl, live, pushedAt, section, text }]
export async function embedDocuments({ apiKey, model, docs }) {
  if (!docs?.length) return [];
  const vectors = await embedBatch({
    apiKey, model, texts: docs.map((d) => d.text), taskType: 'RETRIEVAL_DOCUMENT',
  });
  return docs
    .map((d, i) => ({ ...d, vector: vectors[i] || [] }))
    .filter((r) => r.vector.length);
}

export async function embedQuery({ apiKey, model, text }) {
  return embedText({ apiKey, model, text, taskType: 'RETRIEVAL_QUERY' });
}
