"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import { useLibraryState, type LibraryTab } from "../lib/libraryState";
import Icon, { type IconName } from "./Icon";
import type { Bible, BibleKey } from "../lib/bibleData";
import type { BibleChapterRef } from "../lib/selection";
import BibleBrowser from "./BibleBrowser";
import MessagesBrowser from "./MessagesBrowser";

interface LibraryProps {
  songbooksContent: React.ReactNode;
  ownContent: React.ReactNode;
  graphicsContent: React.ReactNode;
  available: {
    songbooks: boolean;
    bibles: boolean;
    messages: boolean;
    own: boolean;
    graphics: boolean;
  };
  bibles: Record<BibleKey, Bible | null>;
  biblesLoaded: boolean;
  onShowBibleChapter: (
    ref: BibleChapterRef,
    autoSelectVerseIdx?: number,
    goLive?: boolean,
  ) => void;
  onShowMessage?: (
    date: string,
    title: string,
    chunkIdx?: number,
    goLive?: boolean,
  ) => void;
  activeDateKey?: string | null;
  activeBibleRef?: { bookName: string; chapter: number } | null;
}

export default function Library({
  songbooksContent,
  ownContent,
  graphicsContent,
  available,
  bibles,
  biblesLoaded,
  onShowBibleChapter,
  onShowMessage,
  activeDateKey,
  activeBibleRef,
}: LibraryProps) {
  const { t } = useI18n();
  const tabs: { key: LibraryTab; label: string; icon: IconName }[] = (
    [
      { key: "songbooks", label: t.common.songbooks, icon: "Music" },
      { key: "bibles", label: t.common.bibles, icon: "BookOpen" },
      { key: "messages", label: t.common.messages, icon: "Mic" },
      { key: "own", label: t.own.tab, icon: "NotebookPen" },
      { key: "graphics", label: t.graphics.tab, icon: "Images" },
    ] as { key: LibraryTab; label: string; icon: IconName }[]
  ).filter((tab) => available[tab.key]);

  const tab = useLibraryState((s) => s.tab);
  const setTab = useLibraryState((s) => s.setTab);
  const activeTab = tabs.some((entry) => entry.key === tab) ? tab : tabs[0]?.key;

  useEffect(() => {
    if (activeTab && activeTab !== tab) setTab(activeTab);
  }, [activeTab, tab, setTab]);

  const barRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const labelKey = tabs.map((entry) => entry.label).join("|");

  useEffect(() => {
    const bar = barRef.current;
    const measure = measureRef.current;
    if (!bar || !measure) return;
    const update = () => setCompact(measure.scrollWidth > bar.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [labelKey]);

  if (tabs.length === 0) return null;

  const tabClass =
    "flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold";

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      <div
        ref={barRef}
        className="relative shrink-0 flex border-b border-border bg-surface"
      >
        <div
          ref={measureRef}
          aria-hidden
          className="absolute invisible pointer-events-none flex whitespace-nowrap"
        >
          {tabs.map((entry) => (
            <span key={entry.key} className={tabClass}>
              <Icon name={entry.icon} size={13} className="shrink-0" />
              {entry.label}
            </span>
          ))}
        </div>
        {tabs.map((entry) => {
          const active = activeTab === entry.key;
          return (
            <button
              key={entry.key}
              onClick={() => setTab(entry.key)}
              title={entry.label}
              className={`flex-1 ${tabClass} transition-colors ${
                active
                  ? "min-w-fit bg-surface text-primary border-b-2 border-primary"
                  : "min-w-0 text-text-secondary hover:bg-surface-hover"
              }`}
            >
              <Icon name={entry.icon} size={13} className="shrink-0" />
              {(active || !compact) && (
                <span className="truncate">{entry.label}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0">
        {activeTab === "songbooks" && songbooksContent}
        {activeTab === "bibles" && (
          <BibleBrowser
            bibles={bibles}
            loaded={biblesLoaded}
            activeRef={activeBibleRef}
            onShowChapter={onShowBibleChapter}
          />
        )}
        {activeTab === "own" && ownContent}
        {activeTab === "graphics" && graphicsContent}
        {activeTab === "messages" && (
          <MessagesBrowser
            activeDateKey={activeDateKey}
            onShowMessage={onShowMessage}
          />
        )}
      </div>
    </div>
  );
}
