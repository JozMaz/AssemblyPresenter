# Assembly Presenter

Presentation app for churches: songs, Bible passages and sermon transcripts on
screen, driven from a single operator window. Built with Electron and Next.js,
with the content library hosted in Cloudflare R2 behind a Worker.

Two outputs run at once. Each one goes either to a second screen over HDMI or
to a web address over IP that streaming software picks up as a browser source,
and each shows either a fullscreen slide or a lower third over video. What the
congregation sees and what the stream sees are configured separately.

- 🎵 **Songs, Bible and sermons** from one library, in several languages
- 🖥️ **Two outputs at once**: a second screen over HDMI, or a browser source for streaming
- 🎙️ **Live transcript** that hears the speaker and highlights the verse or song being read
- 💻 **Speaker controller**: a laptop at the front shows the slides and moves the gallery, PowerPoint, songs, Bible and sermons
- 🔄 **Updates itself** on Windows and macOS

## Download

Installers for macOS (`.dmg`) and Windows (`.exe`) are on the
[Releases page](https://github.com/JozMaz/AssemblyPresenter/releases).

The macOS build is signed and notarized. The Windows build is not signed, so
SmartScreen asks once: "More info" → "Run anyway".

From 0.7.0 on the app updates itself. It checks for a new version at start and
every few hours, downloads it in the background and installs it when the app
closes, or right away from the button in the top bar. The update files live in
R2 under `updates/` and the Worker serves them at `/updates/`.

The app is locked until an access token is entered. Tokens are issued by the
admin — see [Access](#access) below.

## Repository layout

```
electron-next-app/     the desktop app (Electron shell + Next.js UI)
cloud-data-worker/     Cloudflare Worker + R2 backend, token registry, CLI
docs/                  design notes and plans
.github/workflows/     release build on a v*.*.* tag
```

## Quick start

```bash
cd electron-next-app
npm install
npm run electron:dev
```

That runs the Next dev server on port 3002 and opens the Electron window
against it. You will need an access token to get past the lock screen.

The backend is already deployed — a dev checkout talks to the live Worker and
caches what it downloads under `userData/data/`. Running your own copy of the
backend is only needed if you want to change it; see
[cloud-data-worker/README.md](cloud-data-worker/README.md).

## How the data works

Songbooks, Bibles and sermons are not in this repository — they are ~114 MB of
JSON living in the R2 bucket. The app downloads what you pick in Settings → App →
Downloaded content and keeps it in the per-user data folder
(`~/Library/Application Support/ChoirPresenter/data/` on macOS,
`%APPDATA%/ChoirPresenter/data/` on Windows). A manifest poll detects new
versions and offers an update.

Songs you write or edit are saved locally. An admin token also pushes them back
to the cloud.

## Access

A token is the identity — it says which organization you are and whether you
are the admin, and the same token works on any number of devices.

| Role | Sees | Cloud writes |
|---|---|---|
| `admin` | everything | yes — imports and publishes songbooks |
| `org` | everything published | no |
| no token | nothing, the app stays locked | no |

Admins manage organizations and tokens from Settings → Admin, or from the CLI
in `cloud-data-worker/scripts/manage-tokens.mjs`.

## Releases

Pushing a `v*.*.*` tag triggers
[`.github/workflows/release.yml`](.github/workflows/release.yml): macOS and
Windows runners build the installers and a GitHub Release is published with
both attached. Releases go to the
[JozMaz/AssemblyPresenter](https://github.com/JozMaz/AssemblyPresenter) repo,
which holds only a README, and the release notes are the tagged commit's
message.

The workflow writes to that repo with the `RELEASES_TOKEN` secret: a
fine-grained token with Contents read and write on `JozMaz/AssemblyPresenter`
only.

## Further reading

- [electron-next-app/README.md](electron-next-app/README.md) — the app: features, structure, development
- [electron-next-app/BUILD.md](electron-next-app/BUILD.md) — packaging, installers, code signing, phone remote protocol
- [cloud-data-worker/README.md](cloud-data-worker/README.md) — Worker setup, API, token registry
- [docs/](docs/) — schema and multi-tenancy notes

## License

© 2026 Jozue Mazur. All rights reserved. The code is public to read, not licensed for reuse.
