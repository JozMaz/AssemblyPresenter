"use client";

import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LiveListening } from "../hooks/useLiveListening";
import { useI18n } from "../lib/i18n/context";
import { type LiveSuggestion, type LiveTone, TONE_COLORS, liveTone } from "../lib/live";
import Dropdown, { type DropdownOption } from "./Dropdown";
import Icon from "./Icon";
import LiveTranscript from "./LiveTranscript";

interface LivePanelProps {
  live: LiveListening;
  offline: boolean;
  bookName: (book: number) => string;
  onOpen: (item: LiveSuggestion) => void;
}

const FRESH_MS = 4000;
const MOVE_EASE = "transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1)";

const TONES: Record<LiveTone, { card: string; fresh: string; stripe: string; accent: string }> = {
  match: {
    card: "border-tone-match/25 bg-tone-match/[0.04] hover:bg-tone-match/10",
    fresh: "border-tone-match/70 bg-tone-match/10",
    stripe: "bg-tone-match",
    accent: "text-tone-match",
  },
  ai: {
    card: "border-tone-ai/30 bg-tone-ai/[0.05] hover:bg-tone-ai/10",
    fresh: "border-tone-ai bg-tone-ai/15",
    stripe: "bg-tone-ai",
    accent: "text-tone-ai",
  },
};

function useCardMoves(order: string) {
  const cards = useRef(new Map<string, HTMLElement>());
  const tops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, number>();
    for (const [id, el] of cards.current) {
      const top = el.offsetTop;
      next.set(id, top);
      const before = tops.current.get(id);
      if (reduce || before === undefined || before === top) continue;
      el.style.setProperty("transition", "none");
      el.style.setProperty("transform", `translateY(${before - top}px)`);
      el.getBoundingClientRect();
      el.style.setProperty("transition", MOVE_EASE);
      el.style.setProperty("transform", "");
    }
    tops.current = next;
  }, [order]);

  return (id: string) => (el: HTMLElement | null) => {
    if (el) cards.current.set(id, el);
    else cards.current.delete(id);
  };
}

function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function parseClock(text: string): number | null {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

function ago(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 5) return "";
  if (seconds < 60) return `${seconds} s`;
  return `${Math.round(seconds / 60)} min`;
}

export default function LivePanel({ live, offline, bookName, onOpen }: LivePanelProps) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [startText, setStartText] = useState(() => clock(live.fileStart));
  const fileInput = useRef<HTMLInputElement>(null);
  const order = live.suggestions.map((item) => item.id).join("|");
  const cardRef = useCardMoves(order);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const inputOptions = useMemo<DropdownOption<string>[]>(
    () => [
      {
        value: "",
        label: live.defaultInputName
          ? `${t.live.defaultInput} · ${live.defaultInputName}`
          : t.live.defaultInput,
      },
      ...live.inputs.map((input) => ({ value: input.id, label: input.label })),
    ],
    [live.inputs, live.defaultInputName, t.live.defaultInput],
  );

  const label = (item: LiveSuggestion) => {
    if (item.kind === "sermon") return item.title;
    const verse = item.verse === null ? "" : `:${item.verse}`;
    const end = item.verseEnd ? `–${item.verseEnd}` : "";
    return `${bookName(item.book)} ${item.chapter + 1}${verse}${end}`;
  };

  const statusText =
    live.state === "error" && live.reason === "mic"
      ? t.live.micDenied
      : t.live.states[live.state];

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      <div className="shrink-0 flex items-center gap-2 px-3 py-2">
        <button
          onClick={() => (live.listening ? void live.stop() : void live.start())}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
            live.listening
              ? "bg-primary text-white hover:opacity-90"
              : "border border-border bg-surface-secondary text-text-primary hover:bg-surface-hover"
          }`}
        >
          <Icon name={live.listening ? "MicOff" : "Mic"} size={14} />
          {live.listening ? t.live.stop : t.live.listen}
        </button>
        {live.fileName ? (
          <span className="inline-flex items-center gap-1 max-w-44 min-w-0 shrink px-2 py-1 text-xs rounded-md border border-border bg-surface-secondary text-text-primary">
            <Icon name="FileMusic" size={13} className="shrink-0 text-text-muted" />
            <span className="truncate">{live.fileName}</span>
            <button
              onClick={() => live.chooseFile(null)}
              title={t.live.removeFile}
              className="shrink-0 rounded text-text-muted hover:text-text-primary"
            >
              <Icon name="X" size={12} />
            </button>
          </span>
        ) : (
          <Dropdown
            value={live.inputId}
            options={inputOptions}
            onChange={live.changeInput}
            className="w-44 shrink min-w-0"
          />
        )}
        <button
          onClick={() => fileInput.current?.click()}
          title={t.live.fromFile}
          className="shrink-0 p-1 rounded text-text-muted hover:bg-surface-hover hover:text-text-primary"
        >
          <Icon name="FileMusic" size={15} />
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="audio/*,video/*"
          className="hidden"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) live.chooseFile(picked);
            event.target.value = "";
          }}
        />
        <div className="w-16 h-1.5 rounded-full bg-surface-secondary overflow-hidden shrink-0" title={t.live.input}>
          <div
            className="h-full bg-primary transition-[width] duration-100"
            style={{ width: `${Math.round(live.level * 100)}%` }}
          />
        </div>
        <span className="text-[11px] text-text-muted truncate" title={statusText}>
          {statusText}
          {live.listening && !live.sermonsReady ? ` · ${t.live.loadingSermons}` : ""}
        </span>
        <div className="flex-1" />
        <button
          onClick={live.clear}
          disabled={live.suggestions.length === 0}
          title={t.live.clear}
          className="p-1 rounded text-text-muted hover:bg-surface-hover hover:text-text-primary disabled:opacity-40"
        >
          <Icon name="ListX" size={15} />
        </button>
      </div>
      {live.fileName && (
        <div className="shrink-0 flex items-center gap-2 px-3 pb-2 text-[11px] text-text-muted">
          <span>{t.live.startAt}</span>
          <input
            value={startText}
            disabled={live.listening}
            onChange={(event) => {
              setStartText(event.target.value);
              const seconds = parseClock(event.target.value);
              if (seconds !== null) live.setFileStart(seconds);
            }}
            onBlur={() => setStartText(clock(live.fileStart))}
            className="w-16 px-1.5 py-0.5 rounded border border-border bg-surface-secondary text-text-primary tabular-nums disabled:opacity-50"
          />
          {live.filePosition && (
            <span className="tabular-nums">
              {clock(live.filePosition.at)} / {clock(live.filePosition.duration)}
            </span>
          )}
          <div className="flex-1" />
          <button
            onClick={() => live.setMonitor(!live.monitor)}
            title={t.live.monitorHint}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors ${
              live.monitor
                ? "border-primary text-primary"
                : "border-border text-text-muted hover:text-text-primary"
            }`}
          >
            <Icon name={live.monitor ? "Volume2" : "VolumeX"} size={13} />
            {t.live.monitor}
          </button>
        </div>
      )}
      {offline && (
        <div
          role="alert"
          className="shrink-0 mx-2 mb-2 flex items-start gap-2 px-2.5 py-1.5 rounded-md border border-amber-500/60 bg-amber-500/10"
        >
          <Icon name="WifiOff" size={15} className="shrink-0 mt-px text-amber-500" />
          <div className="min-w-0 text-xs leading-snug">
            <p className="font-semibold text-text-primary">{t.live.offlineTitle}</p>
            <p className="text-text-secondary">{t.live.offlineHint}</p>
          </div>
        </div>
      )}
      {live.listening && (
        <div className="live-transcript-slot shrink-0 relative z-10 mx-2 mb-2">
          <div className="live-transcript-card absolute inset-x-0 top-0 px-2.5 py-1 rounded-md">
            <LiveTranscript transcript={live.transcript} placeholder={t.live.waiting} toLatest={t.live.toLatest} />
          </div>
        </div>
      )}
      <div className="relative flex-1 min-h-0 overflow-y-auto px-2 pb-2 flex flex-col gap-1">
        {live.suggestions.length === 0 ? (
          <p className="m-auto max-w-xs text-center text-xs text-text-muted px-4">{t.live.empty}</p>
        ) : (
          live.suggestions.map((item) => {
            const fresh = now - item.first < FRESH_MS;
            const ai = item.via === "meaning";
            const toneName = liveTone(item.via);
            const tone = TONES[toneName];
            const since = ago(now - item.hit);
            return (
              <button
                key={item.id}
                ref={cardRef(item.id)}
                onClick={() => onOpen(item)}
                title={t.live.openHint}
                className={`live-card-in relative shrink-0 text-left rounded-md border pl-3.5 pr-2.5 py-1 transition-colors ${
                  fresh ? tone.fresh : tone.card
                }`}
              >
                <span
                  aria-hidden
                  className={`absolute left-1 top-1 bottom-1 w-[3px] rounded-full ${tone.stripe}`}
                />
                {item.hits > 1 && (
                  <span
                    key={item.hit}
                    aria-hidden
                    className="live-pulse"
                    style={{ "--pulse": TONE_COLORS[toneName] } as CSSProperties}
                  />
                )}
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon
                    name={ai ? "Sparkles" : item.kind === "sermon" ? "BookOpenText" : "BookMarked"}
                    size={12}
                    className={`shrink-0 ${tone.accent}`}
                  />
                  <span className="text-xs font-semibold text-text-primary truncate">
                    {label(item)}
                  </span>
                  {item.kind === "sermon" && (
                    <span className="text-[10px] text-text-muted shrink-0">
                      {item.date} · {t.live.paragraph(item.pnum)}
                    </span>
                  )}
                  <span
                    className={`ml-auto shrink-0 flex items-center gap-1 text-[10px] uppercase tracking-wide ${tone.accent}`}
                  >
                    {ai && (
                      <span className="px-1 rounded bg-tone-ai text-white font-bold leading-4">AI</span>
                    )}
                    {t.live.via[item.via]}
                    {since && (
                      <span className="normal-case tracking-normal text-text-muted">· {since}</span>
                    )}
                  </span>
                </div>
                {item.text && (
                  <p className="mt-px text-[11.5px] leading-[1.3] text-text-secondary line-clamp-2">
                    {item.text}
                  </p>
                )}
                {item.heard && (
                  <p className="mt-px text-[11px] leading-[1.3] text-text-muted italic truncate">
                    {t.live.heard}: „{item.heard}”
                  </p>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
