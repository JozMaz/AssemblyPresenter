import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  createPowerPointBridge,
  deckIdOf,
  SLIDE_WIDTH,
  visibleSlides,
} from "../electron/podium/powerpoint.js";

class FakeHelper extends EventEmitter {
  constructor(command, args, options) {
    super();
    Object.assign(this, { command, args, options });
    this.stdin = new PassThrough();
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.exitCode = null;
    this.signalCode = null;
    this.received = [];
    this.stdin.setEncoding("utf8");
    let buffer = "";
    this.stdin.on("data", (chunk) => {
      buffer += chunk;
      let cut;
      while ((cut = buffer.indexOf("\n")) >= 0) {
        this.received.push(JSON.parse(buffer.slice(0, cut)));
        buffer = buffer.slice(cut + 1);
      }
    });
  }
  say(message) {
    this.stdout.write(`${JSON.stringify(message)}\n`);
  }
  die(code = 1) {
    this.exitCode = code;
    this.emit("exit", code);
  }
  kill() {
    this.die(null);
  }
}

const FILE = "C:\\Talks\\Kazanie.pptx";
const MODIFIED = "638700000000000000";

let cacheDir;
let helpers;
let states;
let errors;
let clock;
let bridge;

const helper = () => helpers.at(-1);
const settle = () => new Promise((resolve) => setImmediate(resolve));
const lastState = () => states.at(-1);

const openEntry = (patch = {}) => ({ file: FILE, name: "Kazanie.pptx", modified: MODIFIED, count: 3, ...patch });
const showOf = (patch = {}) => ({
  file: FILE,
  name: "Kazanie.pptx",
  count: 3,
  state: 1,
  current: 2,
  click: 1,
  clicks: 2,
  hidden: [],
  ...patch,
});

const writeSlides = (id, count) => {
  const dir = path.join(cacheDir, id);
  fs.mkdirSync(dir, { recursive: true });
  for (let n = 1; n <= count; n++) fs.writeFileSync(path.join(dir, `${n}.png`), "png");
  return dir;
};

beforeEach(() => {
  cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "ppt-bridge-"));
  helpers = [];
  states = [];
  errors = [];
  clock = 1_000_000;
  bridge = createPowerPointBridge({
    scriptPath: "C:\\app\\powerpoint.ps1",
    cacheDir,
    onState: (state) => states.push(state),
    spawn: (...args) => {
      const proc = new FakeHelper(...args);
      helpers.push(proc);
      return proc;
    },
    log: { error: (...args) => errors.push(args.join(" ")) },
    now: () => clock,
  });
});

afterEach(() => {
  bridge.stop();
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

describe("helpers", () => {
  it("lists the slides that are not hidden", () => {
    assert.deepEqual(visibleSlides(5, [2, 4]), [1, 3, 5]);
    assert.deepEqual(visibleSlides(3, 2), [1, 3]);
    assert.deepEqual(visibleSlides(3, { value: [1], Count: 1 }), [2, 3]);
    assert.deepEqual(visibleSlides(2, null), [1, 2]);
  });

  it("gives a presentation a new id whenever it is saved", () => {
    assert.match(deckIdOf(FILE, MODIFIED, 3), /^[a-f0-9]{40}$/);
    assert.notEqual(deckIdOf(FILE, MODIFIED, 3), deckIdOf(FILE, "638700000000000001", 3));
    assert.notEqual(deckIdOf(FILE, MODIFIED, 3), deckIdOf(FILE, MODIFIED, 4));
  });
});

describe("PowerPoint bridge", () => {
  it("starts a hidden PowerShell helper once", () => {
    bridge.start();
    bridge.start();
    assert.equal(helpers.length, 1);
    assert.equal(helper().command, "powershell.exe");
    assert.deepEqual(helper().args, [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      "C:\\app\\powerpoint.ps1",
    ]);
    assert.equal(helper().options.windowsHide, true);
  });

  it("reports when no slideshow is running", async () => {
    bridge.start();
    helper().say({ type: "ready" });
    helper().say({ type: "state", open: [], show: null, foreground: false });
    await settle();
    assert.deepEqual(states, [{ running: false }]);
  });

  it("exports an opened presentation before the slideshow starts", async () => {
    bridge.start();
    helper().say({ type: "state", open: [openEntry()], show: null, foreground: true });
    await settle();
    const id = deckIdOf(FILE, MODIFIED, 3);
    const dir = path.join(cacheDir, id);
    assert.deepEqual(helper().received, [{ cmd: "export", file: FILE, dir, width: SLIDE_WIDTH }]);

    helper().say({ type: "state", open: [openEntry()], show: showOf(), foreground: true });
    await settle();
    assert.equal(lastState().ready, false);
    assert.equal(helper().received.length, 1);

    writeSlides(id, 3);
    helper().say({ type: "exported", file: FILE, dir, ok: true, count: 3 });
    await settle();
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "ready.json"), "utf8")), { count: 3 });
    assert.deepEqual(lastState(), {
      running: true,
      title: "Kazanie.pptx",
      deck: id,
      slides: [1, 2, 3],
      current: 2,
      clickIndex: 1,
      clickCount: 2,
      black: false,
      ended: false,
      foreground: true,
      ready: true,
      video: null,
    });
  });

  it("reuses slides exported earlier", async () => {
    const id = deckIdOf(FILE, MODIFIED, 3);
    const dir = writeSlides(id, 3);
    fs.writeFileSync(path.join(dir, "ready.json"), JSON.stringify({ count: 3 }));
    bridge.start();
    helper().say({ type: "state", open: [openEntry()], show: showOf(), foreground: false });
    await settle();
    assert.deepEqual(helper().received, []);
    assert.equal(lastState().ready, true);
  });

  it("exports the presentation being shown first", async () => {
    bridge.start();
    const other = openEntry({ file: "C:\\Talks\\Other.pptx", name: "Other.pptx" });
    const third = openEntry({ file: "C:\\Talks\\Third.pptx", name: "Third.pptx" });
    helper().say({ type: "state", open: [other, third, openEntry()], show: showOf(), foreground: true });
    await settle();
    assert.deepEqual(helper().received.map((m) => m.file), [FILE]);
  });

  it("puts a newly shown presentation right after the running export", async () => {
    bridge.start();
    const other = openEntry({ file: "C:\\Talks\\Other.pptx", name: "Other.pptx" });
    const third = openEntry({ file: "C:\\Talks\\Third.pptx", name: "Third.pptx" });
    helper().say({ type: "state", open: [other, third, openEntry()], show: null, foreground: true });
    await settle();
    assert.deepEqual(helper().received.map((m) => m.file), [other.file]);

    helper().say({ type: "state", open: [other, third, openEntry()], show: showOf(), foreground: true });
    await settle();
    const otherDir = helper().received[0].dir;
    writeSlides(path.basename(otherDir), 3);
    helper().say({ type: "exported", file: other.file, dir: otherDir, ok: true, count: 3 });
    await settle();
    assert.deepEqual(helper().received.map((m) => m.file), [other.file, FILE]);
  });

  it("maps hidden slides, animations, black screen and the end", async () => {
    bridge.start();
    helper().say({
      type: "state",
      open: [openEntry({ count: 5 })],
      show: showOf({ count: 5, hidden: [2, 4], current: 3, state: 3 }),
      foreground: false,
    });
    await settle();
    assert.deepEqual(lastState().slides, [1, 3, 5]);
    assert.equal(lastState().black, true);
    assert.equal(lastState().foreground, false);

    helper().say({
      type: "state",
      open: [openEntry({ count: 5 })],
      show: showOf({ count: 5, hidden: [2, 4], current: 0, state: 5 }),
      foreground: false,
    });
    await settle();
    assert.equal(lastState().ended, true);
    assert.equal(lastState().black, false);
  });

  it("does not trust an export that is missing slides", async () => {
    bridge.start();
    helper().say({ type: "state", open: [openEntry()], show: showOf(), foreground: true });
    await settle();
    const { dir } = helper().received[0];
    writeSlides(path.basename(dir), 2);
    helper().say({ type: "exported", file: FILE, dir, ok: true, count: 3 });
    await settle();
    assert.equal(fs.existsSync(path.join(dir, "ready.json")), false);
    assert.equal(lastState().ready, false);
  });

  it("tries a failed export again after a while", async () => {
    bridge.start();
    helper().say({ type: "state", open: [openEntry()], show: null, foreground: true });
    await settle();
    const { dir } = helper().received[0];
    helper().say({ type: "exported", file: FILE, dir, ok: false, count: 0 });
    helper().say({ type: "state", open: [openEntry()], show: null, foreground: false });
    await settle();
    assert.equal(helper().received.length, 1);

    clock += 31_000;
    helper().say({ type: "state", open: [openEntry()], show: null, foreground: true });
    await settle();
    assert.equal(helper().received.length, 2);
    assert.equal(helper().received[1].cmd, "export");
  });

  it("ignores an export answer for something else", async () => {
    bridge.start();
    helper().say({ type: "state", open: [openEntry()], show: showOf(), foreground: true });
    await settle();
    helper().say({ type: "exported", file: FILE, dir: path.join(cacheDir, "x"), ok: true, count: 3 });
    await settle();
    assert.equal(lastState().ready, false);
  });

  it("sends slide commands", () => {
    bridge.start();
    assert.equal(bridge.next(), true);
    assert.equal(bridge.prev(), true);
    assert.equal(bridge.goto(4), true);
    assert.equal(bridge.goto(0), false);
    assert.equal(bridge.goto(1.5), false);
    return settle().then(() => {
      assert.deepEqual(helper().received, [{ cmd: "next" }, { cmd: "prev" }, { cmd: "goto", slide: 4 }]);
    });
  });

  it("restarts a helper that stopped and forgets its state", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    bridge.start();
    const first = helper();
    first.say({ type: "state", open: [openEntry()], show: showOf(), foreground: true });
    await settle();
    assert.equal(lastState().running, true);

    first.die(1);
    assert.deepEqual(lastState(), { running: false });
    assert.equal(bridge.next(), false);
    first.say({ type: "state", open: [openEntry()], show: showOf(), foreground: true });
    await settle();
    assert.deepEqual(lastState(), { running: false });
    assert.equal(errors.length, 1);

    t.mock.timers.tick(3000);
    assert.equal(helpers.length, 2);
    helper().say({ type: "state", open: [openEntry()], show: showOf(), foreground: true });
    await settle();
    assert.equal(lastState().running, true);
    assert.equal(helper().received[0].cmd, "export");
  });

  it("asks the helper to quit and does not restart it after stop", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    bridge.start();
    const proc = helper();
    bridge.stop();
    await settle();
    assert.deepEqual(proc.received, [{ cmd: "quit" }]);
    proc.die(0);
    t.mock.timers.tick(5000);
    assert.equal(helpers.length, 1);
    assert.deepEqual(errors, []);
  });

  it("kills a helper that does not quit", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    bridge.start();
    const proc = helper();
    let killed = false;
    proc.kill = () => {
      killed = true;
    };
    bridge.stop();
    t.mock.timers.tick(1500);
    assert.equal(killed, true);
  });

  it("keeps only the newest exported presentations", () => {
    for (let i = 0; i < 33; i++) {
      const dir = path.join(cacheDir, i.toString(16).padStart(40, "0"));
      fs.mkdirSync(dir);
      const time = new Date(Date.UTC(2026, 0, 1, 0, i));
      fs.utimesSync(dir, time, time);
    }
    fs.mkdirSync(path.join(cacheDir, "not-a-deck"));
    bridge.start();
    const left = fs.readdirSync(cacheDir).sort();
    assert.equal(left.length, 31);
    assert.ok(left.includes("not-a-deck"));
    for (const gone of [0, 1, 2]) {
      assert.equal(left.includes(gone.toString(16).padStart(40, "0")), false);
    }
  });

  it("ignores lines that are not JSON", async () => {
    bridge.start();
    helper().stdout.write("WARNING: something\n");
    helper().say({ type: "state", open: [], show: null, foreground: false });
    await settle();
    assert.deepEqual(states, [{ running: false }]);
  });
});

describe("video in a slideshow", () => {
  const say = async (video) => {
    helper().say({ type: "state", open: [openEntry()], show: showOf({ video }), foreground: true });
    await settle();
  };
  const playing = (position) => ({ id: 7, playing: true, position, length: 30000 });

  it("reports it once while it plays steadily and again when it jumps", async () => {
    bridge.start();
    await say(playing(1000));
    assert.deepEqual(lastState().video, {
      id: "2:7",
      playing: true,
      position: 1,
      duration: 30,
      at: clock,
    });
    const count = states.length;
    clock += 1000;
    await say(playing(2100));
    assert.equal(states.length, count);
    clock += 1000;
    await say(playing(12000));
    assert.equal(states.length, count + 1);
    assert.equal(lastState().video.position, 12);
    await say({ ...playing(12000), playing: false });
    assert.equal(lastState().video.playing, false);
    await say(null);
    assert.equal(lastState().video, null);
  });

  it("plays and pauses only the video that is on the slide", async () => {
    bridge.start();
    assert.equal(bridge.video("play", "2:7"), false);
    await say(playing(0));
    assert.equal(bridge.video("pause", "2:9"), false);
    assert.equal(bridge.video("pause", "2:7"), true);
    await settle();
    assert.deepEqual(helper().received.at(-1), { cmd: "pause", slide: 2, shape: 7 });
  });
});
