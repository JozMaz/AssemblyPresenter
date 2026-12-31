export interface VideoTransport {
  file: string;
  playing: boolean;
  position: number;
  at: number;
}

export interface VideoTransportView {
  transport: VideoTransport;
  duration: number;
  intent: boolean;
}

export const IDLE_TRANSPORT: VideoTransport = {
  file: "",
  playing: false,
  position: 0,
  at: 0,
};

export const START_LEAD_MS = 150;
export const SYNC_INTERVAL_MS = 250;

const END_SLACK_S = 0.05;
const HOLD_SLACK_S = 0.02;
const SEEK_DRIFT_S = 0.3;
const NUDGE_DRIFT_S = 0.04;
const MAX_RATE_NUDGE = 0.05;
const SEEK_AHEAD_S = 0.1;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function transportPosition(
  transport: VideoTransport,
  now: number,
  duration = 0,
): number {
  const raw = transport.playing
    ? transport.position + Math.max(0, now - transport.at) / 1000
    : transport.position;
  return duration > 0 ? Math.min(raw, duration) : raw;
}

export const transportEnded = (view: VideoTransportView): boolean =>
  !!view.transport.file &&
  !view.transport.playing &&
  view.duration > 0 &&
  view.transport.position >= view.duration - END_SLACK_S;

export const shiftTransport = (
  transport: VideoTransport,
  ms: number,
): VideoTransport =>
  ms > 0 && transport.file ? { ...transport, at: transport.at + ms } : transport;

export function followTransport(
  el: HTMLMediaElement,
  transport: VideoTransport,
  now: number,
): void {
  const duration = Number.isFinite(el.duration) ? el.duration : 0;
  if (!transport.playing || now < transport.at) {
    if (!el.paused) el.pause();
    el.playbackRate = 1;
    const target =
      duration > 0 ? Math.min(transport.position, duration) : transport.position;
    if (!el.seeking && Math.abs(el.currentTime - target) > HOLD_SLACK_S) {
      el.currentTime = target;
    }
    return;
  }
  const target = transportPosition(transport, now, duration);
  if (duration > 0 && target >= duration - END_SLACK_S) {
    el.playbackRate = 1;
    if (!el.ended && !el.seeking && duration - el.currentTime > END_SLACK_S) {
      el.currentTime = duration;
    }
    return;
  }
  const drift = el.currentTime - target;
  if (Math.abs(drift) > SEEK_DRIFT_S) {
    el.playbackRate = 1;
    if (!el.seeking) el.currentTime = target + SEEK_AHEAD_S;
  } else if (Math.abs(drift) > NUDGE_DRIFT_S) {
    el.playbackRate = 1 - clamp(drift, -MAX_RATE_NUDGE, MAX_RATE_NUDGE);
  } else {
    el.playbackRate = 1;
  }
  if (el.paused) void el.play().catch(() => undefined);
}

export class VideoTransportStore {
  private state: VideoTransport = IDLE_TRANSPORT;
  private key = "";
  private duration = 0;
  private held = false;
  private resume = false;
  private endTimer: ReturnType<typeof setTimeout> | undefined;
  private snapshot: VideoTransportView = {
    transport: IDLE_TRANSPORT,
    duration: 0,
    intent: false,
  };
  private listeners = new Set<() => void>();

  getSnapshot = (): VideoTransportView => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  load(key: string, file: string, duration: number, play: boolean): void {
    if (key === this.key) return;
    this.key = key;
    this.duration = duration > 0 ? duration : 0;
    this.resume = false;
    if (!file) {
      this.set(IDLE_TRANSPORT);
      return;
    }
    const start = play && !this.held;
    this.resume = play && this.held;
    this.set({
      file,
      playing: start,
      position: 0,
      at: Date.now() + (start ? START_LEAD_MS : 0),
    });
  }

  toggle(): void {
    const t = this.state;
    if (!t.file) return;
    if (this.held) {
      this.resume = !this.resume;
      this.emit();
      return;
    }
    const now = Date.now();
    if (t.playing) {
      this.set({
        ...t,
        playing: false,
        position: transportPosition(t, now, this.duration),
        at: now,
      });
      return;
    }
    const atEnd =
      this.duration > 0 && t.position >= this.duration - END_SLACK_S;
    this.set({
      ...t,
      playing: true,
      position: atEnd ? 0 : t.position,
      at: now + START_LEAD_MS,
    });
  }

  setPlaying(playing: boolean): void {
    if (this.snapshot.intent !== playing) this.toggle();
  }

  seek(seconds: number): void {
    const t = this.state;
    if (!t.file || !Number.isFinite(seconds)) return;
    const position =
      this.duration > 0 ? clamp(seconds, 0, this.duration) : Math.max(0, seconds);
    const now = Date.now();
    this.set({ ...t, position, at: t.playing ? now + START_LEAD_MS : now });
  }

  hold(active: boolean): void {
    if (active === this.held) return;
    this.held = active;
    const t = this.state;
    const now = Date.now();
    if (active) {
      this.resume = t.playing;
      if (!t.playing) {
        this.emit();
        return;
      }
      this.set({
        ...t,
        playing: false,
        position: transportPosition(t, now, this.duration),
        at: now,
      });
      return;
    }
    const go = this.resume && !!t.file;
    this.resume = false;
    if (!go) {
      this.emit();
      return;
    }
    const atEnd =
      this.duration > 0 && t.position >= this.duration - END_SLACK_S;
    this.set({
      ...t,
      playing: true,
      position: atEnd ? 0 : t.position,
      at: now + START_LEAD_MS,
    });
  }

  private set(next: VideoTransport): void {
    this.state = next;
    clearTimeout(this.endTimer);
    this.endTimer = undefined;
    if (next.playing && this.duration > 0) {
      const key = this.key;
      const left =
        (this.duration - next.position) * 1000 +
        Math.max(0, next.at - Date.now());
      this.endTimer = setTimeout(() => this.finish(key), Math.max(0, left));
    }
    this.emit();
  }

  private finish(key: string): void {
    if (key !== this.key || !this.state.playing) return;
    this.set({
      ...this.state,
      playing: false,
      position: this.duration,
      at: Date.now(),
    });
  }

  private emit(): void {
    this.snapshot = {
      transport: this.state,
      duration: this.duration,
      intent: this.state.playing || (this.held && this.resume),
    };
    for (const listener of this.listeners) listener();
  }
}
