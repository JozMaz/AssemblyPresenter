import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { guarded } from "../electron/httpStatic.js";
import {
  createPodiumFront,
  createSseParser,
  diagnose,
  hasNetwork,
  linkReason,
  wirePodiumFront,
} from "../electron/podium/front.js";
import { createPodiumService } from "../electron/podium/service.js";

const SERVER_ID = "a".repeat(32);
const OTHER_ID = "b".repeat(32);
const TOKEN = "front-token";
const THUMB = `${"c".repeat(64)}-thumb.jpg`;
const SECOND = `${"e".repeat(64)}-thumb.jpg`;
const DECK = "d".repeat(40);
const FAST = {
  connectMs: 400,
  idleMs: 300,
  retryMs: 60,
  refusedMs: 60,
  netPollMs: 20,
  reopenMs: 20,
  steadyMs: 1500,
  firstStateMs: 100,
  commandMs: 500,
  mediaMs: 1000,
  helloMs: 300,
};
const quiet = { error: () => {} };

let root;
const cleanup = [];

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "podium-front-"));
  fs.writeFileSync(path.join(root, THUMB), "thumb-bytes");
  fs.writeFileSync(path.join(root, SECOND), "second-bytes");
  fs.mkdirSync(path.join(root, DECK));
  fs.writeFileSync(path.join(root, DECK, "2.png"), "png-bytes");
});

after(() => fs.rmSync(root, { recursive: true, force: true }));

afterEach(async () => {
  while (cleanup.length) await cleanup.pop()();
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const until = async (check, what = "condition") => {
  for (let i = 0; i < 300; i++) {
    if (await check()) return;
    await sleep(10);
  }
  assert.fail(`${what} was never met`);
};

const gallery = (patch = {}) => ({
  source: "gallery",
  title: "Announcements",
  deck: "gfx:1",
  tiles: [
    { label: "1", image: `media/${THUMB}` },
    { label: "2", image: `media/${SECOND}` },
  ],
  index: 0,
  allowed: true,
  canJump: true,
  ...patch,
});

function makeBack({ serverId = SERVER_ID, heartbeatMs = 40 } = {}) {
  const back = { commands: [], hits: [], active: true, tokens: new Set([TOKEN]) };
  back.service = createPodiumService({
    identity: () => ({ serverId, name: "Back PC" }),
    verifyToken: (key) => (back.tokens.has(key) ? "front-1" : null),
    requestPair: async () => null,
    onCommand: (cmd) => {
      back.commands.push(cmd);
      return cmd.type === "step";
    },
    mediaPath: (name) => path.join(root, name),
    slidePath: (deck, n) => path.join(root, deck, `${n}.png`),
    heartbeatMs,
  });
  back.server = http.createServer(
    guarded((req, res) => {
      const url = new URL(req.url, "http://localhost");
      back.hits.push(url.pathname);
      if (!back.active || !back.service.handle(req, res, url)) res.writeHead(404).end();
    }),
  );
  back.listen = (port = 0) =>
    new Promise((resolve) =>
      back.server.listen(port, "127.0.0.1", () => resolve(back.server.address().port)),
    );
  back.close = () => {
    back.service.close();
    back.server.closeAllConnections();
    return new Promise((resolve) => back.server.close(() => resolve()));
  };
  back.streams = () => back.service.connectedDevices().size;
  cleanup.push(() => (back.server.listening ? back.close() : undefined));
  return back;
}

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

const linkTo = (port, patch = {}) => ({
  serverId: SERVER_ID,
  serverName: "Back PC",
  address: "127.0.0.1",
  port,
  token: TOKEN,
  ...patch,
});

function makeFront(stored, { locate = async () => null, timing = {}, ...rest } = {}) {
  const messages = [];
  const located = [];
  const kept = [];
  const link = {
    stored: async () => stored,
    locate: async (target) => {
      located.push(target);
      return locate(target);
    },
    keep: async (moved) => {
      kept.push(moved);
    },
  };
  const front = createPodiumFront({
    link,
    emit: (message) => messages.push(message),
    timing: { ...FAST, ...timing },
    platform: "linux",
    online: () => true,
    log: quiet,
    ...rest,
  });
  cleanup.push(() => front.stop());
  const links = () => messages.filter((m) => m.link).map((m) => m.link);
  return {
    front,
    messages,
    located,
    kept,
    links,
    link: () => front.current().link,
    state: () => front.current().state,
    opened: () => until(() => front.current().link.state === "open", "connection"),
  };
}

describe("reading the live stream", () => {
  it("joins lines, skips comments and copes with any line ending, even split between chunks", () => {
    const seen = [];
    const feed = createSseParser((event, data) => seen.push([event, data]));
    feed("retry: 1000\n\n: ping\n\nevent: st");
    feed('ate\r\ndata: {"a":1}\r\n\r\n');
    feed("data: one\ndata: two\n\nevent: x\n\n");
    feed('event:state\ndata:{"b":2}\r\r');
    feed("event: state\r");
    feed('\ndata: {"c":3}\r');
    feed("\n\r");
    feed("\n");
    assert.deepEqual(seen, [
      ["state", '{"a":1}'],
      ["message", "one\ntwo"],
      ["state", '{"b":2}'],
      ["state", '{"c":3}'],
    ]);
  });
});

describe("why the laptop cannot connect", () => {
  it("names the reason from the network error", () => {
    assert.equal(linkReason({ code: "ECONNREFUSED" }), "notRunning");
    assert.equal(linkReason({ code: "ETIMEDOUT" }, { platform: "win32" }), "unreachable");
    assert.equal(linkReason({ code: "EHOSTUNREACH" }, { platform: "win32" }), "unreachable");
    assert.equal(linkReason({ code: "EHOSTUNREACH" }, { platform: "darwin" }), "blocked");
    assert.equal(linkReason({ code: "EHOSTDOWN" }, { platform: "darwin" }), "unreachable");
    assert.equal(
      linkReason({ code: "ENETUNREACH" }, { online: false, address: "192.168.1.5" }),
      "offline",
    );
    assert.equal(
      linkReason({ code: "ECONNREFUSED" }, { online: false, address: "192.168.1.5" }),
      "notRunning",
    );
    assert.equal(
      linkReason({ code: "ETIMEDOUT" }, { online: false, address: "127.0.0.1" }),
      "unreachable",
    );
  });

  it("knows when the laptop has no network at all", () => {
    assert.equal(hasNetwork({ lo0: [{ family: "IPv4", internal: true, address: "127.0.0.1" }] }), false);
    assert.equal(
      hasNetwork({ en0: [{ family: "IPv4", internal: false, address: "169.254.3.4" }] }),
      false,
    );
    assert.equal(
      hasNetwork({ en0: [{ family: "IPv4", internal: false, address: "192.168.1.9" }] }),
      true,
    );
  });

  it("checks a computer before pairing", async () => {
    const back = makeBack();
    const port = await back.listen();
    assert.equal(await diagnose({ address: "127.0.0.1", port }), null);
    back.active = false;
    assert.equal(await diagnose({ address: "127.0.0.1", port }), "disabled");
    assert.equal(await diagnose({ address: "127.0.0.1", port: await freePort() }), "notRunning");

    const stranger = http.createServer((req, res) => res.writeHead(200).end("hello"));
    await new Promise((resolve) => stranger.listen(0, "127.0.0.1", resolve));
    cleanup.push(() => new Promise((resolve) => stranger.close(resolve)));
    assert.equal(await diagnose({ address: "127.0.0.1", port: stranger.address().port }), "server");
  });
});

describe("the connection to the computer at the back", () => {
  it("shows the live item and follows its changes", async () => {
    const back = makeBack();
    const port = await back.listen();
    back.service.pushState(gallery());
    const f = makeFront(linkTo(port));
    await f.front.start();
    assert.equal(f.link().state === "connecting" || f.link().state === "open", true);
    assert.equal(f.link().serverName, "Back PC");
    assert.equal(f.link().address, `127.0.0.1:${port}`);
    await f.opened();
    await until(() => f.state()?.source === "gallery", "first state");
    assert.equal(f.state().tiles.length, 2);

    back.service.pushState(gallery({ index: 1 }));
    await until(() => f.state().index === 1, "position update");
    assert.equal(f.state().tiles.length, 2);

    back.service.pushState(gallery({ deck: "gfx:2", tiles: [{ label: "1" }], index: 0 }));
    await until(() => f.state().deck === "gfx:2", "new item");
    assert.deepEqual(f.state().tiles, [{ label: "1" }]);

    const seqs = f.messages.map((m) => m.seq);
    assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
    assert.equal(new Set(seqs).size, seqs.length);
    assert.equal(f.front.current().seq, seqs.at(-1));
  });

  it("clears an old picture when the computer at the back has nothing yet", async () => {
    const back = makeBack();
    const port = await back.listen();
    back.service.pushState(gallery());
    const f = makeFront(linkTo(port));
    void f.front.start();
    await until(() => f.state()?.source === "gallery", "first state");
    await back.close();

    const fresh = makeBack();
    await fresh.listen(port);
    await until(() => f.link().state === "open" && f.state() === null, "emptied state");
  });

  it("sends the speaker's commands", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    assert.equal(await f.front.send({ type: "step", dir: "next" }), false);
    void f.front.start();
    await f.opened();
    assert.equal(await f.front.send({ type: "step", dir: "next" }), true);
    assert.equal(await f.front.send({ type: "goto", index: 1, deck: "gfx:1" }), false);
    assert.deepEqual(back.commands, [
      { type: "step", dir: "next" },
      { type: "goto", index: 1, deck: "gfx:1" },
    ]);
  });

  it("stays open while the computer at the back keeps in touch", async () => {
    const back = makeBack({ heartbeatMs: 40 });
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    const count = f.links().length;
    await sleep(900);
    assert.equal(f.links().length, count);
    assert.equal(back.hits.filter((p) => p === "/podium/events").length, 1);
  });

  it("reconnects when the computer at the back goes silent", async () => {
    const back = makeBack({ heartbeatMs: 60000 });
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    await until(() => f.links().some((l) => l.state === "lost"), "silence noticed");
    await until(() => back.hits.filter((p) => p === "/podium/events").length >= 2, "new stream");
  });

  it("comes back by itself after the stream is cut", async () => {
    const back = makeBack();
    const port = await back.listen();
    back.service.pushState(gallery());
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    back.service.disconnect();
    await until(() => f.links().some((l) => l.state === "lost"), "loss shown");
    await until(() => f.link().state === "open" && back.streams() === 1, "reconnected");
    assert.equal(f.link().reason, null);
  });

  it("says when Assembly Presenter is not running there, and connects soon after it starts", async () => {
    const port = await freePort();
    const f = makeFront(linkTo(port), { timing: { connectMs: 3000, retryMs: 5000, refusedMs: 150 } });
    void f.front.start();
    await until(() => f.link().reason === "notRunning", "reason");
    assert.equal(f.link().state, "connecting");
    assert.ok(f.located.length >= 1);

    const back = makeBack();
    await back.listen(port);
    const started = Date.now();
    await f.opened();
    assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
    assert.equal(f.link().reason, null);
  });

  it("connects the moment the network comes up instead of waiting for the next try", async () => {
    const back = makeBack();
    const port = await back.listen();
    let up = false;
    const tries = [];
    const request = (url, options, onResponse) => {
      tries.push(up);
      if (up) return http.request(url.replace("192.0.2.10", "127.0.0.1"), options, onResponse);
      const req = new EventEmitter();
      req.end = () =>
        setImmediate(() =>
          req.emit("error", Object.assign(new Error("no network"), { code: "ENETUNREACH" })),
        );
      req.destroy = () => {};
      return req;
    };
    const f = makeFront(linkTo(port, { address: "192.0.2.10" }), {
      timing: { retryMs: 60000 },
      online: () => up,
      request,
    });
    void f.front.start();
    await until(() => f.link().reason === "offline", "offline");
    assert.equal(f.located.length, 0);
    await sleep(100);
    assert.equal(tries.length, 1);

    up = true;
    const started = Date.now();
    await f.opened();
    assert.ok(Date.now() - started < 1000, `took ${Date.now() - started} ms`);
    assert.deepEqual(tries, [false, true]);
  });

  it("says when the speaker controller is turned off there", async () => {
    const back = makeBack();
    const port = await back.listen();
    back.active = false;
    const f = makeFront(linkTo(port));
    void f.front.start();
    await until(() => f.link().reason === "disabled", "reason");
    back.active = true;
    await f.opened();
  });

  it("says when the computer does not answer at all", async () => {
    const sockets = new Set();
    const silent = net.createServer((socket) => sockets.add(socket));
    await new Promise((resolve) => silent.listen(0, "127.0.0.1", resolve));
    cleanup.push(() => {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => silent.close(resolve));
    });
    const f = makeFront(linkTo(silent.address().port));
    void f.front.start();
    await until(() => f.link().reason === "unreachable", "reason");
    assert.equal(f.link().state, "connecting");
  });

  it("tells a laptop that was removed at the back and stops trying", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    back.tokens.clear();
    back.service.disconnect();
    await until(() => f.link().state === "revoked", "revoked");
    const hits = back.hits.length;
    await sleep(300);
    assert.equal(back.hits.length, hits);
    assert.equal(await f.front.send({ type: "step", dir: "next" }), false);
  });

  it("does not take another computer at the same address for a removal", async () => {
    const back = makeBack({ serverId: OTHER_ID });
    const port = await back.listen();
    back.tokens.clear();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await until(() => f.link().reason === "notFound", "reason");
    assert.equal(f.link().state, "connecting");
  });

  it("follows the computer to its new address", async () => {
    const back = makeBack();
    const port = await back.listen();
    const old = linkTo(await freePort());
    const f = makeFront(old, { locate: async (target) => ({ ...target, port }) });
    void f.front.start();
    await f.opened();
    assert.deepEqual(f.located[0], old);
    assert.deepEqual(f.kept, [{ ...old, port }]);
    assert.equal(back.streams(), 1);
  });

  it("never brings back a pairing that was dropped while it was searching", async () => {
    const back = makeBack();
    const port = await back.listen();
    let answer;
    const f = makeFront(linkTo(await freePort()), {
      locate: (target) => new Promise((resolve) => (answer = () => resolve({ ...target, port }))),
    });
    void f.front.start();
    await until(() => f.located.length === 1, "searching");
    f.front.stop();
    const count = f.messages.length;
    answer();
    await sleep(200);
    assert.deepEqual(f.kept, []);
    assert.equal(back.streams(), 0);
    assert.equal(f.messages.length, count);
  });

  it("stops while waiting to try again or while checking a refusal", async () => {
    const quiet = makeFront(linkTo(await freePort()), { timing: { retryMs: 5000 } });
    void quiet.front.start();
    await until(() => quiet.link().reason === "notRunning", "first failure");
    quiet.front.stop();
    const searched = quiet.located.length;
    await sleep(200);
    assert.equal(quiet.located.length, searched);

    const back = makeBack();
    const port = await back.listen();
    back.tokens.clear();
    let answer;
    const checking = makeFront(linkTo(port), {
      probe: () => new Promise((resolve) => (answer = () => resolve({ id: SERVER_ID, name: "Back PC" }))),
    });
    void checking.front.start();
    await until(() => answer, "checking the refusal");
    checking.front.stop();
    answer();
    await sleep(100);
    assert.notEqual(checking.link().state, "revoked");
  });

  it("is never left looking open once stopped", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    f.front.stop();
    assert.notEqual(f.link().state, "open");
    assert.equal(await f.front.send({ type: "step", dir: "next" }), false);
  });

  it("slows down for a computer that keeps hanging up", async () => {
    let requests = 0;
    const flaky = http.createServer((req, res) => {
      requests += 1;
      res.writeHead(200, { "Content-Type": "text/event-stream" }).end("retry: 1000\n\n");
    });
    await new Promise((resolve) => flaky.listen(0, "127.0.0.1", resolve));
    cleanup.push(() => {
      flaky.closeAllConnections();
      return new Promise((resolve) => flaky.close(resolve));
    });
    const f = makeFront(linkTo(flaky.address().port), { timing: { retryMs: 100 } });
    void f.front.start();
    await sleep(700);
    assert.ok(requests >= 3, `tried ${requests} times`);
    assert.ok(requests <= 8, `tried ${requests} times`);
  });

  it("does not take an ordinary web page for the computer at the back", async () => {
    const page = http.createServer((req, res) => res.writeHead(200, { "Content-Type": "text/html" }).end("<p>hi</p>"));
    await new Promise((resolve) => page.listen(0, "127.0.0.1", resolve));
    cleanup.push(() => new Promise((resolve) => page.close(resolve)));
    const f = makeFront(linkTo(page.address().port));
    void f.front.start();
    await until(() => f.link().reason === "server", "reason");
    assert.equal(f.link().state, "connecting");
  });

  it("connects again at once when the laptop wakes up", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    f.front.wake();
    await until(() => back.hits.filter((p) => p === "/podium/events").length === 2, "new stream");
    await f.opened();

    const none = makeFront(null);
    await none.front.start();
    none.front.wake();
    await sleep(50);
    assert.equal(none.link().state, "unpaired");
  });

  it("stays open with a computer at the back that still has the previous version", async () => {
    const back = makeBack({ heartbeatMs: 150 });
    const port = await back.listen();
    const f = makeFront(linkTo(port), { timing: { idleMs: 200 } });
    void f.front.start();
    await f.opened();
    await sleep(1000);
    assert.equal(back.hits.filter((p) => p === "/podium/events").length, 1);
    assert.equal(f.link().state, "open");
  });

  it("keeps trying after an unexpected failure", async () => {
    const f = makeFront(linkTo(await freePort()), {
      locate: async () => {
        throw new Error("network list failed");
      },
    });
    void f.front.start();
    await until(() => f.located.length >= 3, "several attempts");
    assert.equal(f.link().reason, "notRunning");
  });

  it("asks for pairing when nothing is stored", async () => {
    const f = makeFront(null);
    await f.front.start();
    assert.deepEqual(f.link(), { state: "unpaired", serverName: "", address: "", reason: null });
    assert.equal(f.state(), null);
  });

  it("stops cleanly", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    void f.front.start();
    await f.opened();
    f.front.stop();
    await until(() => back.streams() === 0, "stream closed");
    const count = f.messages.length;
    await sleep(200);
    assert.equal(f.messages.length, count);
  });
});

describe("pictures of the slides", () => {
  it("loads each picture once and keeps it", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    const first = await f.front.media(`media/${THUMB}`);
    assert.equal(first.data.toString(), "thumb-bytes");
    assert.match(first.type, /^image\/jpeg/);
    const slide = await f.front.media(`ppt/${DECK}/2.png`);
    assert.equal(slide.data.toString(), "png-bytes");
    const fetched = back.hits.length;
    assert.equal((await f.front.media(`media/${THUMB}`)).data.toString(), "thumb-bytes");
    assert.equal(back.hits.length, fetched);

    assert.equal(await f.front.media(`ppt/${DECK}/9.png`), null);
    assert.equal(await f.front.media("../../etc/passwd"), null);
    assert.equal(await f.front.media(`media/${THUMB}?x`), null);
    assert.equal(back.hits.length, fetched + 1);
  });

  it("asks only once for a picture wanted twice at the same time", async () => {
    const back = makeBack();
    const port = await back.listen();
    const f = makeFront(linkTo(port));
    const [a, b] = await Promise.all([
      f.front.media(`media/${SECOND}`),
      f.front.media(`media/${SECOND}`),
    ]);
    assert.equal(a, b);
    assert.equal(back.hits.filter((p) => p.endsWith(SECOND)).length, 1);
  });

  it("fetches the pictures of the current item ahead of time", async () => {
    const back = makeBack();
    const port = await back.listen();
    back.service.pushState(gallery());
    const f = makeFront(linkTo(port));
    void f.front.start();
    await until(
      () => back.hits.some((p) => p.endsWith(THUMB)) && back.hits.some((p) => p.endsWith(SECOND)),
      "prefetch",
    );
    await sleep(50);
    const count = back.hits.length;
    await f.front.media(`media/${THUMB}`);
    assert.equal(back.hits.length, count);
  });

  it("gives up on a computer that is gone", async () => {
    const f = makeFront(linkTo(await freePort()));
    assert.equal(await f.front.media(`media/${THUMB}`), null);
    const none = makeFront(null);
    assert.equal(await none.front.media(`media/${THUMB}`), null);
  });
});

describe("the real connection wired into the app", () => {
  it("is already connecting when the pairing answer reaches the page", async () => {
    const back = makeBack();
    const port = await back.listen();
    let stored = null;
    const handlers = new Map();
    const link = {
      stored: async () => stored,
      locate: async () => null,
      keep: async () => {},
      find: async () => [],
      pair: async (target) => {
        stored = linkTo(target.port);
        return { ok: true, serverName: "Back PC" };
      },
      cancelPairing: () => {},
      forget: async () => {
        throw new Error("config could not be written");
      },
    };
    const front = createPodiumFront({
      link,
      emit: () => {},
      timing: FAST,
      platform: "linux",
      online: () => true,
      log: quiet,
    });
    cleanup.push(() => front.stop());
    wirePodiumFront({
      ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
      protocol: { handle: () => {} },
      front,
      link,
      parseAddress: (raw) => ({ address: "127.0.0.1", port: Number(raw.split(":")[1]) }),
    });
    await front.start();
    assert.equal(front.current().link.state, "unpaired");
    const result = await handlers.get("podium-link-pair")({}, `127.0.0.1:${port}`);
    assert.deepEqual(result, { ok: true, serverName: "Back PC" });
    assert.ok(["connecting", "open"].includes(front.current().link.state));
    await until(() => front.current().link.state === "open", "open");

    await assert.rejects(handlers.get("podium-link-forget")({}), /config could not be written/);
    await until(() => front.current().link.state === "open", "running again after a failed forget");
  });
});

describe("wiring into the app", () => {
  function wire({ pairResult = { ok: true, serverName: "Back PC" }, reason = null } = {}) {
    const handlers = new Map();
    const calls = [];
    let protocolHandler = null;
    const link = {
      find: async () => [{ id: SERVER_ID, name: "Back PC", address: "10.0.0.2", port: 7800 }],
      keep: async () => {},
      pair: async (target) => {
        calls.push(["pair", target]);
        return pairResult;
      },
      cancelPairing: () => calls.push(["cancel"]),
      forget: async () => calls.push(["forget"]),
    };
    const front = {
      current: () => ({ seq: 3, link: { state: "open" }, state: null }),
      send: async (cmd) => {
        calls.push(["send", cmd]);
        return true;
      },
      start: async () => calls.push(["start"]),
      stop: () => calls.push(["stop"]),
      media: async (p) => (p === `media/${THUMB}` ? { data: Buffer.from("img"), type: "image/jpeg" } : null),
    };
    wirePodiumFront({
      ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
      protocol: {
        handle: (scheme, fn) => {
          assert.equal(scheme, "apmedia");
          protocolHandler = fn;
        },
      },
      front,
      link,
      parseAddress: (raw) => (raw === "bad" ? null : { address: raw.split(":")[0], port: 7800 }),
      diagnoseTarget: async (target) => {
        calls.push(["diagnose", target]);
        return reason;
      },
    });
    const invoke = (channel, ...args) => handlers.get(channel)({}, ...args);
    return { handlers, calls, invoke, media: (url) => protocolHandler(new Request(url)) };
  }

  it("offers exactly what the speaker page uses", () => {
    const { handlers } = wire();
    assert.deepEqual([...handlers.keys()].sort(), [
      "podium-front-current",
      "podium-front-ink",
      "podium-front-send",
      "podium-link-cancel",
      "podium-link-find",
      "podium-link-forget",
      "podium-link-pair",
    ]);
  });

  it("pauses the connection while pairing and starts it again", async () => {
    const { calls, invoke } = wire();
    assert.deepEqual(await invoke("podium-link-pair", { address: "10.0.0.2", port: 7800 }), {
      ok: true,
      serverName: "Back PC",
    });
    assert.deepEqual(calls.map(([name]) => name), ["stop", "pair", "start"]);
    assert.deepEqual(await invoke("podium-link-pair", "bad"), { ok: false, error: "address" });
    assert.deepEqual(await invoke("podium-link-forget"), true);
    assert.deepEqual(calls.slice(3).map(([name]) => name), ["stop", "forget", "start"]);
  });

  it("explains a failed pairing", async () => {
    const blocked = wire({ pairResult: { ok: false, error: "unreachable" }, reason: "blocked" });
    assert.deepEqual(await blocked.invoke("podium-link-pair", "10.0.0.2"), {
      ok: false,
      error: "blocked",
    });
    const unknown = wire({ pairResult: { ok: false, error: "unreachable" }, reason: null });
    assert.deepEqual(await unknown.invoke("podium-link-pair", "10.0.0.2"), {
      ok: false,
      error: "unreachable",
    });
    const refused = wire({ pairResult: { ok: false, error: "refused" }, reason: "blocked" });
    assert.deepEqual(await refused.invoke("podium-link-pair", "10.0.0.2"), {
      ok: false,
      error: "refused",
    });
    assert.equal(refused.calls.some(([name]) => name === "diagnose"), false);
  });

  it("serves the pictures to the page", async () => {
    const { media } = wire();
    const res = await media(`apmedia://podium/media/${THUMB}?try=2`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.match(res.headers.get("cache-control"), /immutable/);
    assert.equal(await res.text(), "img");
    assert.equal((await media(`apmedia://podium/media/${SECOND}`)).status, 404);
    assert.equal((await media(`apmedia://graphics/media/${THUMB}`)).status, 404);
  });
});

describe("video clock", () => {
  it("moves the video time to the clock of this laptop", async () => {
    const back = makeBack();
    const { front, state, opened } = makeFront(linkTo(await back.listen()));
    const realNow = Date.now;
    const at = realNow() - 3000;
    back.service.pushState(
      gallery({ video: { id: "v", playing: true, position: 0, duration: 60, at } }),
    );
    void front.start();
    await opened();
    await until(() => state()?.video, "video");
    assert.ok(Math.abs(state().video.at - at) < 500);
    assert.equal("now" in state().video, false);
    back.service.pushState(gallery({ video: null }));
    await until(() => state().video === null, "video gone");
  });
});
