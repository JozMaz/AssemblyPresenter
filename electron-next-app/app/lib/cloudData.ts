"use client";

import type { CloudManifest, CloudManifestEntry } from "./types";
import { wantsFile, type ContentSelection } from "./access";

const MANIFEST_KEY = "manifest.json";

export const NO_CACHE_ERROR = "NO_CLOUD_NO_CACHE";

export interface BootstrapProgress {
  phase: "init" | "checking" | "downloading" | "done" | "error";
  ratio: number;
  currentFile?: string;
  message?: string;
}

export type BootstrapListener = (p: BootstrapProgress) => void;

export interface SyncResult {
  stale: string[];
  missing: string[];
}

const nothingFailed = (): SyncResult => ({ stale: [], missing: [] });

const GIVE_UP_AFTER_MS = 30000;

let inflight: Promise<SyncResult> | null = null;
let lastManifest: CloudManifest | null = null;
export function getLastManifest(): CloudManifest | null {
  return lastManifest;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isManifestEntry(value: unknown): value is CloudManifestEntry {
  return isRecord(value) && typeof value.hash === "string";
}

export function parseManifest(raw: string | null): CloudManifest | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed.files)) return null;
  if (!Object.values(parsed.files).every(isManifestEntry)) return null;
  return {
    version: typeof parsed.version === "string" ? parsed.version : "",
    generatedAt:
      typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
    files: parsed.files as Record<string, CloudManifestEntry>,
  };
}

async function loadLocalManifest(): Promise<CloudManifest | null> {
  const api = typeof window !== "undefined" ? window.api : undefined;
  if (!api) return null;
  return parseManifest(await api.dataReadLocal(MANIFEST_KEY));
}

async function fetchCloudManifest(): Promise<CloudManifest | null> {
  const api = typeof window !== "undefined" ? window.api : undefined;
  if (!api) return null;
  return parseManifest(await api.dataFetchManifest());
}

export interface SyncPlan {
  toFetch: string[];
  ledgerFiles: Record<string, CloudManifestEntry>;
}

export function planSync(
  remoteFiles: Record<string, CloudManifestEntry>,
  ledgerFiles: Record<string, CloudManifestEntry>,
  onDisk: Set<string>,
  selection: ContentSelection | undefined,
  forceAll = false,
): SyncPlan {
  const wanted = Object.entries(remoteFiles).filter(
    ([key]) => !selection || wantsFile(key, selection),
  );

  const toFetch: string[] = [];
  const ledger: Record<string, CloudManifestEntry> = {};

  for (const [key, entry] of Object.entries(ledgerFiles)) {
    if (onDisk.has(key)) ledger[key] = entry;
  }

  for (const [key, entry] of wanted) {
    const known = ledger[key];
    const stale = !known || known.hash !== entry.hash;
    if (forceAll || !onDisk.has(key) || stale) {
      toFetch.push(key);
    }
    ledger[key] = entry;
  }

  return { toFetch, ledgerFiles: ledger };
}

export interface SettledSync extends SyncResult {
  ledgerFiles: Record<string, CloudManifestEntry>;
}

export function settleSync(
  plan: SyncPlan,
  previousFiles: Record<string, CloudManifestEntry>,
  onDisk: Set<string>,
  failed: readonly string[],
): SettledSync {
  const ledgerFiles = { ...plan.ledgerFiles };
  const stale: string[] = [];
  const missing: string[] = [];

  for (const key of failed) {
    const wanted = ledgerFiles[key];
    if (!onDisk.has(key)) {
      delete ledgerFiles[key];
      missing.push(key);
      continue;
    }
    const kept = previousFiles[key];
    if (kept) ledgerFiles[key] = kept;
    else delete ledgerFiles[key];
    if (!kept || kept.hash !== wanted?.hash) stale.push(key);
  }

  return { ledgerFiles, stale, missing };
}

type DataApi = NonNullable<Window["api"]>;

async function download(api: DataApi, key: string): Promise<boolean> {
  try {
    const content = await api.dataFetchCloud(key);
    if (content === null) return false;
    return await api.dataWriteLocal(key, content);
  } catch (err) {
    console.error(`Could not download ${key}:`, err);
    return false;
  }
}

async function downloadAll(
  api: DataApi,
  keys: readonly string[],
  onProgress: BootstrapListener,
): Promise<string[]> {
  const failed: string[] = [];
  const total = Math.max(1, keys.length);
  let lostMs = 0;

  for (const [index, key] of keys.entries()) {
    if (lostMs >= GIVE_UP_AFTER_MS) {
      failed.push(key);
      continue;
    }
    onProgress({
      phase: "downloading",
      ratio: index / total,
      currentFile: key,
    });
    const started = performance.now();
    if (!(await download(api, key))) {
      failed.push(key);
      lostMs += performance.now() - started;
    }
  }

  if (failed.length > 0) {
    console.warn(
      `[data-sync] ${failed.length}/${keys.length} files not downloaded (e.g. ${failed[0]})`,
    );
  }
  return failed;
}

async function runSync(
  onProgress: BootstrapListener,
  selection: ContentSelection | undefined,
  forceAll: boolean,
): Promise<SyncResult> {
  const api = typeof window !== "undefined" ? window.api : undefined;
  if (!api) {
    onProgress({ phase: "done", ratio: 1 });
    return nothingFailed();
  }

  if (await api.dataLocalMode?.()) {
    onProgress({ phase: "done", ratio: 1 });
    return nothingFailed();
  }

  onProgress({ phase: "checking", ratio: 0 });
  const remote = await fetchCloudManifest();
  const ledger = await loadLocalManifest();

  if (!remote) {
    if (ledger) {
      lastManifest = ledger;
      onProgress({ phase: "done", ratio: 1 });
      return nothingFailed();
    }
    onProgress({ phase: "error", ratio: 0, message: NO_CACHE_ERROR });
    throw new Error(NO_CACHE_ERROR);
  }

  const ledgerFiles = ledger?.files ?? {};
  const candidates = Array.from(
    new Set([...Object.keys(remote.files), ...Object.keys(ledgerFiles)]),
  );
  const presence = await api.dataHasFiles(candidates);
  const onDisk = new Set(candidates.filter((_, i) => presence[i]));

  const plan = planSync(remote.files, ledgerFiles, onDisk, selection, forceAll);
  const failed = await downloadAll(api, plan.toFetch, onProgress);
  const settled = settleSync(plan, ledgerFiles, onDisk, failed);

  if (
    settled.missing.length > 0 &&
    Object.keys(settled.ledgerFiles).length === 0
  ) {
    onProgress({ phase: "error", ratio: 0, message: NO_CACHE_ERROR });
    throw new Error(NO_CACHE_ERROR);
  }

  const complete = settled.stale.length === 0 && settled.missing.length === 0;
  const nextManifest: CloudManifest = {
    version: complete ? remote.version : (ledger?.version ?? ""),
    generatedAt: complete ? remote.generatedAt : (ledger?.generatedAt ?? ""),
    files: settled.ledgerFiles,
  };
  if (
    !(await api.dataWriteLocal(
      MANIFEST_KEY,
      JSON.stringify(nextManifest, null, 2),
    ))
  ) {
    console.error("[data-sync] could not save the local manifest");
  }
  lastManifest = nextManifest;

  onProgress({ phase: "done", ratio: 1 });
  return { stale: settled.stale, missing: settled.missing };
}

export function bootstrap(
  onProgress: BootstrapListener,
  selection?: ContentSelection,
): Promise<SyncResult> {
  if (inflight) return inflight;
  const run = runSync(onProgress, selection, false).finally(() => {
    inflight = null;
  });
  inflight = run;
  return run;
}

export async function applyUpdate(
  onProgress: BootstrapListener,
  opts: { forceAll?: boolean; selection?: ContentSelection } = {},
): Promise<SyncResult> {
  return runSync(onProgress, opts.selection, opts.forceAll === true);
}
