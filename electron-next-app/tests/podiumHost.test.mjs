import assert from "node:assert/strict";
import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { guarded } from "../electron/httpStatic.js";
import {
  createBeacon,
  discover,
  probe,
  requestPairing,
  serverBase,
} from "../electron/podium/discovery.js";
import { createPodiumHost, normalizeHostConfig } from "../electron/podium/host.js";
import { createPodiumLink } from "../electron/podium/link.js";

const THUMB = `${"e".repeat(64)}-thumb.jpg`;

const galleryFeed = (patch = {}) => ({
  kind: "gallery",
  title: "Announcements",
  deck: "gfx:1",
  tiles: [
    { label: "One", image: `media/${THUMB}` },
    { label: "Two", image: `media/${THUMB}` },
  ],
  index: 0,
  blackout: false,
  lang: "pl",
  ...patch,
});

const until = async (check, what = "condition") => {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(`${what} was never met`);
};

function events(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const list = [];
      let buffer = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        buffer += chunk;
        let cut;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (data) list.push(JSON.parse(data));
        }
      });
      const ended = new Promise((done) => res.on("close", done));
      resolve({ status: res.statusCode, list, ended, close: () => req.destroy() });
    });
    req.on("error", reject);
  });
}

let root;
let httpServer;
let handler;
let serverRunning;
let serverPort;
let wants;
let sent;
let saved;
let stored;
let beaconPort;
let beacons;
let bridge;
let host;
let autoAnswer;

function fakeServer() {
  return {
    setHandler: (fn) => (handler = fn),
    want: async (on) => {
      wants.push(on);
      serverRunning = on;
      return { running: on, port: serverPort };
    },
    status: () => ({ running: serverRunning, port: serverPort }),
  };
}

function makeHost(initialConfig) {
  stored = initialConfig;
  return createPodiumHost({
    loadConfig: async () => stored,
    saveConfig: async (config) => {
      saved.push(config);
      stored = config;
    },
    server: fakeServer(),
    createBeacon: (getInfo) => {
      let socket;
      const beacon = createBeacon({
        getInfo,
        port: 0,
        createSocket: () => {
          socket = dgram.createSocket("udp4");
          socket.once("listening", () => (beaconPort = socket.address().port));
          return socket;
        },
        log: { error: () => {} },
      });
      beacons.push(beacon);
      return beacon;
    },
    createPowerPoint: (onState) => {
      bridge = {
        onState,
        calls: [],
        started: 0,
        start() {
          this.started++;
        },
        stop() {
          this.started--;
        },
        next() {
          this.calls.push("next");
        },
        prev() {
          this.calls.push("prev");
        },
        goto(n) {
          this.calls.push(`goto ${n}`);
        },
        video(action, id) {
          this.calls.push(`${action} ${id}`);
        },
      };
      return bridge;
    },
    mediaPath: (name) => path.join(root, name),
    slidePath: () => null,
    sendToApp: (channel, payload) => {
      sent.push({ channel, payload });
      if (channel === "podium-pair-request" && autoAnswer !== undefined) {
        setTimeout(() => host.answerPair(payload.id, autoAnswer), 5);
      }
      return true;
    },
    hostName: "Back PC",
    log: { error: () => {} },
    now: () => 1234,
  });
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "podium-host-"));
  fs.writeFileSync(path.join(root, THUMB), "thumb");
  wants = [];
  sent = [];
  saved = [];
  beacons = [];
  serverRunning = false;
  beaconPort = null;
  autoAnswer = true;
  httpServer = http.createServer(
    guarded((req, res) => {
      const url = new URL(req.url, "http://localhost");
      if (!handler?.(req, res, url)) res.writeHead(404).end();
    }),
  );
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  serverPort = httpServer.address().port;
});

afterEach(() => {
  host?.shutdown();
  httpServer.closeAllConnections();
  httpServer.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const base = () => `http://127.0.0.1:${serverPort}`;
const sentOn = (channel) => sent.filter((m) => m.channel === channel).map((m) => m.payload);

async function reach(link) {
  const target = await link.stored();
  return { url: serverBase(target), token: target.token };
}

function frontLink() {
  let link = null;
  return createPodiumLink({
    load: async () => link,
    save: async (next) => (link = next),
    device: { id: "front-laptop-1", name: "Front laptop" },
    discover: () => discover({ port: beaconPort, targets: ["127.0.0.1"], timeoutMs: 250 }),
    probe,
    requestPairing,
  });
}

describe("settings", () => {
  it("creates a lasting server id and keeps the feature off by default", async () => {
    host = makeHost(undefined);
    await host.init();
    const settings = await host.settings();
    assert.equal(settings.enabled, false);
    assert.equal(settings.server.running, false);
    assert.equal(settings.powerpoint, true);
    assert.match(saved[0].serverId, /^[a-f0-9]{32}$/);
    assert.deepEqual(wants, []);
    assert.equal((await fetch(`${base()}/podium/hello`)).status, 404);
  });

  it("repairs damaged stored settings", () => {
    const config = normalizeHostConfig({
      enabled: "yes",
      locked: "yes",
      serverId: "../../",
      permissions: { song: false },
      devices: [{ id: "a", tokenHash: "zz" }, null, { id: "b", name: 5, tokenHash: "f".repeat(64) }],
    });
    assert.equal(config.enabled, false);
    assert.equal(config.locked, false);
    assert.match(config.serverId, /^[a-f0-9]{32}$/);
    assert.equal(config.permissions.song, false);
    assert.deepEqual(config.devices, [{ id: "b", name: "b", tokenHash: "f".repeat(64), pairedAt: 0 }]);
  });

  it("starts by itself when it was left on", async () => {
    host = makeHost({ enabled: true, serverId: "a".repeat(32) });
    await host.init();
    assert.deepEqual(wants, [true]);
    assert.equal(bridge.started, 1);
    assert.equal(saved.length, 0);
    const hello = await (await fetch(`${base()}/podium/hello`)).json();
    assert.deepEqual(hello, { app: "assembly-presenter", serverId: "a".repeat(32), name: "Back PC" });
  });

  it("turns on and off", async () => {
    host = makeHost(undefined);
    await host.init();
    let settings = await host.setEnabled(true);
    assert.equal(settings.enabled, true);
    assert.equal(settings.server.running, true);
    assert.equal(stored.enabled, true);
    await until(() => beaconPort !== null, "beacon");
    assert.equal((await discover({ port: beaconPort, targets: ["127.0.0.1"], timeoutMs: 250 })).length, 1);

    settings = await host.setEnabled(false);
    assert.equal(settings.server.running, false);
    assert.deepEqual(wants, [true, false]);
    assert.equal(bridge.started, 0);
    assert.equal((await fetch(`${base()}/podium/hello`)).status, 404);
    assert.deepEqual(sentOn("podium-status").at(-1), { enabled: false, locked: false, connected: 0, speaker: null, drawAllowed: true });
  });

  it("saves permissions", async () => {
    host = makeHost({ enabled: true });
    await host.init();
    const settings = await host.setPermissions({ song: false, bogus: true });
    assert.equal(settings.permissions.song, false);
    assert.equal(settings.permissions.gallery, true);
    assert.equal(stored.permissions.song, false);
    assert.equal("bogus" in stored.permissions, false);
  });
});

describe("the front laptop and the computer at the back", () => {
  beforeEach(async () => {
    host = makeHost({ enabled: true });
    await host.init();
    await until(() => beaconPort !== null, "beacon");
  });

  it("finds, pairs once and connects again without asking", async () => {
    const link = frontLink();
    assert.equal(await link.stored(), null);

    const [found] = await link.find();
    assert.equal(found.name, "Back PC");
    const result = await link.pair(found);
    assert.deepEqual(result, { ok: true, serverName: "Back PC" });
    assert.deepEqual(sentOn("podium-pair-request"), [{ id: 1, name: "Front laptop" }]);
    assert.deepEqual(sentOn("podium-pair-close"), [{ id: 1 }]);

    const settings = await host.settings();
    assert.deepEqual(settings.devices, [
      { id: "front-laptop-1", name: "Front laptop", pairedAt: 1234, connected: false },
    ]);
    assert.equal(JSON.stringify(stored).includes((await link.stored()).token), false);

    const { url, token } = await reach(link);
    assert.equal(url, base());
    assert.equal(await link.locate(await link.stored()), await link.stored());
    const stream = await events(`${url}/podium/events?k=${token}`);
    assert.equal(stream.status, 200);
    await until(() => stream.list.length === 1, "opening state even with nothing on the screen");
    assert.equal(stream.list[0].source, "none");
    assert.deepEqual(stream.list[0].tiles, []);
    await until(async () => (await host.settings()).devices[0].connected, "connected");
    assert.deepEqual(sentOn("podium-status").at(-1), { enabled: true, locked: false, connected: 1, speaker: null, drawAllowed: true });
    stream.close();
    assert.equal(sentOn("podium-pair-request").length, 1);
  });

  it("works out the laptop's name only when it pairs", async () => {
    let asked = 0;
    let link = null;
    const lazy = createPodiumLink({
      load: async () => link,
      save: async (next) => (link = next),
      device: async () => {
        asked += 1;
        return { id: "front-laptop-2", name: "Lazy laptop" };
      },
      discover: () => discover({ port: beaconPort, targets: ["127.0.0.1"], timeoutMs: 250 }),
      probe,
      requestPairing,
    });
    assert.equal(await lazy.stored(), null);
    assert.equal(asked, 0);
    assert.deepEqual(await lazy.pair((await lazy.find())[0]), { ok: true, serverName: "Back PC" });
    assert.equal(asked, 1);
    assert.deepEqual(sentOn("podium-pair-request"), [{ id: 1, name: "Lazy laptop" }]);
    assert.equal((await host.settings()).devices[0].id, "front-laptop-2");
  });

  it("refuses a laptop the operator did not allow", async () => {
    autoAnswer = false;
    const link = frontLink();
    const [found] = await link.find();
    assert.deepEqual(await link.pair(found), { ok: false, error: "refused" });
    assert.deepEqual((await host.settings()).devices, []);
    assert.equal(await link.stored(), null);
  });

  it("refuses pairing when the app window cannot ask", async () => {
    host.shutdown();
    host = createPodiumHost({
      loadConfig: async () => ({ enabled: true }),
      saveConfig: async () => {},
      server: fakeServer(),
      createBeacon: () => ({ start() {}, stop() {} }),
      createPowerPoint: () => null,
      mediaPath: () => null,
      slidePath: () => null,
      sendToApp: () => false,
      log: { error: () => {} },
    });
    await host.init();
    const result = await requestPairing({ address: "127.0.0.1", port: serverPort }, { id: "front-laptop-1", name: "x" });
    assert.deepEqual(result, { ok: false, error: "refused" });
    assert.equal((await host.settings()).powerpoint, false);
  });

  it("stops asking when the laptop cancels", async () => {
    autoAnswer = undefined;
    const link = frontLink();
    const pending = link.pair({ address: "127.0.0.1", port: serverPort });
    await until(() => sentOn("podium-pair-request").length === 1, "request");
    link.cancelPairing();
    assert.deepEqual(await pending, { ok: false, error: "cancelled" });
    await until(() => sentOn("podium-pair-close").length === 1, "question withdrawn");
    assert.deepEqual((await host.settings()).devices, []);
  });

  it("stops asking after the timeout", async () => {
    host.shutdown();
    autoAnswer = undefined;
    host = createPodiumHost({
      loadConfig: async () => ({ enabled: true }),
      saveConfig: async () => {},
      server: fakeServer(),
      createBeacon: () => ({ start() {}, stop() {} }),
      createPowerPoint: () => null,
      mediaPath: () => null,
      slidePath: () => null,
      sendToApp: (channel, payload) => {
        sent.push({ channel, payload });
        return true;
      },
      log: { error: () => {} },
      pairTimeoutMs: 100,
    });
    await host.init();
    const result = await requestPairing({ address: "127.0.0.1", port: serverPort }, { id: "front-laptop-1", name: "x" });
    assert.deepEqual(result, { ok: false, error: "refused" });
    assert.deepEqual(sentOn("podium-pair-close"), [{ id: 1 }]);
    host.answerPair(1, true);
    assert.deepEqual((await host.settings()).devices, []);
  });

  it("carries the live item, commands and permissions", async () => {
    const link = frontLink();
    await link.pair((await link.find())[0]);
    const { url, token } = await reach(link);

    host.feed(galleryFeed());
    const stream = await events(`${url}/podium/events?k=${token}`);
    await until(() => stream.list.length === 1, "first state");
    assert.equal(stream.list[0].source, "gallery");
    assert.equal(stream.list[0].tiles.length, 2);

    const thumb = await fetch(`${url}/podium/${stream.list[0].tiles[0].image}?k=${token}`);
    assert.equal(await thumb.text(), "thumb");

    const cmd = (body) =>
      fetch(`${url}/podium/cmd?k=${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then((res) => res.json());

    assert.deepEqual(await cmd({ type: "step", dir: "next" }), { ok: true });
    assert.deepEqual(await cmd({ type: "goto", index: 1, deck: "gfx:1" }), { ok: true });
    assert.deepEqual(sentOn("podium-cmd"), [
      { target: "ap", action: "next", deck: "gfx:1" },
      { target: "ap", action: "goto", index: 1, deck: "gfx:1" },
    ]);

    host.feed(galleryFeed({ index: 1 }));
    await until(() => stream.list.length === 2, "position update");
    assert.equal(stream.list[1].index, 1);
    assert.equal("tiles" in stream.list[1], false);

    await host.setPermissions({ gallery: false });
    await until(() => stream.list.length === 3, "lock");
    assert.equal(stream.list[2].allowed, false);
    assert.deepEqual(await cmd({ type: "step", dir: "next" }), { ok: false });
    assert.equal(sentOn("podium-cmd").length, 2);
    stream.close();
  });

  it("blacks out the laptop at the front until the operator lets it go", async () => {
    const link = frontLink();
    await link.pair((await link.find())[0]);
    const { url, token } = await reach(link);
    host.feed(galleryFeed());
    const stream = await events(`${url}/podium/events?k=${token}`);
    await until(() => stream.list.length === 1, "first state");
    assert.equal(stream.list[0].locked, false);

    const cmd = (body) =>
      fetch(`${url}/podium/cmd?k=${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then((res) => res.json());

    const settings = await host.setLocked(true);
    assert.equal(settings.locked, true);
    assert.equal(stored.locked, true);
    assert.deepEqual(sentOn("podium-status").at(-1), { enabled: true, locked: true, connected: 1, speaker: null, drawAllowed: true });
    await until(() => stream.list.length === 2, "lock");
    assert.equal(stream.list[1].locked, true);
    assert.equal(stream.list[1].allowed, false);
    assert.equal(stream.list[1].canJump, false);
    assert.deepEqual(await cmd({ type: "step", dir: "next" }), { ok: false });
    assert.deepEqual(await cmd({ type: "goto", index: 1, deck: "gfx:1" }), { ok: false });
    assert.deepEqual(sentOn("podium-cmd"), []);

    const late = await events(`${url}/podium/events?k=${token}`);
    await until(() => late.list.length === 1, "state for a laptop that joins while locked");
    assert.equal(late.list[0].locked, true);
    assert.equal(late.list[0].tiles.length, 2);
    late.close();

    await host.setLocked(false);
    assert.equal(stored.locked, false);
    await until(() => stream.list.length === 3, "unlock");
    assert.equal(stream.list[2].locked, false);
    assert.equal(stream.list[2].allowed, true);
    assert.deepEqual(await cmd({ type: "step", dir: "next" }), { ok: true });
    stream.close();
  });

  it("stays locked after the computer at the back restarts", async () => {
    host.shutdown();
    host = makeHost({ enabled: true, locked: true });
    await host.init();
    assert.equal((await host.settings()).locked, true);
    host.feed(galleryFeed());
    assert.equal(host.state().locked, true);
    assert.equal(host.state().allowed, false);
  });

  it("hands control to PowerPoint and back", async () => {
    const link = frontLink();
    await link.pair((await link.find())[0]);
    const { url, token } = await reach(link);
    host.feed(galleryFeed());
    const deck = "f".repeat(40);
    bridge.onState({ running: true, title: "Talk.pptx", deck, slides: [1, 2, 3], current: 2, foreground: true, ready: true, video: { id: "2:7", playing: true, position: 1, duration: 9, at: 1 } });
    assert.equal(host.state().source, "powerpoint");

    const post = (body) =>
      fetch(`${url}/podium/cmd?k=${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    await post({ type: "step", dir: "next" });
    await post({ type: "goto", index: 2, deck });
    await post({ type: "video", action: "pause", video: "2:7", deck });
    assert.deepEqual(bridge.calls, ["next", "goto 3", "pause 2:7"]);

    host.apFocused();
    assert.equal(host.state().source, "gallery");
    bridge.onState({ running: false });
    assert.equal(host.state().source, "gallery");
  });

  it("cuts off a removed laptop for good", async () => {
    const link = frontLink();
    await link.pair((await link.find())[0]);
    const { url, token } = await reach(link);
    const stream = await events(`${url}/podium/events?k=${token}`);
    await until(async () => (await host.settings()).devices[0].connected, "connected");

    await host.removeDevice("front-laptop-1");
    await stream.ended;
    assert.equal((await fetch(`${url}/podium/events?k=${token}`)).status, 401);
    assert.deepEqual((await host.settings()).devices, []);
  });

  it("finds the computer again after its address changed", async () => {
    const link = frontLink();
    await link.pair((await link.find())[0]);
    const moved = createPodiumLink({
      load: async () => ({ serverId: stored.serverId, serverName: "Old", address: "127.0.0.1", port: 9, token: "t" }),
      save: async (next) => (moved.saved = next),
      device: { id: "front-laptop-1", name: "Front laptop" },
      discover: () => discover({ port: beaconPort, targets: ["127.0.0.1"], timeoutMs: 250 }),
      probe: (where) => probe(where, { timeoutMs: 500 }),
      requestPairing,
    });
    const target = await moved.locate(await moved.stored());
    assert.equal(serverBase(target), base());
    assert.equal(target.token, "t");
    assert.equal(moved.saved, undefined);
    await moved.keep(target);
    assert.equal(moved.saved.port, serverPort);
    assert.equal(moved.saved.serverName, "Back PC");
  });

  it("gives up when the computer cannot be found", async () => {
    const lost = createPodiumLink({
      load: async () => ({ serverId: "9".repeat(32), serverName: "Gone", address: "127.0.0.1", port: 9, token: "t" }),
      save: async () => assert.fail("nothing should be saved"),
      device: { id: "front-laptop-1", name: "Front laptop" },
      discover: () => discover({ port: beaconPort, targets: ["127.0.0.1"], timeoutMs: 200 }),
      probe: (where) => probe(where, { timeoutMs: 500 }),
      requestPairing,
    });
    assert.equal(await lost.locate(await lost.stored()), null);
  });

  it("forgets the pairing", async () => {
    const link = frontLink();
    await link.pair((await link.find())[0]);
    await link.forget();
    assert.equal(await link.stored(), null);
  });
});
