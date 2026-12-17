import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeTranscript } from "../app/lib/live.ts";

const EMPTY = { final: "", partial: "", offset: 0 };

test("keeps what scrolled out of the worker's short tail", () => {
  let shown = mergeTranscript(EMPTY, { final: "Pierwsze zdanie. Drugie ", partial: "zda", offset: 0 });
  shown = mergeTranscript(shown, { final: "zdanie. Drugie zdanie. Trzecie ", partial: "", offset: 9 });
  assert.deepEqual(shown, { final: "Pierwsze zdanie. Drugie zdanie. Trzecie ", partial: "", offset: 0 });
});

test("starts again when the worker starts a new transcript", () => {
  const old = { final: "Stare zdanie. ", partial: "", offset: 500 };
  assert.deepEqual(mergeTranscript(old, { final: "Nowe. ", partial: "a", offset: 0 }), {
    final: "Nowe. ",
    partial: "a",
    offset: 0,
  });
});

test("drops the oldest words, at a word boundary, past the limit", () => {
  const shown = mergeTranscript(EMPTY, { final: "alfa beta gamma delta ", partial: "", offset: 0 }, 12);
  assert.deepEqual(shown, { final: "delta ", partial: "", offset: 16 });
});
