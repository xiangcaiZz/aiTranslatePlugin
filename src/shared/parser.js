export function parseTranslations(raw, expectedCount) {
  if (typeof raw !== 'string') return { ok: false, translations: [] };
  let s = raw.trim();
  const fence = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  if (fence) s = fence[1].trim();
  const first = s.indexOf('[');
  const last = s.lastIndexOf(']');
  if (first === -1 || last <= first) return { ok: false, translations: [] };
  try {
    const arr = JSON.parse(s.slice(first, last + 1));
    if (!Array.isArray(arr) || arr.length !== expectedCount) {
      return { ok: false, translations: [] };
    }
    if (arr.some((x) => typeof x !== 'string')) return { ok: false, translations: [] };
    return { ok: true, translations: arr };
  } catch {
    return { ok: false, translations: [] };
  }
}
