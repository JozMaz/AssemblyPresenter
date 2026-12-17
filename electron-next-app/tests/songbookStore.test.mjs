import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createDataLedger, md5 } from "../electron/dataLedger.js";
import { changeSong, replaceSongs } from "../electron/songMerge.js";
import { createSongbookStore } from "../electron/songbookStore.js";
import { createFakeCloud } from "./helpers/fakeCloud.mjs";

const KEY = "data/songs/pielgrzym.json";
const NAME = "Pielgrzym";

const song = (id, words = id) => ({ id, title: `Pieśń ${id}`, words });
const book = (...songs) => ({ name: NAME, songs });
const text = (value) => JSON.stringify(value, null, 2);
const many = (count) => Array.from({ length: count }, (_, i) => song(`s${i}`));

const put = (id, words, expected) =>
  changeSong({ id, song: song(id, words), expected: expected ?? null });
const remove = (id, expected) => changeSong({ id, song: null, expected });

function silence(t) {
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
}

function setUp(t, { local, cloud, token = "admin", synced = local } = {}) {
  silence(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "songbooks-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const place = {
    file: path.join(dir, "data", KEY),
    base: path.join(dir, "data", "base", "pielgrzym.json"),
    key: KEY,
  };
  const manifest = path.join(dir, "data", "manifest.json");
  fs.mkdirSync(path.dirname(place.file), { recursive: true });
  if (local !== undefined) fs.writeFileSync(place.file, local);
  fs.writeFileSync(
    manifest,
    JSON.stringify({
      version: "1",
      files: synced === undefined ? {} : { [KEY]: { hash: md5(synced) } },
    }),
  );

  const fake = createFakeCloud(cloud === undefined ? {} : { [KEY]: cloud });
  const backupDir = path.join(dir, "backups");
  const device = { token };
  const store = createSongbookStore({
    locate: (name) => (name === "pielgrzym" ? place : null),
    cloudUrl: "https://cloud.test",
    backupDir,
    readToken: async () => device.token,
    ledger: createDataLedger(() => manifest),
    request: fake.request,
  });

  return {
    cloud: fake,
    device,
    place,
    save: (change) => store.change("pielgrzym", NAME, change),
    store,
    receive: (raw) => store.receive(place, raw),
    inCloud: () => JSON.parse(fake.stored.get(KEY)).songs,
    onDisk: () => JSON.parse(fs.readFileSync(place.file, "utf8")).songs,
    ledgerHash: () =>
      JSON.parse(fs.readFileSync(manifest, "utf8")).files[KEY]?.hash,
    backups: () => (fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : []),
    readBackup: (name) => fs.readFileSync(path.join(backupDir, name), "utf8"),
  };
}

const inSync = (value) => ({ local: text(value), cloud: text(value) });

test("a saved song reaches the disk, the cloud and the ledger", async (t) => {
  const app = setUp(t, inSync(book(song("a"), song("b"))));
  const result = await app.save(put("a", "new", song("a")));
  const expected = [song("a", "new"), song("b")];
  assert.equal(result.localOk, true);
  assert.equal(result.cloudOk, true);
  assert.deepEqual(result.book.songs, expected);
  assert.deepEqual(app.onDisk(), expected);
  assert.deepEqual(app.inCloud(), expected);
  assert.equal(app.ledgerHash(), md5(app.cloud.stored.get(KEY)));
  assert.deepEqual(app.backups(), []);
});

test("a missing local file does not replace the cloud with one song", async (t) => {
  const app = setUp(t, { cloud: text(book(...many(300))) });
  const result = await app.save(put("new", "new"));
  assert.equal(result.cloudOk, true);
  assert.equal(app.inCloud().length, 301);
  assert.equal(app.onDisk().length, 301);
});

test("a damaged local file does not replace the cloud and is kept aside", async (t) => {
  const app = setUp(t, {
    local: '{"songs": [',
    cloud: text(book(...many(300))),
  });
  await app.save(put("new", "new"));
  assert.equal(app.inCloud().length, 301);
  const [name] = app.backups();
  assert.match(name, /^pielgrzym-.*-damaged\.json$/);
  assert.equal(app.readBackup(name), '{"songs": [');
});

test("a stale local copy keeps what others changed in the cloud", async (t) => {
  const app = setUp(t, {
    local: text(book(song("a"), song("b"), song("c"))),
    cloud: text(book(song("a"), song("b", "theirs"), song("d"))),
  });
  const result = await app.save(put("a", "ours", song("a")));
  const expected = [song("a", "ours"), song("b", "theirs"), song("d")];
  assert.deepEqual(app.inCloud(), expected);
  assert.deepEqual(result.book.songs, expected);
  assert.deepEqual(app.backups(), []);
});

test("nothing is uploaded when the cloud copy cannot be read", async (t) => {
  const original = book(song("a"), song("b"));
  for (const breakCloud of [
    (cloud) => (cloud.offline = true),
    (cloud) => (cloud.readStatus = 500),
    (cloud) => cloud.stored.set(KEY, "<html>"),
  ]) {
    const app = setUp(t, inSync(original));
    breakCloud(app.cloud);
    const result = await app.save(put("a", "new", song("a")));
    assert.equal(result.localOk, true);
    assert.equal(result.cloudOk, false);
    assert.deepEqual(app.onDisk(), [song("a", "new"), song("b")]);
    assert.deepEqual(app.cloud.uploads, []);
  }
});

test("a song changed elsewhere is reported, then replaced on purpose", async (t) => {
  const app = setUp(t, {
    local: text(book(song("a"), song("b"))),
    cloud: text(book(song("a", "theirs"), song("b"))),
  });
  const first = await app.save(put("a", "ours", song("a")));
  assert.equal(first.conflict, true);
  assert.equal(first.localOk, false);
  assert.deepEqual(first.book.songs, [song("a", "theirs"), song("b")]);
  assert.deepEqual(app.cloud.uploads, []);
  assert.deepEqual(app.onDisk(), first.book.songs);

  const second = await app.save(put("a", "ours", first.book.songs[0]));
  assert.equal(second.cloudOk, true);
  assert.deepEqual(app.inCloud(), [song("a", "ours"), song("b")]);
});

test("a song changed elsewhere is not deleted without asking again", async (t) => {
  const app = setUp(t, {
    local: text(book(song("a"))),
    cloud: text(book(song("a", "theirs"))),
  });
  const first = await app.save(remove("a", song("a")));
  assert.equal(first.conflict, true);
  assert.deepEqual(app.inCloud(), [song("a", "theirs")]);
  const second = await app.save(remove("a", song("a", "theirs")));
  assert.equal(second.cloudOk, true);
  assert.deepEqual(app.inCloud(), []);
});

test("songs saved offline go up with the next successful save", async (t) => {
  const app = setUp(t, inSync(book(song("a"), song("b"), song("c"))));
  app.cloud.offline = true;
  await app.save(put("a", "offline", song("a")));
  await app.save(remove("c", song("c")));
  app.cloud.offline = false;
  app.cloud.stored.set(
    KEY,
    text(book(song("a"), song("b"), song("c"), song("d"))),
  );

  const result = await app.save(put("b", "online", song("b")));
  const expected = [song("a", "offline"), song("b", "online"), song("d")];
  assert.equal(result.cloudOk, true);
  assert.deepEqual(app.inCloud(), expected);
  assert.deepEqual(app.onDisk(), expected);
  assert.deepEqual(app.backups(), []);
});

test("an offline edit of a song changed elsewhere is backed up", async (t) => {
  const app = setUp(t, inSync(book(song("a"), song("b"))));
  app.cloud.offline = true;
  await app.save(put("a", "offline", song("a")));
  app.cloud.offline = false;
  app.cloud.stored.set(KEY, text(book(song("a", "theirs"), song("b"))));

  await app.save(put("b", "new", song("b")));
  assert.deepEqual(app.inCloud(), [song("a", "theirs"), song("b", "new")]);
  const [name] = app.backups();
  assert.match(name, /-conflict\.json$/);
  assert.deepEqual(
    JSON.parse(app.readBackup(name)).songs[0],
    song("a", "offline"),
  );
});

test("a change between reading and uploading is merged, not overwritten", async (t) => {
  const app = setUp(t, inSync(book(song("a"), song("b"))));
  app.cloud.beforePut = () => {
    app.cloud.beforePut = null;
    app.cloud.stored.set(KEY, text(book(song("a"), song("b", "theirs"))));
  };
  const result = await app.save(put("a", "ours", song("a")));
  assert.equal(result.cloudOk, true);
  assert.equal(app.cloud.downloads, 2);
  assert.deepEqual(app.inCloud(), [song("a", "ours"), song("b", "theirs")]);
});

test("a cloud that keeps changing ends as a failed upload, not a loop", async (t) => {
  const app = setUp(t, inSync(book(song("a"))));
  let edits = 0;
  app.cloud.beforePut = () =>
    app.cloud.stored.set(KEY, text(book(song("a"), song(`d${++edits}`))));
  const result = await app.save(put("a", "ours", song("a")));
  assert.equal(result.localOk, true);
  assert.equal(result.cloudOk, false);
  assert.equal(edits, 3);
  assert.deepEqual(app.cloud.uploads, []);

  app.cloud.beforePut = null;
  await app.save(put("new", "new"));
  assert.deepEqual(app.inCloud(), [
    song("a", "ours"),
    song("d3"),
    song("new"),
  ]);
});

test("saves started together do not lose each other", async (t) => {
  const songs = many(8);
  const app = setUp(t, inSync(book(...songs)));
  const results = await Promise.all(
    songs.map((s) => app.save(put(s.id, "new", s))),
  );
  assert.ok(results.every((r) => r.cloudOk));
  assert.ok(app.inCloud().every((s) => s.words === "new"));
  assert.deepEqual(app.onDisk(), app.inCloud());
});

test("a book that is not in the cloud yet is created there", async (t) => {
  const app = setUp(t, { local: text(book(song("a"))) });
  const result = await app.save(put("b", "b"));
  assert.equal(result.cloudOk, true);
  assert.deepEqual(app.inCloud(), [song("a"), song("b")]);
});

test("without a token the song is saved only on this computer", async (t) => {
  const app = setUp(t, { ...inSync(book(song("a"))), token: "" });
  const result = await app.save(put("a", "ours", song("a")));
  assert.equal(result.localOk, true);
  assert.equal(result.cloudOk, null);
  assert.equal(app.cloud.downloads, 0);

  app.device.token = "admin";
  await app.save(put("b", "b"));
  assert.deepEqual(app.inCloud(), [song("a", "ours"), song("b")]);
});

test("a rejected token keeps the edit on the disk for later", async (t) => {
  const app = setUp(t, { ...inSync(book(song("a"))), token: "guest" });
  const result = await app.save(put("a", "ours", song("a")));
  assert.equal(result.localOk, true);
  assert.equal(result.cloudOk, false);
  assert.deepEqual(app.inCloud(), [song("a")]);
  assert.deepEqual(app.onDisk(), [song("a", "ours")]);
});

test("a download keeps the edits that were not uploaded yet", async (t) => {
  const app = setUp(t, inSync(book(song("a"), song("b"))));
  app.cloud.offline = true;
  await app.save(put("a", "offline", song("a")));
  const newer = text(book(song("a"), song("b", "theirs")));
  assert.equal(await app.receive(newer), true);
  assert.deepEqual(app.onDisk(), [song("a", "offline"), song("b", "theirs")]);

  app.cloud.offline = false;
  app.cloud.stored.set(KEY, newer);
  await app.save(put("c", "c"));
  assert.deepEqual(app.inCloud(), [
    song("a", "offline"),
    song("b", "theirs"),
    song("c"),
  ]);
});

test("a download without local edits is stored exactly as it came", async (t) => {
  const app = setUp(t, inSync(book(song("a"), song("b"))));
  const newer = JSON.stringify({ songs: [song("b", "theirs")], extra: 1 });
  assert.equal(await app.receive(newer), true);
  assert.equal(fs.readFileSync(app.place.file, "utf8"), newer);
  assert.deepEqual(app.backups(), []);
});

test("a damaged download leaves the local songbook alone", async (t) => {
  const app = setUp(t, inSync(book(song("a"))));
  assert.equal(await app.receive("<html>"), false);
  assert.deepEqual(app.onDisk(), [song("a")]);
});

test("edits made by an older version survive when the cloud did not move", async (t) => {
  const app = setUp(t, {
    local: text(book(song("a", "offline"))),
    cloud: text(book(song("a"))),
    synced: text(book(song("a"))),
  });
  await app.save(put("b", "b"));
  assert.deepEqual(app.inCloud(), [song("a", "offline"), song("b")]);
  assert.deepEqual(app.backups(), []);
});

test("with no known base the cloud wins and the local book is backed up", async (t) => {
  const local = text(book(song("a", "ours"), song("new")));
  const app = setUp(t, {
    local,
    cloud: text(book(song("a", "theirs"), song("b"))),
    synced: "something older",
  });
  await app.save(put("c", "c"));
  assert.deepEqual(app.inCloud(), [
    song("a", "theirs"),
    song("b"),
    song("new"),
    song("c"),
  ]);
  const [name] = app.backups();
  assert.match(name, /-unknown-base\.json$/);
  assert.equal(app.readBackup(name), local);
});

test("a book started offline over a missing file is downloaded again", async (t) => {
  const full = text(book(...many(50)));
  const app = setUp(t, { cloud: full, synced: full });
  app.cloud.offline = true;
  const result = await app.save(put("new", "new"));
  assert.equal(result.localOk, true);
  assert.equal(app.ledgerHash(), undefined);
  await app.receive(full);
  assert.equal(app.onDisk().length, 51);
});

test("an import replaces the book and keeps the previous copy", async (t) => {
  const app = setUp(t, {
    local: text(book(song("a"))),
    cloud: text(book(song("a"), song("theirs"))),
  });
  const result = await app.save(replaceSongs(book(song("x"))));
  assert.equal(result.cloudOk, true);
  assert.deepEqual(app.inCloud(), [song("x")]);
  const [name] = app.backups();
  assert.match(name, /-replaced\.json$/);
  assert.deepEqual(JSON.parse(app.readBackup(name)).songs, [
    song("a"),
    song("theirs"),
  ]);
});

test("an import guards the cloud copy even when the local file is missing", async (t) => {
  const app = setUp(t, { cloud: text(book(...many(200))) });
  const result = await app.save(replaceSongs(book(song("x"))));
  assert.equal(result.refused, true);
  assert.equal(result.localOk, false);
  assert.equal(app.inCloud().length, 200);
});

test("an older cloud without conditional uploads still works", async (t) => {
  const app = setUp(t, inSync(book(song("a"))));
  app.cloud.checksConditions = false;
  const result = await app.save(put("a", "ours", song("a")));
  assert.equal(result.cloudOk, true);
  assert.deepEqual(app.inCloud(), [song("a", "ours")]);
});

test("a disk that cannot be written reports a failed save", async (t) => {
  const app = setUp(t, { ...inSync(book(song("a"))), token: "" });
  fs.rmSync(app.place.file);
  fs.mkdirSync(app.place.file);
  const result = await app.save(put("a", "ours", song("a")));
  assert.deepEqual(result, { localOk: false, cloudOk: null });
});

test("an unknown songbook is not written anywhere", async (t) => {
  const app = setUp(t, inSync(book(song("a"))));
  const result = await app.store.change("other", NAME, put("b", "b"));
  assert.deepEqual(result, { localOk: false, cloudOk: null });
  assert.equal(app.cloud.downloads, 0);
});

test("the bundled songbook of a local build never touches the cloud", async (t) => {
  const app = setUp(t, inSync(book(song("a"))));
  app.place.key = null;
  app.place.base = null;
  const result = await app.save(put("a", "ours", song("a")));
  assert.equal(result.localOk, true);
  assert.equal(result.cloudOk, null);
  assert.equal(app.cloud.downloads, 0);
  assert.ok(fs.readFileSync(app.place.file, "utf8").endsWith("}\n"));
});
