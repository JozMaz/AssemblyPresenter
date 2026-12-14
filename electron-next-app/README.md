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
Soniox for transcription and scrolls in sentence by sentence. References and
exact quotes are matched locally and shown in teal; retellings are checked by
Claude and shown in fuchsia. When the speaker comes back to a passage, its card
moves to the top and pulses instead of appearing twice. A suggestion only opens
in the middle panel with its part marked in the same colour; the operator still
sends it live.

**Phone remote.** Settings switches on a small web remote the operator opens on
a phone on the same network — it browses, searches and advances the same
player the keyboard drives.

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
electron/
  main.js            windows, IPC, data cache, config
  netOutput.js       IP output servers (from port 7777, +10 per output)
  remoteServer.js    the phone remote (from port 7800)
  httpStatic.js      shared static serving
scripts/             songbook build, sermon conversion, validation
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
- **Settings:** small values in `localStorage`, machine-level config in
  `userData/config.json`.
- **Graphics:** local only, in `userData/graphics/` — `library.json` (with a
  `.bak`) and `images/`, files named by the SHA-256 of their content. Videos
  are copied in chunks to a `.part` file and renamed once hashed; leftover
  `.part` files are removed at start-up. Photos and videos are never synced to
  the cloud. Unreferenced files are removed after each
  save and at start-up.
- **Song edits:** saved locally always; pushed to the cloud when the token in
  Settings is an admin token.
- **Source JSONs** (Bibles, sermons, songbooks) are not in the repo — the
  authoritative copy is in R2, and
  `cloud-data-worker/scripts/sync-down.mjs` downloads it.

## Access

The app is locked until a token is entered. The token carries the identity —
organization plus admin flag — and works on any number of devices. Admin
tokens unlock Settings → Admin: organizations, token reissue, and what the
catalog offers for download.
