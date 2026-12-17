export const DOCUMENT_LIMITS = Object.freeze({ paragraphs: 20000, text: 2000000, style: 100 });
export const ANALYSIS_FAILED = Object.freeze({ ok: false, reason: "failed" });
const TOO_LARGE = Object.freeze({ ok: false, reason: "tooLarge" });

export function readDocumentInput(value, limits = DOCUMENT_LIMITS) {
  if (!Array.isArray(value)) return ANALYSIS_FAILED;
  if (value.length > limits.paragraphs) return TOO_LARGE;
  const paragraphs = [];
  let total = 0;
  for (const paragraph of value) {
    const text = typeof paragraph?.text === "string" ? paragraph.text : "";
    total += text.length;
    if (total > limits.text) return TOO_LARGE;
    const style = typeof paragraph?.style === "string" ? paragraph.style.slice(0, limits.style) : "";
    paragraphs.push({ text, style });
  }
  return { ok: true, paragraphs };
}
