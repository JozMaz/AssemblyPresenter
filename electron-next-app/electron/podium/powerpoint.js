import { spawn as nodeSpawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import readline from "readline";

export const SLIDE_WIDTH = 640;
const RESTART_MS = 3000;
const RETRY_FAILED_MS = 30000;
const KEEP_DECKS = 30;
const READY_FILE = "ready.json";
const VIDEO_DRIFT_S = 0.4;
const STATE_BLACK = 3;
const STATE_WHITE = 4;
const STATE_DONE = 5;

export const deckIdOf = (file, modified, count) =>
  crypto
    .createHash("sha1")
    .update(`${file}\n${modified}\n${count}`)
    .digest("hex");

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.value)) return value.value;
  if (value === null || value === undefined) return [];
  return [value];
};

const toInt = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isInteger(n) ? n : fallback;
};

export function visibleSlides(count, hidden) {
  const skip = new Set(asArray(hidden).map((n) => toInt(n, -1)));
  const out = [];
  for (let n = 1; n <= count; n++) if (!skip.has(n)) out.push(n);
  return out;
}

export function createPowerPointBridge({
  scriptPath,
  cacheDir,
  onState,
  spawn = nodeSpawn,
  fsImpl = fs,
  log = console,
  now = () => Date.now(),
}) {
  let child = null;
  let wanted = false;
  let restartTimer = null;
  let latest = null;
  let latestAt = 0;
  let video = null;
  let published = "";
  const decks = new Map();
  const queue = [];
  let exporting = null;

  const deckDir = (id) => path.join(cacheDir, id);
  const readyPath = (id) => path.join(deckDir(id), READY_FILE);

  function isReady(id) {
    const known = decks.get(id);
    if (known?.status === "ready") return true;
    try {
      const saved = JSON.parse(fsImpl.readFileSync(readyPath(id), "utf8"));
      if (Number.isInteger(saved?.count)) {
        decks.set(id, { status: "ready" });
        return true;
      }
    } catch {
      /* not exported yet */
    }
    return false;
  }

  function send(message) {
    if (!child?.stdin?.writable) return false;
    try {
      child.stdin.write(`${JSON.stringify(message)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  function wantExport(entry) {
    const file = typeof entry?.file === "string" ? entry.file : "";
    const count = toInt(entry?.count, 0);
    if (!file || count < 1) return null;
    const modified = typeof entry.modified === "string" ? entry.modified : "";
    const id = deckIdOf(file, modified, count);
    if (isReady(id)) return id;
    const known = decks.get(id);
    if (known?.status === "failed" && now() - known.at < RETRY_FAILED_MS) return id;
    if (known?.status === "queued" || known?.status === "exporting") return id;
    decks.set(id, { status: "queued" });
    queue.push({ id, file, count });
    return id;
  }

  function prioritise(id) {
    const at = queue.findIndex((job) => job.id === id);
    if (at > 0) queue.unshift(...queue.splice(at, 1));
  }

  function pump() {
    if (exporting || queue.length === 0 || !child) return;
    const job = queue.shift();
    exporting = job;
    decks.set(job.id, { status: "exporting" });
    if (!send({ cmd: "export", file: job.file, dir: deckDir(job.id), width: SLIDE_WIDTH })) {
      exporting = null;
      decks.delete(job.id);
    }
  }

  function finishExport(message) {
    const job = exporting;
    if (!job || message.dir !== deckDir(job.id)) return;
    exporting = null;
    const count = toInt(message.count, 0);
    const complete =
      message.ok === true &&
      count > 0 &&
      Array.from({ length: count }, (_, i) => i + 1).every((n) =>
        fsImpl.existsSync(path.join(deckDir(job.id), `${n}.png`)),
      );
    if (complete) {
      try {
        fsImpl.writeFileSync(readyPath(job.id), JSON.stringify({ count }));
        decks.set(job.id, { status: "ready" });
      } catch (err) {
        log.error("[podium] could not mark slides as exported:", err?.message ?? err);
        decks.set(job.id, { status: "failed", at: now() });
      }
    } else {
      decks.set(job.id, { status: "failed", at: now() });
    }
    publish();
    pump();
  }

  function videoFrom(raw, slide) {
    const shape = toInt(raw?.id, 0);
    if (shape < 1) return null;
    const next = {
      id: `${slide}:${shape}`,
      playing: raw.playing === true,
      position: Math.max(0, toInt(raw.position, 0)) / 1000,
      duration: Math.max(0, toInt(raw.length, 0)) / 1000,
      at: latestAt,
    };
    if (
      !video ||
      video.id !== next.id ||
      video.playing !== next.playing ||
      video.duration !== next.duration
    ) {
      return next;
    }
    const expected = video.playing
      ? video.position + (latestAt - video.at) / 1000
      : video.position;
    return Math.abs(expected - next.position) > VIDEO_DRIFT_S ? next : video;
  }

  function stateFrom(message) {
    const open = asArray(message.open);
    const ids = new Map();
    for (const entry of open) {
      const id = wantExport(entry);
      if (id) ids.set(entry.file, id);
    }
    const show = message.show;
    if (!show || typeof show !== "object") {
      video = null;
      pump();
      return { running: false };
    }
    const count = toInt(show.count, 0);
    const file = typeof show.file === "string" ? show.file : "";
    const entry = open.find((item) => item?.file === file);
    const deck =
      ids.get(file) ??
      wantExport({ file, count, modified: entry?.modified ?? "" }) ??
      "";
    if (deck) prioritise(deck);
    pump();
    const viewState = toInt(show.state, 0);
    video = videoFrom(show.video, toInt(show.current, 0));
    return {
      running: true,
      title: typeof show.name === "string" ? show.name : "",
      deck,
      slides: visibleSlides(count, show.hidden),
      current: toInt(show.current, 0),
      clickIndex: toInt(show.click, 0),
      clickCount: toInt(show.clicks, 0),
      black: viewState === STATE_BLACK || viewState === STATE_WHITE,
      ended: viewState === STATE_DONE,
      foreground: message.foreground === true,
      ready: deck ? isReady(deck) : false,
      video,
    };
  }

  function publish() {
    if (!latest) return;
    const state = stateFrom(latest);
    const encoded = JSON.stringify(state);
    if (encoded === published) return;
    published = encoded;
    onState(state);
  }

  function handleLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message?.type === "state") {
      latest = message;
      latestAt = now();
      publish();
    } else if (message?.type === "exported") {
      finishExport(message);
    } else if (message?.type === "error") {
      log.error("[podium] PowerPoint:", message.message);
    }
  }

  function scheduleRestart() {
    if (!wanted || restartTimer) return;
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (wanted && !child) launch();
    }, RESTART_MS);
  }

  function reset() {
    if (exporting) {
      decks.delete(exporting.id);
      exporting = null;
    }
    for (const job of queue.splice(0)) decks.delete(job.id);
    latest = null;
    video = null;
    if (published !== JSON.stringify({ running: false })) {
      published = JSON.stringify({ running: false });
      onState({ running: false });
    }
  }

  function launch() {
    let proc;
    try {
      proc = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
        { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
      );
    } catch (err) {
      log.error("[podium] could not start PowerShell:", err?.message ?? err);
      scheduleRestart();
      return;
    }
    child = proc;
    proc.stdout.setEncoding("utf8");
    proc.stderr.setEncoding("utf8");
    readline
      .createInterface({ input: proc.stdout })
      .on("line", (line) => {
        if (child === proc) handleLine(line);
      });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-2000);
    });
    proc.stdin.on("error", () => {});
    const gone = (reason) => {
      if (child !== proc) return;
      child = null;
      reset();
      if (wanted) {
        log.error("[podium] PowerPoint helper stopped:", reason, stderr.trim());
        scheduleRestart();
      }
    };
    proc.on("error", (err) => gone(err?.code ?? err?.message ?? "error"));
    proc.on("exit", (code) => gone(`exit ${code}`));
  }

  function pruneCache() {
    let entries;
    try {
      entries = fsImpl.readdirSync(cacheDir, { withFileTypes: true });
    } catch {
      return;
    }
    const decksOnDisk = entries
      .filter((entry) => entry.isDirectory() && /^[a-f0-9]{40}$/.test(entry.name))
      .map((entry) => {
        const dir = path.join(cacheDir, entry.name);
        let time = 0;
        try {
          time = fsImpl.statSync(dir).mtimeMs;
        } catch {
          /* gone already */
        }
        return { dir, time };
      })
      .sort((a, b) => b.time - a.time);
    for (const { dir } of decksOnDisk.slice(KEEP_DECKS)) {
      try {
        fsImpl.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* still in use */
      }
    }
  }

  return {
    start() {
      if (wanted) return;
      wanted = true;
      pruneCache();
      if (!child) launch();
    },
    stop() {
      wanted = false;
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = null;
      const proc = child;
      child = null;
      reset();
      if (!proc) return;
      try {
        proc.stdin.end(`${JSON.stringify({ cmd: "quit" })}\n`);
      } catch {
        /* already closed */
      }
      setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) proc.kill();
      }, 1500).unref?.();
    },
    next: () => send({ cmd: "next" }),
    prev: () => send({ cmd: "prev" }),
    goto: (slide) =>
      Number.isInteger(slide) && slide > 0 ? send({ cmd: "goto", slide }) : false,
    video(action, id) {
      if (!video || video.id !== id) return false;
      const [slide, shape] = id.split(":").map(Number);
      return send({ cmd: action, slide, shape });
    },
    running: () => child !== null,
  };
}
