import { normalizeLineBreaks } from "./textUtils";

export type RichFormat = "b" | "i" | "u" | "s";

const FORMAT_TAGS: Record<string, RichFormat> = {
  B: "b",
  STRONG: "b",
  I: "i",
  EM: "i",
  U: "u",
  INS: "u",
  S: "s",
  STRIKE: "s",
  DEL: "s",
};

const BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DT",
  "FIGCAPTION",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "P",
  "PRE",
  "SECTION",
  "TR",
]);

const DROPPED_TAGS = new Set([
  "AUDIO",
  "BUTTON",
  "CANVAS",
  "HEAD",
  "IFRAME",
  "IMG",
  "INPUT",
  "LINK",
  "META",
  "NOSCRIPT",
  "OBJECT",
  "SCRIPT",
  "SELECT",
  "STYLE",
  "SVG",
  "TEMPLATE",
  "TEXTAREA",
  "TITLE",
  "VIDEO",
]);

const ALIGNS = new Set(["left", "center", "right", "justify"]);

const OUTPUT_BLOCKS = new Set(["DIV", "UL", "OL", "LI"]);

function alignOf(el: Element): string | null {
  const html = el as HTMLElement;
  const value = (
    html.style?.textAlign ||
    el.getAttribute("align") ||
    ""
  ).toLowerCase();
  if (value === "start") return "left";
  if (value === "end") return "right";
  return ALIGNS.has(value) ? value : null;
}

function formatsOf(el: Element): RichFormat[] {
  const style = (el as HTMLElement).style;
  const weight = style?.fontWeight ?? "";
  const decoration = `${style?.textDecoration ?? ""} ${style?.textDecorationLine ?? ""}`;
  const tag = FORMAT_TAGS[el.tagName];
  const plainBold =
    tag === "b" && (weight === "normal" || weight === "400" || weight === "lighter");
  const heading = /^H[1-6]$/.test(el.tagName) && !weight;
  const formats = new Set<RichFormat>();
  if (tag && !plainBold) formats.add(tag);
  if (heading || weight === "bold" || weight === "bolder" || Number(weight) >= 600)
    formats.add("b");
  if (style?.fontStyle === "italic" || style?.fontStyle === "oblique")
    formats.add("i");
  if (decoration.includes("underline")) formats.add("u");
  if (decoration.includes("line-through")) formats.add("s");
  return [...formats];
}

function withAlign(el: HTMLElement, source: Element): HTMLElement {
  const align = alignOf(source);
  if (align) el.style.textAlign = align;
  return el;
}

function cleanInto(node: Node, parent: HTMLElement, doc: Document) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = normalizeLineBreaks(node.textContent ?? "").replace(
      /[\t\n\r ]+/g,
      " ",
    );
    if (text) parent.appendChild(doc.createTextNode(text));
    return;
  }
  if (!(node instanceof Element)) return;
  const tag = node.tagName;
  if (DROPPED_TAGS.has(tag)) return;
  if (tag === "BR") {
    parent.appendChild(doc.createElement("br"));
    return;
  }

  let target = parent;
  if (tag === "UL" || tag === "OL") {
    target = doc.createElement(tag.toLowerCase());
  } else if (tag === "LI") {
    const inList = parent.tagName === "UL" || parent.tagName === "OL";
    target = withAlign(doc.createElement(inList ? "li" : "div"), node);
  } else if (BLOCK_TAGS.has(tag) || tag === "TD" || tag === "TH") {
    target =
      tag === "TD" || tag === "TH"
        ? parent
        : withAlign(doc.createElement("div"), node);
  }
  if (target !== parent) parent.appendChild(target);

  let inner = target;
  const isList = tag === "UL" || tag === "OL";
  for (const format of isList ? [] : formatsOf(node)) {
    const wrap = doc.createElement(format);
    inner.appendChild(wrap);
    inner = wrap;
  }
  node.childNodes.forEach((child) => cleanInto(child, inner, doc));
  if (tag === "TD" || tag === "TH") parent.appendChild(doc.createTextNode(" "));
}

const hasContent = (el: Element): boolean =>
  (el.textContent ?? "").trim() !== "" || el.querySelector("br") !== null;

function dropEmpty(root: Element) {
  Array.from(root.querySelectorAll("b, i, u, s, div, li, ul, ol"))
    .reverse()
    .forEach((el) => {
      if (!hasContent(el)) el.remove();
    });
}

function wrapInlineRuns(root: HTMLElement, doc: Document) {
  let run: Node[] = [];
  const flush = (before: Node | null) => {
    const meaningful = run.some(
      (n) => n.nodeName === "BR" || (n.textContent ?? "").trim() !== "",
    );
    if (meaningful) {
      const div = doc.createElement("div");
      root.insertBefore(div, before);
      run.forEach((n) => div.appendChild(n));
    } else {
      run.forEach((n) => n.parentNode?.removeChild(n));
    }
    run = [];
  };
  Array.from(root.childNodes).forEach((child) => {
    if (OUTPUT_BLOCKS.has(child.nodeName)) flush(child);
    else run.push(child);
  });
  flush(null);
}

const isBlankLine = (node: Node): boolean =>
  node.nodeName === "DIV" && (node.textContent ?? "").trim() === "" &&
  !(node as Element).querySelector("ul, ol, li");

function trimBlankLines(root: HTMLElement) {
  while (root.firstChild && isBlankLine(root.firstChild))
    root.removeChild(root.firstChild);
  while (root.lastChild && isBlankLine(root.lastChild))
    root.removeChild(root.lastChild);
}

export function sanitizeRichText(html: string): string {
  if (typeof DOMParser === "undefined" || !html) return "";
  const source = new DOMParser().parseFromString(html, "text/html");
  const doc = document.implementation.createHTMLDocument("");
  const root = doc.createElement("div");
  source.body.childNodes.forEach((child) => cleanInto(child, root, doc));
  dropEmpty(root);
  wrapInlineRuns(root, doc);
  trimBlankLines(root);
  return root.innerHTML;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};

const escapeText = (text: string): string =>
  text.replace(/[&<>]/g, (c) => ESCAPES[c]);

export const paragraphsToRichText = (paragraphs: string[]): string =>
  paragraphs
    .map((p) => (p.trim() ? `<div>${escapeText(p.trim())}</div>` : "<div><br></div>"))
    .join("");

export interface RichChunk {
  text: string;
  html: string;
}

const solidLength = (text: string): number => text.replace(/\s/g, "").length;

function afterSolid(text: string, from: number, count: number): number {
  let at = from;
  let left = count;
  while (at < text.length && left > 0) {
    if (!/\s/.test(text[at])) left--;
    at++;
  }
  return at;
}

function afterSpace(text: string, from: number): number {
  let at = from;
  while (at < text.length && /\s/.test(text[at])) at++;
  return at;
}

function boundaryAt(root: Node, offset: number): { node: Node; offset: number } {
  const walker = root.ownerDocument!.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = offset;
  let last: Text | null = null;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (left <= node.length) return { node, offset: left };
    left -= node.length;
    last = node;
  }
  return last ? { node: last, offset: last.length } : { node: root, offset: 0 };
}

function sliceBlock(block: Element, from: number, to: number): Element {
  const piece = block.cloneNode(true) as Element;
  const range = piece.ownerDocument.createRange();
  const end = boundaryAt(piece, to);
  range.setStart(end.node, end.offset);
  range.setEnd(piece, piece.childNodes.length);
  range.deleteContents();
  const start = boundaryAt(piece, from);
  range.setStart(piece, 0);
  range.setEnd(start.node, start.offset);
  range.deleteContents();
  dropEmpty(piece);
  return piece;
}

function parsedRoot(html: string): HTMLElement {
  const doc = document.implementation.createHTMLDocument("");
  const root = doc.createElement("div");
  root.innerHTML = sanitizeRichText(html);
  return root;
}

export function chunkRichText(
  html: string,
  chunk: (text: string) => string[],
): RichChunk[] {
  if (typeof document === "undefined" || !html) return [];
  const chunks: RichChunk[] = [];
  Array.from(parsedRoot(html).children).forEach((block) => {
    const plain = richTextLines(block.outerHTML).join(" ");
    if (plain === "") return;
    const parts = block.tagName === "DIV" ? chunk(plain) : [plain];
    if (parts.length < 2) {
      chunks.push({ text: plain, html: block.outerHTML });
      return;
    }
    const text = block.textContent ?? "";
    let at = afterSpace(text, 0);
    parts.forEach((part) => {
      const end = afterSolid(text, at, solidLength(part));
      chunks.push({ text: part, html: sliceBlock(block, at, end).outerHTML });
      at = afterSpace(text, end);
    });
  });
  return chunks;
}

export function prependRichText(html: string, text: string): string {
  if (!text) return html;
  const root = parsedRoot(html);
  const first = root.firstElementChild;
  if (!first) return html;
  if (first.tagName === "DIV") {
    first.prepend(root.ownerDocument.createTextNode(text));
  } else {
    const line = root.ownerDocument.createElement("div");
    line.textContent = text;
    root.prepend(line);
  }
  return root.innerHTML;
}

export function richTextLines(html: string): string[] {
  if (typeof DOMParser === "undefined" || !html) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const lines: string[] = [""];
  const breakLine = () => {
    if (lines[lines.length - 1].trim() !== "") lines.push("");
  };
  const walk = (node: Node, listIndex: { at: number } | null) => {
    if (node.nodeType === Node.TEXT_NODE) {
      lines[lines.length - 1] += node.textContent ?? "";
      return;
    }
    if (!(node instanceof Element)) return;
    if (node.tagName === "BR") {
      breakLine();
      return;
    }
    const block = OUTPUT_BLOCKS.has(node.tagName);
    if (block) breakLine();
    if (node.tagName === "LI") {
      lines[lines.length - 1] += listIndex ? `${++listIndex.at}. ` : "• ";
    }
    const nested =
      node.tagName === "OL" ? { at: 0 } : node.tagName === "UL" ? null : listIndex;
    node.childNodes.forEach((child) => walk(child, nested));
    if (block) breakLine();
  };
  doc.body.childNodes.forEach((child) => walk(child, null));
  return lines
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "" && line !== "•" && !/^\d+\.$/.test(line));
}

export const isRichTextEmpty = (html: string): boolean =>
  richTextLines(html).length === 0;

export const joinRichText = (first: string, second: string): string =>
  sanitizeRichText(sanitizeRichText(first) + sanitizeRichText(second));

export function placeCaret(el: HTMLElement, at: "start" | "end") {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(at === "start");
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function caretOffset(root: HTMLElement, range: Range): number {
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
}

export function placeCaretAtOffset(root: HTMLElement, offset: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = offset;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (left <= node.length) {
      const range = document.createRange();
      range.setStart(node, left);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    left -= node.length;
  }
  placeCaret(root, "end");
}

export function splitAtCaret(
  root: HTMLElement,
  saved: Range | null,
): { before: string; after: string } | null {
  const selection = window.getSelection();
  const live = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const caret = [live, saved].find(
    (range) => range && root.contains(range.startContainer),
  );
  if (!caret) return null;
  const tail = document.createRange();
  tail.setStart(caret.startContainer, caret.startOffset);
  tail.setEnd(root, root.childNodes.length);
  const rest = document.createElement("div");
  rest.appendChild(tail.extractContents());
  return { before: root.innerHTML, after: rest.innerHTML };
}
