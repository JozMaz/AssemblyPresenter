"use client";

import { useMemo, useState } from "react";
import { normalizeSearch } from "../lib/textUtils";
import { useDebounced } from "../hooks/useDebounced";
import { useI18n } from "../lib/i18n/context";
import { useLibraryState } from "../lib/libraryState";
import { useRememberedScroll } from "../hooks/useRememberedScroll";
import {
  formatSeconds,
  graphicEntryKey,
  isVideoImage,
  type GraphicFolder,
} from "../lib/graphics";
import { hasDraggedFiles } from "../lib/graphicsImport";
import type { GraphicsStatus } from "../hooks/useGraphicsLibrary";
import ConfirmDialog from "./ConfirmDialog";
import GraphicFrame from "./GraphicFrame";
import Icon from "./Icon";

const inputClass =
  "w-full px-2 py-1 pr-7 text-xs border border-border-secondary rounded hover:border-primary/60 transition-colors focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted";

const tileButton =
  "w-6 h-6 flex items-center justify-center rounded bg-black/60 text-white backdrop-blur-sm transition-colors";

const NEW_TILE = "new";

interface GraphicsBrowserProps {
  folders: GraphicFolder[];
  status: GraphicsStatus;
  activeId: string | null;
  liveId: string | null;
  selectedKeys: Set<string>;
  onShow: (folder: GraphicFolder) => void;
  onPlay: (folder: GraphicFolder) => void;
  onSelect: (folder: GraphicFolder) => void;
  onEdit: (folder: GraphicFolder) => void;
  onCreate: (files?: File[]) => void;
  onAddFiles: (folder: GraphicFolder, files: File[]) => void;
  onDelete: (folder: GraphicFolder) => void;
  onReorder: (fromId: string, toId: string) => void;
}

const droppedFiles = (e: React.DragEvent): File[] =>
  Array.from(e.dataTransfer.files ?? []);

export default function GraphicsBrowser({
  folders,
  status,
  activeId,
  liveId,
  selectedKeys,
  onShow,
  onPlay,
  onSelect,
  onEdit,
  onCreate,
  onAddFiles,
  onDelete,
  onReorder,
}: GraphicsBrowserProps) {
  const { t, lang } = useI18n();
  const term = useLibraryState((s) => s.graphicsSearch);
  const setTerm = useLibraryState((s) => s.setGraphicsSearch);
  const debounced = useDebounced(term, 150);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [fileOver, setFileOver] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<GraphicFolder | null>(
    null,
  );

  const tokens = useMemo(() => {
    const norm = normalizeSearch(debounced);
    return norm ? norm.split(" ").filter(Boolean) : [];
  }, [debounced]);

  const rows = useMemo(() => {
    if (tokens.length === 0) return folders;
    return folders.filter((folder) => {
      const text = normalizeSearch(
        [folder.name, ...folder.images.map((image) => image.name)].join(" "),
      );
      return tokens.every((token) => text.includes(token));
    });
  }, [folders, tokens]);

  const ready = status === "ready";
  const canReorder = ready && tokens.length === 0 && folders.length > 1;

  const { ref: listRef, onScroll } = useRememberedScroll<HTMLDivElement>(
    "graphics",
    ready && folders.length > 0,
  );

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const fileTarget = (id: string) => ({
    onDragEnter: (e: React.DragEvent) => {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      setFileOver(id);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setFileOver((prev) => (prev === id ? null : prev));
    },
  });

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t.graphics.confirmDeleteTitle}
        message={
          pendingDelete
            ? t.graphics.confirmDeleteMessage(
                pendingDelete.name.trim() || t.graphics.untitled,
                pendingDelete.images.length,
              )
            : ""
        }
        confirmLabel={t.common.delete}
        icon="Trash2"
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
      <div className="shrink-0 px-2 pt-2 flex items-center gap-1">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            placeholder={t.graphics.searchPlaceholder}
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
              title={t.graphics.clearSearch}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
            >
              <Icon name="X" size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="shrink-0 px-2 pt-1 text-[10px] text-text-muted">
        {tokens.length > 0
          ? t.graphics.countOf(rows.length, folders.length)
          : t.graphics.count(folders.length)}
      </div>

      <div
        ref={listRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto px-2 pt-2 pb-2 mt-1"
      >
        {status === "loading" && (
          <p className="text-text-muted text-xs text-center py-2 flex items-center justify-center gap-1.5">
            <Icon name="Loader" size={12} className="animate-spin" />
            {t.graphics.loading}
          </p>
        )}
        {status === "failed" && (
          <div className="flex gap-2 items-start rounded-md border border-danger/40 bg-danger/5 px-2.5 py-2 text-[11px] leading-snug text-text-primary">
            <Icon
              name="TriangleAlert"
              size={14}
              className="shrink-0 mt-px text-danger"
            />
            <span>{t.graphics.loadFailed}</span>
          </div>
        )}
        {ready && folders.length === 0 && (
          <p className="text-text-muted text-xs text-center pb-2 px-2 leading-snug">
            {t.graphics.empty}
          </p>
        )}
        {ready && folders.length > 0 && rows.length === 0 && (
          <p className="text-text-muted text-xs text-center pb-2">
            {t.common.noResults}
          </p>
        )}
        {ready && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
            {rows.map((folder) => {
              const cover = folder.images[0];
              const name = folder.name.trim() || t.graphics.untitled;
              const isActive = folder.id === activeId;
              const isLive = folder.id === liveId;
              const isSelected = selectedKeys.has(graphicEntryKey(folder.id));
              const isOver =
                (overId === folder.id && dragId !== folder.id) ||
                fileOver === folder.id;
              return (
                <div
                  key={folder.id}
                  draggable={canReorder}
                  onDragStart={(e) => {
                    setDragId(folder.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  {...fileTarget(folder.id)}
                  onDragOver={(e) => {
                    if (hasDraggedFiles(e)) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "copy";
                      if (fileOver !== folder.id) setFileOver(folder.id);
                      return;
                    }
                    if (!dragId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (overId !== folder.id) setOverId(folder.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (hasDraggedFiles(e)) {
                      setFileOver(null);
                      const files = droppedFiles(e);
                      if (files.length > 0) onAddFiles(folder, files);
                      return;
                    }
                    if (dragId && dragId !== folder.id) {
                      onReorder(dragId, folder.id);
                    }
                    endDrag();
                  }}
                  onDragEnd={endDrag}
                  onClick={() => onShow(folder)}
                  onDoubleClick={() => onPlay(folder)}
                  title={
                    fileOver === folder.id
                      ? t.graphics.dropToAdd
                      : `${name}\n${t.graphics.openHint}`
                  }
                  className={`group relative flex flex-col rounded-md border p-1 cursor-pointer select-none transition-colors ${
                    dragId === folder.id ? "opacity-40" : ""
                  } ${
                    isOver
                      ? "border-primary bg-primary/10 ring-2 ring-primary/50"
                      : isActive
                        ? "bg-primary/20 border-primary"
                        : "bg-surface-secondary border-border hover:bg-surface-hover"
                  }`}
                >
                  {cover ? (
                    <GraphicFrame
                      file={cover.thumb}
                      zoom={cover.zoom}
                      sizes="160px"
                      className="rounded"
                    />
                  ) : (
                    <div className="aspect-video rounded bg-black flex items-center justify-center text-white/40">
                      <Icon name="ImageOff" size={20} />
                    </div>
                  )}
                  {isLive && (
                    <span
                      className="absolute left-2 top-2 w-5 h-5 flex items-center justify-center rounded bg-primary text-white shadow"
                      title={t.graphics.live}
                    >
                      <Icon name="MonitorPlay" size={11} />
                    </span>
                  )}
                  <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit(folder);
                      }}
                      title={t.graphics.edit}
                      className={`${tileButton} hover:bg-text-secondary`}
                    >
                      <Icon name="Pencil" size={11} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isSelected) onSelect(folder);
                      }}
                      disabled={isSelected}
                      title={
                        isSelected
                          ? t.songRow.alreadySelected
                          : t.songRow.addToSelection
                      }
                      className={`${tileButton} hover:bg-primary disabled:hover:bg-black/60`}
                    >
                      <Icon name={isSelected ? "Check" : "ListPlus"} size={12} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingDelete(folder);
                      }}
                      title={t.graphics.deleteFolder}
                      className={`${tileButton} hover:bg-danger`}
                    >
                      <Icon name="X" size={13} />
                    </button>
                  </div>
                  <div className="px-0.5 pt-1 min-w-0">
                    <div className="text-xs font-semibold text-text-primary truncate">
                      {name}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-text-muted min-w-0">
                      <span className="truncate">
                        {t.graphics.imageCount(
                          folder.images.length,
                          folder.images.filter(isVideoImage).length,
                        )}
                      </span>
                      {folder.autoplay && folder.images.length > 1 && (
                        <span
                          className="shrink-0 flex items-center gap-0.5 text-primary"
                          title={t.graphics.slideshowEvery(
                            formatSeconds(folder.intervalSec, lang),
                          )}
                        >
                          <Icon name="Repeat" size={10} />
                          {formatSeconds(folder.intervalSec, lang)} s
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {tokens.length === 0 && (
              <button
                {...fileTarget(NEW_TILE)}
                onDragOver={(e) => {
                  if (!hasDraggedFiles(e)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                  if (fileOver !== NEW_TILE) setFileOver(NEW_TILE);
                }}
                onDrop={(e) => {
                  if (!hasDraggedFiles(e)) return;
                  e.preventDefault();
                  setFileOver(null);
                  const files = droppedFiles(e);
                  onCreate(files.length > 0 ? files : undefined);
                }}
                onClick={() => onCreate()}
                title={t.graphics.newFolderHint}
                className={`flex flex-col items-center justify-center gap-1 min-h-24 rounded-md border-2 border-dashed transition-colors ${
                  fileOver === NEW_TILE
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border-secondary text-text-muted hover:border-primary hover:text-primary hover:bg-surface-hover"
                }`}
              >
                <Icon name="Plus" size={22} />
                <span className="text-[11px] font-semibold">
                  {t.graphics.newFolder}
                </span>
              </button>
            )}
          </div>
        )}
        {canReorder && (
          <p className="text-text-muted text-[10px] text-center pt-2">
            {t.graphics.reorderHint}
          </p>
        )}
      </div>
    </div>
  );
}
