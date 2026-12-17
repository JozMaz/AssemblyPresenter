"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ApiItem, SectionListItem } from "../lib/types";
import { getSongSections } from "../lib/songAdapter";
import { normalizeSearch } from "../lib/textUtils";
import { highlightSnippet, type HighlightResult } from "../lib/searchHighlight";
import { revealInList } from "../lib/listReveal";
import { useDebounced } from "../hooks/useDebounced";
import { useI18n } from "../lib/i18n/context";
import Icon from "./Icon";
import { MARK_CLASSES, type SuggestionMark } from "../lib/live";
import { quoteRange, type QuoteMark } from "../lib/quoteMark";
import QuotedText from "./QuotedText";

const floatingNavClass =
  "w-8 h-8 flex items-center justify-center rounded-full bg-surface-secondary/90 backdrop-blur-sm border border-border-secondary text-text-secondary shadow-md transition-colors enabled:hover:bg-primary enabled:hover:text-white enabled:hover:border-primary disabled:opacity-40";

interface SectionsListProps {
  currentSong: ApiItem | null;
  activeSectionIndex: number;
  liveSectionIndex: number;
  mark?: SuggestionMark | null;
  quote?: QuoteMark | null;
  onGoToSection: (idx: number) => void;
  onOpenSermonParagraph?: (pnum: number) => void;
}

function HighlightedSectionText({
  hl,
  firstHit,
  currentHit,
}: {
  hl: HighlightResult;
  firstHit: number;
  currentHit: number;
}) {
  let hitIdx = -1;
  return (
    <>
      {hl.segments.map((seg, i) => {
        if (!seg.hit) return <span key={i}>{seg.text}</span>;
        hitIdx++;
        const ordinal = firstHit + hitIdx;
        return (
          <mark
            key={i}
            data-hit={ordinal}
            className={`rounded px-0.5 ${
              ordinal === currentHit
                ? "bg-amber-400 text-black font-semibold"
                : "bg-primary/10 text-text-primary"
            }`}
          >
            {seg.text}
          </mark>
        );
      })}
    </>
  );
}

export default function SectionsList({
  currentSong,
  activeSectionIndex,
  liveSectionIndex,
  mark = null,
  quote = null,
  onGoToSection,
  onOpenSermonParagraph,
}: SectionsListProps) {
  const { t } = useI18n();
  const activeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSongIdRef = useRef<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentHit, setCurrentHit] = useState(0);
  const debouncedTerm = useDebounced(searchTerm, 150);

  const isMessage = !!currentSong?.isMessage;

  const sections = useMemo<SectionListItem[]>(
    () => (currentSong ? getSongSections(currentSong, t.sectionTypes) : []),
    [currentSong, t],
  );

  const tokens = useMemo(() => {
    if (!isMessage) return [];
    const norm = normalizeSearch(debouncedTerm);
    return norm ? [norm] : [];
  }, [debouncedTerm, isMessage]);

  const { highlights, hitOffsets, totalHits } = useMemo(() => {
    if (tokens.length === 0) {
      return { highlights: null, hitOffsets: [], totalHits: 0 };
    }
    const hls = sections.map((s) =>
      highlightSnippet(s.fullText, tokens, { snippetLen: 0 }),
    );
    const offsets: number[] = [];
    let running = 0;
    for (const hl of hls) {
      offsets.push(running);
      running += hl.segments.filter((s) => s.hit).length;
    }
    return { highlights: hls, hitOffsets: offsets, totalHits: running };
  }, [sections, tokens]);

  const songId = currentSong?.id ?? null;
  const [lastSongId, setLastSongId] = useState(songId);
  if (songId !== lastSongId) {
    setLastSongId(songId);
    setSearchTerm("");
    setCurrentHit(0);
  }

  const tokenKey = tokens.join(" ");
  const [lastTokenKey, setLastTokenKey] = useState(tokenKey);
  if (tokenKey !== lastTokenKey) {
    setLastTokenKey(tokenKey);
    setCurrentHit(0);
  }

  useEffect(() => {
    if (totalHits === 0) return;
    const el = listRef.current?.querySelector(`[data-hit="${currentHit}"]`);
    revealInList(el as HTMLElement | null, listRef.current);
  }, [currentHit, totalHits, tokenKey]);

  const focusIndex =
    activeSectionIndex >= 0 ? activeSectionIndex : liveSectionIndex;

  useEffect(() => {
    const songChanged = lastSongIdRef.current !== (currentSong?.id ?? null);
    lastSongIdRef.current = currentSong?.id ?? null;

    if (focusIndex < 0) {
      if (songChanged) listRef.current?.scrollTo({ top: 0 });
      return;
    }
    revealInList(
      activeRef.current,
      listRef.current,
      songChanged ? "auto" : "smooth",
    );
  }, [focusIndex, currentSong?.id]);

  const [scrollNav, setScrollNav] = useState({
    canScrollUp: false,
    canScrollDown: false,
    activeOffScreen: false,
  });

  const syncScrollNav = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const canScrollUp = el.scrollTop > 24;
    const canScrollDown = el.scrollTop + el.clientHeight < el.scrollHeight - 24;
    let activeOffScreen = false;
    const active = activeRef.current;
    if (active) {
      const list = el.getBoundingClientRect();
      const row = active.getBoundingClientRect();
      activeOffScreen = row.bottom < list.top || row.top > list.bottom;
    }
    setScrollNav((prev) =>
      prev.canScrollUp === canScrollUp &&
      prev.canScrollDown === canScrollDown &&
      prev.activeOffScreen === activeOffScreen
        ? prev
        : { canScrollUp, canScrollDown, activeOffScreen },
    );
  }, []);

  useEffect(() => {
    syncScrollNav();
  }, [syncScrollNav, sections, activeSectionIndex, tokenKey, currentHit]);

  const scrollListTo = (top: number) => {
    listRef.current?.scrollTo({ top, behavior: "smooth" });
  };

  const stepHit = (delta: number) => {
    if (totalHits === 0) return;
    setCurrentHit((prev) => (prev + delta + totalHits) % totalHits);
  };

  return (
    <>
      {!currentSong && (
        <div className="flex-1 flex items-center justify-center text-text-muted text-sm">
          {t.sectionsList.pickSomething}
        </div>
      )}

      {isMessage && (
        <div className="shrink-0 flex items-center gap-1 px-4 pb-2">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              placeholder={t.sectionsList.findInMessage}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearchTerm("");
                if (e.key === "Enter") stepHit(e.shiftKey ? -1 : 1);
              }}
              className="w-full px-2 py-1 pr-14 text-xs border border-border-secondary rounded hover:border-primary/60 transition-colors focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted"
            />
            {tokens.length > 0 && (
              <span className="absolute right-6 top-1/2 -translate-y-1/2 text-[10px] text-text-muted tabular-nums">
                {totalHits === 0 ? "0/0" : `${currentHit + 1}/${totalHits}`}
              </span>
            )}
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                title={t.sectionsList.clearEsc}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
              >
                <Icon name="X" size={12} />
              </button>
            )}
          </div>
          <button
            onClick={() => stepHit(-1)}
            disabled={totalHits === 0}
            title={t.sectionsList.previousMatch}
            className="w-6 h-6 shrink-0 flex items-center justify-center rounded border border-border-secondary text-text-secondary hover:bg-surface-hover hover:text-text-primary disabled:opacity-40 transition-colors"
          >
            <Icon name="ChevronUp" size={12} />
          </button>
          <button
            onClick={() => stepHit(1)}
            disabled={totalHits === 0}
            title={t.sectionsList.nextMatch}
            className="w-6 h-6 shrink-0 flex items-center justify-center rounded border border-border-secondary text-text-secondary hover:bg-surface-hover hover:text-text-primary disabled:opacity-40 transition-colors"
          >
            <Icon name="ChevronDown" size={12} />
          </button>
        </div>
      )}

      {currentSong && (
        <div className="flex-1 min-h-0 relative">
          <div
            ref={listRef}
            onScroll={syncScrollNav}
            className="h-full overflow-y-auto px-4 pb-4"
          >
            <div
              className={
                currentSong.isBible || currentSong.isMessage
                  ? "space-y-0"
                  : "space-y-0.5"
              }
            >
              {sections.map((section: SectionListItem, idx: number) => {
                const isLive = idx === liveSectionIndex;
                const isPreselected = idx === activeSectionIndex && !isLive;
                const isActive = isLive || isPreselected;
                const quoted = quoteRange(quote, idx, section.fullText.length);
                const markTone =
                  mark && idx === mark.index && !isLive
                    ? mark.tone
                    : quoted && !isLive
                      ? "match"
                      : null;
                const isBible = currentSong.isBible || currentSong.isMessage;
                const hl = highlights?.[idx];
                const pnums = currentSong.ownMeta
                  ? currentSong.messageMeta?.pnums
                  : undefined;
                const prev = idx > 0 ? pnums?.[idx - 1] : undefined;
                const pnum = pnums?.[idx];
                const gap =
                  prev !== undefined &&
                  pnum !== undefined &&
                  prev > 0 &&
                  pnum > 0 &&
                  pnum !== prev &&
                  pnum !== prev + 1;
                return (
                  <Fragment key={idx}>
                    {idx > 0 &&
                      !gap &&
                      (currentSong.isBible ||
                        (currentSong.isMessage &&
                          currentSong.messageMeta?.pnums[idx] !==
                            currentSong.messageMeta?.pnums[idx - 1])) && (
                        <div className="mx-2 my-0.5 border-t border-border/50" />
                      )}
                    {gap && (
                      <div className="flex items-center gap-2 px-2 py-1.5">
                        <span className="flex-1 border-t border-dashed border-border-secondary" />
                        <span className="text-[10px] text-text-muted">
                          {t.sectionsList.skippedParagraphs(prev + 1, pnum - 1)}
                        </span>
                        {onOpenSermonParagraph && pnum > prev && (
                          <button
                            onClick={() => onOpenSermonParagraph(prev + 1)}
                            title={t.sectionsList.openSermonAtHint}
                            className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded text-primary transition-colors hover:bg-primary hover:text-white"
                          >
                            {t.sectionsList.openSermonAt(prev + 1)}
                            <Icon name="ArrowUpRight" size={11} />
                          </button>
                        )}
                        <span className="flex-1 border-t border-dashed border-border-secondary" />
                      </div>
                    )}
                    <button
                      ref={isActive ? activeRef : null}
                      data-copy-text={isActive ? section.fullText : undefined}
                      onClick={() => onGoToSection(idx)}
                      onContextMenu={(e) => {
                        const api = window.api;
                        const text = section.fullText.trim();
                        if (!api || !text) return;
                        e.preventDefault();
                        window.getSelection()?.removeAllRanges();
                        void api
                          .popupMenu([{ id: "copy", label: t.common.copy }])
                          .then((choice) => {
                            if (choice === "copy") void api.writeClipboard(text);
                          });
                      }}
                      className={`w-full text-left rounded border transition-colors flex items-start ${
                        currentSong.isBible
                          ? "px-2 py-1 gap-2"
                          : isBible
                            ? "px-2 py-0.5 gap-1.5"
                            : "px-2 py-1 gap-2"
                      } ${
                        isLive
                          ? "bg-primary border-primary text-white"
                          : isPreselected
                            ? markTone
                              ? MARK_CLASSES[markTone].selected
                              : "bg-amber-500/20 border-amber-500 text-text-primary"
                            : markTone
                              ? MARK_CLASSES[markTone].outline
                              : isBible
                              ? "border-transparent text-text-secondary hover:bg-surface-hover"
                              : "bg-surface-secondary border-border text-text-secondary hover:bg-surface-hover"
                      }`}
                    >
                      {section.label && currentSong.isBible ? (
                        <span
                          className={`mt-px min-w-6 px-1 py-px shrink-0 rounded text-[10px] font-semibold text-center tabular-nums leading-tight ${
                            isLive
                              ? "bg-white/20 text-white"
                              : "bg-primary/10 text-primary"
                          }`}
                        >
                          {section.label.replace(/\.$/, "")}
                        </span>
                      ) : section.label ? (
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            isBible ? "min-w-5" : "w-16 pt-0.5"
                          } ${isLive ? "text-white" : "text-text-primary"}`}
                        >
                          {section.label}
                        </span>
                      ) : null}
                      <div className="flex-1 min-w-0 flex flex-col">
                        {currentSong.isMessage || currentSong.isBible ? (
                          <div
                            className={`text-xs whitespace-pre-wrap ${
                              isLive ? "text-white" : "text-text-secondary"
                            }`}
                          >
                            {hl ? (
                              <HighlightedSectionText
                                hl={hl}
                                firstHit={hitOffsets[idx]}
                                currentHit={currentHit}
                              />
                            ) : quoted ? (
                              <QuotedText
                                text={section.fullText}
                                range={quoted}
                                live={isLive}
                                paragraphStarts={section.paragraphStarts}
                              />
                            ) : section.html ? (
                              <div
                                className="rich-text"
                                dangerouslySetInnerHTML={{ __html: section.html }}
                              />
                            ) : (
                              section.fullText
                            )}
                          </div>
                        ) : (
                          <>
                            {section.previewPrimary && (
                              <span
                                className={`text-xs truncate ${
                                  isLive ? "text-white" : "text-text-secondary"
                                }`}
                              >
                                {section.previewPrimary}
                              </span>
                            )}
                            {section.previewPrimary2 && (
                              <span
                                className={`text-xs truncate ${
                                  isLive ? "text-white" : "text-text-secondary"
                                }`}
                              >
                                {section.previewPrimary2}
                              </span>
                            )}
                            {section.previewSecondary && (
                              <span
                                className={`text-xs truncate italic ${
                                  isLive ? "text-white/80" : "text-text-muted"
                                }`}
                              >
                                {section.previewSecondary}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </button>
                  </Fragment>
                );
              })}
            </div>
          </div>

          {isMessage && (
            <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
              <button
                onClick={() => scrollListTo(0)}
                disabled={!scrollNav.canScrollUp}
                title={
                  scrollNav.canScrollUp
                    ? t.sectionsList.jumpTop
                    : t.sectionsList.alreadyTop
                }
                className={floatingNavClass}
              >
                <Icon name="ArrowUp" size={14} />
              </button>
              <button
                onClick={() => revealInList(activeRef.current, listRef.current)}
                disabled={!scrollNav.activeOffScreen}
                title={
                  scrollNav.activeOffScreen
                    ? t.sectionsList.jumpCurrent
                    : activeSectionIndex < 0
                      ? t.sectionsList.nothingLive
                      : t.sectionsList.currentVisible
                }
                className={floatingNavClass}
              >
                <Icon name="CircleDot" size={14} />
              </button>
              <button
                onClick={() => scrollListTo(listRef.current?.scrollHeight ?? 0)}
                disabled={!scrollNav.canScrollDown}
                title={
                  scrollNav.canScrollDown
                    ? t.sectionsList.jumpBottom
                    : t.sectionsList.alreadyBottom
                }
                className={floatingNavClass}
              >
                <Icon name="ArrowDown" size={14} />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
