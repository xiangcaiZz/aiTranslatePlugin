export const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME',
  'OBJECT', 'EMBED', 'TEXTAREA', 'INPUT', 'SELECT', 'BUTTON', 'AUDIO', 'VIDEO', 'CANVAS'
]);

export function isSkippableText(text) {
  const trimmed = String(text).trim();
  return trimmed.length < 2;
}

export function isSkippableTag(tagName) {
  return SKIP_TAGS.has(String(tagName).toUpperCase());
}

export function rankCandidates(candidates) {
  let bestIndex = -1;
  let bestScore = -Infinity;
  candidates.forEach((c, i) => {
    if (c.textLen < 200) return;
    const score = c.textLen - c.linkTextLen * 2 + c.pCount * 20;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  });
  return bestIndex;
}

export function sliceIntoBatches(entries, batchSize) {
  const batches = [];
  for (let i = 0; i < entries.length; i += batchSize) {
    batches.push(entries.slice(i, i + batchSize));
  }
  return batches;
}
