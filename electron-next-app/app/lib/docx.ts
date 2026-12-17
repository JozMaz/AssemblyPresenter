import { openZip, readZipEntry, ZipError, type ZipArchive } from "./zip";

export interface DocParagraph {
  text: string;
  style: string;
}

export type DocxFailure = "notDocx" | "legacy" | "corrupt" | "tooLarge";

export class DocxError extends Error {
  readonly reason: DocxFailure;

  constructor(reason: DocxFailure, options?: ErrorOptions) {
    super(`docx: ${reason}`, options);
    this.reason = reason;
  }
}

const MAX_PART_BYTES = 32 * 1024 * 1024;
export const DOCX_LIMITS = { paragraphs: 20000, text: 2000000 } as const;
const MAX_RELATIONS_BYTES = 1024 * 1024;
const LEGACY_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP_SIGNATURE = [0x50, 0x4b];
const RELATIONSHIPS = "_rels/.rels";
const DEFAULT_PART = "word/document.xml";
const OFFICE_DOCUMENT = /\/officeDocument$/;
const MARKUP_COMPATIBILITY =
  "http://schemas.openxmlformats.org/markup-compatibility/2006";
const SKIPPED = new Set([
  "pPr",
  "rPr",
  "sectPr",
  "del",
  "moveFrom",
  "delText",
  "instrText",
]);
const SPACES = new Set(["tab", "ptab"]);
const LINE_BREAKS = new Set(["br", "cr"]);
const OFF = new Set(["0", "false", "off"]);
const WHITE = "FFFFFF";

const startsWith = (bytes: Uint8Array, signature: number[]) =>
  bytes.length >= signature.length &&
  signature.every((byte, i) => bytes[i] === byte);

function decodeXml(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  return new TextDecoder().decode(bytes);
}

function parseXml(bytes: Uint8Array): Document {
  const doc = new DOMParser().parseFromString(decodeXml(bytes), "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    throw new DocxError("corrupt");
  }
  return doc;
}

function partName(target: string): string {
  const path = target.replace(/^\/+/, "");
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

async function mainPart(zip: ZipArchive): Promise<string> {
  const bytes = await readZipEntry(zip, RELATIONSHIPS, MAX_RELATIONS_BYTES);
  if (!bytes) return DEFAULT_PART;
  const relation = Array.from(
    parseXml(bytes).getElementsByTagNameNS("*", "Relationship"),
  ).find(
    (node) =>
      OFFICE_DOCUMENT.test(node.getAttribute("Type") ?? "") &&
      node.getAttribute("TargetMode") !== "External",
  );
  const target = relation?.getAttribute("Target");
  return target ? partName(target) : DEFAULT_PART;
}

const isNamed = (node: Element, ns: string | null, name: string) =>
  node.namespaceURI === ns && node.localName === name;

const childNamed = (parent: Element, ns: string | null, name: string) =>
  Array.from(parent.children).find((node) => isNamed(node, ns, name));

const attribute = (node: Element | undefined, ns: string | null, name: string) =>
  node?.getAttributeNS(ns, name) ?? null;

const isFallback = (node: Element) =>
  node.namespaceURI === MARKUP_COMPATIBILITY && node.localName === "Fallback";

function isHidden(run: Element, ns: string | null): boolean {
  const props = childNamed(run, ns, "rPr");
  if (!props) return false;
  for (const name of ["vanish", "specVanish"]) {
    const flag = childNamed(props, ns, name);
    if (flag && !OFF.has(attribute(flag, ns, "val") ?? "")) return true;
  }
  const color = attribute(childNamed(props, ns, "color"), ns, "val");
  if (color?.toUpperCase() !== WHITE) return false;
  const highlight = attribute(childNamed(props, ns, "highlight"), ns, "val");
  const shading = attribute(childNamed(props, ns, "shd"), ns, "fill");
  const backed =
    (highlight !== null && highlight !== "none") ||
    (shading !== null && !["auto", WHITE].includes(shading.toUpperCase()));
  return !backed;
}

function collectText(
  node: Element,
  ns: string | null,
  nested: Element[],
): string {
  let text = "";
  for (const child of Array.from(node.children)) {
    if (isFallback(child)) continue;
    if (child.namespaceURI === ns) {
      const name = child.localName;
      if (name === "p") {
        nested.push(child);
        continue;
      }
      if (SKIPPED.has(name)) continue;
      if (name === "r" && isHidden(child, ns)) continue;
      if (name === "t") {
        text += child.textContent ?? "";
        continue;
      }
      if (SPACES.has(name)) {
        text += " ";
        continue;
      }
      if (LINE_BREAKS.has(name)) {
        text += "\n";
        continue;
      }
      if (name === "noBreakHyphen") {
        text += "-";
        continue;
      }
    }
    text += collectText(child, ns, nested);
  }
  return text;
}

function paragraphsOf(body: Element, ns: string | null): DocParagraph[] {
  const out: DocParagraph[] = [];
  let total = 0;
  const emit = (paragraph: Element) => {
    const nested: Element[] = [];
    const text = collectText(paragraph, ns, nested);
    if (text.trim()) {
      total += text.length;
      if (out.length >= DOCX_LIMITS.paragraphs || total > DOCX_LIMITS.text) {
        throw new DocxError("tooLarge");
      }
      const props = childNamed(paragraph, ns, "pPr");
      out.push({
        text,
        style: attribute(props && childNamed(props, ns, "pStyle"), ns, "val") ?? "",
      });
    }
    nested.forEach(emit);
  };
  const visit = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (isFallback(child)) continue;
      if (isNamed(child, ns, "p")) emit(child);
      else if (!(child.namespaceURI === ns && SKIPPED.has(child.localName))) {
        visit(child);
      }
    }
  };
  visit(body);
  return out;
}

const ZIP_FAILURES: Record<ZipError["reason"], DocxFailure> = {
  corrupt: "corrupt",
  encrypted: "legacy",
  unsupported: "corrupt",
  tooLarge: "tooLarge",
};

export async function readDocx(buffer: ArrayBuffer): Promise<DocParagraph[]> {
  const head = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  if (startsWith(head, LEGACY_SIGNATURE)) throw new DocxError("legacy");
  if (!startsWith(head, ZIP_SIGNATURE)) throw new DocxError("notDocx");
  try {
    const zip = openZip(buffer);
    const bytes = await readZipEntry(zip, await mainPart(zip), MAX_PART_BYTES);
    if (!bytes) throw new DocxError("notDocx");
    const root = parseXml(bytes).documentElement;
    if (root.localName !== "document") throw new DocxError("notDocx");
    const body = childNamed(root, root.namespaceURI, "body");
    return body ? paragraphsOf(body, root.namespaceURI) : [];
  } catch (err) {
    if (err instanceof DocxError) throw err;
    if (err instanceof ZipError) throw new DocxError(ZIP_FAILURES[err.reason]);
    throw new DocxError("corrupt", { cause: err });
  }
}
