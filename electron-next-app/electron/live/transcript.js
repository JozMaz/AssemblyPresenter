import { tokenizeWithOffsets } from "./text.js";

const WINDOW_PIECES = 300;
const CONTROL = new Set(["<end>", "<fin>"]);

export class Transcript {
  constructor() {
    this.final = [];
    this.partial = [];
  }

  apply(tokens, baseMs = 0) {
    const partial = [];
    for (const token of tokens) {
      if (!token.text || CONTROL.has(token.text)) continue;
      const piece = {
        text: token.text,
        start: token.start_ms == null ? null : baseMs + token.start_ms,
        end: token.end_ms == null ? null : baseMs + token.end_ms,
      };
      if (token.is_final) this.final.push(piece);
      else partial.push(piece);
    }
    this.partial = partial;
  }

  dropPartial() {
    this.partial = [];
  }

  pieces() {
    return [...this.final.slice(-WINDOW_PIECES), ...this.partial];
  }

  words(limit) {
    const pieces = this.pieces();
    let text = "";
    const marks = [];
    for (const piece of pieces) {
      marks.push(text.length);
      text += piece.text;
    }
    const tokens = tokenizeWithOffsets(text);
    const out = [];
    let p = 0;
    for (const token of tokens.slice(-limit)) {
      while (p + 1 < marks.length && marks[p + 1] <= token.at) p++;
      const piece = pieces[p];
      out.push({ word: token.word, raw: token.raw, start: piece?.start ?? null, end: piece?.end ?? null });
    }
    return out;
  }

  tail(chars) {
    const finalText = this.final.slice(-WINDOW_PIECES).map((piece) => piece.text).join("");
    const partialText = this.partial.map((piece) => piece.text).join("");
    const finalTail = finalText.slice(-Math.max(0, chars - partialText.length));
    return { final: finalTail.trimStart(), partial: partialText };
  }

  fullText() {
    return this.final.map((piece) => piece.text).join("");
  }
}
