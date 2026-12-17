import { CueTracker } from "./cues.js";
import { MeaningMatcher } from "./meaning.js";
import { SonioxStream, sonioxConfig } from "./soniox.js";
import { Suggester } from "./suggest.js";
import { Transcript } from "./transcript.js";

const WORD_WINDOW = 60;
const EMIT_MS = 120;
const TAIL_CHARS = 700;

export class LiveSession {
  constructor({ library, preferredBible, getKey, confirm, emit, log = () => {}, model }) {
    this.library = library;
    this.emit = emit;
    this.log = log;
    this.transcript = new Transcript();
    this.suggester = new Suggester(library, { preferredBible });
    this.cues = new CueTracker();
    this.pendingTranscript = false;
    this.pendingSuggestions = false;
    this.timer = null;
    this.meaning = new MeaningMatcher({
      library,
      confirm,
      log,
      onMatches: (matches, timing) => {
        this.suggester.addMeaning(matches, timing);
        this.markSuggestions();
      },
    });
    this.stream = new SonioxStream({
      getKey,
      config: sonioxConfig({ model }),
      log,
      onTokens: (tokens, baseMs) => this.onTokens(tokens, baseMs),
      onStatus: (status) => {
        if (status.state === "reconnecting") this.transcript.dropPartial();
        this.emit({ type: "status", ...status });
      },
    });
  }

  setPreferredBible(key) {
    this.suggester.preferredBible = key;
  }

  start() {
    this.stream.start();
  }

  push(chunk) {
    this.stream.push(chunk);
  }

  onTokens(tokens, baseMs) {
    this.transcript.apply(tokens, baseMs);
    const words = this.transcript.words(WORD_WINDOW * 2);
    const cue = this.cues.update(words);
    if (this.suggester.update(words, cue)) this.pendingSuggestions = true;
    this.verifyQuotes(words);
    const lastEnd = words[words.length - 1]?.end ?? null;
    this.meaning.consider(words, this.transcript.final.length, {
      sermon: this.suggester.activeSermon(lastEnd),
      offered: this.suggester.recentOffers(),
      cue,
      quoted: cue ? this.suggester.quotedSince(cue.endMs) : false,
      offeredUntil: this.suggester.lastOfferEnd(),
    });
    this.pendingTranscript = true;
    this.schedule();
  }

  markSuggestions() {
    if (!this.suggester.dirty) return;
    this.suggester.dirty = false;
    this.pendingSuggestions = true;
    this.schedule();
  }

  verifyQuotes(words) {
    if (this.suggester.checks.size === 0) return;
    if (!this.meaning.available) {
      this.suggester.acceptChecks(this.suggester.takeChecks());
      this.markSuggestions();
      return;
    }
    if (!this.meaning.canSend()) return;
    const checks = this.suggester.takeChecks();
    if (checks.length === 0) return;
    this.meaning.verify(checks, words, (accepted) => {
      this.suggester.acceptChecks(accepted);
      this.markSuggestions();
    });
  }

  schedule() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, EMIT_MS);
  }

  flush() {
    if (this.pendingTranscript) {
      this.pendingTranscript = false;
      this.emit({ type: "transcript", ...this.transcript.tail(TAIL_CHARS) });
    }
    if (this.pendingSuggestions) {
      this.pendingSuggestions = false;
      this.emit({ type: "suggestions", items: this.suggester.list() });
    }
  }

  clearSuggestions() {
    this.suggester.clear();
    this.emit({ type: "suggestions", items: [] });
  }

  stop() {
    this.stream.stop();
    clearTimeout(this.timer);
    this.timer = null;
    this.flush();
    this.emit({ type: "status", state: "stopped" });
  }
}
