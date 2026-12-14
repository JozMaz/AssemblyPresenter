# Build & Distribution

## Setup

### Icons (required for production builds)

Create icons and put them in `build/`:
- `build/icon.icns` — macOS (1024×1024 px, ICNS format)
- `build/icon.ico` — Windows (256×256 px multi-resolution ICO)
- `build/icon.png` — Linux (512×512 px)

**Tip:** One 1024×1024 PNG is enough — generate the rest via online converters or `electron-icon-builder`:

```bash
npm install --save-dev electron-icon-builder
npx electron-icon-builder --input=./icon.png --output=./build
```

Without icons the build still runs, but the default Electron logo is used.

## Build commands

### Development
```bash
npm run electron:dev
```
Starts the Next.js dev server (port 3002) + an Electron window.

### Production build
```bash
npm run build          # next build → produces the out/ folder
npm run pack           # builds .app/.exe without an installer (quick test)
npm run dist:mac       # builds the DMG installer (macOS)
npm run dist:win       # builds the NSIS installer (Windows) — requires Wine on Mac
npm run dist:all       # both (Mac + Windows at once)
```

Output goes to `dist/`.

### Windows build from macOS

electron-builder needs Wine on the Mac:

```bash
brew install --cask wine-stable
```

After that `npm run dist:win` works.

**In CI:** pushing a `v*.*.*` tag runs
[`.github/workflows/release.yml`](../.github/workflows/release.yml) — macOS and
Windows runners build their own installers and a GitHub Release is published with
both attached. No Wine involved, and it is how every release so far was made.

## Architecture

### Static export
`next.config.ts` has `output: "export"` — Next.js produces static HTML/JS/CSS
into `out/`. No runtime server in the packed app.

### Path detection
`electron/main.js` distinguishes dev vs packaged:
```js
if (app.isPackaged) {
  win.loadFile(path.join(__dirname, "..", "out", "index.html"));
} else {
  win.loadURL("http://localhost:3002");
}
```

### Asset paths
In production `assetPrefix: "./"` — relative paths for file:// loading.

### Data at runtime

No content ships inside the installer. `build.files` packs only `electron/`,
`out/` and `package.json`; songbooks, Bibles and sermons are downloaded from the
Worker on demand and cached in the per-user data folder:

- macOS: `~/Library/Application Support/ChoirPresenter/data/`
- Windows: `%APPDATA%/ChoirPresenter/data/`

That folder is writable in the packed app, so the editor saves there as well.
Machine-level settings live next to it in `config.json`. Settings → Downloaded
content picks what is kept, and Delete downloaded data clears it without touching
your own songs or the token.

## Phone control (`/mobile`)

`electron/remoteServer.js` serves the remote on port 7800 (it climbs to 7804 if
taken) — deliberately clear of the output servers, which start at 7777 and step
by ten per output. Switch it on in Settings; the address is listed there.

```
GET  /mobile         the page      (dev: 302 to the Next dev server)
GET  /mobile/events  SSE, state    (the whole state on connect)
POST /mobile/cmd     one command   {"type":"part","dir":"next"}
everything else      out/          assets, fonts
```

The phone holds no data and decides nothing: it posts a command, the main
process passes it to the window over `remote-cmd`, `useRemoteControl` runs the
same player function the keyboard runs, and the new state goes back out over
SSE. Search will follow the same route.

The step list only rides along when the item changes — every move after that is
a few dozen bytes, and the server merges the two so a phone that connects late
still gets the whole picture.

`/mobile` is served without a trailing slash on purpose: the exported page asks
for its assets relative to itself (`assetPrefix: "./"`), so from `/mobile/` the
browser would look for them one folder deeper. `/mobile/` and `/` both redirect
to it.

## Auto-update (not wired up)

The app does not update itself — new versions are installed by hand from the
[Releases page](https://github.com/JozMaz/AssemblyPresenter/releases).

Half the groundwork is there: the release workflow already uploads the
`latest-mac.yml` / `latest.yml` manifests and `.blockmap` files that
electron-updater reads. Finishing it would take:

```bash
npm install electron-updater
```

a `publish` block in `package.json` pointing at this repo, and a
`checkForUpdatesAndNotify()` call in `electron/main.js`. Worth pairing with code
signing — an unsigned silent update is a worse experience than a manual download.

## Code signing (for warning-free distribution)

### macOS
1. Apple Developer account ($99/year)
2. A "Developer ID Application" certificate in Keychain
3. In `package.json`:
   ```json
   "mac": {
     "identity": "Developer ID Application: Your Name (TEAMID)",
     "hardenedRuntime": true
   }
   ```
4. Notarization via a `notarize.js` script

### Windows
1. Code signing certificate ($100-300/year from DigiCert/Sectigo)
2. In `package.json`:
   ```json
   "win": {
     "certificateFile": "cert.pfx",
     "certificatePassword": "..."
   }
   ```

Without signing the app still installs, but macOS warns about an
"unidentified developer" (the user must right-click → Open) and Windows
shows a SmartScreen warning.
