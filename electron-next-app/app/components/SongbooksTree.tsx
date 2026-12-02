"use client";

import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ApiItem, SongBookKey } from "../lib/types";
import { normalizeSearch } from "../lib/textUtils";
import { scoreItemsAsync } from "../lib/asyncSearch";
import { songNumberBonus } from "../lib/searchScore";
import { SONGBOOK_KEYS } from "../hooks/useSongbooks";
import Icon from "./Icon";
import SongListRow from "./SongListRow";
import ExactSearchToggle from "./ExactSearchToggle";
import { useExactSearch } from "../hooks/useExactSearch";
import { useI18n } from "../lib/i18n/context";
import { songEntryKey } from "../lib/selection";
import { useLibraryState } from "../lib/libraryState";
import { useRememberedScroll } from "../hooks/useRememberedScroll";

const MAX_SEARCH_RESULTS = 100;

interface SongbooksTreeProps {
  dataByBook: Record<SongBookKey, ApiItem[]>;
  bookNames: Record<SongBookKey, string>;
  selectedKeys: Set<string>;
  activeItem: ApiItem | null;
  onShow: (item: ApiItem) => void;
  onPlay: (item: ApiItem) => void;
  onSelect: (item: ApiItem) => void;
}

export default function SongbooksTree({
  dataByBook,
  bookNames,
  selectedKeys,
  activeItem,
  onShow,
  onPlay,
  onSelect,
}: SongbooksTreeProps) {
  const { t } = useI18n();
  const searchTerm = useLibraryState((s) => s.songSearch);
  const setSearchTerm = useLibraryState((s) => s.setSongSearch);
  const openBook = useLibraryState((s) => s.openSongBook);
  const setOpenBook = useLibraryState((s) => s.setOpenSongBook);
  const deferredTerm = useDeferredValue(searchTerm);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const scheduleSearch = (value: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setSearchTerm(value), 120);
  };

  const clearSearch = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (inputRef.current) inputRef.current.value = "";
    setSearchTerm("");
  };

  const isSelected = (item: ApiItem) =>
    selectedKeys.has(songEntryKey(item.source, item.id));
  const isActive = (item: ApiItem) =>
    activeItem?.id === item.id && activeItem?.source === item.source;

  const [exact, setExact] = useExactSearch();

  const tokens = useMemo(() => {
    const norm = normalizeSearch(deferredTerm);
    return norm ? norm.split(" ").filter(Boolean) : [];
  }, [deferredTerm]);

  const isSearching = normalizeSearch(deferredTerm).length > 0;

  const [searchResults, setSearchResults] = useState<
    { item: ApiItem; bookKey: SongBookKey; score: number }[]
  >([]);
  const [searchTotal, setSearchTotal] = useState(0);

  useEffect(() => {
    if (tokens.length === 0) {
      setSearchResults([]);
      setSearchTotal(0);
      return;
    }
    let cancelled = false;
    (async () => {
      const all: { item: ApiItem; bookKey: SongBookKey; score: number }[] = [];
      for (const key of SONGBOOK_KEYS) {
        if ((dataByBook[key] || []).length === 0) continue;
        const scored = await scoreItemsAsync(
          dataByBook[key] || [],
          (i) => i.searchIndex,
          tokens,
          () => cancelled,
          exact,
        );
        if (!scored) return;
        for (const { item, score } of scored) {
          all.push({
            item,
            bookKey: key,
            score: score + songNumberBonus(item.number, tokens),
          });
        }
      }
      all.sort((a, b) => b.score - a.score);
      startTransition(() => {
        if (cancelled) return;
        setSearchTotal(all.length);
        setSearchResults(all.slice(0, MAX_SEARCH_RESULTS));
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [tokens, dataByBook, exact]);

  const groupedResults = useMemo(() => {
    const groups = new Map<
      SongBookKey,
      { key: SongBookKey; label: string; items: ApiItem[]; best: number }
    >();
    for (const { item, bookKey, score } of searchResults) {
      let group = groups.get(bookKey);
      if (!group) {
        group = { key: bookKey, label: bookNames[bookKey], items: [], best: 0 };
        groups.set(bookKey, group);
      }
      group.items.push(item);
      if (score > group.best) group.best = score;
    }
    return Array.from(groups.values()).sort((a, b) => b.best - a.best);
  }, [searchResults, bookNames]);

  const browseBooks = useMemo(
    () =>
      SONGBOOK_KEYS.map((key) => ({
        key,
        label: bookNames[key],
        items: dataByBook[key] || [],
      })).filter((book) => book.items.length > 0),
    [dataByBook, bookNames],
  );

  const visibleBooks = isSearching ? groupedResults : browseBooks;

  const collapsedList = useLibraryState((s) => s.collapsedSongBooks);
  const setCollapsedList = useLibraryState((s) => s.setCollapsedSongBooks);
  const collapsedInSearch = useMemo(
    () => new Set(collapsedList),
    [collapsedList],
  );

  const tokenKey = tokens.join(" ");
  const [lastTokenKey, setLastTokenKey] = useState(tokenKey);
  if (tokenKey !== lastTokenKey) {
    setLastTokenKey(tokenKey);
    if (collapsedList.length > 0) setCollapsedList([]);
  }

  const { ref: listRef, onScroll: onListScroll } = useRememberedScroll<HTMLDivElement>(
    "songbooks",
    visibleBooks.length > 0,
  );

  const isBookOpen = (key: SongBookKey) =>
    isSearching ? !collapsedInSearch.has(key) : openBook === key;

  const toggleBook = (key: SongBookKey, header: HTMLElement) => {
    const list = listRef.current;
    if (isBookOpen(key) && list) {
      const book = header.parentElement;
      requestAnimationFrame(() => {
        if (!book) return;
        const above =
          book.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (above < 0) list.scrollTop += above;
      });
    }
    if (isSearching) {
      setCollapsedList(
        collapsedInSearch.has(key)
          ? collapsedList.filter((k) => k !== key)
          : [...collapsedList, key],
      );
      return;
    }
    setOpenBook(openBook === key ? null : key);
  };

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      <div className="shrink-0 pt-2 px-2 flex items-center gap-1">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            type="text"
            placeholder={t.songbooksTree.searchPlaceholder}
            defaultValue={searchTerm}
            onChange={(e) => scheduleSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") clearSearch();
            }}
            className="w-full px-2 py-1 pr-7 text-xs border border-border-secondary rounded hover:border-primary/60 transition-colors focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted"
          />
          {isSearching && (
            <button
              onClick={clearSearch}
              title={t.common.clearSearch}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
            >
              <Icon name="X" size={12} />
            </button>
          )}
        </div>
        <ExactSearchToggle exact={exact} onChange={setExact} />
      </div>

      {isSearching && (
        <div className="shrink-0 px-2 pt-1 text-[10px] text-text-muted">
          {t.songbooksTree.resultsCount(searchTotal)}
        </div>
      )}

      <div
        ref={listRef}
        onScroll={onListScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden px-2 pt-2 pb-2 mt-1"
      >
        <div>
          {visibleBooks.length === 0 && (
            <p className="text-text-muted text-xs text-center py-2">
              {isSearching
                ? t.common.noResults
                : t.songbooksTree.noSongbooks}
            </p>
          )}
          {visibleBooks.map((book) => {
            const isOpen = isBookOpen(book.key);
            return (
              <div key={book.key} className="mb-1">
                <button
                  onClick={(e) => toggleBook(book.key, e.currentTarget)}
                  className={`w-full flex items-center gap-2 px-2 py-1 rounded transition-colors text-left ${
                    isOpen
                      ? "sticky -top-2 z-10 bg-surface text-primary hover:bg-surface-hover"
                      : "text-text-primary hover:bg-surface-hover"
                  }`}
                >
                  <Icon
                    name={isOpen ? "ChevronDown" : "ChevronRight"}
                    size={12}
                    className="shrink-0"
                  />
                  <span
                    title={book.label}
                    className="min-w-0 truncate text-xs font-semibold"
                  >
                    {book.label} ({book.items.length})
                  </span>
                </button>

                {isOpen && (
                  <div className="ml-3 mt-0.5 mb-1 border-l border-border pl-2 space-y-0.5">
                    {book.items.map((item, idx) => (
                      <SongListRow
                        key={`${item.source}-${item.id}-${idx}`}
                        item={item}
                        isSelected={isSelected(item)}
                        isActive={isActive(item)}
                        onShow={() => onShow(item)}
                        onPlay={() => onPlay(item)}
                        onSelect={() => onSelect(item)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {isSearching && searchTotal > MAX_SEARCH_RESULTS && (
            <p className="text-text-muted text-[10px] text-center py-1">
              {t.common.showingFirst(MAX_SEARCH_RESULTS)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
