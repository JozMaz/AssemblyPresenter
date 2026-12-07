"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveListening } from "../hooks/useLiveListening";
import { useI18n } from "../lib/i18n/context";
import type { LiveSuggestion } from "../lib/live";
import Dropdown, { type DropdownOption } from "./Dropdown";
import Icon from "./Icon";

interface LivePanelProps {
  live: LiveListening;
  bookName: (book: number) => string;
  onOpen: (item: LiveSuggestion) => void;
}

const FRESH_MS = 4000;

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

export default function LivePanel({ live, bookName, onOpen }: LivePanelProps) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [startText, setStartText] = useState(() => clock(live.fileStart));
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const inputOptions = useMemo<DropdownOption<string>[]>(
    () => [
      { value: "", label: t.live.defaultInput },
      ...live.inputs.map((input) => ({ value: input.id, label: input.label })),
    ],
    [live.inputs, t.live.defaultInput],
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
    <div className="h-full flex flex-col bg-surface overflow-hidden border-t border-border">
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
        <span className="text-[11px] text-text-muted truncate">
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
      {live.listening && (
        <div className="shrink-0 px-3 pb-2 text-[11px] leading-snug text-text-muted whitespace-nowrap overflow-hidden flex justify-end" dir="ltr">
          <span className="truncate" style={{ direction: "rtl", unicodeBidi: "plaintext" }}>
            {live.transcript.final}
            <span className="opacity-60">{live.transcript.partial}</span>
          </span>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 flex flex-col gap-1.5">
        {live.suggestions.length === 0 ? (
          <p className="m-auto max-w-xs text-center text-xs text-text-muted px-4">{t.live.empty}</p>
        ) : (
          live.suggestions.map((item) => {
            const fresh = now - item.first < FRESH_MS;
            const ai = item.via === "meaning";
            return (
              <button
                key={item.id}
                onClick={() => onOpen(item)}
                title={t.live.openHint}
                className={`text-left rounded-md border px-2.5 py-2 transition-colors ${
                  ai
                    ? fresh
                      ? "border-fuchsia-500 bg-fuchsia-500/15"
                      : "border-fuchsia-500/40 bg-fuchsia-500/5 hover:bg-fuchsia-500/10"
                    : fresh
                      ? "border-primary bg-surface-secondary"
                      : "border-border bg-surface hover:bg-surface-hover"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon
                    name={ai ? "Sparkles" : item.kind === "sermon" ? "BookOpenText" : "BookMarked"}
                    size={13}
                    className={`shrink-0 ${ai ? "text-fuchsia-400" : "text-text-muted"}`}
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
                    className={`ml-auto shrink-0 text-[10px] uppercase tracking-wide ${
                      ai ? "text-fuchsia-400" : "text-text-muted"
                    }`}
                  >
                    {ai && (
                      <span className="mr-1 px-1 py-px rounded bg-fuchsia-500 text-white font-bold">AI</span>
                    )}
                    {t.live.via[item.via]}
                    {ago(now - item.first) ? ` · ${ago(now - item.first)}` : ""}
                  </span>
                </div>
                {item.text && (
                  <p className="mt-1 text-xs text-text-secondary line-clamp-2">{item.text}</p>
                )}
                {item.heard && (
                  <p className="mt-1 text-[11px] text-text-muted italic truncate">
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
