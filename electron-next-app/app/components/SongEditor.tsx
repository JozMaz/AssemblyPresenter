"use client";

import { useEffect, useRef, useState } from "react";
import type { EditorSection, SectionType, SongBookKey } from "../lib/types";
import { MUSICAL_KEYS, formatKey } from "../lib/musicKeys";
import { deriveSequence, sectionLabel } from "../lib/songSchema";
import { SONGBOOK_NAMES } from "../lib/songAdapter";
import { generateSlides, toLines } from "../lib/songSerialize";
import type { OutputConfig } from "../lib/outputConfig";
import { sectionSlideCounts } from "../lib/outputPlan";
import {
  OUTPUT_IDS,
  outputName,
  type OutputId,
  type OutputsConfig,
} from "../lib/outputs";
import { parseSections } from "../lib/sectionParse";
import { clipboardText } from "../lib/pasteText";
import { translationLabelFor } from "../lib/language";
import { useI18n } from "../lib/i18n/context";
import type { Dict } from "../lib/i18n";
import AutoTextarea from "./AutoTextarea";
import Checkbox from "./Checkbox";
import ConfirmDialog from "./ConfirmDialog";
import Dropdown from "./Dropdown";
import Icon from "./Icon";

export type TargetBook = SongBookKey | "custom";

export interface EditorState {
  songName: string;
  songNumber: number | null;
  key: string | null;
  sections: EditorSection[];
  targetBook: TargetBook;
  translationLabel: string;
}

interface SongEditorProps {
  initial?: EditorState;
  canEditCloud?: boolean;
  lockTargetBook?: boolean;
  isEditing?: boolean;
  outputConfig: OutputConfig;
  outputs: OutputsConfig;
  onSave: (state: EditorState) => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
  onCancel: () => void;
}

const NEW_SECTION_TYPE: SectionType = "verse";

const shiftCollisions = (
  rest: EditorSection[],
  type: SectionType,
  taken: number,
): EditorSection[] => {
  let last = taken;
  let shifting = true;
  return rest.map((s) => {
    if (!shifting || s.type !== type) return s;
    if (s.number !== last) {
      shifting = false;
      return s;
    }
    last = s.number + 1;
    return { ...s, number: last };
  });
};

const unshiftCollisions = (
  rest: EditorSection[],
  type: SectionType,
  freed: number,
): EditorSection[] => {
  let last = freed;
  let shifting = true;
  return rest.map((s) => {
    if (!shifting || s.type !== type) return s;
    if (s.number !== last + 1) {
      shifting = false;
      return s;
    }
    last = s.number;
    return { ...s, number: s.number - 1 };
  });
};

const dropEmptySections = (
  list: EditorSection[],
  inserted: Set<string>,
): EditorSection[] => {
  let out = list;
  for (let i = out.length - 1; i >= 0; i--) {
    const section = out[i];
    if (toLines(section.lines).length > 0) continue;
    const rest = out.slice(i + 1);
    out = [
      ...out.slice(0, i),
      ...(inserted.has(section.id)
        ? unshiftCollisions(rest, section.type, section.number)
        : rest),
    ];
  }
  return out;
};

const createEmptySection = (): EditorSection => ({
  id: crypto.randomUUID(),
  type: "verse",
  number: 1,
  lines: "",
  altLines: "",
  showAlt: false,
  isTranslation: false,
  slides: [],
  slidesLocked: false,
});

const ALL_TARGETS: TargetBook[] = [
  "custom",
  "newSong",
  "newSongPlGb",
  "pielgrzym",
  "roboczy",
  "children",
];

const bookLabels = (t: Dict): Record<TargetBook, string> => ({
  custom: t.common.mySongs,
  newSong: SONGBOOK_NAMES.newSong,
  newSongPlGb: SONGBOOK_NAMES.newSongPlGb,
  pielgrzym: SONGBOOK_NAMES.pielgrzym,
  roboczy: SONGBOOK_NAMES.roboczy,
  children: SONGBOOK_NAMES.children,
});

const bookOptionsFor = (canEditCloud: boolean, labels: Record<TargetBook, string>) =>
  (canEditCloud ? ALL_TARGETS : (["custom"] as TargetBook[])).map((b) => ({
    value: b,
    label: labels[b],
  }));

const KEY_OPTIONS = [
  { value: "", label: "—" },
  ...MUSICAL_KEYS.map((k: string) => ({ value: k, label: formatKey(k) })),
];

const SECTION_STYLE: Record<SectionType, string> = {
  verse: "bg-primary",
  chorus: "bg-success",
  bridge: "bg-amber-500",
  ending: "bg-purple-500",
};

const DRAG_EXEMPT = "button, input, textarea, select";
const SECTION_MIME = "application/x-choir-section";
const SCROLL_EDGE = 120;
const SCROLL_SPEED = 22;

interface SectionGapProps {
  edge: "top" | "bottom";
  dragging: boolean;
  active: boolean;
  insertLabel: string;
  onInsert: () => void;
}

function SectionGap({
  edge,
  dragging,
  active,
  insertLabel,
  onInsert,
}: SectionGapProps) {
  return (
    <div
      className={`group absolute inset-x-0 h-3 z-10 ${
        edge === "top" ? "-top-2.5" : "-bottom-2.5"
      } ${dragging ? "pointer-events-none" : ""}`}
    >
      {dragging ? (
        <div
          className={`absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 rounded-full bg-primary shadow-[0_0_6px_var(--primary)] transition-opacity ${
            active ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed border-primary/40" />
          <button
            type="button"
            onClick={onInsert}
            title={insertLabel}
            className="relative w-5 h-5 flex items-center justify-center rounded-full bg-surface border border-primary/60 text-primary shadow-sm hover:bg-primary hover:text-white transition-colors"
          >
            <Icon name="Plus" size={11} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function SongEditor({
  initial,
  canEditCloud = false,
  lockTargetBook,
  isEditing,
  outputConfig,
  outputs,
  onSave,
  onDelete,
  onCancel,
}: SongEditorProps) {
  const { t } = useI18n();
  const BOOK_LABEL = bookLabels(t);
  const TYPE_OPTIONS: { value: SectionType; label: string }[] = [
    { value: "verse", label: t.sectionTypes.verse },
    { value: "chorus", label: t.sectionTypes.chorus },
    { value: "bridge", label: t.sectionTypes.bridge },
    { value: "ending", label: t.sectionTypes.ending },
  ];
  const [songName, setSongName] = useState(initial?.songName ?? "");
  const [songIdInput, setSongIdInput] = useState<string>(
    initial?.songNumber != null ? String(initial.songNumber) : "",
  );
  const [musicKey, setMusicKey] = useState(initial?.key ?? "");
  const [sections, setSections] = useState<EditorSection[]>(
    initial?.sections ?? [createEmptySection()],
  );
  const [targetBook, setTargetBook] = useState<TargetBook>(
    initial?.targetBook ?? "custom",
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [translationLabel, setTranslationLabel] = useState(
    initial?.translationLabel ?? "",
  );
  const [grabbedId, setGrabbedId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pointerX = useRef(0);
  const pointerY = useRef(0);
  const autoScroll = useRef<number | null>(null);

  const detectedLabel = translationLabelFor(
    sections.flatMap((s) => (s.showAlt ? toLines(s.altLines) : [])),
  );
  const secondaryLabel = translationLabel.trim() || detectedLabel;
  const hasTranslation = sections.some((s) => s.showAlt && s.isTranslation);

  const withRegeneratedSlides = (s: EditorSection): EditorSection =>
    s.slidesLocked ? s : { ...s, slides: generateSlides(s) };

  const [manualOpen, setManualOpen] = useState<Set<string>>(new Set());
  const showManual = (section: EditorSection) =>
    section.slidesLocked || manualOpen.has(section.id);
  const toggleManual = (id: string, open: boolean) =>
    setManualOpen((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });

  const enabledOutputs = OUTPUT_IDS.filter((id) => outputs[id].enabled);
  const slideCounts = (section: EditorSection) => {
    const slides = withRegeneratedSlides(section).slides.map((slide) => ({
      primary: toLines(slide.lines),
      secondary: section.showAlt ? toLines(slide.altLines) : undefined,
    }));
    return sectionSlideCounts(
      {
        type: section.type,
        number: section.number,
        primary: toLines(section.lines),
        secondary: section.showAlt ? toLines(section.altLines) : undefined,
        slideStart: 0,
        slideCount: slides.length,
      },
      slides,
      outputConfig[targetBook],
    );
  };
  const slideCount = (section: EditorSection, id: OutputId): number =>
    slideCounts(section)[id];

  const inserted = useRef(new Set<string>());

  const patchSection = (id: string, patch: Partial<EditorSection>) =>
    setSections((prev) =>
      prev.map((s) =>
        s.id === id ? withRegeneratedSlides({ ...s, ...patch }) : s,
      ),
    );

  const addSection = (at?: number): string => {
    const id = crypto.randomUUID();
    inserted.current.add(id);
    setSections((prev) => {
      const index = at ?? prev.length;
      const head = prev.slice(0, index);
      const number =
        head.filter((s) => s.type === NEW_SECTION_TYPE).length + 1;
      const section = { ...createEmptySection(), id, number };
      return [
        ...head,
        section,
        ...shiftCollisions(prev.slice(index), NEW_SECTION_TYPE, number),
      ];
    });
    return id;
  };

  const moveSection = (id: string, to: number) =>
    setSections((prev) => {
      const from = prev.findIndex((s) => s.id === id);
      if (from === -1) return prev;
      const index = to > from ? to - 1 : to;
      if (index === from) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(index, 0, moved);
      return next;
    });

  const [numberDrafts, setNumberDrafts] = useState<Record<string, string>>({});

  const typeNumber = (id: string, raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 3);
    setNumberDrafts((prev) => ({ ...prev, [id]: digits }));
    const parsed = Number(digits);
    if (digits !== "" && parsed >= 1) patchSection(id, { number: parsed });
  };

  const clearNumberDraft = (id: string) =>
    setNumberDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

  const lineRefs = useRef(new Map<string, HTMLTextAreaElement>());
  const pendingFocus = useRef<string | null>(null);

  const registerLines = (id: string) => (el: HTMLTextAreaElement | null) => {
    if (el) lineRefs.current.set(id, el);
    else lineRefs.current.delete(id);
  };

  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    const el = lineRefs.current.get(id);
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [sections]);

  const handleLinesKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    section: EditorSection,
    index: number,
  ) => {
    if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }
    const el = e.currentTarget;
    const at = el.selectionStart;
    if (at !== el.selectionEnd) return;
    if (!el.value.slice(0, at).endsWith("\n")) return;
    if (el.value.slice(at).trim() !== "") return;

    e.preventDefault();
    patchSection(section.id, { lines: el.value.slice(0, at - 1) });
    pendingFocus.current = addSection(index + 1);
  };

  const [splitUndo, setSplitUndo] = useState<{
    before: EditorSection[];
    after: EditorSection[];
  } | null>(null);

  const splitSection = (
    id: string,
    text: string,
    before: EditorSection[],
  ): boolean => {
    const parsed = parseSections(text);
    const index = sections.findIndex((s) => s.id === id);
    if (parsed.length < 2 || index === -1) return false;
    const created = parsed.map((p) =>
      withRegeneratedSlides({
        ...createEmptySection(),
        type: p.type,
        number: p.number,
        lines: p.lines.join("\n"),
      }),
    );
    const after = [
      ...sections.slice(0, index),
      ...created,
      ...sections.slice(index + 1),
    ];
    setSections(after);
    setSplitUndo({ before, after });
    return true;
  };

  const pasteIntoLines = (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    section: EditorSection,
  ) => {
    if (section.showAlt) return;
    const el = e.currentTarget;
    const replacesAll =
      el.value.trim() === "" ||
      (el.selectionStart === 0 && el.selectionEnd === el.value.length);
    if (!replacesAll) return;
    const { text } = clipboardText(e.clipboardData);
    const before = sections.map((s) =>
      s.id === section.id ? withRegeneratedSlides({ ...s, lines: text }) : s,
    );
    if (splitSection(section.id, text, before)) e.preventDefault();
  };

  const showSplitNotice = splitUndo !== null && splitUndo.after === sections;

  const duplicateSection = (id: string) =>
    setSections((prev) => {
      const index = prev.findIndex((s) => s.id === id);
      if (index === -1) return prev;
      const source = prev[index];
      const copy: EditorSection = {
        ...source,
        id: crypto.randomUUID(),
        slides: source.slides.map((slide) => ({
          ...slide,
          id: crypto.randomUUID(),
        })),
      };
      return [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)];
    });

  const insertSection = (at: number) => {
    pendingFocus.current = addSection(at);
  };

  const removeSection = (id: string) =>
    setSections((prev) => {
      const index = prev.findIndex((s) => s.id === id);
      if (index === -1) return prev;
      const gone = prev[index];
      const rest = prev.slice(index + 1);
      const undo =
        inserted.current.has(gone.id) && toLines(gone.lines).length === 0;
      inserted.current.delete(gone.id);
      return [
        ...prev.slice(0, index),
        ...(undo ? unshiftCollisions(rest, gone.type, gone.number) : rest),
      ];
    });

  useEffect(() => {
    if (!grabbedId) return;
    const release = () => setGrabbedId(null);
    window.addEventListener("mouseup", release);
    return () => window.removeEventListener("mouseup", release);
  }, [grabbedId]);

  useEffect(
    () => () => {
      if (autoScroll.current !== null) cancelAnimationFrame(autoScroll.current);
    },
    [],
  );

  const armDrag = (e: React.MouseEvent<HTMLDivElement>, id: string) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(DRAG_EXEMPT)) return;
    setGrabbedId(id);
  };

  const aimDrop = (index: number) =>
    setDropIndex((prev) => (prev === index ? prev : index));

  const aimFromPointer = (y: number) => {
    const cards = scrollRef.current?.querySelectorAll<HTMLElement>(
      "[data-section-card]",
    );
    if (!cards?.length) return;
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const box = cards[i].getBoundingClientRect();
      if (y < box.top + box.height / 2) {
        index = i;
        break;
      }
    }
    aimDrop(index);
  };

  const rollScroll = () => {
    autoScroll.current = requestAnimationFrame(rollScroll);
    const el = scrollRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const x = pointerX.current;
    if (x < box.left || x > box.right) return;
    const y = pointerY.current;
    const above = y - box.top;
    const below = box.bottom - y;
    const speed =
      above < SCROLL_EDGE
        ? -SCROLL_SPEED * (1 - Math.max(above, 0) / SCROLL_EDGE)
        : below < SCROLL_EDGE
          ? SCROLL_SPEED * (1 - Math.max(below, 0) / SCROLL_EDGE)
          : 0;
    if (!speed) return;
    const before = el.scrollTop;
    el.scrollTop += speed;
    if (el.scrollTop !== before) aimFromPointer(y);
  };

  const startDrag = (
    e: React.DragEvent<HTMLDivElement>,
    id: string,
    idx: number,
  ) => {
    setDragId(id);
    setDropIndex(idx);
    pointerX.current = e.clientX;
    pointerY.current = e.clientY;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(SECTION_MIME, id);
    const handle = e.currentTarget.querySelector("[data-section-bar]");
    if (handle instanceof HTMLElement) {
      const box = handle.getBoundingClientRect();
      e.dataTransfer.setDragImage(
        handle,
        e.clientX - box.left,
        e.clientY - box.top,
      );
    }
    if (autoScroll.current === null) rollScroll();
  };

  const dragOverEditor = (e: React.DragEvent<HTMLDivElement>) => {
    if (!dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    pointerX.current = e.clientX;
    pointerY.current = e.clientY;
    aimFromPointer(e.clientY);
  };

  const endDrag = () => {
    if (autoScroll.current !== null) {
      cancelAnimationFrame(autoScroll.current);
      autoScroll.current = null;
    }
    setGrabbedId(null);
    setDragId(null);
    setDropIndex(null);
  };

  const dropSection = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (dragId && dropIndex !== null) moveSection(dragId, dropIndex);
    endDrag();
  };

  const patchSlide = (
    sectionId: string,
    slideId: string,
    patch: { lines?: string; altLines?: string },
  ) =>
    setSections((prev) =>
      prev.map((s) =>
        s.id !== sectionId
          ? s
          : {
              ...s,
              slidesLocked: true,
              slides: s.slides.map((sl) =>
                sl.id === slideId ? { ...sl, ...patch } : sl,
              ),
            },
      ),
    );

  const addSlide = (sectionId: string) =>
    setSections((prev) =>
      prev.map((s) =>
        s.id !== sectionId
          ? s
          : {
              ...s,
              slidesLocked: true,
              slides: [
                ...s.slides,
                { id: crypto.randomUUID(), lines: "", altLines: "" },
              ],
            },
      ),
    );

  const removeSlide = (sectionId: string, slideId: string) =>
    setSections((prev) =>
      prev.map((s) =>
        s.id !== sectionId
          ? s
          : {
              ...s,
              slidesLocked: true,
              slides: s.slides.filter((sl) => sl.id !== slideId),
            },
      ),
    );

  const regenerateSlides = (sectionId: string) =>
    setSections((prev) =>
      prev.map((s) =>
        s.id !== sectionId
          ? s
          : { ...s, slidesLocked: false, slides: generateSlides(s) },
      ),
    );

  const handleSave = () => {
    if (!songName.trim() || sections.length === 0) return;
    if (sections.every((s) => s.lines.trim() === "")) return;
    const parsed = songIdInput.trim() ? Number(songIdInput.trim()) : NaN;
    const songNumber = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    onSave({
      songName,
      songNumber,
      key: musicKey || null,
      sections: dropEmptySections(sections, inserted.current).map(
        withRegeneratedSlides,
      ),
      targetBook,
      translationLabel: hasTranslation ? translationLabel.trim() : "",
    });
  };

  const canSave =
    songName.trim() !== "" && sections.some((s) => s.lines.trim() !== "");

  const initialBook = initial?.targetBook;
  const isMoving = !!isEditing && !!initialBook && targetBook !== initialBook;

  const inputClass =
    "w-full px-2 py-1 text-xs border border-border-secondary rounded hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted transition-colors";
  const areaClass =
    "w-full px-2 py-1.5 text-xs border border-border-secondary rounded bg-surface text-text-primary hover:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary placeholder-text-muted leading-snug transition-colors";
  const labelClass =
    "block text-[10px] font-semibold text-text-secondary uppercase tracking-wide mb-0.5";

  return (
    <div
      ref={scrollRef}
      onDragOver={dragOverEditor}
      onDrop={dropSection}
      className="flex-1 overflow-y-auto px-3 py-2"
    >
      <div className="max-w-6xl mx-auto space-y-2">
        <div className="sticky top-0 z-10 bg-surface border border-border-secondary rounded-md shadow-sm px-3 py-2 flex justify-between items-center gap-2">
          <h2 className="text-sm font-semibold text-text-primary leading-tight">
            {isEditing ? t.editor.editTitle : t.editor.newTitle}
          </h2>
          <div className="flex gap-1.5 shrink-0">
            <button
              onClick={onCancel}
              className="px-2.5 py-1 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
            >
              {t.common.cancel}
            </button>
            <button
              onClick={handleSave}
              disabled={!canSave}
              className="px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover disabled:bg-disabled transition-colors"
            >
              {isMoving
                ? t.editor.updateAndMove
                : isEditing
                  ? t.editor.update
                  : t.editor.save}
            </button>
          </div>
        </div>

        <div className="bg-surface-secondary border border-border-secondary rounded-md p-2.5 space-y-2">
          <div className="flex gap-2">
            <div className="flex-1 min-w-0">
              <label className={labelClass}>{t.editor.songbook}</label>
              <Dropdown
                value={targetBook}
                options={bookOptionsFor(canEditCloud, BOOK_LABEL)}
                onChange={(v) => setTargetBook(v)}
                disabled={lockTargetBook}
              />
            </div>
            <div className="w-16">
              <label className={labelClass}>{t.editor.number}</label>
              <input
                type="text"
                inputMode="numeric"
                value={songIdInput}
                onChange={(e) =>
                  setSongIdInput(e.target.value.replace(/[^\d]/g, ""))
                }
                placeholder="—"
                className={inputClass}
              />
            </div>
            <div className="w-20">
              <label className={labelClass}>{t.editor.key}</label>
              <Dropdown
                value={musicKey}
                options={KEY_OPTIONS}
                onChange={(v) => setMusicKey(v)}
              />
            </div>
          </div>
          {isMoving && (
            <p className="text-[11px] text-amber-500 leading-snug">
              {t.editor.moveNoticeBefore}
              <span className="font-semibold">{BOOK_LABEL[initialBook!]}</span>
              {t.editor.moveNoticeMiddle}
              <span className="font-semibold">{BOOK_LABEL[targetBook]}</span>
              {t.editor.moveNoticeAfter}
            </p>
          )}

          <div className="flex gap-2">
            <div className="flex-1 min-w-0">
              <label className={labelClass}>{t.editor.songName}</label>
              <input
                type="text"
                value={songName}
                onChange={(e) => setSongName(e.target.value)}
                placeholder={t.editor.songNamePlaceholder}
                className={inputClass}
              />
            </div>
            <div className="flex-1 min-w-0">
              <label className={labelClass}>{t.editor.sequence}</label>
              <div className="px-2 py-1 bg-surface border border-border rounded text-[11px] font-mono text-text-secondary min-h-6.5 truncate">
                {deriveSequence(sections) || "—"}
              </div>
            </div>
          </div>

          {hasTranslation && (
            <div>
              <label className={labelClass}>
                {t.editor.translationLabel}
              </label>
              <input
                type="text"
                value={translationLabel}
                onChange={(e) => setTranslationLabel(e.target.value)}
                placeholder={detectedLabel}
                className={inputClass}
              />
              <p className="text-[10px] text-text-muted mt-0.5 leading-snug">
                {t.editor.translationLabelHint(detectedLabel)}
              </p>
            </div>
          )}
        </div>

        {showSplitNotice && (
          <div className="flex items-center gap-2 bg-primary/10 border border-primary/30 rounded-md px-3 py-1.5">
            <Icon name="WandSparkles" size={13} className="shrink-0 text-primary" />
            <span className="flex-1 text-[11px] text-text-secondary">
              {t.editor.splitDone(sections.length)}
            </span>
            <button
              onClick={() => {
                setSections(splitUndo.before);
                setSplitUndo(null);
              }}
              className="px-2 py-0.5 text-[11px] font-semibold rounded border border-primary/50 text-primary transition-colors hover:bg-primary hover:text-white"
            >
              {t.editor.splitUndo}
            </button>
            <button
              onClick={() => setSplitUndo(null)}
              title={t.editor.splitHide}
              className="w-5 h-5 flex items-center justify-center rounded text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              <Icon name="X" size={12} />
            </button>
          </div>
        )}

        {sections.map((section, idx) => (
          <div key={section.id} className="relative">
            <SectionGap
              edge="top"
              dragging={dragId !== null}
              active={dropIndex === idx}
              insertLabel={t.editor.insertSection}
              onInsert={() => insertSection(idx)}
            />
            {idx === sections.length - 1 && (
              <SectionGap
                edge="bottom"
                dragging={dragId !== null}
                active={dropIndex === idx + 1}
                insertLabel={t.editor.insertSection}
                onInsert={() => insertSection(idx + 1)}
              />
            )}
            <div
              data-section-card
              draggable={grabbedId === section.id}
              onDragStart={(e) => startDrag(e, section.id, idx)}
              onDragEnd={endDrag}
              className={`bg-surface border rounded-md shadow-sm overflow-hidden transition-opacity ${
                dragId === section.id
                  ? "border-primary opacity-40"
                  : "border-border-secondary"
              }`}
            >
              <div
                data-section-bar
                onMouseDown={(e) => armDrag(e, section.id)}
                title={t.editor.dragSectionHint}
                className="flex items-center gap-1.5 px-2 py-1.5 bg-surface-secondary border-b border-border cursor-grab active:cursor-grabbing select-none"
              >
                <Icon
                  name="GripVertical"
                  size={13}
                  className="shrink-0 text-text-muted"
                />
                <span
                  className={`w-1 h-5 rounded-full ${SECTION_STYLE[section.type]} shrink-0`}
                />
                <span className="text-[11px] font-bold text-text-muted w-4 shrink-0">
                  {idx + 1}
                </span>
                <Dropdown
                  value={section.type}
                  options={TYPE_OPTIONS}
                  onChange={(v) => patchSection(section.id, { type: v })}
                  className="w-22"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={numberDrafts[section.id] ?? String(section.number)}
                  onChange={(e) => typeNumber(section.id, e.target.value)}
                  onBlur={() => clearNumberDraft(section.id)}
                  title={t.editor.sectionNumberHint}
                  className="w-13 px-2 py-1 text-xs text-center rounded border border-border-secondary bg-surface text-text-primary transition-colors hover:bg-surface-hover focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <span className="text-[11px] text-text-muted truncate">
                  {sectionLabel(section.type, section.number, t.sectionTypes)}
                </span>
                <div className="flex-1" />
                <button
                  onClick={() =>
                    patchSection(section.id, { showAlt: !section.showAlt })
                  }
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                    section.showAlt
                      ? "bg-primary text-white hover:bg-primary-hover"
                      : "bg-surface border border-border text-text-secondary hover:bg-surface-hover"
                  }`}
                  title={
                    section.showAlt
                      ? t.editor.removeSecondLanguage
                      : t.editor.addSecondLanguage
                  }
                >
                  {t.editor.secondLanguage}
                </button>
                <button
                  onClick={() => duplicateSection(section.id)}
                  className="w-6 h-6 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
                  title={t.editor.duplicateSection}
                >
                  <Icon name="Copy" size={12} />
                </button>
                {sections.length > 1 && (
                  <button
                    onClick={() => removeSection(section.id)}
                    className="w-6 h-6 flex items-center justify-center rounded text-text-muted hover:bg-danger hover:text-white transition-colors"
                    title={t.editor.removeSection}
                  >
                    <Icon name="Trash2" size={12} />
                  </button>
                )}
              </div>

              <div
                className={`grid grid-cols-1 ${showManual(section) ? "lg:grid-cols-2" : ""}`}
              >
                <div
                  className={`p-2 space-y-1.5 ${showManual(section) ? "lg:border-r border-border" : ""}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wide">
                      {t.editor.textColumn}
                    </span>
                    {toLines(section.lines).length > 0 &&
                      enabledOutputs.map((id) => (
                        <span
                          key={id}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-surface-secondary text-text-secondary"
                        >
                          {t.editor.slideCount(
                            outputName(outputs[id], id),
                            slideCount(section, id),
                          )}
                        </span>
                      ))}
                    <span className="flex-1" />
                    {!section.showAlt &&
                      parseSections(section.lines).length > 1 && (
                        <button
                          onClick={() =>
                            splitSection(section.id, section.lines, sections)
                          }
                          title={t.editor.splitIntoSectionsHint}
                          className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded text-primary transition-colors hover:bg-primary hover:text-white"
                        >
                          <Icon name="WandSparkles" size={11} />
                          {t.editor.splitIntoSections}
                        </button>
                      )}
                    {!showManual(section) && (
                      <button
                        onClick={() => toggleManual(section.id, true)}
                        title={t.editor.manualSplitHint}
                        className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                      >
                        <Icon name="Scissors" size={11} />
                        {t.editor.manualSplit}
                      </button>
                    )}
                  </div>
                  <AutoTextarea
                    ref={registerLines(section.id)}
                    value={section.lines}
                    onChange={(e) =>
                      patchSection(section.id, { lines: e.target.value })
                    }
                    onKeyDown={(e) => handleLinesKeyDown(e, section, idx)}
                    onPaste={(e) => pasteIntoLines(e, section)}
                    placeholder={t.editor.lyricsPlaceholder}
                    minRows={3}
                    className={areaClass}
                    title={t.editor.enterTwiceHint}
                  />
                  {section.showAlt && (
                    <div className="mt-2 ml-3 pl-2 space-y-1.5 border-l-2 border-primary-light/60">
                      <div className="text-[10px] font-semibold text-primary-light uppercase tracking-wide">
                        {section.isTranslation
                          ? secondaryLabel
                          : t.editor.secondLanguage}
                      </div>
                      <AutoTextarea
                        value={section.altLines}
                        onChange={(e) =>
                          patchSection(section.id, { altLines: e.target.value })
                        }
                        placeholder={t.editor.secondLanguagePlaceholder}
                        minRows={3}
                        className={`${areaClass} text-text-secondary! ${section.isTranslation ? "italic" : ""}`}
                      />
                      <Checkbox
                        checked={section.isTranslation}
                        onChange={(v) =>
                          patchSection(section.id, { isTranslation: v })
                        }
                        label={t.editor.translationOnly}
                        hint={t.editor.translationOnlyHint(secondaryLabel)}
                      />
                    </div>
                  )}
                </div>

                {showManual(section) && (
                  <div className="p-2 space-y-1.5 bg-surface-secondary/30">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wide">
                        {t.editor.slidesColumn}
                      </span>
                      {section.slidesLocked && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 font-semibold">
                          {t.editor.editedBadge}
                        </span>
                      )}
                      <div className="flex-1" />
                      {section.slidesLocked && (
                        <button
                          onClick={() => regenerateSlides(section.id)}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
                          title={t.editor.regenerateHint}
                        >
                          {t.editor.regenerate}
                        </button>
                      )}
                      <button
                        onClick={() => addSlide(section.id)}
                        className="w-5 h-5 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
                        title={t.editor.addSlide}
                      >
                        <Icon name="Plus" size={12} />
                      </button>
                      {!section.slidesLocked && (
                        <button
                          onClick={() => toggleManual(section.id, false)}
                          className="w-5 h-5 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
                          title={t.editor.hideManualSplit}
                        >
                          <Icon name="X" size={12} />
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-text-muted leading-snug">
                      {t.editor.manualSplitInfo}
                    </p>

                    {section.slides.length === 0 && (
                      <p className="text-[11px] text-text-muted py-1">
                        {t.editor.slidesHint}
                      </p>
                    )}

                    {section.slides.map((slide, si) => (
                      <div
                        key={slide.id}
                        className="border border-border rounded bg-surface hover:border-border-secondary transition-colors"
                      >
                        <div className="flex items-center gap-1.5 px-1.5 py-0.5 border-b border-border">
                          <span className="text-[10px] font-bold text-text-muted">
                            {si + 1}
                          </span>
                          <div className="flex-1" />
                          <button
                            onClick={() => removeSlide(section.id, slide.id)}
                            className="w-4.5 h-4.5 flex items-center justify-center rounded text-text-muted hover:bg-danger hover:text-white transition-colors"
                            title={t.editor.removeSlide}
                          >
                            <Icon name="X" size={10} />
                          </button>
                        </div>
                        <div className="p-1.5 space-y-1">
                          <AutoTextarea
                            value={slide.lines}
                            onChange={(e) =>
                              patchSlide(section.id, slide.id, {
                                lines: e.target.value,
                              })
                            }
                            minRows={2}
                            className={areaClass}
                          />
                          {section.showAlt && (
                            <div className="ml-2 pl-1.5 border-l-2 border-primary-light/60">
                              <AutoTextarea
                                value={slide.altLines}
                                onChange={(e) =>
                                  patchSlide(section.id, slide.id, {
                                    altLines: e.target.value,
                                  })
                                }
                                minRows={2}
                                className={`${areaClass} text-text-secondary! ${section.isTranslation ? "italic" : ""}`}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

        <button
          onClick={() => addSection()}
          className="w-full py-2 border-2 border-dashed border-border-secondary rounded-md text-text-muted text-xs font-semibold hover:border-primary hover:text-primary hover:bg-surface-hover transition-colors flex items-center justify-center gap-1.5"
        >
          <Icon name="Plus" size={14} />
          {t.editor.addSection}
        </button>

        {isEditing && onDelete && (
          <div className="border border-danger/30 bg-danger/5 rounded-md px-2.5 py-2 flex justify-between items-center gap-2">
            <p className="text-[11px] text-text-muted">
              <span className="font-semibold text-text-primary">
                {t.editor.deleteBold}
              </span>{" "}
              {t.editor.deleteRest}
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
          title={t.editor.confirmDeleteTitle}
          message={t.editor.confirmDeleteMessage(
            songName,
            targetBook !== "custom",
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
