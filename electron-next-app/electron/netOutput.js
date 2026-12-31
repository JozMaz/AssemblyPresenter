import http from "http";
import os from "os";

import { graphicsFilePath, graphicsMime } from "./graphics.js";
import { decodePath, guarded, serveFile, serveImmutable } from "./httpStatic.js";

const GRAPHICS_PREFIX = "/graphics/";

const HEARTBEAT_MS = 15000;

const PORT_STRIDE = 10;

const BUSY_RETRIES = 16;

const BUSY_WAIT_MS = 500;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const instances = new Map();

function instanceFor(id) {
  let inst = instances.get(id);
  if (!inst) {
    inst = {
      server: null,
      activePort: null,
      heartbeat: null,
      clients: new Set(),
      state: {
        html: "",
        blackout: true,
        media: null,
        config: { edgeFade: 0 },
      },
      ink: () => [],
    };
    instances.set(id, inst);
  }
  return inst;
}

function portOffset(id) {
  const index = Number(String(id).replace(/\D/g, "")) - 1;
  return Number.isFinite(index) && index > 0 ? index * PORT_STRIDE : 0;
}

function addressRank(ip) {
  if (ip.startsWith("192.168.")) return 0;
  if (ip.startsWith("10.")) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  return 3;
}

function stableAddresses() {
  const host = os.hostname();
  const name =
    process.platform === "darwin" && !host.includes(".") ? `${host}.local` : host;
  const out = [];
  if (name) out.push({ address: name, name: "hostname" });
  out.push({ address: "127.0.0.1", name: "localhost" });
  return out;
}

export function localAddresses() {
  const found = [];
  const seen = new Set();
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      if (ni.address.startsWith("169.254.")) continue;
      if (seen.has(ni.address)) continue;
      seen.add(ni.address);
      found.push({ address: ni.address, name });
    }
  }
  return found.sort((a, b) => addressRank(a.address) - addressRank(b.address));
}

const frame = (event, data) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function broadcast(inst, event, data) {
  const payload = frame(event, data);
  for (const res of inst.clients) {
    try {
      res.write(payload);
    } catch {
      inst.clients.delete(res);
    }
  }
}

export function pushHtml(id, html) {
  const inst = instanceFor(id);
  if (html === inst.state.html) return;
  inst.state.html = html;
  broadcast(inst, "html", html);
}

export function pushBlackout(id, active) {
  const inst = instanceFor(id);
  if (active === inst.state.blackout) return;
  inst.state.blackout = active;
  broadcast(inst, "blackout", active);
}

export function pushMedia(id, media) {
  const inst = instanceFor(id);
  const next = media && typeof media === "object" ? media : null;
  if (JSON.stringify(next) === JSON.stringify(inst.state.media)) return;
  inst.state.media = next;
  broadcast(inst, "media", { media: next, now: Date.now() });
}

export function pushInk(id, message) {
  broadcast(instanceFor(id), "ink", message);
}

export function setInkSource(id, current) {
  instanceFor(id).ink = current;
}

export function pushConfig(id, config) {
  const inst = instanceFor(id);
  const next = { ...inst.state.config, ...config };
  if (JSON.stringify(next) === JSON.stringify(inst.state.config)) return;
  inst.state.config = next;
  broadcast(inst, "config", next);
}

export function pushConfigAll(config) {
  for (const id of instances.keys()) pushConfig(id, config);
}

function openStream(inst, req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    "Access-Control-Allow-Origin": "*",
  });
  res.write("retry: 1000\n\n");
  res.write(frame("config", inst.state.config));
  res.write(frame("html", inst.state.html));
  res.write(frame("blackout", inst.state.blackout));
  res.write(frame("media", { media: inst.state.media, now: Date.now() }));
  for (const message of inst.ink()) res.write(frame("ink", message));
  inst.clients.add(res);
  req.on("close", () => inst.clients.delete(res));
}

function listen(inst, port, root) {
  return new Promise((resolve) => {
    const srv = http.createServer(guarded((req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname === "/events") {
        openStream(inst, req, res);
        return;
      }
      if (url.pathname === "/" || url.pathname === "/index.html") {
        serveFile(res, root, "hdmi-view.html");
        return;
      }
      if (url.pathname.startsWith(GRAPHICS_PREFIX)) {
        const name = decodePath(url.pathname.slice(GRAPHICS_PREFIX.length)) ?? "";
        serveImmutable(req, res, graphicsFilePath(name), graphicsMime(name));
        return;
      }
      const file = decodePath(url.pathname);
      if (file === null) {
        res.writeHead(400).end();
        return;
      }
      serveFile(res, root, file.replace(/^\/+/, ""));
    }));

    srv.requestTimeout = 0;
    srv.headersTimeout = 0;
    srv.keepAliveTimeout = 0;

    srv.once("error", (err) => resolve({ ok: false, error: err.code }));
    srv.listen(port, "0.0.0.0", () => resolve({ ok: true, server: srv }));
  });
}

export async function start(id, basePort, root) {
  const inst = instanceFor(id);
  if (inst.server) return status(id);

  const port = basePort + portOffset(id);

  let lastError = "EADDRINUSE";
  for (let attempt = 0; attempt < BUSY_RETRIES; attempt++) {
    if (attempt > 0) await wait(BUSY_WAIT_MS);
    if (inst.server) return status(id);
    const result = await listen(inst, port, root);
    if (result.ok) {
      inst.server = result.server;
      inst.activePort = port;
      inst.heartbeat = setInterval(() => {
        for (const res of inst.clients) {
          try {
            res.write(frame("ping", Date.now()));
          } catch {
            inst.clients.delete(res);
          }
        }
      }, HEARTBEAT_MS);
      return status(id);
    }
    lastError = result.error;
    if (lastError !== "EADDRINUSE") break;
  }
  return {
    ...status(id),
    error: lastError === "EADDRINUSE" ? `EADDRINUSE:${port}` : lastError,
  };
}

export function stop(id) {
  const inst = instanceFor(id);
  if (inst.heartbeat) clearInterval(inst.heartbeat);
  inst.heartbeat = null;
  for (const res of inst.clients) {
    try {
      res.end();
    } catch {
      /* already gone */
    }
  }
  inst.clients.clear();
  inst.server?.close();
  inst.server = null;
  inst.activePort = null;
  return status(id);
}

export function stopAll() {
  for (const id of instances.keys()) stop(id);
}

export function status(id) {
  const inst = instanceFor(id);
  return {
    running: inst.server !== null,
    port: inst.activePort,
    addresses: [...localAddresses(), ...stableAddresses()],
  };
}
