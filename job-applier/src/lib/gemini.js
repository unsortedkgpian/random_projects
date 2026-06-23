// Gemini (Generative Language API) wrapper — generation + embeddings on the free tier.
// Used only from the service worker / extension pages so the API key never enters page scope.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

function endpoint(model, method, apiKey) {
  return `${BASE}/models/${model}:${method}?key=${encodeURIComponent(apiKey)}`;
}

async function call(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(`Gemini network error: ${e.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || res.statusText || 'request failed';
    throw new Error(`Gemini ${res.status}: ${msg}`);
  }
  return data;
}

function textFromCandidates(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('').trim();
}

export async function generateText({
  apiKey, model = 'gemini-2.0-flash', prompt, system,
  temperature = 0.6, maxOutputTokens = 1024,
}) {
  if (!apiKey) throw new Error('Missing Gemini API key — set it in Options.');
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature, maxOutputTokens },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  return textFromCandidates(await call(endpoint(model, 'generateContent', apiKey), body));
}

// Multimodal: hand Gemini a file (e.g. a resume PDF) and an instruction, get text back.
export async function extractFromFile({
  apiKey, model = 'gemini-2.0-flash', base64, mimeType, instruction,
  maxOutputTokens = 4096,
}) {
  if (!apiKey) throw new Error('Missing Gemini API key — set it in Options.');
  const body = {
    contents: [{ role: 'user', parts: [
      { inlineData: { mimeType, data: base64 } },
      { text: instruction },
    ] }],
    generationConfig: { temperature: 0.1, maxOutputTokens },
  };
  return textFromCandidates(await call(endpoint(model, 'generateContent', apiKey), body));
}

export async function embedText({
  apiKey, model = 'text-embedding-004', text,
  taskType = 'RETRIEVAL_DOCUMENT', title,
}) {
  if (!apiKey) throw new Error('Missing Gemini API key — set it in Options.');
  const body = { model: `models/${model}`, content: { parts: [{ text }] }, taskType };
  if (title && taskType === 'RETRIEVAL_DOCUMENT') body.title = title;
  const data = await call(endpoint(model, 'embedContent', apiKey), body);
  return data?.embedding?.values || [];
}

// Batch embeddings (chunks of <=100 per request, per API limits).
export async function embedBatch({
  apiKey, model = 'text-embedding-004', texts, taskType = 'RETRIEVAL_DOCUMENT',
}) {
  if (!apiKey) throw new Error('Missing Gemini API key — set it in Options.');
  const out = [];
  const SIZE = 100;
  for (let i = 0; i < texts.length; i += SIZE) {
    const slice = texts.slice(i, i + SIZE);
    const body = {
      requests: slice.map((t) => ({
        model: `models/${model}`,
        content: { parts: [{ text: t }] },
        taskType,
      })),
    };
    const data = await call(endpoint(model, 'batchEmbedContents', apiKey), body);
    for (const e of data?.embeddings || []) out.push(e.values || []);
  }
  return out;
}
