"use client";

import { useEffect, useMemo, useRef } from "react";
import { useI18n } from "../lib/i18n/context";
import type { OutputConfig } from "../lib/outputConfig";
import { isVideoImage } from "../lib/graphics";
import { planFor } from "../lib/outputPlan";
import {
  feedKindOf,
  type PodiumAppCommand,
  type PodiumFeed,
  type PodiumTile,
  type PodiumVideo,
} from "../lib/podium";
import type { ApiItem } from "../lib/types";
import type { VideoTransportView } from "../lib/videoTransport";
import { stepLabel, stepLines } from "./useRemoteControl";

const MAX_LINES = 4;

interface Player {
  liveSong: ApiItem | null;
  liveStepAt: number;
  stepLive: (itemId: string, move: "next" | "prev" | number) => void;
}

interface FeedVideo {
  id: string;
  view: VideoTransportView;
  setPlaying: (playing: boolean) => void;
}

interface Options {
  player: Player;
  config: OutputConfig;
  blackout: boolean;
  video: FeedVideo | null;
}

export function usePodiumFeed({ player, config, blackout, video }: Options) {
  const { t, lang } = useI18n();
  const live = player.liveSong;

  const tiles = useMemo<PodiumTile[]>(() => {
    if (!live) return [];
    if (live.isGraphic && live.graphicMeta) {
      return live.graphicMeta.images.map((image, i) => ({
        label: String(i + 1),
        image: `media/${image.thumb}`,
        ...(isVideoImage(image) ? { video: image.duration ?? 0 } : {}),
      }));
    }
    const plan = planFor(live, config);
    return plan.steps.map((step, index) => ({
      label: stepLabel(live, plan, index, t.remote.slide, t.sectionTypes),
      lines: stepLines(live, step).slice(0, MAX_LINES),
    }));
  }, [live, config, t.remote.slide, t.sectionTypes]);

  const videoId = video?.id ?? "";
  const view = video?.view;
  const feedVideo = useMemo<PodiumVideo | null>(
    () =>
      videoId && view
        ? {
            id: videoId,
            playing: view.transport.playing,
            position: view.transport.position,
            duration: view.duration,
            at: view.transport.at,
          }
        : null,
    [videoId, view],
  );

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
            video: feedVideo,
            lang,
          }
        : {
            kind: null,
            title: "",
            deck: "",
            tiles: [],
            index: -1,
            blackout,
            video: null,
            lang,
          },
    [live, tiles, player.liveStepAt, blackout, feedVideo, lang],
  );

  const sent = useRef("");
  useEffect(() => {
    const encoded = JSON.stringify(feed);
    if (encoded === sent.current) return;
    sent.current = encoded;
    window.api?.podiumFeed?.(feed);
  }, [feed]);

  const latestVideo = useRef(video);
  const latest = useRef(player);
  useEffect(() => {
    latest.current = player;
    latestVideo.current = video;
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
        } else if (cmd.action === "play" || cmd.action === "pause") {
          const current = latestVideo.current;
          if (current && current.id === cmd.video) {
            current.setPlaying(cmd.action === "play");
          }
        }
      }),
    [],
  );
}
