// Retrieval: embed a query and pull the top-k grounding chunks, then format them for a prompt.
import { embedQuery } from './embed.js';
import { search } from './vectorstore.js';

export async function retrieve({ apiKey, embedModel, query, k = 6 }) {
  const qv = await embedQuery({ apiKey, model: embedModel, text: query });
  if (!qv?.length) return [];
  return search(qv, k);
}

export function buildContext(hits) {
  if (!hits?.length) return '';
  return hits.map((h, i) => {
    const src = h.source === 'github'
      ? `GitHub project "${h.title}"${h.live && h.url ? ` (live: ${h.url})` : ''}`
      : 'Resume';
    return `[${i + 1}] ${src}\n${h.text}`;
  }).join('\n\n');
}
