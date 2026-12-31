# ChoirPresenter — desktop app

Electron shell around a statically exported Next.js UI. One operator window
drives up to two independent outputs; everything else — the library, search,
the editor, settings — lives in that window.

## What it does

**Content.** Songbooks (multiple, with per-song translations), two Bible
translations, and a library of sermon transcripts. Search runs across all of
it, with an exact-phrase toggle and ranked results.

**Outputs.** Two at a time, each configured on its own:

- *Sent by* — HDMI (a window on a second screen) or IP (a web address other
  machines open as a browser source).
- *Shows* — fullscreen (fills the frame, the main projection) or lower thirds
  (a band of text over video). Lower thirds over IP get a transparent
  background with a shaped, dimmed box behind the text; HDMI has no alpha
  channel, so the box controls are hidden there.
- *Delay* — holds an output behind by up to 20 s, in order, for when a stream
  or a projector runs behind the room. The preview panel can stay live or
  follow the delay.
- Size, position, fade and captions are set separately for Songs, Bible and
  Sermons, straight from the preview.

**Slide splitting.** Per songbook you choose how much text an output shows:
the whole section, the split saved with the song, or an even split into parts
of at most N lines. One switch, "Split songs into short parts", turns the
splitting off for every songbook on the computer: songs then play in whole
sections, and Space or an arrow goes to the next section. It is off on a new
install and stays on for installs from before 0.8.3.

**Graphics.** Folders of photos, added by drag and drop or a file picker. A
photo always shows whole and centred on black; per photo it can be zoomed in
so its edges spill past the frame. Photos change on click, on the arrow keys,
and in an optional per-folder slideshow, with a transition of a set length:
a dissolve, a dip through black, a blur out and back into focus, or a cut. Each output can turn graphics off (lower thirds have them off by
default).

**Videos.** A graphics folder can hold videos (MP4, MOV, WebM) next to its
photos. A video goes live paused on its first frame; Space plays and pauses it,
and a bar under the slides seeks. Every output follows one shared timeline, so
HDMI, the IP outputs and the previews stay on the same frame, delayed outputs
included. Sound plays only from the main window to the computer's default
audio output. At the end the video holds its last frame. A blackout pauses it
and resumes on reveal; a running slideshow plays each video to the end before
moving on. HEVC files may not play on every Windows machine — H.264 is the safe
choice.

**Live suggestions.** The Suggestions panel listens to the speaker (a
microphone, an audio input, or a recording from a chosen time) and offers the
Bible verses and sermon passages being read, quoted or retold. Speech goes to
Soniox for transcription and scrolls in sentence by sentence; the transcript
keeps the whole session (up to about 40 000 characters) and moves only when a
new line starts. Pointing at it lifts it two lines taller over the top of the
suggestions, which stay where they are. Scrolling it up stops the follow and
shows an arrow that jumps back to the newest words. References and
exact quotes are matched locally and shown in teal; retellings are checked by
Claude and shown in fuchsia. The panel prefers offering nothing to offering
noise: it reacts at once to phrases that introduce a quote ("brat Branham
mówi", "w kazaniu …", "jest napisane", "Słowo mówi", "Jezus powiedział") and
matches only what follows them, while ordinary talk needs a long exact match,
or a story with distinctive words, before anything is offered or Claude is
asked. When the speaker comes back to a passage, its card
moves to the top and pulses instead of appearing twice. A suggestion only opens
in the middle panel with its part marked in the same colour; the operator still
sends it live. Bible suggestions open in the Gdańska translation whenever it is
downloaded. If the heard verse or sermon paragraph is already in the
Selected list (the verse itself, a range or chapter around it, the paragraph or
the whole sermon), that row blinks three times in the suggestion's colour. While
the speaker keeps reading it, it does not blink again; it blinks again only
after a minute in which it was not heard. In a closed folder, the folder's tab
blinks instead. While the panel is open, the app checks that it can reach the
cloud server (at once, every minute, and whenever the system reports a lost
network) and shows a notice in the panel when the internet is gone; the notice
disappears by itself when the connection returns.

**Import from a Word document.** The Import button on the selected list, or a
.docx dropped onto it, reads a service plan and finds the Bible passages,
sermon quotes and songs in it. The passages are matched by text, so the verse
range comes from the verses actually printed; quotes are matched against the
sermon library and grouped when a quote spans several paragraphs. The
preacher's own notes are skipped; Bible references inside them are offered
unticked. A review dialog lists everything in document order, flags what was
not found (such as quotes from books outside the sermon library) and adds the
ticked items to a new folder. A bare song number that several songbooks share
is left unticked with a note to check the songbook, unless the line names the
songbook too; two quotes that land on the same slide are joined into one entry. The folder name is filled in from the document's
title and date and can be changed straight away. Each imported quote and
passage remembers exactly which words the document used: opening it from the
folder marks that stretch in teal in the middle panel, from the first word to
the last, even when it starts mid-paragraph or runs across several slides. The
start and end words are stored with the entry and checked when it is opened; if
the sermon text has changed since, the stretch is found again nearby, and if it
cannot be found nothing is marked rather than the wrong words. Analysis runs in
the live-suggestions process; the first import loads the Bible and the sermons
and takes a few seconds. Old .doc files and password-protected documents have
to be saved as a plain .docx first.

**Phone remote.** Settings switches on a small web remote the operator opens on
a phone on the same network — it browses, searches and advances the same
player the keyboard drives.

**Speaker controller.** A touch laptop at the front, with Assembly Presenter
switched to speaker mode (Settings → App → "Use this computer as the speaker
controller"), shows the speaker every slide of what is on the screen and moves
it. Gallery pictures and PowerPoint slides come four in a row; the steps of a
song, Bible passage or sermon are listed one under another. The big ◀ ▶
buttons, a tap on a slide, a swipe, or the arrow and page keys of a clicker
plugged into the laptop move the main computer. It follows whatever the
operator used last: the item live in the main window, or a running PowerPoint
slideshow. PowerPoint works on Windows only; it is driven through its own
automation, so the slideshow window does not need to be in front, animation
steps are shown, hidden slides are skipped, and the slides are exported as
pictures as soon as a presentation is opened. When the current slide has a video,
in the gallery or in PowerPoint, a bar with a large play / pause button and the
elapsed time appears above ◀ ▶. Clicking into other programs,
such as AnyDesk, changes nothing. The laptop finds the main computer on the
local network (UDP port 7799), asks once to be allowed there, and from then on
connects by itself, also after the main computer's address changes. All of its
network traffic goes through the app itself, not the page, so macOS and Windows
treat it the same; when it cannot connect it says why (no network, the app not
running at the back, the controller turned off there, no answer, macOS blocking
the local network) and keeps trying. In speaker mode the app starts with the
system and opens straight away without loading the rest of the app, in a
maximized window next to the taskbar so the laptop can still be used for other
programs; a button in its header (or F11) switches to full screen and back, and
the choice is kept. It connects to the remembered computer as soon as the
network is up and keeps the screen awake; on Windows it also turns off the
delay Windows puts on apps that start after sign-in (and puts it back when
speaker mode is left). Holding the logo for a moment opens a menu to pair with
another computer, install an update or leave speaker mode. On the main
computer, Settings → App turns the controller on (it is off by default),
chooses what the speaker may move (gallery, PowerPoint, songs, Bible, sermons,
own texts, jumping by tap) and lists the paired laptops; a dot in the top bar
shows that one is connected. The lock button next to it, also in Settings →
App, fades the speaker controller to black over 1.5 s and ignores everything on
it until it is unlocked; the lock is remembered across restarts. While the text
is hidden, the speaker sees that the screen is dark and cannot move it.

**Drawing.** The speaker taps Draw on the front laptop and draws with a finger
on a white board: one finger draws, two fingers move and zoom, with seven
colours, three widths, an eraser, undo and clear. The screen fades to the
drawing. When the operator shows anything else, the screen fades to it while the
speaker keeps drawing. The Drawing button on the main computer opens the live
drawing in the middle panel: from there the operator can put the speaker into
drawing mode or back to the slides, show or hide the drawing on the screen,
change the speaker's colour, width and tool, undo, clear, zoom with the wheel
and move the board with the scroll bars or by dragging it. The drawing stays until the speaker clears it or the main app
restarts. Settings → Outputs can also turn on a separate network output (port
7797) that shows only the drawing, for vMix or OBS.

**Editing.** Songs are edited in the app, with sections reordered and inserted
in place. Edits save locally always; an admin token also syncs them to the
cloud.

**Chrome.** Dark, light and system themes; Polish and English UI; a layout that
remembers its panel sizes, the library position and the selected list between
runs.

## Development

```bash
npm install
npm run electron:dev   # Next dev server (port 3002) + Electron
```

`npm run dev` alone serves the UI in a browser, but the outputs, the remote and
all disk access live in the Electron main process, so most things need the full
command.

```bash
npm test               # unit tests in tests/ (Node's built-in runner, Node 22.15+)
```

The tests cover the Word import (ZIP reading, document analysis, song matching,
quote highlights), the checks on stored selections, the static file server
used by the network outputs, and the speaker controller (routing between the
app and PowerPoint, pairing, network discovery, the PowerPoint bridge against a
fake helper process). They load the TypeScript sources directly through
Node's type stripping, so nothing needs to be built first.

## Build installers

```bash
npm run pack       # .app/.exe without an installer, for a quick check
npm run dist:mac   # dmg (x64 + arm64)
npm run dist:win   # NSIS installer (needs Wine on macOS)
```

Releases are built by GitHub Actions on pushing a `v*.*.*` tag
(`.github/workflows/release.yml`). See [BUILD.md](BUILD.md) for icons, code
signing and the phone-remote protocol.

## Layout

```
app/                 the Next.js UI
  components/        panels, modals, browsers, the editor
  hooks/             song player, remote control, delayed output, persistence
  lib/               outputs, slide splitting, search, access, i18n
  mobile/            the phone remote page
  podium/            the speaker controller page
electron/
  main.js            windows, IPC, data cache, config
  ink/               the drawing kept on the main computer and sent to the outputs
  netOutput.js       IP output servers (from port 7777, +10 per output)
  remoteServer.js    the phone remote and the speaker controller (from port 7800)
  podium/            speaker controller: pairing, discovery, the laptop's connection, routing, PowerPoint
  httpStatic.js      shared static serving
  atomicFile.js      write-then-rename for config and data files
  live/              the worker: live suggestions and Word document analysis
scripts/             songbook build, sermon conversion, validation
tests/               unit tests (npm test)
public/              fonts, the HDMI output page
api/                 local data fallback for dev — not in git
```

## Data

- **Cloud:** Cloudflare Worker `choirpresenter-data` + R2 bucket. See
  [../cloud-data-worker/README.md](../cloud-data-worker/README.md).
- **Local cache:** `userData/data/` (macOS:
  `~/Library/Application Support/ChoirPresenter/data/`, Windows:
  `%APPDATA%/ChoirPresenter/data/`). Settings → App → Downloaded content picks what
  is kept there; a manifest poll offers updates when the cloud copy changes.
  If a file fails to download at start-up, the app starts with the copy it
  already has (or without that file), shows a small warning and tries again
  on the next start. It stops trying after 30 s of failed downloads, and shows
  the "cannot load data" screen only when there is nothing on disk at all.
- **Settings:** small values in `localStorage`, machine-level config in
  `userData/config.json`.
- **Graphics:** local only, in `userData/graphics/` — `library.json` (with a
  `.bak`) and `images/`, files named by the SHA-256 of their content. Videos
  are copied in chunks to a `.part` file and renamed once hashed; leftover
  `.part` files are removed at start-up. Photos and videos are never synced to
  the cloud. Unreferenced files are removed after each
  save and at start-up.
- **Screens:** the main process owns the projector windows
  (`electron/projectors.js`) and tells the app their real state. When a screen
  disappears, its window is closed at once, so it cannot land on top of the
  operator's desktop. The output then waits: when the same screen returns (by
  id, or by name if the system gave it a new id), the window opens again with
  whatever is live at that moment. It never moves to another screen by itself.
  A changed resolution or position reopens the window to fit.
- **Damaged songs:** every song is checked when it is read
  (`app/lib/songRead.ts`). Small faults are repaired for display only, songs
  that cannot be read are skipped and named in a warning. The stored file is
  never changed by this, so saving a songbook keeps the damaged songs too. An
  admin import with unreadable songs is refused. If a part of the window still
  crashes, only that panel is replaced by a message.
- **Song edits:** saved locally always; pushed to the cloud when the token in
  Settings is an admin token. Saving sends one song to the main process
  (`electron/songbookStore.js`), which reads the current cloud copy, merges it
  with this computer's edits (`electron/songMerge.js`) and uploads the result
  only if the cloud copy did not change meanwhile. If the cloud copy cannot be
  read, nothing is uploaded: the edit stays on this computer and goes up with
  the next successful save of that songbook. A song that was changed elsewhere
  since it was loaded is never replaced silently; the editor asks to save
  again. `userData/data/base/` holds the last known cloud copy of each edited
  songbook, the starting point of the merge. A copy that a merge or an admin
  import would replace is kept in `userData/backups/songs/`.
- **Source JSONs** (Bibles, sermons, songbooks) are not in the repo — the
  authoritative copy is in R2, and
  `cloud-data-worker/scripts/sync-down.mjs` downloads it.

## Access

The app is locked until a token is entered. The token carries the identity —
organization plus admin flag — and works on any number of devices. Admin
tokens unlock Settings → Admin: organizations, token reissue, and what the
catalog offers for download.
