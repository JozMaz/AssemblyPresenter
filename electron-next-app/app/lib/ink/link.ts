import type { InkEditor } from "./editor";
import { mergeOps, type InkBatch, type InkOp, type InkRefusal, type InkReply } from "./model";

export type InkLinkState = "idle" | "entering" | "ready" | "lost";

const RETRY_MS = 400;
const LOCKED_RETRY_MS = 1000;
const DRAIN_MS = 4000;
const DRAIN_STEP_MS = 30;

export class InkLink {
  readonly session: string;
  private editor: InkEditor;
  private post: (batch: InkBatch) => Promise<InkReply>;
  private now: () => number;
  private seq = 0;
  private busy = false;
  private resend = false;
  private notBefore = 0;
  private state: InkLinkState = "idle";
  private listeners = new Set<() => void>();
  private entry = 0;

  constructor(
    session: string,
    editor: InkEditor,
    post: (batch: InkBatch) => Promise<InkReply>,
    now: () => number = () => performance.now(),
  ) {
    this.session = session;
    this.editor = editor;
    this.post = post;
    this.now = now;
  }

  getSnapshot = (): InkLinkState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  async enter(quiet = false): Promise<void> {
    const entry = ++this.entry;
    this.set("entering");
    while (entry === this.entry) {
      if (this.busy) {
        await this.pause(DRAIN_STEP_MS);
        continue;
      }
      this.busy = true;
      const reply = await this.send({
        session: this.session,
        seq: this.seq,
        enter: true,
        quiet,
      });
      this.busy = false;
      if (entry !== this.entry) return;
      if (reply.ok) {
        if (!reply.keep && !this.resend && reply.board) this.editor.load(reply.board);
        this.set("ready");
        this.flush();
        return;
      }
      if (reply.reason === "denied") {
        this.set("lost");
        return;
      }
      await this.pause(RETRY_MS);
    }
  }

  flush(): boolean {
    if (this.state !== "ready" && this.state !== "idle") return false;
    if (this.busy || this.now() < this.notBefore) return false;
    const full = this.resend;
    const ops = full ? this.everything() : mergeOps(this.editor.takeOps());
    if (ops.length === 0) return false;
    this.busy = true;
    this.resend = false;
    this.seq += 1;
    const batch: InkBatch = { session: this.session, seq: this.seq, ops };
    if (full) batch.full = true;
    void this.send(batch).then((reply) => {
      this.busy = false;
      if (!reply.ok) this.refused(reply.reason, full);
    });
    return true;
  }

  async leave(): Promise<void> {
    const entry = ++this.entry;
    if (this.state === "lost") {
      this.set("idle");
      return;
    }
    this.editor.release();
    this.set("idle");
    const until = this.now() + DRAIN_MS;
    while (entry === this.entry && this.now() < until) {
      const sent = this.flush();
      if (!sent && !this.busy && !this.resend) return;
      await this.pause(DRAIN_STEP_MS);
    }
  }

  private everything(): InkOp[] {
    const { strokes, view } = this.editor.board();
    const ops: InkOp[] = [{ t: "clear" }, { t: "put", strokes }];
    if (view) ops.push({ t: "view", view });
    this.editor.dropOps();
    return ops;
  }

  private refused(reason: InkRefusal, full: boolean): void {
    if (reason === "taken" || reason === "denied") {
      this.editor.dropOps();
      this.resend = false;
      this.set("lost");
      return;
    }
    this.resend = true;
    if (reason !== "sync" || full) {
      this.notBefore = this.now() + (reason === "locked" ? LOCKED_RETRY_MS : RETRY_MS);
    }
  }

  private async send(batch: InkBatch): Promise<InkReply> {
    try {
      return await this.post(batch);
    } catch {
      return { ok: false, reason: "offline" };
    }
  }

  private pause(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private set(state: InkLinkState): void {
    if (state === this.state) return;
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
