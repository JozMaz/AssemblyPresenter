"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Icon, { type IconName } from "../components/Icon";
import { useI18n } from "../lib/i18n/context";
import { isLang } from "../lib/i18n";
import type { DisplayGroup } from "../lib/outputProfiles";
import type { RemoteAnswer } from "../lib/remoteTypes";
import MobileLibrary from "./Library";
import {
  EMPTY_REMOTE_STATE,
  type RemoteCommand,
  type RemoteState,
} from "../lib/remoteTypes";
import { getThemePref, resolveTheme, setThemePref } from "../lib/theme";

// Served from the app's own port in a build; from the Next dev server while
// developing, where the commands still have to reach the Electron process.
const DEV_UI_PORT = "3002";
const REMOTE_PORT = "7800";

const apiBase = () => {
  if (typeof window === "undefined") return "";
  const { protocol, hostname, port } = window.location;
  return port === DEV_UI_PORT ? `${protocol}//${hostname}:${REMOTE_PORT}` : "";
};

type Link = "connecting" | "open" | "lost";

// The page is loaded before it can know which way the phone is set, so the
// theme is read the same way the rest of the app reads its language: from
// outside React, with the dark default standing in until the phone answers.
const themeListeners = new Set<() => void>();

const subscribeTheme = (onChange: () => void) => {
  themeListeners.add(onChange);
  return () => {
    themeListeners.delete(onChange);
  };
};

const isDarkNow = () => resolveTheme(getThemePref()) === "dark";

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    type Sentinel = { release: () => Promise<void> };
    let sentinel: Sentinel | null = null;
    let dropped = false;

    const request = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<Sentinel> };
        };
        sentinel = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        /* denied or unsupported — the screen just dims as usual */
      }
    };

    // The lock is dropped whenever the page hides, so it is taken again on
    // the way back or the phone would sleep after the first glance away.
    const onVisible = () => {
      if (document.visibilityState === "visible" && !dropped) void request();
    };

    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      dropped = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
    };
  }, [active]);
}

export default function MobilePage() {
  const { t, lang, setLang } = useI18n();
  const [state, setState] = useState<RemoteState>(EMPTY_REMOTE_STATE);
  const [link, setLink] = useState<Link>("connecting");
  const [follow, setFollow] = useState(true);
  const [tab, setTab] = useState<"live" | "library">("live");
  const [group, setGroup] = useState<DisplayGroup>("songs");
  const [staged, setStaged] = useState<string | null>(null);
  const dark = useSyncExternalStore(subscribeTheme, isDarkNow, () => true);

  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useWakeLock(link === "open");

  const toggleTheme = () => {
    setThemePref(dark ? "light" : "dark");
    for (const notify of themeListeners) notify();
  };

  useEffect(() => {
    document.documentElement.dataset.remote = "1";
    return () => {
      delete document.documentElement.dataset.remote;
    };
  }, []);

  useEffect(() => {
    const source = new EventSource(`${apiBase()}/mobile/events`);
    source.onopen = () => setLink("open");
    source.onerror = () => setLink("lost");
    source.addEventListener("state", (e) => {
      setLink("open");
      const patch = JSON.parse((e as MessageEvent).data) as RemoteState;
      setState((prev) => ({
        ...prev,
        ...patch,
        steps: patch.steps ?? prev.steps,
      }));
    });
    return () => source.close();
  }, []);

  useEffect(() => {
    if (isLang(state.lang) && state.lang !== lang) setLang(state.lang);
  }, [state.lang, lang, setLang]);

  // A different item means a different list, so following starts over.
  const [followedItem, setFollowedItem] = useState(state.itemKey);
  if (followedItem !== state.itemKey) {
    setFollowedItem(state.itemKey);
    setFollow(true);
  }

  const ask = useCallback(
    async (body: Record<string, unknown>): Promise<RemoteAnswer | null> => {
      try {
        const res = await fetch(`${apiBase()}/mobile/ask`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        return res.ok ? ((await res.json()) as RemoteAnswer) : null;
      } catch {
        setLink("lost");
        return null;
      }
    },
    [],
  );

  const send = useCallback((cmd: RemoteCommand) => {
    navigator.vibrate?.(8);
    void fetch(`${apiBase()}/mobile/cmd`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cmd),
      keepalive: true,
    }).catch(() => setLink("lost"));
  }, []);

  // Optimistic: the highlight moves on touch and the answer from the app
  // corrects it a few milliseconds later, so a slow moment on the wi-fi never
  // looks like a press that did not land.
  const step = (dir: "next" | "prev") => {
    setFollow(true);
    setState((prev) => {
      const last = (prev.steps?.length ?? 0) - 1;
      if (last < 0) return prev;
      const next = prev.stepIndex + (dir === "next" ? 1 : -1);
      return { ...prev, stepIndex: Math.max(0, Math.min(last, next)) };
    });
    send({ type: "part", dir });
  };

  const jump = (dir: "next" | "prev") => {
    setFollow(true);
    send({ type: "section", dir });
  };

  const goto = (index: number) => {
    setFollow(true);
    setState((prev) => ({ ...prev, stepIndex: index }));
    send({ type: "goto", index });
  };

  useEffect(() => {
    // Measuring a hidden list gives zeroes, which would scroll it to the top
    // behind the operator's back and leave it there.
    if (!follow || tab !== "live") return;
    const el = activeRef.current;
    const list = listRef.current;
    if (!el || !list) return;
    // A third down the frame rather than centred: what comes next matters as
    // much as what is on now.
    const target = el.offsetTop - list.clientHeight / 3;
    list.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [state.stepIndex, state.itemKey, follow, tab]);

  // Opening from the library only stages: the outputs keep what they show
  // until Show is pressed, so a stray tap in a pocket cannot change the screen.
  const open = (ref: string, live: boolean) => {
    navigator.vibrate?.(8);
    send({ type: "open", ref, live });
    setStaged(live ? null : ref);
    if (live) setTab("live");
  };

  const showStaged = () => {
    if (!staged) return;
    open(staged, true);
  };

  const steps = state.steps ?? [];
  const offline = link !== "open";

  return (
    <div className="fixed inset-0 flex flex-col bg-background text-text-primary overscroll-none select-none">
      <header
        className={`shrink-0 px-3 pt-3 pb-2 border-b border-border transition-colors ${
          state.blackout ? "bg-danger/20" : ""
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              offline ? "bg-danger animate-pulse" : "bg-success"
            }`}
          />
          <h1 className="flex-1 min-w-0 truncate text-sm font-semibold">
            {offline
              ? link === "lost"
                ? t.remote.reconnecting
                : t.remote.disconnected
              : state.title || t.remote.waiting}
          </h1>
          {state.title && (
            <span
              className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide ${
                state.live
                  ? "bg-success/20 text-success"
                  : "bg-surface-secondary text-text-muted"
              }`}
            >
              {state.live ? t.remote.live : t.remote.ready}
            </span>
          )}
          <button
            onClick={toggleTheme}
            className="shrink-0 w-8 h-8 flex items-center justify-center rounded text-text-secondary"
          >
            <Icon name={dark ? "Moon" : "Sun"} size={15} />
          </button>
          <button
            onClick={() => send({ type: "blackout" })}
            className={`shrink-0 h-8 px-2.5 flex items-center gap-1 rounded border text-[11px] font-semibold ${
              state.blackout
                ? "bg-danger border-danger text-white"
                : "border-border text-text-secondary"
            }`}
          >
            <Icon name="Square" size={11} />
            {t.remote.blackout}
          </button>
        </div>
        {state.position && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-0.5 rounded-full bg-border-secondary overflow-hidden">
              <div
                className="h-full bg-primary transition-[width] duration-200"
                style={{
                  width: `${steps.length ? ((state.stepIndex + 1) / steps.length) * 100 : 0}%`,
                }}
              />
            </div>
            <span className="text-[10px] font-mono tabular-nums text-text-muted">
              {state.position}
            </span>
          </div>
        )}
      </header>

      {tab === "library" && (
        <MobileLibrary
          ask={ask}
          onOpen={open}
          group={group}
          onChangeGroup={setGroup}
          stagedRef={staged}
        />
      )}

      {/* Following is dropped by the hand, not by the scroll position: a long
          smooth jump keeps scrolling well after it was asked for, and reading
          that as "the operator took over" would strand the list. */}
      <div
        hidden={tab !== "live"}
        ref={listRef}
        onTouchMove={() => setFollow(false)}
        onWheel={() => setFollow(false)}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2"
      >
        {steps.map((s, i) => {
          const active = i === state.stepIndex;
          return (
            <div key={i}>
              {s.sectionStart && (
                <div className="flex items-center gap-2 pt-3 pb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                    {s.label}
                  </span>
                  <span className="flex-1 h-px bg-border-secondary" />
                </div>
              )}
              <button
                ref={active ? activeRef : undefined}
                onClick={() => goto(i)}
                className={`w-full text-left px-3 py-2.5 rounded-lg mb-1 leading-snug transition-colors ${
                  active
                    ? "bg-primary/15 border-l-4 border-primary pl-2 text-text-primary"
                    : "text-text-secondary"
                }`}
              >
                {s.lines.length ? (
                  s.lines.map((line, n) => (
                    <span key={n} className="block truncate text-[15px]">
                      {line}
                    </span>
                  ))
                ) : (
                  <span className="block text-[15px] opacity-40">—</span>
                )}
              </button>
            </div>
          );
        })}
        {steps.length === 0 && (
          <p className="mt-16 text-center text-xs text-text-muted px-6">
            {t.remote.waiting}
          </p>
        )}
      </div>

      {tab === "live" && !follow && steps.length > 0 && (
        <button
          onClick={() => setFollow(true)}
          className="absolute bottom-24 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-primary text-white text-[11px] font-semibold shadow-lg flex items-center gap-1"
        >
          <Icon name="ArrowDown" size={12} />
          {t.remote.backToLive}
        </button>
      )}

      {staged && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-t border-border bg-surface-secondary">
          <span className="flex-1 min-w-0 text-[10px] font-semibold uppercase tracking-wide text-text-muted truncate">
            {t.remote.staged}
          </span>
          <button
            onClick={showStaged}
            className="shrink-0 px-4 h-9 rounded-lg bg-success text-white text-[13px] font-bold"
          >
            {t.remote.show}
          </button>
        </div>
      )}

      <nav className="shrink-0 flex gap-1 p-1 border-t border-border bg-surface">
        <StepButton
          onPress={() => jump("prev")}
          label={state.coarseLabel}
          caption={state.prevSection}
          icon="ChevronsLeft"
          wide={false}
        />
        <StepButton onPress={() => step("prev")} icon="ChevronLeft" wide />
        <StepButton onPress={() => step("next")} icon="ChevronRight" wide />
        <StepButton
          onPress={() => jump("next")}
          label={state.coarseLabel}
          caption={state.nextSection}
          icon="ChevronsRight"
          wide={false}
        />
      </nav>

      <div className="shrink-0 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]">
        {(
          [
            ["live", t.remote.tabLive, "Play"],
            ["library", t.remote.tabLibrary, "Library"],
          ] as const
        ).map(([value, label, icon]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={`flex-1 h-11 flex items-center justify-center gap-1.5 text-[12px] font-semibold ${
              tab === value ? "text-primary" : "text-text-muted"
            }`}
          >
            <Icon name={icon} size={14} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepButton({
  onPress,
  icon,
  label,
  caption,
  wide,
}: {
  onPress: () => void;
  icon: IconName;
  label?: string;
  caption?: string;
  wide: boolean;
}) {
  return (
    <button
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      title={caption}
      className={`h-16 rounded-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-transform ${
        wide
          ? "flex-3 bg-primary text-white"
          : "flex-2 border border-border text-text-secondary"
      }`}
    >
      <Icon name={icon} size={wide ? 26 : 18} />
      {label && (
        <span className="text-[9px] uppercase tracking-wide opacity-70">
          {label}
        </span>
      )}
    </button>
  );
}
