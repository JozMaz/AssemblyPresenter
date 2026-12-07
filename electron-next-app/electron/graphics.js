import { ipcMain, protocol, session } from "electron";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { parseRange } from "./httpStatic.js";

export const GRAPHICS_SCHEME = "apmedia";
const GRAPHICS_HOST = "graphics";

const IMAGE_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};

const VIDEO_TYPES = {
  mp4: "video/mp4",
  mov: "video/mp4",
  webm: "video/webm",
  mkv: "video/webm",
  ogv: "video/ogg",
};

const FILE_NAME =
  /^[a-f0-9]{64}(?:-thumb)?\.(?:jpg|png|webp|gif|avif|mp4|mov|webm|mkv|ogv)$/;
const PART_FILE = /^[a-f0-9]{16}\.part$/;
const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
const MAX_CHUNK_BYTES = 64 * 1024 * 1024;
const SPACE_RESERVE_BYTES = 512 * 1024 * 1024;
const VIDEO_IDLE_MS = 120000;
const LIBRARY_VERSION = 1;

let root = null;
let queue = Promise.resolve();
const pinned = new Set();
const videoImports = new Map();

const imagesDir = () => path.join(root, "images");
const libraryPath = () => path.join(root, "library.json");
const backupPath = () => path.join(root, "library.json.bak");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

export function graphicsFilePath(name) {
  if (!root || typeof name !== "string" || !FILE_NAME.test(name)) return null;
  return path.join(imagesDir(), name);
}

export function graphicsMime(name) {
  const ext = path.extname(name).slice(1);
  return IMAGE_TYPES[ext] ?? VIDEO_TYPES[ext] ?? "application/octet-stream";
}

export function registerGraphicsScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: GRAPHICS_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

async function renameWithRetry(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.promises.rename(from, to);
      return;
    } catch (err) {
      const busy = err?.code === "EPERM" || err?.code === "EBUSY" || err?.code === "EACCES";
      if (!busy || attempt >= 6) throw err;
      await wait(40 * (attempt + 1));
    }
  }
}

async function writeAtomic(target, data) {
  const temp = `${target}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.promises.writeFile(temp, data);
  try {
    await renameWithRetry(temp, target);
  } catch (err) {
    await fs.promises.rm(temp, { force: true });
    throw err;
  }
}

function parseLibrary(raw) {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.folders)) {
    throw new Error("not a graphics library");
  }
  return parsed;
}

async function readLibraryFile(file) {
  try {
    return { library: parseLibrary(await fs.promises.readFile(file, "utf8")) };
  } catch (err) {
    if (err?.code === "ENOENT") return { missing: true };
    return { error: err };
  }
}

async function loadLibrary() {
  const main = await readLibraryFile(libraryPath());
  if (main.library) return { ok: true, library: main.library };
  const backup = await readLibraryFile(backupPath());
  if (backup.library) {
    console.warn("[graphics] library.json unreadable, using the backup");
    return { ok: true, library: backup.library };
  }
  if (main.missing && backup.missing) return { ok: true, library: null };
  console.error("[graphics] library could not be read:", main.error ?? backup.error);
  return { ok: false, error: String(main.error?.message ?? backup.error?.message) };
}

async function saveLibrary(library) {
  if (!library || typeof library !== "object" || !Array.isArray(library.folders)) {
    return false;
  }
  const body = JSON.stringify(
    { version: LIBRARY_VERSION, folders: library.folders },
    null,
    2,
  );
  try {
    await fs.promises.mkdir(root, { recursive: true });
    if (fs.existsSync(libraryPath())) {
      await fs.promises.copyFile(libraryPath(), backupPath());
    }
    await writeAtomic(libraryPath(), body);
    return true;
  } catch (err) {
    console.error("[graphics] save failed:", err);
    return false;
  }
}

const toBuffer = (data) => {
  if (Buffer.isBuffer(data)) return data;
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  return null;
};

async function writeImageFile(name, buffer) {
  const target = path.join(imagesDir(), name);
  if (fs.existsSync(target)) {
    const stat = await fs.promises.stat(target);
    if (stat.size === buffer.length) return;
  }
  await writeAtomic(target, buffer);
}

async function importImage(payload) {
  const data = toBuffer(payload?.data);
  const thumb = toBuffer(payload?.thumb);
  const ext = String(payload?.ext ?? "");
  if (!data || !thumb || !IMAGE_TYPES[ext]) return null;
  if (data.length === 0 || data.length > MAX_IMPORT_BYTES) return null;
  if (thumb.length === 0 || thumb.length > MAX_IMPORT_BYTES) return null;
  const hash = crypto.createHash("sha256").update(data).digest("hex");
  const file = `${hash}.${ext}`;
  const thumbFile = `${hash}-thumb.jpg`;
  pinned.add(file);
  pinned.add(thumbFile);
  try {
    await fs.promises.mkdir(imagesDir(), { recursive: true });
    await writeImageFile(file, data);
    await writeImageFile(thumbFile, thumb);
    return { file, thumb: thumbFile };
  } catch (err) {
    console.error("[graphics] import failed:", err);
    return null;
  }
}

async function freeBytes(dir) {
  try {
    const stat = await fs.promises.statfs(dir);
    return stat.bavail * stat.bsize;
  } catch {
    return Infinity;
  }
}

function touchVideoImport(token) {
  const job = videoImports.get(token);
  if (!job) return null;
  clearTimeout(job.idle);
  job.idle = setTimeout(() => void abortVideoImport(token), VIDEO_IDLE_MS);
  return job;
}

async function beginVideoImport(payload) {
  const ext = String(payload?.ext ?? "");
  const size = Number(payload?.size);
  if (!VIDEO_TYPES[ext] || !Number.isSafeInteger(size) || size <= 0) {
    return { ok: false, reason: "failed" };
  }
  try {
    await fs.promises.mkdir(imagesDir(), { recursive: true });
    if ((await freeBytes(imagesDir())) < size + SPACE_RESERVE_BYTES) {
      return { ok: false, reason: "noSpace" };
    }
    const token = crypto.randomBytes(8).toString("hex");
    const temp = path.join(imagesDir(), `${token}.part`);
    const handle = await fs.promises.open(temp, "w");
    videoImports.set(token, {
      ext,
      size,
      temp,
      handle,
      written: 0,
      hash: crypto.createHash("sha256"),
      busy: Promise.resolve(),
      idle: null,
    });
    touchVideoImport(token);
    return { ok: true, token };
  } catch (err) {
    console.error("[graphics] video import could not start:", err);
    return { ok: false, reason: "failed" };
  }
}

function writeVideoChunk(token, data) {
  const job = touchVideoImport(token);
  const chunk = toBuffer(data);
  if (!job || !chunk || chunk.length === 0 || chunk.length > MAX_CHUNK_BYTES) {
    return Promise.resolve(false);
  }
  const run = job.busy.then(async () => {
    if (!videoImports.has(token)) return false;
    if (job.written + chunk.length > job.size) return false;
    await job.handle.write(chunk);
    job.hash.update(chunk);
    job.written += chunk.length;
    return true;
  });
  job.busy = run.catch(() => false);
  return run.catch((err) => {
    console.error("[graphics] video chunk failed:", err);
    return false;
  });
}

async function closeVideoImport(token) {
  const job = videoImports.get(token);
  if (!job) return null;
  videoImports.delete(token);
  clearTimeout(job.idle);
  await job.busy;
  try {
    await job.handle.close();
  } catch {
    return job;
  }
  return job;
}

async function abortVideoImport(token) {
  const job = await closeVideoImport(token);
  if (job) await fs.promises.rm(job.temp, { force: true });
  return true;
}

async function finishVideoImport(token, thumbData) {
  const thumb = toBuffer(thumbData);
  const job = await closeVideoImport(token);
  if (!job) return null;
  try {
    if (!thumb || thumb.length === 0 || thumb.length > MAX_IMPORT_BYTES) {
      throw new Error("missing video thumbnail");
    }
    if (job.written !== job.size) throw new Error("video copy incomplete");
    const hash = job.hash.digest("hex");
    const file = `${hash}.${job.ext}`;
    const thumbFile = `${hash}-thumb.jpg`;
    const target = path.join(imagesDir(), file);
    pinned.add(file);
    pinned.add(thumbFile);
    const existing = await fs.promises.stat(target).catch(() => null);
    if (existing && existing.size === job.size) {
      await fs.promises.rm(job.temp, { force: true });
    } else {
      await renameWithRetry(job.temp, target);
    }
    await writeImageFile(thumbFile, thumb);
    return { file, thumb: thumbFile };
  } catch (err) {
    console.error("[graphics] video import failed:", err);
    await fs.promises.rm(job.temp, { force: true });
    return null;
  }
}

async function removeLeftoverParts() {
  let names = [];
  try {
    names = await fs.promises.readdir(imagesDir());
  } catch {
    return;
  }
  for (const name of names) {
    if (!PART_FILE.test(name)) continue;
    if (videoImports.has(name.slice(0, -".part".length))) continue;
    await fs.promises.rm(path.join(imagesDir(), name), { force: true });
  }
}

function referencedFiles(library) {
  const names = new Set();
  for (const folder of library.folders) {
    for (const image of Array.isArray(folder?.images) ? folder.images : []) {
      if (typeof image?.file === "string") names.add(image.file);
      if (typeof image?.thumb === "string") names.add(image.thumb);
    }
  }
  return names;
}

async function collectUnused(release) {
  for (const name of Array.isArray(release) ? release : []) {
    pinned.delete(name);
  }
  const saved = await readLibraryFile(libraryPath());
  if (!saved.library) return 0;
  const used = referencedFiles(saved.library);
  for (const name of pinned) used.add(name);
  let names = [];
  try {
    names = await fs.promises.readdir(imagesDir());
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    if (!FILE_NAME.test(name) || used.has(name)) continue;
    try {
      await fs.promises.rm(path.join(imagesDir(), name), { force: true });
      removed++;
    } catch (err) {
      console.warn("[graphics] could not remove", name, err);
    }
  }
  return removed;
}

export function handleGraphicsProtocol(target = session.defaultSession) {
  target.protocol.handle(GRAPHICS_SCHEME, async (request) => {
    const url = new URL(request.url);
    let name = "";
    try {
      name = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    } catch {
      return new Response(null, { status: 404 });
    }
    const file =
      url.hostname === GRAPHICS_HOST ? graphicsFilePath(name) : null;
    if (!file) return new Response(null, { status: 404 });
    try {
      const stat = await fs.promises.stat(file);
      if (!stat.isFile()) return new Response(null, { status: 404 });
      const headers = {
        "Content-Type": graphicsMime(name),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Accept-Ranges": "bytes",
      };
      const range = parseRange(request.headers.get("range"), stat.size);
      if (range?.invalid) {
        return new Response(null, {
          status: 416,
          headers: { ...headers, "Content-Range": `bytes */${stat.size}` },
        });
      }
      if (!range && stat.size <= MAX_IMPORT_BYTES && !VIDEO_TYPES[path.extname(name).slice(1)]) {
        return new Response(await fs.promises.readFile(file), {
          headers: { ...headers, "Content-Length": String(stat.size) },
        });
      }
      const start = range ? range.start : 0;
      const end = range ? range.end : stat.size - 1;
      const body =
        stat.size === 0
          ? null
          : Readable.toWeb(fs.createReadStream(file, { start, end }));
      return new Response(body, {
        status: range ? 206 : 200,
        headers: {
          ...headers,
          "Content-Length": String(stat.size === 0 ? 0 : end - start + 1),
          ...(range
            ? { "Content-Range": `bytes ${start}-${end}/${stat.size}` }
            : {}),
        },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

export function initGraphics(dir) {
  root = dir;
  void enqueue(async () => {
    await removeLeftoverParts();
    return collectUnused([]);
  });
  ipcMain.handle("graphics-load", () => enqueue(loadLibrary));
  ipcMain.handle("graphics-save", (_, library) =>
    enqueue(() => saveLibrary(library)),
  );
  ipcMain.handle("graphics-import", (_, payload) => importImage(payload));
  ipcMain.handle("graphics-collect", (_, release) =>
    enqueue(() => collectUnused(release)),
  );
  ipcMain.handle("graphics-video-begin", (_, payload) =>
    beginVideoImport(payload),
  );
  ipcMain.handle("graphics-video-chunk", (_, token, data) =>
    writeVideoChunk(String(token), data),
  );
  ipcMain.handle("graphics-video-finish", (_, token, thumb) =>
    finishVideoImport(String(token), thumb),
  );
  ipcMain.handle("graphics-video-abort", (_, token) =>
    abortVideoImport(String(token)),
  );
}
