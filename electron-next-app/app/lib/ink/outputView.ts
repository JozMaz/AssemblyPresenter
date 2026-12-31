import type { InkMessage } from "./model";
import { InkStage } from "./stage";

const HIDE_AFTER_MS = 700;

function create(root: HTMLElement) {
  const stage = new InkStage(root);
  let live = false;
  let sleepTimer = 0;

  const setLive = (on: boolean) => {
    if (on === live) return;
    live = on;
    clearTimeout(sleepTimer);
    if (on) stage.start();
    else sleepTimer = window.setTimeout(() => stage.stop(), HIDE_AFTER_MS);
    root.classList.toggle("live", on);
  };

  return {
    receive(message: InkMessage) {
      if (message.type === "live") setLive(message.on);
      else stage.receive(message);
    },
  };
}

Object.assign(window, { InkOutputView: { create } });
