import crypto from "crypto";
import os from "os";
import { createInkBoard, readSpeaker } from "../ink/board.js";
import { createPodiumRouter, normalizePermissions } from "./router.js";
import { createPodiumService } from "./service.js";

export const PAIR_TIMEOUT_MS = 120000;
const MAX_DEVICES = 20;
const SERVER_ID = /^[a-f0-9]{32}$/;
const TOKEN_HASH = /^[a-f0-9]{64}$/;

const hashToken = (token) =>
  crypto.createHash("sha256").update(token, "utf8").digest();

function normalizeDevices(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (d) =>
        d &&
        typeof d.id === "string" &&
        typeof d.tokenHash === "string" &&
        TOKEN_HASH.test(d.tokenHash),
    )
    .map((d) => ({
      id: d.id,
      name: typeof d.name === "string" ? d.name : d.id,
      tokenHash: d.tokenHash,
      pairedAt: Number.isFinite(d.pairedAt) ? d.pairedAt : 0,
    }));
}

export function normalizeHostConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: src.enabled === true,
    locked: src.locked === true,
    permissions: normalizePermissions(src.permissions),
    serverId:
      typeof src.serverId === "string" && SERVER_ID.test(src.serverId)
        ? src.serverId
        : crypto.randomBytes(16).toString("hex"),
    devices: normalizeDevices(src.devices),
  };
}

export function createPodiumHost({
  loadConfig,
  saveConfig,
  server,
  createBeacon,
  createPowerPoint,
  mediaPath,
  slidePath,
  sendToApp,
  onInk = () => {},
  hostName = os.hostname(),
  log = console,
  now = () => Date.now(),
  pairTimeoutMs = PAIR_TIMEOUT_MS,
}) {
  let config = normalizeHostConfig(null);
  let active = false;
  let ready = null;
  let saving = Promise.resolve();
  let pairSeq = 0;
  const pendingPairs = new Map();

  const persist = () => {
    const snapshot = JSON.parse(JSON.stringify(config));
    saving = saving
      .then(() => saveConfig(snapshot))
      .catch((err) => log.error("[podium] saving settings failed:", err?.message ?? err));
    return saving;
  };

  const notify = () =>
    sendToApp("podium-status", {
      enabled: config.enabled,
      locked: config.locked,
      connected: service.connectedDevices().size,
      ...drawing(),
    });

  const router = createPodiumRouter({
    onState: (state) => service.pushState(state),
    onAp: (cmd) => sendToApp("podium-cmd", cmd),
    onPowerPoint: (cmd) => {
      leaveInk();
      if (cmd.action === "next") powerpoint?.next();
      else if (cmd.action === "prev") powerpoint?.prev();
      else if (cmd.action === "goto") powerpoint?.goto(cmd.slide);
      else powerpoint?.video(cmd.action, cmd.video);
    },
  });

  let inkLive = false;
  let showRunning = false;

  const speakers = new Map();

  function currentSpeaker() {
    const connected = service.connectedDevices();
    for (const id of [...speakers.keys()]) if (!connected.has(id)) speakers.delete(id);
    const all = [...speakers];
    return all.find(([, speaker]) => speaker.active) ?? all[0] ?? null;
  }

  function drawing() {
    return {
      speaker: currentSpeaker()?.[1] ?? null,
      drawAllowed: config.permissions.draw,
    };
  }

  function receiveInk(batch, deviceId) {
    if (batch?.status === undefined) return board.receive(batch);
    const speaker = readSpeaker(batch.status);
    if (!speaker) return null;
    speakers.set(deviceId, speaker);
    notify();
    return { ok: true };
  }

  function commandInk(command) {
    const [deviceId, speaker] = currentSpeaker() ?? [];
    if (command?.action === "clear" && !speaker?.active) {
      board.clear();
      return true;
    }
    if (!speaker || (command?.action !== "enter" && !speaker.active)) return false;
    return service.sendInk(command, deviceId);
  }

  function leaveInk() {
    if (inkLive) sendToApp("podium-cmd", { target: "ink", action: "off" });
  }

  const board = createInkBoard({
    onOps: onInk,
    onEnter: () => sendToApp("podium-cmd", { target: "ink", action: "on" }),
    onOwner: (owner) => router.setInk({ owner }),
    refusal: () => {
      if (config.locked) return "locked";
      return config.permissions.draw ? null : "denied";
    },
  });

  function verifyToken(token) {
    if (typeof token !== "string" || !token) return null;
    const given = hashToken(token);
    let match = null;
    for (const device of config.devices) {
      const stored = Buffer.from(device.tokenHash, "hex");
      if (stored.length === given.length && crypto.timingSafeEqual(stored, given)) {
        match = device.id;
      }
    }
    return match;
  }

  async function addDevice({ deviceId, deviceName }) {
    const token = crypto.randomBytes(24).toString("base64url");
    const others = config.devices.filter((d) => d.id !== deviceId);
    config.devices = [
      ...others,
      {
        id: deviceId,
        name: deviceName,
        tokenHash: hashToken(token).toString("hex"),
        pairedAt: now(),
      },
    ].slice(-MAX_DEVICES);
    await persist();
    notify();
    return token;
  }

  function requestPair(info, signal) {
    if (!config.enabled) return Promise.resolve(null);
    const id = ++pairSeq;
    return new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        pendingPairs.delete(id);
        signal?.removeEventListener("abort", onAbort);
        sendToApp("podium-pair-close", { id });
        if (!ok || !config.enabled) {
          resolve(null);
          return;
        }
        addDevice(info).then(resolve, (err) => {
          log.error("[podium] pairing could not be saved:", err?.message ?? err);
          resolve(null);
        });
      };
      const onAbort = () => finish(false);
      if (signal?.aborted) {
        resolve(null);
        return;
      }
      signal?.addEventListener("abort", onAbort);
      timer = setTimeout(() => finish(false), pairTimeoutMs);
      pendingPairs.set(id, finish);
      if (!sendToApp("podium-pair-request", { id, name: info.deviceName })) finish(false);
    });
  }

  const service = createPodiumService({
    identity: () => ({ serverId: config.serverId, name: hostName }),
    verifyToken,
    requestPair,
    onCommand: (cmd) => router.command(cmd),
    onInk: receiveInk,
    mediaPath,
    slidePath,
    onClientsChange: notify,
  });

  const beacon = createBeacon(() => {
    const status = server.status();
    return active && status.running
      ? { id: config.serverId, name: hostName, port: status.port }
      : null;
  });

  const powerpoint = createPowerPoint((state) => {
    if (state?.running === true && !showRunning) leaveInk();
    showRunning = state?.running === true;
    router.setPowerPoint(state);
  });

  server.setHandler((req, res, url) => active && service.handle(req, res, url));

  async function activate() {
    if (active) return;
    active = true;
    await server.want(true);
    if (!active) return;
    beacon.start();
    powerpoint?.start();
  }

  async function deactivate() {
    if (!active) return;
    active = false;
    for (const finish of [...pendingPairs.values()]) finish(false);
    service.close();
    beacon.stop();
    powerpoint?.stop();
    router.setPowerPoint({ running: false });
    await server.want(false);
  }

  function settings() {
    const connected = service.connectedDevices();
    const status = server.status();
    return {
      enabled: config.enabled,
      locked: config.locked,
      permissions: { ...config.permissions },
      devices: config.devices.map(({ id, name, pairedAt }) => ({
        id,
        name,
        pairedAt,
        connected: connected.has(id),
      })),
      server: {
        running: active && status.running,
        port: status.port ?? null,
        error: active ? (status.error ?? null) : null,
      },
      powerpoint: powerpoint !== null,
      ...drawing(),
    };
  }

  return {
    init() {
      ready ??= (async () => {
        let raw = null;
        try {
          raw = await loadConfig();
        } catch (err) {
          log.error("[podium] reading settings failed:", err?.message ?? err);
        }
        config = normalizeHostConfig(raw);
        router.setPermissions(config.permissions);
        router.setLocked(config.locked);
        service.pushState(router.state());
        if (raw?.serverId !== config.serverId) await persist();
        if (config.enabled) await activate();
      })();
      return ready;
    },
    async settings() {
      await ready;
      return settings();
    },
    async setEnabled(enabled) {
      await ready;
      config.enabled = enabled === true;
      await persist();
      if (config.enabled) await activate();
      else await deactivate();
      notify();
      return settings();
    },
    async setPermissions(raw) {
      await ready;
      config.permissions = normalizePermissions({ ...config.permissions, ...raw });
      router.setPermissions(config.permissions);
      await persist();
      notify();
      return settings();
    },
    async setLocked(locked) {
      await ready;
      config.locked = locked === true;
      router.setLocked(config.locked);
      await persist();
      notify();
      return settings();
    },
    async removeDevice(id) {
      await ready;
      config.devices = config.devices.filter((d) => d.id !== id);
      await persist();
      service.disconnect(id);
      notify();
      return settings();
    },
    answerPair(id, ok) {
      pendingPairs.get(id)?.(ok === true);
    },
    feed: (raw) => router.setFeed(raw),
    setInk({ live, visible }) {
      inkLive = live === true;
      router.setInk({ live: inkLive && visible === true });
    },
    commandInk,
    apFocused: () => router.apFocused(),
    state: () => router.state(),
    shutdown() {
      active = false;
      for (const finish of [...pendingPairs.values()]) finish(false);
      service.close();
      beacon.stop();
      powerpoint?.stop();
    },
  };
}
