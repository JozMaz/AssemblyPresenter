"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { clipboardText } from "../lib/pasteText";

interface AutoTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  minRows?: number;
  ref?: React.Ref<HTMLTextAreaElement>;
}

export default function AutoTextarea({
  minRows = 2,
  className = "",
  value,
  ref,
  onPaste,
  ...rest
}: AutoTextareaProps) {
  const inner = useRef<HTMLTextAreaElement>(null);

  const setRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      inner.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    onPaste?.(e);
    if (e.defaultPrevented) return;
    const { raw, text } = clipboardText(e.clipboardData);
    if (text === raw) return;
    e.preventDefault();
    document.execCommand("insertText", false, text);
  };

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);

  return (
    <textarea
      ref={setRef}
      rows={minRows}
      value={value}
      className={`resize-none overflow-hidden ${className}`}
      onPaste={handlePaste}
      {...rest}
    />
  );
}
