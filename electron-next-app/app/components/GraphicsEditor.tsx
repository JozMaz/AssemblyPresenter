"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import {
  clampIntervalSec,
  clampTransitionMs,
  clampZoom,
  coverZoom,
  formatClock,
  formatSeconds,
  GRAPHIC_TRANSITIONS,
  isVideoImage,
  MAX_ZOOM,
  MIN_ZOOM,
  moveImage,
  parseSeconds,
  type GraphicFolder,
  type GraphicImage,
  type GraphicTransition,
} from "../lib/graphics";
import {
  ACCEPT_IMAGES,
  importGraphicFile,
  hasDraggedFiles,
  type ImportFailure,
} from "../lib/graphicsImport";
import { releaseGraphicFiles } from "../hooks/useGraphicsLibrary";
import Checkbox from "./Checkbox";
import ConfirmDialog from "./ConfirmDialog";
import GraphicFrame from "./GraphicFrame";
import Icon from "./Icon";

const inputClass =
  "w-full px-2 py-1 text-xs border border-border-secondary rounded hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted transition-colors";
const secondsClass =
  "w-14 px-1 py-0.5 text-xs text-center tabular-nums border border-border-secondary rounded hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary transition-colors disabled:opacity-50";
const labelClass =
  "block text-[10px] font-semibold text-text-secondary uppercase tracking-wide mb-1";
const cardClass =
  "bg-surface-secondary border border-border-secondary rounded-md p-2.5";
const SLIDER_CLASS = `flex-1 min-w-0 h-3 appearance-none bg-transparent cursor-pointer outline-none
  [&::-webkit-slider-runnable-track]:h-0.75 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-border-secondary
  [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:-mt-[4.5px] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-110`;

interface ImportError {
  id: number;
  text: string;
}

interface Drafts {
  transition: string | null;
  interval: string | null;
}

const NO_DRAFTS: Drafts = { transition: null, interval: null };

function applyDrafts(folder: GraphicFolder, drafts: Drafts): GraphicFolder {
  let next = folder;
  if (drafts.transition !== null) {
    const seconds = parseSeconds(drafts.transition);
    if (drafts.transition.trim() && Number.isFinite(seconds)) {
      next = { ...next, transitionMs: clampTransitionMs(seconds * 1000) };
    }
  }
  if (drafts.interval !== null) {
    const seconds = parseSeconds(drafts.interval);
    if (drafts.interval.trim() && Number.isFinite(seconds)) {
      next = { ...next, intervalSec: clampIntervalSec(seconds) };
    }
  }
  return next;
}

export interface IncomingFiles {
  id: number;
  files: File[];
}

interface GraphicsEditorProps {
  initial: GraphicFolder;
  isEditing: boolean;
  incoming?: IncomingFiles | null;
  defaultName: string;
  onSave: (folder: GraphicFolder) => Promise<boolean>;
  onDelete?: () => void;
  onCancel: () => void;
}

export default function GraphicsEditor({
  initial,
  isEditing,
  incoming,
  defaultName,
  onSave,
  onDelete,
  onCancel,
}: GraphicsEditorProps) {
  const { t, lang } = useI18n();
  const [folder, setFolder] = useState<GraphicFolder>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(
    initial.images[0]?.id ?? null,
  );
  const [pending, setPending] = useState(0);
  const [copying, setCopying] = useState<{
    name: string;
    percent: number;
  } | null>(null);
  const [errors, setErrors] = useState<ImportError[]>([]);
  const [drafts, setDrafts] = useState<Drafts>(NO_DRAFTS);
  const [fileOver, setFileOver] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const imported = useRef(new Set<string>());
  const alive = useRef(true);
  const dragDepth = useRef(0);
  const handledIncoming = useRef<number | null>(null);
  const errorSeq = useRef(0);

  const failureText = (reason: ImportFailure, name: string): string => {
    if (reason === "heic") return t.graphicsEditor.failedHeic(name);
    if (reason === "tooLarge") return t.graphicsEditor.failedTooLarge(name);
    if (reason === "unsupported")
      return t.graphicsEditor.failedUnsupported(name);
    if (reason === "unavailable") return t.graphicsEditor.failedUnavailable;
    if (reason === "video") return t.graphicsEditor.failedVideo(name);
    if (reason === "noSpace") return t.graphicsEditor.failedNoSpace(name);
    return t.graphicsEditor.failedSave(name);
  };

  const addError = (text: string) =>
    setErrors((prev) =>
      prev.some((error) => error.text === text)
        ? prev
        : [...prev, { id: ++errorSeq.current, text }],
    );

  const importOne = async (file: File) => {
    let shown = -1;
    const result = await importGraphicFile(file, (share) => {
      const percent = Math.floor(share * 100);
      if (percent === shown || !alive.current) return;
      shown = percent;
      setCopying({ name: file.name, percent });
    });
    if (alive.current && shown >= 0) setCopying(null);
    if (!result.ok) {
      if (alive.current) addError(failureText(result.reason, file.name));
      return;
    }
    const { image } = result;
    if (!alive.current) {
      releaseGraphicFiles([image.file, image.thumb]);
      return;
    }
    imported.current.add(image.file);
    imported.current.add(image.thumb);
    setFolder((prev) => ({ ...prev, images: [...prev.images, image] }));
    setSelectedId((prev) => prev ?? image.id);
  };

  const importFiles = (files: File[]) => {
    if (files.length === 0) return;
    setPending((n) => n + files.length);
    for (const file of files) {
      chain.current = chain.current
        .then(() => importOne(file))
        .catch((err) => {
          console.error("Adding a photo failed", file.name, err);
          if (alive.current) addError(t.graphicsEditor.failedSave(file.name));
        })
        .finally(() => {
          if (alive.current) setPending((n) => Math.max(0, n - 1));
        });
    }
  };

  const takeIncoming = useEffectEvent(() => {
    if (!incoming || handledIncoming.current === incoming.id) return;
    handledIncoming.current = incoming.id;
    importFiles(incoming.files);
  });

  const pasteFiles = useEffectEvent((e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length === 0) return;
    e.preventDefault();
    importFiles(files);
  });

  useEffect(() => {
    alive.current = true;
    const files = imported.current;
    const onPaste = (e: ClipboardEvent) => pasteFiles(e);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("paste", onPaste);
      alive.current = false;
      releaseGraphicFiles([...files]);
    };
  }, []);

  useEffect(() => {
    takeIncoming();
  }, [incoming?.id]);

  const patchImage = (id: string, patch: Partial<GraphicImage>) =>
    setFolder((prev) => ({
      ...prev,
      images: prev.images.map((image) =>
        image.id === id ? { ...image, ...patch } : image,
      ),
    }));

  const removeImage = (id: string) => {
    const index = folder.images.findIndex((image) => image.id === id);
    const neighbour = folder.images[index + 1] ?? folder.images[index - 1];
    setFolder((prev) => ({
      ...prev,
      images: prev.images.filter((image) => image.id !== id),
    }));
    if (id === selectedId) setSelectedId(neighbour?.id ?? null);
  };

  const setTransition = (transition: GraphicTransition) =>
    setFolder((prev) => ({ ...prev, transition }));

  const commitDrafts = () => {
    setFolder((prev) => applyDrafts(prev, drafts));
    setDrafts(NO_DRAFTS);
  };

  const finalFolder = (): GraphicFolder => {
    const next = applyDrafts(folder, drafts);
    return { ...next, name: next.name.trim() || defaultName };
  };

  const dirty =
    pending > 0 ||
    JSON.stringify(applyDrafts(folder, drafts)) !== JSON.stringify(initial);

  const save = async () => {
    if (saving || pending > 0) return;
    const next = { ...finalFolder(), updatedAt: Date.now() };
    setFolder(next);
    setDrafts(NO_DRAFTS);
    setSaving(true);
    await onSave(next);
    if (alive.current) setSaving(false);
  };

  const cancel = () => {
    if (dirty) setConfirmDiscard(true);
    else onCancel();
  };

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  const selected =
    folder.images.find((image) => image.id === selectedId) ?? null;
  const selectedIndex = selected ? folder.images.indexOf(selected) : -1;
  const fill = selected ? coverZoom(selected.width, selected.height) : 1;
  const zoom = selected ? clampZoom(selected.zoom) : 1;
  const transitionSeconds = formatSeconds(folder.transitionMs / 1000, lang);
  const timed = folder.transition !== "cut";
  const transitionLabels: Record<
    GraphicTransition,
    { label: string; hint: string }
  > = {
    dissolve: {
      label: t.graphicsEditor.dissolve,
      hint: t.graphicsEditor.dissolveHint,
    },
    dip: { label: t.graphicsEditor.dip, hint: t.graphicsEditor.dipHint },
    blur: { label: t.graphicsEditor.blur, hint: t.graphicsEditor.blurHint },
    cut: { label: t.graphicsEditor.cut, hint: t.graphicsEditor.cutHint },
  };

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col"
      onDragEnter={(e) => {
        if (!hasDraggedFiles(e)) return;
        e.preventDefault();
        dragDepth.current += 1;
        setFileOver(true);
      }}
      onDragLeave={(e) => {
        if (!hasDraggedFiles(e)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setFileOver(false);
      }}
      onDragOver={(e) => {
        if (!hasDraggedFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!hasDraggedFiles(e)) return;
        e.preventDefault();
        dragDepth.current = 0;
        setFileOver(false);
        importFiles(Array.from(e.dataTransfer.files ?? []));
      }}
    >
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT_IMAGES}
        multiple
        hidden
        onChange={(e) => {
          importFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {fileOver && (
        <div className="pointer-events-none absolute inset-2 z-30 rounded-lg border-2 border-dashed border-primary bg-primary/10 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-primary">
          <Icon name="ImagePlus" size={32} />
          <span className="text-sm font-semibold">
            {t.graphicsEditor.dropAnywhere}
          </span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 py-2">
        <div className="max-w-6xl mx-auto space-y-2">
          <div className="sticky top-0 z-10 bg-surface border border-border-secondary rounded-md shadow-sm">
            <div className="px-3 py-2 flex justify-between items-center gap-2">
              <h2 className="text-sm font-semibold text-text-primary leading-tight">
                {isEditing
                  ? t.graphicsEditor.editTitle
                  : t.graphicsEditor.newTitle}
              </h2>
              <div className="flex gap-1.5 shrink-0">
                <button
                  onClick={cancel}
                  className="px-2.5 py-1 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
                >
                  {t.common.cancel}
                </button>
                <button
                  onClick={() => void save()}
                  disabled={saving || pending > 0}
                  className="flex items-center gap-1 px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover disabled:bg-disabled transition-colors"
                >
                  {saving && (
                    <Icon name="Loader" size={12} className="animate-spin" />
                  )}
                  {isEditing
                    ? t.graphicsEditor.saveChanges
                    : t.graphicsEditor.saveNew}
                </button>
              </div>
            </div>

            {folder.images.length > 0 && (
              <div className="border-t border-border px-3 py-2 flex flex-wrap gap-3 items-start">
                {selected ? (
                  <>
                    <GraphicFrame
                      key={selected.file}
                      file={
                        isVideoImage(selected) ? selected.thumb : selected.file
                      }
                      zoom={zoom}
                      sizes="320px"
                      eager
                      className="w-56 shrink-0 rounded border border-border"
                    />
                    <div className="flex-1 min-w-48 space-y-1.5">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-[11px] font-semibold text-text-primary truncate">
                          {selectedIndex + 1}. {selected.name}
                        </span>
                        {selected.width > 0 && (
                          <span className="shrink-0 text-[10px] text-text-muted tabular-nums">
                            {t.graphicsEditor.photoSize(
                              selected.width,
                              selected.height,
                            )}
                            {isVideoImage(selected) && selected.duration
                              ? ` · ${formatClock(selected.duration)}`
                              : ""}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className={labelClass}>
                          {t.graphicsEditor.framing}
                        </span>
                        <div className="flex items-center gap-2">
                          <Icon
                            name="ZoomIn"
                            size={13}
                            className="shrink-0 text-text-muted"
                          />
                          <input
                            type="range"
                            min={MIN_ZOOM * 100}
                            max={MAX_ZOOM * 100}
                            step={1}
                            value={Math.round(zoom * 100)}
                            onChange={(e) =>
                              patchImage(selected.id, {
                                zoom: clampZoom(Number(e.target.value) / 100),
                              })
                            }
                            title={t.graphicsEditor.zoom}
                            className={SLIDER_CLASS}
                          />
                          <span className="w-10 shrink-0 text-right text-[11px] font-mono tabular-nums text-text-secondary">
                            {Math.round(zoom * 100)}%
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button
                          onClick={() =>
                            patchImage(selected.id, { zoom: MIN_ZOOM })
                          }
                          className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors ${
                            zoom === MIN_ZOOM
                              ? "bg-primary border-primary text-white"
                              : "border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                          }`}
                        >
                          <Icon name="Minimize2" size={11} />
                          {t.graphicsEditor.wholePhoto}
                        </button>
                        {fill > MIN_ZOOM && (
                          <button
                            onClick={() =>
                              patchImage(selected.id, { zoom: fill })
                            }
                            className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors ${
                              zoom === fill
                                ? "bg-primary border-primary text-white"
                                : "border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                            }`}
                          >
                            <Icon name="Maximize2" size={11} />
                            {t.graphicsEditor.fillScreen}
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] leading-snug text-text-muted">
                        {t.graphicsEditor.framingHint}
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-text-muted py-1">
                    {t.graphicsEditor.pickToFrame}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className={cardClass}>
            <label className={labelClass}>{t.graphicsEditor.nameLabel}</label>
            <input
              type="text"
              value={folder.name}
              onChange={(e) =>
                setFolder((prev) => ({ ...prev, name: e.target.value }))
              }
              placeholder={defaultName}
              className={inputClass}
            />
          </div>

          <div className={`${cardClass} space-y-2.5`}>
            <div>
              <span className={labelClass}>
                {t.graphicsEditor.transition}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-surface">
                  {GRAPHIC_TRANSITIONS.map((kind) => (
                    <button
                      key={kind}
                      onClick={() => setTransition(kind)}
                      aria-pressed={folder.transition === kind}
                      title={transitionLabels[kind].hint}
                      className={`px-2.5 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                        folder.transition === kind
                          ? "bg-primary text-white"
                          : "text-text-muted hover:bg-surface-hover hover:text-text-primary"
                      }`}
                    >
                      {transitionLabels[kind].label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1 text-[11px] text-text-secondary">
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!timed}
                    value={drafts.transition ?? transitionSeconds}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        transition: e.target.value,
                      }))
                    }
                    onBlur={commitDrafts}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitDrafts();
                      if (e.key === "Escape")
                        setDrafts((prev) => ({ ...prev, transition: null }));
                    }}
                    className={secondsClass}
                  />
                  {t.graphicsEditor.seconds}
                </label>
              </div>
              <p className="mt-1 text-[10px] leading-snug text-text-muted">
                {transitionLabels[folder.transition].hint}{" "}
                {t.graphicsEditor.transitionHint}
              </p>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Checkbox
                  checked={folder.autoplay}
                  onChange={(autoplay) =>
                    setFolder((prev) => ({ ...prev, autoplay }))
                  }
                  label={t.graphicsEditor.autoplay}
                />
                <label className="flex items-center gap-1 text-[11px] text-text-secondary">
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={!folder.autoplay}
                    value={drafts.interval ?? String(folder.intervalSec)}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        interval: e.target.value,
                      }))
                    }
                    onBlur={commitDrafts}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitDrafts();
                      if (e.key === "Escape")
                        setDrafts((prev) => ({ ...prev, interval: null }));
                    }}
                    className={secondsClass}
                  />
                  {t.graphicsEditor.seconds}
                </label>
              </div>
              <p className="mt-1 text-[10px] leading-snug text-text-muted">
                {t.graphicsEditor.autoplayHint}
              </p>
            </div>
          </div>

          <div className={`${cardClass} space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`${labelClass} mb-0`}>
                {t.graphicsEditor.photos(folder.images.length)}
              </span>
              {pending > 0 && (
                <span className="flex items-center gap-1 min-w-0 text-[10px] font-semibold text-text-secondary">
                  <Icon name="Loader" size={11} className="shrink-0 animate-spin" />
                  <span className="truncate">
                    {copying
                      ? t.graphicsEditor.copyingVideo(
                          copying.name,
                          copying.percent,
                        )
                      : t.graphicsEditor.importing(pending)}
                  </span>
                </span>
              )}
            </div>

            <div
              className={`rounded-md border-2 border-dashed border-border-secondary flex flex-col items-center justify-center gap-1.5 text-center px-3 ${
                folder.images.length === 0 && pending === 0 ? "py-8" : "py-3"
              }`}
            >
              <div className="flex items-center gap-1.5 text-text-secondary">
                <Icon name="ImagePlus" size={18} className="text-primary" />
                <span className="text-xs font-semibold">
                  {t.graphicsEditor.dropHere}
                </span>
                <span className="text-[11px] text-text-muted">
                  {t.graphicsEditor.or}
                </span>
                <button
                  onClick={() => fileInput.current?.click()}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-primary text-white hover:bg-primary-hover transition-colors"
                >
                  <Icon name="FolderOpen" size={12} />
                  {t.graphicsEditor.browse}
                </button>
              </div>
              <p className="text-[10px] leading-snug text-text-muted max-w-md">
                {t.graphicsEditor.formats} {t.graphicsEditor.storedLocally}
              </p>
            </div>

            {errors.length > 0 && (
              <div className="space-y-1">
                {errors.map((error) => (
                  <div
                    key={error.id}
                    className="flex items-start gap-1.5 rounded border border-danger/40 bg-danger/5 px-2 py-1 text-[11px] leading-snug text-text-primary"
                  >
                    <Icon
                      name="TriangleAlert"
                      size={12}
                      className="shrink-0 mt-px text-danger"
                    />
                    <span className="flex-1 min-w-0">{error.text}</span>
                    <button
                      onClick={() =>
                        setErrors((prev) =>
                          prev.filter((item) => item.id !== error.id),
                        )
                      }
                      title={t.graphicsEditor.dismiss}
                      className="w-4 h-4 shrink-0 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
                    >
                      <Icon name="X" size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {folder.images.length === 0 && pending === 0 ? (
              <p className="text-[11px] text-text-muted text-center">
                {t.graphicsEditor.noPhotos}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
                  {folder.images.map((image, index) => {
                    const isSelected = image.id === selectedId;
                    const isOver = overId === image.id && dragId !== image.id;
                    return (
                      <div
                        key={image.id}
                        draggable
                        onDragStart={(e) => {
                          setDragId(image.id);
                          setSelectedId(image.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => {
                          if (!dragId) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (overId !== image.id) setOverId(image.id);
                        }}
                        onDrop={(e) => {
                          if (!dragId) return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (dragId !== image.id) {
                            setFolder((prev) => ({
                              ...prev,
                              images: moveImage(prev.images, dragId, image.id),
                            }));
                          }
                          endDrag();
                        }}
                        onDragEnd={endDrag}
                        onClick={() => setSelectedId(image.id)}
                        title={`${image.name}\n${t.graphicsEditor.dragHint}`}
                        className={`group relative rounded-md border p-1 cursor-pointer select-none transition-colors ${
                          dragId === image.id ? "opacity-40" : ""
                        } ${
                          isOver
                            ? "border-primary bg-primary/10 ring-2 ring-primary/50"
                            : isSelected
                              ? "border-primary bg-primary/15 ring-1 ring-primary"
                              : "border-border bg-surface hover:bg-surface-hover"
                        }`}
                      >
                        <GraphicFrame
                          file={image.thumb}
                          zoom={image.zoom}
                          sizes="160px"
                          className="rounded"
                        >
                          <span className="absolute left-1 top-1 min-w-5 px-1 rounded bg-black/60 text-white text-[10px] font-semibold text-center tabular-nums">
                            {index + 1}
                          </span>
                          {isVideoImage(image) && (
                            <span className="absolute right-1 bottom-1 flex items-center gap-0.5 px-1 rounded bg-black/60 text-white text-[9px] font-semibold tabular-nums">
                              <Icon name="Film" size={9} />
                              {image.duration
                                ? formatClock(image.duration)
                                : t.graphicSlides.video}
                            </span>
                          )}
                          {clampZoom(image.zoom) > MIN_ZOOM && (
                            <span className="absolute left-1 bottom-1 px-1 rounded bg-black/60 text-white text-[9px] font-semibold tabular-nums">
                              {Math.round(clampZoom(image.zoom) * 100)}%
                            </span>
                          )}
                        </GraphicFrame>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeImage(image.id);
                          }}
                          title={t.graphicsEditor.removePhoto}
                          className="absolute right-2 top-2 w-5 h-5 flex items-center justify-center rounded bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:bg-danger"
                        >
                          <Icon name="X" size={12} />
                        </button>
                        <div className="px-0.5 pt-1 text-[10px] text-text-secondary truncate">
                          {image.name}
                        </div>
                      </div>
                    );
                  })}
                  {Array.from({ length: pending }, (_, i) => (
                    <div
                      key={`pending-${i}`}
                      className="rounded-md border border-border bg-surface p-1"
                    >
                      <div className="aspect-video rounded bg-surface-hover flex items-center justify-center text-text-muted">
                        <Icon name="Loader" size={16} className="animate-spin" />
                      </div>
                      <div className="pt-1 h-4" />
                    </div>
                  ))}
                </div>
                {folder.images.length > 1 && (
                  <p className="text-[10px] text-text-muted text-center">
                    {t.graphicsEditor.dragHint}
                  </p>
                )}
              </>
            )}
          </div>

          {isEditing && onDelete && (
            <div className="border border-danger/30 bg-danger/5 rounded-md px-2.5 py-2 flex justify-between items-center gap-2">
              <p className="text-[11px] font-semibold text-text-primary">
                {t.graphicsEditor.deleteBold}
              </p>
              <button
                onClick={() => setConfirmDelete(true)}
                className="px-2.5 py-1 bg-danger text-white rounded text-xs font-semibold hover:bg-danger-hover transition-colors shrink-0"
              >
                {t.common.delete}
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={t.graphics.confirmDeleteTitle}
        message={t.graphics.confirmDeleteMessage(
          initial.name.trim() || defaultName,
          initial.images.length,
        )}
        confirmLabel={t.common.delete}
        icon="Trash2"
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete?.();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title={t.graphicsEditor.confirmDiscardTitle}
        message={t.graphicsEditor.confirmDiscardMessage}
        confirmLabel={t.graphicsEditor.discard}
        onConfirm={() => {
          setConfirmDiscard(false);
          onCancel();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>
  );
}
