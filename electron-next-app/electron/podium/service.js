import { CORS, decodePath, serveImmutable } from "../httpStatic.js";

export const PODIUM_PREFIX = "/podium/";
export const APP_ID = "assembly-presenter";

const MAX_BODY = 16 * 1024;
const MAX_INK_BODY = 16 * 1024 * 1024;
export const HEARTBEAT_MS = 5000;
const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;
const MEDIA_NAME = /^[a-f0-9]{64}(?:-thumb)?\.(?:jpg|png|webp|gif|avif)$/;
const DECK = /^[a-f0-9]{40}$/;
const SLIDE = /^([1-9]\d{0,3})\.png$/;

const json = (res, status, body) =>
  res
    .writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS,
    })
    .end(JSON.stringify(body));

const frame = (event, data) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function readJson(req, res, onDone, maxBody = MAX_BODY) {
  const chunks = [];
  let size = 0;
  let tooBig = false;
  req.on("data", (chunk) => {
    if (tooBig) return;
    chunks.push(chunk);
    size += chunk.length;
    if (size > maxBody) {
      tooBig = true;
      res.writeHead(413, CORS).end();
      req.destroy();
    }
  });
  req.on("end", () => {
    if (tooBig) return;
    let parsed;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      res.writeHead(400, CORS).end();
      return;
    }
    onDone(parsed);
  });
}

const stamped = (state) =>
  state.video ? { ...state, video: { ...state.video, now: Date.now() } } : state;

const tilesKey = (state) =>
  state ? `${state.deck}\n${JSON.stringify(state.tiles)}` : "";

export function createPodiumService({
  identity,
  verifyToken,
  requestPair,
  onCommand,
  onInk = () => null,
  mediaPath,
  slidePath,
  onClientsChange = () => {},
  heartbeatMs = HEARTBEAT_MS,
}) {
  const clients = new Map();
  let state = null;
  let sentTiles = "";
  let pairing = null;
  let heartbeat = null;

  const devicesChanged = () => onClientsChange(connectedDevices());

  function connectedDevices() {
    return new Set(clients.values());
  }

  function ensureHeartbeat() {
    if (heartbeat || clients.size === 0) return;
    heartbeat = setInterval(() => {
      for (const res of clients.keys()) {
        try {
          res.write(": ping\n\n");
        } catch {
          clients.delete(res);
        }
      }
      if (clients.size === 0) stopHeartbeat();
    }, heartbeatMs);
  }

  function stopHeartbeat() {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
  }

  function send(res, payload) {
    try {
      res.write(payload);
      return true;
    } catch {
      clients.delete(res);
      return false;
    }
  }

  function pushState(next) {
    if (!next) return;
    const key = tilesKey(next);
    const full = key !== sentTiles;
    state = next;
    sentTiles = key;
    if (clients.size === 0) return;
    const { tiles, ...rest } = stamped(next);
    const payload = frame("state", full ? { ...rest, tiles } : rest);
    for (const res of [...clients.keys()]) send(res, payload);
  }

  function openStream(res, deviceId) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...CORS,
    });
    res.write("retry: 1000\n\n");
    if (state) res.write(frame("state", stamped(state)));
    clients.set(res, deviceId);
    ensureHeartbeat();
    devicesChanged();
    res.on("close", () => {
      if (!clients.delete(res)) return;
      if (clients.size === 0) stopHeartbeat();
      devicesChanged();
    });
  }

  function pair(req, res) {
    readJson(req, res, (body) => {
      const deviceId = body?.deviceId;
      const deviceName =
        typeof body?.deviceName === "string"
          ? body.deviceName.trim().slice(0, 64)
          : "";
      if (typeof deviceId !== "string" || !DEVICE_ID.test(deviceId)) {
        json(res, 400, { error: "bad-request" });
        return;
      }
      if (pairing) {
        json(res, 409, { error: "busy" });
        return;
      }
      const controller = new AbortController();
      pairing = controller;
      res.on("close", () => controller.abort());
      Promise.resolve()
        .then(() =>
          requestPair({ deviceId, deviceName: deviceName || deviceId }, controller.signal),
        )
        .catch((err) => {
          console.error("[podium] pairing failed:", err?.message ?? err);
          return null;
        })
        .then((token) => {
          if (pairing === controller) pairing = null;
          if (res.writableEnded || res.destroyed) return;
          if (!token) {
            json(res, 403, { error: "refused" });
            return;
          }
          const { serverId, name } = identity();
          json(res, 200, { token, serverId, name });
        });
    });
  }

  function command(req, res, deviceId) {
    readJson(req, res, (cmd) => {
      json(res, 200, { ok: onCommand(cmd, deviceId) === true });
    });
  }

  function sendInk(command, deviceId) {
    const payload = frame("ink", command);
    let sent = false;
    for (const [res, id] of [...clients]) {
      if (id === deviceId && send(res, payload)) sent = true;
    }
    return sent;
  }

  function ink(req, res, deviceId) {
    readJson(
      req,
      res,
      (batch) => {
        const reply = onInk(batch, deviceId);
        if (reply) json(res, 200, reply);
        else json(res, 400, { error: "bad-request" });
      },
      MAX_INK_BODY,
    );
  }

  function serveMedia(req, res, rest) {
    const name = decodePath(rest) ?? "";
    if (!MEDIA_NAME.test(name)) {
      res.writeHead(404, CORS).end();
      return;
    }
    serveImmutable(req, res, mediaPath(name), `image/${mimeOf(name)}`);
  }

  function serveSlide(req, res, rest) {
    const [deck, file, extra] = rest.split("/");
    const match = SLIDE.exec(file ?? "");
    if (extra !== undefined || !DECK.test(deck ?? "") || !match) {
      res.writeHead(404, CORS).end();
      return;
    }
    serveImmutable(req, res, slidePath(deck, Number(match[1])), "image/png");
  }

  function handle(req, res, url) {
    const p = url.pathname;
    if (!p.startsWith(PODIUM_PREFIX)) return false;
    const route = p.slice(PODIUM_PREFIX.length);

    if (route === "hello") {
      const { serverId, name } = identity();
      json(res, 200, { app: APP_ID, serverId, name });
      return true;
    }

    if (route === "pair") {
      if (req.method !== "POST") {
        res.writeHead(405, CORS).end();
        return true;
      }
      pair(req, res);
      return true;
    }

    const deviceId = verifyToken(url.searchParams.get("k") ?? "");
    if (!deviceId) {
      res.writeHead(401, CORS).end();
      return true;
    }

    if (route === "check") {
      json(res, 200, { ok: true });
      return true;
    }
    if (route === "events") {
      openStream(res, deviceId);
      return true;
    }
    if (route === "cmd") {
      if (req.method !== "POST") {
        res.writeHead(405, CORS).end();
        return true;
      }
      command(req, res, deviceId);
      return true;
    }
    if (route === "ink") {
      if (req.method !== "POST") {
        res.writeHead(405, CORS).end();
        return true;
      }
      ink(req, res, deviceId);
      return true;
    }
    if (route.startsWith("media/")) {
      serveMedia(req, res, route.slice("media/".length));
      return true;
    }
    if (route.startsWith("ppt/")) {
      serveSlide(req, res, route.slice("ppt/".length));
      return true;
    }
    res.writeHead(404, CORS).end();
    return true;
  }

  function disconnect(deviceId) {
    let dropped = false;
    for (const [res, id] of [...clients]) {
      if (deviceId !== undefined && id !== deviceId) continue;
      clients.delete(res);
      dropped = true;
      try {
        res.end();
      } catch {
        /* already gone */
      }
    }
    if (clients.size === 0) stopHeartbeat();
    if (dropped) devicesChanged();
  }

  function close() {
    disconnect();
    pairing?.abort();
    pairing = null;
  }

  return { handle, pushState, sendInk, disconnect, close, connectedDevices };
}

function mimeOf(name) {
  const ext = name.slice(name.lastIndexOf(".") + 1);
  return ext === "jpg" ? "jpeg" : ext;
}
