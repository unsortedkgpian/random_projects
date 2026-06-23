// Text chunking + a tiny stable hash for change detection.

export function chunkText(text, { maxChars = 1100, overlap = 120 } = {}) {
  const clean = (text || '').replace(/\r/g, '').trim();
  if (!clean) return [];
  const paras = clean.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const p of paras) {
    if (buf && (buf.length + 2 + p.length) > maxChars) {
      chunks.push(buf.trim());
      buf = buf.slice(Math.max(0, buf.length - overlap));
    }
    buf = buf ? `${buf}\n\n${p}` : p;
    while (buf.length > maxChars) {
      chunks.push(buf.slice(0, maxChars).trim());
      buf = buf.slice(maxChars - overlap);
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

// djb2 -> base36; used to detect when a README or resume actually changed.
export function hashString(s) {
  let h = 5381;
  for (let i = 0; i < (s || '').length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
