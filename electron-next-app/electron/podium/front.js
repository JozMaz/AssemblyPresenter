import http from "http";
import os from "os";
import { APP_ID } from "./service.js";
import { probe as probeServer, serverBase } from "./discovery.js";

export const FRONT_TIMING = {
  connectMs: 5000,
  idleMs: 20000,
  retryMs: 2000,
  refusedMs: 1000,
  netPollMs: 500,
  reopenMs: 250,
  steadyMs: 1500,
  firstStateMs: 3000,
  commandMs: 5000,
  inkMs: 4000,
  mediaMs: 20000,
  helloMs: 3000,
};

export const MEDIA_HOST = "podium";
const MEDIA_PATH =
  /^(?:media\/[a-f0-9]{64}(?:-thumb)?\.(?:jpg|png|webp|gif|avif)|ppt\/[a-f0-9]{40}\/[1-9]\d{0,3}\.png)$/;
const MEDIA_CACHE_BYTES = 128 * 1024 * 1024;
const MEDIA_MAX_BYTES = 24 * 1024 * 1024;
const JSON_MAX_BYTES = 64 * 1024;
const INK_MAX_BYTES = 16 * 1024 * 1024;
const INK_BYTES_PER_MS = 200;
const PREFETCH_AT_ONCE = 3;
const IMMUTABLE = "public, max-age=31536000, immutable";

export const hostOf = (link) => `${link.address}:${link.port}`;

export function hasNetwork(interfaces = os.networkInterfaces()) {
  return Object.values(interfaces).some((list) =>
    (list ?? []).some(
      (ni) => !ni.internal && ni.family === "IPv4" && !ni.address.startsWith("169.254."),
    ),
  );
}

const LOCAL_ONLY = /^(?:127\.|169\.254\.|localhost$|::1$)/;

export function linkReason(err, { platform = process.platform, online = true, address = "" } = {}) {
  const code = err?.code ?? "";
  if (code === "ECONNREFUSED") return "notRunning";
  if (!online && !LOCAL_ONLY.test(address)) return "offline";
  if (platform === "darwin" && code === "EHOSTUNREACH") return "blocked";
  return "unreachable";
}

export function call(
  url,
  { method = "GET", body, timeoutMs, maxBytes = JSON_MAX_BYTES, request = http.request, agent = false },
) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(value);
    };
    const req = request(
      url,
      {
        method,
        agent,
        headers: body
          ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }
          : {},
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > maxBytes) {
            req.destroy();
            finish(reject, Object.assign(new Error("too large"), { code: "ETOOBIG" }));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () =>
          finish(resolve, {
            status: res.statusCode,
            type: String(res.headers["content-type"] ?? ""),
            data: Buffer.concat(chunks),
          }),
        );
        res.on("error", (err) => finish(reject, err));
        res.on("close", () => {
          if (!res.complete) {
            finish(reject, Object.assign(new Error("cut off"), { code: "ECONNRESET" }));
          }
        });
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      finish(reject, Object.assign(new Error("timed out"), { code: "ETIMEDOUT" }));
    }, timeoutMs);
    req.on("error", (err) => finish(reject, err));
    req.end(body);
  });
}

const parseJson = (data) => {
  try {
    return JSON.parse(data.toString("utf8"));
  } catch {
    return null;
  }
};

export async function diagnose(target, { timeoutMs = FRONT_TIMING.helloMs, platform, online } = {}) {
  try {
    const { status, data } = await call(`${serverBase(target)}/podium/hello`, { timeoutMs });
    if (status === 404) return "disabled";
    const body = parseJson(data);
    if (status !== 200 || body?.app !== APP_ID) return "server";
    return null;
  } catch (err) {
    return linkReason(err, { platform, online: online ?? hasNetwork(), address: target.address });
  }
}

export function createSseParser(onEvent) {
  let buffer = "";
  let event = "";
  let data = [];
  return (chunk) => {
    buffer += chunk;
    let cut;
    while ((cut = buffer.search(/\r\n|\r|\n/)) >= 0) {
      if (cut === buffer.length - 1 && buffer[cut] === "\r") break;
      const line = buffer.slice(0, cut);
      buffer = buffer.slice(cut + (buffer.startsWith("\r\n", cut) ? 2 : 1));
      if (line === "") {
        if (data.length) onEvent(event || "message", data.join("\n"));
        event = "";
        data = [];
        continue;
      }
      if (line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      let value = colon < 0 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
  };
}

const LOADING = { state: "loading", serverName: "", address: "", reason: null };

function onLocalClock(video) {
  if (!video || typeof video !== "object") return null;
  const { now, ...rest } = video;
  const offset = Number.isFinite(now) ? Date.now() - now : 0;
  return { ...rest, at: rest.at + offset };
}

export function createPodiumFront({
  onInkCommand = () => {},
  link,
  emit,
  timing: custom = FRONT_TIMING,
  platform = process.platform,
  online = hasNetwork,
  probe = null,
  request = http.request,
  log = console,
}) {
  const timing = { ...FRONT_TIMING, ...custom };
  const hello = probe ?? ((target) => probeServer(target, { timeoutMs: timing.helloMs }));
  let info = { ...LOADING };
  let state = null;
  let seq = 0;
  let generation = 0;
  let active = null;
  let attemptStop = null;
  let sleeper = null;
  const cache = new Map();
  let cacheBytes = 0;
  const inflight = new Map();
  let prefetchQueue = [];
  let prefetching = 0;
  let inkAgent = null;

  const send = (payload) => emit({ seq: ++seq, ...payload });

  function update(patch) {
    const next = { ...info, ...patch };
    if (
      next.state === info.state &&
      next.serverName === info.serverName &&
      next.address === info.address &&
      next.reason === info.reason
    ) {
      return;
    }
    info = next;
    send({ link: info });
  }

  function setState(next) {
    state = next;
    send({ state });
    if (next?.tiles) prefetch(next.tiles);
  }

  function wait(ms, gen, untilOnline = false) {
    return new Promise((resolve) => {
      if (gen !== generation) {
        resolve();
        return;
      }
      let poll = null;
      const done = () => {
        clearTimeout(timer);
        clearInterval(poll);
        sleeper = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      if (untilOnline) {
        poll = setInterval(() => {
          if (online()) done();
        }, timing.netPollMs);
      }
      sleeper = done;
    });
  }

  const reasonFor = (err, target) =>
    linkReason(err, { platform, online: online(), address: target.address });

  function attempt(target) {
    return new Promise((resolve) => {
      let settled = false;
      let opened = false;
      let fresh = true;
      let openedAt = 0;
      let idleTimer = null;
      let firstTimer = null;
      let req = null;

      const finish = (outcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        clearTimeout(idleTimer);
        clearTimeout(firstTimer);
        attemptStop = null;
        req?.destroy();
        resolve(outcome);
      };
      const closed = () => ({ kind: "closed", lasted: Date.now() - openedAt });
      const lost = () => finish(opened ? closed() : { kind: "failed", reason: "unreachable" });
      const alive = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(lost, timing.idleMs);
      };
      const connectTimer = setTimeout(
        () => finish({ kind: "failed", reason: reasonFor({ code: "ETIMEDOUT" }, target) }),
        timing.connectMs,
      );
      attemptStop = () => finish({ kind: "stopped" });

      const parse = createSseParser((event, data) => {
        if (event !== "state" && event !== "ink") return;
        let patch;
        try {
          patch = JSON.parse(data);
        } catch {
          return;
        }
        if (!patch || typeof patch !== "object") return;
        if (event === "ink") {
          onInkCommand(patch);
          return;
        }
        const base = fresh ? {} : (state ?? {});
        fresh = false;
        clearTimeout(firstTimer);
        setState({
          ...base,
          ...patch,
          tiles: patch.tiles ?? base.tiles ?? [],
          video: onLocalClock(patch.video),
        });
      });

      const url = `${serverBase(target)}/podium/events?k=${encodeURIComponent(target.token)}`;
      try {
        req = request(url, { headers: { Accept: "text/event-stream" }, agent: false }, (res) => {
          const stream = String(res.headers["content-type"] ?? "").startsWith("text/event-stream");
          if (res.statusCode !== 200 || !stream) {
            res.resume();
            if (res.statusCode === 401) finish({ kind: "unauthorized" });
            else if (res.statusCode === 404) finish({ kind: "failed", reason: "disabled" });
            else finish({ kind: "failed", reason: "server" });
            return;
          }
          clearTimeout(connectTimer);
          opened = true;
          openedAt = Date.now();
          active = target;
          update({ state: "open", reason: null });
          alive();
          firstTimer = setTimeout(() => {
            if (fresh) setState(null);
          }, timing.firstStateMs);
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            alive();
            parse(chunk);
          });
          res.on("end", lost);
          res.on("close", lost);
          res.on("error", lost);
        });
      } catch (err) {
        finish({ kind: "failed", reason: reasonFor(err, target) });
        return;
      }
      req.on("socket", (socket) => socket.setKeepAlive?.(true, 5000));
      req.on("error", (err) =>
        finish(opened ? closed() : { kind: "failed", reason: reasonFor(err, target) }),
      );
      req.end();
    });
  }

  async function step(gen, ready, memory) {
    const target = memory.moved ?? (await link.stored());
    memory.moved = null;
    if (gen !== generation) return false;
    if (!target) {
      active = null;
      if (state) setState(null);
      update({ state: "unpaired", serverName: "", address: "", reason: null });
      return false;
    }
    update({
      state: memory.wasOpen ? "lost" : "connecting",
      serverName: target.serverName ?? "",
      address: hostOf(target),
    });
    ready();
    const outcome = await attempt(target);
    if (gen !== generation || outcome.kind === "stopped") return false;
    if (outcome.kind === "closed") {
      memory.wasOpen = true;
      memory.quickCloses = outcome.lasted < timing.steadyMs ? memory.quickCloses + 1 : 0;
      update({ state: "lost", reason: null });
      const pause =
        memory.quickCloses > 1
          ? Math.min(timing.retryMs * (memory.quickCloses - 1), timing.retryMs * 5)
          : timing.reopenMs;
      await wait(pause, gen);
      return true;
    }
    let reason = outcome.reason;
    if (outcome.kind === "unauthorized") {
      const answer = await hello(target);
      if (gen !== generation) return false;
      if (answer?.id === target.serverId) {
        active = null;
        update({ state: "revoked", reason: null });
        return false;
      }
      reason = answer ? "notFound" : "unreachable";
    }
    const offline = reason === "offline";
    let found = null;
    if (!offline) {
      try {
        found = await link.locate(target);
      } catch (err) {
        log.error("[podium] looking for the computer failed:", err?.message ?? err);
      }
    }
    if (gen !== generation) return false;
    if (found && hostOf(found) !== hostOf(target)) {
      Promise.resolve(link.keep(found)).catch((err) =>
        log.error("[podium] saving the new address failed:", err?.message ?? err),
      );
      memory.moved = found;
      return true;
    }
    update({ state: memory.wasOpen ? "lost" : "connecting", reason });
    await wait(reason === "notRunning" ? timing.refusedMs : timing.retryMs, gen, offline);
    return true;
  }

  async function run(gen, ready) {
    const memory = { wasOpen: false, moved: null, quickCloses: 0 };
    while (gen === generation) {
      try {
        if (!(await step(gen, ready, memory))) return;
      } catch (err) {
        log.error("[podium] connection attempt failed:", err?.message ?? err);
        if (gen !== generation) return;
        update({ state: memory.wasOpen ? "lost" : "connecting", reason: "unreachable" });
        ready();
        await wait(timing.retryMs, gen);
      }
    }
  }

  function halt() {
    generation += 1;
    attemptStop?.();
    sleeper?.();
    active = null;
    inkAgent?.destroy();
    inkAgent = null;
    prefetchQueue = [];
    if (info.state === "open") update({ state: "connecting" });
  }

  function remember(path, item) {
    cache.set(path, item);
    cacheBytes += item.data.length;
    for (const [key, old] of cache) {
      if (cacheBytes <= MEDIA_CACHE_BYTES) break;
      if (key === path) continue;
      cache.delete(key);
      cacheBytes -= old.data.length;
    }
  }

  async function media(path) {
    if (typeof path !== "string" || !MEDIA_PATH.test(path)) return null;
    const hit = cache.get(path);
    if (hit) {
      cache.delete(path);
      cache.set(path, hit);
      return hit;
    }
    const pending = inflight.get(path);
    if (pending) return pending;
    const job = (async () => {
      const target = active ?? (await link.stored());
      if (!target) return null;
      const { status, type, data } = await call(
        `${serverBase(target)}/podium/${path}?k=${encodeURIComponent(target.token)}`,
        { timeoutMs: timing.mediaMs, maxBytes: MEDIA_MAX_BYTES, request },
      );
      if (status !== 200 || data.length === 0) return null;
      const item = { data, type: type || "application/octet-stream" };
      remember(path, item);
      return item;
    })()
      .catch(() => null)
      .finally(() => inflight.delete(path));
    inflight.set(path, job);
    return job;
  }

  function pumpPrefetch() {
    while (prefetching < PREFETCH_AT_ONCE && prefetchQueue.length) {
      const path = prefetchQueue.shift();
      if (cache.has(path)) continue;
      prefetching += 1;
      void media(path).finally(() => {
        prefetching -= 1;
        pumpPrefetch();
      });
    }
  }

  function prefetch(tiles) {
    prefetchQueue = tiles
      .map((tile) => tile?.image)
      .filter((path) => typeof path === "string" && MEDIA_PATH.test(path) && !cache.has(path));
    pumpPrefetch();
  }

  function start() {
    halt();
    update({ reason: null });
    const gen = generation;
    return new Promise((ready) => {
      void run(gen, ready).finally(ready);
    });
  }

  return {
    start,

    stop: halt,

    wake() {
      if (["open", "lost", "connecting"].includes(info.state)) void start();
    },

    current: () => ({ seq, link: info, state }),

    async send(cmd) {
      const target = info.state === "open" ? active : null;
      if (!target) return false;
      try {
        const { status, data } = await call(
          `${serverBase(target)}/podium/cmd?k=${encodeURIComponent(target.token)}`,
          { method: "POST", body: JSON.stringify(cmd), timeoutMs: timing.commandMs, request },
        );
        return status === 200 && parseJson(data)?.ok === true;
      } catch {
        return false;
      }
    },

    async ink(batch) {
      const target = info.state === "open" ? active : null;
      if (!target) return { ok: false, reason: "offline" };
      inkAgent ??= new http.Agent({ keepAlive: true, maxSockets: 1 });
      const body = JSON.stringify(batch);
      try {
        const { status, data } = await call(
          `${serverBase(target)}/podium/ink?k=${encodeURIComponent(target.token)}`,
          {
            method: "POST",
            body,
            timeoutMs: timing.inkMs + body.length / INK_BYTES_PER_MS,
            maxBytes: INK_MAX_BYTES,
            request,
            agent: inkAgent,
          },
        );
        const reply = parseJson(data);
        if (status === 200 && typeof reply?.ok === "boolean") return reply;
        return { ok: false, reason: status === 400 ? "sync" : "offline" };
      } catch {
        return { ok: false, reason: "offline" };
      }
    },

    media,
  };
}

export function wirePodiumFront({ ipcMain, protocol, front, link, parseAddress, diagnoseTarget = diagnose }) {
  ipcMain.handle("podium-front-current", () => front.current());
  ipcMain.handle("podium-front-send", (_, cmd) => front.send(cmd));
  ipcMain.handle("podium-front-ink", (_, batch) => front.ink(batch));
  ipcMain.handle("podium-link-find", () => link.find());
  ipcMain.handle("podium-link-pair", async (_, where) => {
    const target =
      typeof where === "string"
        ? parseAddress(where)
        : parseAddress(`${where?.address}:${where?.port}`);
    if (!target) return { ok: false, error: "address" };
    front.stop();
    try {
      const result = await link.pair(target);
      if (result.ok || result.error !== "unreachable") return result;
      return { ok: false, error: (await diagnoseTarget(target)) ?? "unreachable" };
    } finally {
      await front.start();
    }
  });
  ipcMain.handle("podium-link-cancel", () => {
    link.cancelPairing();
    return true;
  });
  ipcMain.handle("podium-link-forget", async () => {
    front.stop();
    try {
      await link.forget();
    } finally {
      await front.start();
    }
    return true;
  });
  protocol.handle("apmedia", async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== MEDIA_HOST) return new Response(null, { status: 404 });
    const item = await front.media(url.pathname.replace(/^\/+/, ""));
    if (!item) return new Response(null, { status: 404 });
    return new Response(item.data, {
      headers: {
        "Content-Type": item.type,
        "Content-Length": String(item.data.length),
        "Cache-Control": IMMUTABLE,
      },
    });
  });
}
