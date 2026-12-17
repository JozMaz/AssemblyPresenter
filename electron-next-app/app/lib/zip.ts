const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const END_SIZE = 22;
const DIRECTORY_SIZE = 46;
const LOCAL_SIZE = 30;
const MAX_COMMENT = 0xffff;
const ENCRYPTED = 0x1;
const STORED = 0;
const DEFLATED = 8;

export type ZipFailure = "corrupt" | "encrypted" | "unsupported" | "tooLarge";

export class ZipError extends Error {
  readonly reason: ZipFailure;

  constructor(reason: ZipFailure) {
    super(`zip: ${reason}`);
    this.reason = reason;
  }
}

interface ZipEntry {
  flags: number;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

export interface ZipArchive {
  buffer: ArrayBuffer;
  entries: Map<string, ZipEntry>;
}

function fits(buffer: ArrayBuffer, at: number, length: number): boolean {
  return at >= 0 && length >= 0 && at + length <= buffer.byteLength;
}

function findEnd(view: DataView): number {
  const last = view.byteLength - END_SIZE;
  for (let at = last; at >= 0 && at >= last - MAX_COMMENT; at--) {
    if (view.getUint32(at, true) === END_OF_DIRECTORY) return at;
  }
  throw new ZipError("corrupt");
}

export function openZip(buffer: ArrayBuffer): ZipArchive {
  const view = new DataView(buffer);
  const end = findEnd(view);
  const count = view.getUint16(end + 10, true);
  const directorySize = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  if (!fits(buffer, at, directorySize)) throw new ZipError("corrupt");
  const names = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (!fits(buffer, at, DIRECTORY_SIZE)) throw new ZipError("corrupt");
    if (view.getUint32(at, true) !== DIRECTORY_ENTRY) throw new ZipError("corrupt");
    const nameLength = view.getUint16(at + 28, true);
    const skip =
      nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!fits(buffer, at + DIRECTORY_SIZE, skip)) throw new ZipError("corrupt");
    entries.set(names.decode(new Uint8Array(buffer, at + DIRECTORY_SIZE, nameLength)), {
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      compressedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      localOffset: view.getUint32(at + 42, true),
    });
    at += DIRECTORY_SIZE + skip;
  }
  return { buffer, entries };
}

async function inflate(data: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array> {
  const reader = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const pieces: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new ZipError("tooLarge");
      pieces.push(value);
    }
  } catch (err) {
    await reader.cancel().catch(() => undefined);
    throw err instanceof ZipError ? err : new ZipError("corrupt");
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.byteLength;
  }
  return out;
}

export async function readZipEntry(
  zip: ZipArchive,
  name: string,
  limit: number,
): Promise<Uint8Array | null> {
  const entry = zip.entries.get(name);
  if (!entry) return null;
  if (entry.flags & ENCRYPTED) throw new ZipError("encrypted");
  if (entry.size > limit) throw new ZipError("tooLarge");
  if (entry.method === STORED && entry.compressedSize > limit) {
    throw new ZipError("tooLarge");
  }
  const { buffer } = zip;
  const view = new DataView(buffer);
  if (!fits(buffer, entry.localOffset, LOCAL_SIZE)) throw new ZipError("corrupt");
  if (view.getUint32(entry.localOffset, true) !== LOCAL_HEADER) {
    throw new ZipError("corrupt");
  }
  const start =
    entry.localOffset +
    LOCAL_SIZE +
    view.getUint16(entry.localOffset + 26, true) +
    view.getUint16(entry.localOffset + 28, true);
  if (!fits(buffer, start, entry.compressedSize)) throw new ZipError("corrupt");
  const data = new Uint8Array(buffer, start, entry.compressedSize);
  if (entry.method === STORED) return data.slice();
  if (entry.method === DEFLATED) return inflate(data, limit);
  throw new ZipError("unsupported");
}
