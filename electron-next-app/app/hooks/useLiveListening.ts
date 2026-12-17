"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LS_KEYS } from "../lib/constants";
import { type LiveState, type LiveSuggestion, type LiveTranscript, mergeTranscript } from "../lib/live";
import { usePersistedState } from "./usePersistedState";

const SAMPLE_RATE = 16000;
const FRAME_SAMPLES = 1920;

const TAP_SOURCE = `
class PcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(${FRAME_SAMPLES});
    this.filled = 0;
    this.energy = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      const sample = Math.max(-1, Math.min(1, channel[i]));
      this.buffer[this.filled++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      this.energy += sample * sample;
      if (this.filled === this.buffer.length) {
        const frame = this.buffer;
        this.port.postMessage(
          { pcm: frame.buffer, level: Math.sqrt(this.energy / frame.length) },
          [frame.buffer],
        );
        this.buffer = new Int16Array(${FRAME_SAMPLES});
        this.filled = 0;
        this.energy = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-tap", PcmTap);
`;

export interface AudioInput {
  id: string;
  label: string;
}

interface Capture {
  context: AudioContext;
  stream: MediaStream | null;
  media: HTMLAudioElement | null;
  mediaUrl: string | null;
  monitor: GainNode | null;
}

export interface FilePosition {
  at: number;
  duration: number;
}

const EMPTY_TRANSCRIPT: LiveTranscript = { final: "", partial: "", offset: 0 };

function waitForMetadata(media: HTMLAudioElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (media.readyState >= 1) {
      resolve();
      return;
    }
    media.onloadedmetadata = () => resolve();
    media.onerror = () => reject(new Error("file"));
  });
}

export function useLiveListening(preferredBible: string) {
  const [state, setState] = useState<LiveState>("idle");
  const [reason, setReason] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<LiveTranscript>(EMPTY_TRANSCRIPT);
  const [suggestions, setSuggestions] = useState<LiveSuggestion[]>([]);
  const [level, setLevel] = useState(0);
  const [inputs, setInputs] = useState<AudioInput[]>([]);
  const [defaultInputName, setDefaultInputName] = useState<string | null>(null);
  const [inputId, setInputId] = usePersistedState<string>(
    LS_KEYS.liveInput,
    "",
    (raw) => raw ?? "",
  );
  const [sermonsReady, setSermonsReady] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileStart, setFileStart] = useState(0);
  const [filePosition, setFilePosition] = useState<FilePosition | null>(null);
  const [monitor, setMonitorState] = useState(false);
  const capture = useRef<Capture | null>(null);
  const active = useRef(false);
  const stopRef = useRef<(() => Promise<void>) | null>(null);

  const refreshInputs = useCallback(() => {
    navigator.mediaDevices
      ?.enumerateDevices?.()
      .then((devices) => {
        const audio = devices.filter((device) => device.kind === "audioinput");
        const fallback = audio.find((device) => device.deviceId === "default");
        setDefaultInputName(fallback?.label.replace(/^[^-]*-\s*/, "").trim() || null);
        setInputs(
          audio
            .filter((device) => device.deviceId !== "default")
            .map((device, index) => ({
              id: device.deviceId,
              label: device.label || `Input ${index + 1}`,
            })),
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const devices = navigator.mediaDevices;
    devices?.addEventListener?.("devicechange", refreshInputs);
    const timer = setTimeout(refreshInputs, 0);
    return () => {
      clearTimeout(timer);
      devices?.removeEventListener?.("devicechange", refreshInputs);
    };
  }, [refreshInputs]);

  useEffect(() => {
    return window.api?.onLiveEvent?.((event) => {
      if (event.type === "status") {
        if (!active.current && event.state !== "stopped") return;
        setState(event.state);
        setReason(event.state === "error" ? (event.reason ?? null) : null);
      } else if (event.type === "transcript") {
        if (!active.current) return;
        const next = { final: event.final, partial: event.partial, offset: event.offset ?? 0 };
        setTranscript((previous) => mergeTranscript(previous, next));
      } else if (event.type === "suggestions") {
        if (!active.current) return;
        setSuggestions(event.items);
      } else if (event.type === "loaded" && event.part === "sermons") {
        setSermonsReady(true);
      }
    });
  }, []);

  useEffect(() => {
    window.api?.liveBible?.(preferredBible);
  }, [preferredBible]);

  const releaseCapture = useCallback(() => {
    const current = capture.current;
    capture.current = null;
    current?.stream?.getTracks().forEach((track) => track.stop());
    if (current?.media) {
      current.media.onended = null;
      current.media.ontimeupdate = null;
      current.media.pause();
    }
    if (current?.mediaUrl) URL.revokeObjectURL(current.mediaUrl);
    void current?.context.close().catch(() => {});
    setLevel(0);
  }, []);

  const stop = useCallback(async () => {
    active.current = false;
    releaseCapture();
    await window.api?.liveStop?.();
    setState("stopped");
    setTranscript(EMPTY_TRANSCRIPT);
  }, [releaseCapture]);

  useEffect(() => {
    stopRef.current = stop;
  }, [stop]);

  const start = useCallback(async () => {
    if (active.current) return;
    active.current = true;
    setState("starting");
    setReason(null);
    const context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
    const current: Capture = { context, stream: null, media: null, mediaUrl: null, monitor: null };
    capture.current = current;
    try {
      const url = URL.createObjectURL(new Blob([TAP_SOURCE], { type: "application/javascript" }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      let source: AudioNode;
      if (file) {
        current.mediaUrl = URL.createObjectURL(file);
        const media = new Audio(current.mediaUrl);
        media.preload = "auto";
        current.media = media;
        await waitForMetadata(media);
        media.currentTime = Math.min(fileStart, Math.max(0, media.duration - 1));
        source = context.createMediaElementSource(media);
        const monitorGain = context.createGain();
        monitorGain.gain.value = monitor ? 1 : 0;
        source.connect(monitorGain);
        monitorGain.connect(context.destination);
        current.monitor = monitorGain;
        let lastTick = 0;
        media.ontimeupdate = () => {
          const now = performance.now();
          if (now - lastTick < 500) return;
          lastTick = now;
          setFilePosition({ at: media.currentTime, duration: media.duration });
        };
        media.onended = () => void stopRef.current?.();
      } else {
        current.stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: inputId ? { exact: inputId } : undefined,
            channelCount: 1,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        source = context.createMediaStreamSource(current.stream);
      }
      if (capture.current !== current) {
        current.stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      const tap = new AudioWorkletNode(context, "pcm-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(tap);
      tap.connect(mute);
      mute.connect(context.destination);
      let lastLevel = 0;
      tap.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
        if (!active.current) return;
        window.api?.liveAudio?.(event.data.pcm);
        const now = performance.now();
        if (now - lastLevel > 100) {
          lastLevel = now;
          setLevel(Math.min(1, event.data.level * 4));
        }
      };
      await window.api?.liveStart?.({ preferredBible });
      if (capture.current !== current) return;
      await context.resume();
      if (current.media) await current.media.play();
      refreshInputs();
    } catch (err) {
      if (capture.current !== current) return;
      active.current = false;
      releaseCapture();
      setState("error");
      setReason(err instanceof Error && err.name === "NotAllowedError" ? "mic" : String(err));
    }
  }, [file, fileStart, monitor, inputId, preferredBible, refreshInputs, releaseCapture]);

  const halt = useCallback(async () => {
    if (!active.current) return;
    active.current = false;
    releaseCapture();
    await window.api?.liveStop?.();
    setState("idle");
  }, [releaseCapture]);

  const changeInput = useCallback(
    (id: string) => {
      setInputId(id);
      void halt();
    },
    [halt, setInputId],
  );

  const chooseFile = useCallback(
    (next: File | null) => {
      void halt();
      setFile(next);
      setFilePosition(null);
    },
    [halt],
  );

  const setMonitor = useCallback((on: boolean) => {
    setMonitorState(on);
    const current = capture.current;
    current?.monitor?.gain.setValueAtTime(on ? 1 : 0, current.context.currentTime);
  }, []);

  const prepare = useCallback(() => {
    void window.api?.livePrepare?.();
  }, []);

  const clear = useCallback(() => {
    window.api?.liveClear?.();
    setSuggestions([]);
  }, []);

  useEffect(() => () => releaseCapture(), [releaseCapture]);

  return {
    state,
    reason,
    listening: state !== "idle" && state !== "stopped" && state !== "error",
    transcript,
    suggestions,
    level,
    inputs,
    defaultInputName,
    inputId,
    sermonsReady,
    start,
    stop,
    prepare,
    clear,
    changeInput,
    fileName: file?.name ?? null,
    fileStart,
    setFileStart,
    filePosition,
    chooseFile,
    monitor,
    setMonitor,
  };
}

export type LiveListening = ReturnType<typeof useLiveListening>;
