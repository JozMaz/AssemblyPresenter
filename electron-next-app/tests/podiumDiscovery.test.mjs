import assert from "node:assert/strict";
import dgram from "node:dgram";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import {
  broadcastTargets,
  createBeacon,
  discover,
  parseAddress,
  probe,
  requestPairing,
} from "../electron/podium/discovery.js";
import { createPodiumService } from "../electron/podium/service.js";

const SERVER_ID = "0123456789abcdef0123456789abcdef";

const boundBeacon = async (getInfo) => {
  let socket;
  const beacon = createBeacon({
    getInfo,
    port: 0,
    createSocket: () => (socket = dgram.createSocket("udp4")),
    log: { error: () => {} },
  });
  beacon.start();
  await new Promise((resolve) => socket.once("listening", resolve));
  return { beacon, port: socket.address().port };
};

describe("finding the computer at the back", () => {
  it("finds a running beacon", async () => {
    const { beacon, port } = await boundBeacon(() => ({ id: SERVER_ID, name: "Back PC", port: 7801 }));
    try {
      const found = await discover({ port, targets: ["127.0.0.1"], timeoutMs: 300 });
      assert.deepEqual(found, [{ id: SERVER_ID, name: "Back PC", address: "127.0.0.1", port: 7801 }]);
    } finally {
      beacon.stop();
    }
  });

  it("stays silent while the server is not running", async () => {
    const { beacon, port } = await boundBeacon(() => null);
    try {
      assert.deepEqual(await discover({ port, targets: ["127.0.0.1"], timeoutMs: 250 }), []);
    } finally {
      beacon.stop();
    }
  });

  it("ignores stray and malformed packets", async () => {
    const fake = dgram.createSocket("udp4");
    fake.on("message", (msg, rinfo) => {
      for (const reply of [
        "nonsense",
        JSON.stringify({ t: "ap-podium-here", v: 2, id: SERVER_ID, port: 7800 }),
        JSON.stringify({ t: "ap-podium-here", v: 1, id: "../etc", port: 7800 }),
        JSON.stringify({ t: "ap-podium-here", v: 1, id: SERVER_ID, port: 70000 }),
        JSON.stringify({ t: "ap-podium-find", v: 1 }),
      ]) {
        fake.send(reply, rinfo.port, rinfo.address);
      }
    });
    await new Promise((resolve) => fake.bind(0, "127.0.0.1", resolve));
    try {
      const found = await discover({ port: fake.address().port, targets: ["127.0.0.1"], timeoutMs: 250 });
      assert.deepEqual(found, []);
    } finally {
      fake.close();
    }
  });

  it("returns an empty list when nothing answers", async () => {
    assert.deepEqual(await discover({ port: 9, targets: ["127.0.0.1"], timeoutMs: 150 }), []);
  });

  it("stops answering after stop", async () => {
    const { beacon, port } = await boundBeacon(() => ({ id: SERVER_ID, name: "x", port: 7800 }));
    beacon.stop();
    assert.deepEqual(await discover({ port, targets: ["127.0.0.1"], timeoutMs: 200 }), []);
  });
});

describe("network broadcast addresses", () => {
  it("derives the broadcast address of every LAN", () => {
    const targets = broadcastTargets({
      wifi: [
        { family: "IPv4", internal: false, address: "192.168.1.23", netmask: "255.255.255.0" },
        { family: "IPv6", internal: false, address: "fe80::1", netmask: "ffff::" },
      ],
      ethernet: [{ family: "IPv4", internal: false, address: "10.0.5.7", netmask: "255.255.0.0" }],
      loopback: [{ family: "IPv4", internal: true, address: "127.0.0.1", netmask: "255.0.0.0" }],
      apipa: [{ family: "IPv4", internal: false, address: "169.254.3.4", netmask: "255.255.0.0" }],
      vpn: [{ family: "IPv4", internal: false, address: "100.64.0.1", netmask: "255.255.255.255" }],
    });
    assert.deepEqual(targets, ["255.255.255.255", "192.168.1.255", "10.0.255.255"]);
  });
});

describe("typed addresses", () => {
  it("accepts addresses with or without a port", () => {
    assert.deepEqual(parseAddress(" 192.168.1.20 "), { address: "192.168.1.20", port: 7800 });
    assert.deepEqual(parseAddress("192.168.1.20:7801"), { address: "192.168.1.20", port: 7801 });
    assert.deepEqual(parseAddress("http://back-pc:7802/"), { address: "back-pc", port: 7802 });
    assert.deepEqual(parseAddress("Back-PC.local"), { address: "Back-PC.local", port: 7800 });
  });

  it("refuses anything that is not a plain address", () => {
    for (const raw of ["", "  ", "a b", "1.2.3.4:0", "1.2.3.4:99999", "host/path", "-bad", "x:y", null]) {
      assert.equal(parseAddress(raw), null, String(raw));
    }
  });
});

describe("talking to the server", () => {
  let server;
  let target;
  let answer = async () => "fresh-token";

  before(async () => {
    const service = createPodiumService({
      identity: () => ({ serverId: SERVER_ID, name: "Back PC" }),
      verifyToken: () => null,
      requestPair: (...args) => answer(...args),
      onCommand: () => false,
      mediaPath: () => null,
      slidePath: () => null,
    });
    server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/teapot/podium/hello") {
        res.writeHead(200, { "Content-Type": "application/json" }).end('{"app":"other"}');
        return;
      }
      if (!service.handle(req, res, url)) res.writeHead(404).end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    target = { address: "127.0.0.1", port: server.address().port };
  });

  after(() => {
    server.closeAllConnections();
    server.close();
  });

  it("recognises the app", async () => {
    assert.deepEqual(await probe(target), { id: SERVER_ID, name: "Back PC" });
  });

  it("does not mistake something else for the app", async () => {
    assert.equal(await probe({ address: "127.0.0.1", port: 9 }, { timeoutMs: 500 }), null);
    const other = http.createServer((_, res) =>
      res.writeHead(200, { "Content-Type": "application/json" }).end('{"app":"other"}'),
    );
    await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
    try {
      assert.equal(await probe({ address: "127.0.0.1", port: other.address().port }), null);
    } finally {
      other.close();
    }
  });

  it("pairs and reports the outcome", async () => {
    const device = { id: "front-laptop-1", name: "Front" };
    answer = async () => "fresh-token";
    assert.deepEqual(await requestPairing(target, device), {
      ok: true,
      token: "fresh-token",
      serverId: SERVER_ID,
      name: "Back PC",
    });
    answer = async () => null;
    assert.deepEqual(await requestPairing(target, device), { ok: false, error: "refused" });
    assert.deepEqual(await requestPairing({ address: "127.0.0.1", port: 9 }, device, { timeoutMs: 500 }), {
      ok: false,
      error: "unreachable",
    });
  });

  it("can be cancelled and times out", async () => {
    const device = { id: "front-laptop-1", name: "Front" };
    answer = (_, signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve(null)));
    const controller = new AbortController();
    const pending = requestPairing(target, device, { signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    assert.deepEqual(await pending, { ok: false, error: "cancelled" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(await requestPairing(target, device, { timeoutMs: 100 }), { ok: false, error: "timeout" });
  });
});
