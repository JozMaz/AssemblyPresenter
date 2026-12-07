"use client";

import { useEffect, useRef } from "react";
import { mediaUrl } from "../lib/graphics";
import {
  followTransport,
  SYNC_INTERVAL_MS,
  type VideoTransport,
} from "../lib/videoTransport";

const FADE_OUT_MS = 250;
const FADE_STEPS = 10;

function createAudio(file: string): HTMLAudioElement {
  const audio = document.createElement("audio");
  audio.preload = "auto";
  audio.hidden = true;
  audio.dataset.videoAudio = file;
  audio.src = mediaUrl(file);
  document.body.appendChild(audio);
  return audio;
}

function release(audio: HTMLAudioElement) {
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  audio.remove();
}

function fadeOutAndRelease(audio: HTMLAudioElement) {
  if (audio.paused) {
    release(audio);
    return;
  }
  const start = audio.volume;
  let step = 0;
  const timer = setInterval(() => {
    step++;
    audio.volume = Math.max(0, start * (1 - step / FADE_STEPS));
    if (step < FADE_STEPS) return;
    clearInterval(timer);
    release(audio);
  }, FADE_OUT_MS / FADE_STEPS);
}

export function useVideoAudio(transport: VideoTransport) {
  const current = useRef<{ file: string; audio: HTMLAudioElement } | null>(
    null,
  );

  useEffect(() => {
    if (current.current?.file === transport.file) return;
    if (current.current) fadeOutAndRelease(current.current.audio);
    current.current = transport.file
      ? { file: transport.file, audio: createAudio(transport.file) }
      : null;
  }, [transport.file]);

  useEffect(() => {
    const entry = current.current;
    if (!entry || entry.file !== transport.file) return;
    const follow = () => followTransport(entry.audio, transport, Date.now());
    follow();
    const loop = setInterval(follow, SYNC_INTERVAL_MS);
    const lead = transport.at - Date.now();
    const start =
      transport.playing && lead > 0 ? setTimeout(follow, lead) : undefined;
    return () => {
      clearInterval(loop);
      clearTimeout(start);
    };
  }, [transport]);

  useEffect(
    () => () => {
      if (current.current) release(current.current.audio);
      current.current = null;
    },
    [],
  );
}
