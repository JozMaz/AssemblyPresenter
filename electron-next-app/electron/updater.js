import { app, ipcMain } from "electron";
import updaterPkg from "electron-updater";

const { autoUpdater } = updaterPkg;

const FIRST_CHECK_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

let state = {
  status: app.isPackaged ? "idle" : "unsupported",
  version: null,
  percent: null,
  error: null,
};
let getWindow = () => null;

function setState(patch) {
  state = { ...state, ...patch };
  const win = getWindow();
  if (win && !win.isDestroyed()) win.webContents.send("update-state", state);
}

function check() {
  if (!app.isPackaged) return state;
  if (state.status === "downloading" || state.status === "ready") return state;
  autoUpdater.checkForUpdates().catch(() => {});
  return state;
}

ipcMain.handle("update-get-state", () => state);
ipcMain.handle("update-check", () => check());
ipcMain.handle("update-install", () => {
  if (state.status !== "ready") return false;
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return true;
});

export function initUpdater(windowGetter) {
  getWindow = windowGetter;
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () =>
    setState({ status: "checking", error: null }),
  );
  autoUpdater.on("update-available", (info) =>
    setState({ status: "downloading", version: info.version, percent: 0 }),
  );
  autoUpdater.on("update-not-available", () =>
    setState({ status: "latest", percent: null }),
  );
  autoUpdater.on("download-progress", (progress) =>
    setState({ percent: Math.round(progress.percent) }),
  );
  autoUpdater.on("update-downloaded", (info) =>
    setState({ status: "ready", version: info.version, percent: 100 }),
  );
  autoUpdater.on("error", (err) =>
    setState({
      status: "error",
      error: String(err?.message || err).split("\n")[0],
    }),
  );

  setTimeout(check, FIRST_CHECK_DELAY_MS);
  setInterval(check, CHECK_INTERVAL_MS);
}
