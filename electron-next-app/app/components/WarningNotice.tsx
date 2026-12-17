"use client";

import Icon from "./Icon";
import { useI18n } from "../lib/i18n/context";

export default function WarningNotice({
  lines,
  footnote,
  onDismiss,
}: {
  lines: string[];
  footnote: string;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className="flex items-start gap-3 max-w-xl px-4 py-2.5 rounded-lg bg-surface border border-amber-500/50 shadow-xl"
    >
      <Icon
        name="TriangleAlert"
        size={15}
        className="shrink-0 mt-px text-amber-500"
      />
      <div className="text-xs leading-snug text-text-secondary space-y-0.5">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p className="text-text-muted">{footnote}</p>
      </div>
      <button
        onClick={onDismiss}
        title={t.common.hide}
        aria-label={t.common.hide}
        className="shrink-0 w-6 h-6 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
      >
        <Icon name="X" size={12} />
      </button>
    </div>
  );
}
