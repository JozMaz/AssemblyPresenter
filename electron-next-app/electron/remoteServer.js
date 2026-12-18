import crypto from "crypto";
import http from "http";

import { CORS, decodePath, guarded, serveFile } from "./httpStatic.js";
import { localAddresses } from "./netOutput.js";

const HEARTBEAT_MS = 15000;
const MAX_BODY = 64 * 1024;
const ASK_TIMEOUT_MS = 8000;
const PREFIX = "/mobile";

let server = null;
let activePort = null;
let heartbeat = null;
let staticRoot = null;
let devPort = null;
let accessKey = null;
let handler = () => {};
let asker = () => {};
let podiumHandler = null;
let mobileEnabled = true;

const clients = new Set();

const pending = new Map();
let nextAskId = 1;

let state = null;

export function onCommand(fn) {
  handler = fn;
}

export function onAsk(fn) {
  asker = fn;
}

export function setPodiumHandler(fn) {
  podiumHandler = fn;
}

export function setMobileEnabled(enabled) {
  mobileEnabled = enabled === true;
  if (mobileEnabled) return;
  for (const res of clients) {
    try {
      res.end();
    } catch {
      /* already gone */
    }
  }
  clients.clear();
}

export function resolveAsk(id, payload) {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  clearTimeout(entry.timer);
  entry.res
    .writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS,
    })
    .end(JSON.stringify(payload ?? null));
}

const frame = (event, data) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function broadcast(event, data) {
  const payload = frame(event, data);
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

export function pushState(next) {
  if (!next) return;
  state = next.steps
    ? next
    : { ...(state ?? {}), ...next, steps: state?.steps ?? [] };
  broadcast("state", next);
}

function openStream(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    ...CORS,
  });
  res.write("retry: 1000\n\n");
  if (state) res.write(frame("state", state));
  clients.add(res);
  req.on("close", () => clients.delete(res));
}

function readBody(req, res, onDone) {
  let body = "";
  let tooBig = false;
  req.on("data", (chunk) => {
    if (tooBig) return;
    body += chunk;
    if (body.length > MAX_BODY) {
      tooBig = true;
      res.writeHead(413, CORS).end();
      req.destroy();
    }
  });
  req.on("end", () => {
    if (tooBig) return;
    try {
      onDone(JSON.parse(body));
    } catch {
      res.writeHead(400, CORS).end();
    }
  });
}

function readCommand(req, res) {
  readBody(req, res, (cmd) => {
    handler(cmd);
    res.writeHead(204, CORS).end();
  });
}

function readAsk(req, res) {
  readBody(req, res, (request) => {
    const id = nextAskId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      res.writeHead(504, CORS).end();
    }, ASK_TIMEOUT_MS);
    pending.set(id, { res, timer });
    res.on("close", () => {
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      clearTimeout(entry.timer);
    });
    asker({ ...request, id });
  });
}

function authorized(url) {
  const given = Buffer.from(url.searchParams.get("k") ?? "");
  const expected = Buffer.from(accessKey ?? "");
  return (
    expected.length > 0 &&
    given.length === expected.length &&
    crypto.timingSafeEqual(given, expected)
  );
}

const hostOf = (req) => (req.headers.host ?? "localhost").split(":")[0];

function redirect(res, location) {
  res.writeHead(302, { Location: location, ...CORS }).end();
}

function route(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = url.pathname;

  if (req.method === "OPTIONS") {
    res
      .writeHead(204, {
        ...CORS,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      })
      .end();
    return;
  }

  if (p.startsWith("/podium/")) {
    if (!podiumHandler?.(req, res, url)) res.writeHead(404, CORS).end();
    return;
  }

  const isApi =
    p === `${PREFIX}/events` || p === `${PREFIX}/cmd` || p === `${PREFIX}/ask`;
  if (isApi && (!mobileEnabled || !authorized(url))) {
    res.writeHead(401, CORS).end();
    return;
  }

  if (p === `${PREFIX}/events`) {
    openStream(req, res);
    return;
  }

  if (p === `${PREFIX}/cmd` || p === `${PREFIX}/ask`) {
    if (req.method !== "POST") {
      res.writeHead(405, CORS).end();
      return;
    }
    if (p === `${PREFIX}/cmd`) readCommand(req, res);
    else readAsk(req, res);
    return;
  }

  if (p === "/" || p === "" || p === `${PREFIX}/`) {
    redirect(res, PREFIX);
    return;
  }

  if (p === PREFIX) {
    if (devPort) {
      redirect(res, `http://${hostOf(req)}:${devPort}${PREFIX}${url.search}`);
      return;
    }
    serveFile(res, staticRoot, "mobile.html");
    return;
  }

  const file = decodePath(p);
  if (file === null) {
    res.writeHead(400, CORS).end();
    return;
  }
  serveFile(res, staticRoot, file.replace(/^\/+/, ""));
}

function listen(port) {
  return new Promise((resolve) => {
    const srv = http.createServer(guarded(route));
    srv.requestTimeout = 0;
    srv.headersTimeout = 0;
    srv.keepAliveTimeout = 0;
    srv.once("error", (err) => resolve({ ok: false, error: err.code }));
    srv.listen(port, "0.0.0.0", () => resolve({ ok: true, server: srv }));
  });
}

export async function start(basePort, root, devServerPort, key) {
  if (server) return status();
  staticRoot = root;
  accessKey = key;
  devPort = devServerPort ?? null;

  let lastError = "EADDRINUSE";
  for (let port = basePort; port < basePort + 5; port++) {
    const result = await listen(port);
    if (result.ok) {
      server = result.server;
      activePort = port;
      heartbeat = setInterval(() => {
        for (const res of clients) {
          try {
            res.write(": ping\n\n");
          } catch {
            clients.delete(res);
          }
        }
      }, HEARTBEAT_MS);
      return status();
    }
    lastError = result.error;
    if (lastError !== "EADDRINUSE") break;
  }
  return { ...status(), error: lastError };
}

export function stop() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  for (const res of clients) {
    try {
      res.end();
    } catch {
      /* already gone */
    }
  }
  clients.clear();
  for (const { res, timer } of pending.values()) {
    clearTimeout(timer);
    try {
      res.writeHead(503, CORS).end();
    } catch {
      /* already gone */
    }
  }
  pending.clear();
  server?.close();
  server?.closeAllConnections();
  server = null;
  activePort = null;
  return status();
}

export function status() {
  return {
    running: server !== null,
    port: activePort,
    path: `${PREFIX}?k=${accessKey ?? ""}`,
    clients: clients.size,
    addresses: localAddresses(),
  };
}
