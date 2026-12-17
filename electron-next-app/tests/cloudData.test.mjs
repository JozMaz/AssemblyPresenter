import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  NO_CACHE_ERROR,
  applyUpdate,
  bootstrap,
  getLastManifest,
  parseManifest,
  planSync,
  settleSync,
} from "../app/lib/cloudData.ts";
import { dataFileNames } from "../app/lib/access.ts";

const SONGS = "data/songs/pielgrzym.json";
const BIBLE = "data/bibles/Uwspółcześniona Biblia Gdańska.json";
const SERMON_A = "data/messages/texts/47-0412.json";
const SERMON_B = "data/messages/texts/65-1127B.json";
const TITLES = "data/messages/titles.json";

const EVERYTHING = { songbooks: ["pielgrzym"], bibles: ["gdanska"], messages: true };

const entry = (hash) => ({ hash, size: hash.length });

const manifest = (version, files) => ({
  version,
  generatedAt: `${version}T00:00:00Z`,
  files: Object.fromEntries(Object.entries(files).map(([key, hash]) => [key, entry(hash)])),
});

function fakeApi({ remote, local = null, disk = {}, failFetch = [], failWrite = [], rejectFetch = [] }) {
  const files = new Map(Object.entries(disk));
  if (local) files.set("manifest.json", JSON.stringify(local));
  const fetched = [];
  const api = {
    dataLocalMode: async () => false,
    dataFetchManifest: async () => (remote ? JSON.stringify(remote) : null),
    dataReadLocal: async (key) => files.get(key) ?? null,
    dataHasFiles: async (keys) => keys.map((key) => files.has(key)),
    dataFetchCloud: async (key) => {
      fetched.push(key);
      if (rejectFetch.includes(key)) throw new Error("ipc gone");
      if (failFetch.includes(key)) return null;
      return `new ${key}`;
    },
    dataWriteLocal: async (key, content) => {
      if (failWrite.includes(key)) return false;
      files.set(key, content);
      return true;
    },
  };
  return { api, files, fetched, saved: () => JSON.parse(files.get("manifest.json") ?? "null") };
}

const run = (selection = EVERYTHING) => bootstrap(() => {}, selection);

describe("planSync", () => {
  it("fetches what changed, what is missing and nothing else", () => {
    const remote = manifest("v2", { [SONGS]: "s2", [BIBLE]: "b1", [TITLES]: "t1" }).files;
    const ledger = manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }).files;
    const plan = planSync(remote, ledger, new Set([SONGS, BIBLE]), EVERYTHING);
    assert.deepEqual(plan.toFetch.sort(), [SONGS, TITLES].sort());
    assert.equal(plan.ledgerFiles[SONGS].hash, "s2");
  });

  it("skips files outside the selection", () => {
    const remote = manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }).files;
    const plan = planSync(remote, {}, new Set(), { songbooks: [], bibles: ["gdanska"], messages: false });
    assert.deepEqual(plan.toFetch, [BIBLE]);
  });
});

describe("settleSync", () => {
  const remote = manifest("v2", { [SONGS]: "s2", [BIBLE]: "b2", [TITLES]: "t2" }).files;

  it("keeps the previous entry of a file that is still on disk", () => {
    const previous = manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }).files;
    const onDisk = new Set([SONGS, BIBLE]);
    const plan = planSync(remote, previous, onDisk, EVERYTHING);
    const settled = settleSync(plan, previous, onDisk, [SONGS]);
    assert.deepEqual(settled.stale, [SONGS]);
    assert.deepEqual(settled.missing, []);
    assert.equal(settled.ledgerFiles[SONGS].hash, "s1");
    assert.equal(settled.ledgerFiles[BIBLE].hash, "b2");
  });

  it("drops a file it has no record of, so the next start fetches it again", () => {
    const onDisk = new Set([SONGS]);
    const plan = planSync(remote, {}, onDisk, EVERYTHING);
    const settled = settleSync(plan, {}, onDisk, [SONGS]);
    assert.deepEqual(settled.stale, [SONGS]);
    assert.equal(SONGS in settled.ledgerFiles, false);
  });

  it("reports a file that is not on disk at all as missing", () => {
    const plan = planSync(remote, {}, new Set(), EVERYTHING);
    const settled = settleSync(plan, {}, new Set(), [TITLES]);
    assert.deepEqual(settled.missing, [TITLES]);
    assert.deepEqual(settled.stale, []);
    assert.equal(TITLES in settled.ledgerFiles, false);
  });

  it("stays quiet when the copy on disk is already the current one", () => {
    const previous = manifest("v2", { [SONGS]: "s2" }).files;
    const onDisk = new Set([SONGS]);
    const plan = planSync(remote, previous, onDisk, EVERYTHING, true);
    const settled = settleSync(plan, previous, onDisk, [SONGS]);
    assert.deepEqual(settled.stale, []);
    assert.equal(settled.ledgerFiles[SONGS].hash, "s2");
  });

  it("does not change the plan it was given", () => {
    const previous = manifest("v1", { [SONGS]: "s1" }).files;
    const onDisk = new Set([SONGS]);
    const plan = planSync(remote, previous, onDisk, EVERYTHING);
    settleSync(plan, previous, onDisk, [SONGS]);
    assert.equal(plan.ledgerFiles[SONGS].hash, "s2");
  });
});

describe("parseManifest", () => {
  it("reads a valid manifest", () => {
    const parsed = parseManifest(JSON.stringify(manifest("v1", { [SONGS]: "s1" })));
    assert.equal(parsed.version, "v1");
    assert.equal(parsed.files[SONGS].hash, "s1");
  });

  for (const [name, raw] of [
    ["nothing", null],
    ["broken JSON", "{"],
    ["a list", "[]"],
    ["no files", JSON.stringify({ version: "v1" })],
    ["files as a list", JSON.stringify({ version: "v1", files: [] })],
    ["an entry without a hash", JSON.stringify({ version: "v1", files: { [SONGS]: { size: 3 } } })],
  ]) {
    it(`rejects ${name}`, () => {
      assert.equal(parseManifest(raw), null);
    });
  }

  it("fills in a missing version", () => {
    assert.equal(parseManifest(JSON.stringify({ files: {} })).version, "");
  });
});

describe("syncing at start", () => {
  let restore;

  beforeEach((t) => {
    restore = globalThis.window;
    t.mock.method(console, "warn", () => {});
    t.mock.method(console, "error", () => {});
  });

  afterEach(() => {
    globalThis.window = restore;
  });

  const install = (setup) => {
    const fake = fakeApi(setup);
    globalThis.window = { api: fake.api };
    return fake;
  };

  it("downloads everything when nothing fails", async () => {
    const fake = install({
      remote: manifest("v2", { [SONGS]: "s2", [BIBLE]: "b2" }),
      local: manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }),
      disk: { [SONGS]: "old", [BIBLE]: "old" },
    });
    const result = await run();
    assert.deepEqual(result, { stale: [], missing: [] });
    assert.equal(fake.saved().version, "v2");
    assert.equal(fake.files.get(SONGS), `new ${SONGS}`);
    assert.equal(getLastManifest().version, "v2");
  });

  it("starts with the saved copy when one download fails", async () => {
    const fake = install({
      remote: manifest("v2", { [SONGS]: "s2", [BIBLE]: "b2" }),
      local: manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }),
      disk: { [SONGS]: "old songs", [BIBLE]: "old bible" },
      failFetch: [SONGS],
    });
    const result = await run();
    assert.deepEqual(result, { stale: [SONGS], missing: [] });
    assert.equal(fake.files.get(SONGS), "old songs");
    assert.equal(fake.files.get(BIBLE), `new ${BIBLE}`);
    const saved = fake.saved();
    assert.equal(saved.version, "v1");
    assert.equal(saved.files[SONGS].hash, "s1");
    assert.equal(saved.files[BIBLE].hash, "b2");
  });

  it("tries the failed file again on the next start", async () => {
    const first = install({
      remote: manifest("v2", { [SONGS]: "s2", [BIBLE]: "b2" }),
      local: manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }),
      disk: { [SONGS]: "old", [BIBLE]: "old" },
      failFetch: [SONGS],
    });
    await run();
    const second = install({
      remote: manifest("v2", { [SONGS]: "s2", [BIBLE]: "b2" }),
      local: first.saved(),
      disk: { [SONGS]: "old", [BIBLE]: `new ${BIBLE}` },
    });
    const result = await run();
    assert.deepEqual(second.fetched, [SONGS]);
    assert.deepEqual(result, { stale: [], missing: [] });
    assert.equal(second.saved().version, "v2");
  });

  it("treats a failed write like a failed download", async () => {
    const fake = install({
      remote: manifest("v2", { [SONGS]: "s2" }),
      local: manifest("v1", { [SONGS]: "s1" }),
      disk: { [SONGS]: "old" },
      failWrite: [SONGS],
    });
    const result = await run();
    assert.deepEqual(result.stale, [SONGS]);
    assert.equal(fake.files.get(SONGS), "old");
  });

  it("survives a download that throws", async () => {
    install({
      remote: manifest("v2", { [SONGS]: "s2", [BIBLE]: "b2" }),
      local: manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }),
      disk: { [SONGS]: "old", [BIBLE]: "old" },
      rejectFetch: [SONGS],
    });
    const result = await run();
    assert.deepEqual(result.stale, [SONGS]);
  });

  it("starts without a new file it could not download", async () => {
    const fake = install({
      remote: manifest("v2", { [SONGS]: "s1", [SERMON_A]: "a1" }),
      local: manifest("v1", { [SONGS]: "s1" }),
      disk: { [SONGS]: "old" },
      failFetch: [SERMON_A],
    });
    const result = await run();
    assert.deepEqual(result, { stale: [], missing: [SERMON_A] });
    assert.equal(SERMON_A in fake.saved().files, false);
    assert.equal(fake.saved().version, "v1");
  });

  it("stops with the no-data error when nothing could be downloaded on a first start", async () => {
    const fake = install({
      remote: manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }),
      failFetch: [SONGS, BIBLE],
    });
    await assert.rejects(run(), new Error(NO_CACHE_ERROR));
    assert.equal(fake.saved(), null);
  });

  it("marks a partial first start as not up to date", async () => {
    const fake = install({
      remote: manifest("v1", { [SONGS]: "s1", [BIBLE]: "b1" }),
      failFetch: [BIBLE],
    });
    const result = await run();
    assert.deepEqual(result.missing, [BIBLE]);
    assert.equal(fake.saved().version, "");
  });

  it("starts from the saved data when the cloud is unreachable", async () => {
    const fake = install({
      remote: null,
      local: manifest("v1", { [SONGS]: "s1" }),
      disk: { [SONGS]: "old" },
    });
    const result = await run();
    assert.deepEqual(result, { stale: [], missing: [] });
    assert.deepEqual(fake.fetched, []);
  });

  it("ignores a damaged local manifest and downloads again", async () => {
    const fake = install({
      remote: manifest("v1", { [SONGS]: "s1" }),
      disk: { [SONGS]: "old", "manifest.json": "{oops" },
    });
    const result = await run();
    assert.deepEqual(result, { stale: [], missing: [] });
    assert.deepEqual(fake.fetched, [SONGS]);
    assert.equal(fake.saved().version, "v1");
  });

  it("gives up on the rest when downloads keep timing out", async (t) => {
    let clock = 0;
    t.mock.method(performance, "now", () => clock);
    const keys = [SONGS, BIBLE, TITLES, SERMON_A, SERMON_B];
    const fake = install({
      remote: manifest("v2", Object.fromEntries(keys.map((key) => [key, "new"]))),
      local: manifest("v1", Object.fromEntries(keys.map((key) => [key, "old"]))),
      disk: Object.fromEntries(keys.map((key) => [key, "old"])),
      failFetch: keys,
    });
    const slow = fake.api.dataFetchCloud;
    fake.api.dataFetchCloud = async (key) => {
      clock += 20000;
      return slow(key);
    };
    const result = await applyUpdate(() => {}, { selection: EVERYTHING });
    assert.equal(fake.fetched.length, 2);
    assert.deepEqual(result.stale.sort(), [...keys].sort());
  });

  it("keeps going past quick failures", async () => {
    const keys = [SONGS, BIBLE, TITLES, SERMON_A, SERMON_B];
    const fake = install({
      remote: manifest("v2", Object.fromEntries(keys.map((key) => [key, "new"]))),
      local: manifest("v1", Object.fromEntries(keys.map((key) => [key, "old"]))),
      disk: Object.fromEntries(keys.map((key) => [key, "old"])),
      failFetch: [SONGS, BIBLE, TITLES, SERMON_A],
    });
    const result = await run();
    assert.equal(fake.fetched.length, 5);
    assert.equal(fake.files.get(SERMON_B), `new ${SERMON_B}`);
    assert.equal(result.stale.length, 4);
  });

  it("shares one run between callers that start at the same time", async () => {
    const fake = install({
      remote: manifest("v1", { [SONGS]: "s1" }),
      disk: {},
    });
    const [a, b] = await Promise.all([run(), run()]);
    assert.equal(a, b);
    assert.deepEqual(fake.fetched, [SONGS]);
  });
});

describe("dataFileNames", () => {
  const labels = {
    songbooks: { pielgrzym: "Śpiewnik pielgrzyma" },
    bibles: { gdanska: "Uwspółcześniona Biblia Gdańska" },
    sermons: "kazania",
  };

  it("names songbooks and Bibles and counts sermons", () => {
    assert.deepEqual(dataFileNames([SONGS, SERMON_A, BIBLE, SERMON_B, TITLES], labels), [
      "Śpiewnik pielgrzyma",
      "Uwspółcześniona Biblia Gdańska",
      "kazania (3)",
    ]);
  });

  it("matches a Bible key written in another Unicode form", () => {
    assert.deepEqual(dataFileNames([BIBLE.normalize("NFD")], labels), ["Uwspółcześniona Biblia Gdańska"]);
  });

  it("falls back to the file name for unknown files", () => {
    assert.deepEqual(dataFileNames(["data/extra/hymns.json"], labels), ["hymns.json"]);
  });

  it("names each file once", () => {
    assert.deepEqual(dataFileNames([SONGS, SONGS], labels), ["Śpiewnik pielgrzyma"]);
  });
});
