const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  ping: () => "pong",
  platform: process.platform,
  setTitleBarTheme: (theme) => ipcRenderer.send("title-bar-theme", theme),
  onFullscreen: (cb) => {
    const listener = (_, value) => cb(value);
    ipcRenderer.on("fullscreen", listener);
    return () => ipcRenderer.off("fullscreen", listener);
  },
  setLanguage: (lang) => ipcRenderer.send("set-language", lang),
  popupMenu: (items) => ipcRenderer.invoke("popup-menu", items),
  writeClipboard: (text) => ipcRenderer.invoke("write-clipboard", text),
  getScreens: () => ipcRenderer.invoke("get-screens"),
  onScreens: (cb) => {
    const listener = (_, screens) => cb(screens);
    ipcRenderer.on("screens", listener);
    return () => ipcRenderer.off("screens", listener);
  },
  openHdmi: (displayId) => ipcRenderer.invoke("open-hdmi", displayId),
  updateHdmi: (html) => ipcRenderer.send("update-hdmi", html),
  closeHdmi: () => ipcRenderer.send("close-hdmi"),
  setHdmiBlackout: (active) => ipcRenderer.send("hdmi-blackout", active),
  openHdmi2: (displayId) => ipcRenderer.invoke("open-hdmi2", displayId),
  updateHdmi2: (html) => ipcRenderer.send("update-hdmi2", html),
  closeHdmi2: () => ipcRenderer.send("close-hdmi2"),
  setHdmi2Blackout: (active) => ipcRenderer.send("hdmi2-blackout", active),
  setHdmi2Config: (config) => ipcRenderer.send("hdmi2-config", config),
  setHdmiMedia: (variant, media) =>
    ipcRenderer.send("hdmi-media", variant, media),

  netStart: (id) => ipcRenderer.invoke("net-start", id),
  netStop: (id) => ipcRenderer.invoke("net-stop", id),
  netStatus: (id) => ipcRenderer.invoke("net-status", id),
  netUpdate: (id, html) => ipcRenderer.send("net-update", id, html),
  netBlackout: (id, active) => ipcRenderer.send("net-blackout", id, active),
  netConfig: (id, config) => ipcRenderer.send("net-config", id, config),
  netMedia: (id, media) => ipcRenderer.send("net-media", id, media),
  setOutputStyle: (style) => ipcRenderer.send("output-style", style),

  remoteStart: () => ipcRenderer.invoke("remote-start"),
  remoteStop: () => ipcRenderer.invoke("remote-stop"),
  remoteStatus: () => ipcRenderer.invoke("remote-status"),
  remoteState: (state) => ipcRenderer.send("remote-state", state),
  onRemoteCmd: (cb) => {
    const listener = (_, cmd) => cb(cmd);
    ipcRenderer.on("remote-cmd", listener);
    return () => ipcRenderer.off("remote-cmd", listener);
  },
  onRemoteAsk: (cb) => {
    const listener = (_, request) => cb(request);
    ipcRenderer.on("remote-ask", listener);
    return () => ipcRenderer.off("remote-ask", listener);
  },
  remoteAnswer: (id, payload) =>
    ipcRenderer.send("remote-answer", id, payload),

  podiumFeed: (feed) => ipcRenderer.send("podium-feed", feed),
  onPodiumCmd: (cb) => {
    const listener = (_, cmd) => cb(cmd);
    ipcRenderer.on("podium-cmd", listener);
    return () => ipcRenderer.off("podium-cmd", listener);
  },
  onPodiumPairRequest: (cb) => {
    const listener = (_, request) => cb(request);
    ipcRenderer.on("podium-pair-request", listener);
    return () => ipcRenderer.off("podium-pair-request", listener);
  },
  onPodiumPairClose: (cb) => {
    const listener = (_, request) => cb(request);
    ipcRenderer.on("podium-pair-close", listener);
    return () => ipcRenderer.off("podium-pair-close", listener);
  },
  podiumPairAnswer: (id, ok) => ipcRenderer.send("podium-pair-answer", id, ok),
  onPodiumStatus: (cb) => {
    const listener = (_, status) => cb(status);
    ipcRenderer.on("podium-status", listener);
    return () => ipcRenderer.off("podium-status", listener);
  },
  podiumSettings: () => ipcRenderer.invoke("podium-settings"),
  podiumSetEnabled: (enabled) =>
    ipcRenderer.invoke("podium-set-enabled", enabled),
  podiumSetPermissions: (permissions) =>
    ipcRenderer.invoke("podium-set-permissions", permissions),
  podiumSetLocked: (locked) => ipcRenderer.invoke("podium-set-locked", locked),
  podiumRemoveDevice: (id) => ipcRenderer.invoke("podium-remove-device", id),
  podiumInkCommand: (command) => ipcRenderer.send("podium-ink-command", command),
  inkState: (state) => ipcRenderer.send("ink-state", state),
  inkPreview: (id) => ipcRenderer.invoke("ink-preview", id),
  onInk: (cb) => {
    const listener = (_, payload) => cb(payload);
    ipcRenderer.on("ink", listener);
    return () => ipcRenderer.off("ink", listener);
  },
  podiumBecome: () => ipcRenderer.invoke("podium-become"),

  podiumRole: () => ipcRenderer.invoke("podium-role"),
  podiumSetFullscreen: (on) => ipcRenderer.invoke("podium-set-fullscreen", on),
  podiumFrontCurrent: () => ipcRenderer.invoke("podium-front-current"),
  onPodiumFront: (cb) => {
    const listener = (_, payload) => cb(payload);
    ipcRenderer.on("podium-front", listener);
    return () => ipcRenderer.off("podium-front", listener);
  },
  podiumFrontSend: (cmd) => ipcRenderer.invoke("podium-front-send", cmd),
  onPodiumFrontInk: (cb) => {
    const listener = (_, command) => cb(command);
    ipcRenderer.on("podium-front-ink-command", listener);
    return () => ipcRenderer.off("podium-front-ink-command", listener);
  },
  podiumFrontInk: (batch) => ipcRenderer.invoke("podium-front-ink", batch),
  podiumLinkFind: () => ipcRenderer.invoke("podium-link-find"),
  podiumLinkPair: (where) => ipcRenderer.invoke("podium-link-pair", where),
  podiumLinkCancel: () => ipcRenderer.invoke("podium-link-cancel"),
  podiumLinkForget: () => ipcRenderer.invoke("podium-link-forget"),
  podiumExit: () => ipcRenderer.invoke("podium-exit"),
  setHdmiConfig: (variant, config) =>
    ipcRenderer.send("hdmi-set-config", variant, config),

  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  updateGetState: () => ipcRenderer.invoke("update-get-state"),
  updateCheck: () => ipcRenderer.invoke("update-check"),
  updateInstall: () => ipcRenderer.invoke("update-install"),
  onUpdateState: (cb) => {
    const listener = (_, state) => cb(state);
    ipcRenderer.on("update-state", listener);
    return () => ipcRenderer.off("update-state", listener);
  },

  readSongBook: (book) => ipcRenderer.invoke("read-songbook", book),
  writeSongBook: (book, data) =>
    ipcRenderer.invoke("write-songbook", book, data),
  changeSong: (book, name, change) =>
    ipcRenderer.invoke("change-song", book, name, change),
  readBible: (bible) => ipcRenderer.invoke("read-bible", bible),
  readMessageTitles: () => ipcRenderer.invoke("read-message-titles"),
  readMessageText: (dateKey) =>
    ipcRenderer.invoke("read-message-text", dateKey),
  listMessageKeys: () => ipcRenderer.invoke("list-message-keys"),

  dataLocalMode: () => ipcRenderer.invoke("data-local-mode"),
  dataCacheDir: () => ipcRenderer.invoke("data-cache-dir"),
  dataHasLocal: () => ipcRenderer.invoke("data-has-local"),
  dataReadLocal: (relPath) => ipcRenderer.invoke("data-read-local", relPath),
  dataWriteLocal: (relPath, contents) =>
    ipcRenderer.invoke("data-write-local", relPath, contents),
  dataFetchCloud: (relPath) => ipcRenderer.invoke("data-fetch-cloud", relPath),
  dataFetchManifest: () => ipcRenderer.invoke("data-fetch-manifest"),
  dataFetchCatalog: () => ipcRenderer.invoke("data-fetch-catalog"),
  dataHasFiles: (relPaths) => ipcRenderer.invoke("data-has-files", relPaths),
  authWhoami: (token) => ipcRenderer.invoke("auth-whoami", token),
  adminListOrgs: () => ipcRenderer.invoke("admin-list-orgs"),
  adminCreateOrg: (name, role) =>
    ipcRenderer.invoke("admin-create-org", name, role),
  adminPatchOrg: (orgId, patch) =>
    ipcRenderer.invoke("admin-patch-org", orgId, patch),
  adminRotateToken: (orgId) => ipcRenderer.invoke("admin-rotate-token", orgId),
  adminPatchCatalog: (catalog) =>
    ipcRenderer.invoke("admin-patch-catalog", catalog),
  pickJsonFile: () => ipcRenderer.invoke("pick-json-file"),
  dataClearLocal: () => ipcRenderer.invoke("data-clear-local"),
  exportData: (categories, customSongsJson) =>
    ipcRenderer.invoke("export-data", categories, customSongsJson),

  graphicsLoad: () => ipcRenderer.invoke("graphics-load"),
  graphicsSave: (library) => ipcRenderer.invoke("graphics-save", library),
  graphicsImport: (payload) => ipcRenderer.invoke("graphics-import", payload),
  graphicsCollect: (release) => ipcRenderer.invoke("graphics-collect", release),
  graphicsVideoBegin: (payload) =>
    ipcRenderer.invoke("graphics-video-begin", payload),
  graphicsVideoChunk: (token, data) =>
    ipcRenderer.invoke("graphics-video-chunk", token, data),
  graphicsVideoFinish: (token, thumb) =>
    ipcRenderer.invoke("graphics-video-finish", token, thumb),
  graphicsVideoAbort: (token) => ipcRenderer.invoke("graphics-video-abort", token),

  getWriteToken: () => ipcRenderer.invoke("get-write-token"),
  setWriteToken: (token) => ipcRenderer.invoke("set-write-token", token),

  livePrepare: () => ipcRenderer.invoke("live-prepare"),
  liveStart: (settings) => ipcRenderer.invoke("live-start", settings),
  liveStop: () => ipcRenderer.invoke("live-stop"),
  liveAudio: (chunk) => ipcRenderer.send("live-audio", chunk),
  liveBible: (key) => ipcRenderer.send("live-bible", key),
  liveClear: () => ipcRenderer.send("live-clear"),
  checkInternet: () => ipcRenderer.invoke("check-internet"),
  analyseDocument: (paragraphs) =>
    ipcRenderer.invoke("document-analyse", paragraphs),
  onLiveEvent: (cb) => {
    const listener = (_, message) => cb(message);
    ipcRenderer.on("live-event", listener);
    return () => ipcRenderer.off("live-event", listener);
  },
});
