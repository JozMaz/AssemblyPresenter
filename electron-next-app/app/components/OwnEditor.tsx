"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import {
  findSermonParagraph,
  getMessageCatalog,
  getMessageText,
  type MessageCatalogRow,
} from "../lib/messageIndex";
import { scoreMatch } from "../lib/searchScore";
import type { MessageChunk } from "../lib/types";
import { normalizeSearch } from "../lib/textUtils";
import {
  chunksToExcerptText,
  newParagraph,
  paragraphHtml,
  parseNumberedParagraphs,
  toProse,
  type OwnExcerpt,
  type OwnParagraph,
} from "../lib/ownItems";
import {
  isRichTextEmpty,
  paragraphsToRichText,
  richTextLines,
} from "../lib/richText";
import ConfirmDialog from "./ConfirmDialog";
import Icon from "./Icon";
import RichTextBox from "./RichTextBox";

const inputClass =
  "w-full px-2 py-1 text-xs border border-border-secondary rounded hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted transition-colors";
type HeaderField = "title" | "date" | "location";

const NUMBER_PREFIX = /^\d{1,4}(?:\.|\s)/;

const labelClass =
  "block text-[10px] font-semibold text-text-secondary uppercase tracking-wide mb-0.5";

function ChunkPicker({
  pnum,
  chunks,
  onPick,
}: {
  pnum: number;
  chunks: MessageChunk[];
  onPick: (text: string) => void;
}) {
  const { t } = useI18n();
  const rowClass =
    "w-full flex items-start gap-2 px-2 py-1 text-left transition-colors hover:bg-surface-hover";
  return (
    <div className="mb-1.5 rounded-md border border-border bg-surface overflow-hidden">
      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted border-b border-border">
        {t.own.paragraphFromSermon(pnum, chunks.length)}
      </div>
      {chunks.length > 1 && (
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(chunksToExcerptText(chunks))}
          className={rowClass}
        >
          <span className="text-xs font-semibold text-primary shrink-0">
            {t.own.wholeParagraph}
          </span>
        </button>
      )}
      {chunks.map((chunk, i) => (
        <button
          key={i}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(chunksToExcerptText([chunk]))}
          className={rowClass}
        >
          <span className="text-xs font-semibold text-primary shrink-0 w-8">
            {i + 1}/{chunks.length}
          </span>
          <span className="text-xs text-text-secondary flex-1 min-w-0 line-clamp-2 leading-snug">
            {chunk.text}
          </span>
        </button>
      ))}
    </div>
  );
}

interface OwnEditorProps {
  initial: OwnExcerpt;
  isEditing: boolean;
  onSave: (item: OwnExcerpt) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

export default function OwnEditor({
  initial,
  isEditing,
  onSave,
  onDelete,
  onCancel,
}: OwnEditorProps) {
  const { t } = useI18n();
  const [item, setItem] = useState<OwnExcerpt>(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [catalog, setCatalog] = useState<MessageCatalogRow[]>([]);
  const [query, setQuery] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);

  useEffect(() => {
    let cancelled = false;
    void getMessageCatalog().then((rows) => {
      if (!cancelled) setCatalog(rows);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestions = useMemo(() => {
    const norm = normalizeSearch(query);
    const tokens = norm ? norm.split(" ").filter(Boolean) : [];
    if (tokens.length === 0) return [];
    return catalog
      .map((row) => ({ row, score: scoreMatch(row.idx, tokens, false) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.row.date.localeCompare(b.row.date))
      .map((r) => r.row);
  }, [catalog, query]);

  const [sermon, setSermon] = useState<{
    date: string;
    chunks: MessageChunk[];
  } | null>(null);
  const [numberFocus, setNumberFocus] = useState<string | null>(null);
  const sermonDate = item.date.trim();
  const knownSermon = catalog.some((row) => row.date === sermonDate);

  useEffect(() => {
    if (!knownSermon) return;
    let cancelled = false;
    void getMessageText(sermonDate).then((entry) => {
      if (!cancelled && entry)
        setSermon({ date: sermonDate, chunks: entry.chunks });
    });
    return () => {
      cancelled = true;
    };
  }, [knownSermon, sermonDate]);

  const chunksFor = (number: number | null) =>
    knownSermon && sermon?.date === sermonDate && number !== null
      ? sermon.chunks.filter((chunk) => chunk.pnum === number)
      : [];

  const showSuggestions = suggestOpen && suggestions.length > 0;

  const patch = (changes: Partial<OwnExcerpt>) =>
    setItem((prev) => ({ ...prev, ...changes }));

  const patchParagraph = (id: string, changes: Partial<OwnParagraph>) =>
    patch({
      paragraphs: item.paragraphs.map((p) =>
        p.id === id ? { ...p, ...changes } : p,
      ),
    });

  const recognizeSermon = (
    text: string,
    pnum: number | null,
    paragraphId: string | null,
  ) => {
    const preferDate = item.date.trim();
    void (async () => {
      const found =
        (pnum !== null
          ? await findSermonParagraph(text, pnum, preferDate)
          : null) ?? (await findSermonParagraph(text, null, preferDate));
      if (!found) return;
      const row = (await getMessageCatalog()).find(
        (entry) => entry.date === found.date,
      );
      setItem((prev) => {
        const date = prev.date.trim();
        if (date && date !== found.date) return prev;
        return {
          ...prev,
          date: date ? prev.date : found.date,
          title: prev.title.trim() ? prev.title : (row?.title ?? prev.title),
          location: prev.location.trim()
            ? prev.location
            : (row?.location ?? prev.location),
          paragraphs: prev.paragraphs.map((p) =>
            p.id === paragraphId && p.number === null
              ? { ...p, number: found.pnum }
              : p,
          ),
        };
      });
    })();
  };

  const pasteIntoParagraph = (
    text: string,
    box: HTMLDivElement,
    paragraph: OwnParagraph,
  ) => {
    const replacesAll =
      isRichTextEmpty(box.innerHTML) ||
      window.getSelection()?.toString().trim() === box.innerText.trim();
    const numbered = replacesAll ? parseNumberedParagraphs(text) : null;
    if (numbered) {
      const index = item.paragraphs.findIndex((p) => p.id === paragraph.id);
      const created = numbered.map((p, i) =>
        i === 0
          ? { ...paragraph, number: p.number, text: p.text, html: undefined }
          : { ...newParagraph(p.number), text: p.text },
      );
      patch({
        paragraphs: [
          ...item.paragraphs.slice(0, index),
          ...created,
          ...item.paragraphs.slice(index + 1),
        ],
      });
      recognizeSermon(numbered[0].text, numbered[0].number, null);
      return;
    }
    const parts = toProse(text).split("\n\n").filter(Boolean);
    if (parts.length === 1) {
      document.execCommand("insertText", false, parts[0]);
    } else if (parts.length > 1) {
      document.execCommand("insertHTML", false, paragraphsToRichText(parts));
    }
    if (replacesAll && parts.length > 0) {
      recognizeSermon(parts.join(" "), paragraph.number, paragraph.id);
    }
  };

  const addParagraph = () => {
    patch({ paragraphs: [...item.paragraphs, newParagraph(null)] });
  };

  const typeField = (field: HeaderField, value: string) => {
    patch({ [field]: value });
    setQuery(value);
    setSuggestOpen(true);
    setHighlight(-1);
  };

  const pickSuggestion = (row: MessageCatalogRow) => {
    patch({ title: row.title, date: row.date, location: row.location });
    setSuggestOpen(false);
  };

  const fieldKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((i) =>
        i < 0 ? suggestions.length - 1 : (i - 1 + suggestions.length) % suggestions.length,
      );
    } else if (e.key === "Enter") {
      if (highlight < 0 || highlight >= suggestions.length) return;
      e.preventDefault();
      pickSuggestion(suggestions[highlight]);
    } else if (e.key === "Escape") {
      setSuggestOpen(false);
    }
  };

  const fieldProps = (field: HeaderField) => ({
    value: item[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      typeField(field, e.target.value),
    onKeyDown: fieldKeyDown,
    onBlur: () => setSuggestOpen(false),
  });

  const canSave = item.paragraphs.some((p) => p.text.trim() !== "");

  return (
    <div className="flex-1 overflow-y-auto px-3 py-2">
      <div className="max-w-6xl mx-auto space-y-2">
        <div className="sticky top-0 z-10 bg-surface border border-border-secondary rounded-md shadow-sm px-3 py-2 flex justify-between items-center gap-2">
          <h2 className="text-sm font-semibold text-text-primary leading-tight">
            {isEditing ? t.own.editTitle : t.own.newTitle}
          </h2>
          <div className="flex gap-1.5 shrink-0">
            <button
              onClick={onCancel}
              className="px-2.5 py-1 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
            >
              {t.common.cancel}
            </button>
            <button
              onClick={() => onSave({ ...item, updatedAt: Date.now() })}
              disabled={!canSave}
              className="px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover disabled:bg-disabled transition-colors"
            >
              {isEditing ? t.editor.update : t.editor.save}
            </button>
          </div>
        </div>

        <div className="flex gap-2 items-start bg-primary/10 border border-primary/30 rounded-md px-3 py-2">
          <Icon name="Info" size={13} className="shrink-0 mt-0.5 text-primary" />
          <div className="text-[11px] text-text-secondary leading-snug">
            <p>{t.own.numberedHint}</p>
            <p>{t.own.suggestHint}</p>
            <p className="text-text-muted">{t.own.storedLocally}</p>
          </div>
        </div>

        <div className="bg-surface-secondary border border-border-secondary rounded-md p-2.5 space-y-2">
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-48">
              <label className={labelClass}>{t.own.titleLabel}</label>
              <input
                type="text"
                {...fieldProps("title")}
                className={inputClass}
              />
            </div>
            <div className="w-32">
              <label className={labelClass}>{t.own.date}</label>
              <input
                type="text"
                {...fieldProps("date")}
                placeholder={t.own.datePlaceholder}
                className={inputClass}
              />
            </div>
            <div className="w-40">
              <label className={labelClass}>{t.own.location}</label>
              <input
                type="text"
                {...fieldProps("location")}
                className={inputClass}
              />
            </div>
          </div>
          {showSuggestions && (
            <div className="rounded-md border border-border bg-surface overflow-hidden">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted border-b border-border">
                {t.own.fromSermons(suggestions.length)}
              </div>
              <div className="max-h-64 overflow-y-auto">
                {suggestions.map((row, i) => (
                  <button
                    key={row.date}
                    ref={(el) => {
                      if (el && i === highlight) el.scrollIntoView({ block: "nearest" });
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickSuggestion(row)}
                    onMouseEnter={() => setHighlight(i)}
                    className={`w-full flex items-center gap-2 px-2 py-1 text-left transition-colors hover:bg-surface-hover ${
                      i === highlight ? "bg-surface-hover" : ""
                    }`}
                  >
                    <span className="text-xs font-semibold text-primary shrink-0">
                      {row.date}
                    </span>
                    <span className="text-xs text-text-secondary truncate flex-1 min-w-0">
                      {row.title}
                    </span>
                    {row.location && (
                      <span className="text-[10px] text-text-muted shrink-0 truncate max-w-40">
                        {row.location}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {item.paragraphs.map((paragraph) => (
          <div
            key={paragraph.id}
            className="bg-surface-secondary border border-border-secondary rounded-md p-2.5"
          >
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`${labelClass} mb-0`}>{t.own.paragraph}</span>
              <input
                type="text"
                inputMode="numeric"
                value={paragraph.number ?? ""}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^\d]/g, "");
                  patchParagraph(paragraph.id, {
                    number: digits ? Number(digits) : null,
                  });
                  setNumberFocus(paragraph.id);
                }}
                onFocus={() => setNumberFocus(paragraph.id)}
                onBlur={() => setNumberFocus(null)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setNumberFocus(null);
                }}
                placeholder="—"
                className={`${inputClass} w-16`}
              />
              {paragraph.number !== null &&
                NUMBER_PREFIX.test(paragraph.text.trimStart()) && (
                  <span className="text-[10px] font-semibold text-danger">
                    {t.own.numberTwice}
                  </span>
                )}
              <span className="flex-1" />
              {item.paragraphs.length > 1 && (
                <button
                  onClick={() =>
                    patch({
                      paragraphs: item.paragraphs.filter(
                        (p) => p.id !== paragraph.id,
                      ),
                    })
                  }
                  title={t.own.removeParagraph}
                  className="w-6 h-6 flex items-center justify-center rounded text-text-muted transition-colors hover:bg-danger hover:text-white"
                >
                  <Icon name="Trash2" size={12} />
                </button>
              )}
            </div>
            {numberFocus === paragraph.id &&
              chunksFor(paragraph.number).length > 0 && (
                <ChunkPicker
                  pnum={paragraph.number!}
                  chunks={chunksFor(paragraph.number)}
                  onPick={(text) => {
                    patchParagraph(paragraph.id, { text, html: undefined });
                    setNumberFocus(null);
                  }}
                />
              )}
            <RichTextBox
              value={paragraphHtml(paragraph)}
              placeholder={t.own.textPlaceholder}
              onChange={(html) =>
                patchParagraph(paragraph.id, {
                  html,
                  text: richTextLines(html).join("\n\n"),
                })
              }
              onPasteText={(text, box) =>
                pasteIntoParagraph(text, box, paragraph)
              }
            />
          </div>
        ))}

        <button
          onClick={addParagraph}
          className="w-full py-2 border-2 border-dashed border-border-secondary rounded-md text-text-muted text-xs font-semibold hover:border-primary hover:text-primary hover:bg-surface-hover transition-colors flex items-center justify-center gap-1.5"
        >
          <Icon name="Plus" size={14} />
          {t.own.addParagraph}
        </button>

        {isEditing && onDelete && (
          <div className="border border-danger/30 bg-danger/5 rounded-md px-2.5 py-2 flex justify-between items-center gap-2">
            <p className="text-[11px] text-text-muted">
              <span className="font-semibold text-text-primary">
                {t.own.deleteBold}
              </span>{" "}
              {t.own.deleteRest}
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
          title={t.own.confirmDeleteTitle}
          message={t.own.confirmDeleteMessage(
            item.title.trim() || t.own.untitled,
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
