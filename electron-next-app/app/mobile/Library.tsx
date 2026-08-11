"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import { useI18n } from "../lib/i18n/context";
import { DISPLAY_GROUPS, type DisplayGroup } from "../lib/outputProfiles";
import type { RemoteAnswer, RemoteRow } from "../lib/remoteTypes";

interface Props {
  ask: (body: Record<string, unknown>) => Promise<RemoteAnswer | null>;
  onOpen: (ref: string, live: boolean) => void;
  group: DisplayGroup;
  onChangeGroup: (group: DisplayGroup) => void;
  stagedRef: string | null;
}

// The same wait the panels on the computer use.
const DEBOUNCE_MS = 120;

export default function MobileLibrary({
  ask,
  onOpen,
  group,
  onChangeGroup,
  stagedRef,
}: Props) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [exact, setExact] = useState(false);
  const [path, setPath] = useState("");
  const [answer, setAnswer] = useState<RemoteAnswer | null>(null);
  const [busy, setBusy] = useState(false);

  // Only the newest request may paint: on a slow index an earlier, longer
  // search can land after a later one and overwrite the right answer.
  const run = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    const wait = trimmed ? DEBOUNCE_MS : 0;
    const ticket = ++run.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      const result = await ask(
        trimmed
          ? { kind: "search", group, query: trimmed, exact }
          : { kind: "browse", group, path },
      );
      if (ticket !== run.current) return;
      setAnswer(result);
      setBusy(false);
    }, wait);
    return () => clearTimeout(timer);
  }, [ask, group, query, exact, path]);

  const rows = answer?.rows ?? [];
  const searching = query.trim().length > 0;

  const tap = (row: RemoteRow) => {
    if (row.openable) onOpen(row.ref, false);
    else setPath(row.ref);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="shrink-0 px-3 pt-2 pb-2 border-b border-border space-y-2">
        <div className="flex gap-1">
          {DISPLAY_GROUPS.map((value) => (
            <button
              key={value}
              onClick={() => {
                onChangeGroup(value);
                setPath("");
              }}
              className={`flex-1 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                group === value
                  ? "bg-primary text-white"
                  : "bg-surface-secondary text-text-muted"
              }`}
            >
              {t.displayGroups[value]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-surface-secondary">
            <Icon name="Search" size={14} className="shrink-0 text-text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.remote.searchIn(t.displayGroups[group])}
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="none"
              // Below 16px a phone browser zooms the page in on focus and
              // leaves it there, which throws the whole layout off centre.
              className="flex-1 min-w-0 bg-transparent text-[16px] text-text-primary placeholder-text-muted outline-none"
            />
            {query && (
              <button onClick={() => setQuery("")} className="shrink-0 p-1">
                <Icon name="X" size={13} className="text-text-muted" />
              </button>
            )}
          </div>
          <button
            onClick={() => setExact(!exact)}
            title={t.remote.exact}
            className={`shrink-0 w-9 h-9 rounded-lg text-[13px] font-bold ${
              exact
                ? "bg-primary text-white"
                : "bg-surface-secondary text-text-muted"
            }`}
          >
            &quot;&quot;
          </button>
        </div>

        {!searching && answer?.parent !== undefined && (
          <button
            onClick={() => setPath(answer.parent ?? "")}
            className="flex items-center gap-1 text-[12px] font-semibold text-primary"
          >
            <Icon name="ChevronLeft" size={14} />
            {answer.title || t.remote.back}
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {answer?.building && (
          <p className="mt-10 text-center text-xs text-text-muted">
            {t.remote.building}
          </p>
        )}
        {!answer?.building && rows.length === 0 && !busy && (
          <p className="mt-10 text-center text-xs text-text-muted">
            {searching ? t.remote.nothing : ""}
          </p>
        )}

        {/* Chapters and verses are numbers, so they read better as a grid the
            thumb can hit than as one row per line. */}
        {isNumberGrid(rows) ? (
          <div className="grid grid-cols-6 gap-1.5 p-3">
            {rows.map((row) => (
              <button
                key={row.ref}
                onClick={() => tap(row)}
                className={`h-11 rounded-lg text-[14px] font-semibold ${
                  row.ref === stagedRef
                    ? "bg-primary text-white"
                    : "bg-surface-secondary text-text-primary"
                }`}
              >
                {row.primary}
              </button>
            ))}
          </div>
        ) : (
          rows.map((row) => (
            <button
              key={row.ref}
              onClick={() => tap(row)}
              className={`w-full text-left px-3 py-2.5 border-b border-border-secondary flex gap-2.5 items-start ${
                row.ref === stagedRef ? "bg-primary/10" : ""
              }`}
            >
              {row.badge && (
                <span className="shrink-0 min-w-9 mt-0.5 text-[11px] font-mono tabular-nums text-text-muted">
                  {row.badge}
                </span>
              )}
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] text-text-primary truncate">
                  {row.primary}
                </span>
                {row.secondary && (
                  <span className="block text-[12px] text-text-muted line-clamp-2 leading-snug">
                    {row.secondary}
                  </span>
                )}
              </span>
              {!row.openable && (
                <Icon
                  name="ChevronRight"
                  size={15}
                  className="shrink-0 mt-1 text-text-muted"
                />
              )}
            </button>
          ))
        )}

        {answer?.truncated && (
          <p className="py-3 text-center text-[11px] text-text-muted">
            {t.common.showingFirst(rows.length)}
          </p>
        )}
      </div>
    </div>
  );
}

const isNumberGrid = (rows: RemoteRow[]) =>
  rows.length > 8 && rows.every((r) => /^\d+$/.test(r.primary));
