import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DOCX_LIMITS } from "../app/lib/docx.ts";
import { DOCUMENT_LIMITS, readDocumentInput } from "../electron/live/documentInput.js";

const LIMITS = { paragraphs: 3, text: 20, style: 5 };

describe("readDocumentInput", () => {
  it("keeps only text and style", () => {
    const outcome = readDocumentInput([{ text: "Ala", style: "Cytat", extra: { a: 1 } }], LIMITS);
    assert.deepEqual(outcome, { ok: true, paragraphs: [{ text: "Ala", style: "Cytat" }] });
  });

  it("replaces wrong field types with empty text", () => {
    const outcome = readDocumentInput([null, 7, { text: 5, style: ["x"] }], LIMITS);
    assert.deepEqual(outcome.paragraphs, [
      { text: "", style: "" },
      { text: "", style: "" },
      { text: "", style: "" },
    ]);
  });

  it("shortens long style names", () => {
    const outcome = readDocumentInput([{ text: "a", style: "Bardzo długi styl" }], LIMITS);
    assert.equal(outcome.paragraphs[0].style, "Bardz");
  });

  it("refuses input that is not a list", () => {
    for (const value of [undefined, null, "text", { length: 1, 0: { text: "a" } }]) {
      assert.deepEqual(readDocumentInput(value, LIMITS), { ok: false, reason: "failed" });
    }
  });

  it("refuses too many paragraphs", () => {
    const value = Array.from({ length: 4 }, () => ({ text: "a" }));
    assert.deepEqual(readDocumentInput(value, LIMITS), { ok: false, reason: "tooLarge" });
  });

  it("refuses too much text", () => {
    const value = [{ text: "x".repeat(15) }, { text: "y".repeat(6) }];
    assert.deepEqual(readDocumentInput(value, LIMITS), { ok: false, reason: "tooLarge" });
  });

  it("uses the default limits when none are given", () => {
    assert.equal(readDocumentInput(Array.from({ length: 20001 }, () => ({ text: "" }))).reason, "tooLarge");
    assert.equal(readDocumentInput([{ text: "x".repeat(2000000) }]).ok, true);
    assert.equal(readDocumentInput([{ text: "x".repeat(2000001) }]).reason, "tooLarge");
  });

  it("matches the limits the Word reader stops at", () => {
    assert.equal(DOCX_LIMITS.paragraphs, DOCUMENT_LIMITS.paragraphs);
    assert.equal(DOCX_LIMITS.text, DOCUMENT_LIMITS.text);
  });
});
