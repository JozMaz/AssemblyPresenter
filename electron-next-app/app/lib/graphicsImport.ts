import type { GraphicExt, GraphicImage } from "./graphics";
import { newOwnId } from "./ownItems";

export type ImportFailure =
  | "unsupported"
  | "heic"
  | "tooLarge"
  | "failed"
  | "unavailable";

export type ImportResult =
  | { ok: true; image: GraphicImage }
  | { ok: false; reason: ImportFailure };

const KEPT_TYPES: Record<string, GraphicExt> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const CONVERTED_TYPES = new Set(["image/bmp", "image/x-ms-bmp"]);

const EXTENSION_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
};

export const ACCEPT_IMAGES = [
  ...new Set([
    ...Object.keys(KEPT_TYPES),
    ...CONVERTED_TYPES,
    ...Object.keys(EXTENSION_TYPES).map((ext) => `.${ext}`),
  ]),
].join(",");

const MAX_EDGE = 4096;
const THUMB_EDGE = 640;
const MAX_PIXELS = 80_000_000;
const KEEP_MAX_BYTES = 40 * 1024 * 1024;
const PHOTO_QUALITY = 0.92;
const THUMB_QUALITY = 0.85;

const fail = (reason: ImportFailure): ImportResult => ({ ok: false, reason });

function mimeOf(file: File): string {
  const type = file.type.toLowerCase();
  if (type === "image/jpg" || type === "image/pjpeg") return "image/jpeg";
  if (type) return type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? "";
}

const displayName = (name: string): string =>
  name.replace(/\.[^.]+$/, "").trim() || name;

const fitInside = (width: number, height: number, edge: number) => {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

function readSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (size: { width: number; height: number } | null) => {
      URL.revokeObjectURL(url);
      resolve(size);
    };
    img.onload = () =>
      done({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => done(null);
    img.src = url;
  });
}

async function decode(file: File): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
}

async function drawScaled(
  source: ImageBitmap,
  size: { width: number; height: number },
  type: string,
  quality: number,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  if (type === "image/jpeg") {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, size.width, size.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas.convertToBlob({ type, quality });
}

const reencodedType = (type: string): string =>
  type === "image/jpeg"
    ? "image/jpeg"
    : CONVERTED_TYPES.has(type)
      ? "image/png"
      : "image/webp";

const EXT_OF: Record<string, GraphicExt> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const bytesOf = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await blob.arrayBuffer());

export async function importImageFile(file: File): Promise<ImportResult> {
  const api = window.api;
  if (!api?.graphicsImport) return fail("unavailable");

  const type = mimeOf(file);
  if (type === "image/heic" || type === "image/heif") return fail("heic");
  const keptExt = KEPT_TYPES[type];
  if (!keptExt && !CONVERTED_TYPES.has(type)) return fail("unsupported");

  const size = await readSize(file);
  if (!size || !size.width || !size.height) return fail("unsupported");
  if (size.width * size.height > MAX_PIXELS) return fail("tooLarge");

  const bitmap = await decode(file);
  if (!bitmap) return fail("unsupported");

  try {
    const { width, height } = bitmap;
    const keep =
      !!keptExt &&
      Math.max(width, height) <= MAX_EDGE &&
      file.size <= KEEP_MAX_BYTES;

    let data: Blob = file;
    let ext: GraphicExt = keptExt ?? "png";
    let stored = { width, height };
    if (!keep) {
      const outType = reencodedType(type);
      stored = fitInside(width, height, MAX_EDGE);
      data = await drawScaled(bitmap, stored, outType, PHOTO_QUALITY);
      ext = EXT_OF[outType];
    }

    const thumb = await drawScaled(
      bitmap,
      fitInside(width, height, THUMB_EDGE),
      "image/jpeg",
      THUMB_QUALITY,
    );

    const saved = await api.graphicsImport({
      data: await bytesOf(data),
      ext,
      thumb: await bytesOf(thumb),
    });
    if (!saved) return fail("failed");

    return {
      ok: true,
      image: {
        id: newOwnId(),
        file: saved.file,
        thumb: saved.thumb,
        width: stored.width,
        height: stored.height,
        zoom: 1,
        name: displayName(file.name),
      },
    };
  } catch (err) {
    console.error("Image import failed", file.name, err);
    return fail("failed");
  } finally {
    bitmap.close();
  }
}

export const hasDraggedFiles = (e: React.DragEvent | DragEvent): boolean =>
  Array.from(e.dataTransfer?.types ?? []).includes("Files");
