export function trackFullscreen(win, onChange = () => {}) {
  const report = (full) => win.webContents.send("fullscreen", full);
  const changed = (full) => () => {
    report(full);
    onChange(full);
  };
  win.on("enter-full-screen", changed(true));
  win.on("leave-full-screen", changed(false));
  win.webContents.on("did-finish-load", () => report(win.isFullScreen()));
}

export function maximizeOnFirstLeave(win, startedFullscreen) {
  let pending = startedFullscreen;
  return (full) => {
    if (full || !pending) return;
    pending = false;
    setImmediate(() => {
      if (!win.isDestroyed() && !win.isFullScreen()) win.maximize();
    });
  };
}
