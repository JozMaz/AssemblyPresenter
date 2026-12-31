import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  buildState,
  createPodiumRouter,
  DEFAULT_PERMISSIONS,
  NO_POWERPOINT,
  nextActive,
  normalizeFeed,
  normalizePermissions,
  normalizePowerPoint,
  resolveCommand,
} from "../electron/podium/router.js";

const THUMB = `media/${"a".repeat(64)}-thumb.jpg`;
const DECK = "b".repeat(40);

const galleryFeed = (patch = {}) => ({
  kind: "gallery",
  title: "Announcements",
  deck: "gfx:1",
  tiles: [
    { label: "One", image: THUMB },
    { label: "Two", image: THUMB },
    { label: "Three", image: THUMB },
  ],
  index: 1,
  blackout: false,
  lang: "pl",
  ...patch,
});

const show = (patch = {}) =>
  normalizePowerPoint({
    running: true,
    title: "Sermon.pptx",
    deck: DECK,
    slides: [1, 2, 4, 5],
    current: 4,
    clickIndex: 1,
    clickCount: 3,
    foreground: true,
    ready: true,
    ...patch,
  });

describe("permissions", () => {
  it("allows everything by default", () => {
    assert.deepEqual(normalizePermissions(undefined), DEFAULT_PERMISSIONS);
    assert.ok(Object.values(DEFAULT_PERMISSIONS).every((v) => v === true));
  });

  it("keeps only known boolean switches", () => {
    const perms = normalizePermissions({ song: false, jump: false, evil: false, bible: "no" });
    assert.equal(perms.song, false);
    assert.equal(perms.jump, false);
    assert.equal(perms.bible, true);
    assert.equal("evil" in perms, false);
  });
});

describe("feed from the app", () => {
  it("accepts a gallery feed", () => {
    const feed = normalizeFeed(galleryFeed());
    assert.equal(feed.kind, "gallery");
    assert.equal(feed.tiles.length, 3);
    assert.equal(feed.tiles[0].image, THUMB);
    assert.equal(feed.index, 1);
  });

  it("drops images that are not gallery thumbnails", () => {
    const feed = normalizeFeed(
      galleryFeed({
        tiles: [
          { label: "a", image: "../../secret.png" },
          { label: "b", image: "media/../config.json" },
          { label: "c", image: `http://evil/${"a".repeat(64)}.jpg` },
        ],
      }),
    );
    assert.ok(feed.tiles.every((tile) => !("image" in tile)));
  });

  it("limits text tiles to four lines and gives empty labels a number", () => {
    const feed = normalizeFeed({
      kind: "song",
      deck: "s",
      tiles: [{ label: "", lines: ["1", "2", "3", "4", "5"] }],
      index: 0,
    });
    assert.equal(feed.tiles[0].label, "1");
    assert.deepEqual(feed.tiles[0].lines, ["1", "2", "3", "4"]);
  });

  it("treats an index outside the tiles as nothing selected", () => {
    assert.equal(normalizeFeed(galleryFeed({ index: 7 })).index, -1);
    assert.equal(normalizeFeed(galleryFeed({ index: 1.5 })).index, -1);
  });

  it("reports nothing live for unknown kinds", () => {
    assert.deepEqual(normalizeFeed({ kind: "video", lang: "en" }), { kind: null, lang: "en" });
    assert.equal(normalizeFeed(null), null);
  });
});

describe("which application is controlled", () => {
  it("switches to PowerPoint when a slideshow starts", () => {
    assert.equal(nextActive("ap", NO_POWERPOINT, show({ foreground: false })), "ppt");
  });

  it("goes back to the app when the slideshow ends", () => {
    assert.equal(nextActive("ppt", show(), NO_POWERPOINT), "ap");
  });

  it("follows PowerPoint when it comes to the front again", () => {
    assert.equal(nextActive("ap", show({ foreground: false }), show({ foreground: true })), "ppt");
  });

  it("ignores a stale foreground report after the operator clicked the app", () => {
    assert.equal(nextActive("ap", show({ foreground: true }), show({ foreground: true, current: 5 })), "ap");
  });

  it("does not change when another program such as AnyDesk is clicked", () => {
    assert.equal(nextActive("ppt", show({ foreground: true }), show({ foreground: false })), "ppt");
    assert.equal(nextActive("ap", show({ foreground: false }), show({ foreground: false })), "ap");
  });
});

describe("state sent to the speaker", () => {
  it("shows the PowerPoint slides without hidden ones", () => {
    const state = buildState({ active: "ppt", feed: normalizeFeed(galleryFeed()), ppt: show() });
    assert.equal(state.source, "powerpoint");
    assert.deepEqual(state.tiles.map((t) => t.label), ["1", "2", "4", "5"]);
    assert.equal(state.tiles[2].image, `ppt/${DECK}/4.png`);
    assert.equal(state.index, 2);
    assert.equal(state.clickIndex, 1);
    assert.equal(state.clickCount, 3);
    assert.equal(state.lang, "pl");
    assert.equal(state.preparing, false);
  });

  it("sends no pictures until the slides are exported", () => {
    const state = buildState({ active: "ppt", feed: null, ppt: show({ ready: false }) });
    assert.ok(state.tiles.every((tile) => !("image" in tile)));
    assert.equal(state.preparing, true);
  });

  it("marks a hidden current slide as not in the grid", () => {
    assert.equal(buildState({ active: "ppt", feed: null, ppt: show({ current: 3 }) }).index, -1);
  });

  it("shows the app's live item when the app is in front", () => {
    const state = buildState({ active: "ap", feed: normalizeFeed(galleryFeed()), ppt: show() });
    assert.equal(state.source, "gallery");
    assert.equal(state.index, 1);
    assert.equal(state.allowed, true);
    assert.equal(state.canJump, true);
  });

  it("shows nothing when nothing is live", () => {
    const state = buildState({ active: "ap", feed: normalizeFeed({ kind: null, lang: "en" }), ppt: NO_POWERPOINT });
    assert.equal(state.source, "none");
    assert.equal(state.allowed, false);
    assert.equal(state.lang, "en");
  });

  it("applies the operator's permissions", () => {
    const locked = buildState({
      active: "ap",
      feed: normalizeFeed(galleryFeed()),
      ppt: NO_POWERPOINT,
      permissions: { gallery: false },
    });
    assert.equal(locked.allowed, false);
    assert.equal(locked.canJump, false);
    const noJump = buildState({
      active: "ppt",
      feed: null,
      ppt: show(),
      permissions: { jump: false },
    });
    assert.equal(noJump.allowed, true);
    assert.equal(noJump.canJump, false);
  });
  it("keeps the item but allows nothing while the operator has locked the laptop", () => {
    const open = buildState({ active: "ap", feed: normalizeFeed(galleryFeed()), ppt: NO_POWERPOINT });
    assert.equal(open.locked, false);
    const black = buildState({
      active: "ppt",
      feed: null,
      ppt: show(),
      locked: true,
    });
    assert.equal(black.locked, true);
    assert.equal(black.allowed, false);
    assert.equal(black.canJump, false);
    assert.equal(black.source, "powerpoint");
    assert.equal(black.tiles.length, 4);
    const nothing = buildState({ active: "ap", feed: null, ppt: NO_POWERPOINT, locked: true });
    assert.equal(nothing.locked, true);
    assert.equal(nothing.source, "none");
  });
});

describe("commands from the speaker", () => {
  const appState = (patch = {}) => ({
    ...buildState({ active: "ap", feed: normalizeFeed(galleryFeed()), ppt: NO_POWERPOINT }),
    ...patch,
  });
  const pptState = (patch = {}, ppt = show()) => ({
    ...buildState({ active: "ppt", feed: null, ppt }),
    ...patch,
  });

  it("moves the app's live item", () => {
    assert.deepEqual(resolveCommand(appState(), NO_POWERPOINT, { type: "step", dir: "next" }), {
      target: "ap",
      action: "next",
      deck: "gfx:1",
    });
    assert.deepEqual(resolveCommand(appState(), NO_POWERPOINT, { type: "goto", index: 2, deck: "gfx:1" }), {
      target: "ap",
      action: "goto",
      index: 2,
      deck: "gfx:1",
    });
  });

  it("maps a tapped tile to the PowerPoint slide number", () => {
    assert.deepEqual(resolveCommand(pptState(), show(), { type: "goto", index: 3, deck: DECK }), {
      target: "ppt",
      action: "goto",
      slide: 5,
    });
    assert.deepEqual(resolveCommand(pptState(), show(), { type: "step", dir: "prev" }), {
      target: "ppt",
      action: "prev",
    });
  });

  it("refuses what the operator has locked", () => {
    assert.equal(resolveCommand(appState({ allowed: false }), NO_POWERPOINT, { type: "step", dir: "next" }), null);
    assert.equal(
      resolveCommand(appState({ canJump: false }), NO_POWERPOINT, { type: "goto", index: 0, deck: "gfx:1" }),
      null,
    );
  });

  it("refuses everything while the laptop is locked, even with permissions forced on", () => {
    const state = appState({ locked: true, allowed: true, canJump: true });
    assert.equal(resolveCommand(state, NO_POWERPOINT, { type: "step", dir: "next" }), null);
    assert.equal(resolveCommand(state, NO_POWERPOINT, { type: "goto", index: 0, deck: "gfx:1" }), null);
  });

  it("refuses everything while the screen is black or nothing is live", () => {
    assert.equal(resolveCommand(appState({ blackout: true }), NO_POWERPOINT, { type: "step", dir: "next" }), null);
    const none = buildState({ active: "ap", feed: null, ppt: NO_POWERPOINT });
    assert.equal(resolveCommand(none, NO_POWERPOINT, { type: "step", dir: "next" }), null);
  });

  it("refuses a tap that was meant for a different item", () => {
    assert.equal(resolveCommand(appState(), NO_POWERPOINT, { type: "goto", index: 0, deck: "gfx:2" }), null);
  });

  it("refuses malformed commands", () => {
    const state = appState();
    for (const cmd of [
      null,
      "next",
      { type: "step" },
      { type: "step", dir: "up" },
      { type: "goto", index: -1, deck: "gfx:1" },
      { type: "goto", index: 3, deck: "gfx:1" },
      { type: "goto", index: "1", deck: "gfx:1" },
      { type: "blackout" },
    ]) {
      assert.equal(resolveCommand(state, NO_POWERPOINT, cmd), null, JSON.stringify(cmd));
    }
  });

  it("does not leave PowerPoint from its end screen", () => {
    const ended = pptState({ ended: true });
    assert.equal(resolveCommand(ended, show(), { type: "step", dir: "next" }), null);
    assert.deepEqual(resolveCommand(ended, show(), { type: "step", dir: "prev" }), {
      target: "ppt",
      action: "prev",
    });
  });
});

describe("router", () => {
  let states;
  let toApp;
  let toPpt;
  let router;

  beforeEach(() => {
    states = [];
    toApp = [];
    toPpt = [];
    router = createPodiumRouter({
      onState: (state) => states.push(state),
      onAp: (cmd) => toApp.push(cmd),
      onPowerPoint: (cmd) => toPpt.push(cmd),
    });
  });

  it("publishes only real changes", () => {
    router.setFeed(galleryFeed());
    router.setFeed(galleryFeed());
    router.apFocused();
    assert.equal(states.length, 1);
    router.setFeed(galleryFeed({ index: 2 }));
    assert.equal(states.length, 2);
    assert.equal(states[1].index, 2);
  });

  it("follows the operator between the app and PowerPoint", () => {
    router.setFeed(galleryFeed());
    router.setPowerPoint({ running: true, deck: DECK, slides: [1, 2], current: 1, foreground: true, ready: true });
    assert.equal(router.state().source, "powerpoint");

    router.apFocused();
    assert.equal(router.state().source, "gallery");

    router.setPowerPoint({ running: true, deck: DECK, slides: [1, 2], current: 1, foreground: false, ready: true });
    assert.equal(router.state().source, "gallery");

    router.setPowerPoint({ running: true, deck: DECK, slides: [1, 2], current: 1, foreground: true, ready: true });
    assert.equal(router.state().source, "powerpoint");

    router.setPowerPoint({ running: false });
    assert.equal(router.state().source, "gallery");
  });

  it("sends commands to whichever application is controlled", () => {
    router.setFeed(galleryFeed());
    assert.equal(router.command({ type: "step", dir: "next" }), true);
    router.setPowerPoint({ running: true, deck: DECK, slides: [1, 2], current: 1, foreground: true, ready: true });
    assert.equal(router.command({ type: "goto", index: 1, deck: DECK }), true);
    assert.deepEqual(toApp, [{ target: "ap", action: "next", deck: "gfx:1" }]);
    assert.deepEqual(toPpt, [{ target: "ppt", action: "goto", slide: 2 }]);
  });

  it("locks and unlocks with the permissions", () => {
    router.setFeed(galleryFeed());
    router.setPermissions({ gallery: false });
    assert.equal(router.state().allowed, false);
    assert.equal(router.command({ type: "step", dir: "next" }), false);
    router.setPermissions({ gallery: true });
    assert.equal(router.command({ type: "step", dir: "next" }), true);
    assert.equal(toApp.length, 1);
  });
  it("locks the laptop at the front and lets it go again", () => {
    router.setFeed(galleryFeed());
    router.setPowerPoint({ running: true, deck: DECK, slides: [1, 2], current: 1, foreground: true, ready: true });
    const before = states.length;
    router.setLocked(true);
    assert.equal(states.length, before + 1);
    assert.equal(router.state().locked, true);
    assert.equal(router.command({ type: "step", dir: "next" }), false);
    assert.equal(router.command({ type: "goto", index: 1, deck: DECK }), false);
    router.apFocused();
    assert.equal(router.state().source, "gallery");
    assert.equal(router.state().locked, true);
    assert.equal(router.command({ type: "step", dir: "next" }), false);
    router.setLocked(true);
    assert.equal(states.length, before + 2);
    router.setLocked(false);
    assert.equal(router.state().locked, false);
    assert.equal(router.command({ type: "step", dir: "next" }), true);
    assert.deepEqual(toApp, [{ target: "ap", action: "next", deck: "gfx:1" }]);
    assert.deepEqual(toPpt, []);
  });
});

describe("video on the current slide", () => {
  const VIDEO = { id: "gfx:1|clip", playing: true, position: 4, duration: 30, at: 1000 };
  const stateOf = (patch = {}, permissions = {}) =>
    buildState({
      active: "ap",
      feed: normalizeFeed(galleryFeed({ video: VIDEO, ...patch })),
      ppt: NO_POWERPOINT,
      permissions,
    });
  const pause = { type: "video", action: "pause", deck: "gfx:1", video: VIDEO.id };

  it("reaches the laptop and can be played and paused", () => {
    const state = stateOf();
    assert.deepEqual(state.video, VIDEO);
    assert.deepEqual(resolveCommand(state, NO_POWERPOINT, pause), {
      target: "ap",
      action: "pause",
      deck: "gfx:1",
      video: VIDEO.id,
    });
    assert.equal(resolveCommand(state, NO_POWERPOINT, { ...pause, action: "play" }).action, "play");
  });

  it("refuses stale, unknown and forbidden commands", () => {
    const refused = (state, cmd = pause) =>
      assert.equal(resolveCommand(state, NO_POWERPOINT, cmd), null);
    refused(stateOf(), { ...pause, video: "gfx:1|other" });
    refused(stateOf(), { ...pause, deck: "gfx:2" });
    refused(stateOf(), { ...pause, action: "delete" });
    refused(stateOf({ video: null }));
    refused(stateOf({ blackout: true }));
    refused(stateOf({}, { gallery: false }));
  });

  it("goes to PowerPoint when a slideshow is controlled", () => {
    const ppt = show({ video: { ...VIDEO, id: "4:7" } });
    const state = buildState({ active: "ppt", feed: null, ppt, permissions: {} });
    assert.deepEqual(resolveCommand(state, ppt, { ...pause, deck: DECK, video: "4:7" }), {
      target: "ppt",
      action: "pause",
      deck: DECK,
      video: "4:7",
    });
  });

  it("marks the tiles that are videos", () => {
    const feed = normalizeFeed(
      galleryFeed({ tiles: [{ label: "1", video: 42 }, { label: "2" }, { label: "3", video: "x" }] }),
    );
    assert.deepEqual(feed.tiles.map((tile) => tile.video), [42, undefined, undefined]);
  });
});
