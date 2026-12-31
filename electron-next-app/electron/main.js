import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  powerMonitor,
  powerSaveBlocker,
  safeStorage,
  screen,
  session,
  shell,
  ipcMain,
  nativeTheme,
} from "electron";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { writeAtomic } from "./atomicFile.js";
import { createDataLedger } from "./dataLedger.js";
import { attachEditMenu, popupMenu } from "./editMenu.js";
import { maximizeOnFirstLeave, trackFullscreen } from "./fullscreen.js";
import {
  graphicsFilePath,
  handleGraphicsProtocol,
  initGraphics,
  registerGraphicsScheme,
} from "./graphics.js";
import { createInkOutputs, DRAWING_OUTPUT } from "./ink/outputs.js";
import * as netOutput from "./netOutput.js";
import { parseBible } from "./bibleFormat.js";
import { createProjectors, displayName } from "./projectors.js";
import * as remoteServer from "./remoteServer.js";
import { changeSong, readChange, replaceSongs } from "./songMerge.js";
import { createSongbookStore } from "./songbookStore.js";
import { initUpdater } from "./updater.js";
import { initLive, shutdownLive } from "./liveMain.js";
import {
  createBeacon,
  discover,
  parseAddress,
  probe,
  requestPairing,
} from "./podium/discovery.js";
import { createPodiumFront, wirePodiumFront } from "./podium/front.js";
import { createPodiumHost } from "./podium/host.js";
import { createPodiumLink } from "./podium/link.js";
import { createPowerPointBridge } from "./podium/powerpoint.js";
import { createStartupDelay } from "./podium/startupDelay.js";

const CLOUD_DATA_URL =
  process.env.CHOIRPRESENTER_DATA_URL ||
  "https://choirpresenter-data.joz-maz-work.workers.dev";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HDMI_VIEW = () =>
  app.isPackaged
    ? path.join(__dirname, "..", "out", "hdmi-view.html")
    : path.join(__dirname, "..", "public", "hdmi-view.html");

const NET_ROOT = () =>
  app.isPackaged
    ? path.join(__dirname, "..", "out")
    : path.join(__dirname, "..", "public");

const PODIUM_VIEW = () =>
  path.join(__dirname, "..", "out", "podium.html");

const POWERPOINT_SCRIPT = () =>
  path
    .join(__dirname, "podium", "powerpoint.ps1")
    .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

const PODIUM_SLIDES_DIR = () => path.join(app.getPath("userData"), "podium-ppt");

const NET_BASE_PORT = 7777;

const REMOTE_BASE_PORT = 7800;
const DEV_SERVER_PORT = 3002;

const NATIVE_STRINGS = {
  en: {
    pickSongbook: "Pick a songbook JSON",
    backupDestination: "Choose backup destination",
    exportHere: "Export here",
    nothingSelected: "Nothing selected.",
    noLocalData: "No local data to export yet.",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    selectAll: "Select All",
  },
  pl: {
    pickSongbook: "Wybierz plik JSON ze śpiewnikiem",
    backupDestination: "Wybierz folder na kopię zapasową",
    exportHere: "Zapisz tutaj",
    nothingSelected: "Nic nie wybrano.",
    noLocalData: "Nie ma jeszcze żadnych danych do zapisania.",
    cut: "Wytnij",
    copy: "Kopiuj",
    paste: "Wklej",
    selectAll: "Zaznacz wszystko",
  },
};

let uiLanguage = "en";

const L = () => NATIVE_STRINGS[uiLanguage] ?? NATIVE_STRINGS.en;

ipcMain.on("set-language", (_, lang) => {
  if (NATIVE_STRINGS[lang]) uiLanguage = lang;
});

ipcMain.handle("popup-menu", (event, items) =>
  popupMenu(BrowserWindow.fromWebContents(event.sender), items),
);

ipcMain.handle("write-clipboard", (_, text) => {
  clipboard.writeText(String(text ?? ""));
});

const API_BASE = path.join(__dirname, "..", "api");

const SONGBOOK_BUNDLE_PATHS = {
  newSong: path.join(API_BASE, "SongBooks", "new-song.json"),
  newSongPlGb: path.join(API_BASE, "SongBooks", "new-song-pl-gb.json"),
  pielgrzym: path.join(API_BASE, "SongBooks", "pielgrzym.json"),
  roboczy: path.join(API_BASE, "SongBooks", "roboczy.json"),
  children: path.join(API_BASE, "SongBooks", "children.json"),
};

const SONGBOOK_CACHE_KEYS = {
  newSong: "data/songs/new-song.json",
  newSongPlGb: "data/songs/new-song-pl-gb.json",
  pielgrzym: "data/songs/pielgrzym.json",
  roboczy: "data/songs/roboczy.json",
  children: "data/songs/children.json",
};

const DATA_EPOCH = 2;

const LOCAL_DATA_MODE =
  process.env.CHOIRPRESENTER_LOCAL_DATA === "1"
    ? true
    : process.env.CHOIRPRESENTER_LOCAL_DATA === "0"
      ? false
      : !app.isPackaged &&
        fs.existsSync(path.join(API_BASE, "SongBooks", "new-song.json"));

let mainWindow = null;
let role = "main";
let podiumHost = null;

const hdmiState = {
  1: { html: null, blackout: true, media: null, config: {} },
  2: { html: null, blackout: true, media: null, bg: null, config: {} },
};

const outputStyle = {};

app.setName("Assembly Presenter");
app.setPath("userData", path.join(app.getPath("appData"), "ChoirPresenter"));
registerGraphicsScheme();

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.on("second-instance", () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.on("web-contents-created", (_, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => {
    const allowed = app.isPackaged
      ? url.startsWith("file://")
      : url.startsWith(`http://localhost:${DEV_SERVER_PORT}`);
    if (!allowed) event.preventDefault();
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
});

process.on("uncaughtException", (err) => {
  console.error("[uncaught]", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[unhandled-rejection]", reason);
});

const FETCH_TIMEOUT_MS = 20000;

app.commandLine.appendSwitch(
  "disable-features",
  "WindowsScrollingFromInactive",
);
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");

const TITLE_BAR = {
  dark: { color: "#111827", symbolColor: "#d1d5db" },
  light: { color: "#e9ecf1", symbolColor: "#374151" },
};
const TITLE_BAR_HEIGHT = 44;

function titleBarOptions() {
  if (process.platform === "darwin") {
    return {
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 18, y: 19 },
    };
  }
  return {
    titleBarStyle: "hidden",
    titleBarOverlay: { ...TITLE_BAR.dark, height: TITLE_BAR_HEIGHT },
  };
}

ipcMain.on("title-bar-theme", (_, theme) => {
  if (process.platform === "darwin") return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const colors = TITLE_BAR[theme === "light" ? "light" : "dark"];
  mainWindow.setBackgroundColor(colors.color);
  mainWindow.setTitleBarOverlay({ ...colors, height: TITLE_BAR_HEIGHT });
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: "Assembly Presenter",
    backgroundColor: TITLE_BAR.dark.color,
    ...titleBarOptions(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  mainWindow = win;
  attachEditMenu(win, L);
  trackFullscreen(win);
  win.on("closed", () => {
    mainWindow = null;
    closeOutputWindows();
  });
  win.webContents.on("render-process-gone", (_, details) => {
    console.error("[main-window] renderer gone:", details.reason);
    if (details.reason !== "clean-exit" && !win.isDestroyed()) {
      win.webContents.reload();
    }
  });

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, "..", "out", "index.html"));
  } else {
    const devUrl = `http://localhost:${DEV_SERVER_PORT}`;
    win.webContents.on("did-fail-load", () =>
      setTimeout(() => !win.isDestroyed() && win.loadURL(devUrl), 1000),
    );
    win.loadURL(devUrl);
  }
}

function createPodiumWindow(fullscreen) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    title: "Assembly Presenter",
    backgroundColor: TITLE_BAR.dark.color,
    fullscreen,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      backgroundThrottling: false,
    },
  });
  mainWindow = win;
  if (process.platform !== "darwin") win.setMenu(null);
  attachEditMenu(win, L);
  const fillAfterLeaving = maximizeOnFirstLeave(win, fullscreen);
  trackFullscreen(win, (full) => {
    fillAfterLeaving(full);
    updateConfig((cfg) => {
      cfg.podiumFullscreen = full;
    }).catch((err) => console.error("[podium] saving full screen failed:", err));
  });
  win.on("closed", () => {
    mainWindow = null;
  });
  win.webContents.on("render-process-gone", (_, details) => {
    console.error("[podium-window] renderer gone:", details.reason);
    if (details.reason !== "clean-exit" && !win.isDestroyed()) {
      win.webContents.reload();
    }
  });

  if (app.isPackaged) {
    win.loadFile(PODIUM_VIEW());
  } else {
    const devUrl = `http://localhost:${DEV_SERVER_PORT}/podium`;
    win.webContents.on("did-fail-load", () =>
      setTimeout(() => !win.isDestroyed() && win.loadURL(devUrl), 1000),
    );
    win.loadURL(devUrl);
  }
  if (!fullscreen) win.maximize();
  win.show();
}

function startPodiumRole(config) {
  const link = createPodiumLink({
    load: loadPodiumLink,
    save: savePodiumLink,
    device: podiumDevice,
    discover,
    probe,
    requestPairing,
  });
  const front = createPodiumFront({
    link,
    emit: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("podium-front", payload);
      }
    },
    onInkCommand: (command) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("podium-front-ink-command", command);
      }
    },
  });
  wirePodiumFront({
    ipcMain,
    protocol: session.defaultSession.protocol,
    front,
    link,
    parseAddress,
  });
  nativeTheme.themeSource = "dark";
  createPodiumWindow(config.podiumFullscreen === true);
  front.start();
  powerMonitor.on("resume", () => front.wake());
  powerSaveBlocker.start("prevent-display-sleep");
  setOpenAtLogin(true);
  void setQuickLogin(true);
  initUpdater(() => mainWindow);
}

function createHdmiWindow(targetBounds) {
  const win = new BrowserWindow({
    x: targetBounds.x,
    y: targetBounds.y,
    width: targetBounds.width,
    height: targetBounds.height,
    frame: false,
    show: false,
    alwaysOnTop: true,
    backgroundColor: "#000000",
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: true,
    skipTaskbar: true,
    focusable: false,
    transparent: false,
    enableLargerThanScreen: true,
    type: process.platform === "darwin" ? "panel" : undefined,
    webPreferences: {
      preload: path.join(__dirname, "hdmiPreload.cjs"),
      backgroundThrottling: false,
      offscreen: false,
      disableHtmlFullscreenWindowResize: true,
    },
  });

  win.setAlwaysOnTop(true, "screen-saver", 1);

  if (process.platform === "darwin") {
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  } else {
    win.setVisibleOnAllWorkspaces(true);
  }

  return win;
}

const OUTPUT_VARIANTS = [1, 2];

const projectors = createProjectors({
  listDisplays: () => screen.getAllDisplays(),
  operatorDisplayId,
  openWindow: openHdmiWindow,
  onChange: () => sendToMain("screens", screensSnapshot()),
});

const getHdmiWindow = projectors.windowOf;

function sendToMain(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function operatorDisplayId() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  return screen.getDisplayMatching(mainWindow.getBounds()).id;
}

function screensSnapshot() {
  const currentId = operatorDisplayId();
  return {
    displays: screen.getAllDisplays().map((d) => ({
      id: d.id,
      label: displayName(d),
      bounds: d.bounds,
      primary: d.bounds.x === 0 && d.bounds.y === 0,
      isCurrent: d.id === currentId,
    })),
    projectors: { out1: projectors.status(1), out2: projectors.status(2) },
  };
}

function watchDisplays() {
  screen.on("display-added", projectors.displaysChanged);
  screen.on("display-removed", projectors.displaysChanged);
  screen.on("display-metrics-changed", projectors.displaysChanged);
}

ipcMain.handle("get-screens", () => screensSnapshot());

const inkOutputs = createInkOutputs({
  sendOutput: (id, message) => {
    netOutput.pushInk(id, message);
    if (id === DRAWING_OUTPUT) return;
    getHdmiWindow(id === "out2" ? 2 : 1)?.webContents.send("hdmi-ink", message);
  },
  sendPreview: (output, message) => sendToMain("ink", { output, message }),
});

for (const id of ["out1", "out2", DRAWING_OUTPUT]) {
  netOutput.setInkSource(id, () => inkOutputs.current(id));
}
netOutput.pushBlackout(DRAWING_OUTPUT, false);

let inkOnScreen = false;

ipcMain.on("ink-state", (_, state) => {
  podiumHost?.setInk({ live: state?.live === true, visible: state?.visible === true });
  inkOutputs.configure(state?.outputs);
  const onScreen = state?.live === true;
  if (onScreen === inkOnScreen) return;
  inkOnScreen = onScreen;
  if (onScreen) pinOutputs(true);
  else if (!appFocused()) pinOutputs(false);
});
ipcMain.handle("ink-preview", (_, id) => inkOutputs.preview(id));

function syncHdmiWindow(variant) {
  const win = getHdmiWindow(variant);
  if (!win) return;
  const state = hdmiState[variant];
  if (Object.keys(outputStyle).length > 0) {
    win.webContents.send("hdmi-config", outputStyle);
  }
  if (Object.keys(state.config).length > 0) {
    win.webContents.send("hdmi-config", state.config);
  }
  if (state.bg) win.webContents.send("hdmi-config", { bg: state.bg });
  if (state.media) win.webContents.send("hdmi-media", state.media);
  if (state.html !== null) win.webContents.send("hdmi-update", state.html);
  win.webContents.send("hdmi-blackout", state.blackout);
  for (const message of inkOutputs.current(variant === 2 ? "out2" : "out1")) {
    win.webContents.send("hdmi-ink", message);
  }
}

function openHdmiWindow(variant, bounds) {
  const win = createHdmiWindow(bounds);
  win.loadFile(HDMI_VIEW());

  win.once("ready-to-show", () => {
    win.showInactive();
    if (process.platform === "darwin") {
      win.setSimpleFullScreen(true);
    } else {
      win.setFullScreen(true);
    }
    syncHdmiWindow(variant);
  });

  win.webContents.on("render-process-gone", (_, details) => {
    console.error(`[hdmi${variant}] renderer gone:`, details.reason);
    if (details.reason !== "clean-exit" && !win.isDestroyed()) {
      win.webContents.reload();
    }
  });
  win.webContents.on("did-finish-load", () => syncHdmiWindow(variant));
  return win;
}

function updateHdmi(variant, html) {
  hdmiState[variant].html = html;
  getHdmiWindow(variant)?.webContents.send("hdmi-update", html);
}

function blackoutHdmi(variant, active) {
  hdmiState[variant].blackout = active;
  getHdmiWindow(variant)?.webContents.send("hdmi-blackout", active);
}

function mediaHdmi(variant, media) {
  const state = hdmiState[variant];
  if (!state) return;
  state.media = media && typeof media === "object" ? media : null;
  getHdmiWindow(variant)?.webContents.send("hdmi-media", state.media);
}

ipcMain.handle("open-hdmi", (_, displayId) => projectors.open(1, displayId));
ipcMain.on("update-hdmi", (_, html) => updateHdmi(1, html));
ipcMain.on("close-hdmi", () => projectors.close(1));
ipcMain.on("hdmi-blackout", (_, active) => blackoutHdmi(1, active));

ipcMain.handle("open-hdmi2", (_, displayId) => projectors.open(2, displayId));
ipcMain.on("update-hdmi2", (_, html) => updateHdmi(2, html));
ipcMain.on("close-hdmi2", () => projectors.close(2));
ipcMain.on("hdmi2-blackout", (_, active) => blackoutHdmi(2, active));
ipcMain.on("hdmi-media", (_, variant, media) =>
  mediaHdmi(variant === 2 ? 2 : 1, media),
);

ipcMain.handle("net-start", (_, id) =>
  netOutput.start(id, NET_BASE_PORT, NET_ROOT()),
);
ipcMain.handle("net-stop", (_, id) => netOutput.stop(id));
ipcMain.handle("net-status", (_, id) => netOutput.status(id));
ipcMain.on("net-update", (_, id, html) => netOutput.pushHtml(id, html));
ipcMain.on("net-blackout", (_, id, active) =>
  netOutput.pushBlackout(id, active),
);
ipcMain.on("net-config", (_, id, config) => netOutput.pushConfig(id, config));
ipcMain.on("net-media", (_, id, media) => netOutput.pushMedia(id, media));

async function remoteAccessKey() {
  const cfg = await readConfig();
  if (typeof cfg.remoteKey === "string" && cfg.remoteKey) return cfg.remoteKey;
  return updateConfig((fresh) => {
    if (typeof fresh.remoteKey !== "string" || !fresh.remoteKey) {
      fresh.remoteKey = crypto.randomBytes(12).toString("base64url");
    }
    return fresh.remoteKey;
  });
}

const remoteWants = { mobile: false, podium: false };
let remoteError = null;
let remoteSync = Promise.resolve();

function syncRemoteServer() {
  const run = remoteSync.then(async () => {
    remoteServer.setMobileEnabled(remoteWants.mobile);
    if (!remoteWants.mobile && !remoteWants.podium) {
      remoteError = null;
      return remoteServer.stop();
    }
    const result = await remoteServer.start(
      REMOTE_BASE_PORT,
      NET_ROOT(),
      app.isPackaged ? null : DEV_SERVER_PORT,
      await remoteAccessKey(),
    );
    remoteError = result.error ?? null;
    return result;
  });
  remoteSync = run.catch((err) => {
    console.error("[remote] server change failed:", err);
  });
  return run;
}

ipcMain.handle("remote-start", () => {
  remoteWants.mobile = true;
  return syncRemoteServer();
});
ipcMain.handle("remote-stop", () => {
  remoteWants.mobile = false;
  return syncRemoteServer();
});
ipcMain.handle("remote-status", () => remoteServer.status());
ipcMain.on("remote-state", (_, state) => remoteServer.pushState(state));

remoteServer.onCommand((cmd) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("remote-cmd", cmd);
  }
});

remoteServer.onAsk((request) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("remote-ask", request);
  } else {
    remoteServer.resolveAsk(request.id, null);
  }
});

ipcMain.on("remote-answer", (_, id, payload) =>
  remoteServer.resolveAsk(id, payload),
);

function sendToApp(channel, payload) {
  if (role !== "main" || !mainWindow || mainWindow.isDestroyed()) return false;
  mainWindow.webContents.send(channel, payload);
  return true;
}

function createHost() {
  return createPodiumHost({
    loadConfig: async () => (await readConfig()).podium,
    saveConfig: (podium) =>
      updateConfig((cfg) => {
        cfg.podium = podium;
      }),
    server: {
      setHandler: remoteServer.setPodiumHandler,
      want: (on) => {
        remoteWants.podium = on === true;
        return syncRemoteServer();
      },
      status: () => ({ ...remoteServer.status(), error: remoteError }),
    },
    createBeacon: (getInfo) => createBeacon({ getInfo }),
    createPowerPoint: (onState) =>
      process.platform === "win32"
        ? createPowerPointBridge({
            scriptPath: POWERPOINT_SCRIPT(),
            cacheDir: PODIUM_SLIDES_DIR(),
            onState,
          })
        : null,
    mediaPath: graphicsFilePath,
    slidePath: (deck, n) => path.join(PODIUM_SLIDES_DIR(), deck, `${n}.png`),
    sendToApp,
    onInk: (ops, board) => inkOutputs.changed(ops, board),
  });
}

ipcMain.on("podium-feed", (_, feed) => podiumHost?.feed(feed));
ipcMain.on("podium-pair-answer", (_, id, ok) => podiumHost?.answerPair(id, ok));
ipcMain.handle("podium-settings", () => podiumHost?.settings() ?? null);
ipcMain.handle(
  "podium-set-enabled",
  (_, enabled) => podiumHost?.setEnabled(enabled === true) ?? null,
);
ipcMain.handle(
  "podium-set-permissions",
  (_, permissions) => podiumHost?.setPermissions(permissions) ?? null,
);
ipcMain.handle(
  "podium-set-locked",
  (_, locked) => podiumHost?.setLocked(locked === true) ?? null,
);
ipcMain.on("podium-ink-command", (_, command) => podiumHost?.commandInk(command));
ipcMain.handle("podium-remove-device", (_, id) =>
  typeof id === "string" ? (podiumHost?.removeDevice(id) ?? null) : null,
);
ipcMain.handle("podium-become", () => switchRole("podium"));

async function switchRole(next) {
  await updateConfig((cfg) => {
    if (next === "podium") cfg.role = "podium";
    else delete cfg.role;
  });
  setOpenAtLogin(next === "podium");
  if (next !== "podium") await setQuickLogin(false);
  app.relaunch();
  app.quit();
  return true;
}

function setOpenAtLogin(enabled) {
  if (!app.isPackaged || process.platform === "linux") return;
  try {
    app.setLoginItemSettings({ openAtLogin: enabled });
  } catch (err) {
    console.error("[podium] start with the computer failed:", err);
  }
}

async function setQuickLogin(on) {
  if (!app.isPackaged || process.platform !== "win32") return;
  const delay = createStartupDelay();
  try {
    if (on) {
      const added = await delay.remove();
      if (!added.length) return;
      await updateConfig((cfg) => {
        const known = Array.isArray(cfg.podiumStartupValues) ? cfg.podiumStartupValues : [];
        cfg.podiumStartupValues = [...new Set([...known, ...added])];
      });
      return;
    }
    const names = (await readConfig()).podiumStartupValues;
    if (!Array.isArray(names) || names.length === 0) return;
    await delay.restore(names);
    await updateConfig((cfg) => {
      delete cfg.podiumStartupValues;
    });
  } catch (err) {
    console.error("[podium] Windows startup delay could not be changed:", err);
  }
}

async function loadPodiumLink() {
  const raw = (await readConfig()).podiumLink;
  if (!raw || typeof raw !== "object") return null;
  let token = null;
  if (typeof raw.tokenEnc === "string" && canEncrypt()) {
    try {
      token = safeStorage.decryptString(Buffer.from(raw.tokenEnc, "base64"));
    } catch (err) {
      console.error("[podium] stored pairing could not be read:", err);
    }
  } else if (typeof raw.token === "string") {
    token = raw.token;
  }
  if (!token) return null;
  return {
    serverId: raw.serverId,
    serverName: raw.serverName,
    address: raw.address,
    port: raw.port,
    token,
  };
}

function savePodiumLink(link) {
  return updateConfig((cfg) => {
    if (!link) {
      delete cfg.podiumLink;
      return;
    }
    const { token, ...rest } = link;
    cfg.podiumLink = canEncrypt()
      ? { ...rest, tokenEnc: safeStorage.encryptString(token).toString("base64") }
      : { ...rest, token };
  });
}

function podiumDevice() {
  return updateConfig((cfg) => {
    if (
      typeof cfg.podiumDeviceId !== "string" ||
      !/^[A-Za-z0-9_-]{8,64}$/.test(cfg.podiumDeviceId)
    ) {
      cfg.podiumDeviceId = crypto.randomBytes(12).toString("base64url");
    }
    return { id: cfg.podiumDeviceId, name: os.hostname() || "Laptop" };
  });
}

ipcMain.handle("podium-role", () => role);
ipcMain.handle("podium-set-fullscreen", (event, on) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (role !== "podium" || !win || win.isDestroyed()) return false;
  win.setFullScreen(on === true);
  return true;
});
ipcMain.handle("podium-exit", () => switchRole("main"));

ipcMain.on("hdmi-set-config", (_, variant, config) => {
  const state = hdmiState[variant];
  if (!state || !config || typeof config !== "object") return;
  if (typeof config.bg === "string") state.bg = config.bg;
  Object.assign(state.config, config);
  getHdmiWindow(variant)?.webContents.send("hdmi-config", config);
});

ipcMain.on("output-style", (_, style) => {
  if (!style || typeof style !== "object") return;
  Object.assign(outputStyle, style);
  for (const variant of OUTPUT_VARIANTS) {
    getHdmiWindow(variant)?.webContents.send("hdmi-config", style);
  }
  netOutput.pushConfigAll(style);
});

ipcMain.on("hdmi2-config", (_, config) => {
  if (config && typeof config.bg === "string") {
    hdmiState[2].bg = config.bg;
    getHdmiWindow(2)?.webContents.send("hdmi-config", { bg: config.bg });
  }
});

async function readSongbookFile(book) {
  if (LOCAL_DATA_MODE) {
    const target = SONGBOOK_BUNDLE_PATHS[book];
    if (!target || !fs.existsSync(target)) return null;
    return JSON.parse(await fs.promises.readFile(target, "utf8"));
  }
  const cacheKey = SONGBOOK_CACHE_KEYS[book];
  if (cacheKey) {
    try {
      const cached = dataCachePath(cacheKey);
      if (fs.existsSync(cached)) {
        const raw = await fs.promises.readFile(cached, "utf8");
        return JSON.parse(raw);
      }
    } catch (err) {
      console.warn(
        `Cache read failed for ${book}, falling back to bundle:`,
        err,
      );
    }
  }
  const target = SONGBOOK_BUNDLE_PATHS[book];
  if (!target || !fs.existsSync(target)) return null;
  const raw = await fs.promises.readFile(target, "utf8");
  return JSON.parse(raw);
}

ipcMain.handle("read-songbook", async (_, book) => {
  try {
    return await readSongbookFile(book);
  } catch (err) {
    console.error("Failed to read songbook", book, err);
    return null;
  }
});

const BIBLE_BUNDLE_PATHS = {
  warszawska: path.join(API_BASE, "Bibles", "Biblia Warszawska.json"),
  gdanska: path.join(API_BASE, "Bibles", "Uwspółcześniona Biblia Gdańska.json"),
  kjv: path.join(API_BASE, "Bibles", "King James Version.json"),
  rohacek: path.join(API_BASE, "Bibles", "Rohackov preklad.json"),
};

const BIBLE_CACHE_KEYS = {
  warszawska: "data/bibles/Biblia Warszawska.json",
  gdanska: "data/bibles/Uwspółcześniona Biblia Gdańska.json",
  kjv: "data/bibles/King James Version.json",
  rohacek: "data/bibles/Rohackov preklad.json",
};


async function loadBibleRaw(bible) {
  const cacheKey = BIBLE_CACHE_KEYS[bible];
  if (cacheKey) {
    const cached = dataCachePath(cacheKey);
    if (fs.existsSync(cached)) {
      return fs.promises.readFile(cached, "utf8");
    }
  }
  const target = BIBLE_BUNDLE_PATHS[bible];
  if (target && fs.existsSync(target)) {
    return fs.promises.readFile(target, "utf8");
  }
  return null;
}

ipcMain.handle("read-bible", async (_, bible) => {
  try {
    let raw = await loadBibleRaw(bible);
    if (!raw) return null;
    return JSON.stringify(parseBible(raw));
  } catch (err) {
    console.error("Failed to read/parse bible", bible, err);
    return null;
  }
});

ipcMain.handle("read-message-titles", async () => {
  try {
    const cached = dataCachePath("data/messages/titles.json");
    if (fs.existsSync(cached)) {
      const raw = await fs.promises.readFile(cached, "utf8");
      return JSON.parse(raw);
    }
    const bundlePath = path.join(API_BASE, "Messages", "pl-titles.json");
    if (fs.existsSync(bundlePath)) {
      const raw = await fs.promises.readFile(bundlePath, "utf8");
      return JSON.parse(raw);
    }
    return null;
  } catch (err) {
    console.error("Failed to read message titles:", err);
    return null;
  }
});

ipcMain.handle("read-message-text", async (_, dateKey) => {
  if (!/^[\w-]+$/.test(String(dateKey || ""))) return null;
  try {
    const cached = dataCachePath(`data/messages/texts/${dateKey}.json`);
    if (fs.existsSync(cached)) {
      const raw = await fs.promises.readFile(cached, "utf8");
      return JSON.parse(raw);
    }
    const bundlePath = path.join(
      API_BASE,
      "Messages",
      "pl-texts",
      `${dateKey}.json`,
    );
    if (fs.existsSync(bundlePath)) {
      const raw = await fs.promises.readFile(bundlePath, "utf8");
      return JSON.parse(raw);
    }
    return null;
  } catch (err) {
    console.error("Failed to read message text", dateKey, err);
    return null;
  }
});

ipcMain.handle("list-message-keys", async () => {
  const result = [];
  const cacheDir = dataCachePath("data/messages/texts");
  if (fs.existsSync(cacheDir)) {
    try {
      const names = await fs.promises.readdir(cacheDir);
      for (const n of names) {
        if (n.endsWith(".json")) result.push(n.slice(0, -5));
      }
      if (result.length > 0) return result.sort();
    } catch (err) {
      console.warn("list-message-keys cache scan failed:", err);
    }
  }
  const bundleDir = path.join(API_BASE, "Messages", "pl-texts");
  if (fs.existsSync(bundleDir)) {
    try {
      const names = await fs.promises.readdir(bundleDir);
      for (const n of names) {
        if (n.endsWith(".json")) result.push(n.slice(0, -5));
      }
    } catch (err) {
      console.warn("list-message-keys bundle scan failed:", err);
    }
  }
  return result.sort();
});

const dataLedger = createDataLedger(() => dataCachePath("manifest.json"));

function songbookPlace(book) {
  const key = SONGBOOK_CACHE_KEYS[book];
  if (!key) return null;
  if (LOCAL_DATA_MODE) {
    return { file: SONGBOOK_BUNDLE_PATHS[book], base: null, key: null };
  }
  return {
    file: dataCachePath(key),
    base: dataCachePath(`base/${path.basename(key)}`),
    key,
  };
}

const songbookStore = createSongbookStore({
  locate: songbookPlace,
  cloudUrl: CLOUD_DATA_URL,
  backupDir: path.join(app.getPath("userData"), "backups", "songs"),
  readToken: readWriteTokenFromDisk,
  ledger: dataLedger,
});

ipcMain.handle("change-song", async (_, book, name, value) => {
  const change = readChange(value);
  if (!change) return { localOk: false, cloudOk: null };
  return songbookStore.change(book, String(name ?? ""), changeSong(change));
});

ipcMain.handle("write-songbook", async (_, book, data) => {
  if (!Array.isArray(data?.songs)) return { localOk: false, cloudOk: null };
  return songbookStore.change(
    book,
    String(data.name ?? ""),
    replaceSongs(data),
  );
});

const CONFIG_PATH = () => path.join(app.getPath("userData"), "config.json");

async function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_PATH())) return {};
    return JSON.parse(await fs.promises.readFile(CONFIG_PATH(), "utf8"));
  } catch {
    return {};
  }
}

async function writeConfig(cfg) {
  await writeAtomic(CONFIG_PATH(), JSON.stringify(cfg, null, 2), "utf8");
}

let configQueue = Promise.resolve();

function updateConfig(mutate) {
  const run = configQueue.then(async () => {
    const cfg = await readConfig();
    const result = await mutate(cfg);
    await writeConfig(cfg);
    return result;
  });
  configQueue = run.catch(() => undefined);
  return run;
}

function canEncrypt() {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

async function readWriteTokenFromDisk() {
  const cfg = await readConfig();

  if (typeof cfg.tokenEnc === "string" && cfg.tokenEnc && canEncrypt()) {
    try {
      return safeStorage.decryptString(Buffer.from(cfg.tokenEnc, "base64"));
    } catch (err) {
      console.error("Token decryption failed:", err);
      return null;
    }
  }

  if (typeof cfg.writeToken === "string" && cfg.writeToken) {
    await writeWriteTokenToDisk(cfg.writeToken);
    return cfg.writeToken;
  }

  return null;
}

async function writeWriteTokenToDisk(token) {
  await updateConfig((cfg) => {
    delete cfg.writeToken;
    delete cfg.tokenEnc;

    if (token) {
      if (canEncrypt()) {
        cfg.tokenEnc = safeStorage.encryptString(token).toString("base64");
      } else {
        cfg.writeToken = token;
      }
    }
  });
}

ipcMain.handle("get-write-token", async () => {
  return await readWriteTokenFromDisk();
});

ipcMain.handle("set-write-token", async (_, token) => {
  try {
    await writeWriteTokenToDisk(token || "");
    return true;
  } catch (err) {
    console.error("set-write-token failed:", err);
    return false;
  }
});

ipcMain.handle("auth-whoami", async (_, candidate) => {
  const token = candidate || (await readWriteTokenFromDisk());
  if (!token) return { ok: false, status: 401 };
  try {
    const res = await fetch(`${CLOUD_DATA_URL}/auth/whoami`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, identity: await res.json() };
  } catch (err) {
    console.error("whoami failed:", err);
    return { ok: false, status: 0, offline: true };
  }
});

async function adminRequest(pathname, method = "GET", body = null) {
  const token = await readWriteTokenFromDisk();
  if (!token) return { ok: false, status: 401, error: "No token stored" };
  try {
    const res = await fetch(`${CLOUD_DATA_URL}${pathname}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, status: res.status, error: text };
    return { ok: true, data: text ? JSON.parse(text) : null };
  } catch (err) {
    console.error(`admin ${method} ${pathname} failed:`, err);
    return { ok: false, status: 0, error: String(err?.message || err) };
  }
}

ipcMain.handle("admin-list-orgs", () => adminRequest("/admin/orgs"));

ipcMain.handle("admin-create-org", (_, name, role) =>
  adminRequest("/admin/orgs", "POST", { name, role: role || "org" }),
);

ipcMain.handle("admin-patch-org", (_, orgId, patch) =>
  adminRequest(
    `/admin/orgs/${encodeURIComponent(orgId)}`,
    "PATCH",
    patch || {},
  ),
);

ipcMain.handle("admin-rotate-token", (_, orgId) =>
  adminRequest(`/admin/orgs/${encodeURIComponent(orgId)}/token`, "POST", {}),
);

ipcMain.handle("admin-patch-catalog", (_, catalog) =>
  adminRequest("/admin/catalog", "PATCH", catalog),
);

ipcMain.handle("pick-json-file", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: L().pickSongbook,
    properties: ["openFile"],
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  try {
    const file = result.filePaths[0];
    return {
      name: path.basename(file),
      contents: await fs.promises.readFile(file, "utf8"),
    };
  } catch (err) {
    console.error("pick-json-file failed:", err);
    return null;
  }
});

ipcMain.handle("data-fetch-catalog", async () => {
  try {
    const res = await fetch(`${CLOUD_DATA_URL}/catalog.json?_t=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch (err) {
    console.error("catalog fetch failed:", err);
    return null;
  }
});

function dataCacheDir() {
  return path.join(app.getPath("userData"), "data");
}

function dataCachePath(relPath) {
  const clean = String(relPath)
    .replace(/^[/\\]+/, "")
    .replace(/\\/g, "/")
    .normalize("NFC");
  if (clean.includes("..")) throw new Error("invalid path");
  return path.join(dataCacheDir(), clean);
}

ipcMain.handle("get-app-version", () => app.getVersion());

ipcMain.handle("data-local-mode", () => LOCAL_DATA_MODE);
ipcMain.handle("data-cache-dir", () => dataCacheDir());

ipcMain.handle("data-has-local", async () => {
  const dir = dataCacheDir();
  try {
    if (!fs.existsSync(dir)) return false;
    const stat = await fs.promises.stat(dir);
    if (!stat.isDirectory()) return false;
    const manifestPath = path.join(dir, "manifest.json");
    if (!fs.existsSync(manifestPath)) return false;

    const manifest = JSON.parse(
      await fs.promises.readFile(manifestPath, "utf8"),
    );
    const keys = Object.keys(manifest?.files || {});
    if (keys.length === 0) return false;
    const missing = keys.filter((k) => !fs.existsSync(dataCachePath(k)));
    if (missing.length > 0) {
      console.warn(
        `[data-cache] ${missing.length}/${keys.length} files missing (e.g. ${missing[0]}) — re-downloading`,
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error("[data-cache] integrity check failed:", err);
    return false;
  }
});

ipcMain.handle("data-read-local", async (_, relPath) => {
  try {
    const full = dataCachePath(relPath);
    return await fs.promises.readFile(full, "utf8");
  } catch {
    return null;
  }
});

ipcMain.handle("data-write-local", async (_, relPath, contents) => {
  try {
    const book = Object.keys(SONGBOOK_CACHE_KEYS).find(
      (key) => SONGBOOK_CACHE_KEYS[key] === relPath,
    );
    if (book && !LOCAL_DATA_MODE) {
      return await songbookStore.receive(songbookPlace(book), contents);
    }
    const full = dataCachePath(relPath);
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    await writeAtomic(full, contents, "utf8");
    return true;
  } catch (err) {
    console.error("data-write-local failed:", err);
    return false;
  }
});

ipcMain.handle("data-has-files", async (_, relPaths) => {
  const list = Array.isArray(relPaths) ? relPaths : [];
  return list.map((relPath) => {
    try {
      return fs.existsSync(dataCachePath(relPath));
    } catch {
      return false;
    }
  });
});

ipcMain.handle("data-fetch-cloud", async (_, relPath) => {
  const safe = relPath
    .replace(/^[/\\]+/, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const url = `${CLOUD_DATA_URL}/${safe}?_t=${Date.now()}`;
  try {
    const res = await fetch(url, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`Cloud fetch ${url} failed: ${res.status}`);
      return null;
    }
    return await res.text();
  } catch (err) {
    console.error(`Cloud fetch ${url} threw:`, err);
    return null;
  }
});

ipcMain.handle("data-fetch-manifest", async () => {
  try {
    const url = `${CLOUD_DATA_URL}/manifest.json?_t=${Date.now()}`;
    const res = await fetch(url, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch (err) {
    console.error("manifest fetch failed:", err);
    return null;
  }
});

const EXPORT_CATEGORIES = {
  songs: "data/songs",
  bibles: "data/bibles",
  messages: "data/messages",
};

async function countFilesRecursive(dir) {
  let count = 0;
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.isDirectory()) {
      count += await countFilesRecursive(path.join(dir, e.name));
    } else {
      count++;
    }
  }
  return count;
}

ipcMain.handle("export-data", async (_, categories, customSongsJson) => {
  const cats = (Array.isArray(categories) ? categories : []).filter(
    (c) => EXPORT_CATEGORIES[c],
  );
  if (cats.length === 0) return { ok: false, error: L().nothingSelected };

  const cacheDir = dataCacheDir();
  const available = cats.filter((c) =>
    fs.existsSync(path.join(cacheDir, EXPORT_CATEGORIES[c])),
  );
  if (available.length === 0) {
    return { ok: false, error: L().noLocalData };
  }

  const res = await dialog.showOpenDialog(mainWindow ?? undefined, {
    title: L().backupDestination,
    defaultPath: app.getPath("downloads"),
    buttonLabel: L().exportHere,
    properties: ["openDirectory", "createDirectory"],
  });
  if (res.canceled || !res.filePaths[0]) return { canceled: true };

  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const suffix = available.length === 3 ? "all" : available.join("-");
  const target = path.join(
    res.filePaths[0],
    `AssemblyPresenter-backup-${stamp}-${suffix}`,
  );

  try {
    let files = 0;
    for (const c of available) {
      const src = path.join(cacheDir, EXPORT_CATEGORIES[c]);
      const dst = path.join(target, EXPORT_CATEGORIES[c]);
      await fs.promises.cp(src, dst, { recursive: true });
      files += await countFilesRecursive(dst);
    }
    if (available.length === 3) {
      const manifest = path.join(cacheDir, "manifest.json");
      if (fs.existsSync(manifest)) {
        await fs.promises.copyFile(
          manifest,
          path.join(target, "manifest.json"),
        );
        files++;
      }
    }
    if (available.includes("songs") && typeof customSongsJson === "string") {
      await fs.promises.writeFile(
        path.join(target, "my-songs.json"),
        customSongsJson,
        "utf8",
      );
      files++;
    }
    shell.showItemInFolder(target);
    return { ok: true, path: target, files };
  } catch (err) {
    console.error("export-data failed:", err);
    return { ok: false, error: String(err?.message || err) };
  }
});

ipcMain.handle("data-clear-local", async () => {
  try {
    await fs.promises.rm(dataCacheDir(), { recursive: true, force: true });
    return true;
  } catch (err) {
    console.error("data-clear-local failed:", err);
    return false;
  }
});

function outputWindows() {
  return OUTPUT_VARIANTS.map(getHdmiWindow).filter(Boolean);
}

function pinOutputs(pinned) {
  for (const w of outputWindows()) {
    if (pinned) {
      w.setAlwaysOnTop(true, "screen-saver", 1);
      w.moveTop();
    } else {
      w.setAlwaysOnTop(false);
    }
  }
}

let unpinTimer = null;

const appFocused = () =>
  BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w.isFocused());

app.on("browser-window-focus", (_, win) => {
  if (unpinTimer) {
    clearTimeout(unpinTimer);
    unpinTimer = null;
  }
  pinOutputs(true);
  if (win === mainWindow) podiumHost?.apFocused();
});

app.on("browser-window-blur", () => {
  if (unpinTimer) clearTimeout(unpinTimer);
  unpinTimer = setTimeout(() => {
    unpinTimer = null;
    if (!appFocused() && !inkOnScreen) pinOutputs(false);
  }, 250);
});

function closeOutputWindows() {
  if (unpinTimer) {
    clearTimeout(unpinTimer);
    unpinTimer = null;
  }
  projectors.closeAll();
  netOutput.stopAll();
  remoteServer.stop();
}

app.on("before-quit", () => {
  podiumHost?.shutdown();
  closeOutputWindows();
  shutdownLive();
});

function existingPath(...candidates) {
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) ?? null;
}

function resolveLiveSources() {
  const bibles = {};
  for (const key of ["gdanska", "warszawska"]) {
    bibles[key] = existingPath(
      LOCAL_DATA_MODE ? null : dataCachePath(BIBLE_CACHE_KEYS[key]),
      BIBLE_BUNDLE_PATHS[key],
    );
  }
  return {
    bibles,
    messagesDir: existingPath(
      LOCAL_DATA_MODE ? null : dataCachePath("data/messages/texts"),
      path.join(API_BASE, "Messages", "pl-texts"),
    ),
  };
}

async function liveSpeechKey() {
  if (!app.isPackaged && process.env.SONIOX_API_KEY) {
    return process.env.SONIOX_API_KEY;
  }
  const token = await readWriteTokenFromDisk();
  if (!token) throw new Error("no access token");
  const res = await fetch(`${CLOUD_DATA_URL}/live/stt-key`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`speech key ${res.status}`);
  const body = await res.json();
  if (!body?.apiKey) throw new Error("speech key missing");
  return body.apiKey;
}

ipcMain.handle("check-internet", async () => {
  try {
    await fetch(`${CLOUD_DATA_URL}/manifest.json`, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    return true;
  } catch {
    return false;
  }
});

async function liveConfirm(payload) {
  const token = await readWriteTokenFromDisk();
  if (!token) return { disabled: true };
  const res = await fetch(`${CLOUD_DATA_URL}/live/confirm`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 503 || res.status === 404) return { disabled: true };
  if (!res.ok) throw new Error(`confirm ${res.status}`);
  return await res.json();
}

app.on("window-all-closed", () => {
  app.quit();
});

async function migrateDataEpoch() {
  let cfg = {};
  try {
    if (fs.existsSync(CONFIG_PATH())) {
      cfg = JSON.parse(await fs.promises.readFile(CONFIG_PATH(), "utf8"));
    }
  } catch {
    cfg = {};
  }
  if (cfg.dataEpoch === DATA_EPOCH) return;
  if (LOCAL_DATA_MODE) {
    console.log("[data-epoch] local data mode — cache left untouched");
    return;
  }

  try {
    await fs.promises.rm(dataCachePath("manifest.json"), {
      force: true,
    });
  } catch (err) {
    console.error("[data-epoch] manifest removal failed:", err);
    return;
  }

  let wiped = true;
  try {
    await fs.promises.rm(dataCacheDir(), { recursive: true, force: true });
    console.log(
      `[data-epoch] cache wiped (${cfg.dataEpoch ?? "none"} -> ${DATA_EPOCH})`,
    );
  } catch (err) {
    wiped = false;
    console.error(
      "[data-epoch] cache wipe failed, will retry on next start:",
      err,
    );
  }

  if (!wiped) return;

  try {
    await updateConfig((fresh) => {
      fresh.dataEpoch = DATA_EPOCH;
    });
  } catch (err) {
    console.error("[data-epoch] config write failed:", err);
  }
}

app.whenReady().then(async () => {
  const config = (await readConfig()) ?? {};
  role = config.role === "podium" ? "podium" : "main";
  if (role === "podium") {
    startPodiumRole(config);
    return;
  }
  await migrateDataEpoch();
  handleGraphicsProtocol();
  initGraphics(path.join(app.getPath("userData"), "graphics"));
  createWindow();
  watchDisplays();
  initUpdater(() => mainWindow);
  initLive({
    getWindow: () => mainWindow,
    resolveSources: resolveLiveSources,
    getKey: liveSpeechKey,
    confirm: liveConfirm,
  });
  podiumHost = createHost();
  void podiumHost.init();
});
