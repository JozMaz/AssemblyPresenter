import { InkFollower } from "./follower";
import type { InkMessage } from "./model";
import { InkPainter } from "./painter";

const HIDE_AFTER_MS = 700;

function create(root: HTMLElement) {
  const dry = document.createElement("canvas");
  const wet = document.createElement("canvas");
  root.append(dry, wet);
  const painter = new InkPainter(dry, wet);
  const follower = new InkFollower(painter);
  let live = false;
  let awake = false;
  let frame = 0;
  let last = 0;
  let sleepTimer = 0;

  const paint = (now: number) => {
    frame = 0;
    const elapsed = last ? Math.min(100, now - last) : 16;
    const more = follower.paint(root.clientWidth, root.clientHeight, now, elapsed);
    last = more ? now : 0;
    if (more) wake();
  };
  const wake = () => {
    if (awake && !frame) frame = requestAnimationFrame(paint);
  };
  const resize = () => {
    painter.resize(root.clientWidth, root.clientHeight, window.devicePixelRatio);
    if (!awake) return;
    cancelAnimationFrame(frame);
    paint(performance.now());
  };
  const setLive = (on: boolean) => {
    if (on === live) return;
    live = on;
    clearTimeout(sleepTimer);
    if (on) {
      awake = true;
      painter.invalidate();
      cancelAnimationFrame(frame);
      paint(performance.now());
      follower.setSmooth(true);
    } else {
      sleepTimer = window.setTimeout(() => {
        awake = false;
        follower.setSmooth(false);
      }, HIDE_AFTER_MS);
    }
    root.classList.toggle("live", on);
  };

  new ResizeObserver(resize).observe(root);
  resize();

  return {
    receive(message: InkMessage) {
      if (message.type === "live") setLive(message.on);
      else {
        follower.receive(message, performance.now());
        wake();
      }
    },
  };
}

Object.assign(window, { InkOutputView: { create } });
