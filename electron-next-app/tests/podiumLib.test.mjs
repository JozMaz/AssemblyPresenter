import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyFrontMessage,
  EMPTY_PODIUM_STATE,
  feedKindOf,
  frontState,
  INITIAL_FRONT_VIEW,
  keyToStep,
  nextLiveStep,
  PODIUM_PERMISSION_KEYS,
  swipeToStep,
  tileUrl,
  videoEnded,
  videoPosition,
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
  it("fills in whatever the computer at the back left out", () => {
    assert.deepEqual(frontState(null), EMPTY_PODIUM_STATE);
    assert.deepEqual(frontState(undefined), EMPTY_PODIUM_STATE);
    const state = frontState({ source: "gallery", deck: "d", index: 1 });
    assert.equal(state.source, "gallery");
    assert.equal(state.index, 1);
    assert.deepEqual(state.tiles, []);
    assert.equal(state.canJump, false);
  });

  it("applies messages from the app in order and never drops the opening snapshot", () => {
    const open = { state: "open", serverName: "Back", address: "10.0.0.2:7800", reason: null };
    const lost = { ...open, state: "lost" };
    let view = INITIAL_FRONT_VIEW;
    view = applyFrontMessage(view, { seq: 5, state: { source: "gallery", index: 2 } });
    assert.equal(view.link.state, "loading");
    assert.equal(view.state.index, 2);
    view = applyFrontMessage(view, { seq: 5, link: open, state: { source: "gallery", index: 2 } }, true);
    assert.equal(view.link.state, "open");
    assert.equal(view.state.index, 2);
    assert.equal(applyFrontMessage(view, { seq: 5, link: lost }), view);
    assert.equal(applyFrontMessage(view, { seq: 4, link: lost }, true), view);
    view = applyFrontMessage(view, { seq: 6, link: lost });
    assert.equal(view.link.state, "lost");
    assert.equal(view.state.index, 2);
    view = applyFrontMessage(view, { seq: 7, state: null });
    assert.deepEqual(view.state, EMPTY_PODIUM_STATE);
    assert.equal(view.link.state, "lost");
  });

  it("loads pictures through the app, never straight from the network", () => {
    assert.equal(tileUrl("ppt/abc/3.png"), "apmedia://podium/ppt/abc/3.png");
    assert.equal(tileUrl("media/x-thumb.jpg", 2), "apmedia://podium/media/x-thumb.jpg?try=2");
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

describe("video position on the laptop", () => {
  const video = { id: "v", playing: true, position: 5, duration: 20, at: 1000 };

  it("runs on while the video plays and stops at its end", () => {
    assert.equal(videoPosition(video, 4000), 8);
    assert.equal(videoPosition(video, 500), 5);
    assert.equal(videoPosition(video, 99000), 20);
    assert.equal(videoPosition({ ...video, playing: false }, 4000), 5);
  });

  it("knows when the video is over", () => {
    assert.equal(videoEnded({ ...video, playing: false, position: 20 }), true);
    assert.equal(videoEnded({ ...video, playing: false }), false);
    assert.equal(videoEnded({ ...video, duration: 0, playing: false }), false);
  });
});
