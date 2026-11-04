"use client";

import { useMemo, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import { buildRichTextHtml } from "../lib/hdmiHtml";
import {
  clampTextSize,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  newSlide,
  TITLE_FROM_TEXT,
  type OwnText,
} from "../lib/ownItems";
import {
  joinRichText,
  richTextLines,
  sanitizeRichText,
} from "../lib/richText";
import ConfirmDialog from "./ConfirmDialog";
import Icon from "./Icon";
import OutputFrame from "./OutputFrame";
import RichTextBox, { type FocusRequest } from "./RichTextBox";

const inputClass =
  "w-full px-2 py-1 text-xs border border-border-secondary rounded hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted transition-colors";
const sizeInputClass =
  "w-14 px-1 py-1 text-sm text-center tabular-nums border border-border-secondary rounded hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary transition-colors";
const labelClass =
  "block text-[10px] font-semibold text-text-secondary uppercase tracking-wide mb-0.5";
const stepClass =
  "w-7 h-7 shrink-0 flex items-center justify-center rounded border border-border-secondary text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:opacity-40";

const SIZE_STEP = 4;

const inRange = (size: number): boolean =>
  size >= MIN_TEXT_SIZE && size <= MAX_TEXT_SIZE;

interface OwnTextEditorProps {
  initial: OwnText;
  isEditing: boolean;
  onSave: (item: OwnText) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

export default function OwnTextEditor({
  initial,
  isEditing,
  onSave,
  onDelete,
  onCancel,
}: OwnTextEditorProps) {
  const { t } = useI18n();
  const [item, setItem] = useState<OwnText>(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sizeDraft, setSizeDraft] = useState<string | null>(null);
  const [activeId, setActiveId] = useState(initial.slides[0]?.id ?? null);
  const [focus, setFocus] = useState<(FocusRequest & { id: string }) | null>(
    isEditing || !initial.slides[0]
      ? null
      : { id: initial.slides[0].id, at: "start" },
  );
  const [fit, setFit] = useState(1);

  const focusSlide = (id: string, at: FocusRequest["at"]) =>
    setFocus({ id, at });

  const patchSlide = (id: string, html: string) =>
    setItem((prev) => ({
      ...prev,
      slides: prev.slides.map((s) => (s.id === id ? { ...s, html } : s)),
    }));

  const split = (id: string, before: string, after: string) => {
    const fresh = newSlide(sanitizeRichText(after));
    setItem((prev) => {
      const index = prev.slides.findIndex((s) => s.id === id);
      if (index === -1) return prev;
      const slides = [...prev.slides];
      slides.splice(
        index,
        1,
        { ...slides[index], html: sanitizeRichText(before) },
        fresh,
      );
      return { ...prev, slides };
    });
    focusSlide(fresh.id, "start");
  };

  const pasteSlides = (
    id: string,
    before: string,
    pasted: string[],
    after: string,
  ) => {
    const current = item.slides.find((s) => s.id === id);
    if (!current || pasted.length === 0) return;
    const head = sanitizeRichText(before);
    const tail = sanitizeRichText(after);
    const keepHead = richTextLines(head).length > 0;
    const parts = [
      ...(keepHead ? [head] : []),
      ...pasted,
      ...(richTextLines(tail).length > 0 ? [tail] : []),
    ];
    const created = parts.map((html, i) =>
      i === 0 ? { ...current, html } : newSlide(html),
    );
    setItem((prev) => ({
      ...prev,
      slides: prev.slides.flatMap((s) => (s.id === id ? created : [s])),
    }));
    focusSlide(created[(keepHead ? 1 : 0) + pasted.length - 1].id, "end");
  };

  const mergeUp = (index: number) => {
    const above = item.slides[index - 1];
    const current = item.slides[index];
    if (!above || !current) return;
    setItem((prev) => ({
      ...prev,
      slides: prev.slides
        .filter((s) => s.id !== current.id)
        .map((s) =>
          s.id === above.id
            ? { ...s, html: joinRichText(above.html, current.html) }
            : s,
        ),
    }));
    focusSlide(above.id, "end");
  };

  const removeSlide = (id: string) => {
    const index = item.slides.findIndex((s) => s.id === id);
    const neighbour = item.slides[index + 1] ?? item.slides[index - 1];
    setItem((prev) => ({
      ...prev,
      slides: prev.slides.filter((s) => s.id !== id),
    }));
    if (id === activeId) setActiveId(neighbour?.id ?? null);
  };

  const addSlide = () => {
    const fresh = newSlide();
    setItem((prev) => ({ ...prev, slides: [...prev.slides, fresh] }));
    focusSlide(fresh.id, "start");
  };

  const setSize = (size: number) => {
    setItem((prev) => ({ ...prev, fontSize: clampTextSize(size) }));
    setSizeDraft(null);
  };

  const typeSize = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, "");
    setSizeDraft(digits);
    const size = Number(digits);
    if (digits && inRange(size))
      setItem((prev) => ({ ...prev, fontSize: size }));
  };

  const commitSizeDraft = () => {
    if (sizeDraft === null) return;
    if (sizeDraft.trim() !== "") setSize(Number(sizeDraft));
    else setSizeDraft(null);
  };

  const activeIndex = Math.max(
    0,
    item.slides.findIndex((s) => s.id === activeId),
  );
  const activeHtml = item.slides[activeIndex]?.html ?? "";
  const previewHtml = useMemo(
    () => buildRichTextHtml(sanitizeRichText(activeHtml), item.fontSize),
    [activeHtml, item.fontSize],
  );
  const shownSize = previewHtml ? Math.round(item.fontSize * fit) : item.fontSize;
  const shrunk = previewHtml !== "" && shownSize < item.fontSize;

  const firstLine = useMemo(
    () =>
      item.slides
        .map((s) => richTextLines(s.html)[0])
        .find(Boolean) ?? "",
    [item.slides],
  );
  const canSave = firstLine !== "";

  const save = () => {
    const title =
      item.title.trim() || firstLine.slice(0, TITLE_FROM_TEXT).trim();
    onSave({
      ...item,
      title,
      slides: item.slides
        .map((s) => ({ ...s, html: sanitizeRichText(s.html) }))
        .filter((s) => richTextLines(s.html).length > 0),
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="flex-1 overflow-y-auto px-3 py-2">
      <div className="max-w-6xl mx-auto space-y-2">
        <div className="sticky top-0 z-10 bg-surface border border-border-secondary rounded-md shadow-sm">
          <div className="px-3 py-2 flex justify-between items-center gap-2">
            <h2 className="text-sm font-semibold text-text-primary leading-tight">
              {isEditing ? t.ownText.editTitle : t.ownText.newTitle}
            </h2>
            <div className="flex gap-1.5 shrink-0">
              <button
                onClick={onCancel}
                className="px-2.5 py-1 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
              >
                {t.common.cancel}
              </button>
              <button
                onClick={save}
                disabled={!canSave}
                className="px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover disabled:bg-disabled transition-colors"
              >
                {isEditing ? t.editor.update : t.editor.save}
              </button>
            </div>
          </div>

          <div className="border-t border-border px-3 py-2 flex flex-wrap gap-3">
            <div className="flex-1 min-w-44">
              <label className={labelClass}>{t.ownText.fontSize}</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSize(item.fontSize - SIZE_STEP)}
                  disabled={item.fontSize <= MIN_TEXT_SIZE}
                  title={t.ownText.smaller}
                  className={stepClass}
                >
                  <Icon name="Minus" size={13} />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={sizeDraft ?? String(item.fontSize)}
                  onChange={(e) => typeSize(e.target.value)}
                  onBlur={commitSizeDraft}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitSizeDraft();
                    if (e.key === "Escape") setSizeDraft(null);
                  }}
                  className={sizeInputClass}
                />
                <button
                  type="button"
                  onClick={() => setSize(item.fontSize + SIZE_STEP)}
                  disabled={item.fontSize >= MAX_TEXT_SIZE}
                  title={t.ownText.larger}
                  className={stepClass}
                >
                  <Icon name="Plus" size={13} />
                </button>
              </div>
            </div>

            <div className="w-48 shrink-0 space-y-1">
              <OutputFrame
                html={previewHtml}
                blackout={false}
                fadeMs={0}
                onFit={setFit}
              />
              <div className="text-[10px] text-text-muted text-center tabular-nums">
                {t.ownText.previewOf(activeIndex + 1, item.slides.length)}
              </div>
              {shrunk && (
                <div className="flex gap-1 items-start text-[10px] leading-snug text-amber-500">
                  <Icon name="TriangleAlert" size={11} className="shrink-0 mt-px" />
                  <span>{t.ownText.shrunk(shownSize)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="bg-surface-secondary border border-border-secondary rounded-md p-2.5">
          <label className={labelClass}>{t.ownText.titleLabel}</label>
          <input
            type="text"
            value={item.title}
            onChange={(e) =>
              setItem((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder={firstLine || t.ownText.titlePlaceholder}
            className={inputClass}
          />
        </div>

        {item.slides.map((slide, index) => (
          <div
            key={slide.id}
            className={`bg-surface-secondary border rounded-md p-2.5 transition-colors ${
              slide.id === activeId
                ? "border-primary/60"
                : "border-border-secondary"
            }`}
          >
            <div className="flex items-center gap-1 mb-1.5">
              <span className={`${labelClass} mb-0`}>
                {t.ownText.slide(index + 1)}
              </span>
              <span className="flex-1" />
              {index > 0 && (
                <button
                  type="button"
                  onClick={() => mergeUp(index)}
                  title={t.ownText.mergeUp}
                  className="w-6 h-6 flex items-center justify-center rounded text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
                >
                  <Icon name="ArrowUpToLine" size={12} />
                </button>
              )}
              {item.slides.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeSlide(slide.id)}
                  title={t.ownText.removeSlide}
                  className="w-6 h-6 flex items-center justify-center rounded text-text-muted transition-colors hover:bg-danger hover:text-white"
                >
                  <Icon name="Trash2" size={12} />
                </button>
              )}
            </div>
            <RichTextBox
              value={slide.html}
              placeholder={t.ownText.textPlaceholder}
              focusRequest={focus?.id === slide.id ? focus : null}
              onChange={(html) => patchSlide(slide.id, html)}
              onFocus={() => setActiveId(slide.id)}
              slides={{
                fontSize: item.fontSize,
                onSplit: (before, after) => split(slide.id, before, after),
                onPaste: (before, pasted, after) =>
                  pasteSlides(slide.id, before, pasted, after),
              }}
            />
          </div>
        ))}

        <button
          onClick={addSlide}
          className="w-full py-2 border-2 border-dashed border-border-secondary rounded-md text-text-muted text-xs font-semibold hover:border-primary hover:text-primary hover:bg-surface-hover transition-colors flex items-center justify-center gap-1.5"
        >
          <Icon name="Plus" size={14} />
          {t.ownText.addSlide}
        </button>

        {isEditing && onDelete && (
          <div className="border border-danger/30 bg-danger/5 rounded-md px-2.5 py-2 flex justify-between items-center gap-2">
            <p className="text-[11px] font-semibold text-text-primary">
              {t.ownText.deleteBold}
            </p>
            <button
              onClick={() => setConfirmDelete(true)}
              className="px-2.5 py-1 bg-danger text-white rounded text-xs font-semibold hover:bg-danger-hover transition-colors shrink-0"
            >
              {t.common.delete}
            </button>
          </div>
        )}
        <ConfirmDialog
          open={confirmDelete}
          title={t.ownText.confirmDeleteTitle}
          message={t.ownText.confirmDeleteMessage(
            item.title.trim() || firstLine || t.own.untitled,
          )}
          confirmLabel={t.common.delete}
          icon="Trash2"
          onConfirm={() => {
            setConfirmDelete(false);
            onDelete?.();
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      </div>
    </div>
  );
}
