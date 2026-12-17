import fs from "fs";
import path from "path";
import { isDeepStrictEqual } from "util";
import { writeAtomic } from "./atomicFile.js";
import { md5 } from "./dataLedger.js";
import { guessBase, mergeBooks, parseBook } from "./songMerge.js";

const GET_TIMEOUT_MS = 20000;
const PUT_TIMEOUT_MS = 30000;
const MAX_ATTEMPTS = 3;

const NOT_WRITTEN = { localOk: false, cloudOk: null };

const opaqueTag = (etag) => etag?.replace(/^W\//, "").replace(/^"|"$/g, "");

async function readText(file) {
  try {
    return await fs.promises.readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
}

async function writeText(file, text) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await writeAtomic(file, text, "utf8");
}

export function createSongbookStore({
  locate,
  cloudUrl,
  backupDir,
  readToken,
  ledger,
  request = fetch,
}) {
  let queue = Promise.resolve();

  const inTurn = (task) => {
    const run = queue.then(task);
    queue = run.catch(() => {});
    return run;
  };

  async function backup(place, reason, text) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const name = `${path.basename(place.file, ".json")}-${stamp}-${reason}.json`;
    await writeText(path.join(backupDir, name), text);
    console.warn(`[songbooks] ${reason}: kept a copy in ${name}`);
  }

  async function readLocal(place) {
    const raw = await readText(place.file);
    if (raw === null) return null;
    const book = parseBook(raw);
    if (book) return { raw, book };
    await backup(place, "damaged", raw);
    return null;
  }

  const urlOf = (key) =>
    `${cloudUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;

  async function download(key) {
    try {
      const res = await request(`${urlOf(key)}?_t=${Date.now()}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
        signal: AbortSignal.timeout(GET_TIMEOUT_MS),
      });
      if (res.status === 404) return { status: "none" };
      if (!res.ok) throw new Error(`status ${res.status}`);
      const raw = await res.text();
      const book = parseBook(raw);
      if (!book) throw new Error("not a songbook");
      const tag = opaqueTag(res.headers.get("etag"));
      return { status: "ok", raw, book, tag };
    } catch (err) {
      console.error(`[songbooks] could not read ${key} from the cloud:`, err);
      return { status: "failed" };
    }
  }

  async function upload(key, body, cloud, token) {
    const condition =
      cloud.status === "none"
        ? { "If-None-Match": "*" }
        : cloud.tag
          ? { "If-Match": `"${cloud.tag}"` }
          : {};
    try {
      const res = await request(urlOf(key), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...condition,
        },
        body,
        signal: AbortSignal.timeout(PUT_TIMEOUT_MS),
      });
      if (res.ok) return "saved";
      if (res.status === 412) return "changed";
      throw new Error(`status ${res.status}: ${await res.text()}`);
    } catch (err) {
      console.error(`[songbooks] could not save ${key} to the cloud:`, err);
      return "failed";
    }
  }

  async function readBase(place, local) {
    if (!place.key || !local) return null;
    if (md5(local.raw) === (await ledger.hashOf(place.key))) return local.book;
    return parseBook(await readText(place.base));
  }

  async function combine(place, local, base, cloud) {
    if (!local) return cloud.book;
    const cloudIsBase =
      !base && md5(cloud.raw) === (await ledger.hashOf(place.key));
    const known = cloudIsBase ? cloud.book : base;
    const { book, conflicts } = mergeBooks(
      known ?? guessBase(local.book, cloud.book),
      local.book,
      cloud.book,
    );
    if (!known || conflicts.length > 0) {
      await backup(place, known ? "conflict" : "unknown-base", local.raw);
    }
    return book;
  }

  async function store(place, text, baseText) {
    await writeText(place.file, text);
    if (place.key && baseText) await writeText(place.base, baseText);
  }

  const asBaseText = (book) => (book ? JSON.stringify(book) : null);

  const format = (place, book) =>
    JSON.stringify(book, null, 2) + (place.key ? "" : "\n");

  async function commit(place, name, change) {
    const local = await readLocal(place);
    const base = await readBase(place, local);
    const token = place.key ? await readToken() : null;

    for (let attempt = 1; ; attempt++) {
      const cloud = token ? await download(place.key) : { status: "off" };
      const synced = cloud.status === "ok";
      const empty = { name, songs: [] };
      const current = synced
        ? await combine(place, local, base, cloud)
        : (local?.book ?? empty);
      const knownBase = synced ? cloud.raw : asBaseText(local ? base : empty);

      const outcome = change(current);
      if (outcome.refused) {
        console.error(`[songbooks] refused to replace ${place.file}`);
        return { ...NOT_WRITTEN, refused: true };
      }
      if (outcome.conflict) {
        if (synced) await store(place, format(place, current), cloud.raw);
        return { ...NOT_WRITTEN, conflict: true, book: current };
      }
      if (outcome.replaced && current.songs.length > 0) {
        await backup(place, "replaced", format(place, current));
      }

      const body = format(place, outcome.book);
      const canUpload = synced || cloud.status === "none";
      const sent = canUpload
        ? await upload(place.key, body, cloud, token)
        : "failed";
      if (sent === "changed" && attempt < MAX_ATTEMPTS) continue;

      const uploaded = sent === "saved";
      await store(place, body, uploaded ? body : knownBase);
      if (uploaded) await ledger.record(place.key, body);
      else if (place.key && !local && !synced) await ledger.forget(place.key);
      return {
        localOk: true,
        cloudOk: token ? uploaded : null,
        book: outcome.book,
      };
    }
  }

  async function write(book, name, change) {
    const place = locate(book);
    if (!place) return NOT_WRITTEN;
    try {
      return await commit(place, name, change);
    } catch (err) {
      console.error(`[songbooks] could not save ${book}:`, err);
      return NOT_WRITTEN;
    }
  }

  async function receive(place, raw) {
    const book = parseBook(raw);
    if (!book) {
      console.error(`[songbooks] ignored a damaged download of ${place.key}`);
      return false;
    }
    const local = await readLocal(place);
    const base = await readBase(place, local);
    const merged = await combine(place, local, base, { raw, book });
    const unchanged = isDeepStrictEqual(merged, book);
    await store(place, unchanged ? raw : format(place, merged), raw);
    return true;
  }

  return {
    change: (book, name, change) => inTurn(() => write(book, name, change)),
    receive: (place, raw) => inTurn(() => receive(place, raw)),
  };
}
