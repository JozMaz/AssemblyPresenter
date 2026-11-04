"use client";

import { useEffect, useRef } from "react";
import type { BibleKey } from "../lib/bibleData";
import type { ApiItem } from "../lib/types";
import { useI18n } from "../lib/i18n/context";
import Dropdown from "./Dropdown";

export interface ParallelColumn {
  key: BibleKey;
  label: string;
  item: ApiItem | null;
}

interface ParallelBibleListProps {
  columns: ParallelColumn[];
  currentKey: BibleKey;
  activeSectionIndex: number;
  live: { key: BibleKey; sectionIndex: number } | null;
  onPick: (key: BibleKey, sectionIndex: number) => void;
  options: { value: BibleKey; label: string; disabled?: boolean }[];
  onChangeColumn: (column: number, key: BibleKey) => void;
}

export default function ParallelBibleList({
  columns,
  currentKey,
  activeSectionIndex,
  live,
  onPick,
  options,
  onChangeColumn,
}: ParallelBibleListProps) {
  const { t } = useI18n();
  const activeRef = useRef<HTMLButtonElement>(null);

  const indexByNumber = columns.map((column) => {
    const map = new Map<number, number>();
    column.item?.sections.forEach((section, i) => map.set(section.number, i));
    return map;
  });
  const numbers = [
    ...new Set(indexByNumber.flatMap((map) => [...map.keys()])),
  ].sort((a, b) => a - b);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeSectionIndex, currentKey]);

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
      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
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
                    className={`w-full text-left px-2 py-1 rounded border text-xs whitespace-pre-wrap transition-colors ${
                      isLive
                        ? "bg-primary border-primary text-white"
                        : isPreselected
                          ? "bg-amber-500/20 border-amber-500 text-text-primary"
                          : "border-transparent text-text-secondary hover:bg-surface-hover"
                    }`}
                  >
                    {section.primary.join("\n")}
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
