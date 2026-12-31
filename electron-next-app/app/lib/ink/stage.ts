import { InkFollower } from "./follower";
import type { InkMessage, InkRect } from "./model";
import { InkPainter } from "./painter";

export class InkStage {
  readonly follower: InkFollower;
  private root: HTMLElement;
  private painter: InkPainter;
  private canvases: HTMLCanvasElement[];
  private observer: ResizeObserver;
  private listeners = new Set<() => void>();
  private awake = false;
  private frame = 0;
  private last = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.canvases = [document.createElement("canvas"), document.createElement("canvas")];
    root.append(...this.canvases);
    this.painter = new InkPainter(this.canvases[0], this.canvases[1]);
    this.follower = new InkFollower(this.painter);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(root);
    this.resize();
  }

  view = (): InkRect => this.follower.view();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  receive(message: InkMessage): void {
    this.follower.receive(message, performance.now());
    this.wake();
  }

  lead(view: InkRect | null): void {
    this.follower.lead(view);
    this.wake();
  }

  start(): void {
    this.awake = true;
    this.painter.invalidate();
    this.paintNow();
    this.follower.setSmooth(true);
  }

  stop(): void {
    this.awake = false;
    this.follower.setSmooth(false);
  }

  destroy(): void {
    this.awake = false;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    for (const canvas of this.canvases) canvas.remove();
  }

  private wake(): void {
    if (this.awake && !this.frame) this.frame = requestAnimationFrame(this.paint);
  }

  private paintNow(): void {
    cancelAnimationFrame(this.frame);
    this.paint(performance.now());
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.root;
    this.painter.resize(clientWidth, clientHeight, window.devicePixelRatio);
    if (this.awake) this.paintNow();
  }

  private paint = (now: number): void => {
    this.frame = 0;
    const elapsed = this.last ? Math.min(100, now - this.last) : 16;
    const { clientWidth, clientHeight } = this.root;
    const more = this.follower.paint(clientWidth, clientHeight, now, elapsed);
    this.last = more ? now : 0;
    for (const listener of this.listeners) listener();
    if (more) this.wake();
  };
}
