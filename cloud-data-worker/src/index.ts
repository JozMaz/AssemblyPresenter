import Anthropic from "@anthropic-ai/sdk";
import {
  confirmRequest,
  parseConfirmPayload,
  readConfirmText,
} from "./liveConfirm";

export interface Env {
  DATA_BUCKET: R2Bucket;
  TOKENS: KVNamespace;
  WRITE_TOKENS?: string;
  API_VERSION: string;
  AUTH_LIMITER?: RateLimit;
  SONIOX_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}

export type Role = "admin" | "org";

export interface TokenRecord {
  orgId: string;
  name: string;
  role: Role;
  tokenHash: string;
  createdAt: string;
  revokedAt: string | null;
}

const ALLOWED_PUT_PREFIX = "data/songs/";
const ALLOWED_GET_PREFIX = "data/";
const UPDATES_PREFIX = "updates/";
const MAX_PUT_BYTES = 25 * 1024 * 1024;
const MAX_JSON_BYTES = 256 * 1024;
const MANIFEST_KEY = "manifest.json";
const CATALOG_KEY = "catalog.json";

const EMPTY_CATALOG = {
  version: "0",
  songbooks: [] as unknown[],
  bibles: [] as unknown[],
  messages: { count: 0, sizeMb: 0 },
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function corsJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function corsText(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain", ...CORS_HEADERS },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function bearerToken(req: Request): string | null {
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/);
  return m ? m[1] : null;
}

function legacyAdmin(token: string, env: Env): TokenRecord | null {
  if (!env.WRITE_TOKENS) return null;
  const allowed = env.WRITE_TOKENS.split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (!allowed.includes(token)) return null;
  return {
    orgId: "legacy",
    name: "Legacy write token",
    role: "admin",
    tokenHash: "",
    createdAt: "",
    revokedAt: null,
  };
}

async function identify(req: Request, env: Env): Promise<TokenRecord | null> {
  const token = bearerToken(req);
  if (!token) return null;

  if (env.TOKENS) {
    const raw = await env.TOKENS.get(`token:${await sha256Hex(token)}`);
    if (raw) {
      const record = JSON.parse(raw) as TokenRecord;
      return record.revokedAt ? null : record;
    }
  }
  return legacyAdmin(token, env);
}

function tooLarge(req: Request, max: number): boolean {
  const length = Number(req.headers.get("Content-Length") ?? "0");
  return Number.isFinite(length) && length > max;
}

async function rateLimited(req: Request, env: Env): Promise<boolean> {
  if (!env.AUTH_LIMITER || !bearerToken(req)) return false;
  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.AUTH_LIMITER.limit({ key: ip });
  return !success;
}

const SONIOX_TEMP_KEY_URL = "https://api.soniox.com/v1/auth/temporary-api-key";
const SPEECH_KEY_TTL_SECONDS = 300;
const SPEECH_SESSION_MAX_SECONDS = 5 * 60 * 60;

async function handleSpeechKey(
  env: Env,
  caller: TokenRecord,
): Promise<Response> {
  if (!env.SONIOX_API_KEY) {
    return corsJson({ error: "speech recognition is not configured" }, 503);
  }
  const res = await fetch(SONIOX_TEMP_KEY_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.SONIOX_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      usage_type: "transcribe_websocket",
      expires_in_seconds: SPEECH_KEY_TTL_SECONDS,
      max_session_duration_seconds: SPEECH_SESSION_MAX_SECONDS,
      client_reference_id: caller.orgId,
    }),
  });
  if (!res.ok) {
    return corsJson({ error: "speech key request failed", status: res.status }, 502);
  }
  const body = (await res.json()) as { api_key?: string; expires_at?: string };
  if (!body.api_key) return corsJson({ error: "speech key missing" }, 502);
  return corsJson({ apiKey: body.api_key, expiresAt: body.expires_at ?? null });
}

async function handleLiveConfirm(env: Env, req: Request): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) {
    return corsJson({ error: "confirmation is not configured" }, 503);
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return corsJson({ error: "invalid json" }, 400);
  }
  const payload = parseConfirmPayload(raw);
  if (!payload) return corsJson({ matches: [] });
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    maxRetries: 1,
    timeout: 8000,
  });
  try {
    const message = await client.messages.create(confirmRequest(payload));
    if (message.stop_reason === "refusal") return corsJson({ matches: [] });
    const text = message.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    return corsJson({ matches: readConfirmText(text, payload) });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return corsJson({ error: "rate limited" }, 429);
    }
    if (error instanceof Anthropic.APIError) {
      return corsJson({ error: "model error", status: error.status }, 502);
    }
    return corsJson({ error: "model unavailable" }, 502);
  }
}

async function handleGetManifest(env: Env): Promise<Response> {
  const obj = await env.DATA_BUCKET.get(MANIFEST_KEY);
  if (!obj) return corsJson({ error: "manifest not uploaded yet" }, 404);
  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-cache",
      "X-Api-Version": env.API_VERSION,
      ...CORS_HEADERS,
    },
  });
}

async function handleGetCatalog(env: Env): Promise<Response> {
  const obj = await env.DATA_BUCKET.get(CATALOG_KEY);
  if (!obj) return corsJson(EMPTY_CATALOG);
  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-cache",
      ...CORS_HEADERS,
    },
  });
}

async function handleGetData(env: Env, path: string): Promise<Response> {
  if (!path.startsWith(ALLOWED_GET_PREFIX)) return corsText("forbidden", 403);
  const obj = await env.DATA_BUCKET.get(path);
  if (!obj) return corsText("not found", 404);
  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "application/json",
      "Cache-Control": "public, max-age=60, must-revalidate",
      ETag: obj.httpEtag,
      ...CORS_HEADERS,
    },
  });
}

function updateContentType(key: string): string {
  if (key.endsWith(".yml")) return "text/yaml";
  if (key.endsWith(".zip")) return "application/zip";
  if (key.endsWith(".dmg")) return "application/x-apple-diskimage";
  if (key.endsWith(".exe")) return "application/vnd.microsoft.portable-executable";
  return "application/octet-stream";
}

async function handleGetUpdate(
  env: Env,
  req: Request,
  key: string,
  method: string,
): Promise<Response> {
  if (!key.startsWith(UPDATES_PREFIX) || key.includes("..")) {
    return corsText("forbidden", 403);
  }
  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", updateContentType(key));
  headers.set("Accept-Ranges", "bytes");
  headers.set(
    "Cache-Control",
    key.endsWith(".yml") ? "no-store" : "public, max-age=86400",
  );

  if (method === "HEAD") {
    const head = await env.DATA_BUCKET.head(key);
    if (!head) return corsText("not found", 404);
    headers.set("Content-Length", String(head.size));
    headers.set("ETag", head.httpEtag);
    return new Response(null, { status: 200, headers });
  }

  if ((req.headers.get("Range") || "").includes(",")) {
    return new Response(null, { status: 416, headers });
  }

  const obj = await env.DATA_BUCKET.get(key, {
    range: req.headers,
    onlyIf: req.headers,
  });
  if (!obj) return corsText("not found", 404);
  headers.set("ETag", obj.httpEtag);
  if (!("body" in obj)) return new Response(null, { status: 304, headers });

  const range = obj.range as
    | { offset?: number; length?: number; suffix?: number }
    | undefined;
  if (req.headers.has("Range") && range) {
    const offset =
      range.suffix !== undefined ? obj.size - range.suffix : (range.offset ?? 0);
    const length = range.length ?? obj.size - offset;
    headers.set(
      "Content-Range",
      `bytes ${offset}-${offset + length - 1}/${obj.size}`,
    );
    headers.set("Content-Length", String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(obj.size));
  return new Response(obj.body, { status: 200, headers });
}

async function handlePutData(
  env: Env,
  req: Request,
  path: string,
): Promise<Response> {
  if (!path.startsWith(ALLOWED_PUT_PREFIX)) {
    return corsText(`PUT only allowed under /${ALLOWED_PUT_PREFIX}`, 403);
  }
  const caller = await identify(req, env);
  if (!caller) return corsText("unauthorized", 401);
  if (caller.role !== "admin") {
    return corsText("only the admin may publish songbooks", 403);
  }

  if (tooLarge(req, MAX_PUT_BYTES)) return corsText("payload too large", 413);
  const contentType = req.headers.get("Content-Type") || "application/json";
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_PUT_BYTES) {
    return corsText("payload too large", 413);
  }
  const stored = await env.DATA_BUCKET.put(path, body, {
    httpMetadata: { contentType },
    onlyIf: req.headers,
  });
  if (!stored) return corsText("changed since it was read", 412);
  await rebuildManifest(env);
  return corsJson({ ok: true, path, size: body.byteLength });
}

async function rebuildManifest(env: Env): Promise<void> {
  const files: Record<string, { hash: string; size: number }> = {};
  let cursor: string | undefined;
  do {
    const listed = await env.DATA_BUCKET.list({
      prefix: "data/",
      cursor,
      limit: 1000,
    });
    for (const obj of listed.objects) {
      files[obj.key] = { hash: obj.etag.replace(/^"|"$/g, ""), size: obj.size };
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  const version = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
  await env.DATA_BUCKET.put(
    MANIFEST_KEY,
    JSON.stringify({ version, generatedAt: new Date().toISOString(), files }, null, 2),
    { httpMetadata: { contentType: "application/json" } },
  );
}

async function requireAdmin(
  req: Request,
  env: Env,
): Promise<{ caller: TokenRecord } | Response> {
  const caller = await identify(req, env);
  if (!caller) return corsText("unauthorized", 401);
  if (caller.role !== "admin") return corsText("forbidden", 403);
  if (!env.TOKENS) return corsText("token registry not configured", 503);
  return { caller };
}

async function listOrgs(env: Env): Promise<TokenRecord[]> {
  const orgs: TokenRecord[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await env.TOKENS.list({ prefix: "org:", cursor });
    for (const key of page.keys) {
      const raw = await env.TOKENS.get(key.name);
      if (raw) orgs.push(JSON.parse(raw) as TokenRecord);
    }
    if (page.list_complete) break;
    cursor = page.cursor;
  }
  return orgs.sort((a, b) => a.name.localeCompare(b.name));
}

function publicOrg(record: TokenRecord) {
  return {
    orgId: record.orgId,
    name: record.name,
    role: record.role,
    createdAt: record.createdAt,
    revokedAt: record.revokedAt,
  };
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function handleCreateOrg(env: Env, req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as {
    name?: string;
    role?: Role;
  } | null;
  const name = body?.name?.trim();
  if (!name) return corsJson({ error: "name is required" }, 400);
  const role: Role = body?.role === "admin" ? "admin" : "org";

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const record: TokenRecord = {
    orgId: `org_${randomToken().slice(0, 8)}`,
    name,
    role,
    tokenHash,
    createdAt: new Date().toISOString(),
    revokedAt: null,
  };

  await env.TOKENS.put(`token:${tokenHash}`, JSON.stringify(record));
  await env.TOKENS.put(`org:${record.orgId}`, JSON.stringify(record));

  return corsJson({ org: publicOrg(record), token });
}

async function handlePatchOrg(
  env: Env,
  req: Request,
  orgId: string,
): Promise<Response> {
  const raw = await env.TOKENS.get(`org:${orgId}`);
  if (!raw) return corsJson({ error: "unknown organization" }, 404);
  const record = JSON.parse(raw) as TokenRecord;

  const body = (await req.json().catch(() => null)) as {
    name?: string;
    revoked?: boolean;
  } | null;
  if (!body) return corsJson({ error: "invalid body" }, 400);

  if (typeof body.name === "string" && body.name.trim()) {
    record.name = body.name.trim();
  }
  if (typeof body.revoked === "boolean") {
    record.revokedAt = body.revoked ? new Date().toISOString() : null;
  }

  await env.TOKENS.put(`org:${orgId}`, JSON.stringify(record));
  if (record.tokenHash) {
    await env.TOKENS.put(`token:${record.tokenHash}`, JSON.stringify(record));
  }
  return corsJson({ org: publicOrg(record) });
}

async function handleRotateToken(env: Env, orgId: string): Promise<Response> {
  const raw = await env.TOKENS.get(`org:${orgId}`);
  if (!raw) return corsJson({ error: "unknown organization" }, 404);
  const record = JSON.parse(raw) as TokenRecord;

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const previousHash = record.tokenHash;

  record.tokenHash = tokenHash;
  record.revokedAt = null;
  const json = JSON.stringify(record);

  await env.TOKENS.put(`token:${tokenHash}`, json);
  await env.TOKENS.put(`org:${orgId}`, json);
  if (previousHash && previousHash !== tokenHash) {
    await env.TOKENS.delete(`token:${previousHash}`);
  }

  return corsJson({ org: publicOrg(record), token });
}

async function handlePatchCatalog(env: Env, req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return corsJson({ error: "invalid catalog" }, 400);
  }
  const catalog = {
    ...(body as Record<string, unknown>),
    version: new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-"),
  };
  await env.DATA_BUCKET.put(CATALOG_KEY, JSON.stringify(catalog, null, 2), {
    httpMetadata: { contentType: "application/json" },
  });
  return corsJson({ ok: true, catalog });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const method = req.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (await rateLimited(req, env)) {
      return corsText("too many requests", 429);
    }

    if (
      (method === "POST" || method === "PATCH") &&
      tooLarge(req, MAX_JSON_BYTES)
    ) {
      return corsText("payload too large", 413);
    }

    if (url.pathname === "/manifest.json" && method === "GET") {
      return handleGetManifest(env);
    }

    if (url.pathname === "/catalog.json" && method === "GET") {
      return handleGetCatalog(env);
    }

    if (url.pathname === "/auth/whoami" && method === "GET") {
      const caller = await identify(req, env);
      if (!caller) return corsJson({ error: "unauthorized" }, 401);
      return corsJson({
        role: caller.role,
        orgId: caller.orgId,
        name: caller.name,
      });
    }

    if (url.pathname === "/live/stt-key" && method === "POST") {
      const caller = await identify(req, env);
      if (!caller) return corsJson({ error: "unauthorized" }, 401);
      return handleSpeechKey(env, caller);
    }

    if (url.pathname === "/live/confirm" && method === "POST") {
      const caller = await identify(req, env);
      if (!caller) return corsJson({ error: "unauthorized" }, 401);
      return handleLiveConfirm(env, req);
    }

    if (url.pathname.startsWith("/admin/")) {
      const gate = await requireAdmin(req, env);
      if (gate instanceof Response) return gate;

      if (url.pathname === "/admin/orgs") {
        if (method === "GET") {
          return corsJson({ orgs: (await listOrgs(env)).map(publicOrg) });
        }
        if (method === "POST") return handleCreateOrg(env, req);
        return corsText("method not allowed", 405);
      }

      const orgMatch = url.pathname.match(/^\/admin\/orgs\/([^/]+)$/);
      if (orgMatch && method === "PATCH") {
        return handlePatchOrg(env, req, decodeURIComponent(orgMatch[1]));
      }

      const rotateMatch = url.pathname.match(
        /^\/admin\/orgs\/([^/]+)\/token$/,
      );
      if (rotateMatch && method === "POST") {
        return handleRotateToken(env, decodeURIComponent(rotateMatch[1]));
      }

      if (url.pathname === "/admin/catalog" && method === "PATCH") {
        return handlePatchCatalog(env, req);
      }

      return corsText("not found", 404);
    }

    if (url.pathname.startsWith("/data/")) {
      const key = decodeURIComponent(url.pathname.slice(1));
      if (method === "GET") return handleGetData(env, key);
      if (method === "PUT") return handlePutData(env, req, key);
      return corsText("method not allowed", 405);
    }

    if (url.pathname.startsWith("/updates/")) {
      if (method !== "GET" && method !== "HEAD") {
        return corsText("method not allowed", 405);
      }
      const key = decodeURIComponent(url.pathname.slice(1));
      return handleGetUpdate(env, req, key, method);
    }

    if (url.pathname === "/" || url.pathname === "") {
      return corsJson({
        service: "choirpresenter-data",
        apiVersion: env.API_VERSION,
        endpoints: [
          "GET /manifest.json",
          "GET /catalog.json",
          "GET /data/{path}",
          "GET /updates/{file}",
          "PUT /data/songs/{path}  (admin)",
          "GET /auth/whoami  (auth)",
          "GET /admin/orgs  (admin)",
          "POST /admin/orgs  (admin)",
          "PATCH /admin/orgs/{orgId}  (admin)",
          "POST /admin/orgs/{orgId}/token  (admin)",
          "PATCH /admin/catalog  (admin)",
        ],
      });
    }

    return corsText("not found", 404);
  },
} satisfies ExportedHandler<Env>;
