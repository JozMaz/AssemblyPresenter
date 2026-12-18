import dgram from "dgram";
import os from "os";
import { APP_ID } from "./service.js";

export const DISCOVERY_PORT = 7799;
export const DEFAULT_SERVER_PORT = 7800;

const FIND = "ap-podium-find";
const HERE = "ap-podium-here";
const VERSION = 1;
const SERVER_ID = /^[a-f0-9]{16,64}$/;
const RESEND_MS = 400;
const RESTART_MS = 5000;

const validPort = (port) => Number.isInteger(port) && port > 0 && port < 65536;

function parse(msg) {
  try {
    const data = JSON.parse(msg.toString("utf8"));
    return data && typeof data === "object" && data.v === VERSION ? data : null;
  } catch {
    return null;
  }
}

export function createBeacon({
  getInfo,
  port = DISCOVERY_PORT,
  createSocket = () => dgram.createSocket("udp4"),
  log = console,
}) {
  let socket = null;
  let wanted = false;
  let restartTimer = null;

  function open() {
    const sock = createSocket();
    socket = sock;
    sock.on("message", (msg, rinfo) => {
      if (parse(msg)?.t !== FIND) return;
      const info = getInfo();
      if (!info) return;
      const reply = Buffer.from(
        JSON.stringify({ t: HERE, v: VERSION, id: info.id, name: info.name, port: info.port }),
      );
      sock.send(reply, rinfo.port, rinfo.address, () => {});
    });
    sock.on("error", (err) => {
      log.error("[podium] discovery socket failed:", err?.code ?? err?.message ?? err);
      if (socket !== sock) return;
      socket = null;
      try {
        sock.close();
      } catch {
        /* already closed */
      }
      if (wanted && !restartTimer) {
        restartTimer = setTimeout(() => {
          restartTimer = null;
          if (wanted && !socket) open();
        }, RESTART_MS);
      }
    });
    sock.bind(port);
  }

  return {
    start() {
      wanted = true;
      if (!socket && !restartTimer) open();
    },
    stop() {
      wanted = false;
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = null;
      const sock = socket;
      socket = null;
      try {
        sock?.close();
      } catch {
        /* already closed */
      }
    },
  };
}

const toInt = (ip) =>
  ip.split(".").reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0);

const toIp = (n) =>
  [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join(".");

export function broadcastTargets(interfaces = os.networkInterfaces()) {
  const targets = new Set(["255.255.255.255"]);
  for (const list of Object.values(interfaces)) {
    for (const ni of list ?? []) {
      if (ni.family !== "IPv4" || ni.internal || !ni.netmask) continue;
      if (ni.address.startsWith("169.254.")) continue;
      const mask = toInt(ni.netmask);
      if (mask === 0xffffffff) continue;
      targets.add(toIp((toInt(ni.address) & mask) | (~mask >>> 0)));
    }
  }
  return [...targets];
}

export function discover({
  timeoutMs = 1500,
  port = DISCOVERY_PORT,
  targets = broadcastTargets(),
  createSocket = () => dgram.createSocket("udp4"),
} = {}) {
  return new Promise((resolve) => {
    const found = new Map();
    let sock;
    let finished = false;
    const timers = [];

    const finish = () => {
      if (finished) return;
      finished = true;
      for (const timer of timers) clearTimeout(timer);
      try {
        sock?.close();
      } catch {
        /* already closed */
      }
      resolve([...found.values()]);
    };

    try {
      sock = createSocket();
    } catch {
      finish();
      return;
    }
    sock.on("error", finish);
    sock.on("message", (msg, rinfo) => {
      const data = parse(msg);
      if (data?.t !== HERE) return;
      if (typeof data.id !== "string" || !SERVER_ID.test(data.id)) return;
      if (!validPort(data.port) || found.has(data.id)) return;
      found.set(data.id, {
        id: data.id,
        name: typeof data.name === "string" ? data.name.slice(0, 64) : "",
        address: rinfo.address,
        port: data.port,
      });
    });
    sock.bind(0, () => {
      if (finished) return;
      try {
        sock.setBroadcast(true);
      } catch {
        /* sending to single addresses still works */
      }
      const probe = Buffer.from(JSON.stringify({ t: FIND, v: VERSION }));
      const blast = () => {
        if (finished) return;
        for (const target of targets) sock.send(probe, port, target, () => {});
      };
      blast();
      timers.push(setTimeout(blast, RESEND_MS));
      timers.push(setTimeout(finish, timeoutMs));
    });
  });
}

const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;

export function parseAddress(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  const match = /^(?:https?:\/\/)?([^/:\s]+)(?::(\d{1,5}))?\/?$/.exec(text);
  if (!match || !HOST.test(match[1])) return null;
  const port = match[2] ? Number(match[2]) : DEFAULT_SERVER_PORT;
  return validPort(port) ? { address: match[1], port } : null;
}

export const serverBase = ({ address, port }) => `http://${address}:${port}`;

async function fetchJson(url, { fetchImpl, timeoutMs, signal, init }) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const res = await fetchImpl(url, { ...init, signal: combined });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

export async function probe(target, { fetchImpl = fetch, timeoutMs = 2000 } = {}) {
  try {
    const { status, body } = await fetchJson(`${serverBase(target)}/podium/hello`, {
      fetchImpl,
      timeoutMs,
    });
    if (status !== 200 || body?.app !== APP_ID) return null;
    if (typeof body.serverId !== "string" || !SERVER_ID.test(body.serverId)) return null;
    return {
      id: body.serverId,
      name: typeof body.name === "string" ? body.name.slice(0, 64) : "",
    };
  } catch {
    return null;
  }
}

export async function requestPairing(
  target,
  device,
  { fetchImpl = fetch, timeoutMs = 150000, signal } = {},
) {
  try {
    const { status, body } = await fetchJson(`${serverBase(target)}/podium/pair`, {
      fetchImpl,
      timeoutMs,
      signal,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: device.id, deviceName: device.name }),
      },
    });
    if (status === 200 && typeof body?.token === "string" && body.token) {
      return { ok: true, token: body.token, serverId: body.serverId, name: body.name ?? "" };
    }
    if (status === 409) return { ok: false, error: "busy" };
    if (status === 403) return { ok: false, error: "refused" };
    return { ok: false, error: "unreachable" };
  } catch (err) {
    if (signal?.aborted) return { ok: false, error: "cancelled" };
    return { ok: false, error: err?.name === "TimeoutError" ? "timeout" : "unreachable" };
  }
}
