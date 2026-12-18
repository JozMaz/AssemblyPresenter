"use client";

import { useEffect, useMemo, useRef } from "react";
import { getBookName, stripBookAlias } from "../lib/bibleData";
import { useI18n } from "../lib/i18n/context";
import type { OutputConfig } from "../lib/outputConfig";
import { planFor } from "../lib/outputPlan";
import { displayGroupFor } from "../lib/outputProfiles";
import { browse, search, type LibrarySource } from "../lib/remoteLibrary";
import { richTextLines } from "../lib/richText";
import type {
  RemoteAsk,
  RemoteCommand,
  RemoteState,
} from "../lib/remoteTypes";
import type { BibleChapterRef } from "../lib/selection";
import type { ApiItem } from "../lib/types";
import type { SongPlan } from "../lib/outputPlan";
import type { SectionTypeLabels } from "../lib/songSchema";
import { sectionLabelFor } from "./useSongPlayer";

interface Player {
  currentSong: ApiItem | null;
  stepIndex: number;
  liveStepIndex: number;
  positionText: string;
  navigatePart: (dir: "next" | "prev") => void;
  navigateSection: (dir: "next" | "prev") => void;
  navigateParagraph: (dir: "next" | "prev") => void;
  goToStep: (index: number) => void;
}

interface Options {
  player: Player;
  config: OutputConfig;
  blackout: boolean;
  onToggleBlackout: () => void;
  library: LibrarySource;
  onOpenSong: (song: ApiItem, live: boolean) => void;
  onOpenBible: (
    ref: BibleChapterRef,
    verseIdx: number,
    live: boolean,
  ) => void;
  onOpenMessage: (
    dateKey: string,
    title: string,
    chunkIdx: number,
    live: boolean,
  ) => void;
}

export const stepLabel = (
  item: ApiItem,
  plan: SongPlan,
  index: number,
  slide: string,
  types: SectionTypeLabels,
): string =>
  item.isText || item.isGraphic
    ? `${slide} ${(plan.steps[index]?.sectionIndex ?? index) + 1}`
    : sectionLabelFor(item, plan, index, types);

export const stepLines = (
  item: ApiItem,
  step: SongPlan["steps"][number],
): string[] =>
  item.isText
    ? richTextLines(step.preview.primary.join(""))
    : step.preview.primary;

const coarseMove = (player: Player, dir: "next" | "prev") => {
  if (player.currentSong?.isMessage) player.navigateParagraph(dir);
  else player.navigateSection(dir);
};

export function useRemoteControl({
  player,
  config,
  blackout,
  onToggleBlackout,
  library,
  onOpenSong,
  onOpenBible,
  onOpenMessage,
}: Options) {
  const { t, lang } = useI18n();
  const song = player.currentSong;

  const steps = useMemo(() => {
    if (!song) return [];
    const plan = planFor(song, config);
    return plan.steps.map((step, index) => ({
      label: stepLabel(song, plan, index, t.remote.slide, t.sectionTypes),
      lines: stepLines(song, step),
      sectionIndex: step.sectionIndex,
      sectionStart: plan.sectionStart[step.sectionIndex] === index,
    }));
  }, [song, config, t.remote.slide, t.sectionTypes]);

  const state = useMemo<RemoteState>(() => {
    const plan = planFor(song, config);
    const stepIndex = player.stepIndex;
    const current = plan.steps[stepIndex]?.sectionIndex ?? -1;
    const count = plan.sectionStart.length;
    const neighbour = (offset: number) => {
      if (!song || current < 0 || count === 0) return "";
      const index = (current + offset + count) % count;
      return stepLabel(
        song,
        plan,
        plan.sectionStart[index],
        t.remote.slide,
        t.sectionTypes,
      );
    };
    return {
      lang,
      itemKey: song?.id ?? null,
      title: song?.title ?? "",
      group: displayGroupFor(song ?? {}),
      coarseLabel: song?.isMessage
        ? t.remote.paragraph
        : song?.isBible
          ? t.remote.verse
          : song?.isText || song?.isGraphic
            ? t.remote.slide
            : t.remote.section,
      stepIndex,
      position: player.positionText,
      live: player.liveStepIndex >= 0,
      blackout,
      prevSection: neighbour(-1),
      nextSection: neighbour(1),
    };
  }, [
    song,
    config,
    player.stepIndex,
    player.positionText,
    player.liveStepIndex,
    blackout,
    lang,
    t,
  ]);

  const sentKey = useRef<string | null>(null);
  const sentState = useRef<string>("");

  useEffect(() => {
    const fresh = sentKey.current !== state.itemKey;
    const payload = fresh ? { ...state, steps } : state;
    const encoded = JSON.stringify(payload);
    if (!fresh && encoded === sentState.current) return;
    sentKey.current = state.itemKey;
    sentState.current = JSON.stringify(state);
    window.api?.remoteState?.(payload);
  }, [state, steps]);

  const latest = useRef({
    player,
    onToggleBlackout,
    library,
    onOpenSong,
    onOpenBible,
    onOpenMessage,
  });
  useEffect(() => {
    latest.current = {
      player,
      onToggleBlackout,
      library,
      onOpenSong,
      onOpenBible,
      onOpenMessage,
    };
  });

  useEffect(() => {
    return window.api?.onRemoteCmd?.((cmd: RemoteCommand) => {
      const { player: p, onToggleBlackout: toggle } = latest.current;
      if (cmd.type === "blackout") {
        toggle();
        return;
      }
      if (cmd.type === "open") {
        openRef(latest.current, cmd.ref, cmd.live);
        return;
      }
      if (cmd.type === "goto") {
        p.goToStep(cmd.index);
        return;
      }
      if (!p.currentSong) return;
      if (cmd.type === "part") p.navigatePart(cmd.dir);
      else if (cmd.type === "section") coarseMove(p, cmd.dir);
    });
  }, []);

  useEffect(() => {
    return window.api?.onRemoteAsk?.((ask: RemoteAsk) => {
      const src = latest.current.library;
      void (async () => {
        const answer =
          ask.kind === "search"
            ? await search(ask.group, src, ask.query ?? "", ask.exact === true)
            : browse(ask.group, src, ask.path ?? "");
        window.api?.remoteAnswer?.(ask.id, answer);
      })();
    });
  }, []);
}

type Handlers = Pick<
  Options,
  "library" | "onOpenSong" | "onOpenBible" | "onOpenMessage"
>;

function openRef(h: Handlers, ref: string, live: boolean) {
  const parts = ref.split(":");

  if (parts[0] === "song") {
    const id = parts.slice(1).join(":");
    for (const book of h.library.songBooks) {
      const song = book.songs.find((s) => s.id === id);
      if (song) {
        h.onOpenSong(song, live);
        return;
      }
    }
    return;
  }

  if (parts[0] === "bverse") {
    const { bible, bibleKey, bibleName } = h.library;
    if (!bible || !bibleKey) return;
    const bookFlatIdx = Number(parts[1]);
    h.onOpenBible(
      {
        bibleKey,
        bookFlatIdx,
        chapterIdx: Number(parts[2]),
        bookName: stripBookAlias(getBookName(bookFlatIdx, bibleKey)),
        bibleName,
      },
      Number(parts[3]),
      live,
    );
    return;
  }

  if (parts[0] === "msg" || parts[0] === "mchunk") {
    h.onOpenMessage(parts[1], "", Number(parts[2] ?? 0), live);
  }
}
