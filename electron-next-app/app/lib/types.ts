import type { BibleKey } from "./bibleData";
import type {
  GraphicImage,
  GraphicsImportPayload,
  GraphicTransition,
  VideoExt,
  VideoImportStart,
} from "./graphics";
import type { LiveEvent, LiveStartSettings } from "./live";
import type { AnalysisOutcome, DocParagraph } from "./documentImport";
import type { InkBatch, InkCommand, InkMessage, InkOutputMessage, InkReply } from "./ink/model";
import type { InkScreenState } from "./ink/screen";
import type { VideoTransport } from "./videoTransport";
import type {
  RemoteAnswer,
  RemoteAsk,
  RemoteCommand,
  RemoteState,
} from "./remoteTypes";
import type {
  PodiumAppCommand,
  PodiumInkCommand,
  PodiumCommand,
  PodiumFeed,
  PodiumFound,
  PodiumFrontMessage,
  PodiumFrontSnapshot,
  PodiumPairRequest,
  PodiumPairResult,
  PodiumPermissions,
  PodiumSettings,
  PodiumStatus,
} from "./podium";

export interface DisplayInfo {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  primary: boolean;
  isCurrent: boolean;
}

export interface ProjectorStatus {
  state: "off" | "on" | "waiting";
  displayId: number | null;
  name: string;
  lostAt: number;
}

export interface Screens {
  displays: DisplayInfo[];
  projectors: Record<"out1" | "out2", ProjectorStatus>;
}

export interface MessageTitleTranslator {
  translator: number;
  title: string;
}
export interface MessageTitlesEntry {
  date: string;
  titles: MessageTitleTranslator[];
}
export interface MessageChunk {
  pnum: number;
  text: string;
  continues?: boolean;
}

export interface MessageTextEntry {
  title: string;
  location: string;
  chunks: MessageChunk[];
}

export interface OrgRecord {
  orgId: string;
  name: string;
  role: "admin" | "org";
  createdAt: string;
  revokedAt: string | null;
}

export interface AdminResult<T> {
  ok: boolean;
  status?: number;
  error?: string;
  data?: T;
}

export interface WhoamiResult {
  ok: boolean;
  status?: number;
  offline?: boolean;
  identity?: { role: "admin" | "org"; orgId: string; name: string };
}

export type BoxMode = "padding" | "size";

export type BoxAlign = "start" | "center" | "end";

export type NetGroup = "songs" | "bible" | "messages";

export interface OverlayConfig {
  edgeFade: number;
  boxModeX: BoxMode;
  boxModeY: BoxMode;
  boxAlignX: BoxAlign;
  boxAlignY: BoxAlign;
  boxPadX: number;
  boxPadY: number;
  boxWidth: number;
  boxHeight: number;
  boxScale: number;
  boxRadius: number;
  boxAlpha: number;
  boxOffsetX: number;
  boxOffsetY: number;
  fadeMs: number;
  bibleScale: number;
  messageScale: number;
  tightLabels: boolean;
  labelDivider: boolean;
  labelScale: number;
}

export interface OutputStyle {
  dividerWidth: number;
}

export interface NetAddress {
  address: string;
  name: string;
}

export interface NetStatus {
  running: boolean;
  port: number | null;
  addresses: NetAddress[];
  error?: string;
}

export interface RemoteStatus extends NetStatus {
  path: string;
  clients: number;
}

export type UpdateStatus =
  | "unsupported"
  | "idle"
  | "checking"
  | "latest"
  | "downloading"
  | "ready"
  | "error";

export interface UpdateState {
  status: UpdateStatus;
  version: string | null;
  percent: number | null;
  error: string | null;
}

export interface CloudManifestEntry {
  hash: string;
  size: number;
}
export interface CloudManifest {
  version: string;
  generatedAt: string;
  files: Record<string, CloudManifestEntry>;
}

declare global {
  interface Window {
    api?: {
      ping: () => string;
      setLanguage: (lang: string) => void;
      popupMenu: (
        items: { id: string; label: string; enabled?: boolean }[],
      ) => Promise<string | null>;
      writeClipboard: (text: string) => Promise<void>;
      getScreens: () => Promise<Screens>;
      onScreens: (cb: (screens: Screens) => void) => () => void;
      openHdmi: (displayId: number) => Promise<void>;
      updateHdmi: (html: string) => void;
      closeHdmi: () => void;
      setHdmiBlackout: (active: boolean) => void;
      openHdmi2: (displayId: number) => Promise<void>;
      updateHdmi2: (html: string) => void;
      closeHdmi2: () => void;
      setHdmi2Blackout: (active: boolean) => void;
      setHdmi2Config: (config: { bg: string }) => void;
      setHdmiMedia: (variant: 1 | 2, media: VideoTransport | null) => void;
      netStart: (id: string) => Promise<NetStatus>;
      netStop: (id: string) => Promise<NetStatus>;
      netStatus: (id: string) => Promise<NetStatus>;
      netUpdate: (id: string, html: string) => void;
      netBlackout: (id: string, active: boolean) => void;
      netConfig: (id: string, config: Partial<OverlayConfig>) => void;
      netMedia: (id: string, media: VideoTransport | null) => void;
      setOutputStyle: (style: Partial<OutputStyle>) => void;
      remoteStart: () => Promise<RemoteStatus>;
      remoteStop: () => Promise<RemoteStatus>;
      remoteStatus: () => Promise<RemoteStatus>;
      remoteState: (state: RemoteState) => void;
      onRemoteCmd: (cb: (cmd: RemoteCommand) => void) => () => void;
      livePrepare: () => Promise<boolean>;
      liveStart: (settings: LiveStartSettings) => Promise<boolean>;
      liveStop: () => Promise<boolean>;
      liveAudio: (chunk: ArrayBuffer) => void;
      liveBible: (key: string) => void;
      liveClear: () => void;
      checkInternet: () => Promise<boolean>;
      analyseDocument: (paragraphs: DocParagraph[]) => Promise<AnalysisOutcome>;
      onLiveEvent: (cb: (event: LiveEvent) => void) => () => void;
      onRemoteAsk: (cb: (ask: RemoteAsk) => void) => () => void;
      remoteAnswer: (id: number, payload: RemoteAnswer | null) => void;
      podiumFeed: (feed: PodiumFeed) => void;
      onPodiumCmd: (
        cb: (cmd: PodiumAppCommand | PodiumInkCommand) => void,
      ) => () => void;
      podiumInkCommand: (command: InkCommand) => void;
      inkState: (state: InkScreenState) => void;
      inkPreview: (id: string) => Promise<InkMessage[]>;
      onInk: (cb: (payload: InkOutputMessage) => void) => () => void;
      onPodiumPairRequest: (
        cb: (request: PodiumPairRequest) => void,
      ) => () => void;
      onPodiumPairClose: (cb: (request: { id: number }) => void) => () => void;
      podiumPairAnswer: (id: number, ok: boolean) => void;
      onPodiumStatus: (cb: (status: PodiumStatus) => void) => () => void;
      podiumSettings: () => Promise<PodiumSettings | null>;
      podiumSetEnabled: (enabled: boolean) => Promise<PodiumSettings | null>;
      podiumSetPermissions: (
        permissions: Partial<PodiumPermissions>,
      ) => Promise<PodiumSettings | null>;
      podiumSetLocked: (locked: boolean) => Promise<PodiumSettings | null>;
      podiumRemoveDevice: (id: string) => Promise<PodiumSettings | null>;
      podiumBecome: () => Promise<boolean>;
      podiumRole: () => Promise<"main" | "podium">;
      podiumSetFullscreen: (on: boolean) => Promise<boolean>;
      podiumFrontCurrent: () => Promise<PodiumFrontSnapshot>;
      onPodiumFront: (cb: (message: PodiumFrontMessage) => void) => () => void;
      podiumFrontSend: (cmd: PodiumCommand) => Promise<boolean>;
      onPodiumFrontInk: (cb: (command: InkCommand) => void) => () => void;
      podiumFrontInk: (batch: InkBatch) => Promise<InkReply>;
      podiumLinkFind: () => Promise<PodiumFound[]>;
      podiumLinkPair: (
        where: string | { address: string; port: number },
      ) => Promise<PodiumPairResult>;
      podiumLinkCancel: () => Promise<boolean>;
      podiumLinkForget: () => Promise<boolean>;
      podiumExit: () => Promise<boolean>;
      setHdmiConfig: (
        variant: 1 | 2,
        config: {
          fadeMs?: number;
          bibleScale?: number;
          messageScale?: number;
          tightLabels?: boolean;
          labelDivider?: boolean;
          labelScale?: number;
          bg?: string;
          boxed?: boolean;
          boxScale?: number;
          boxAlignX?: BoxAlign;
          boxAlignY?: BoxAlign;
          boxOffsetX?: number;
          boxOffsetY?: number;
        },
      ) => void;
      platform: string;
      setTitleBarTheme: (theme: "dark" | "light") => void;
      onFullscreen: (cb: (fullscreen: boolean) => void) => () => void;
      getAppVersion: () => Promise<string>;
      updateGetState: () => Promise<UpdateState>;
      updateCheck: () => Promise<UpdateState>;
      updateInstall: () => Promise<boolean>;
      onUpdateState: (cb: (state: UpdateState) => void) => () => void;
      readSongBook: (book: SongBookKey) => Promise<Songbook | null>;
      writeSongBook: (
        book: SongBookKey,
        data: Songbook,
      ) => Promise<WriteResult>;
      changeSong: (
        book: SongBookKey,
        name: string,
        change: SongChange,
      ) => Promise<WriteResult>;
      graphicsLoad: () => Promise<{
        ok: boolean;
        library?: unknown;
        error?: string;
      }>;
      graphicsSave: (library: unknown) => Promise<boolean>;
      graphicsImport: (
        payload: GraphicsImportPayload,
      ) => Promise<{ file: string; thumb: string } | null>;
      graphicsCollect: (release: string[]) => Promise<number>;
      graphicsVideoBegin: (payload: {
        ext: VideoExt;
        size: number;
      }) => Promise<VideoImportStart>;
      graphicsVideoChunk: (token: string, data: Uint8Array) => Promise<boolean>;
      graphicsVideoFinish: (
        token: string,
        thumb: Uint8Array,
      ) => Promise<{ file: string; thumb: string } | null>;
      graphicsVideoAbort: (token: string) => Promise<boolean>;
      getWriteToken: () => Promise<string | null>;
      setWriteToken: (token: string) => Promise<boolean>;
      readBible: (bible: BibleKey) => Promise<string | null>;
      readMessageTitles: () => Promise<MessageTitlesEntry[] | null>;
      readMessageText: (dateKey: string) => Promise<MessageTextEntry | null>;
      listMessageKeys: () => Promise<string[]>;
      dataLocalMode: () => Promise<boolean>;
      dataCacheDir: () => Promise<string>;
      dataHasLocal: () => Promise<boolean>;
      dataReadLocal: (relPath: string) => Promise<string | null>;
      dataWriteLocal: (relPath: string, contents: string) => Promise<boolean>;
      dataFetchCloud: (relPath: string) => Promise<string | null>;
      dataFetchManifest: () => Promise<string | null>;
      dataFetchCatalog: () => Promise<string | null>;
      dataHasFiles: (relPaths: string[]) => Promise<boolean[]>;
      authWhoami: (token?: string) => Promise<WhoamiResult>;
      adminListOrgs: () => Promise<AdminResult<{ orgs: OrgRecord[] }>>;
      adminCreateOrg: (
        name: string,
        role?: "admin" | "org",
      ) => Promise<AdminResult<{ org: OrgRecord; token: string }>>;
      adminPatchOrg: (
        orgId: string,
        patch: { name?: string; revoked?: boolean },
      ) => Promise<AdminResult<{ org: OrgRecord }>>;
      adminRotateToken: (
        orgId: string,
      ) => Promise<AdminResult<{ org: OrgRecord; token: string }>>;
      adminPatchCatalog: (catalog: unknown) => Promise<AdminResult<unknown>>;
      pickJsonFile: () => Promise<{ name: string; contents: string } | null>;
      dataClearLocal: () => Promise<boolean>;
      exportData: (
        categories: string[],
        customSongsJson?: string,
      ) => Promise<{
        ok?: boolean;
        canceled?: boolean;
        path?: string;
        files?: number;
        error?: string;
      }>;
    };
  }
}

export type SongBookKey =
  "newSong" | "newSongPlGb" | "pielgrzym" | "roboczy" | "children";

export type SongSource = SongBookKey | "custom";

export interface WriteResult {
  localOk: boolean;
  cloudOk: boolean | null;
  refused?: boolean;
  conflict?: boolean;
  book?: Songbook;
}

export interface SongChange {
  id: string;
  song: SongEntry | null;
  expected: SongEntry | null;
}

export type SectionType = "verse" | "chorus" | "bridge" | "ending";

export interface SectionEntry {
  order: number;
  type: SectionType;
  number: number;
  lines: string[];
  slides: string[][];
  html?: string;
  paragraphStarts?: number[];
  slidesLocked?: true;
  isTranslation?: boolean;
}

export interface LangBlock {
  isTranslation: boolean;
  translationLabel?: string;
  sections: SectionEntry[];
}

export interface SongEntry {
  id: string;
  number: number | null;
  key: string | null;
  title: string;
  sequence: string;
  text: LangBlock[];
}

export interface Songbook {
  name: string;
  songs: SongEntry[];
}

export interface BibleMeta {
  bookName: string;
  chapter: number;
  bibleName: string;
  bibleKey: BibleKey;
  bookFlatIdx: number;
}

export interface MessageMeta {
  dateKey: string;
  title: string;
  location: string;
  pnums: number[];
  lastPnums?: number[];
  chunkStarts?: number[];
}

export interface OwnMeta {
  id: string;
}

export interface TextMeta {
  fontSize: number;
}

export interface GraphicMeta {
  folderId: string;
  transition: GraphicTransition;
  transitionMs: number;
  autoplay: boolean;
  intervalSec: number;
  images: GraphicImage[];
}

export interface SlideText {
  primary: string[];
  secondary?: string[];
  isTranslation?: boolean;
  html?: string;
}

export interface Slide extends SlideText {
  sectionIndex: number;
}

export interface Section extends SlideText {
  type: SectionType;
  number: number;
  paragraphStarts?: number[];
  slideStart: number;
  slideCount: number;
  secondaryIsTranslation?: boolean;
}

export interface EditorSlide {
  id: string;
  lines: string;
  altLines: string;
}

export interface ApiItem {
  id: string;
  number: number | null;
  title: string;
  key: string | null;
  sequence: string;
  source: SongSource;
  bookName: string;
  secondaryIsTranslation: boolean;
  translationLabel: string;
  customTranslationLabel?: string;
  sections: Section[];
  slides: Slide[];
  searchIndex: string;
  fullText: string;
  isBible?: boolean;
  bibleMeta?: BibleMeta;
  isMessage?: boolean;
  messageMeta?: MessageMeta;
  isText?: boolean;
  textMeta?: TextMeta;
  ownMeta?: OwnMeta;
  isGraphic?: boolean;
  graphicMeta?: GraphicMeta;
}

export interface EditorSection {
  id: string;
  type: SectionType;
  number: number;
  lines: string;
  altLines: string;
  showAlt: boolean;
  isTranslation: boolean;
  slides: EditorSlide[];
  slidesLocked: boolean;
}

export interface SectionListItem {
  label: string;
  previewPrimary: string;
  previewPrimary2: string;
  previewSecondary: string;
  fullText: string;
  html?: string;
  paragraphStarts?: number[];
}
