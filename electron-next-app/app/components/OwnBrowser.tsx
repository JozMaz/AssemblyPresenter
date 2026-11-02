"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildSearchIndex, normalizeSearch } from "../lib/textUtils";
import { scoreMatch } from "../lib/searchScore";
import { highlightSnippet } from "../lib/searchHighlight";
import { useDebounced } from "../hooks/useDebounced";
import { useExactSearch } from "../hooks/useExactSearch";
import { useI18n } from "../lib/i18n/context";
import { useLibraryState } from "../lib/libraryState";
import { useRememberedScroll } from "../hooks/useRememberedScroll";
import { messageDateYear } from "../lib/messageIndex";
import {
  ownEntryKey,
  ownPreview,
  ownSearchText,
  type OwnItem,
  type OwnKind,
} from "../lib/ownItems";
import ConfirmDialog from "./ConfirmDialog";
import ExactSearchToggle from "./ExactSearchToggle";
import HighlightedText from "./HighlightedText";
import Icon, { type IconName } from "./Icon";

const inputClass =
  "w-full px-2 py-1 pr-7 text-xs border border-border-secondary rounded hover:border-primary/60 transition-colors focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted";

interface OwnBrowserProps {
  items: OwnItem[];
  activeId: string | null;
  selectedKeys: Set<string>;
  onShow: (item: OwnItem) => void;
  onPlay: (item: OwnItem) => void;
  onSelect: (item: OwnItem) => void;
  onEdit: (item: OwnItem) => void;
  onCreate: (kind: OwnKind) => void;
  onDelete: (item: OwnItem) => void;
  onDeleteAll: () => void;
  onReorder: (fromId: string, toId: string) => void;
}

export default function OwnBrowser({
  items,
  activeId,
  selectedKeys,
  onShow,
  onPlay,
  onSelect,
  onEdit,
  onCreate,
  onDelete,
  onDeleteAll,
  onReorder,
}: OwnBrowserProps) {
  const { t } = useI18n();
  const term = useLibraryState((s) => s.ownSearch);
  const setTerm = useLibraryState((s) => s.setOwnSearch);
  const debounced = useDebounced(term, 150);
  const [exact, setExact] = useExactSearch();
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const newRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!newOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!newRef.current?.contains(e.target as Node)) setNewOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNewOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [newOpen]);

  const kinds: { kind: OwnKind; icon: IconName; label: string }[] = [
    { kind: "excerpt", icon: "Mic", label: t.own.kindExcerpt },
    { kind: "text", icon: "Type", label: t.own.kindText },
  ];

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const tokens = useMemo(() => {
    const norm = normalizeSearch(debounced);
    return norm ? norm.split(" ").filter(Boolean) : [];
  }, [debounced]);

  const rows = useMemo(() => {
    if (tokens.length === 0) return items;
    return items
      .map((item) => ({
        item,
        score: scoreMatch(
          buildSearchIndex(ownSearchText(item)),
          tokens,
          exact,
        ),
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.item);
  }, [items, tokens, exact]);

  const previews = useMemo(
    () => new Map(items.map((item) => [item.id, ownPreview(item)])),
    [items],
  );

  const canReorder = tokens.length === 0 && items.length > 1;

  const { ref: listRef, onScroll } = useRememberedScroll<HTMLDivElement>(
    "own",
    items.length > 0,
  );

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      <ConfirmDialog
        open={confirmDeleteAll}
        title={t.own.confirmDeleteAllTitle}
        message={t.own.confirmDeleteAllMessage(items.length)}
        confirmLabel={t.own.deleteAll}
        icon="Trash2"
        onConfirm={() => {
          onDeleteAll();
          setConfirmDeleteAll(false);
        }}
        onCancel={() => setConfirmDeleteAll(false)}
      />
      <div className="shrink-0 px-2 pt-2 flex items-center gap-1">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            placeholder={t.own.searchPlaceholder}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setTerm("");
            }}
            className={inputClass}
          />
          {term && (
            <button
              onClick={() => setTerm("")}
              title={t.own.clearSearch}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
            >
              <Icon name="X" size={12} />
            </button>
          )}
        </div>
        <ExactSearchToggle exact={exact} onChange={setExact} />
        <div ref={newRef} className="relative shrink-0">
          <button
            onClick={() => setNewOpen((open) => !open)}
            aria-expanded={newOpen}
            className="flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded bg-primary text-white transition-colors hover:bg-primary-hover"
          >
            <Icon name="Plus" size={12} />
            {t.own.newItem}
            <Icon name={newOpen ? "ChevronUp" : "ChevronDown"} size={11} />
          </button>
          {newOpen && (
            <div className="absolute top-full right-0 mt-1 z-40 min-w-full bg-surface border border-border-secondary rounded-md shadow-xl overflow-hidden">
              {kinds.map(({ kind, icon, label }) => (
                <button
                  key={kind}
                  onClick={() => {
                    setNewOpen(false);
                    onCreate(kind);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left whitespace-nowrap transition-colors hover:bg-surface-hover"
                >
                  <Icon name={icon} size={13} className="shrink-0 text-primary" />
                  <span className="text-xs font-semibold text-text-primary">
                    {label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 flex items-center justify-between gap-2 px-2 pt-1 text-[10px] text-text-muted">
        <span>
          {tokens.length > 0
            ? t.own.countOf(rows.length, items.length)
            : t.own.count(items.length)}
        </span>
        {items.length > 0 && (
          <button
            onClick={() => setConfirmDeleteAll(true)}
            title={t.own.deleteAllHint}
            className="px-2 py-0.5 text-[10px] font-semibold text-danger hover:bg-danger hover:text-white rounded transition-colors flex items-center gap-1"
          >
            <Icon name="Trash2" size={11} />
            {t.own.deleteAll}
          </button>
        )}
      </div>

      <div
        ref={listRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto px-2 pt-2 pb-2 mt-1 space-y-0.5"
      >
        {items.length === 0 && (
          <p className="text-text-muted text-xs text-center py-2">
            {t.own.empty}
          </p>
        )}
        {items.length > 0 && rows.length === 0 && (
          <p className="text-text-muted text-xs text-center py-2">
            {t.common.noResults}
          </p>
        )}
        {rows.map((item) => {
          const isSelected = selectedKeys.has(ownEntryKey(item.id));
          const isText = item.kind === "text";
          const preview = previews.get(item.id) ?? ownPreview(item);
          const title = item.title.trim() || (isText && preview.text) || t.own.untitled;
          const date = isText ? "" : item.date.trim();
          const caption = [title, date].filter(Boolean).join(" · ");
          const label = isText ? title : preview.text || title;
          const subline = isText
            ? t.own.slideCount(item.slides.length)
            : preview.text
              ? [title, date ? messageDateYear(date) || date : ""]
                  .filter(Boolean)
                  .join(" · ")
              : "";
          return (
            <div
              key={item.id}
              draggable={canReorder}
              onDragStart={(e) => {
                setDragId(item.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overId !== item.id) setOverId(item.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && dragId !== item.id) onReorder(dragId, item.id);
                endDrag();
              }}
              onDragEnd={endDrag}
              onClick={() => onShow(item)}
              onDoubleClick={() => onPlay(item)}
              title={`${caption}\n${t.selectedPanel.openOrGoLive}`}
              className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border transition-colors cursor-pointer select-none ${
                dragId === item.id ? "opacity-40" : ""
              } ${
                overId === item.id && dragId !== item.id
                  ? "border-primary bg-primary/10"
                  : item.id === activeId
                    ? "bg-primary/20 border-primary"
                    : "bg-surface-secondary border-border hover:bg-surface-hover"
              }`}
            >
              {canReorder && (
                <Icon
                  name="GripVertical"
                  size={12}
                  className="shrink-0 text-text-muted cursor-grab"
                />
              )}
              <div className="flex flex-col flex-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  {isText && (
                    <Icon
                      name="Type"
                      size={12}
                      className="shrink-0 text-primary"
                    />
                  )}
                  {preview.number !== null && (
                    <span className="text-xs font-semibold text-primary shrink-0">
                      {preview.number}.
                    </span>
                  )}
                  <span className="text-xs text-text-secondary truncate flex-1 min-w-0">
                    <HighlightedText
                      result={highlightSnippet(label, tokens, {
                        snippetLen: 0,
                        exact,
                      })}
                      fallback={label}
                    />
                  </span>
                </div>
                {subline && (
                  <span className="pl-4 text-right text-[11px] text-primary/80 truncate leading-snug">
                    {subline}
                  </span>
                )}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(item);
                }}
                title={t.own.edit}
                className="w-5 h-5 shrink-0 flex items-center justify-center rounded text-text-secondary hover:bg-text-secondary hover:text-white transition-colors"
              >
                <Icon name="Pencil" size={11} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isSelected) onSelect(item);
                }}
                disabled={isSelected}
                title={
                  isSelected
                    ? t.songRow.alreadySelected
                    : t.songRow.addToSelection
                }
                className="w-5 h-5 shrink-0 flex items-center justify-center rounded text-primary hover:bg-primary hover:text-white transition-colors disabled:text-disabled disabled:hover:bg-transparent"
              >
                <Icon name={isSelected ? "Check" : "ListPlus"} size={12} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(item);
                }}
                title={t.own.deleteOne}
                className="w-5 h-5 shrink-0 flex items-center justify-center rounded text-danger hover:bg-danger hover:text-white transition-colors"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
          );
        })}
        {canReorder && (
          <p className="text-text-muted text-[10px] text-center pt-1">
            {t.selectedPanel.reorderHint}
          </p>
        )}
      </div>
    </div>
  );
}
