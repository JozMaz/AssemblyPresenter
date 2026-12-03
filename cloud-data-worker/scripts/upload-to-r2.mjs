#!/usr/bin/env node

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const APP_ROOT = path.join(ROOT, "..", "electron-next-app");
const BUCKET = "choirpresenter-data";

const SONGBOOK_FILES = new Set([
  "new-song.json",
  "new-song-pl-gb.json",
  "pielgrzym.json",
  "roboczy.json",
  "children.json",
]);

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
};

const forceAll = flag("--all");
const dryRun = flag("--dry-run");
const includeSongs = flag("--include-songs");
const GROUPS = ["bibles", "messages", "songs"];
const only = option("--only");
const groups = new Set(only ? only.split(",").map((g) => g.trim()) : GROUPS);
for (const g of groups) {
  if (!GROUPS.includes(g)) {
    console.error(`Unknown group in --only: ${g} (use ${GROUPS.join(", ")})`);
    process.exit(1);
  }
}
if (groups.has("songs") && !includeSongs) {
  if (only) {
    console.error(
      "Songs are never uploaded without --include-songs: the app saves song edits straight to the cloud, so a local copy is usually older.",
    );
    process.exit(1);
  }
  groups.delete("songs");
}

const SONGS_PREFIX = "data/songs/";
const isSongKey = (key) => key.startsWith(SONGS_PREFIX);

const MAPPINGS = [
  {
    group: "bibles",
    srcDir: path.join(APP_ROOT, "api/Bibles"),
    keyPrefix: "data/bibles/",
    filter: (n) => n.endsWith(".json"),
  },
  {
    group: "messages",
    srcDir: path.join(APP_ROOT, "api/Messages"),
    keyPrefix: "data/messages/",
    filter: (n) => n === "pl-titles.json",
    rename: () => "titles.json",
  },
  {
    group: "messages",
    srcDir: path.join(APP_ROOT, "api/Messages/pl-texts"),
    keyPrefix: "data/messages/texts/",
    filter: (n) => n.endsWith(".json") && n !== "index.json",
  },
  {
    group: "songs",
    srcDir: path.join(APP_ROOT, "api/SongBooks"),
    keyPrefix: "data/songs/",
    filter: (n) => SONGBOOK_FILES.has(n),
  },
];

function md5File(file) {
  const h = createHash("md5");
  h.update(fs.readFileSync(file));
  return h.digest("hex");
}

function collectFiles() {
  const files = [];
  for (const m of MAPPINGS) {
    if (!groups.has(m.group)) continue;
    if (!fs.existsSync(m.srcDir)) {
      console.warn(`Skipping missing dir: ${m.srcDir}`);
      continue;
    }
    for (const name of fs.readdirSync(m.srcDir)) {
      if (!m.filter(name)) continue;
      const srcPath = path.join(m.srcDir, name);
      const stat = fs.statSync(srcPath);
      if (!stat.isFile()) continue;
      const outName = m.rename ? m.rename(name) : name;
      const key = m.keyPrefix + outName;
      files.push({
        localPath: srcPath,
        key,
        size: stat.size,
        hash: md5File(srcPath),
      });
    }
  }
  return files;
}

const ATTEMPTS = 4;
const RETRY_DELAY_MS = 5000;

const pause = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function putObject(key, localPath) {
  const cmd = `npx wrangler r2 object put "${BUCKET}/${key}" --file="${localPath}" --content-type="application/json" --remote`;
  for (let attempt = 1; ; attempt++) {
    try {
      execSync(cmd, { stdio: ["ignore", "pipe", "pipe"] });
      return;
    } catch (err) {
      if (attempt === ATTEMPTS) throw err;
      process.stdout.write(`retry ${attempt}/${ATTEMPTS - 1} ... `);
      pause(RETRY_DELAY_MS * attempt);
    }
  }
}

function uploadOne(file) {
  if (isSongKey(file.key) && !includeSongs) {
    throw new Error(`Refusing to upload a song file: ${file.key}`);
  }
  putObject(file.key, file.localPath);
}

function uploadManifest(manifest) {
  const tmp = path.join(ROOT, ".manifest.tmp.json");
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2));
  try {
    putObject("manifest.json", tmp);
  } finally {
    fs.unlinkSync(tmp);
  }
}

async function cloudHash(key) {
  try {
    const res = await fetch(`${WORKER_URL}/${key}`, { cache: "no-store" });
    await res.body?.cancel();
    if (!res.ok) return null;
    return (res.headers.get("etag") || "").replace(/^W\//, "").replace(/"/g, "");
  } catch {
    return null;
  }
}

const WORKER_URL =
  process.env.WORKER_URL ||
  "https://choirpresenter-data.joz-maz-work.workers.dev";

async function fetchRemoteManifest() {
  const res = await fetch(`${WORKER_URL}/manifest.json?_t=${Date.now()}`, {
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`manifest.json → HTTP ${res.status}`);
  return await res.json();
}

const songEntries = (files) =>
  JSON.stringify(
    Object.entries(files)
      .filter(([key]) => isSongKey(key))
      .sort(([a], [b]) => a.localeCompare(b)),
  );

const version = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");

console.log(`Upload to R2 bucket "${BUCKET}" — version ${version}`);
console.log(`Groups: ${[...groups].join(", ") || "none"}`);
console.log(forceAll ? "Mode: FULL (--all)" : "Mode: differential (skip unchanged)");
if (dryRun) console.log("DRY RUN — nothing is written to the cloud.");

let remoteManifest;
try {
  remoteManifest = await fetchRemoteManifest();
} catch (err) {
  console.error(
    `Could not read the cloud manifest (${err.message}). Stopping: a manifest written without it would drop every file it does not know about.`,
  );
  process.exit(1);
}
const remoteFiles = remoteManifest?.files || {};
const songsBefore = songEntries(remoteFiles);
console.log(
  remoteManifest
    ? `Remote manifest version: ${remoteManifest.version} (${Object.keys(remoteFiles).length} files, ${Object.keys(remoteFiles).filter(isSongKey).length} song files)`
    : "No remote manifest yet.",
);

const files = collectFiles();
console.log(`Found ${files.length} local files. Comparing…`);

let totalBytes = 0;
let uploaded = 0;
let skipped = 0;
let present = 0;
let i = 0;
const uploadedFiles = [];
for (const f of files) {
  i++;
  const remote = remoteFiles[f.key];
  const unchanged =
    remote && remote.hash === f.hash && remote.size === f.size;
  if (unchanged && !forceAll) {
    skipped++;
    if (i % 50 === 0 || i === files.length)
      process.stdout.write(`  skipped ${skipped} unchanged so far…\r`);
    continue;
  }
  process.stdout.write(
    `[${i}/${files.length}] ${f.key} (${(f.size / 1024).toFixed(1)} KB) ... `,
  );
  if (!forceAll && (await cloudHash(f.key)) === f.hash) {
    console.log("already in cloud");
    uploadedFiles.push(f);
    present++;
    continue;
  }
  if (dryRun) {
    console.log("would upload");
    uploadedFiles.push(f);
    uploaded++;
    totalBytes += f.size;
    continue;
  }
  try {
    uploadOne(f);
    uploadedFiles.push(f);
    console.log("OK");
    uploaded++;
    totalBytes += f.size;
  } catch (err) {
    console.log("FAILED");
    console.error(err.message || err);
    process.exit(1);
  }
}
console.log("");
console.log(
  `Uploaded ${uploaded}, already in cloud ${present}, skipped ${skipped} unchanged.`,
);

if (uploadedFiles.length === 0) {
  console.log("Nothing changed. Manifest stays as-is on cloud.");
} else {
  const mergedFiles = { ...remoteFiles };
  for (const f of uploadedFiles) {
    mergedFiles[f.key] = { hash: f.hash, size: f.size };
  }
  if (!includeSongs && songEntries(mergedFiles) !== songsBefore) {
    console.error(
      "Stopping before the manifest: its song entries would change, and songs are not part of this upload.",
    );
    process.exit(1);
  }
  const manifest = {
    version,
    generatedAt: new Date().toISOString(),
    files: mergedFiles,
  };
  if (dryRun) {
    console.log(
      `\nWould upload manifest.json (${Object.keys(mergedFiles).length} entries). Song entries unchanged.`,
    );
    process.exit(0);
  }
  console.log(`\nUploading manifest.json (${Object.keys(mergedFiles).length} entries) ...`);
  uploadManifest(manifest);
  console.log(
    `Done. Uploaded ${uploaded} files (${(totalBytes / 1024 / 1024).toFixed(1)} MB), skipped ${skipped}.`,
  );
  console.log(`Manifest version: ${version}`);

  const after = await fetchRemoteManifest();
  const songCount = Object.keys(after?.files ?? {}).filter(isSongKey).length;
  if (!includeSongs && songEntries(after?.files ?? {}) !== songsBefore) {
    console.error("WARNING: song entries in the cloud manifest differ from before the upload.");
    process.exit(1);
  }
  console.log(`Verified: ${songCount} song files in the cloud manifest are unchanged.`);
}
