"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import { clipboardText } from "../lib/pasteText";
import {
  caretOffset,
  paragraphsToRichText,
  placeCaret,
  placeCaretAtOffset,
  splitAtCaret,
} from "../lib/richText";
import {
  autoSplitSlides,
  fitsOnSlide,
  pastedParagraphs,
} from "../lib/textSlides";
import Icon, { type IconName } from "./Icon";

export interface FocusRequest {
  at: "start" | "end";
}

type Command =
  | "bold"
  | "italic"
  | "underline"
  | "strikeThrough"
  | "insertUnorderedList"
  | "insertOrderedList"
  | "justifyLeft"
  | "justifyCenter"
  | "justifyRight"
  | "removeFormat";

const STATE_COMMANDS: Command[] = [
  "bold",
  "italic",
  "underline",
  "strikeThrough",
  "insertUnorderedList",
  "insertOrderedList",
  "justifyLeft",
  "justifyCenter",
  "justifyRight",
];

const toolClass =
  "w-6 h-6 shrink-0 flex items-center justify-center rounded text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary";
const toolActiveClass = "bg-primary/20 text-primary hover:bg-primary/30";

const isBlank = (html: string): boolean =>
  !/<li/i.test(html) &&
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim() === "";

interface SlideControls {
  fontSize: number;
  onSplit: (before: string, after: string) => void;
  onPaste: (before: string, pasted: string[], after: string) => void;
}

interface RichTextBoxProps {
  value: string;
  placeholder: string;
  focusRequest?: FocusRequest | null;
  onChange: (html: string) => void;
  onFocus?: () => void;
  slides?: SlideControls;
  onPasteText?: (text: string, box: HTMLDivElement) => void;
}

export default function RichTextBox({
  value,
  placeholder,
  focusRequest,
  onChange,
  onFocus,
  slides,
  onPasteText,
}: RichTextBoxProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const [active, setActive] = useState<Partial<Record<Command, boolean>>>({});

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value === shown.current) return;
    el.innerHTML = value;
    shown.current = value;
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !focusRequest) return;
    el.focus();
    placeCaret(el, focusRequest.at);
    el.scrollIntoView({ block: "nearest" });
  }, [focusRequest]);

  const readState = useCallback(() => {
    const el = ref.current;
    const selection = document.getSelection();
    const inside =
      !!el && !!selection?.rangeCount && el.contains(selection.anchorNode);
    if (inside) savedRange.current = selection.getRangeAt(0).cloneRange();
    const next = Object.fromEntries(
      STATE_COMMANDS.map((c) => [c, inside && document.queryCommandState(c)]),
    );
    setActive((prev) =>
      STATE_COMMANDS.every((c) => prev[c] === next[c]) ? prev : next,
    );
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", readState);
    return () => document.removeEventListener("selectionchange", readState);
  }, [readState]);

  const takeFocus = () => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    el.focus();
    const range = savedRange.current?.cloneRange();
    if (range && el.contains(range.startContainer)) {
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    } else {
      placeCaret(el, "end");
    }
  };

  const run = (command: Command) => {
    const el = ref.current;
    if (!el) return;
    takeFocus();
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (range && !range.collapsed && el.contains(range.commonAncestorContainer)) {
      document.execCommand(command);
    } else {
      const caret =
        range && el.contains(range.startContainer)
          ? caretOffset(el, range)
          : null;
      const all = document.createRange();
      all.selectNodeContents(el);
      selection?.removeAllRanges();
      selection?.addRange(all);
      document.execCommand(command);
      if (caret === null) placeCaret(el, "end");
      else placeCaretAtOffset(el, caret);
    }
    readState();
  };

  const split = () => {
    const el = ref.current;
    if (!el) return;
    const parts = splitAtCaret(el, savedRange.current);
    if (parts) slides?.onSplit(parts.before, parts.after);
  };

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const html = el.innerHTML === "<br>" ? "" : el.innerHTML;
    shown.current = html;
    onChange(html);
  };

  const paste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = ref.current;
    if (!el) return;
    const text = clipboardText(e.clipboardData).text;
    if (!slides) {
      onPasteText?.(text, el);
      return;
    }
    const paragraphs = pastedParagraphs(text);
    if (!paragraphs.some(Boolean)) return;
    const inline =
      paragraphs.length === 1 &&
      !isBlank(el.innerHTML) &&
      fitsOnSlide(paragraphsToRichText(paragraphs), slides.fontSize);
    if (inline) {
      const line = text.replace(/\s*\n\s*/g, " ");
      const insert = line.trim() === paragraphs[0] ? line : paragraphs[0];
      document.execCommand("insertText", false, insert);
      return;
    }
    const selection = window.getSelection();
    if (selection?.rangeCount && !selection.getRangeAt(0).collapsed)
      document.execCommand("delete");
    const parts = splitAtCaret(el, savedRange.current);
    if (parts)
      slides.onPaste(
        parts.before,
        autoSplitSlides(paragraphs, slides.fontSize),
        parts.after,
      );
  };

  const tool = (command: Command, icon: IconName, title: string) => (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => run(command)}
      title={title}
      aria-pressed={active[command] === true}
      className={`${toolClass} ${active[command] ? toolActiveClass : ""}`}
    >
      <Icon name={icon} size={13} />
    </button>
  );

  const divider = <span className="w-px h-4 mx-0.5 bg-border-secondary" />;

  return (
    <div className="rounded border border-border-secondary bg-surface transition-colors hover:border-primary/60 focus-within:border-primary/60 focus-within:ring-1 focus-within:ring-primary">
      <div className="flex flex-wrap items-center gap-0.5 px-1 py-1 border-b border-border">
        {tool("bold", "Bold", t.ownText.bold)}
        {tool("italic", "Italic", t.ownText.italic)}
        {tool("underline", "Underline", t.ownText.underline)}
        {tool("strikeThrough", "Strikethrough", t.ownText.strike)}
        {divider}
        {tool("insertUnorderedList", "List", t.ownText.bullets)}
        {tool("insertOrderedList", "ListOrdered", t.ownText.numbers)}
        {divider}
        {tool("justifyLeft", "TextAlignStart", t.ownText.alignLeft)}
        {tool("justifyCenter", "TextAlignCenter", t.ownText.alignCenter)}
        {tool("justifyRight", "TextAlignEnd", t.ownText.alignRight)}
        {divider}
        {tool("removeFormat", "RemoveFormatting", t.ownText.clearFormat)}
        {slides && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={split}
            title={t.ownText.splitHint}
            className="ml-auto flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded text-primary transition-colors hover:bg-primary hover:text-white"
          >
            <Icon name="Scissors" size={12} />
            {t.ownText.split}
          </button>
        )}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        data-placeholder={placeholder}
        data-empty={isBlank(value)}
        onInput={emit}
        onPaste={paste}
        onFocus={onFocus}
        onKeyDown={(e) => {
          if (slides && e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            split();
          }
        }}
        className="rich-text relative min-h-20 px-3 py-2 text-sm font-(family-name:--font-myriad-text) leading-snug text-text-primary focus:outline-none"
      />
    </div>
  );
}
