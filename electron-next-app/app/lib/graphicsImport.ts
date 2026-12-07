import {
  VIDEO_MIME,
  type GraphicExt,
  type GraphicImage,
  type VideoExt,
} from "./graphics";
import { newOwnId } from "./ownItems";

export type ImportFailure =
  | "unsupported"
  | "heic"
  | "tooLarge"
  | "failed"
  | "unavailable"
  | "video"
  | "noSpace";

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

const VIDEO_EXTENSIONS: Record<string, VideoExt> = {
  mp4: "mp4",
  m4v: "mp4",
  mov: "mov",
  qt: "mov",
  webm: "webm",
  mkv: "mkv",
  ogv: "ogv",
};

const VIDEO_TYPES: Record<string, VideoExt> = {
  "video/mp4": "mp4",
  "video/x-m4v": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "video/ogg": "ogv",
};

export const ACCEPT_IMAGES = [
  ...new Set([
    ...Object.keys(KEPT_TYPES),
    ...CONVERTED_TYPES,
    ...Object.keys(EXTENSION_TYPES).map((ext) => `.${ext}`),
    ...Object.keys(VIDEO_TYPES),
    ...Object.keys(VIDEO_EXTENSIONS).map((ext) => `.${ext}`),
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

const VIDEO_CHUNK_BYTES = 8 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 20000;
const STEP_TIMEOUT_MS = 8000;
const THUMB_AT_S = 1;
const THUMB_SHARE = 0.1;
const HAVE_CURRENT_DATA = 2;

function videoExtOf(file: File): VideoExt | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_EXTENSIONS[ext] ?? VIDEO_TYPES[file.type.toLowerCase()] ?? null;
}

const OTHER_VIDEO_EXTENSIONS = new Set([
  "avi",
  "wmv",
  "flv",
  "mpg",
  "mpeg",
  "3gp",
  "mts",
  "m2ts",
  "vob",
]);

export const isVideoUpload = (file: File): boolean =>
  videoExtOf(file) !== null ||
  file.type.toLowerCase().startsWith("video/") ||
  OTHER_VIDEO_EXTENSIONS.has(file.name.split(".").pop()?.toLowerCase() ?? "");

function nextEvent(
  target: HTMLMediaElement,
  names: string[],
  timeoutMs = STEP_TIMEOUT_MS,
): Promise<string> {
  return new Promise((resolve) => {
    const done = (name: string) => {
      clearTimeout(timer);
      for (const n of names) target.removeEventListener(n, handlers[n]);
      resolve(name);
    };
    const handlers: Record<string, () => void> = {};
    for (const n of names) {
      handlers[n] = () => done(n);
      target.addEventListener(n, handlers[n]);
    }
    const timer = setTimeout(() => done("timeout"), timeoutMs);
  });
}

async function seekVideo(video: HTMLVideoElement, seconds: number) {
  const seeked = nextEvent(video, ["seeked", "error"]);
  video.currentTime = seconds;
  if ((await seeked) !== "seeked") return false;
  if (video.readyState >= HAVE_CURRENT_DATA) return true;
  return (await nextEvent(video, ["loadeddata", "canplay", "error"])) !== "error";
}

async function measureDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration)) return video.duration;
  const changed = nextEvent(video, ["durationchange", "seeked", "error"]);
  video.currentTime = Number.MAX_SAFE_INTEGER;
  await changed;
  return Number.isFinite(video.duration) ? video.duration : 0;
}

interface VideoProbe {
  width: number;
  height: number;
  duration: number;
  thumb: Blob;
}

async function readVideo(
  video: HTMLVideoElement,
): Promise<VideoProbe | null> {
  if ((await nextEvent(video, ["loadedmetadata", "error"])) !== "loadedmetadata") {
    return null;
  }
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;
  const duration = await measureDuration(video);
  const at = duration > 0 ? Math.min(THUMB_AT_S, duration * THUMB_SHARE) : 0;
  if (!(await seekVideo(video, at))) return null;
  if (video.error) return null;
  const size = fitInside(width, height, THUMB_EDGE);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, 0, 0, size.width, size.height);
  const thumb = await canvas.convertToBlob({
    type: "image/jpeg",
    quality: THUMB_QUALITY,
  });
  return { width, height, duration, thumb };
}

async function probeVideo(file: File, mime: string): Promise<VideoProbe | null> {
  const url = URL.createObjectURL(new Blob([file], { type: mime }));
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PROBE_TIMEOUT_MS);
  });
  try {
    const reading = readVideo(video);
    video.src = url;
    return await Promise.race([reading, timeout]);
  } catch (err) {
    console.error("Video check failed", file.name, err);
    return null;
  } finally {
    clearTimeout(timer);
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function importVideoFile(
  file: File,
  onProgress?: (share: number) => void,
): Promise<ImportResult> {
  const api = window.api;
  if (!api?.graphicsVideoBegin) return fail("unavailable");
  const ext = videoExtOf(file);
  if (!ext || file.size === 0) return fail("video");

  const probe = await probeVideo(file, VIDEO_MIME[ext]);
  if (!probe) return fail("video");

  const start = await api.graphicsVideoBegin({ ext, size: file.size });
  if (!start.ok) return fail(start.reason === "noSpace" ? "noSpace" : "failed");

  try {
    onProgress?.(0);
    for (let offset = 0; offset < file.size; offset += VIDEO_CHUNK_BYTES) {
      const chunk = new Uint8Array(
        await file.slice(offset, offset + VIDEO_CHUNK_BYTES).arrayBuffer(),
      );
      if (!(await api.graphicsVideoChunk(start.token, chunk))) {
        throw new Error("the copy was refused");
      }
      onProgress?.(Math.min(1, (offset + chunk.length) / file.size));
    }
    const saved = await api.graphicsVideoFinish(
      start.token,
      await bytesOf(probe.thumb),
    );
    if (!saved) return fail("failed");
    return {
      ok: true,
      image: {
        id: newOwnId(),
        file: saved.file,
        thumb: saved.thumb,
        width: probe.width,
        height: probe.height,
        zoom: 1,
        name: displayName(file.name),
        duration: probe.duration,
      },
    };
  } catch (err) {
    console.error("Video import failed", file.name, err);
    void api.graphicsVideoAbort(start.token);
    return fail("failed");
  }
}

export const importGraphicFile = (
  file: File,
  onProgress?: (share: number) => void,
): Promise<ImportResult> =>
  isVideoUpload(file) ? importVideoFile(file, onProgress) : importImageFile(file);

export const hasDraggedFiles = (e: React.DragEvent | DragEvent): boolean =>
  Array.from(e.dataTransfer?.types ?? []).includes("Files");
