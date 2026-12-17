"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import {
  EMPTY_ANALYSIS,
  folderNameFor,
  type ImportFailure,
  type ImportRow,
  type ImportedDocument,
} from "../lib/documentImport";
import {
  uniqueName,
  type SelectedEntry,
  type SelectedFolder,
} from "../lib/selection";
import Checkbox from "./Checkbox";
import Icon, { type IconName } from "./Icon";

interface DocumentImportBase {
  id: number;
  file: File;
}

export type DocumentImportState = DocumentImportBase &
  (
    | { phase: "loading" }
    | { phase: "ready"; result: ImportedDocument }
    | { phase: "error"; reason: ImportFailure }
  );

interface DocumentImportDialogProps {
  state: DocumentImportState;
  folders: SelectedFolder[];
  onCancel: () => void;
  onConfirm: (name: string, entries: SelectedEntry[]) => void;
}

const ROW_ICON: Record<ImportRow["kind"], IconName> = {
  bible: "BookOpen",
  sermon: "Mic",
  song: "Music",
  missing: "FileQuestionMark",
};

const COUNTED: ImportRow["kind"][] = ["bible", "sermon", "song"];

const PICKABLE: ImportRow["status"][] = ["ready", "optional", "unsure"];

const pickable = (row: ImportRow) => !!row.entry && PICKABLE.includes(row.status);

export default function DocumentImportDialog({
  state,
  folders,
  onCancel,
  onConfirm,
}: DocumentImportDialogProps) {
  const { t } = useI18n();
  const titleId = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);

  const result = state.phase === "ready" ? state.result : null;
  const suggested = uniqueName(
    folderNameFor(result?.analysis ?? EMPTY_ANALYSIS, state.file.name),
    folders,
  );
  const name = typed ?? suggested;

  const rows = useMemo(() => result?.rows ?? [], [result]);
  const chosen = useMemo(
    () =>
      picked ??
      new Set(
        rows
          .filter((row) => row.status === "ready" && row.entry)
          .map((row) => row.id),
      ),
    [picked, rows],
  );
  const choosable = rows.filter(pickable);
  const entries = useMemo(() => {
    const seen = new Set<string>();
    const out: SelectedEntry[] = [];
    for (const row of rows) {
      if (!row.entry || !pickable(row) || !chosen.has(row.id)) continue;
      if (seen.has(row.entry.key)) continue;
      seen.add(row.entry.key);
      out.push(row.entry);
    }
    return out;
  }, [rows, chosen]);
  const allChosen =
    choosable.length > 0 && choosable.every((row) => chosen.has(row.id));

  useEffect(() => {
    const input = nameInput.current;
    if (typed === null && input && document.activeElement === input) {
      input.select();
    }
  }, [suggested, typed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };

  const confirm = () => {
    if (entries.length === 0) return;
    onConfirm(name.trim() || suggested, entries);
  };

  const statusLabel = (row: ImportRow) => {
    if (row.status === "optional") return t.documentImport.statusOptional;
    if (row.status === "unsure") return t.documentImport.statusUnsure;
    if (row.status === "joined") return t.documentImport.statusJoined;
    if (row.status === "duplicate") return t.documentImport.statusDuplicate;
    if (row.status !== "missing") return "";
    if (row.kind === "song") return t.documentImport.statusMissingSong;
    if (row.kind === "bible") return t.documentImport.statusMissingBible;
    return t.documentImport.statusMissingQuote;
  };

  const errorText: Record<ImportFailure, string> = {
    notDocx: t.documentImport.errorNotDocx,
    legacy: t.documentImport.errorLegacy,
    unreadable: t.documentImport.errorUnreadable,
    tooLarge: t.documentImport.errorTooLarge,
    desktopOnly: t.documentImport.errorDesktopOnly,
    noLibrary: t.documentImport.errorNoLibrary,
    failed: t.documentImport.errorFailed,
  };

  const renderRow = (row: ImportRow) => {
    const enabled = pickable(row);
    const on = enabled && chosen.has(row.id);
    const label = statusLabel(row);
    const sub = [
      row.sub,
      row.range ? `${t.messagesBrowser.paragraphShort} ${row.range}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <button
        key={row.id}
        type="button"
        role="checkbox"
        aria-checked={on}
        disabled={!enabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => toggle(row.id)}
        className={`w-full flex items-start gap-2 px-2 py-1.5 rounded text-left transition-colors ${
          enabled ? "hover:bg-surface-hover" : "cursor-default opacity-60"
        }`}
      >
        <span
          className={`mt-0.5 w-4 h-4 shrink-0 rounded flex items-center justify-center border transition-colors ${
            on
              ? "bg-primary border-primary text-white"
              : "bg-surface border-border-secondary"
          }`}
        >
          {on && <Icon name="Check" size={11} />}
        </span>
        <Icon
          name={ROW_ICON[row.kind]}
          size={13}
          className={`mt-0.5 shrink-0 ${
            row.status === "missing" ? "text-amber-500" : "text-text-muted"
          }`}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-text-primary truncate">
            {row.main}
          </span>
          {sub && (
            <span className="block text-[10px] text-text-muted truncate">
              {sub}
            </span>
          )}
          {row.detail && (
            <span className="block text-[10px] italic text-text-muted truncate">
              {row.detail}
            </span>
          )}
        </span>
        {label && (
          <span
            className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
              row.status === "missing" || row.status === "unsure"
                ? "bg-amber-500/15 text-amber-600"
                : "bg-surface-hover text-text-secondary"
            }`}
          >
            {label}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      data-modal
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6"
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(e) => {
          e.preventDefault();
          confirm();
        }}
        className="w-full max-w-xl max-h-full flex flex-col bg-surface rounded-lg border border-border shadow-xl"
      >
        <div className="shrink-0 flex items-start gap-3 p-5 pb-3">
          <span className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary/15 text-primary">
            <Icon name="FileUp" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h3
              id={titleId}
              className="text-sm font-semibold text-text-primary leading-tight"
            >
              {t.documentImport.title}
            </h3>
            <p className="text-xs text-text-muted mt-1 truncate">
              {state.file.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            title={t.common.cancel}
            className="shrink-0 p-1 rounded text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        {state.phase !== "error" && (
          <label className="shrink-0 block px-5 pb-3">
            <span className="block text-[11px] font-semibold text-text-secondary mb-1">
              {t.documentImport.folderName}
            </span>
            <input
              ref={nameInput}
              value={name}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setTyped(e.target.value)}
              className="w-full px-2 py-1.5 text-sm bg-surface border border-border-secondary rounded text-text-primary focus:outline-none focus:border-primary"
            />
          </label>
        )}

        <div className="flex-1 min-h-0 flex flex-col border-t border-border">
          {state.phase === "loading" && (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
              <Icon
                name="Loader"
                size={20}
                className="animate-spin text-primary"
              />
              <p className="text-xs text-text-primary">
                {t.documentImport.reading}
              </p>
              <p className="text-[11px] text-text-muted">
                {t.documentImport.readingSlow}
              </p>
            </div>
          )}

          {state.phase === "error" && (
            <div className="flex items-start gap-2 px-5 py-6">
              <Icon
                name="TriangleAlert"
                size={16}
                className="shrink-0 text-danger"
              />
              <p className="text-xs text-text-primary leading-relaxed">
                {errorText[state.reason]}
              </p>
            </div>
          )}

          {result && rows.length === 0 && (
            <p className="px-5 py-6 text-xs text-text-muted text-center">
              {t.documentImport.nothingFound}
            </p>
          )}

          {result && rows.length > 0 && (
            <>
              <div className="shrink-0 flex items-center gap-3 px-5 py-2 text-[11px] text-text-secondary">
                {COUNTED.map((kind) => {
                  const count = rows.filter(
                    (row) => row.kind === kind && pickable(row),
                  ).length;
                  return count > 0 ? (
                    <span key={kind} className="flex items-center gap-1">
                      <Icon name={ROW_ICON[kind]} size={12} />
                      {count}
                    </span>
                  ) : null;
                })}
                {result.analysis.notes > 0 && (
                  <span className="text-text-muted">
                    {t.documentImport.notesSkipped(result.analysis.notes)}
                  </span>
                )}
                {choosable.length > 0 && (
                  <Checkbox
                    className="ml-auto"
                    checked={allChosen}
                    onChange={(on) =>
                      setPicked(
                        new Set(on ? choosable.map((row) => row.id) : []),
                      )
                    }
                    label={t.documentImport.selectAll}
                  />
                )}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-2 space-y-0.5">
                {rows.map(renderRow)}
              </div>
            </>
          )}
        </div>

        <div className="shrink-0 flex justify-end gap-2 px-5 py-4 border-t border-border">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
          >
            {t.common.cancel}
          </button>
          {state.phase !== "error" && (
            <button
              type="submit"
              disabled={entries.length === 0}
              className="px-4 py-1.5 text-xs font-semibold text-white rounded transition-colors bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:hover:bg-primary"
            >
              {t.documentImport.add(entries.length)}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
