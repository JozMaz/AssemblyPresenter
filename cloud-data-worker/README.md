# ChoirPresenter — Cloud Data Worker

Cloudflare Worker + R2 backend hosting songs, Bibles and sermons for the ChoirPresenter Electron app.

## What it does

- `GET /manifest.json` — returns the current version + hash of every file (Electron calls this on startup to detect updates)
- `GET /data/{path}` — returns a single data JSON (Bible, sermon, songbook)
- `PUT /data/songs/{path}` — saves a songbook (requires `Authorization: Bearer <token>`). With `If-Match: "<etag>"` or `If-None-Match: *` it answers `412` instead of overwriting a copy that changed in the meantime

The R2 bucket `choirpresenter-data` serves as blob storage.

## Setup (one-time)

### 1. Install deps

```bash
cd cloud-data-worker
npm install
```

### 2. Log in to Cloudflare

```bash
npx wrangler login
```

Opens a browser; approve access.

### 3. Create the R2 bucket

```bash
npx wrangler r2 bucket create choirpresenter-data
```

(Or via the Cloudflare dashboard → R2 → Create bucket → name `choirpresenter-data`)

### 4. Deploy the Worker

```bash
npm run deploy
```

After deploying, wrangler prints a URL, something like:
```
https://choirpresenter-data.<your-subdomain>.workers.dev
```

Note that URL down — the Electron app will need it.

### 5. Upload data to R2

```bash
node scripts/upload-to-r2.mjs
```

Takes the JSONs from `../electron-next-app/api/{Bibles,Messages}/`, uploads the ones that differ from the cloud, and merges them into `manifest.json`. Songbooks are left out unless you pass `--include-songs` — the app saves song edits straight to the cloud, so a local copy is usually older and would overwrite them.

It takes a while (over 500 sermon files plus the rest). Watch the progress.

### 6. Test it

In a browser try:
- `https://<your-worker>.workers.dev/` → JSON with service info
- `https://<your-worker>.workers.dev/manifest.json` → list of all uploaded files
- `https://<your-worker>.workers.dev/data/bibles/gdanska.json` → the Gdańsk Bible

If everything works → the backend is done and you can move on to the Electron app refactor.

## Tokens and organizations

Access is controlled by a token registry in KV, not by a list of secrets. A token *is* the
user: it says which organization you are and whether you are the admin. The same token works
on any number of devices — identity lives in the token, not in the machine.

| Role | Sees | Cloud writes |
|---|---|---|
| `admin` | everything | yes — adds and publishes songbooks |
| `org` | everything published | no |
| no token | nothing, the app stays locked | no |

Organizations do not author shared songbooks. When one wants a songbook added, it sends the
admin a JSON and the admin imports and publishes it.

### 1. Create the KV namespace (one-time)

```bash
npx wrangler kv namespace create TOKENS
```

Paste the printed id into `wrangler.toml` under the `TOKENS` binding, then `npm run deploy`.

### 2. Create your admin token (one-time)

The admin endpoints need an admin token, so the first one is written straight into KV:

```bash
node scripts/manage-tokens.mjs create-admin "Josh"
```

It prints the token exactly once — only its SHA-256 hash is stored. Paste it into
ChoirPresenter → Settings on every device you want to administer from.

### 3. Create organization tokens

```bash
node scripts/manage-tokens.mjs create-org "Zbór Jeffersonville"
node scripts/manage-tokens.mjs list
node scripts/manage-tokens.mjs revoke org_1a2b3c4d
node scripts/manage-tokens.mjs restore org_1a2b3c4d
```

The same operations are available in the app's admin panel (Settings → Admin), which also has
**New token** for an organization: it issues a fresh token, kills the old one and un-revokes the
organization. Since only the hash is stored, that is the way to recover a lost token — there is
nothing to read back.

### Legacy `WRITE_TOKENS`

The old comma-separated secret still works and is treated as an admin token, so the current app
keeps saving to the cloud during the migration. Remove the secret once every device uses a
registry token:

```bash
npx wrangler secret delete WRITE_TOKENS
```

## API

```
GET   /manifest.json          version + hash of every file (public)
GET   /catalog.json           what the app offers for download (public)
GET   /data/{path}            a single data JSON (public)
PUT   /data/songs/{path}      save a songbook (admin only)
GET   /auth/whoami            validate a token -> { role, orgId, name }
GET   /admin/orgs             list organizations (admin)
POST  /admin/orgs             create one, returns the token once (admin)
PATCH /admin/orgs/{orgId}     rename or revoke (admin)
POST  /admin/orgs/{orgId}/token  issue a new token, the old one dies (admin)
PATCH /admin/catalog          set what is offered for download (admin)
POST  /live/stt-key           a 5-minute Soniox key for live listening (token)
POST  /live/confirm           Claude checks heard speech against candidate passages (token)
```

The live routes need two secrets. Without `SONIOX_API_KEY` the app cannot listen; without
`ANTHROPIC_API_KEY` it still offers references and exact quotes, but no retellings:

```bash
npx wrangler secret put SONIOX_API_KEY
npx wrangler secret put ANTHROPIC_API_KEY
```

Reads stay unauthenticated and CDN-cached — everything in the bucket is content the admin chose
to publish. The token gates the app, not the bucket.

## Updating data

When you want to upload a new version of the Bibles or sermons:

```bash
node scripts/upload-to-r2.mjs --only bibles --dry-run   # what would change
node scripts/upload-to-r2.mjs --only bibles             # upload
```

`--only` takes `bibles`, `messages` or both (comma-separated). The script stops
without writing a manifest if it cannot read the cloud one, refuses to change any
song entry, and re-reads the manifest afterwards to confirm the songs are untouched.
Songs are edited in the app; uploading them from here needs `--include-songs`.

Bibles are plain JSON (`Testaments → Books → Chapters → Verses {ID, Text}`).
`node ../electron-next-app/scripts/convert-bibles.mjs [--kjv eng-kjv2006_vpl.txt] [--rohacek SlovakianBible.xml]`
rewrites `api/Bibles/*.json` into that shape, builds the KJV from eBible.org's
VPL file and the Slovak Roháček from the Beblia Holy-Bible-XML-Format repo.

The manifest gets a new `version` (timestamp). Electron apps detect it via the manifest poll and offer "Update available".

## Useful commands

```bash
npm run dev     # local dev server (http://localhost:8787)
npm run deploy  # deploy to production
npm run logs    # streaming logs from the live worker (debug)
```

## Bucket size / costs

Free tier: 10 GB storage, **unlimited egress** (free), 1M class A operations (uploads), 10M class B operations (downloads) per month.

Current data is ~50 MB → 0.5% of the free tier. Easily years ahead with zero cost.
