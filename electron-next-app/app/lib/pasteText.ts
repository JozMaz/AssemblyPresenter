import { normalizeLineBreaks } from "./textUtils";

const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DT",
  "FIGCAPTION",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "FOOTER",
  "LI",
  "SECTION",
  "TR",
]);

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: string[] = [];
  const walk = (node: Node, pre: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = normalizeLineBreaks(node.textContent ?? "");
      out.push(pre ? text : text.replace(/\s+/g, " "));
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName;
    if (tag === "SCRIPT" || tag === "STYLE") return;
    if (tag === "BR") {
      out.push("\n");
      return;
    }
    const isPre = pre || tag === "PRE";
    node.childNodes.forEach((child) => walk(child, isPre));
    if (tag === "P") out.push("\n\n");
    else if (BLOCK_TAGS.has(tag) || tag === "PRE") out.push("\n");
  };
  walk(doc.body, false);
  const text = out
    .join("")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const paragraphs = text.split("\n\n");
  const oneLineEach =
    paragraphs.length >= 3 && paragraphs.every((p) => !p.includes("\n"));
  return oneLineEach ? paragraphs.join("\n") : text;
}

const countLines = (text: string): number =>
  text.split("\n").filter((line) => line.trim() !== "").length;

export function clipboardText(data: DataTransfer): {
  raw: string;
  text: string;
} {
  const raw = data.getData("text/plain");
  const plain = normalizeLineBreaks(raw);
  const html = data.getData("text/html");
  if (!html) return { raw, text: plain };
  const fromHtml = htmlToText(html);
  return {
    raw,
    text: countLines(fromHtml) > countLines(plain) ? fromHtml : plain,
  };
}
