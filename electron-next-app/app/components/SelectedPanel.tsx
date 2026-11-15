"use client";

import type { ApiItem } from "../lib/types";
import { useEffect, useRef, useState } from "react";
import {
  entryRowId,
  entryTitle,
  keyMatches,
  moveFolder,
  newFolder,
  songEntryKey,
  type SelectedEntry,
  type SelectedFolder,
} from "../lib/selection";
import { useI18n } from "../lib/i18n/context";
import Icon, { type IconName } from "./Icon";
import SongListRow from "./SongListRow";
import ConfirmDialog from "./ConfirmDialog";

interface SelectedPanelProps {
  customSongs: ApiItem[];
  entries: SelectedEntry[];
  folders: SelectedFolder[];
  activeKey: string | null;
  liveKey: string | null;
  selectedKeys: Set<string>;
  onOpen: (entry: SelectedEntry, goLive: boolean) => void;
  onShow: (item: ApiItem) => void;
  onPlay: (item: ApiItem) => void;
  onSelect: (item: ApiItem) => void;
  onRemove: (rowId: string) => void;
  onMove: (
    rowId: string,
    folderId: string | undefined,
    beforeRowId?: string,
  ) => void;
  onFoldersChange: (folders: SelectedFolder[]) => void;
  onDuplicateFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onClearAll: () => void;
}

type Drag =
  | { kind: "entry"; rowId: string; folderId?: string }
  | { kind: "folder"; id: string };

const KIND_ICON: Record<SelectedEntry["kind"], IconName> = {
  song: "Music",
  bible: "BookOpen",
  message: "Mic",
  own: "NotebookPen",
};

function uniqueName(base: string, folders: SelectedFolder[]): string {
  const taken = new Set(folders.map((folder) => folder.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

function FolderNameInput({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };

  return (
    <input
      ref={ref}
      type="text"
      defaultValue={initial}
      maxLength={80}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        else if (e.key === "Escape") finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className="flex-1 min-w-0 px-1 text-xs font-semibold border border-primary rounded bg-surface text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
    />
  );
}

export default function SelectedPanel({
  customSongs,
  entries,
  folders,
  activeKey,
  liveKey,
  selectedKeys,
  onOpen,
  onShow,
  onPlay,
  onSelect,
  onRemove,
  onMove,
  onFoldersChange,
  onDuplicateFolder,
  onDeleteFolder,
  onClearAll,
}: SelectedPanelProps) {
  const { t } = useI18n();
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmFolder, setConfirmFolder] = useState<SelectedFolder | null>(
    null,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const folderIds = new Set(folders.map((folder) => folder.id));
  const byFolder = new Map<string, SelectedEntry[]>();
  const loose: SelectedEntry[] = [];
  for (const entry of entries) {
    if (entry.folderId && folderIds.has(entry.folderId)) {
      const list = byFolder.get(entry.folderId) ?? [];
      list.push(entry);
      byFolder.set(entry.folderId, list);
    } else {
      loose.push(entry);
    }
  }

  const endDrag = () => {
    setDrag(null);
    setOver(null);
  };

  const hover = (id: string) => {
    if (over !== id) setOver(id);
  };

  const createFolder = () => {
    const folder = newFolder(uniqueName(t.selectedPanel.newFolder, folders));
    onFoldersChange([
      ...folders.map((f) => ({ ...f, open: false })),
      folder,
    ]);
    setEditingId(folder.id);
  };

  const toggleFolder = (folder: SelectedFolder, header: HTMLElement) => {
    const list = listRef.current;
    if (folder.open && list) {
      const block = header.parentElement;
      requestAnimationFrame(() => {
        if (!block) return;
        const above =
          block.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (above < 0) list.scrollTop += above;
      });
    }
    onFoldersChange(
      folders.map((f) => ({
        ...f,
        open: f.id === folder.id ? !f.open : false,
      })),
    );
  };

  const finishRename = (id: string, value: string | null) => {
    setEditingId(null);
    const name = value?.trim();
    if (!name) return;
    onFoldersChange(folders.map((f) => (f.id === id ? { ...f, name } : f)));
  };

  const askDeleteFolder = (folder: SelectedFolder) => {
    if ((byFolder.get(folder.id)?.length ?? 0) === 0) onDeleteFolder(folder.id);
    else setConfirmFolder(folder);
  };

  const renderEntry = (entry: SelectedEntry, folderId: string | undefined) => {
    const rowId = entryRowId(entry);
    const { main, sub, musicKey } = entryTitle(entry);
    const paragraph =
      entry.kind === "message" && entry.pnum !== undefined
        ? `${t.messagesBrowser.paragraphShort} ${entry.pnum}${
            entry.part && entry.parts ? ` · ${entry.part}/${entry.parts}` : ""
          }`
        : "";
    const isLive = keyMatches(entry.key, liveKey);
    const isPreselected = keyMatches(entry.key, activeKey) && !isLive;
    const isDragged = drag?.kind === "entry" && drag.rowId === rowId;
    const isOver = over === `row:${rowId}` && !isDragged;
    return (
      <div
        key={rowId}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          setDrag({ kind: "entry", rowId, folderId });
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (drag?.kind !== "entry") return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          hover(`row:${rowId}`);
        }}
        onDrop={(e) => {
          if (drag?.kind !== "entry") return;
          e.preventDefault();
          e.stopPropagation();
          if (drag.rowId !== rowId) onMove(drag.rowId, folderId, rowId);
          endDrag();
        }}
        onDragEnd={endDrag}
        onClick={() => onOpen(entry, false)}
        onDoubleClick={() => onOpen(entry, true)}
        title={t.selectedPanel.openOrGoLive}
        className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
          isDragged ? "opacity-40" : ""
        } ${
          isOver
            ? "border-primary bg-primary/10"
            : isLive
              ? "bg-primary/20 border-primary"
              : isPreselected
                ? "bg-amber-500/15 border-amber-500/70"
                : "bg-surface-secondary border-border hover:bg-surface-hover"
        }`}
      >
        <Icon
          name="GripVertical"
          size={12}
          className="shrink-0 text-text-muted cursor-grab"
        />
        <Icon
          name={entry.kind === "own" && entry.text ? "Type" : KIND_ICON[entry.kind]}
          size={11}
          className="shrink-0 text-text-muted"
        />
        <span className="flex-1 min-w-0 overflow-hidden flex items-baseline gap-1.5">
          <span className="shrink-0 max-w-full min-w-0 flex items-baseline gap-1.5">
            <span className="min-w-0 text-xs font-semibold text-primary truncate">
              {main}
            </span>
            {musicKey && (
              <span
                title={t.songRow.musicKey}
                className="shrink-0 text-xs font-semibold text-primary"
              >
                {musicKey}
              </span>
            )}
            {paragraph && (
              <span className="shrink-0 text-xs font-semibold text-primary">
                {paragraph}
              </span>
            )}
          </span>
          {sub && (
            <span className="min-w-0 text-[10px] text-text-muted truncate">
              {sub}
            </span>
          )}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove(rowId);
          }}
          title={t.selectedPanel.removeFromSelection}
          className="shrink-0 w-5 h-5 flex items-center justify-center rounded text-danger hover:bg-danger hover:text-white transition-colors"
        >
          <Icon name="X" size={14} />
        </button>
      </div>
    );
  };

  const renderFolder = (folder: SelectedFolder) => {
    const items = byFolder.get(folder.id) ?? [];
    const editing = editingId === folder.id;
    const isDragged = drag?.kind === "folder" && drag.id === folder.id;
    const isOver =
      over === `folder:${folder.id}` &&
      !isDragged &&
      !(drag?.kind === "entry" && drag.folderId === folder.id);
    const hasLive = items.some((entry) => keyMatches(entry.key, liveKey));
    const hasActive = items.some((entry) => keyMatches(entry.key, activeKey));
    return (
      <div
        key={folder.id}
        onDragOver={(e) => {
          if (!drag || isDragged) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          hover(`folder:${folder.id}`);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (drag?.kind === "entry") onMove(drag.rowId, folder.id);
          else if (drag?.kind === "folder") {
            onFoldersChange(moveFolder(folders, drag.id, folder.id));
          }
          endDrag();
        }}
      >
        <div
          draggable={!editing}
          onDragStart={(e) => {
            setDrag({ kind: "folder", id: folder.id });
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragEnd={endDrag}
          onClick={(e) => {
            if (!editing) toggleFolder(folder, e.currentTarget);
          }}
          onContextMenu={(e) => {
            const api = window.api;
            if (editing || !api) return;
            e.preventDefault();
            void api
              .popupMenu([
                { id: "duplicate", label: t.selectedPanel.duplicateFolder },
              ])
              .then((choice) => {
                if (choice !== "duplicate") return;
                onDuplicateFolder(
                  folder.id,
                  uniqueName(t.selectedPanel.copyName(folder.name), folders),
                );
              });
          }}
          title={t.selectedPanel.folderHint}
          className={`flex items-center gap-1.5 px-1.5 py-1 rounded border cursor-pointer select-none transition-colors ${
            folder.open ? "sticky top-0 z-10" : ""
          } ${isDragged ? "opacity-40" : ""} ${
            isOver
              ? "border-primary bg-surface-hover text-primary"
              : `border-transparent bg-surface hover:bg-surface-hover ${
                  folder.open ? "text-primary" : "text-text-primary"
                }`
          }`}
        >
          <Icon
            name={folder.open ? "ChevronDown" : "ChevronRight"}
            size={12}
            className="shrink-0"
          />
          <Icon
            name={folder.open ? "FolderOpen" : "Folder"}
            size={13}
            className="shrink-0"
          />
          {editing ? (
            <FolderNameInput
              initial={folder.name}
              onDone={(name) => finishRename(folder.id, name)}
            />
          ) : (
            <>
              <span className="flex-1 min-w-0 flex items-center gap-1.5">
                <span
                  title={folder.name}
                  className="min-w-0 truncate text-xs font-semibold"
                >
                  {folder.name}
                </span>
                <span className="shrink-0 text-[10px] text-text-muted">
                  ({items.length})
                </span>
                {!folder.open && (hasLive || hasActive) && (
                  <span
                    title={
                      hasLive
                        ? t.selectedPanel.liveInFolder
                        : t.selectedPanel.activeInFolder
                    }
                    className={`shrink-0 w-1.5 h-1.5 rounded-full ${
                      hasLive ? "bg-primary" : "bg-amber-500"
                    }`}
                  />
                )}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingId(folder.id);
                }}
                title={t.selectedPanel.renameFolder}
                className="shrink-0 w-5 h-5 flex items-center justify-center rounded text-text-secondary hover:bg-text-secondary hover:text-white transition-colors"
              >
                <Icon name="Pencil" size={11} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  askDeleteFolder(folder);
                }}
                title={t.selectedPanel.deleteFolder}
                className="shrink-0 w-5 h-5 flex items-center justify-center rounded text-danger hover:bg-danger hover:text-white transition-colors"
              >
                <Icon name="Trash2" size={12} />
              </button>
            </>
          )}
        </div>
        {folder.open && items.length > 0 && (
          <div className="ml-3 mt-0.5 mb-1 border-l border-border pl-2 space-y-0.5">
            {items.map((entry) => renderEntry(entry, folder.id))}
          </div>
        )}
      </div>
    );
  };

  const isEmpty = entries.length === 0 && folders.length === 0;

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      <ConfirmDialog
        open={confirmClear}
        title={t.selectedPanel.confirmClearTitle}
        message={t.selectedPanel.confirmClearMessage(
          entries.length,
          folders.length,
        )}
        confirmLabel={t.selectedPanel.clearAll}
        icon="Trash2"
        onConfirm={() => {
          onClearAll();
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
      <ConfirmDialog
        open={!!confirmFolder}
        title={t.selectedPanel.confirmDeleteFolderTitle}
        message={
          confirmFolder
            ? t.selectedPanel.confirmDeleteFolderMessage(
                confirmFolder.name,
                byFolder.get(confirmFolder.id)?.length ?? 0,
              )
            : ""
        }
        confirmLabel={t.selectedPanel.deleteFolder}
        icon="Trash2"
        onConfirm={() => {
          if (confirmFolder) onDeleteFolder(confirmFolder.id);
          setConfirmFolder(null);
        }}
        onCancel={() => setConfirmFolder(null)}
      />
      {customSongs.length > 0 && (
        <div className="shrink-0 px-2 pt-2">
          <h2 className="text-xs font-semibold text-text-primary mb-1">
            {t.selectedPanel.mySongsCount(customSongs.length)}
          </h2>
          <div className="space-y-0.5 max-h-50 overflow-y-auto overflow-x-hidden">
            {customSongs.map((item) => (
              <SongListRow
                key={`custom-${item.id}`}
                item={item}
                isSelected={selectedKeys.has(songEntryKey("custom", item.id))}
                isActive={activeKey === songEntryKey("custom", item.id)}
                onShow={() => onShow(item)}
                onPlay={() => onPlay(item)}
                onSelect={() => onSelect(item)}
                showId={false}
              />
            ))}
          </div>
          <div className="border-t border-border mt-2"></div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col p-1">
        <div className="flex-1 min-h-0 flex flex-col rounded-md border border-primary/60 overflow-hidden">
          <div className="shrink-0 flex justify-between items-center gap-2 px-2 pt-1.5 pb-1">
            <h2 className="text-xs font-semibold text-text-primary">
              {t.selectedPanel.selected}
            </h2>
            <div className="flex items-center gap-1">
              <button
                onClick={createFolder}
                title={t.selectedPanel.newFolderHint}
                className="px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary hover:text-white rounded transition-colors flex items-center gap-1"
              >
                <Icon name="FolderPlus" size={11} />
                {t.selectedPanel.newFolder}
              </button>
              {!isEmpty && (
                <button
                  onClick={() => setConfirmClear(true)}
                  title={t.selectedPanel.clearAllHint}
                  className="px-2 py-0.5 text-[10px] font-semibold text-danger hover:bg-danger hover:text-white rounded transition-colors flex items-center gap-1"
                >
                  <Icon name="Trash2" size={11} />
                  {t.selectedPanel.clearAll}
                </button>
              )}
            </div>
          </div>

          <div
            ref={listRef}
            onDragOver={(e) => {
              if (drag?.kind !== "entry") return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              hover("loose");
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag?.kind === "entry") onMove(drag.rowId, undefined);
              endDrag();
            }}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-1.5 pb-1.5"
          >
            <div className="space-y-0.5">
              {folders.map(renderFolder)}
              {loose.map((entry) => renderEntry(entry, undefined))}
              {drag?.kind === "entry" && drag.folderId && (
                <div
                  className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border border-dashed text-[10px] transition-colors ${
                    over === "loose"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border-secondary text-text-muted"
                  }`}
                >
                  <Icon name="FolderOutput" size={12} className="shrink-0" />
                  {t.selectedPanel.dropOutOfFolder}
                </div>
              )}
              {isEmpty && (
                <p className="text-text-muted text-xs text-center py-2">
                  {t.selectedPanel.empty}
                </p>
              )}
              {entries.length > 1 && folders.length === 0 && (
                <p className="text-text-muted text-[10px] text-center pt-1">
                  {t.selectedPanel.reorderHint}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
