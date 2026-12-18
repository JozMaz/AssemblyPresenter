"use client";

import { useEffect, useMemo, useRef } from "react";
import { useI18n } from "../lib/i18n/context";
import type { OutputConfig } from "../lib/outputConfig";
import { planFor } from "../lib/outputPlan";
import {
  feedKindOf,
  type PodiumAppCommand,
  type PodiumFeed,
  type PodiumTile,
} from "../lib/podium";
import type { ApiItem } from "../lib/types";
import { stepLabel, stepLines } from "./useRemoteControl";

const MAX_LINES = 4;

interface Player {
  liveSong: ApiItem | null;
  liveStepAt: number;
  stepLive: (itemId: string, move: "next" | "prev" | number) => void;
}

interface Options {
  player: Player;
  config: OutputConfig;
  blackout: boolean;
}

export function usePodiumFeed({ player, config, blackout }: Options) {
  const { t, lang } = useI18n();
  const live = player.liveSong;

  const tiles = useMemo<PodiumTile[]>(() => {
    if (!live) return [];
    if (live.isGraphic && live.graphicMeta) {
      return live.graphicMeta.images.map((image, i) => ({
        label: String(i + 1),
        image: `media/${image.thumb}`,
      }));
    }
    const plan = planFor(live, config);
    return plan.steps.map((step, index) => ({
      label: stepLabel(live, plan, index, t.remote.slide, t.sectionTypes),
      lines: stepLines(live, step).slice(0, MAX_LINES),
    }));
  }, [live, config, t.remote.slide, t.sectionTypes]);

  const feed = useMemo<PodiumFeed>(
    () =>
      live
        ? {
            kind: feedKindOf(live),
            title: live.title,
            deck: live.id,
            tiles,
            index: player.liveStepAt,
            blackout,
            lang,
          }
        : {
            kind: null,
            title: "",
            deck: "",
            tiles: [],
            index: -1,
            blackout,
            lang,
          },
    [live, tiles, player.liveStepAt, blackout, lang],
  );

  const sent = useRef("");
  useEffect(() => {
    const encoded = JSON.stringify(feed);
    if (encoded === sent.current) return;
    sent.current = encoded;
    window.api?.podiumFeed?.(feed);
  }, [feed]);

  const latest = useRef(player);
  useEffect(() => {
    latest.current = player;
  });

  useEffect(
    () =>
      window.api?.onPodiumCmd?.((cmd: PodiumAppCommand) => {
        const p = latest.current;
        if (cmd?.target !== "ap" || !p.liveSong || p.liveSong.id !== cmd.deck) {
          return;
        }
        if (cmd.action === "goto") {
          if (typeof cmd.index === "number") p.stepLive(cmd.deck, cmd.index);
        } else if (cmd.action === "next" || cmd.action === "prev") {
          p.stepLive(cmd.deck, cmd.action);
        }
      }),
    [],
  );
}
