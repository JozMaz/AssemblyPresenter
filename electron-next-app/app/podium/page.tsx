"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import AppLogo from "../components/AppLogo";
import ConfirmDialog from "../components/ConfirmDialog";
import Icon from "../components/Icon";
import { useAppUpdate } from "../hooks/useAppUpdate";
import { isLang } from "../lib/i18n";
import { useI18n } from "../lib/i18n/context";
import {
  keyToStep,
  swipeToStep,
  type PodiumLinkReason,
  type PodiumState,
} from "../lib/podium";
import { InkEditor } from "../lib/ink/editor";
import { InkLink } from "../lib/ink/link";
import type { InkCommand } from "../lib/ink/model";
import { applyInkCommand } from "../lib/ink/remote";
import PodiumDraw from "./PodiumDraw";
import PodiumGrid from "./PodiumGrid";
import PodiumSetup from "./PodiumSetup";
import PodiumVideoBar from "./PodiumVideoBar";
import { usePodiumConnection } from "./usePodiumConnection";

const HOLD_MS = 600;
const REFUSED_FLASH_MS = 1200;

function createInk() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const session = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const editor = new InkEditor(session.slice(0, 8));
  const link = new InkLink(
    session,
    editor,
    async (batch) =>
      (await window.api?.podiumFrontInk?.(batch)) ?? { ok: false, reason: "offline" },
  );
  return { editor, link };
}

type Confirm = "change" | "exit" | null;

const REASON_ICONS = {
  offline: "WifiOff",
  notRunning: "MonitorOff",
  disabled: "ToggleLeft",
  unreachable: "Unplug",
  blocked: "ShieldAlert",
  notFound: "SearchX",
  server: "CircleAlert",
} as const satisfies Record<PodiumLinkReason, string>;

function blockedReason(state: PodiumState, t: ReturnType<typeof useI18n>["t"]): string | null {
  if (state.source === "none") return t.podium.nothing;
  if (!state.allowed) return t.podium.locked;
  if (state.blackout) return t.podium.blackout;
  return null;
}

export default function PodiumPage() {
  const { t, lang, setLang } = useI18n();
  const connection = usePodiumConnection();
  const { phase, state, link, send } = connection;
  const update = useAppUpdate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [refused, setRefused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenRef = useRef(fullscreen);
  const drawingRef = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStart = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  const refusedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => window.api?.onFullscreen?.(setFullscreen), []);

  useEffect(() => {
    document.documentElement.dataset.remote = "1";
    return () => {
      delete document.documentElement.dataset.remote;
    };
  }, []);

  useEffect(() => {
    if (isLang(state.lang) && state.lang !== lang) setLang(state.lang);
  }, [state.lang, lang, setLang]);

  const blocked = blockedReason(state, t);
  const live = phase === "connected" && link.state === "open";
  const [ink] = useState(createInk);
  const [drawing, setDrawing] = useState(false);
  const [quietEntry, setQuietEntry] = useState(false);
  const [drawingOwned, setDrawingOwned] = useState(false);
  const inkState = useSyncExternalStore(
    ink.link.subscribe,
    ink.link.getSnapshot,
    ink.link.getSnapshot,
  );
  const ownsDrawing = state.draw.owner === ink.link.session;
  if (drawing && live && ownsDrawing && !drawingOwned) setDrawingOwned(true);
  const drawingEnded =
    drawing &&
    (inkState === "lost" ||
      phase !== "connected" ||
      link.state === "revoked" ||
      (live && !state.draw.allowed && !state.locked) ||
      (live && drawingOwned && !ownsDrawing && state.draw.owner !== null));
  const switchDrawing = (on: boolean, quiet = false) => {
    setDrawingOwned(false);
    setDrawing(on);
    setQuietEntry(quiet);
  };
  if (drawingEnded) switchDrawing(false);

  useEffect(() => {
    if (!drawing) return;
    void ink.link.enter(quietEntry);
    return () => {
      void ink.link.leave();
    };
  }, [drawing, quietEntry, ink]);

  const inkTools = useSyncExternalStore(
    ink.editor.subscribe,
    ink.editor.getSnapshot,
    ink.editor.getSnapshot,
  );
  const inkActive = drawing && inkState === "ready";
  useEffect(() => {
    if (!live) return;
    void window.api?.podiumFrontInk?.({
      session: ink.link.session,
      seq: 0,
      status: { active: inkActive, ...inkTools },
    });
  }, [live, inkActive, inkTools, ink]);

  const commandRef = useRef<(command: InkCommand) => void>(() => {});
  useEffect(() => {
    commandRef.current = (command) => {
      if (command.action === "enter") {
        if (!drawing && phase === "connected") switchDrawing(true, true);
      } else if (command.action === "leave") {
        if (drawing) switchDrawing(false);
      } else if (drawing) applyInkCommand(ink.editor, command);
    };
  });
  useEffect(
    () => window.api?.onPodiumFrontInk?.((command) => commandRef.current(command)),
    [],
  );
  const trouble =
    phase === "connected" && link.state !== "open" && link.state !== "revoked"
      ? link.reason
      : null;
  const serverName = link.serverName || link.address;
  const canStep = live && blocked === null && !drawing;
  const blackedOut = phase === "connected" && link.state !== "revoked" && state.locked;
  const blackedOutRef = useRef(blackedOut);
  const [wasBlackedOut, setWasBlackedOut] = useState(blackedOut);
  if (blackedOut !== wasBlackedOut) {
    setWasBlackedOut(blackedOut);
    if (blackedOut) {
      setMenuOpen(false);
      setConfirm(null);
    }
  }

  const flashRefused = () => {
    setRefused(true);
    if (refusedTimer.current) clearTimeout(refusedTimer.current);
    refusedTimer.current = setTimeout(() => setRefused(false), REFUSED_FLASH_MS);
  };

  const step = (dir: "next" | "prev") => {
    if (!canStep) return;
    if (dir === "next" && state.ended) return;
    void send({ type: "step", dir }).then((ok) => {
      if (!ok) flashRefused();
    });
  };

  const jump = (index: number) => {
    if (!canStep || !state.canJump || swiped.current) return;
    void send({ type: "goto", index, deck: state.deck }).then((ok) => {
      if (!ok) flashRefused();
    });
  };

  const playVideo = (playing: boolean) => {
    if (!canStep || !state.video) return;
    void send({
      type: "video",
      action: playing ? "play" : "pause",
      video: state.video.id,
      deck: state.deck,
    }).then((ok) => {
      if (!ok) flashRefused();
    });
  };

  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
    blackedOutRef.current = blackedOut;
    drawingRef.current = drawing;
    fullscreenRef.current = fullscreen;
  });

  const toggleFullscreen = () => {
    void window.api?.podiumSetFullscreen?.(!fullscreenRef.current);
  };

  useEffect(() => {
    if (!blackedOut) return;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [blackedOut]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blackedOutRef.current) {
        e.preventDefault();
        return;
      }
      if (e.key === "F11") {
        e.preventDefault();
        if (!e.repeat) void window.api?.podiumSetFullscreen?.(!fullscreenRef.current);
        return;
      }
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, [contenteditable='true']")) return;
      if (document.querySelector("[data-modal]")) return;
      if (drawingRef.current && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        ink.editor.undo();
        return;
      }
      const dir = keyToStep(e.key);
      if (!dir) return;
      e.preventDefault();
      if (!e.repeat) stepRef.current(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ink]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (refusedTimer.current) clearTimeout(refusedTimer.current);
    },
    [],
  );

  const startHold = () => {
    if (blackedOut) return;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      if (!blackedOutRef.current) setMenuOpen(true);
    }, HOLD_MS);
  };
  const stopHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const sourceLabel = t.podium.sources[state.source];
  const drawingShown = live && state.draw.live;
  const drawingStatus = !live
    ? t.podium.lost
    : drawingShown
      ? t.podium.draw.onScreen
      : [t.podium.draw.offScreen, state.blackout ? t.podium.blackout : sourceLabel]
          .filter(Boolean)
          .join(" · ");
  const total = state.tiles.length;
  const position =
    state.index >= 0 && total > 0 ? `${state.index + 1} / ${total}` : total > 0 ? `– / ${total}` : "";

  const headline =
    phase === "setup"
      ? t.podium.title
      : phase === "pairing"
        ? t.podium.waitingApproval(connection.pairingWith)
        : phase === "loading"
          ? ""
          : link.state === "revoked"
            ? t.podium.revoked
            : link.state === "open"
              ? state.title || blocked || ""
              : link.state === "lost"
                ? t.podium.lost
                : t.podium.connecting(serverName);

  return (
    <>
      <div
        inert={blackedOut}
        className="fixed inset-0 flex flex-col bg-background text-text-primary select-none overscroll-none"
      >
        <header className="shrink-0 h-20 px-4 flex items-center gap-4 border-b border-border bg-surface">
          <button
            onPointerDown={startHold}
            onPointerUp={stopHold}
            onPointerLeave={stopHold}
            onPointerCancel={stopHold}
            onContextMenu={(e) => e.preventDefault()}
            title={t.podium.holdHint}
            aria-label={t.podium.menu}
            className="shrink-0 w-14 h-14 flex items-center justify-center rounded-lg touch-none"
          >
            <AppLogo className="w-11 h-11" />
          </button>
          <div className="flex-1 min-w-0">
            {!drawing && live && sourceLabel && (
              <div className="text-sm font-semibold uppercase tracking-wide text-primary">
                {sourceLabel}
              </div>
            )}
            <h1 className="text-2xl font-semibold truncate leading-tight">
              {drawing ? t.podium.draw.title : headline}
            </h1>
            {drawing && (
              <div
                data-draw-status={drawingShown ? "on" : "off"}
                className={`flex items-center gap-2 text-base font-semibold transition-colors duration-300 ${
                  drawingShown ? "text-success" : "text-amber-500"
                }`}
              >
                <Icon name={drawingShown ? "Eye" : "EyeOff"} size={18} className="shrink-0" />
                <span className="truncate">{drawingStatus}</span>
              </div>
            )}
          </div>
          {phase === "connected" && (
            <div className="shrink-0 flex items-center gap-2.5 text-base text-text-muted">
              <span
                className={`w-3.5 h-3.5 rounded-full ${
                  live ? "bg-success" : "bg-danger animate-pulse"
                }`}
              />
              <span className="max-w-[18rem] truncate">{serverName}</span>
            </div>
          )}
          {phase === "connected" && (drawing || (live && state.draw.allowed)) && (
            <button
              onClick={() => switchDrawing(!drawing)}
              data-podium-draw={drawing ? "on" : "off"}
              className={`shrink-0 h-14 px-6 flex items-center gap-3 rounded-xl text-xl font-semibold active:scale-[0.97] transition-[transform,background-color] ${
                drawing
                  ? "border-2 border-border text-text-primary hover:bg-surface-hover"
                  : "bg-primary text-white hover:bg-primary-hover"
              }`}
            >
              <Icon name={drawing ? "Presentation" : "PenLine"} size={28} />
              {drawing ? t.podium.draw.leave : t.podium.draw.enter}
            </button>
          )}
          <button
            onClick={toggleFullscreen}
            data-podium-fullscreen={fullscreen ? "on" : "off"}
            title={fullscreen ? t.podium.leaveFullscreen : t.podium.enterFullscreen}
            aria-label={fullscreen ? t.podium.leaveFullscreen : t.podium.enterFullscreen}
            className="shrink-0 w-14 h-14 flex items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
          >
            <Icon name={fullscreen ? "Minimize2" : "Maximize2"} size={30} />
          </button>
        </header>

        {phase === "loading" && (
          <div className="flex-1 flex items-center justify-center text-text-muted">
            <Icon name="Loader" size={48} className="animate-spin" />
          </div>
        )}

        {phase === "setup" && (
          <PodiumSetup error={connection.pairError} onPair={connection.pair} />
        )}

        {phase === "pairing" && (
          <div className="flex-1 flex flex-col items-center justify-center gap-5 px-6 text-center">
            <Icon name="Loader" size={56} className="animate-spin text-primary" />
            <p className="text-3xl font-semibold">
              {t.podium.waitingApproval(connection.pairingWith)}
            </p>
            <p className="text-xl text-text-secondary">{t.podium.waitingApprovalHint}</p>
            <button
              onClick={connection.cancelPairing}
              className="mt-4 h-14 px-8 rounded-xl border border-border text-lg font-semibold text-text-secondary"
            >
              {t.common.cancel}
            </button>
          </div>
        )}

        {phase === "connected" && link.state === "revoked" && (
          <div className="flex-1 flex flex-col items-center justify-center gap-5 px-6 text-center">
            <Icon name="Link2Off" size={56} className="text-danger" />
            <p className="max-w-3xl text-3xl font-semibold">{t.podium.revoked}</p>
            <button
              onClick={() => void connection.forget()}
              className="mt-2 h-14 px-8 rounded-xl bg-primary text-white text-lg font-semibold"
            >
              {t.podium.pairAgain}
            </button>
          </div>
        )}

        {drawing && (
          <div className="podium-appear flex-1 min-h-0 flex flex-col">
            <PodiumDraw editor={ink.editor} link={ink.link} />
          </div>
        )}

        {phase === "connected" && link.state !== "revoked" && !drawing && (
          <>
            <main
              data-podium-scroll
              className="podium-appear flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 touch-pan-y"
              onPointerDown={(e) => {
                swiped.current = false;
                swipeStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
              }}
              onPointerUp={(e) => {
                const start = swipeStart.current;
                swipeStart.current = null;
                if (!start || start.id !== e.pointerId) return;
                const dir = swipeToStep(e.clientX - start.x, e.clientY - start.y);
                if (!dir) return;
                swiped.current = true;
                setTimeout(() => {
                  swiped.current = false;
                }, 300);
                step(dir);
              }}
              onPointerCancel={() => {
                swipeStart.current = null;
              }}
            >
              {trouble ? (
                <PodiumTrouble
                  reason={trouble}
                  name={serverName}
                  address={link.address}
                  onChange={() => setConfirm("change")}
                />
              ) : state.tiles.length > 0 ? (
                <div className={live ? "" : "opacity-50 pointer-events-none"}>
                  {state.preparing && (
                    <p className="mb-3 flex items-center gap-2 text-lg text-text-muted">
                      <Icon name="Loader" size={20} className="animate-spin" />
                      {t.podium.preparing}
                    </p>
                  )}
                  <PodiumGrid state={state} onJump={jump} />
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center gap-4 text-center text-text-muted">
                  {live ? (
                    <>
                      <Icon name="Presentation" size={72} />
                      <p className="text-3xl font-semibold">{blocked ?? t.podium.nothing}</p>
                    </>
                  ) : (
                    <>
                      <Icon name="Loader" size={56} className="animate-spin" />
                      <p className="text-3xl font-semibold">
                        {link.state === "lost" ? t.podium.lost : t.podium.connecting(serverName)}
                      </p>
                    </>
                  )}
                </div>
              )}
            </main>

            {live && state.video && state.allowed && (
              <PodiumVideoBar
                key={state.video.id}
                video={state.video}
                disabled={!canStep}
                onPlay={playVideo}
              />
            )}

            <footer className="shrink-0 flex items-stretch gap-3 p-3 border-t border-border bg-surface">
              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  step("prev");
                }}
                disabled={!canStep}
                aria-label={t.podium.previous}
                className="flex-1 h-28 rounded-2xl border-2 border-border flex items-center justify-center text-text-primary active:scale-[0.97] transition-transform disabled:opacity-30"
              >
                <Icon name="ChevronLeft" size={64} />
              </button>
              <div
                className={`w-72 shrink-0 flex flex-col items-center justify-center gap-1 rounded-2xl px-2 text-center transition-colors ${
                  refused ? "bg-danger/20" : ""
                }`}
              >
                {blocked && live ? (
                  <>
                    <Icon
                      name={
                        state.source === "none"
                          ? "Presentation"
                          : !state.allowed
                            ? "Lock"
                            : "Square"
                      }
                      size={32}
                      className="text-text-muted"
                    />
                    <span className="text-xl font-semibold text-text-secondary leading-tight">
                      {blocked}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-5xl font-semibold tabular-nums">{position}</span>
                    {state.source === "powerpoint" && state.clickCount > 0 && (
                      <span className="text-lg font-semibold text-text-secondary">
                        {t.podium.animation(state.clickIndex, state.clickCount)}
                      </span>
                    )}
                    {state.ended && (
                      <span className="text-lg font-semibold text-text-secondary">{t.podium.ended}</span>
                    )}
                  </>
                )}
              </div>
              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  step("next");
                }}
                disabled={!canStep || state.ended}
                aria-label={t.podium.next}
                className="flex-[1.6] h-28 rounded-2xl bg-primary text-white flex items-center justify-center active:scale-[0.97] transition-transform disabled:opacity-30"
              >
                <Icon name="ChevronRight" size={72} />
              </button>
            </footer>
          </>
        )}

        {menuOpen && (
          <div
            data-modal
            className="fixed inset-0 z-40 bg-black/60 flex items-center justify-center p-6"
            onClick={() => setMenuOpen(false)}
          >
            <div
              className="w-full max-w-md bg-surface rounded-xl border border-border shadow-xl p-3 space-y-2"
              onClick={(e) => e.stopPropagation()}
            >
              {update.state?.status === "ready" && (
                <MenuButton
                  icon="Download"
                  label={t.podium.installUpdate(update.state.version ?? "")}
                  onClick={() => void update.install()}
                />
              )}
              {phase !== "setup" && (
                <MenuButton
                  icon="RefreshCw"
                  label={t.podium.changeComputer}
                  onClick={() => setConfirm("change")}
                />
              )}
              <MenuButton
                icon="LogOut"
                label={t.podium.exitMode}
                onClick={() => setConfirm("exit")}
              />
              <MenuButton icon="X" label={t.podium.close} onClick={() => setMenuOpen(false)} />
            </div>
          </div>
        )}

        <ConfirmDialog
          open={confirm === "change"}
          title={t.podium.changeTitle}
          message={t.podium.changeConfirm}
          confirmLabel={t.podium.changeComputer}
          onConfirm={() => {
            setConfirm(null);
            setMenuOpen(false);
            void connection.forget();
          }}
          onCancel={() => setConfirm(null)}
        />
        <ConfirmDialog
          open={confirm === "exit"}
          title={t.podium.exitTitle}
          message={t.podium.exitConfirm}
          confirmLabel={t.podium.exitMode}
          onConfirm={() => {
            setConfirm(null);
            void window.api?.podiumExit?.();
          }}
          onCancel={() => setConfirm(null)}
        />
      </div>
      <div
        aria-hidden
        data-podium-locked={blackedOut ? "on" : "off"}
        className={`fixed inset-0 z-[200] bg-black transition-opacity duration-[1500ms] ease-in-out ${
          blackedOut ? "opacity-100 cursor-none touch-none" : "opacity-0 pointer-events-none"
        }`}
        onPointerDown={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
      />
    </>
  );
}

function PodiumTrouble({
  reason,
  name,
  address,
  onChange,
}: {
  reason: PodiumLinkReason;
  name: string;
  address: string;
  onChange: () => void;
}) {
  const { t } = useI18n();
  const text = t.podium.reasons[reason];
  return (
    <div
      data-podium-trouble={reason}
      className="h-full flex flex-col items-center justify-center gap-5 px-6 text-center"
    >
      <Icon name={REASON_ICONS[reason]} size={64} className="text-danger" />
      <p className="max-w-4xl text-3xl font-semibold leading-tight text-text-primary">
        {text.title(name, address)}
      </p>
      <ul className="max-w-4xl space-y-2 text-xl text-text-secondary leading-snug">
        {text.hints(name).map((hint) => (
          <li key={hint}>{hint}</li>
        ))}
      </ul>
      <p className="flex items-center gap-2 text-lg text-text-muted">
        <Icon name="Loader" size={20} className="animate-spin" />
        {t.podium.retrying}
      </p>
      <button
        onClick={onChange}
        className="mt-2 h-14 px-8 rounded-xl border border-border text-lg font-semibold text-text-secondary"
      >
        {t.podium.changeComputer}
      </button>
    </div>
  );
}

function MenuButton({
  icon,
  label,
  onClick,
}: {
  icon: "Download" | "RefreshCw" | "LogOut" | "X";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full h-16 px-5 flex items-center gap-4 rounded-xl border border-border text-left text-lg font-semibold text-text-primary hover:bg-surface-hover"
    >
      <Icon name={icon} size={26} className="text-text-secondary" />
      {label}
    </button>
  );
}
