"use client";

import { Allotment } from "allotment";
import "allotment/dist/style.css";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { getMessageText } from "./lib/messageIndex";
import {
  messageChunkText,
  messageParagraphStarts,
  messageSlideHtml,
  messageSlides,
  sectionOfChunk,
  sectionOfParagraph,
} from "./lib/messageSlides";

import type {
  ApiItem,
  NetStatus,
  RemoteStatus,
  SongBookKey,
  SongEntry,
  SongSource,
} from "./lib/types";
import { LS_KEYS, TRANSLATION_LABEL_DEFAULT } from "./lib/constants";
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_TRANSLATION_LABELS,
  translationLabelOverride,
  type FooterConfig,
  type TranslationLabelConfig,
} from "./lib/footerConfig";
import {
  ALL_SONGBOOK_KEYS,
  EMPTY_SELECTION,
  newlyOffered,
  normalizeSelection,
  parseCatalog,
  type Catalog,
  type ContentSelection,
  type Identity,
} from "./lib/access";
import {
  getCachedTitles,
  isMessageChunkIndexReady,
  prebuildMessageChunkIndex,
} from "./lib/messageIndex";
import { prebuildBibleVerseIndexes } from "./lib/bibleIndex";
import {
  DEFAULT_SEQUENCE_MARKS,
  buildOutputHtml,
  readSequenceMarks,
  withFitPeers,
  type SequenceMarks,
} from "./lib/hdmiHtml";
import { planFor } from "./lib/outputPlan";
import {
  DEFAULT_OUTPUT_CONFIG,
  outputSettingsFor,
  readOutputConfig,
  withWholeSongSections,
  type OutputConfig,
} from "./lib/outputConfig";
import {
  DEFAULT_OUTPUTS,
  OUTPUT_IDS,
  outputName,
  readOutputs,
  type OutputId,
  type OutputsConfig,
} from "./lib/outputs";
import {
  displayGroupFor,
  migrateProfiles,
  type DisplayGroup,
} from "./lib/outputProfiles";
import { buildSongFromEditor, songToEditorSections } from "./lib/songSerialize";
import { toApiItem, SONGBOOK_NAMES } from "./lib/songAdapter";
import { readSongs, readStoredSongs } from "./lib/songRead";
import { splitVerseIntoParts } from "./lib/bibleSlides";
import {
  BIBLE_KEYS,
  BIBLE_LABELS,
  getBookByFlatIndex,
  getBookName,
  stripBookAlias,
  type BibleKey,
} from "./lib/bibleData";
import {
  copyFolderEntries,
  entryFor,
  entryKeyFor,
  entryRowId,
  insertFolderAfter,
  isInFolder,
  newFolder,
  pickKeyFor,
  placeEntry,
  sectionInItem,
  readSelectedEntries,
  readSelectedFolders,
  songEntryKey,
  type BibleChapterRef,
  type SelectedEntry,
  type SelectedFolder,
} from "./lib/selection";
import { buildSectionsAndSlides } from "./lib/songSchema";

import { usePersistedState } from "./hooks/usePersistedState";
import { findLostScreens } from "./lib/displays";
import { useI18n } from "./lib/i18n/context";
import {
  recallOpened,
  rememberOpened,
  TAB_KIND,
  useLibraryState,
} from "./lib/libraryState";
import { watchSystemTheme } from "./lib/theme";
import { useSongPlayer } from "./hooks/useSongPlayer";
import { useRemoteControl } from "./hooks/useRemoteControl";
import DrawingPanel from "./components/DrawingPanel";
import { useDrawingOutput } from "./hooks/useDrawingOutput";
import { inkScreenState } from "./lib/ink/screen";
import { usePodiumFeed } from "./hooks/usePodiumFeed";
import { usePodiumStatus } from "./hooks/usePodiumStatus";
import { useLiveListening } from "./hooks/useLiveListening";
import LivePanel from "./components/LivePanel";
import { type LiveSuggestion, liveTone, type SuggestionMark } from "./lib/live";
import { liveBlinks, shownBlinks, trackBlinks } from "./lib/liveBlink";
import { useInternet } from "./hooks/useInternet";
import type { LibrarySource } from "./lib/remoteLibrary";
import { useHdmiSync } from "./hooks/useHdmiSync";
import { closeProjector, useProjectors } from "./hooks/useProjectors";
import { useDelayedOutput, type OutputFrame } from "./hooks/useDelayedOutput";
import { useSongbooks } from "./hooks/useSongbooks";
import { useBibles } from "./hooks/useBibles";

import ActionBar from "./components/ActionBar";
import ContentPicker from "./components/ContentPicker";
import Icon from "./components/Icon";
import DataSyncNotice from "./components/DataSyncNotice";
import WarningNotice from "./components/WarningNotice";
import ErrorBoundary from "./components/ErrorBoundary";
import { AppCrash, PanelBoundary } from "./components/CrashNotice";
import SelectionHeader from "./components/SelectionHeader";
import TokenGate from "./components/TokenGate";
import Library from "./components/Library";
import TopBar from "./components/TopBar";
import GuideDialog from "./components/GuideDialog";
import { markGuideDone, needsGuide, readSongParts } from "./lib/firstRun";
import LoadingScreen from "./components/LoadingScreen";
import SelectedPanel from "./components/SelectedPanel";
import DocumentImportDialog, {
  type DocumentImportState,
} from "./components/DocumentImportDialog";
import {
  ImportError,
  importDocument,
  importFailure,
} from "./lib/documentImport";
import {
  bibleQuoteMark,
  messageQuoteMark,
  type QuoteMark,
} from "./lib/quoteMark";
import SongbooksTree from "./components/SongbooksTree";
import OutputPreview from "./components/OutputPreview";
import SectionsList from "./components/SectionsList";
import ParallelBibleList, {
  type ParallelColumn,
} from "./components/ParallelBibleList";
import SettingsModal, { type SettingsTab } from "./components/SettingsModal";
import PodiumPairPrompt from "./components/PodiumPairPrompt";
import OwnBrowser from "./components/OwnBrowser";
import OwnEditor from "./components/OwnEditor";
import OwnTextEditor from "./components/OwnTextEditor";
import {
  moveOwnItem,
  newOwnItem,
  ownEntryKey,
  ownItemToApiItem,
  readOwnItems,
  type OwnItem,
  type OwnKind,
} from "./lib/ownItems";
import { copyActiveRow } from "./lib/copyActiveRow";
import SongChunks from "./components/SongChunks";
import TextSlides from "./components/TextSlides";
import GraphicsBrowser from "./components/GraphicsBrowser";
import GraphicsEditor, {
  type IncomingFiles,
} from "./components/GraphicsEditor";
import GraphicSlides from "./components/GraphicSlides";
import { useGraphicsLibrary } from "./hooks/useGraphicsLibrary";
import { useSlideshow } from "./hooks/useSlideshow";
import { useVideoAudio } from "./hooks/useVideoAudio";
import { transportEnded, VideoTransportStore } from "./lib/videoTransport";
import {
  followImage,
  isVideoImage,
  GRAPHIC_HIDDEN_HTML,
  graphicEntryKey,
  graphicFolderToApiItem,
  moveGraphicFolder,
  newGraphicFolder,
  uniqueFolderName,
  type GraphicFolder,
} from "./lib/graphics";
import { hasDraggedFiles } from "./lib/graphicsImport";
import SongEditor, {
  type EditorState,
  type TargetBook,
} from "./components/SongEditor";

const isCopyKey = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) &&
  !e.altKey &&
  !e.shiftKey &&
  e.key.toLowerCase() === "c";

const TRANSPORT_KEYS = new Set([
  " ",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "x",
  "X",
]);

const LEGACY_PREVIEW_KEYS: Record<string, OutputId> = {
  local: "out1",
  stream: "out2",
  network: "out2",
};

const readVisiblePreviews = (raw: string | null): OutputId[] => {
  if (raw === null) return [...OUTPUT_IDS];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...OUTPUT_IDS];
    const wanted = new Set(
      parsed.map((k: string) => LEGACY_PREVIEW_KEYS[k] ?? k),
    );
    const visible = OUTPUT_IDS.filter((id) => wanted.has(id));
    return visible.length > 0 ? visible : [...OUTPUT_IDS];
  } catch {
    return [...OUTPUT_IDS];
  }
};

const callNet = async (
  method: "netStart" | "netStop" | "netStatus",
  id: OutputId,
): Promise<NetStatus | null> => {
  try {
    return (await window.api?.[method]?.(id)) ?? null;
  } catch (err) {
    console.error(`Network output ${id}: ${method} failed`, err);
    return null;
  }
};

const DAMAGED_NAMES_SHOWN = 3;

const DEFAULT_PARALLEL_PAIR: [BibleKey, BibleKey] = ["gdanska", "warszawska"];

const readPaneSizes = (key: string, count: number): number[] | undefined => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const v = JSON.parse(raw);
    return Array.isArray(v) &&
      v.length === count &&
      v.every((n) => typeof n === "number" && n >= 0)
      ? v
      : undefined;
  } catch {
    return undefined;
  }
};

const savePaneSizes = (key: string) => (sizes: number[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(sizes));
  } catch (err) {
    console.error(`Failed to persist ${key}`, err);
  }
};

interface EditorContext {
  initial?: EditorState;
  editing?: { source: SongSource; id: string };
  lockTargetBook?: boolean;
}

interface HomeContentProps {
  identity: Identity | null;
  selection: ContentSelection;
  onChangeSelection: (selection: ContentSelection) => void;
  syncIssues: SyncResult | null;
  onDismissSyncIssues: () => void;
}

function HomeContent({
  identity,
  selection,
  onChangeSelection,
  syncIssues,
  onDismissSyncIssues,
}: HomeContentProps) {
  const { t } = useI18n();
  const [selectedItems, setSelectedItems] = usePersistedState<SelectedEntry[]>(
    LS_KEYS.selectedItems,
    [],
    readSelectedEntries,
  );
  const [selectedFolders, setSelectedFolders] = usePersistedState<
    SelectedFolder[]
  >(LS_KEYS.selectedFolders, [], readSelectedFolders);
  const targetFolderId = selectedFolders.find((folder) => folder.open)?.id;
  const selectedKeys = useMemo(
    () =>
      new Set(
        selectedItems
          .filter((entry) => isInFolder(entry, targetFolderId))
          .map((entry) => entry.key),
      ),
    [selectedItems, targetFolderId],
  );
  const [customSongEntries, setCustomSongEntries] = usePersistedState<
    SongEntry[]
  >(LS_KEYS.customSongs, [], readStoredSongs);
  const readableCustom = useMemo(
    () => readSongs(customSongEntries),
    [customSongEntries],
  );
  const customSongs = useMemo(
    () => readableCustom.songs.map((s) => toApiItem(s, "custom", "")),
    [readableCustom],
  );
  const [ownItems, setOwnItems] = usePersistedState<OwnItem[]>(
    LS_KEYS.ownItems,
    [],
    readOwnItems,
  );
  const [ownReturn, setOwnReturn] = useState<{
    ownId: string;
    stepIndex: number;
    sermon: ApiItem;
  } | null>(null);
  const [ownEditor, setOwnEditor] = useState<{
    item: OwnItem;
    isNew: boolean;
  } | null>(null);
  const graphics = useGraphicsLibrary();
  const [graphicsEditor, setGraphicsEditor] = useState<{
    folder: GraphicFolder;
    isNew: boolean;
    incoming: IncomingFiles | null;
  } | null>(null);
  const incomingSeq = useRef(0);
  const {
    dataByBook,
    bookNames,
    unreadableSongs,
    findSongById,
    upsertSong,
    deleteSongById,
    loaded: songbooksLoaded,
  } = useSongbooks();

  const { bibles, loaded: biblesLoaded } = useBibles();

  const [outputConfig, setOutputConfig] = usePersistedState<OutputConfig>(
    LS_KEYS.outputConfig,
    DEFAULT_OUTPUT_CONFIG,
    readOutputConfig,
  );
  const [songParts, setSongParts] = usePersistedState<boolean>(
    LS_KEYS.songParts,
    true,
    readSongParts,
  );
  const playConfig = useMemo(
    () => (songParts ? outputConfig : withWholeSongSections(outputConfig)),
    [songParts, outputConfig],
  );
  const [songFooter, setSongFooter] = usePersistedState<FooterConfig>(
    LS_KEYS.songFooter,
    DEFAULT_FOOTER_CONFIG,
  );
  const [translationLabels, setTranslationLabels] =
    usePersistedState<TranslationLabelConfig>(
      LS_KEYS.translationLabels,
      DEFAULT_TRANSLATION_LABELS,
    );
  const [outputs, setOutputs, outputsHydrated] =
    usePersistedState<OutputsConfig>(
      LS_KEYS.outputs,
      DEFAULT_OUTPUTS,
      readOutputs,
    );
  const [bibleParallel, setBibleParallel] = usePersistedState<boolean>(
    LS_KEYS.bibleParallel,
    false,
  );
  const [parallelPair, setParallelPair] = usePersistedState<
    [BibleKey, BibleKey]
  >(LS_KEYS.bibleParallelPair, DEFAULT_PARALLEL_PAIR);
  const [netWanted, setNetWanted, netWantedHydrated] = usePersistedState<
    Partial<Record<OutputId, boolean>>
  >(LS_KEYS.netWanted, {});
  const [visiblePreviews, setVisiblePreviews] = usePersistedState<OutputId[]>(
    LS_KEYS.visiblePreviews,
    [...OUTPUT_IDS],
    readVisiblePreviews,
  );
  const shownOutputs = OUTPUT_IDS.filter(
    (id) => outputs[id].enabled && visiblePreviews.includes(id),
  );
  const previewSlot = (id: OutputId) => {
    const index = shownOutputs.indexOf(id);
    const paired = shownOutputs.length > 1;
    return {
      className:
        index === -1
          ? "hidden"
          : `w-full max-w-[calc((100cqh-92px)*16/9)] ${
              paired ? "@min-[620px]:w-[calc(50%-0.25rem)]" : ""
            }`,
      style: { order: index === -1 ? OUTPUT_IDS.length : index },
    };
  };
  const [sequenceMarks, setSequenceMarks] = usePersistedState<SequenceMarks>(
    LS_KEYS.sequenceMarks,
    DEFAULT_SEQUENCE_MARKS,
    readSequenceMarks,
  );
  const [dividerWidth, setDividerWidth] = usePersistedState<number>(
    LS_KEYS.dividerWidth,
    3,
    (raw) => {
      const parsed = raw?.trim() ? Number(raw) : NaN;
      return Number.isFinite(parsed) ? parsed : 3;
    },
  );
  const [netStatus, setNetStatus] = useState<Record<OutputId, NetStatus | null>>(
    { out1: null, out2: null },
  );
  const [netBusy, setNetBusy] = useState(false);

  useEffect(() => migrateProfiles(), []);

  const player = useSongPlayer(playConfig);
  const { sectionLabel, positionText, activeSectionIndex } = player;

  const [editorContext, setEditorContext] = useState<EditorContext | null>(
    null,
  );
  const editorMode =
    editorContext !== null || ownEditor !== null || graphicsEditor !== null;

  const projectors = useProjectors();
  const out1Active = projectors.out1.active;
  const out2Active = projectors.out2.active;
  const lostScreens = findLostScreens(
    OUTPUT_IDS.map((id) => projectors[id].status),
  );
  const [dismissedLossAt, setDismissedLossAt] = useState(0);
  const showLostScreens = lostScreens.lastLossAt > dismissedLossAt;
  const [blackoutActive, setBlackoutActive] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | undefined>();
  const [remoteEnabled, setRemoteEnabled] = usePersistedState<boolean>(
    LS_KEYS.remoteEnabled,
    false,
    (raw) => raw === "true",
  );
  const [remoteStatus, setRemoteStatus] = useState<RemoteStatus | null>(null);
  const [contentPickerOpen, setContentPickerOpen] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  const [freshOffers, setFreshOffers] = useState<string[]>([]);

  const [damagedDismissed, setDamagedDismissed] = useState(false);
  const damagedSongs = [
    ...unreadableSongs,
    ...readableCustom.unreadable.map(
      (title) => `${title} (${t.common.mySongs})`,
    ),
  ];
  const showDamaged = damagedSongs.length > 0 && !damagedDismissed;

  useEffect(() => {
    if (!contentPickerOpen || catalog) return;
    (async () => {
      setCatalog(parseCatalog((await window.api?.dataFetchCatalog()) ?? null));
    })();
  }, [contentPickerOpen, catalog]);

  useEffect(() => {
    (async () => {
      const parsed = parseCatalog(
        (await window.api?.dataFetchCatalog()) ?? null,
      );
      if (!parsed) return;
      setCatalog(parsed);
      if (localStorage.getItem(LS_KEYS.seenCatalog) === parsed.version) return;
      const fresh = newlyOffered(parsed, selection, t.common.sermons);
      if (fresh.length > 0) setFreshOffers(fresh);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectionSummary = [
    ...selection.songbooks.map((key) => SONGBOOK_NAMES[key]),
    ...selection.bibles.map((key) => BIBLE_LABELS[key as BibleKey] ?? key),
    ...(selection.messages ? [t.common.sermonsLower] : []),
  ].join(", ");

  const dismissOffers = () => {
    if (catalog) localStorage.setItem(LS_KEYS.seenCatalog, catalog.version);
    setFreshOffers([]);
  };
  const [mainSizes] = useState(() => readPaneSizes(LS_KEYS.layoutMain, 3));
  const [leftSizes] = useState(() => readPaneSizes(LS_KEYS.layoutLeft, 2));
  const [rightSizes] = useState(() => readPaneSizes(LS_KEYS.layoutRight, 2));

  useEffect(() => watchSystemTheme(), []);

  useEffect(() => {
    window.api?.setOutputStyle?.({ dividerWidth });
  }, [dividerWidth]);

  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "local" | "error"
  >("idle");
  const [saveDetail, setSaveDetail] = useState<string | null>(null);
  const [songConflict, setSongConflict] = useState<"save" | "delete" | null>(
    null,
  );

  const canEditCloud = identity?.role === "admin";

  const toggleBlackout = () => setBlackoutActive((b) => !b);

  const drawingOutput = useDrawingOutput();
  const [drawingLive, setDrawingLive] = useState(false);
  const [choiceUnderDrawing, setChoiceUnderDrawing] = useState(player.liveChoice);
  if (choiceUnderDrawing !== player.liveChoice) {
    setChoiceUnderDrawing(player.liveChoice);
    setDrawingLive(false);
  }
  const toggleDrawing = () => {
    const show = !drawingLive || blackoutActive;
    if (show) setBlackoutActive(false);
    setDrawingLive(show);
  };
  const [drawingOpen, setDrawingOpen] = useState(false);
  const middleContent = `${player.liveChoice}|${player.openCount}|${editorMode}`;
  const [contentUnderPanel, setContentUnderPanel] = useState(middleContent);
  if (contentUnderPanel !== middleContent) {
    setContentUnderPanel(middleContent);
    setDrawingOpen(false);
  }

  useEffect(
    () =>
      window.api?.onPodiumCmd?.((cmd) => {
        if (cmd?.target !== "ink") return;
        setDrawingLive(cmd.action === "on");
        if (cmd.action === "on" && !editorMode) setDrawingOpen(true);
      }),
    [editorMode],
  );

  useEffect(() => {
    window.api?.inkState?.(inkScreenState(drawingLive, blackoutActive, outputs));
  }, [drawingLive, blackoutActive, outputs]);

  const liveGraphicId = player.liveSong?.isGraphic ? player.liveSong.id : null;
  const [pausedGraphicId, setPausedGraphicId] = useState<string | null>(null);
  if (pausedGraphicId !== null && pausedGraphicId !== liveGraphicId) {
    setPausedGraphicId(null);
  }
  const slideshowPaused =
    pausedGraphicId !== null && pausedGraphicId === liveGraphicId;

  const [videoStore] = useState(() => new VideoTransportStore());
  const video = useSyncExternalStore(
    videoStore.subscribe,
    videoStore.getSnapshot,
    videoStore.getSnapshot,
  );
  const liveGraphicMeta = player.liveSong?.isGraphic
    ? player.liveSong.graphicMeta
    : undefined;
  const liveStepImage = liveGraphicMeta?.images[player.liveStepAt];
  const liveVideo =
    liveStepImage && isVideoImage(liveStepImage) ? liveStepImage : null;
  const liveVideoKey =
    liveVideo && liveGraphicId ? `${liveGraphicId}|${liveVideo.id}` : "";
  const slideshowRunning =
    !!liveGraphicMeta &&
    liveGraphicMeta.autoplay &&
    liveGraphicMeta.images.length > 1 &&
    !slideshowPaused;

  useEffect(() => {
    videoStore.load(
      liveVideoKey,
      liveVideo?.file ?? "",
      liveVideo?.duration ?? 0,
      slideshowRunning,
    );
  }, [
    videoStore,
    liveVideoKey,
    liveVideo?.file,
    liveVideo?.duration,
    slideshowRunning,
  ]);

  useEffect(() => {
    videoStore.hold(blackoutActive || drawingLive);
  }, [videoStore, blackoutActive, drawingLive]);

  const setVideoPlaying = useCallback(
    (playing: boolean) => {
      videoStore.setPlaying(playing);
      if (playing) setDrawingLive(false);
    },
    [videoStore],
  );
  const toggleVideo = useCallback(() => {
    if (drawingLive) setVideoPlaying(true);
    else videoStore.toggle();
  }, [drawingLive, setVideoPlaying, videoStore]);

  useVideoAudio(video.transport);

  useSlideshow({
    live: player.liveSong,
    stepAt: player.liveStepAt,
    blackout: blackoutActive || drawingLive,
    paused: slideshowPaused,
    videoEnded: !!liveVideo && transportEnded(video),
    onAdvance: player.advanceLive,
  });

  const remoteLibrary = useMemo<LibrarySource>(() => {
    const bibleKey = (player.currentSong?.bibleMeta?.bibleKey ??
      selection.bibles[0] ??
      null) as BibleKey | null;
    return {
      songBooks: [
        ...selection.songbooks.map((key) => ({
          key,
          name: bookNames[key as SongBookKey] ?? key,
          songs: dataByBook[key as SongBookKey] ?? [],
        })),
        { key: "custom", name: t.common.mySongs, songs: customSongs },
      ],
      bible: bibleKey ? (bibles[bibleKey] ?? null) : null,
      bibleKey,
      bibleName: bibleKey ? (BIBLE_LABELS[bibleKey] ?? "") : "",
    };
  }, [
    selection.songbooks,
    selection.bibles,
    bookNames,
    dataByBook,
    customSongs,
    bibles,
    player.currentSong,
    t.common.mySongs,
  ]);

  useRemoteControl({
    player,
    config: playConfig,
    blackout: blackoutActive,
    onToggleBlackout: toggleBlackout,
    library: remoteLibrary,
    onOpenSong: (song, live) => {
      if (live) playItem(song);
      else player.sendFirstPart(song);
    },
    onOpenBible: (ref, verseIdx, live) => {
      showBibleChapter(ref, verseIdx, live);
      if (live) setBlackoutActive(false);
    },
    onOpenMessage: (dateKey, title, chunkIdx, live) => {
      void showMessage(dateKey, title, chunkIdx, live).then(() => {
        if (live) setBlackoutActive(false);
      });
    },
  });

  usePodiumFeed({
    player,
    config: playConfig,
    blackout: blackoutActive,
    video: liveVideoKey
      ? {
          id: liveVideoKey,
          view: video,
          setPlaying: setVideoPlaying,
        }
      : null,
  });
  const podiumStatus = usePodiumStatus();

  const [livePanelOpen, setLivePanelOpen] = usePersistedState<boolean>(
    LS_KEYS.livePanel,
    false,
    (raw) => raw === "true",
  );
  const liveBibleKey: BibleKey = bibles.gdanska || !bibles.warszawska ? "gdanska" : "warszawska";
  const live = useLiveListening(liveBibleKey);
  const liveOffline = useInternet(
    livePanelOpen,
    live.state === "reconnecting" || live.state === "error",
  );
  const prepareLive = live.prepare;

  useEffect(() => {
    if (livePanelOpen) prepareLive();
  }, [livePanelOpen, prepareLive]);

  const heardRows = useMemo(
    () => liveBlinks(selectedItems, live.suggestions),
    [selectedItems, live.suggestions],
  );
  const [blinkSource, setBlinkSource] = useState(heardRows);
  const [blinkRows, setBlinkRows] = useState(() => trackBlinks(new Map(), heardRows));
  if (blinkSource !== heardRows) {
    setBlinkSource(heardRows);
    setBlinkRows(trackBlinks(blinkRows, heardRows));
  }
  const blinks = useMemo(() => shownBlinks(blinkRows), [blinkRows]);

  const liveBookName = useCallback(
    (book: number) => stripBookAlias(getBookName(book, liveBibleKey)),
    [liveBibleKey],
  );

  const [openedMark, setOpenedMark] = useState<{ item: ApiItem; mark: SuggestionMark } | null>(
    null,
  );
  const suggestionMark =
    openedMark && openedMark.item === player.currentSong ? openedMark.mark : null;
  const [quoteMark, setQuoteMark] = useState<{ item: ApiItem; mark: QuoteMark } | null>(
    null,
  );
  const shownQuote =
    quoteMark && quoteMark.item === player.currentSong ? quoteMark.mark : null;

  const openLiveSuggestion = (item: LiveSuggestion) => {
    const tone = liveTone(item.via);
    if (item.kind === "sermon") {
      void showMessage(item.date, item.title, item.chunkIdx).then((opened) => {
        const section = opened?.messageMeta
          ? sectionOfChunk(opened.messageMeta, item.chunkIdx)
          : -1;
        setOpenedMark(
          opened && section >= 0 ? { item: opened, mark: { index: section, tone } } : null,
        );
      });
      return;
    }
    const current = player.currentSong?.bibleMeta?.bibleKey as BibleKey | undefined;
    const bibleKey = [liveBibleKey, current, ...(selection.bibles as BibleKey[])].find(
      (key): key is BibleKey => !!key && !!bibles[key],
    );
    if (!bibleKey) return;
    const opened = showBibleChapter(
      {
        bibleKey,
        bookFlatIdx: item.book,
        chapterIdx: item.chapter,
        bookName: stripBookAlias(getBookName(item.book, bibleKey)),
        bibleName: BIBLE_LABELS[bibleKey] ?? "",
      },
      item.verseIdx,
    );
    setOpenedMark(opened ? { item: opened, mark: { index: item.verseIdx, tone } } : null);
  };

  useEffect(() => {
    let dropped = false;
    void (async () => {
      const status = remoteEnabled
        ? await window.api?.remoteStart?.()
        : await window.api?.remoteStop?.();
      if (!dropped) setRemoteStatus(status ?? null);
    })();
    return () => {
      dropped = true;
    };
  }, [remoteEnabled]);

  useEffect(() => {
    if (!settingsOpen || !remoteEnabled) return;
    const timer = setInterval(async () => {
      setRemoteStatus((await window.api?.remoteStatus?.()) ?? null);
    }, 2000);
    return () => clearInterval(timer);
  }, [settingsOpen, remoteEnabled]);

  const playItem = (item: ApiItem) => {
    player.sendFirstPart(item);
    player.goToSection(0);
    setBlackoutActive(false);
  };

  const buildBibleItem = (ref: BibleChapterRef): ApiItem | null => {
    const { bibleKey, bookFlatIdx, chapterIdx, bookName, bibleName } = ref;
    const bible = bibles[bibleKey];
    const book = bible ? getBookByFlatIndex(bible, bookFlatIdx) : null;
    const rawVerses = (book?.book.Chapters ?? [])[chapterIdx]?.Verses;
    if (!rawVerses) return null;

    const chapter = chapterIdx + 1;
    const title = `${bookName} ${chapter}`;
    const entries = rawVerses.map((v, i) => {
      const lines = (v.Text || "").split("\n").filter((l) => l.trim() !== "");
      return {
        order: i + 1,
        type: "verse" as const,
        number: v.ID || i + 1,
        lines,
        slides: splitVerseIntoParts(v.Text || "").map((part) =>
          part.split("\n").filter((l) => l.trim() !== ""),
        ),
      };
    });
    const { sections, slides } = buildSectionsAndSlides(entries);
    const fullText = rawVerses
      .map((v, i) => `${v.ID || i + 1}. ${v.Text || ""}`)
      .join("\n\n");

    return {
      id: `bible:${bibleKey}:${bookName}:${chapter}`,
      number: null,
      title,
      key: null,
      sequence: "",
      source: "custom",
      bookName: bibleName,
      secondaryIsTranslation: false,
      translationLabel: TRANSLATION_LABEL_DEFAULT,
      sections,
      slides,
      fullText,
      searchIndex: "",
      isBible: true,
      bibleMeta: { bookName, chapter, bibleName, bibleKey, bookFlatIdx },
    };
  };

  const showBibleChapter = (
    ref: BibleChapterRef,
    autoSelectVerseIdx?: number,
    goLive = false,
  ) => {
    const item = buildBibleItem(ref);
    if (!item) return null;
    player.sendFirstPart(item);
    if (
      autoSelectVerseIdx !== undefined &&
      autoSelectVerseIdx >= 0 &&
      autoSelectVerseIdx < item.sections.length
    ) {
      player.goToSection(autoSelectVerseIdx, goLive);
    }
    return item;
  };

  const buildMessageItem = async (
    dateKey: string,
    title: string,
  ): Promise<ApiItem | null> => {
    const entry = await getMessageText(dateKey);
    if (!entry || entry.chunks.length === 0) return null;

    const groups = await messageSlides(entry.chunks);
    const withOrder = groups.map((group, i) => {
      const parts = group.map((index) => messageChunkText(entry.chunks, index));
      const text = parts.join("\n");
      return {
        order: i + 1,
        type: "verse" as const,
        number: i + 1,
        lines: [text],
        slides: [[text]],
        html: messageSlideHtml(parts),
        paragraphStarts: messageParagraphStarts(parts),
      };
    });
    const { sections, slides } = buildSectionsAndSlides(withOrder);
    const fullText = withOrder.map((v) => v.lines.join("\n")).join("\n\n");

    return {
      id: `msg:${dateKey}`,
      number: null,
      title,
      key: null,
      sequence: "",
      source: "custom",
      bookName: "",
      secondaryIsTranslation: false,
      translationLabel: TRANSLATION_LABEL_DEFAULT,
      sections,
      slides,
      fullText,
      searchIndex: "",
      isMessage: true,
      messageMeta: {
        dateKey,
        title: entry.title || title,
        location: entry.location || "",
        pnums: groups.map((group) => entry.chunks[group[0]].pnum),
        lastPnums: groups.map(
          (group) => entry.chunks[group[group.length - 1]].pnum,
        ),
        chunkStarts: groups.map((group) => group[0]),
      },
    };
  };

  const openSermonAtParagraph = async (
    dateKey: string,
    title: string,
    pnum: number,
  ) => {
    const item = await buildMessageItem(dateKey, title);
    if (!item) return;
    const chunkIdx = item.messageMeta
      ? sectionOfParagraph(item.messageMeta, pnum)
      : -1;
    const fromOwn = player.currentSong?.ownMeta;
    setOwnReturn(
      fromOwn
        ? { ownId: fromOwn.id, stepIndex: player.stepIndex, sermon: item }
        : null,
    );
    useLibraryState.getState().setTab("messages");
    player.sendFirstPart(item);
    if (chunkIdx >= 0) player.goToSection(chunkIdx, false);
  };

  const returnToOwn = () => {
    if (!ownReturn) return;
    const own = ownItems.find((item) => item.id === ownReturn.ownId);
    setOwnReturn(null);
    if (!own) return;
    const item = ownItemToApiItem(own);
    useLibraryState.getState().setTab("own");
    player.restoreOpened(
      item,
      Math.min(ownReturn.stepIndex, item.sections.length - 1),
    );
  };

  const showMessage = async (
    dateKey: string,
    title: string,
    chunkIdx?: number,
    goLive = false,
  ) => {
    const item = await buildMessageItem(dateKey, title);
    if (!item) return null;
    player.sendFirstPart(item);
    const section =
      chunkIdx !== undefined && item.messageMeta
        ? sectionOfChunk(item.messageMeta, chunkIdx)
        : -1;
    if (section >= 0 && section < item.sections.length) {
      player.goToSection(section, goLive);
    }
    return item;
  };

  const [docImport, setDocImport] = useState<DocumentImportState | null>(null);
  const docImportSeq = useRef(0);

  const startDocumentImport = async (file: File) => {
    const seq = ++docImportSeq.current;
    const current = () => docImportSeq.current === seq;
    setDocImport({ id: seq, file, phase: "loading" });
    const messages = new Map<string, Promise<ApiItem | null>>();
    try {
      const result = await importDocument(file, {
        bibleRef: (bible, book, chapterIdx) => {
          const bibleKey = [
            bible,
            bible === "warszawska" ? "gdanska" : "warszawska",
            ...selection.bibles,
          ].find((key): key is BibleKey => !!bibles[key as BibleKey]);
          return bibleKey
            ? {
                bibleKey,
                bookFlatIdx: book,
                chapterIdx,
                bookName: stripBookAlias(getBookName(book, bibleKey)),
                bibleName: BIBLE_LABELS[bibleKey] ?? "",
              }
            : null;
        },
        bibleItem: buildBibleItem,
        messageItem: (dateKey, title) => {
          const known = messages.get(dateKey);
          if (known) return known;
          const loading = buildMessageItem(dateKey, title);
          messages.set(dateKey, loading);
          return loading;
        },
        songs: [...Object.values(dataByBook).flat(), ...customSongs],
      });
      if (current()) setDocImport({ id: seq, file, phase: "ready", result });
    } catch (err) {
      if (!(err instanceof ImportError) || err.cause !== undefined) {
        console.error("Document import failed", err);
      }
      if (current()) {
        setDocImport({
          id: seq,
          file,
          phase: "error",
          reason: importFailure(err),
        });
      }
    }
  };

  const closeDocumentImport = () => {
    docImportSeq.current++;
    setDocImport(null);
  };

  const addImportedFolder = (name: string, entries: SelectedEntry[]) => {
    const folder = newFolder(name);
    setSelectedFolders((prev) => [
      ...prev.map((existing) => ({ ...existing, open: false })),
      folder,
    ]);
    setSelectedItems((prev) => [
      ...prev,
      ...entries.map((entry) => ({ ...entry, folderId: folder.id })),
    ]);
    closeDocumentImport();
  };

  const selectItem = (item: ApiItem, sectionIndex = -1) => {
    const entry = entryFor(item, player.stepIndex, sectionIndex);
    if (!entry || selectedKeys.has(entry.key)) return;
    setSelectedItems([
      ...selectedItems,
      targetFolderId ? { ...entry, folderId: targetFolderId } : entry,
    ]);
  };

  const itemForEntry = async (entry: SelectedEntry): Promise<ApiItem | null> => {
    if (entry.kind === "song") return entry.item;
    if (entry.kind === "bible") return buildBibleItem(entry);
    if (entry.kind === "message")
      return await buildMessageItem(entry.dateKey, entry.title);
    if (entry.kind === "graphic") {
      const folder = graphics.folders.find(
        (candidate) => candidate.id === entry.graphicFolderId,
      );
      return folder ? graphicFolderToApiItem(folder) : null;
    }
    const own = ownItems.find((item) => item.id === entry.ownId);
    return own ? ownItemToApiItem(own) : null;
  };

  const openOwnEditor = (item: OwnItem, isNew: boolean) => {
    setEditorContext(null);
    setGraphicsEditor(null);
    setOwnEditor({ item, isNew });
  };

  const createOwn = (kind: OwnKind) => openOwnEditor(newOwnItem(kind), true);

  const saveOwn = (item: OwnItem) => {
    const exists = ownItems.some((own) => own.id === item.id);
    setOwnItems(
      exists
        ? ownItems.map((own) => (own.id === item.id ? item : own))
        : [...ownItems, item],
    );
    const apiItem = ownItemToApiItem(item);
    const refreshed = entryFor(apiItem, -1);
    if (refreshed?.kind === "own") {
      setSelectedItems(
        selectedItems.map((entry) =>
          entry.key === refreshed.key
            ? {
                ...refreshed,
                stepIndex: entry.stepIndex,
                folderId: entry.folderId,
              }
            : entry,
        ),
      );
    }
    if (player.currentSong?.ownMeta?.id === item.id || !exists) {
      player.restoreOpened(
        apiItem,
        exists ? Math.min(player.stepIndex, apiItem.sections.length - 1) : -1,
      );
    }
    setOwnEditor(null);
  };

  const deleteOwn = (id: string) => {
    setOwnItems(ownItems.filter((own) => own.id !== id));
    setSelectedItems(
      selectedItems.filter((entry) => entry.key !== ownEntryKey(id)),
    );
    if (player.currentSong?.ownMeta?.id === id) player.clearSelection();
    if (ownEditor?.item.id === id) setOwnEditor(null);
  };

  const deleteAllOwn = () => {
    setOwnItems([]);
    setSelectedItems(selectedItems.filter((entry) => entry.kind !== "own"));
    if (player.currentSong?.ownMeta) player.clearSelection();
    setOwnEditor(null);
  };

  const openGraphicsEditor = (
    folder: GraphicFolder,
    isNew: boolean,
    files?: File[],
  ) => {
    const incoming =
      files && files.length > 0 ? { id: ++incomingSeq.current, files } : null;
    setEditorContext(null);
    setOwnEditor(null);
    setGraphicsEditor((prev) =>
      prev && prev.folder.id === folder.id
        ? { ...prev, incoming: incoming ?? prev.incoming }
        : { folder, isNew, incoming },
    );
  };

  const createGraphicFolder = (files?: File[]) => {
    if (graphicsEditor?.isNew) {
      openGraphicsEditor(graphicsEditor.folder, true, files);
      return;
    }
    const name = uniqueFolderName(
      t.graphics.defaultName,
      graphics.folders.map((folder) => folder.name),
    );
    openGraphicsEditor(newGraphicFolder(name), true, files);
  };

  const refreshGraphicRefs = (folder: GraphicFolder): ApiItem => {
    const item = graphicFolderToApiItem(folder);
    const refreshed = entryFor(item, -1);
    if (refreshed?.kind === "graphic") {
      setSelectedItems((prev) =>
        prev.map((entry) =>
          entry.key === refreshed.key
            ? {
                ...refreshed,
                stepIndex: entry.stepIndex,
                folderId: entry.folderId,
              }
            : entry,
        ),
      );
    }
    player.refreshItem(item, followImage(folder));
    return item;
  };

  const saveGraphicFolder = async (folder: GraphicFolder): Promise<boolean> => {
    const exists = graphics.folders.some((other) => other.id === folder.id);
    const saved = await graphics.update((prev) =>
      prev.some((other) => other.id === folder.id)
        ? prev.map((other) => (other.id === folder.id ? folder : other))
        : [...prev, folder],
    );
    if (!saved) {
      showSaveStatus("error", t.graphics.saveFailed);
      return false;
    }
    const item = refreshGraphicRefs(folder);
    if (!exists) player.restoreOpened(item, -1);
    setGraphicsEditor((prev) => (prev?.folder.id === folder.id ? null : prev));
    return true;
  };

  const deleteGraphicFolder = async (folder: GraphicFolder) => {
    const removed = await graphics.update((prev) =>
      prev.filter((other) => other.id !== folder.id),
    );
    if (!removed) {
      showSaveStatus("error", t.graphics.saveFailed);
      return;
    }
    const key = graphicEntryKey(folder.id);
    setSelectedItems((prev) => prev.filter((entry) => entry.key !== key));
    player.dropItem(key);
    setGraphicsEditor((prev) => (prev?.folder.id === folder.id ? null : prev));
  };

  const reorderGraphicFolders = async (fromId: string, toId: string) => {
    const saved = await graphics.update((prev) =>
      moveGraphicFolder(prev, fromId, toId),
    );
    if (!saved) showSaveStatus("error", t.graphics.saveFailed);
  };

  const quoteSeq = useRef(0);

  const markQuote = async (entry: SelectedEntry, item: ApiItem) => {
    const seq = ++quoteSeq.current;
    let mark: QuoteMark | null = null;
    if (entry.kind === "bible") mark = bibleQuoteMark(item, entry);
    if (entry.kind === "message" && entry.quote) {
      const text = await getMessageText(entry.dateKey);
      mark = text ? messageQuoteMark(item, text.chunks, entry.quote) : null;
    }
    if (seq === quoteSeq.current) setQuoteMark(mark ? { item, mark } : null);
  };

  const openEntry = async (entry: SelectedEntry, goLive: boolean) => {
    const item = await itemForEntry(entry);
    if (!item) return;
    void markQuote(entry, item);
    const section = sectionInItem(entry, item);
    if (section !== undefined && section >= 0 && section < item.sections.length) {
      player.sendFirstPart(item);
      player.goToSection(section, goLive);
      if (goLive) setBlackoutActive(false);
      return;
    }
    const wholeItem =
      entry.kind === "song" ||
      entry.kind === "graphic" ||
      (entry.kind === "own" && !entry.text);
    const stepIndex = wholeItem ? -1 : entry.stepIndex;
    if (!goLive) {
      player.restoreOpened(item, stepIndex);
      return;
    }
    player.sendFirstPart(item);
    player.goToStep(Math.max(0, stepIndex));
    setBlackoutActive(false);
  };

  const openEditorForNew = () => {
    setOwnEditor(null);
    setGraphicsEditor(null);
    setEditorContext({});
  };

  const openEditorForExisting = (item: ApiItem) => {
    const targetBook: TargetBook =
      item.source === "custom" ? "custom" : (item.source as SongBookKey);

    const song =
      item.source === "custom"
        ? readableCustom.songs.find((s) => s.id === item.id)
        : findSongById(item.source as SongBookKey, item.id);
    if (!song) return;

    setOwnEditor(null);
    setGraphicsEditor(null);
    setEditorContext({
      initial: {
        songName: song.title,
        songNumber: song.number,
        key: song.key,
        sections: songToEditorSections(song),
        targetBook,
        translationLabel: song.text[1]?.translationLabel ?? "",
      },
      editing: { source: item.source, id: item.id },
    });
  };

  const closeEditor = () => {
    setEditorContext(null);
    setSongConflict(null);
  };

  const closeEditors = () => {
    closeEditor();
    setOwnEditor(null);
    setGraphicsEditor(null);
  };

  const showSaveStatus = (
    status: "saving" | "saved" | "local" | "error",
    detail: string | null = null,
  ) => {
    setSaveStatus(status);
    setSaveDetail(detail);
    if (status === "saving") return;
    const ms = status === "saved" ? 2500 : status === "local" ? 4500 : 7000;
    setTimeout(() => {
      setSaveStatus("idle");
      setSaveDetail(null);
    }, ms);
  };

  const showSongConflict = (action: "save" | "delete") => {
    setSongConflict(action);
    showSaveStatus("error", t.songSave.notSaved);
  };

  const refreshSongRefs = (song: SongEntry, book: SongSource) => {
    const item = toApiItem(
      song,
      book,
      book === "custom" ? "" : bookNames[book as SongBookKey],
    );
    if (player.currentSong?.id === song.id) {
      player.sendFirstPart(item);
    }
    const key = songEntryKey(book, song.id);
    setSelectedItems((prev) =>
      prev.map((entry) =>
        entry.kind === "song" && entry.item.id === song.id
          ? { ...entry, key, item }
          : entry,
      ),
    );
  };

  const handleSave = async (state: EditorState) => {
    const editing = editorContext?.editing;
    const target = state.targetBook;
    if (target !== "custom" && !canEditCloud) {
      showSaveStatus("error", t.songSave.publishedAdminOnly);
      return;
    }
    const sourceBook = editing?.source;
    const isMove = !!editing && sourceBook !== target;
    if (isMove && sourceBook !== "custom" && !canEditCloud) {
      showSaveStatus("error", t.songSave.cannotMoveOutOfPublished);
      return;
    }

    const song = buildSongFromEditor({
      songName: state.songName,
      key: state.key,
      number: state.songNumber,
      sections: state.sections,
      translationLabel: state.translationLabel,
      existingId: editing?.id,
    });

    if (target === "custom") {
      const exists = customSongEntries.some((s) => s.id === song.id);
      setCustomSongEntries(
        exists
          ? customSongEntries.map((s) => (s.id === song.id ? song : s))
          : [...customSongEntries, song],
      );
      if (isMove && sourceBook !== "custom") {
        showSaveStatus("saving");
        try {
          const del = await deleteSongById(
            sourceBook as SongBookKey,
            editing!.id,
          );
          if (!del.localOk) {
            showSaveStatus("error", t.songSave.copiedButRemoveFailed);
          } else if (del.cloudOk === true) {
            showSaveStatus("saved", t.songSave.movedToMySongs);
          } else if (del.cloudOk === false) {
            showSaveStatus("error", t.songSave.movedLocallyCloudFailed);
          } else {
            showSaveStatus("local", t.songSave.movedToMySongsLocal);
          }
        } catch (err) {
          console.error("Move delete failed:", err);
          showSaveStatus("error", t.songSave.copiedButRemoveFailed);
        }
      }
      refreshSongRefs(song, "custom");
      closeEditor();
      return;
    }

    setSongConflict(null);
    showSaveStatus("saving");
    let result: Awaited<ReturnType<typeof upsertSong>>;
    try {
      result = await upsertSong(target, song);
    } catch (err) {
      console.error("Save failed:", err);
      showSaveStatus("error", t.songSave.saveFailed);
      return;
    }
    if (result.conflict) {
      showSongConflict("save");
      return;
    }
    if (!result.localOk) {
      showSaveStatus("error", t.songSave.saveRefused);
      return;
    }

    if (isMove) {
      const targetName = bookNames[target];
      if (sourceBook === "custom") {
        setCustomSongEntries(
          customSongEntries.filter((s) => s.id !== editing!.id),
        );
        if (result.cloudOk === true) {
          showSaveStatus("saved", t.songSave.movedTo(targetName));
        } else if (result.cloudOk === false) {
          showSaveStatus("error", t.songSave.movedToCloudFailed(targetName));
        } else {
          showSaveStatus("local", t.songSave.movedToLocalOnly(targetName));
        }
      } else {
        try {
          const del = await deleteSongById(
            sourceBook as SongBookKey,
            editing!.id,
          );
          if (!del.localOk) {
            showSaveStatus("error", t.songSave.addedButRemoveFailed(targetName));
          } else if (result.cloudOk === true && del.cloudOk === true) {
            showSaveStatus("saved", t.songSave.movedTo(targetName));
          } else if (result.cloudOk === false || del.cloudOk === false) {
            showSaveStatus("error", t.songSave.movedToCloudFailed(targetName));
          } else {
            showSaveStatus("local", t.songSave.movedToLocalOnly(targetName));
          }
        } catch (err) {
          console.error("Move delete failed:", err);
          showSaveStatus("error", t.songSave.addedButRemoveFailed(targetName));
        }
      }
    } else {
      if (result.cloudOk === true) showSaveStatus("saved");
      else if (result.cloudOk === false)
        showSaveStatus("error", t.songSave.savedLocallyCloudFailed);
      else showSaveStatus("local");
    }

    refreshSongRefs(song, target);
    closeEditor();
  };

  const handleDelete = async () => {
    const editing = editorContext?.editing;
    if (!editing) return;

    if (editing.source === "custom") {
      setCustomSongEntries(
        customSongEntries.filter((s) => s.id !== editing.id),
      );
      closeEditor();
      return;
    }

    if (!canEditCloud) {
      showSaveStatus("error", t.songSave.publishedAdminOnly);
      return;
    }

    setSongConflict(null);
    showSaveStatus("saving");
    let result: Awaited<ReturnType<typeof deleteSongById>>;
    try {
      result = await deleteSongById(editing.source, editing.id);
    } catch (err) {
      console.error("Delete failed:", err);
      showSaveStatus("error", t.songSave.deleteFailed);
      return;
    }

    if (result.conflict) {
      showSongConflict("delete");
      return;
    }
    if (!result.localOk) {
      showSaveStatus("error", t.songSave.deleteFailed);
      return;
    }
    if (result.cloudOk === true)
      showSaveStatus("saved", t.songSave.songDeleted);
    else if (result.cloudOk === false)
      showSaveStatus("error", t.songSave.deletedLocallyCloudFailed);
    else showSaveStatus("local", t.songSave.deletedThisDeviceOnly);

    closeEditor();
  };

  useEffect(() => {
    if (!outputsHydrated) return;
    const active = { out1: out1Active, out2: out2Active };
    for (const id of OUTPUT_IDS) {
      const stillHdmi = outputs[id].enabled && outputs[id].type === "hdmi";
      if (active[id] && !stillHdmi) closeProjector(id);
    }
    for (const id of OUTPUT_IDS) {
      const stillIp = outputs[id].enabled && outputs[id].type === "ip";
      if (stillIp || netStatus[id]?.running !== true) continue;
      void callNet("netStop", id).then((next) =>
        setNetStatus((prev) => ({ ...prev, [id]: next })),
      );
    }
  }, [outputs, outputsHydrated, out1Active, out2Active, netStatus]);

  const activeKey = entryKeyFor(player.currentSong);
  const activePickKey = pickKeyFor(
    player.currentSong,
    player.activeSectionIndex,
  );
  const livePickKey = pickKeyFor(
    player.liveSong,
    player.liveProgress?.sectionIndex ?? -1,
  );
  const ownSermonDate = player.currentSong?.ownMeta
    ? (player.currentSong.messageMeta?.dateKey ?? "")
    : "";
  const ownSermon =
    ownSermonDate &&
    selection.messages &&
    getCachedTitles()?.some((entry) => entry.date === ownSermonDate)
      ? {
          dateKey: ownSermonDate,
          title: player.currentSong?.messageMeta?.title ?? "",
        }
      : null;
  const currentBible = player.currentSong?.bibleMeta ?? null;
  const availableBibles = BIBLE_KEYS.filter((key) => Boolean(bibles[key]));
  const canParallel = currentBible !== null && availableBibles.length > 1;
  const shownPair = ((): [BibleKey, BibleKey] | null => {
    if (!currentBible || !canParallel) return null;
    const current = currentBible.bibleKey;
    const valid = parallelPair.filter((key) => availableBibles.includes(key));
    const [left, right] =
      valid.length === 2 && valid[0] !== valid[1]
        ? valid
        : [current, availableBibles.find((key) => key !== current)!];
    if (left === current || right === current) return [left, right];
    return [current, right];
  })();
  const chapterRef = (key: BibleKey): BibleChapterRef | null =>
    currentBible
      ? {
          bibleKey: key,
          bookFlatIdx: currentBible.bookFlatIdx,
          chapterIdx: currentBible.chapter - 1,
          bookName: stripBookAlias(getBookName(currentBible.bookFlatIdx, key)),
          bibleName: BIBLE_LABELS[key],
        }
      : null;
  const parallelColumns: ParallelColumn[] | null =
    bibleParallel && shownPair && currentBible
      ? shownPair.map((key) => {
          const ref = chapterRef(key);
          return {
            key,
            label: BIBLE_LABELS[key],
            item:
              key === currentBible.bibleKey
                ? player.currentSong
                : ref
                  ? buildBibleItem(ref)
                  : null,
          };
        })
      : null;
  const changeParallelColumn = (column: number, key: BibleKey) => {
    if (!shownPair) return;
    const next: [BibleKey, BibleKey] = [...shownPair];
    next[column] = key;
    setParallelPair(next);
    if (shownPair[column] === currentBible?.bibleKey) {
      const ref = chapterRef(key);
      if (ref) showBibleChapter(ref, activeSectionIndex);
    }
  };
  const liveBible = player.liveSong?.bibleMeta;
  const parallelLive =
    liveBible &&
    currentBible &&
    liveBible.bookFlatIdx === currentBible.bookFlatIdx &&
    liveBible.chapter === currentBible.chapter
      ? {
          key: liveBible.bibleKey,
          sectionIndex: player.liveProgress?.sectionIndex ?? -1,
        }
      : null;
  const pickParallelVerse = (key: BibleKey, sectionIndex: number) => {
    if (!currentBible) return;
    const ref = chapterRef(key);
    if (key === currentBible.bibleKey) player.goToSection(sectionIndex);
    else if (ref) showBibleChapter(ref, sectionIndex, true);
    setBlackoutActive(false);
  };
  const currentOwn = player.currentSong?.ownMeta
    ? (ownItems.find((item) => item.id === player.currentSong?.ownMeta?.id) ??
      null)
    : null;
  const currentGraphicFolder = player.currentSong?.graphicMeta
    ? (graphics.folders.find(
        (folder) => folder.id === player.currentSong?.graphicMeta?.folderId,
      ) ?? null)
    : null;

  const libraryTab = useLibraryState((s) => s.tab);
  const currentSong = player.currentSong;
  const currentStepIndex = player.stepIndex;

  useEffect(() => {
    if (!currentSong) return;
    const entry = entryFor(currentSong, currentStepIndex);
    if (entry) rememberOpened(entry, currentStepIndex);
  }, [currentSong, currentStepIndex]);

  const restoreOpenedForTab = useEffectEvent(async () => {
    const remembered = recallOpened(TAB_KIND[libraryTab]);
    if (!remembered || remembered.entry.key === activeKey) return;
    const item = await itemForEntry(remembered.entry);
    if (item && useLibraryState.getState().tab === libraryTab) {
      player.restoreOpened(item, remembered.stepIndex);
    }
  });

  useEffect(() => {
    void restoreOpenedForTab();
  }, [libraryTab]);

  useEffect(() => {
    if (graphics.status !== "ready") return;
    if (useLibraryState.getState().tab !== "graphics") return;
    void restoreOpenedForTab();
  }, [graphics.status]);

  useEffect(() => {
    const guard = (e: DragEvent) => {
      if (e.defaultPrevented || !hasDraggedFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);

  const [heldGroup, setHeldGroup] = useState<DisplayGroup>("songs");
  const liveGroup =
    player.liveSong && !player.liveSong.isGraphic
      ? displayGroupFor(player.liveSong)
      : heldGroup;
  if (liveGroup !== heldGroup) setHeldGroup(liveGroup);

  const liveTranslationLabel = player.liveSong
    ? player.liveSong.customTranslationLabel ||
      translationLabelOverride(player.liveSong.source, translationLabels) ||
      player.liveSong.translationLabel
    : "";

  const outputHtml = useMemo(() => {
    const song = player.liveSong;
    const build = (id: OutputId) => {
      if (!song) return "";
      if (song.isGraphic) {
        const html =
          (id === "out1" ? player.out1Text : player.out2Text).html ?? "";
        if (!html) return "";
        return outputs[id].graphics ? html : GRAPHIC_HIDDEN_HTML;
      }
      const settings = outputSettingsFor(song, id, playConfig);
      const base = {
        song,
        sectionLabel,
        chrome: settings.chrome,
        mode: outputs[id].mode,
        footerConfig: songFooter,
        translationLabel: liveTranslationLabel,
      };
      const html = buildOutputHtml({
        ...base,
        text: id === "out1" ? player.out1Text : player.out2Text,
        progress: player.liveProgress,
        sequenceMarks,
      });
      const evenSongSize =
        settings.group.kind === "section" &&
        outputs[id].mode !== "lowerThirds" &&
        !song.isBible &&
        !song.isMessage &&
        !song.isText;
      if (!evenSongSize) return html;
      const peers = new Set(
        planFor(song, playConfig).steps.map((step) =>
          buildOutputHtml({ ...base, text: step[id] }),
        ),
      );
      peers.delete("");
      return withFitPeers(html, [...peers]);
    };
    return { out1: build("out1"), out2: build("out2") };
  }, [
    player.liveSong,
    player.out1Text,
    player.out2Text,
    sectionLabel,
    playConfig,
    outputs,
    songFooter,
    liveTranslationLabel,
    player.liveProgress,
    sequenceMarks,
  ]);

  const out1Frame = useDelayedOutput(
    outputHtml.out1,
    blackoutActive,
    video.transport,
    outputs.out1.delayMs,
  );
  const out2Frame = useDelayedOutput(
    outputHtml.out2,
    blackoutActive,
    video.transport,
    outputs.out2.delayMs,
  );
  const frames: Record<OutputId, OutputFrame> = {
    out1: out1Frame,
    out2: out2Frame,
  };

  const previewFrames: Record<OutputId, OutputFrame> = {
    out1: outputs.out1.delayPreview
      ? out1Frame
      : {
          html: outputHtml.out1,
          blackout: blackoutActive,
          media: video.transport,
        },
    out2: outputs.out2.delayPreview
      ? out2Frame
      : {
          html: outputHtml.out2,
          blackout: blackoutActive,
          media: video.transport,
        },
  };

  useHdmiSync(
    1,
    out1Active && outputs.out1.type === "hdmi",
    outputs.out1.type === "hdmi" ? out1Frame.html : "",
    out1Frame.blackout,
    out1Frame.media,
  );
  useHdmiSync(
    2,
    out2Active && outputs.out2.type === "hdmi",
    outputs.out2.type === "hdmi" ? out2Frame.html : "",
    out2Frame.blackout,
    out2Frame.media,
  );

  const netRunning = (id: OutputId) => netStatus[id]?.running === true;

  useEffect(() => {
    for (const id of OUTPUT_IDS) {
      if (outputs[id].type !== "ip" || netStatus[id]?.running !== true) continue;
      window.api?.netUpdate?.(id, frames[id].html);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [netStatus, outputs, out1Frame.html, out2Frame.html]);

  useEffect(() => {
    for (const id of OUTPUT_IDS) {
      if (netStatus[id]?.running !== true) continue;
      window.api?.netBlackout?.(id, frames[id].blackout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [netStatus, out1Frame.blackout, out2Frame.blackout]);

  useEffect(() => {
    const media = { out1: out1Frame.media, out2: out2Frame.media };
    for (const id of OUTPUT_IDS) {
      if (netStatus[id]?.running !== true) continue;
      window.api?.netMedia?.(id, media[id]);
    }
  }, [netStatus, out1Frame.media, out2Frame.media]);

  useEffect(() => {
    const refresh = async () => {
      const [out1, out2] = await Promise.all([
        callNet("netStatus", "out1"),
        callNet("netStatus", "out2"),
      ]);
      setNetStatus({ out1, out2 });
    };
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const toggleNet = async (id: OutputId) => {
    setNetBusy(true);
    const starting = !netRunning(id);
    setNetWanted((prev) => ({ ...prev, [id]: starting }));
    const next = await callNet(starting ? "netStart" : "netStop", id);
    setNetStatus((prev) => ({ ...prev, [id]: next }));
    setNetBusy(false);
  };

  const netAutoStarted = useRef(false);

  useEffect(() => {
    if (netAutoStarted.current || !outputsHydrated || !netWantedHydrated)
      return;
    netAutoStarted.current = true;
    void (async () => {
      for (const id of OUTPUT_IDS) {
        const def = outputs[id];
        if (!def.enabled || def.type !== "ip" || netWanted[id] === false)
          continue;
        const next = await callNet("netStart", id);
        setNetStatus((prev) => ({ ...prev, [id]: next }));
      }
    })();
  }, [outputsHydrated, netWantedHydrated, outputs, netWanted]);

  const [messagesIndexLoaded, setMessagesIndexLoaded] = useState(() =>
    isMessageChunkIndexReady(),
  );
  const [bibleIndexLoaded, setBibleIndexLoaded] = useState(false);

  useEffect(() => {
    prebuildMessageChunkIndex(() => setMessagesIndexLoaded(true));
  }, []);

  useEffect(() => {
    if (!biblesLoaded) return;
    prebuildBibleVerseIndexes(bibles, () => setBibleIndexLoaded(true));
  }, [biblesLoaded, bibles]);

  const TOTAL_PHASES = 4;
  const loadedCount =
    (songbooksLoaded ? 1 : 0) +
    (biblesLoaded ? 1 : 0) +
    (bibleIndexLoaded ? 1 : 0) +
    (messagesIndexLoaded ? 1 : 0);
  const allLoaded = loadedCount === TOTAL_PHASES;
  const loadedRatio = loadedCount / TOTAL_PHASES;

  const MIN_DURATION_MS = 5000;
  const [startedAt] = useState(() =>
    typeof performance !== "undefined" ? performance.now() : 0,
  );
  const [elapsed, setElapsed] = useState(0);
  const linearRatio = Math.min(1, elapsed / MIN_DURATION_MS);
  const easedRatio = 1 - Math.pow(1 - linearRatio, 3);
  const loadingProgress = Math.min(easedRatio, loadedRatio);
  const splashVisible = !allLoaded || elapsed < MIN_DURATION_MS;
  useEffect(() => {
    if (!splashVisible) return;
    let raf = 0;
    const tick = () => {
      setElapsed(performance.now() - startedAt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [splashVisible, startedAt]);
  const [splashGone, setSplashGone] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  useEffect(() => {
    if (splashVisible) return;
    const timer = setTimeout(() => {
      setSplashGone(true);
      if (needsGuide()) setGuideOpen(true);
    }, 500);
    return () => clearTimeout(timer);
  }, [splashVisible]);
  const closeGuide = () => {
    markGuideDone();
    setGuideOpen(false);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (target?.isContentEditable) return;
      if (document.querySelector("[data-modal]")) return;

      if (isCopyKey(e)) {
        if (copyActiveRow(target)) e.preventDefault();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") return;

      e.preventDefault();
      if (!TRANSPORT_KEYS.has(e.key)) return;

      if (e.key === "x" || e.key === "X") {
        toggleBlackout();
        return;
      }

      if (e.key === " " && liveVideoKey) {
        toggleVideo();
        return;
      }

      if (!player.currentSong) return;
      if (e.key === "ArrowDown" || e.key === " ") {
        player.navigatePart("next");
      } else if (e.key === "ArrowUp") {
        player.navigatePart("prev");
      } else if (e.key === "ArrowRight") {
        if (player.currentSong.isMessage) player.navigateParagraph("next");
        else player.navigateSection("next");
      } else if (e.key === "ArrowLeft") {
        if (player.currentSong.isMessage) player.navigateParagraph("prev");
        else player.navigateSection("prev");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [player, liveVideoKey, toggleVideo]);

  return (
    <main className="h-screen w-screen bg-background flex flex-col">
      {!splashGone && (
        <LoadingScreen progress={loadingProgress} leaving={!splashVisible} />
      )}
      <TopBar
        onOpenSettings={() => {
          setSettingsTab(undefined);
          setSettingsOpen(true);
        }}
        onOpenGuide={() => setGuideOpen(true)}
        podiumConnected={podiumStatus.enabled ? podiumStatus.connected : 0}
        onOpenPodium={() => {
          setSettingsTab("app");
          setSettingsOpen(true);
        }}
        podiumEnabled={podiumStatus.enabled}
        podiumLocked={podiumStatus.locked}
        onTogglePodiumLock={() =>
          void window.api?.podiumSetLocked?.(!podiumStatus.locked)
        }
      />
      <PodiumPairPrompt />
      <GuideDialog
        open={guideOpen}
        onClose={closeGuide}
        outputs={outputs}
        onChangeOutputs={setOutputs}
        projector={projectors.out1}
      />
      <div className="workspace flex-1 min-h-0">
        <Allotment
          separator={false}
          defaultSizes={mainSizes}
          onDragEnd={savePaneSizes(LS_KEYS.layoutMain)}
        >
          <Allotment.Pane preferredSize={mainSizes ? undefined : "30%"}>
            <Allotment
              vertical
              separator={false}
              defaultSizes={leftSizes}
              onDragEnd={savePaneSizes(LS_KEYS.layoutLeft)}
            >
              <Allotment.Pane
                className="workspace-pane"
                preferredSize={leftSizes ? undefined : "40%"}
              >
                <PanelBoundary name="selected" resetKey={selectedItems}>
                  <SelectedPanel
                    customSongs={customSongs}
                    entries={selectedItems}
                    folders={selectedFolders}
                    activeKey={activePickKey}
                    liveKey={livePickKey}
                    selectedKeys={selectedKeys}
                    blinks={blinks}
                    onOpen={(entry, goLive) => void openEntry(entry, goLive)}
                    onShow={player.sendFirstPart}
                    onPlay={playItem}
                    onSelect={selectItem}
                    onRemove={(rowId) =>
                      setSelectedItems(
                        selectedItems.filter(
                          (entry) => entryRowId(entry) !== rowId,
                        ),
                      )
                    }
                    onMove={(rowId, folderId, beforeRowId) =>
                      setSelectedItems(
                        placeEntry(selectedItems, rowId, folderId, beforeRowId),
                      )
                    }
                    onFoldersChange={setSelectedFolders}
                    onDuplicateFolder={(id, name) => {
                      const copy = { ...newFolder(name), open: false };
                      setSelectedFolders((prev) =>
                        insertFolderAfter(prev, id, copy),
                      );
                      setSelectedItems((prev) =>
                        copyFolderEntries(prev, id, copy.id),
                      );
                    }}
                    onDeleteFolder={(id) => {
                      setSelectedFolders(
                        selectedFolders.filter((folder) => folder.id !== id),
                      );
                      setSelectedItems(
                        selectedItems.filter((entry) => entry.folderId !== id),
                      );
                    }}
                    onClearAll={() => {
                      setSelectedItems([]);
                      setSelectedFolders([]);
                    }}
                    onImportDocument={(file) => void startDocumentImport(file)}
                  />
                </PanelBoundary>
              </Allotment.Pane>

              <Allotment.Pane className="workspace-pane">
                <PanelBoundary name="library" resetKey={dataByBook}>
                  <Library
                    bibles={bibles}
                    biblesLoaded={biblesLoaded}
                    onShowBibleChapter={showBibleChapter}
                    onShowMessage={showMessage}
                    activeDateKey={
                      player.currentSong?.ownMeta
                        ? null
                        : (player.currentSong?.messageMeta?.dateKey ?? null)
                    }
                    activeBibleRef={
                      player.currentSong?.bibleMeta
                        ? {
                            bookName: player.currentSong.bibleMeta.bookName,
                            chapter: player.currentSong.bibleMeta.chapter,
                          }
                        : null
                    }
                    available={{
                      songbooks: selection.songbooks.length > 0,
                      bibles: selection.bibles.length > 0,
                      messages: selection.messages,
                      own: true,
                      graphics: true,
                    }}
                    graphicsContent={
                      <GraphicsBrowser
                        folders={graphics.folders}
                        status={graphics.status}
                        activeId={player.currentSong?.graphicMeta?.folderId ?? null}
                        liveId={player.liveSong?.graphicMeta?.folderId ?? null}
                        selectedKeys={selectedKeys}
                        onShow={(folder) =>
                          player.sendFirstPart(graphicFolderToApiItem(folder))
                        }
                        onPlay={(folder) =>
                          playItem(graphicFolderToApiItem(folder))
                        }
                        onSelect={(folder) =>
                          selectItem(graphicFolderToApiItem(folder))
                        }
                        onEdit={(folder) => openGraphicsEditor(folder, false)}
                        onCreate={createGraphicFolder}
                        onAddFiles={(folder, files) =>
                          openGraphicsEditor(folder, false, files)
                        }
                        onDelete={(folder) => void deleteGraphicFolder(folder)}
                        onReorder={(fromId, toId) =>
                          void reorderGraphicFolders(fromId, toId)
                        }
                      />
                    }
                    ownContent={
                      <OwnBrowser
                        items={ownItems}
                        activeId={player.currentSong?.ownMeta?.id ?? null}
                        selectedKeys={selectedKeys}
                        onShow={(item) =>
                          player.sendFirstPart(ownItemToApiItem(item))
                        }
                        onPlay={(item) => playItem(ownItemToApiItem(item))}
                        onSelect={(item) => selectItem(ownItemToApiItem(item))}
                        onEdit={(item) => openOwnEditor(item, false)}
                        onCreate={createOwn}
                        onDelete={(item) => deleteOwn(item.id)}
                        onDeleteAll={deleteAllOwn}
                        onReorder={(fromId, toId) =>
                          setOwnItems(moveOwnItem(ownItems, fromId, toId))
                        }
                      />
                    }
                    songbooksContent={
                      <SongbooksTree
                        dataByBook={dataByBook}
                        bookNames={bookNames}
                        selectedKeys={selectedKeys}
                        activeItem={player.currentSong}
                        onShow={player.sendFirstPart}
                        onPlay={playItem}
                        onSelect={selectItem}
                      />
                    }
                  />
                </PanelBoundary>
              </Allotment.Pane>
            </Allotment>
          </Allotment.Pane>

          <Allotment.Pane
            className="workspace-pane"
            preferredSize={mainSizes ? undefined : "32%"}
          >
            <div className="h-full flex flex-col bg-surface overflow-hidden">
              <div className="relative flex-1 min-h-0 flex flex-col">
              <div inert={drawingOpen} className="flex-1 min-h-0 flex flex-col">
              <PanelBoundary
                name="sections"
                resetKey={player.currentSong}
                onRetry={closeEditors}
              >
                {graphicsEditor ? (
                  <GraphicsEditor
                    key={graphicsEditor.folder.id}
                    initial={graphicsEditor.folder}
                    isEditing={!graphicsEditor.isNew}
                    incoming={graphicsEditor.incoming}
                    defaultName={t.graphics.defaultName}
                    onSave={saveGraphicFolder}
                    onDelete={
                      graphicsEditor.isNew
                        ? undefined
                        : () => void deleteGraphicFolder(graphicsEditor.folder)
                    }
                    onCancel={() => setGraphicsEditor(null)}
                  />
                ) : ownEditor?.item.kind === "text" ? (
                  <OwnTextEditor
                    key={ownEditor.item.id}
                    initial={ownEditor.item}
                    isEditing={!ownEditor.isNew}
                    onSave={saveOwn}
                    onDelete={
                      ownEditor.isNew
                        ? undefined
                        : () => deleteOwn(ownEditor.item.id)
                    }
                    onCancel={() => setOwnEditor(null)}
                  />
                ) : ownEditor?.item.kind === "excerpt" ? (
                  <OwnEditor
                    key={ownEditor.item.id}
                    initial={ownEditor.item}
                    isEditing={!ownEditor.isNew}
                    onSave={saveOwn}
                    onDelete={
                      ownEditor.isNew
                        ? undefined
                        : () => deleteOwn(ownEditor.item.id)
                    }
                    onCancel={() => setOwnEditor(null)}
                  />
                ) : editorContext ? (
                  <SongEditor
                    initial={editorContext.initial}
                    lockTargetBook={editorContext.lockTargetBook}
                    isEditing={!!editorContext.editing}
                    canEditCloud={canEditCloud}
                    outputConfig={playConfig}
                    outputs={outputs}
                    onSave={handleSave}
                    onDelete={editorContext.editing ? handleDelete : undefined}
                    onCancel={closeEditor}
                  />
                ) : (
                  <>
                    <SelectionHeader
                      currentSong={player.currentSong}
                      onUnselect={player.clearSelection}
                      onRestoreSelection={player.restoreSelection}
                      canRestoreSelection={player.canRestore}
                    />
                    {player.currentSong?.isGraphic ? (
                      <GraphicSlides
                        currentSong={player.currentSong}
                        activeStepIndex={player.stepIndex}
                        liveStepIndex={player.liveStepIndex}
                        isLive={player.liveSong?.id === player.currentSong.id}
                        blackout={blackoutActive}
                        paused={slideshowPaused}
                        video={
                          liveVideo &&
                          player.liveSong?.id === player.currentSong.id
                            ? {
                                imageId: liveVideo.id,
                                view: video,
                                onToggle: toggleVideo,
                                onSeek: (seconds) => videoStore.seek(seconds),
                              }
                            : undefined
                        }
                        onTogglePause={() =>
                          setPausedGraphicId(
                            slideshowPaused ? null : liveGraphicId,
                          )
                        }
                        onGoToStep={(idx) => {
                          player.goToStep(idx);
                          setBlackoutActive(false);
                        }}
                        onEdit={
                          currentGraphicFolder
                            ? () =>
                                openGraphicsEditor(currentGraphicFolder, false)
                            : undefined
                        }
                      />
                    ) : player.currentSong?.isText ? (
                      <TextSlides
                        currentSong={player.currentSong}
                        plan={player.plan}
                        activeStepIndex={player.stepIndex}
                        liveStepIndex={player.liveStepIndex}
                        onGoToStep={(idx) => {
                          player.goToStep(idx);
                          setBlackoutActive(false);
                        }}
                      />
                    ) : player.currentSong &&
                      !player.currentSong.isBible &&
                      !player.currentSong.isMessage ? (
                      <SongChunks
                        currentSong={player.currentSong}
                        plan={player.plan}
                        activeStepIndex={player.stepIndex}
                        liveStepIndex={player.liveStepIndex}
                        onGoToStep={(idx) => {
                          player.goToStep(idx);
                          setBlackoutActive(false);
                        }}
                      />
                    ) : (
                      <>
                        {ownReturn &&
                          player.currentSong === ownReturn.sermon && (
                            <div className="shrink-0 px-4 pt-2 pb-2.5 mb-2.5 border-b border-border">
                              <button
                                onClick={returnToOwn}
                                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border border-primary/50 bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-white"
                              >
                                <Icon name="ArrowLeft" size={13} />
                                {t.sectionsList.backToExcerpt}
                              </button>
                            </div>
                          )}
                        {canParallel && (
                          <div className="shrink-0 flex items-center justify-end px-4 pt-1.5 pb-1">
                            <button
                              onClick={() => setBibleParallel(!bibleParallel)}
                              aria-pressed={bibleParallel}
                              title={t.sectionsList.bothBiblesHint}
                              className={`flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors ${
                                bibleParallel
                                  ? "bg-primary border-primary text-white hover:bg-primary-hover"
                                  : "border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                              }`}
                            >
                              <Icon name="Columns2" size={12} />
                              {t.sectionsList.bothBibles}
                            </button>
                          </div>
                        )}
                        {parallelColumns && currentBible ? (
                          <ParallelBibleList
                            columns={parallelColumns}
                            currentKey={currentBible.bibleKey}
                            activeSectionIndex={activeSectionIndex}
                            mark={suggestionMark}
                            quote={shownQuote}
                            live={parallelLive}
                            onPick={pickParallelVerse}
                            options={BIBLE_KEYS.map((key) => ({
                              value: key,
                              label: availableBibles.includes(key)
                                ? BIBLE_LABELS[key]
                                : t.sectionsList.bibleNotDownloaded(
                                    BIBLE_LABELS[key],
                                  ),
                              disabled: !availableBibles.includes(key),
                            }))}
                            onChangeColumn={changeParallelColumn}
                          />
                        ) : (
                          <SectionsList
                            currentSong={player.currentSong}
                            activeSectionIndex={activeSectionIndex}
                            liveSectionIndex={player.liveSectionIndex}
                            mark={suggestionMark}
                            quote={shownQuote}
                            onGoToSection={(idx) => {
                              player.goToSection(idx);
                              setBlackoutActive(false);
                            }}
                            onOpenSermonParagraph={
                              ownSermon
                                ? (pnum) =>
                                    void openSermonAtParagraph(
                                      ownSermon.dateKey,
                                      ownSermon.title,
                                      pnum,
                                    )
                                : undefined
                            }
                          />
                        )}
                      </>
                    )}
                  </>
                )}
              </PanelBoundary>
              </div>
              {drawingOpen && (
                <DrawingPanel
                  status={podiumStatus}
                  onScreen={drawingLive && !blackoutActive}
                  onToggleScreen={toggleDrawing}
                  onOpenSettings={() => {
                    setSettingsTab("app");
                    setSettingsOpen(true);
                  }}
                  onClose={() => setDrawingOpen(false)}
                />
              )}
              </div>
              <div className="shrink-0 border-t border-border">
                <ActionBar
                  hasSong={!!player.currentSong}
                  blackoutActive={blackoutActive}
                  onToggleBlackout={toggleBlackout}
                  drawingLive={drawingLive}
                  drawingOpen={drawingOpen}
                  onToggleDrawing={() => setDrawingOpen(!drawingOpen)}
                  onNavigatePrev={() => player.navigatePart("prev")}
                  onNavigateNext={() => player.navigatePart("next")}
                  saveStatus={saveStatus}
                  saveDetail={saveDetail}
                  onToggleSelected={
                    !editorMode && player.currentSong && activePickKey
                      ? () => {
                          if (selectedKeys.has(activePickKey)) {
                            setSelectedItems(
                              selectedItems.filter(
                                (entry) =>
                                  entry.key !== activePickKey ||
                                  !isInFolder(entry, targetFolderId),
                              ),
                            );
                          } else {
                            selectItem(
                              player.currentSong!,
                              player.activeSectionIndex,
                            );
                          }
                        }
                      : undefined
                  }
                  isInSelected={
                    !!activePickKey && selectedKeys.has(activePickKey)
                  }
                  onStartNewSong={
                    editorMode ||
                    player.currentSong?.isBible ||
                    player.currentSong?.isMessage ||
                    player.currentSong?.isText ||
                    player.currentSong?.isGraphic
                      ? undefined
                      : openEditorForNew
                  }
                  editTitle={
                    player.currentSong?.isGraphic
                      ? t.actionBar.editCurrentGraphics
                      : undefined
                  }
                  onEditCurrentSong={
                    !editorMode && currentGraphicFolder
                      ? () => openGraphicsEditor(currentGraphicFolder, false)
                      : !editorMode && currentOwn
                      ? () => openOwnEditor(currentOwn, false)
                      : !editorMode &&
                          player.currentSong &&
                          !player.currentSong.isBible &&
                          !player.currentSong.isMessage &&
                          !player.currentSong.isGraphic &&
                          (canEditCloud ||
                            player.currentSong.source === "custom")
                        ? () => openEditorForExisting(player.currentSong!)
                        : undefined
                  }
                />
              </div>
            </div>
          </Allotment.Pane>

          <Allotment.Pane>
            <Allotment
              vertical
              separator={false}
              defaultSizes={rightSizes}
              onDragEnd={savePaneSizes(LS_KEYS.layoutRight)}
            >
            <Allotment.Pane className="workspace-pane">
            <div className="h-full flex flex-col bg-surface overflow-hidden">
              <div className="shrink-0 flex items-center justify-between gap-2 px-3 pt-2">
                <button
                  onClick={() => setLivePanelOpen((open) => !open)}
                  title={t.live.panelHint}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold rounded-md border transition-colors ${
                    livePanelOpen
                      ? "border-primary text-primary"
                      : "border-border text-text-muted hover:bg-surface-hover hover:text-text-primary"
                  }`}
                >
                  <Icon name={live.listening ? "AudioLines" : "Sparkles"} size={12} />
                  {t.live.panel}
                </button>
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-surface-secondary">
                  {OUTPUT_IDS.filter((id) => outputs[id].enabled).map((id) => (
                    <button
                      key={id}
                      onClick={() =>
                        setVisiblePreviews((prev) =>
                          prev.includes(id)
                            ? prev.filter((k) => k !== id)
                            : [...prev, id],
                        )
                      }
                      title={t.preview.toggleVisibility(
                        outputName(outputs[id], id),
                      )}
                      className={`px-2.5 py-1 text-[10px] font-semibold rounded transition-colors ${
                        visiblePreviews.includes(id)
                          ? "bg-primary text-white"
                          : "text-text-muted hover:bg-surface-hover hover:text-text-primary"
                      }`}
                    >
                      {outputName(outputs[id], id)}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className="flex-1 min-h-0 overflow-y-auto px-2 py-2 flex"
                style={{ containerType: "size" }}
              >
                <div className="@container m-auto w-full flex flex-wrap justify-center items-start gap-2">
                  {OUTPUT_IDS.map((id) => (
                    <div key={id} {...previewSlot(id)}>
                      <PanelBoundary name={id} resetKey={player.liveSong}>
                        <OutputPreview
                          id={id}
                          def={outputs[id]}
                          html={previewFrames[id].html}
                          blackoutActive={previewFrames[id].blackout}
                          media={previewFrames[id].media}
                          group={liveGroup}
                          dividerWidth={dividerWidth}
                          positionText={id === "out2" ? positionText : undefined}
                          projector={projectors[id]}
                          netStatus={netStatus[id]}
                          netBusy={netBusy}
                          onToggleNet={() => toggleNet(id)}
                        />
                      </PanelBoundary>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            </Allotment.Pane>
            <Allotment.Pane
              className="workspace-pane"
              visible={livePanelOpen}
              preferredSize={rightSizes ? undefined : "45%"}
              minSize={160}
            >
              <PanelBoundary name="live" resetKey={live.listening}>
                <LivePanel
                  live={live}
                  offline={liveOffline}
                  bookName={liveBookName}
                  onOpen={openLiveSuggestion}
                />
              </PanelBoundary>
            </Allotment.Pane>
            </Allotment>
          </Allotment.Pane>
        </Allotment>
      </div>
      {docImport && (
        <DocumentImportDialog
          key={docImport.id}
          state={docImport}
          folders={selectedFolders}
          onCancel={closeDocumentImport}
          onConfirm={addImportedFolder}
        />
      )}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        identity={identity}
        selection={selection}
        selectionSummary={selectionSummary}
        onOpenContentPicker={() => {
          setSettingsOpen(false);
          setContentPickerOpen(true);
        }}
        outputs={outputs}
        onChangeOutputs={setOutputs}
        drawingOutput={drawingOutput}
        outputConfig={outputConfig}
        onChangeOutputConfig={setOutputConfig}
        songParts={songParts}
        onChangeSongParts={setSongParts}
        songFooter={songFooter}
        onChangeSongFooter={setSongFooter}
        translationLabels={translationLabels}
        onChangeTranslationLabels={setTranslationLabels}
        dividerWidth={dividerWidth}
        onChangeDividerWidth={setDividerWidth}
        sequenceMarks={sequenceMarks}
        onChangeSequenceMarks={setSequenceMarks}
        remoteEnabled={remoteEnabled}
        onChangeRemoteEnabled={setRemoteEnabled}
        remoteStatus={remoteStatus}
        initialTab={settingsTab}
      />
      {(showLostScreens ||
        syncIssues ||
        showDamaged ||
        songConflict ||
        freshOffers.length > 0) &&
        !contentPickerOpen && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2">
          {showLostScreens && (
            <WarningNotice
              lines={lostScreens.names.map(t.lostScreen.disconnected)}
              footnote={t.lostScreen.comesBack}
              onDismiss={() => setDismissedLossAt(lostScreens.lastLossAt)}
            />
          )}
          {syncIssues && (
            <DataSyncNotice
              result={syncIssues}
              onDismiss={onDismissSyncIssues}
            />
          )}
          {songConflict && (
            <WarningNotice
              lines={[t.songSave.changedElsewhere]}
              footnote={
                songConflict === "save"
                  ? t.songSave.saveConflict
                  : t.songSave.deleteConflict
              }
              onDismiss={() => setSongConflict(null)}
            />
          )}
          {showDamaged && (
            <WarningNotice
              lines={[
                t.damagedSongs.skipped(
                  damagedSongs.slice(0, DAMAGED_NAMES_SHOWN).join(", "),
                  Math.max(0, damagedSongs.length - DAMAGED_NAMES_SHOWN),
                ),
              ]}
              footnote={t.damagedSongs.kept}
              onDismiss={() => setDamagedDismissed(true)}
            />
          )}
          {freshOffers.length > 0 && (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-surface border border-primary/40 shadow-xl">
              <Icon
                name="Sparkles"
                size={15}
                className="shrink-0 text-primary"
              />
              <span className="text-xs text-text-secondary">
                {t.offers.newContentAvailable}{" "}
                <span className="font-semibold text-text-primary">
                  {freshOffers.join(", ")}
                </span>
              </span>
              <button
                onClick={() => {
                  dismissOffers();
                  setContentPickerOpen(true);
                }}
                className="px-2.5 py-1 text-xs font-semibold rounded bg-primary text-white transition-colors hover:bg-primary-hover"
              >
                {t.offers.download}
              </button>
              <button
                onClick={dismissOffers}
                title={t.offers.notNow}
                className="w-6 h-6 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
              >
                <Icon name="X" size={12} />
              </button>
            </div>
          )}
        </div>
      )}

      {contentPickerOpen && (
        <ContentPicker
          asModal
          showEverything={identity?.role === "admin"}
          catalog={catalog}
          initial={selection}
          onConfirm={(next) => {
            setContentPickerOpen(false);
            onChangeSelection(next);
          }}
          onSkip={() => setContentPickerOpen(false)}
          onCancel={() => setContentPickerOpen(false)}
        />
      )}
    </main>
  );
}

import {
  bootstrap,
  NO_CACHE_ERROR,
  type BootstrapProgress,
  type SyncResult,
} from "./lib/cloudData";

type Stage = "checking" | "auth" | "picker" | "booting" | "ready";

const FULL_SELECTION: ContentSelection = {
  songbooks: ALL_SONGBOOK_KEYS,
  bibles: Object.keys(BIBLE_LABELS),
  messages: true,
};

export default function Home() {
  const { t } = useI18n();
  const [stage, setStage] = useState<Stage>("checking");
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [selection, setSelection] = useState<ContentSelection>(EMPTY_SELECTION);
  const [bootProgress, setBootProgress] = useState<BootstrapProgress>({
    phase: "init",
    ratio: 0,
  });
  const [bootError, setBootError] = useState<string | null>(null);
  const [syncIssues, setSyncIssues] = useState<SyncResult | null>(null);

  const startBoot = (sel: ContentSelection) => {
    setSelection(sel);
    localStorage.setItem(LS_KEYS.contentSelection, JSON.stringify(sel));
    setStage("booting");
    bootstrap((p) => setBootProgress(p), sel)
      .then((result) => {
        const failed = result.stale.length + result.missing.length > 0;
        setSyncIssues(failed ? result : null);
        setStage("ready");
      })
      .catch((err: Error) =>
        setBootError(
          err?.message === NO_CACHE_ERROR
            ? t.boot.noCloudNoCache
            : err?.message || t.boot.bootstrapFailed,
        ),
      );
  };

  const afterAuth = async (who: Identity) => {
    setIdentity(who);
    localStorage.setItem(LS_KEYS.identity, JSON.stringify(who));

    const stored = localStorage.getItem(LS_KEYS.contentSelection);
    if (stored) {
      startBoot(normalizeSelection(JSON.parse(stored)));
      return;
    }
    if (who.role === "admin") {
      startBoot(FULL_SELECTION);
      return;
    }
    setCatalog(parseCatalog((await window.api?.dataFetchCatalog()) ?? null));
    setStage("picker");
  };

  useEffect(() => {
    (async () => {
      const api = window.api;
      if (!api) {
        setStage("ready");
        return;
      }

      if (await api.dataLocalMode?.()) {
        setIdentity({
          role: "admin",
          orgId: "local",
          name: t.boot.localDataMode,
        });
        startBoot(FULL_SELECTION);
        return;
      }

      const result = await api.authWhoami();
      if (result.ok && result.identity) {
        await afterAuth(result.identity);
        return;
      }

      const cachedRaw = localStorage.getItem(LS_KEYS.identity);
      const serverTooOld = result.status === 404;
      if (
        (result.offline || serverTooOld) &&
        cachedRaw &&
        (await api.dataHasLocal())
      ) {
        const cached = JSON.parse(cachedRaw) as Identity;
        setIdentity(cached);
        startBoot(
          normalizeSelection(
            JSON.parse(
              localStorage.getItem(LS_KEYS.contentSelection) ?? "null",
            ),
          ),
        );
        return;
      }

      if (result.status === 401 && cachedRaw) {
        setAuthMessage(t.boot.tokenExpired);
        localStorage.removeItem(LS_KEYS.identity);
      }
      setStage("auth");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (bootError) {
    return (
      <main className="h-screen w-screen bg-background flex items-center justify-center">
        <div className="max-w-md text-center px-8">
          <h2 className="text-xl font-semibold text-text-primary mb-2">
            {t.boot.cannotLoadData}
          </h2>
          <p className="text-sm text-text-muted">{bootError}</p>
          <p className="text-xs text-text-muted mt-4">
            {t.boot.connectAndRestart}
          </p>
        </div>
      </main>
    );
  }

  if (stage === "auth") {
    return (
      <TokenGate
        initialMessage={authMessage}
        onAuthorized={(who) => void afterAuth(who)}
      />
    );
  }

  if (stage === "picker") {
    return (
      <ContentPicker
        catalog={catalog}
        showEverything={identity?.role === "admin"}
        initial={selection}
        onConfirm={startBoot}
        onSkip={() => startBoot(EMPTY_SELECTION)}
      />
    );
  }

  if (stage === "checking") {
    return (
      <main className="h-screen w-screen bg-background">
        <LoadingScreen progress={0} message={t.boot.connecting} />
      </main>
    );
  }

  if (stage === "booting") {
    const label =
      bootProgress.phase === "downloading"
        ? t.boot.downloadingData(bootProgress.currentFile ?? "")
        : bootProgress.phase === "checking"
          ? t.boot.checkingForData
          : t.boot.connecting;
    return (
      <main className="h-screen w-screen bg-background">
        <LoadingScreen progress={bootProgress.ratio} message={label} />
      </main>
    );
  }

  return (
    <ErrorBoundary
      name="app"
      fallback={(retry) => <AppCrash onContinue={retry} />}
    >
      <HomeContent
        identity={identity}
        selection={selection}
        onChangeSelection={startBoot}
        syncIssues={syncIssues}
        onDismissSyncIssues={() => setSyncIssues(null)}
      />
    </ErrorBoundary>
  );
}
