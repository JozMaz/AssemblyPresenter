import { TRANSLATION_LABEL_DEFAULT } from "./constants";
import { newOwnId } from "./ownItems";
import { buildSectionsAndSlides } from "./songSchema";
import type { ApiItem, GraphicMeta, SectionEntry } from "./types";

export type GraphicExt = "jpg" | "png" | "webp" | "gif" | "avif";

export type VideoExt = "mp4" | "mov" | "webm" | "mkv" | "ogv";

export const VIDEO_MIME: Record<VideoExt, string> = {
  mp4: "video/mp4",
  mov: "video/mp4",
  webm: "video/webm",
  mkv: "video/webm",
  ogv: "video/ogg",
};

export type GraphicTransition = "dissolve" | "dip" | "blur" | "cut";

export const GRAPHIC_TRANSITIONS: GraphicTransition[] = [
  "dissolve",
  "dip",
  "blur",
  "cut",
];

const isTransition = (value: unknown): value is GraphicTransition =>
  GRAPHIC_TRANSITIONS.includes(value as GraphicTransition);

export interface GraphicImage {
  id: string;
  file: string;
  thumb: string;
  width: number;
  height: number;
  zoom: number;
  name: string;
  duration?: number;
}

export interface GraphicFolder {
  id: string;
  name: string;
  images: GraphicImage[];
  transition: GraphicTransition;
  transitionMs: number;
  autoplay: boolean;
  intervalSec: number;
  updatedAt: number;
}

export interface GraphicsImportPayload {
  data: Uint8Array;
  ext: GraphicExt;
  thumb: Uint8Array;
}

export type VideoImportStart =
  | { ok: true; token: string }
  | { ok: false; reason: "noSpace" | "failed" };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const DEFAULT_TRANSITION_MS = 1000;
export const MIN_TRANSITION_MS = 100;
export const MAX_TRANSITION_MS = 5000;
export const DEFAULT_INTERVAL_SEC = 8;
export const MIN_INTERVAL_SEC = 2;
export const MAX_INTERVAL_SEC = 3600;
export const OUTPUT_ASPECT = 16 / 9;

export const SLIDESHOW_REST_MS = 500;
const MEDIA_BASE = "apmedia://graphics/";
const FILE_NAME =
  /^[a-f0-9]{64}(?:-thumb)?\.(?:jpg|png|webp|gif|avif|mp4|mov|webm|mkv|ogv)$/;
const VIDEO_FILE = /\.(?:mp4|mov|webm|mkv|ogv)$/;

export const isVideoFile = (file: string): boolean => VIDEO_FILE.test(file);

export const isVideoImage = (image: Pick<GraphicImage, "file">): boolean =>
  isVideoFile(image.file);

export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clampZoom = (zoom: number): number =>
  Number.isFinite(zoom) ? Math.round(clamp(zoom, MIN_ZOOM, MAX_ZOOM) * 100) / 100 : MIN_ZOOM;

export const clampTransitionMs = (ms: number): number =>
  Number.isFinite(ms)
    ? Math.round(clamp(ms, MIN_TRANSITION_MS, MAX_TRANSITION_MS) / 100) * 100
    : DEFAULT_TRANSITION_MS;

export const clampIntervalSec = (seconds: number): number =>
  Number.isFinite(seconds)
    ? Math.round(clamp(seconds, MIN_INTERVAL_SEC, MAX_INTERVAL_SEC))
    : DEFAULT_INTERVAL_SEC;

export const coverZoom = (
  width: number,
  height: number,
  aspect = OUTPUT_ASPECT,
): number => {
  if (!(width > 0 && height > 0)) return MIN_ZOOM;
  const ratio = width / height;
  const exact = ratio > aspect ? ratio / aspect : aspect / ratio;
  return clamp(Math.ceil(exact * 100) / 100, MIN_ZOOM, MAX_ZOOM);
};

export const fadeMsOf = (
  folder: Pick<GraphicFolder, "transition" | "transitionMs">,
): number => (folder.transition === "cut" ? 0 : folder.transitionMs);

export const slideshowDelayMs = (
  meta: Pick<GraphicMeta, "intervalSec" | "transitionMs">,
): number =>
  Math.max(meta.intervalSec * 1000, meta.transitionMs + SLIDESHOW_REST_MS);

export const formatSeconds = (seconds: number, lang: string): string =>
  seconds.toLocaleString(lang, { maximumFractionDigits: 1 });

export const parseSeconds = (raw: string): number =>
  Number(raw.trim().replace(",", "."));

export const mediaUrl = (file: string): string =>
  `${MEDIA_BASE}${encodeURIComponent(file)}`;

export const graphicEntryKey = (folderId: string): string => `gfx:${folderId}`;

export const GRAPHIC_HIDDEN_HTML = '<div class="graphic-hidden"></div>';

export const followImage =
  (folder: GraphicFolder) =>
  (index: number, previous: ApiItem): number => {
    const id = previous.graphicMeta?.images[index]?.id;
    const at = id ? folder.images.findIndex((image) => image.id === id) : -1;
    return at >= 0 ? at : index;
  };

const escapeAttr = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function graphicHtml(
  image: GraphicImage,
  fadeMs: number,
  kind: GraphicTransition,
  next?: GraphicImage,
): string {
  const nextAttr =
    next && next.file !== image.file && !isVideoImage(next)
      ? ` data-next="${escapeAttr(next.file)}"`
      : "";
  const kindAttr =
    kind === "dip" || kind === "blur" ? ` data-transition="${kind}"` : "";
  const src = escapeAttr(image.file);
  const style = `--zoom: ${clampZoom(image.zoom)}`;
  const media = isVideoImage(image)
    ? `<video data-src="${src}" muted playsinline preload="auto" style="${style}"></video>`
    : `<img data-src="${src}" alt="" style="${style}">`;
  return `<div class="graphic" data-fade="${Math.max(0, Math.round(fadeMs))}"${kindAttr}${nextAttr}>${media}</div>`;
}

export function graphicFolderToApiItem(folder: GraphicFolder): ApiItem {
  const fade = fadeMsOf(folder);
  const count = folder.images.length;
  const entries: SectionEntry[] = folder.images.map((image, i) => {
    const label = image.name || String(i + 1);
    return {
      order: i + 1,
      type: "verse",
      number: i + 1,
      lines: [label],
      slides: [[label]],
      html: graphicHtml(
        image,
        fade,
        folder.transition,
        count > 1 ? folder.images[(i + 1) % count] : undefined,
      ),
    };
  });
  const { sections, slides } = buildSectionsAndSlides(entries);

  return {
    id: graphicEntryKey(folder.id),
    number: null,
    title: folder.name.trim(),
    key: null,
    sequence: "",
    source: "custom",
    bookName: "",
    secondaryIsTranslation: false,
    translationLabel: TRANSLATION_LABEL_DEFAULT,
    sections,
    slides,
    fullText: folder.images.map((image) => image.name).join("\n"),
    searchIndex: "",
    isGraphic: true,
    graphicMeta: {
      folderId: folder.id,
      transition: folder.transition,
      transitionMs: fade,
      autoplay: folder.autoplay,
      intervalSec: folder.intervalSec,
      images: folder.images,
    },
  };
}

export const newGraphicFolder = (name: string): GraphicFolder => ({
  id: newOwnId(),
  name,
  images: [],
  transition: "dissolve",
  transitionMs: DEFAULT_TRANSITION_MS,
  autoplay: false,
  intervalSec: DEFAULT_INTERVAL_SEC,
  updatedAt: Date.now(),
});

export function uniqueFolderName(base: string, taken: string[]): string {
  const names = new Set(taken.map((name) => name.trim()));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function moveGraphicFolder(
  folders: GraphicFolder[],
  fromId: string,
  toId: string,
): GraphicFolder[] {
  const from = folders.findIndex((folder) => folder.id === fromId);
  const to = folders.findIndex((folder) => folder.id === toId);
  if (from === -1 || to === -1 || from === to) return folders;
  const next = [...folders];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function moveImage(
  images: GraphicImage[],
  fromId: string,
  toId: string,
): GraphicImage[] {
  const from = images.findIndex((image) => image.id === fromId);
  const to = images.findIndex((image) => image.id === toId);
  if (from === -1 || to === -1 || from === to) return images;
  const next = [...images];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export const folderFiles = (folder: GraphicFolder): string[] =>
  folder.images.flatMap((image) => [image.file, image.thumb]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object";

const positive = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

function readImage(value: unknown): GraphicImage | null {
  if (!isRecord(value)) return null;
  const { file, thumb } = value;
  if (typeof file !== "string" || !FILE_NAME.test(file)) return null;
  if (typeof thumb !== "string" || !FILE_NAME.test(thumb)) return null;
  return {
    id: typeof value.id === "string" && value.id ? value.id : newOwnId(),
    file,
    thumb,
    width: positive(value.width),
    height: positive(value.height),
    zoom: clampZoom(typeof value.zoom === "number" ? value.zoom : MIN_ZOOM),
    name: typeof value.name === "string" ? value.name : "",
    ...(isVideoFile(file) ? { duration: positive(value.duration) } : {}),
  };
}

function readFolder(value: unknown): GraphicFolder | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id) {
    return null;
  }
  const images = Array.isArray(value.images)
    ? value.images
        .map(readImage)
        .filter((image): image is GraphicImage => image !== null)
    : [];
  return {
    id: value.id,
    name: typeof value.name === "string" ? value.name : "",
    images,
    transition: isTransition(value.transition) ? value.transition : "dissolve",
    transitionMs: clampTransitionMs(
      typeof value.transitionMs === "number"
        ? value.transitionMs
        : DEFAULT_TRANSITION_MS,
    ),
    autoplay: value.autoplay === true,
    intervalSec: clampIntervalSec(
      typeof value.intervalSec === "number"
        ? value.intervalSec
        : DEFAULT_INTERVAL_SEC,
    ),
    updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
  };
}

export function readGraphicFolders(library: unknown): GraphicFolder[] {
  if (!isRecord(library) || !Array.isArray(library.folders)) return [];
  const seen = new Set<string>();
  const folders: GraphicFolder[] = [];
  for (const value of library.folders) {
    const folder = readFolder(value);
    if (!folder || seen.has(folder.id)) continue;
    seen.add(folder.id);
    folders.push(folder);
  }
  return folders;
}
