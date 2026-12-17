"use client";

import WarningNotice from "./WarningNotice";
import { useI18n } from "../lib/i18n/context";
import type { Dict } from "../lib/i18n";
import type { SyncResult } from "../lib/cloudData";
import { dataFileNames } from "../lib/access";
import { BIBLE_LABELS } from "../lib/bibleData";
import { SONGBOOK_NAMES } from "../lib/songAdapter";

export function describeSyncIssues(result: SyncResult, t: Dict): string[] {
  const labels = {
    songbooks: SONGBOOK_NAMES,
    bibles: BIBLE_LABELS,
    sermons: t.common.sermonsLower,
  };
  const lines: string[] = [];
  if (result.stale.length > 0) {
    lines.push(
      t.dataSync.stale(dataFileNames(result.stale, labels).join(", ")),
    );
  }
  if (result.missing.length > 0) {
    lines.push(
      t.dataSync.missing(dataFileNames(result.missing, labels).join(", ")),
    );
  }
  return lines;
}

export default function DataSyncNotice({
  result,
  onDismiss,
}: {
  result: SyncResult;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const lines = describeSyncIssues(result, t);
  if (lines.length === 0) return null;

  return (
    <WarningNotice
      lines={lines}
      footnote={t.dataSync.retry}
      onDismiss={onDismiss}
    />
  );
}
