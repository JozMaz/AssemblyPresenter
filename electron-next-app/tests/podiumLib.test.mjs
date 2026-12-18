import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EMPTY_PODIUM_STATE,
  feedKindOf,
  keyToStep,
  mergePodiumState,
  nextLiveStep,
  PODIUM_PERMISSION_KEYS,
  swipeToStep,
  tileUrl,
} from "../app/lib/podium.ts";
import { DEFAULT_PERMISSIONS, PERMISSION_KEYS } from "../electron/podium/router.js";

describe("moving the live item", () => {
  it("steps forward and back without wrapping", () => {
    assert.equal(nextLiveStep(0, 3, "next"), 1);
    assert.equal(nextLiveStep(2, 3, "next"), null);
    assert.equal(nextLiveStep(1, 3, "prev"), 0);
    assert.equal(nextLiveStep(0, 3, "prev"), null);
  });

  it("jumps to a tapped step", () => {
    assert.equal(nextLiveStep(0, 5, 4), 4);
    assert.equal(nextLiveStep(4, 5, 4), null);
    assert.equal(nextLiveStep(0, 5, 5), null);
    assert.equal(nextLiveStep(0, 5, -1), null);
    assert.equal(nextLiveStep(0, 5, 1.5), null);
  });

  it("copes with an empty item and an out-of-range position", () => {
    assert.equal(nextLiveStep(0, 0, "next"), null);
    assert.equal(nextLiveStep(-1, 3, "next"), 0);
    assert.equal(nextLiveStep(-1, 3, "prev"), 0);
    assert.equal(nextLiveStep(9, 3, "prev"), 1);
  });
});

describe("speaker input", () => {
  it("maps keys from a keyboard or a clicker", () => {
    for (const key of ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"]) {
      assert.equal(keyToStep(key), "next", key);
    }
    for (const key of ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]) {
      assert.equal(keyToStep(key), "prev", key);
    }
    for (const key of ["b", "Escape", "F5", "Tab", "."]) {
      assert.equal(keyToStep(key), null, key);
    }
  });

  it("treats a clear horizontal swipe as a step", () => {
    assert.equal(swipeToStep(-120, 10), "next");
    assert.equal(swipeToStep(120, -10), "prev");
    assert.equal(swipeToStep(-40, 0), null);
    assert.equal(swipeToStep(-120, 100), null);
    assert.equal(swipeToStep(0, 300), null);
  });
});

describe("state from the computer at the back", () => {
  it("keeps the tiles when an update leaves them out", () => {
    const first = mergePodiumState(EMPTY_PODIUM_STATE, {
      source: "gallery",
      deck: "d",
      tiles: [{ label: "1" }, { label: "2" }],
      index: 0,
    });
    const moved = mergePodiumState(first, { index: 1 });
    assert.equal(moved.index, 1);
    assert.deepEqual(moved.tiles, [{ label: "1" }, { label: "2" }]);
    const emptied = mergePodiumState(moved, { tiles: [], source: "none" });
    assert.deepEqual(emptied.tiles, []);
  });

  it("builds picture addresses with the token", () => {
    assert.equal(
      tileUrl({ base: "http://10.0.0.2:7800", token: "a+b/c", serverName: "" }, "ppt/abc/3.png"),
      "http://10.0.0.2:7800/podium/ppt/abc/3.png?k=a%2Bb%2Fc",
    );
  });

  it("names the kind of item", () => {
    assert.equal(feedKindOf({ isGraphic: true }), "gallery");
    assert.equal(feedKindOf({ isBible: true }), "bible");
    assert.equal(feedKindOf({ isMessage: true }), "message");
    assert.equal(feedKindOf({ isText: true }), "text");
    assert.equal(feedKindOf({}), "song");
  });

  it("uses the same permissions on both sides", () => {
    assert.deepEqual([...PODIUM_PERMISSION_KEYS], PERMISSION_KEYS);
    assert.deepEqual(Object.keys(DEFAULT_PERMISSIONS), PERMISSION_KEYS);
  });
});
