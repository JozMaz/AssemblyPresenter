import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { guarded } from "../electron/httpStatic.js";
import { createPodiumService } from "../electron/podium/service.js";

const TOKEN = "secret-token";
const DEVICE = "front-laptop-1";
const THUMB = `${"c".repeat(64)}-thumb.jpg`;
const DECK = "d".repeat(40);

let root;
let server;
let base;
let service;
let commands;
let pairRequests;
let pairAnswer;
let clientChanges;

const state = (patch = {}) => ({
  source: "gallery",
  title: "Announcements",
  deck: "gfx:1",
  tiles: [{ label: "1", image: `media/${THUMB}` }],
  index: 0,
  allowed: true,
  ...patch,
});

function openEvents(key = TOKEN) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${base}/podium/events?k=${key}`, (res) => {
      const events = [];
      let buffer = "";
      const waiters = [];
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        buffer += chunk;
        let cut;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event && data) events.push({ event, data: JSON.parse(data) });
          while (waiters.length && waiters[0].count <= events.length) {
            waiters.shift().resolve();
          }
        }
      });
      const ended = new Promise((done) => res.on("close", done));
      resolve({
        status: res.statusCode,
        events,
        ended,
        waitFor: (count) =>
          count <= events.length
            ? Promise.resolve()
            : new Promise((done) => waiters.push({ count, resolve: done })),
        close: () => req.destroy(),
      });
    });
    req.on("error", reject);
  });
}

const until = async (check) => {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail("condition was never met");
};

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "podium-service-"));
  fs.writeFileSync(path.join(root, THUMB), "jpeg-bytes");
  fs.mkdirSync(path.join(root, DECK));
  fs.writeFileSync(path.join(root, DECK, "3.png"), "png-bytes");

  server = http.createServer(
    guarded((req, res) => {
      const url = new URL(req.url, "http://localhost");
      if (!service.handle(req, res, url)) res.writeHead(418).end();
    }),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  service?.close();
  server.closeAllConnections();
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
  service?.close();
  commands = [];
  pairRequests = [];
  clientChanges = [];
  pairAnswer = async () => "new-token";
  service = createPodiumService({
    identity: () => ({ serverId: "server-1", name: "Back PC" }),
    verifyToken: (key) => (key === TOKEN ? DEVICE : null),
    requestPair: (request, signal) => {
      pairRequests.push({ request, signal });
      return pairAnswer(request, signal);
    },
    onCommand: (cmd, deviceId) => {
      commands.push({ cmd, deviceId });
      return cmd.type === "step";
    },
    mediaPath: (name) => path.join(root, name),
    slidePath: (deck, n) => path.join(root, deck, `${n}.png`),
    onClientsChange: (devices) => clientChanges.push([...devices]),
  });
});

const post = (pathname, body) =>
  fetch(`${base}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("open endpoints", () => {
  it("introduces the computer without a token", async () => {
    const res = await fetch(`${base}/podium/hello`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await res.json(), {
      app: "assembly-presenter",
      serverId: "server-1",
      name: "Back PC",
    });
  });

  it("leaves other paths to the caller", async () => {
    assert.equal((await fetch(`${base}/mobile/events`)).status, 418);
  });

  it("refuses everything else without a valid token", async () => {
    for (const route of [
      "events",
      "events?k=wrong",
      "cmd",
      `media/${THUMB}`,
      `ppt/${DECK}/3.png`,
    ]) {
      const res = await fetch(`${base}/podium/${route}`);
      assert.equal(res.status, 401, route);
    }
    assert.equal((await post("/podium/cmd?k=wrong", { type: "step", dir: "next" })).status, 401);
    assert.deepEqual(commands, []);
  });
});

describe("access check", () => {
  it("tells a laptop whether its token is still valid", async () => {
    const ok = await fetch(`${base}/podium/check?k=${TOKEN}`);
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true });
    assert.equal((await fetch(`${base}/podium/check?k=removed`)).status, 401);
  });
});

describe("pairing", () => {
  it("hands out a token once the operator allows it", async () => {
    const res = await post("/podium/pair", { deviceId: DEVICE, deviceName: "  Front laptop  " });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      token: "new-token",
      serverId: "server-1",
      name: "Back PC",
    });
    assert.deepEqual(pairRequests[0].request, { deviceId: DEVICE, deviceName: "Front laptop" });
  });

  it("uses the device id when no name is given", async () => {
    await post("/podium/pair", { deviceId: DEVICE });
    assert.equal(pairRequests[0].request.deviceName, DEVICE);
  });

  it("reports a refusal", async () => {
    pairAnswer = async () => null;
    const res = await post("/podium/pair", { deviceId: DEVICE });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: "refused" });
  });

  it("treats a failing operator prompt as a refusal", async (t) => {
    t.mock.method(console, "error", () => {});
    pairAnswer = async () => {
      throw new Error("window gone");
    };
    assert.equal((await post("/podium/pair", { deviceId: DEVICE })).status, 403);
  });

  it("asks the operator about one device at a time", async () => {
    let release;
    pairAnswer = () => new Promise((resolve) => (release = resolve));
    const first = post("/podium/pair", { deviceId: DEVICE });
    await until(() => pairRequests.length === 1);
    const second = await post("/podium/pair", { deviceId: "other-device-2" });
    assert.equal(second.status, 409);
    release("t1");
    assert.equal((await first).status, 200);
    pairAnswer = async () => "t2";
    assert.equal((await post("/podium/pair", { deviceId: DEVICE })).status, 200);
  });

  it("withdraws the question when the laptop gives up", async () => {
    pairAnswer = (_, signal) =>
      new Promise((resolve) => signal.addEventListener("abort", () => resolve(null)));
    const controller = new AbortController();
    const pending = fetch(`${base}/podium/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: DEVICE }),
      signal: controller.signal,
    }).catch(() => "aborted");
    await until(() => pairRequests.length === 1);
    controller.abort();
    assert.equal(await pending, "aborted");
    await until(() => pairRequests[0].signal.aborted);
    pairAnswer = async () => "t3";
    assert.equal((await post("/podium/pair", { deviceId: DEVICE })).status, 200);
  });

  it("rejects malformed requests", async () => {
    assert.equal((await post("/podium/pair", { deviceId: "a b" })).status, 400);
    assert.equal((await post("/podium/pair", { deviceId: "short" })).status, 400);
    assert.equal((await post("/podium/pair", "{not json")).status, 400);
    assert.equal((await post("/podium/pair", "x".repeat(20000))).status, 413);
    assert.equal((await fetch(`${base}/podium/pair`)).status, 405);
    assert.deepEqual(pairRequests, []);
  });
});

describe("live state", () => {
  it("sends the current state as soon as the laptop connects", async () => {
    service.pushState(state());
    const stream = await openEvents();
    assert.equal(stream.status, 200);
    await stream.waitFor(1);
    assert.deepEqual(stream.events[0], { event: "state", data: state() });
    stream.close();
  });

  it("sends the tiles only when they change", async () => {
    service.pushState(state());
    const stream = await openEvents();
    await stream.waitFor(1);

    service.pushState(state({ index: 1 }));
    await stream.waitFor(2);
    assert.equal("tiles" in stream.events[1].data, false);
    assert.equal(stream.events[1].data.index, 1);

    service.pushState(state({ deck: "gfx:2" }));
    await stream.waitFor(3);
    assert.deepEqual(stream.events[2].data.tiles, state().tiles);

    service.pushState(state({ deck: "gfx:2", tiles: [{ label: "x" }] }));
    await stream.waitFor(4);
    assert.deepEqual(stream.events[3].data.tiles, [{ label: "x" }]);
    stream.close();
  });

  it("tracks which laptops are connected", async () => {
    const stream = await openEvents();
    await until(() => service.connectedDevices().has(DEVICE));
    assert.deepEqual(clientChanges.at(-1), [DEVICE]);
    stream.close();
    await until(() => service.connectedDevices().size === 0);
    assert.deepEqual(clientChanges.at(-1), []);
  });

  it("cuts off a laptop that was removed", async () => {
    const stream = await openEvents();
    await until(() => service.connectedDevices().size === 1);
    service.disconnect("someone-else");
    assert.equal(service.connectedDevices().size, 1);
    service.disconnect(DEVICE);
    await stream.ended;
    assert.equal(service.connectedDevices().size, 0);
  });
});

describe("commands", () => {
  it("passes commands on with the device and reports the outcome", async () => {
    const accepted = await post(`/podium/cmd?k=${TOKEN}`, { type: "step", dir: "next" });
    assert.deepEqual(await accepted.json(), { ok: true });
    const refused = await post(`/podium/cmd?k=${TOKEN}`, { type: "goto", index: 1 });
    assert.deepEqual(await refused.json(), { ok: false });
    assert.deepEqual(commands, [
      { cmd: { type: "step", dir: "next" }, deviceId: DEVICE },
      { cmd: { type: "goto", index: 1 }, deviceId: DEVICE },
    ]);
  });

  it("rejects broken bodies and wrong methods", async () => {
    assert.equal((await post(`/podium/cmd?k=${TOKEN}`, "{")).status, 400);
    assert.equal((await fetch(`${base}/podium/cmd?k=${TOKEN}`)).status, 405);
    assert.deepEqual(commands, []);
  });
});

describe("pictures", () => {
  it("serves gallery thumbnails and PowerPoint slides", async () => {
    const thumb = await fetch(`${base}/podium/media/${THUMB}?k=${TOKEN}`);
    assert.equal(thumb.status, 200);
    assert.equal(thumb.headers.get("content-type"), "image/jpeg");
    assert.match(thumb.headers.get("cache-control"), /immutable/);
    assert.equal(await thumb.text(), "jpeg-bytes");

    const slide = await fetch(`${base}/podium/ppt/${DECK}/3.png?k=${TOKEN}`);
    assert.equal(slide.status, 200);
    assert.equal(slide.headers.get("content-type"), "image/png");
    assert.equal(await slide.text(), "png-bytes");
  });

  it("serves nothing outside the expected names", async () => {
    for (const route of [
      `media/${"c".repeat(64)}.mp4`,
      "media/..%2F..%2Fconfig.json",
      `media/${THUMB}/x`,
      `ppt/${DECK}/0.png`,
      `ppt/${DECK}/01.png`,
      `ppt/${DECK}/3.png/x`,
      `ppt/${DECK}/..%2F3.png`,
      "ppt/../3.png",
      `ppt/${"z".repeat(40)}/3.png`,
      `ppt/${DECK}/4.png`,
      "unknown",
    ]) {
      const res = await fetch(`${base}/podium/${route}?k=${TOKEN}`);
      assert.equal(res.status, 404, route);
    }
  });
});
