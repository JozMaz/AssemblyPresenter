const { contextBridge, ipcRenderer } = require("electron");

const CHANNELS = new Set([
  "hdmi-update",
  "hdmi-blackout",
  "hdmi-config",
  "hdmi-media",
]);

contextBridge.exposeInMainWorld("hdmiBridge", {
  on: (channel, cb) => {
    if (!CHANNELS.has(channel)) return;
    ipcRenderer.on(channel, (_, value) => cb(value));
  },
});
