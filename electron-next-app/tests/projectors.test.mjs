import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { beforeEach, test } from "node:test";
import { createProjectors } from "../electron/projectors.js";

const SETTLED = 1000;

const display = (id, label, x, width = 1920) => ({
  id,
  label,
  bounds: { x, y: 0, width, height: 1080 },
});
const laptop = display(1, "Laptop", 0);
const epson = display(2, "EPSON PJ", 1920);
const tv = display(3, "LG TV", 3840);

class FakeWindow extends EventEmitter {
  destroyed = false;
  constructor(variant, bounds) {
    super();
    Object.assign(this, { variant, bounds });
  }
  isDestroyed() {
    return this.destroyed;
  }
  destroy() {
    this.destroyed = true;
    this.emit("closed");
  }
}

let screens;
let operator;
let opened;
let changes;
let projectors;

beforeEach((t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 5000 });
  screens = [laptop, epson];
  operator = 1;
  opened = [];
  changes = [];
  projectors = createProjectors({
    listDisplays: () => screens,
    operatorDisplayId: () => operator,
    openWindow: (variant, bounds) => {
      const win = new FakeWindow(variant, bounds);
      opened.push(win);
      return win;
    },
    onChange: () => changes.push(projectors.status(1).state),
  });
});

const plug = (...displays) => {
  screens = displays;
  projectors.displaysChanged();
};
const live = () => opened.filter((win) => !win.destroyed);
const state = (variant = 1) => projectors.status(variant).state;

test("opening and closing follows the operator", () => {
  assert.equal(state(), "off");
  projectors.open(1, 2);
  assert.equal(state(), "on");
  assert.deepEqual(live()[0].bounds, epson.bounds);
  assert.equal(projectors.windowOf(1), live()[0]);
  projectors.close(1);
  assert.equal(state(), "off");
  assert.deepEqual(live(), []);
  assert.equal(projectors.windowOf(1), null);
  assert.deepEqual(changes, ["on", "off"]);
});

test("a screen that is already gone is not reported as on", () => {
  projectors.open(1, 99);
  assert.equal(state(), "off");
  assert.deepEqual(opened, []);
  assert.deepEqual(changes, ["off"]);
});

test("an unplugged projector loses its window at once", () => {
  projectors.open(1, 2);
  plug(laptop);
  assert.deepEqual(live(), []);
  assert.deepEqual(projectors.status(1), {
    state: "waiting",
    displayId: 2,
    name: "EPSON PJ",
    lostAt: 5000,
  });
  assert.equal(changes.at(-1), "waiting");
});

test("the picture returns once the projector is back and settled", (t) => {
  projectors.open(1, 2);
  plug(laptop);
  t.mock.timers.tick(60000);
  assert.equal(state(), "waiting");
  plug(laptop, display(2, "EPSON PJ", 1920, 1024));
  assert.equal(state(), "waiting");
  t.mock.timers.tick(300);
  plug(laptop, epson);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "on");
  assert.equal(opened.length, 2);
  assert.deepEqual(live()[0].bounds, epson.bounds);
  assert.equal(projectors.status(1).lostAt, 0);
});

test("a short drop-out of the cable recovers too", (t) => {
  projectors.open(1, 2);
  plug(laptop);
  plug(laptop, epson);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "on");
  assert.equal(live().length, 1);
});

test("a projector that comes back under a new id is recognised by name", (t) => {
  projectors.open(1, 2);
  plug(laptop);
  plug(laptop, { ...epson, id: 77 });
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "on");
  assert.equal(projectors.status(1).displayId, 77);
});

test("an id that changes without a gap is recognised too", (t) => {
  projectors.open(1, 2);
  plug(laptop, { ...epson, id: 77 });
  t.mock.timers.tick(SETTLED);
  assert.equal(projectors.status(1).displayId, 77);
  assert.equal(live().length, 1);
});

test("the picture never jumps to another screen", (t) => {
  const twin = { ...display(4, "EPSON PJ", 3840) };
  screens = [laptop, epson, twin];
  projectors.open(1, 2);
  plug(laptop, twin);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "waiting");
  plug(laptop, twin, tv);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "waiting");
  assert.deepEqual(live(), []);
});

test("the app's own screen is never covered on return", (t) => {
  projectors.open(1, 2);
  plug(laptop);
  operator = 2;
  plug(laptop, epson);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "waiting");
  operator = 1;
  plug(laptop, epson);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "on");
});

test("turning the output off ends the waiting", (t) => {
  projectors.open(1, 2);
  plug(laptop);
  projectors.close(1);
  assert.equal(state(), "off");
  plug(laptop, epson);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(), "off");
  assert.deepEqual(live(), []);
});

test("each output loses and regains only its own screen", (t) => {
  screens = [laptop, epson, tv];
  projectors.open(1, 2);
  projectors.open(2, 3);
  const onTv = projectors.windowOf(2);
  plug(laptop, tv);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(1), "waiting");
  assert.equal(projectors.windowOf(2), onTv);
  plug(laptop, epson, tv);
  t.mock.timers.tick(SETTLED);
  assert.equal(state(1), "on");
  assert.equal(projectors.windowOf(2), onTv);
});

test("a new resolution or position reopens the window to fit", (t) => {
  projectors.open(1, 2);
  const first = projectors.windowOf(1);
  plug(laptop, epson, tv);
  t.mock.timers.tick(SETTLED);
  assert.equal(projectors.windowOf(1), first);
  const resized = display(2, "EPSON PJ", 1920, 1280);
  plug(laptop, resized);
  t.mock.timers.tick(SETTLED);
  assert.equal(first.destroyed, true);
  assert.equal(state(), "on");
  assert.deepEqual(projectors.windowOf(1).bounds, resized.bounds);
});

test("a window closed from outside turns the output off", () => {
  projectors.open(1, 2);
  live()[0].destroy();
  assert.equal(state(), "off");
  assert.equal(changes.at(-1), "off");
});

test("choosing another screen replaces the window", () => {
  screens = [laptop, epson, tv];
  projectors.open(1, 2);
  projectors.open(1, 3);
  assert.equal(live().length, 1);
  assert.equal(projectors.status(1).displayId, 3);
});

test("closing the app leaves nothing behind", (t) => {
  projectors.open(1, 2);
  plug(laptop);
  projectors.open(2, 1);
  plug(laptop, epson);
  projectors.closeAll();
  const reported = changes.length;
  t.mock.timers.tick(SETTLED);
  assert.deepEqual(live(), []);
  assert.equal(state(1), "off");
  assert.equal(changes.length, reported);
});

test("a screen without a name still has something to show", () => {
  screens = [laptop, display(9, "", 1920)];
  projectors.open(1, 9);
  assert.equal(projectors.status(1).name, "Display 9");
});
