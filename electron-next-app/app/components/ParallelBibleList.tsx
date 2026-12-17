"use client";

import { useEffect, useRef } from "react";
import type { BibleKey } from "../lib/bibleData";
import type { ApiItem } from "../lib/types";
import { revealInList } from "../lib/listReveal";
import { useI18n } from "../lib/i18n/context";
import Dropdown from "./Dropdown";
import { MARK_CLASSES, type SuggestionMark } from "../lib/live";
import { quoteRange, type QuoteMark } from "../lib/quoteMark";
import QuotedText from "./QuotedText";

export interface ParallelColumn {
  key: BibleKey;
  label: string;
  item: ApiItem | null;
}

interface ParallelBibleListProps {
  columns: ParallelColumn[];
  currentKey: BibleKey;
  activeSectionIndex: number;
  mark?: SuggestionMark | null;
  quote?: QuoteMark | null;
  live: { key: BibleKey; sectionIndex: number } | null;
  onPick: (key: BibleKey, sectionIndex: number) => void;
  options: { value: BibleKey; label: string; disabled?: boolean }[];
  onChangeColumn: (column: number, key: BibleKey) => void;
}

export default function ParallelBibleList({
  columns,
  currentKey,
  activeSectionIndex,
  mark = null,
  quote = null,
  live,
  onPick,
  options,
  onChangeColumn,
}: ParallelBibleListProps) {
  const { t } = useI18n();
  const activeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastChapterRef = useRef<string | null>(null);

  const indexByNumber = columns.map((column) => {
    const map = new Map<number, number>();
    column.item?.sections.forEach((section, i) => map.set(section.number, i));
    return map;
  });
  const numbers = [
    ...new Set(indexByNumber.flatMap((map) => [...map.keys()])),
  ].sort((a, b) => a - b);

  const chapterId =
    columns.find((column) => column.key === currentKey)?.item?.id ?? null;
  const focusIndex =
    activeSectionIndex >= 0
      ? activeSectionIndex
      : live?.key === currentKey
        ? live.sectionIndex
        : -1;

  useEffect(() => {
    const chapterChanged = lastChapterRef.current !== chapterId;
    lastChapterRef.current = chapterId;
    if (focusIndex < 0) return;
    if (chapterChanged) {
      revealInList(activeRef.current, listRef.current, "auto");
    } else {
      activeRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [focusIndex, currentKey, chapterId]);

  const copyMenu = (e: React.MouseEvent, text: string) => {
    const api = window.api;
    if (!api || !text.trim()) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    void api
      .popupMenu([{ id: "copy", label: t.common.copy }])
      .then((choice) => {
        if (choice === "copy") void api.writeClipboard(text.trim());
      });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="shrink-0 grid grid-cols-[1.75rem_1fr_1fr] gap-x-2 px-4 pb-1 border-b border-border">
        <span />
        {columns.map((column, c) => (
          <Dropdown
            key={c}
            value={column.key}
            options={options.map((option) => ({
              ...option,
              disabled:
                option.disabled ||
                columns.some(
                  (other, o) => o !== c && other.key === option.value,
                ),
            }))}
            onChange={(key) => onChangeColumn(c, key)}
            className="min-w-0"
          />
        ))}
      </div>
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto px-4 pb-4"
      >
        {numbers.map((number, row) => (
          <div
            key={number}
            className={`grid grid-cols-[1.75rem_1fr_1fr] gap-x-2 items-start py-0.5 ${
              row > 0 ? "border-t border-border/50" : ""
            }`}
          >
            <span className="mt-1 px-1 py-px rounded text-[10px] font-semibold text-center tabular-nums leading-tight bg-primary/10 text-primary">
              {number}
            </span>
            {columns.map((column, c) => {
              const index = indexByNumber[c].get(number);
              const section =
                index === undefined ? undefined : column.item?.sections[index];
              const isCurrent = column.key === currentKey;
              const isLive =
                live !== null &&
                live.key === column.key &&
                live.sectionIndex === index;
              const isPreselected =
                isCurrent && index === activeSectionIndex && !isLive;
              const isActive = isCurrent && (isLive || isPreselected);
              const text = section?.primary.join("\n") ?? "";
              const quoted = isCurrent
                ? quoteRange(quote, index ?? -1, text.length)
                : null;
              const markTone =
                isCurrent && mark && index === mark.index && !isLive
                  ? mark.tone
                  : quoted && !isLive
                    ? "match"
                    : null;
              if (!section) {
                return (
                  <span
                    key={column.key}
                    className={`px-2 py-1 text-[11px] italic text-text-muted ${
                      c > 0 ? "border-l border-border pl-2" : ""
                    }`}
                  >
                    {column.item ? "" : t.sectionsList.chapterMissing}
                  </span>
                );
              }
              return (
                <div
                  key={column.key}
                  className={c > 0 ? "border-l border-border pl-2" : ""}
                >
                  <button
                    ref={isActive ? activeRef : null}
                    data-copy-text={
                      isActive ? section.primary.join("\n") : undefined
                    }
                    onClick={() => onPick(column.key, index!)}
                    onContextMenu={(e) =>
                      copyMenu(e, section.primary.join("\n"))
                    }
                    className={`w-full text-left px-2 py-1 rounded border text-xs whitespace-pre-wrap transition-colors ${
                      isLive
                        ? "bg-primary border-primary text-white"
                        : isPreselected
                          ? markTone
                            ? MARK_CLASSES[markTone].selected
                            : "bg-amber-500/20 border-amber-500 text-text-primary"
                          : markTone
                            ? MARK_CLASSES[markTone].outline
                            : "border-transparent text-text-secondary hover:bg-surface-hover"
                    }`}
                  >
                    {quoted ? (
                      <QuotedText text={text} range={quoted} live={isLive} />
                    ) : (
                      text
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
