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
  uniqueName,
  type SelectedEntry,
  type SelectedFolder,
} from "../lib/selection";
import { useI18n } from "../lib/i18n/context";
import { latestBlink, type LiveBlink } from "../lib/liveBlink";
import LiveBlinkMark from "./LiveBlinkMark";
import Icon, { type IconName } from "./Icon";
import SongListRow from "./SongListRow";
import ConfirmDialog from "./ConfirmDialog";
import { hasDraggedFiles } from "../lib/graphicsImport";

interface SelectedPanelProps {
  customSongs: ApiItem[];
  entries: SelectedEntry[];
  folders: SelectedFolder[];
  activeKey: string | null;
  liveKey: string | null;
  selectedKeys: Set<string>;
  blinks: Map<string, LiveBlink>;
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
  onImportDocument: (file: File) => void;
}

type Drag =
  | { kind: "entry"; rowId: string; folderId?: string }
  | { kind: "folder"; id: string };

const KIND_ICON: Record<SelectedEntry["kind"], IconName> = {
  song: "Music",
  bible: "BookOpen",
  message: "Mic",
  own: "NotebookPen",
  graphic: "Images",
};

const STRIP_EDGE_PX = 28;
const STRIP_EDGE_STEP = 12;
const STRIP_REVEAL_PX = 12;

interface MountainTone {
  shape: string;
  body: string;
}

function Mountain({ tone }: { tone: MountainTone }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <svg
        viewBox="0 0 16 24"
        preserveAspectRatio="none"
        className={`absolute left-0 top-0 h-full w-4 ${tone.shape}`}
      >
        <path d="M0 24C8 24 8 0.5 16 0.5V24Z" stroke="none" />
        <path
          d="M0 24C8 24 8 0.5 16 0.5"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        className={`absolute inset-y-0 left-[15px] right-[15px] border-t ${tone.body}`}
      />
      <svg
        viewBox="0 0 16 24"
        preserveAspectRatio="none"
        className={`absolute right-0 top-0 h-full w-4 ${tone.shape}`}
      >
        <path d="M16 24C8 24 8 0.5 0 0.5V24Z" stroke="none" />
        <path
          d="M16 24C8 24 8 0.5 0 0.5"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

const MOUNTAIN_ACTIVE: MountainTone = {
  shape: "fill-primary stroke-primary",
  body: "bg-primary border-primary",
};
const MOUNTAIN_OVER: MountainTone = {
  shape: "fill-surface-hover stroke-primary",
  body: "bg-surface-hover border-primary",
};
const MOUNTAIN_IDLE: MountainTone = {
  shape:
    "fill-surface-secondary stroke-border-secondary group-hover:fill-surface-hover",
  body: "bg-surface-secondary border-border-secondary group-hover:bg-surface-hover",
};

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
  blinks,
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
  onImportDocument,
}: SelectedPanelProps) {
  const { t } = useI18n();
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmFolder, setConfirmFolder] = useState<SelectedFolder | null>(
    null,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);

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

  const openFolder = folders.find((folder) => folder.open);
  const viewFolderId = openFolder?.id;
  const visible = openFolder ? (byFolder.get(openFolder.id) ?? []) : loose;
  const showLooseTab = folders.length > 0 && loose.length > 0;
  const tabs: (SelectedFolder | null)[] = showLooseTab
    ? [null, ...folders]
    : folders;
  const activeTab = tabs.findIndex((folder) => folder?.id === viewFolderId);
  const peak = activeTab >= 0 ? activeTab : 0;

  useEffect(() => {
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>("[data-active]");
    if (!strip || !tab) return;
    const start = tab.offsetLeft - STRIP_REVEAL_PX;
    const end = tab.offsetLeft + tab.offsetWidth + STRIP_REVEAL_PX;
    if (start < strip.scrollLeft) strip.scrollLeft = start;
    else if (end > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = end - strip.clientWidth;
    }
  }, [viewFolderId, folders]);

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

  const showFolder = (id: string | undefined) => {
    if (id === viewFolderId) return;
    onFoldersChange(folders.map((f) => ({ ...f, open: f.id === id })));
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

  const openFolderMenu = (folder: SelectedFolder) => {
    const api = window.api;
    if (!api) return;
    void api
      .popupMenu([
        { id: "rename", label: t.selectedPanel.renameFolder },
        { id: "duplicate", label: t.selectedPanel.duplicateFolder },
        { id: "delete", label: t.selectedPanel.deleteFolder },
      ])
      .then((choice) => {
        if (choice === "rename") setEditingId(folder.id);
        else if (choice === "delete") askDeleteFolder(folder);
        else if (choice === "duplicate") {
          onDuplicateFolder(
            folder.id,
            uniqueName(t.selectedPanel.copyName(folder.name), folders),
          );
        }
      });
  };

  const tabAccepts = (id: string | undefined) => {
    if (drag?.kind === "entry") return drag.folderId !== id;
    if (drag?.kind === "folder") return !!id && drag.id !== id;
    return false;
  };

  const dropOnTab = (id: string | undefined) => {
    if (drag?.kind === "entry") onMove(drag.rowId, id);
    else if (drag?.kind === "folder" && id) {
      onFoldersChange(moveFolder(folders, drag.id, id));
    }
  };

  const renderEntry = (entry: SelectedEntry, folderId: string | undefined) => {
    const rowId = entryRowId(entry);
    const title = entryTitle(entry);
    const { main, musicKey } = title;
    const sub =
      entry.kind === "graphic" ? t.graphics.imageCount(entry.count) : title.sub;
    const paragraph =
      entry.kind === "message" && entry.pnum !== undefined
        ? `${t.messagesBrowser.paragraphShort} ${entry.pnum}${
            entry.lastPnum ? `–${entry.lastPnum}` : ""
          }${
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
        className={`relative flex items-center gap-1.5 px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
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
        <LiveBlinkMark blink={blinks.get(rowId)} className="-inset-px" />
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

  const renderTab = (folder: SelectedFolder | null, idx: number) => {
    const id = folder?.id;
    const overKey = `tab:${id ?? ""}`;
    const items = folder ? (byFolder.get(folder.id) ?? []) : loose;
    const active = viewFolderId === id;
    const editing = !!folder && editingId === folder.id;
    const isDragged = !!folder && drag?.kind === "folder" && drag.id === folder.id;
    const isOver = over === overKey;
    const hasLive =
      !active && items.some((entry) => keyMatches(entry.key, liveKey));
    const hasActive =
      !active && items.some((entry) => keyMatches(entry.key, activeKey));
    const blink = active ? null : latestBlink(blinks, items.map(entryRowId));
    return (
      <div
        key={id ?? ""}
        data-active={active || undefined}
        style={{ zIndex: active ? 50 : 40 - Math.abs(idx - peak) }}
        draggable={!!folder && !editing}
        onDragStart={(e) => {
          if (!folder) return;
          setDrag({ kind: "folder", id: folder.id });
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={endDrag}
        onDragOver={(e) => {
          if (!tabAccepts(id)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          hover(overKey);
        }}
        onDragLeave={(e) => {
          if (
            over === overKey &&
            !e.currentTarget.contains(e.relatedTarget as Node | null)
          ) {
            setOver(null);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          dropOnTab(id);
          endDrag();
        }}
        onClick={() => {
          if (!editing) showFolder(id);
        }}
        onDoubleClick={() => {
          if (folder) setEditingId(folder.id);
        }}
        onContextMenu={(e) => {
          if (!folder || editing) return;
          e.preventDefault();
          openFolderMenu(folder);
        }}
        title={
          folder
            ? `${folder.name}\n${t.selectedPanel.folderHint}`
            : t.selectedPanel.looseHint
        }
        className={`group relative h-6 flex items-center gap-1 px-3.5 text-[11px] font-semibold select-none cursor-pointer ${
          idx > 0 ? "-ml-2.5" : ""
        } ${
          editing
            ? "w-44 shrink-0"
            : active
              ? "shrink-0 max-w-56"
              : "min-w-[5.5rem] max-w-44"
        } ${isDragged ? "opacity-40" : ""} ${
          isOver
            ? "text-primary"
            : active
              ? "text-white"
              : "text-text-secondary hover:text-text-primary"
        }`}
      >
        <Mountain
          tone={isOver ? MOUNTAIN_OVER : active ? MOUNTAIN_ACTIVE : MOUNTAIN_IDLE}
        />
        <LiveBlinkMark
          blink={blink}
          className="inset-x-2.5 inset-y-0.5 rounded-full"
        />
        {!folder && <Icon name="Inbox" size={11} className="shrink-0" />}
        {editing ? (
          <FolderNameInput
            initial={folder.name}
            onDone={(name) => finishRename(folder.id, name)}
          />
        ) : (
          <>
            <span className="min-w-0 truncate">
              {folder ? folder.name : t.selectedPanel.looseTab}
            </span>
            <span
              className={`shrink-0 text-[10px] ${
                active && !isOver ? "text-white/80" : "text-text-muted"
              }`}
            >
              {items.length}
            </span>
          </>
        )}
        {(hasLive || hasActive) && (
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
        {folder && active && !editing && (
          <>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setEditingId(folder.id);
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              title={t.selectedPanel.renameFolder}
              className="shrink-0 w-4 h-4 flex items-center justify-center rounded text-white/80 hover:bg-white/20 hover:text-white transition-colors"
            >
              <Icon name="Pencil" size={10} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                askDeleteFolder(folder);
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              title={t.selectedPanel.deleteFolder}
              className="shrink-0 w-4 h-4 flex items-center justify-center rounded text-white/80 hover:bg-danger hover:text-white transition-colors"
            >
              <Icon name="Trash2" size={10} />
            </button>
          </>
        )}
      </div>
    );
  };

  const isEmpty = entries.length === 0 && folders.length === 0;
  const emptyMessage = isEmpty
    ? t.selectedPanel.empty
    : visible.length > 0
      ? ""
      : openFolder
        ? t.selectedPanel.emptyFolder
        : t.selectedPanel.pickFolder;

  return (
    <div
      onDragOver={(e) => {
        if (drag || !hasDraggedFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!fileOver) setFileOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFileOver(false);
        }
      }}
      onDrop={(e) => {
        if (drag || !hasDraggedFiles(e)) return;
        e.preventDefault();
        setFileOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onImportDocument(file);
      }}
      className="relative h-full flex flex-col bg-surface overflow-hidden"
    >
      {fileOver && (
        <div className="absolute inset-1 z-20 pointer-events-none rounded-md border-2 border-dashed border-primary bg-primary/10 flex flex-col items-center justify-center gap-2 text-primary">
          <Icon name="FileUp" size={28} />
          <span className="text-xs font-semibold px-4 text-center">
            {t.documentImport.dropHint}
          </span>
        </div>
      )}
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
              <input
                ref={fileInput}
                type="file"
                accept=".docx,.docm,.dotx,.dotm,.doc"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onImportDocument(file);
                }}
              />
              <button
                onClick={() => fileInput.current?.click()}
                title={t.documentImport.buttonHint}
                className="px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary hover:text-white rounded transition-colors flex items-center gap-1"
              >
                <Icon name="FileUp" size={11} />
                {t.documentImport.button}
              </button>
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

          {folders.length > 0 && (
            <div
              ref={stripRef}
              onWheel={(e) => {
                const strip = e.currentTarget;
                if (strip.scrollWidth <= strip.clientWidth || e.deltaX !== 0) {
                  return;
                }
                strip.scrollLeft += e.deltaY;
              }}
              onDragOver={(e) => {
                if (!drag) return;
                const strip = e.currentTarget;
                const box = strip.getBoundingClientRect();
                if (e.clientX < box.left + STRIP_EDGE_PX) {
                  strip.scrollLeft -= STRIP_EDGE_STEP;
                } else if (e.clientX > box.right - STRIP_EDGE_PX) {
                  strip.scrollLeft += STRIP_EDGE_STEP;
                }
              }}
              className="relative isolate shrink-0 flex items-end mb-1.5 px-1.5 pt-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b-2 border-primary"
            >
              {tabs.map(renderTab)}
            </div>
          )}

          <div
            key={viewFolderId ?? ""}
            onDragOver={(e) => {
              if (drag?.kind !== "entry") return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              hover("list");
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag?.kind === "entry") onMove(drag.rowId, viewFolderId);
              endDrag();
            }}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-1.5 pb-1.5"
          >
            <div className="space-y-0.5">
              {visible.map((entry) => renderEntry(entry, viewFolderId))}
              {drag?.kind === "entry" && drag.folderId && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = "move";
                    hover("out");
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (drag?.kind === "entry") onMove(drag.rowId, undefined);
                    endDrag();
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded border border-dashed text-[10px] transition-colors ${
                    over === "out"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border-secondary text-text-muted"
                  }`}
                >
                  <Icon name="FolderOutput" size={12} className="shrink-0" />
                  {t.selectedPanel.dropOutOfFolder}
                </div>
              )}
              {emptyMessage && (
                <p className="text-text-muted text-xs text-center py-2">
                  {emptyMessage}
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
