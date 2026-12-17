import { ipcMain, utilityProcess } from "electron";
import path from "path";
import { fileURLToPath } from "url";
import { ANALYSIS_FAILED, readDocumentInput } from "./live/documentInput.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(__dirname, "live", "worker.js");
const FORWARDED = new Set(["status", "transcript", "suggestions", "loaded", "loading"]);

const ANALYSE_TIMEOUT_MS = 180000;

let child = null;
let initialized = false;
let deps = null;
let analyseRequests = 0;
const pendingAnalyses = new Map();

function settleAnalysis(id, outcome) {
  const pending = pendingAnalyses.get(id);
  if (!pending) return;
  pendingAnalyses.delete(id);
  clearTimeout(pending.timer);
  pending.resolve(outcome && typeof outcome === "object" ? outcome : ANALYSIS_FAILED);
}

function sendToWindow(message) {
  const win = deps.getWindow();
  if (win && !win.isDestroyed()) win.webContents.send("live-event", message);
}

async function answerKey(id) {
  try {
    const key = await deps.getKey();
    child?.postMessage({ type: "key", id, key });
  } catch (err) {
    child?.postMessage({ type: "key", id, error: err.message });
    sendToWindow({ type: "status", state: "error", reason: err.message });
  }
}

async function answerConfirm(id, payload) {
  try {
    const result = await deps.confirm(payload);
    child?.postMessage({ type: "confirmed", id, result });
  } catch (err) {
    child?.postMessage({ type: "confirmed", id, error: err.message });
  }
}

function ensureChild() {
  if (child) return child;
  child = utilityProcess.fork(WORKER, [], { serviceName: "Live suggestions" });
  initialized = false;
  child.on("message", (message) => {
    if (!message || typeof message !== "object") return;
    if (message.type === "need-key") {
      void answerKey(message.id);
      return;
    }
    if (message.type === "confirm") {
      void answerConfirm(message.id, message.payload);
      return;
    }
    if (message.type === "analysed") {
      settleAnalysis(message.id, message.outcome);
      return;
    }
    if (message.type === "log") {
      console.log("[live]", message.text);
      return;
    }
    if (FORWARDED.has(message.type)) sendToWindow(message);
  });
  child.on("exit", (code) => {
    child = null;
    initialized = false;
    for (const id of [...pendingAnalyses.keys()]) settleAnalysis(id, ANALYSIS_FAILED);
    if (code !== 0) sendToWindow({ type: "status", state: "error", reason: `engine exited (${code})` });
  });
  return child;
}

function ensureInit() {
  const proc = ensureChild();
  if (!initialized) {
    proc.postMessage({ type: "init", sources: deps.resolveSources() });
    initialized = true;
  }
  return proc;
}

export function initLive(options) {
  deps = options;

  ipcMain.handle("live-prepare", () => {
    ensureInit();
    return true;
  });

  ipcMain.handle("live-start", (_, settings) => {
    const proc = ensureInit();
    proc.postMessage({
      type: "start",
      preferredBible: settings?.preferredBible ?? "gdanska",
    });
    return true;
  });

  ipcMain.on("live-audio", (_, chunk) => {
    if (!child || !chunk) return;
    const bytes = chunk instanceof ArrayBuffer ? chunk : chunk.buffer?.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength);
    if (bytes) child.postMessage({ type: "audio", chunk: bytes });
  });

  ipcMain.handle("document-analyse", (_, value) => {
    const input = readDocumentInput(value);
    if (!input.ok) return input;
    const proc = ensureInit();
    const id = ++analyseRequests;
    return new Promise((resolve) => {
      const timer = setTimeout(() => settleAnalysis(id, ANALYSIS_FAILED), ANALYSE_TIMEOUT_MS);
      pendingAnalyses.set(id, { resolve, timer });
      proc.postMessage({ type: "analyse", id, paragraphs: input.paragraphs, sources: deps.resolveSources() });
    });
  });

  ipcMain.on("live-bible", (_, key) => child?.postMessage({ type: "bible", key }));
  ipcMain.on("live-clear", () => child?.postMessage({ type: "clear" }));

  ipcMain.handle("live-stop", () => {
    child?.postMessage({ type: "stop" });
    return true;
  });
}

export function shutdownLive() {
  if (!child) return;
  child.kill();
  child = null;
}
