import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { maximizeOnFirstLeave, trackFullscreen } from "../electron/fullscreen.js";

class FakeWindow extends EventEmitter {
  constructor({ full = false, notifyFirst = true } = {}) {
    super();
    this.full = full;
    this.notifyFirst = notifyFirst;
    this.maximized = 0;
    this.sent = [];
    this.webContents = new EventEmitter();
    this.webContents.send = (channel, value) => this.sent.push([channel, value]);
  }
  isFullScreen() {
    return this.full;
  }
  isDestroyed() {
    return false;
  }
  maximize() {
    assert.equal(this.full, false);
    this.maximized++;
  }
  setFullScreen(on) {
    const name = on ? "enter-full-screen" : "leave-full-screen";
    if (this.notifyFirst) this.emit(name);
    this.full = on;
    if (!this.notifyFirst) this.emit(name);
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

for (const [system, notifyFirst] of [["Windows", true], ["macOS", false]]) {
  describe(`full screen button on ${system}`, () => {
    it("switches with every single click", () => {
      const win = new FakeWindow({ notifyFirst });
      const saved = [];
      trackFullscreen(win, (full) => saved.push(full));
      let shown = false;
      const click = () => {
        win.setFullScreen(!shown);
        shown = win.sent.at(-1)[1];
      };
      for (const expected of [true, false, true, false]) {
        click();
        assert.equal(win.full, expected);
        assert.equal(shown, expected);
      }
      assert.deepEqual(saved, [true, false, true, false]);
    });

    it("leaves the window size alone unless the app started in full screen", async () => {
      const windowed = new FakeWindow({ notifyFirst });
      trackFullscreen(windowed, maximizeOnFirstLeave(windowed, false));
      windowed.setFullScreen(true);
      windowed.setFullScreen(false);
      await settle();
      assert.equal(windowed.maximized, 0);

      const full = new FakeWindow({ full: true, notifyFirst });
      trackFullscreen(full, maximizeOnFirstLeave(full, true));
      full.setFullScreen(false);
      await settle();
      full.setFullScreen(true);
      full.setFullScreen(false);
      await settle();
      assert.equal(full.maximized, 1);
    });
  });
}

describe("page load", () => {
  it("tells the page the current state", () => {
    const win = new FakeWindow({ full: true });
    trackFullscreen(win);
    win.webContents.emit("did-finish-load");
    assert.deepEqual(win.sent, [["fullscreen", true]]);
  });
});
