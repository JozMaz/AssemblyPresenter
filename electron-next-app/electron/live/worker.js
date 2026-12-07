import { Library } from "./library.js";
import { LiveSession } from "./session.js";

const port = process.parentPort;
const library = new Library();
let loading = null;
let session = null;
let keyRequests = 0;
const pendingKeys = new Map();
let confirmRequests = 0;
const pendingConfirms = new Map();

const send = (message) => port.postMessage(message);
const log = (text) => send({ type: "log", text });

function requestKey() {
  const id = ++keyRequests;
  send({ type: "need-key", id });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingKeys.delete(id);
      reject(new Error("key timeout"));
    }, 15000);
    pendingKeys.set(id, { resolve, reject, timer });
  });
}

function requestConfirm(payload) {
  const id = ++confirmRequests;
  send({ type: "confirm", id, payload });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingConfirms.delete(id);
      reject(new Error("confirm timeout"));
    }, 12000);
    pendingConfirms.set(id, { resolve, reject, timer });
  });
}

async function load(sources) {
  const started = Date.now();
  const verses = await library.loadBibles(sources.bibles);
  send({ type: "loaded", part: "bibles", count: verses, ms: Date.now() - started });
  const chunks = await library.loadSermons(sources.messagesDir, (share) =>
    send({ type: "loading", part: "sermons", share }),
  );
  send({ type: "loaded", part: "sermons", count: chunks, ms: Date.now() - started });
}

port.on("message", (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") return;
  switch (message.type) {
    case "init":
      loading ??= load(message.sources).catch((err) => log(`load failed: ${err.message}`));
      break;
    case "start":
      session?.stop();
      session = new LiveSession({
        library,
        preferredBible: message.preferredBible,
        model: message.model,
        getKey: requestKey,
        confirm: requestConfirm,
        emit: send,
        log,
      });
      session.start();
      break;
    case "audio":
      if (session && message.chunk) session.push(message.chunk);
      break;
    case "bible":
      session?.setPreferredBible(message.key);
      break;
    case "clear":
      session?.clearSuggestions();
      break;
    case "stop":
      session?.stop();
      session = null;
      break;
    case "confirmed": {
      const pending = pendingConfirms.get(message.id);
      if (!pending) break;
      pendingConfirms.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error));
      else pending.resolve(message.result);
      break;
    }
    case "key": {
      const pending = pendingKeys.get(message.id);
      if (!pending) break;
      pendingKeys.delete(message.id);
      clearTimeout(pending.timer);
      if (message.key) pending.resolve(message.key);
      else pending.reject(new Error(message.error || "no key"));
      break;
    }
  }
});
