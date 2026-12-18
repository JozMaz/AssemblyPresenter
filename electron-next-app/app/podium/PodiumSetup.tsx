"use client";

import { useEffect, useState } from "react";
import AppLogo from "../components/AppLogo";
import Icon from "../components/Icon";
import { useI18n } from "../lib/i18n/context";
import type { PodiumFound, PodiumPairError } from "../lib/podium";

const SEARCH_EVERY_MS = 3000;

interface PodiumSetupProps {
  error: PodiumPairError | null;
  onPair: (where: string | { address: string; port: number }, name: string) => void;
}

export default function PodiumSetup({ error, onPair }: PodiumSetupProps) {
  const { t } = useI18n();
  const [found, setFound] = useState<PodiumFound[]>([]);
  const [searched, setSearched] = useState(false);
  const [manual, setManual] = useState("");

  useEffect(() => {
    let dropped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const search = async () => {
      const list = (await window.api?.podiumLinkFind?.()) ?? [];
      if (dropped) return;
      setFound(list);
      setSearched(true);
      timer = setTimeout(search, SEARCH_EVERY_MS);
    };
    void search();
    return () => {
      dropped = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const submitManual = () => {
    const text = manual.trim();
    if (text) onPair(text, text);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="max-w-xl mx-auto px-6 py-10">
        <div className="flex items-center gap-3 mb-8">
          <AppLogo className="w-10 h-10" />
          <h1 className="text-xl font-semibold text-text-primary">{t.podium.title}</h1>
        </div>

        <h2 className="text-sm font-semibold text-text-primary mb-3">{t.podium.found}</h2>
        <div className="space-y-2">
          {found.map((entry) => (
            <button
              key={entry.id}
              onClick={() => onPair({ address: entry.address, port: entry.port }, entry.name)}
              className="w-full flex items-center gap-3 px-4 py-4 rounded-xl border border-border bg-surface hover:bg-surface-hover active:scale-[0.99] transition text-left"
            >
              <Icon name="Monitor" size={22} className="text-primary shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-base font-semibold text-text-primary truncate">
                  {entry.name || entry.address}
                </span>
                <span className="block text-xs text-text-muted font-mono">
                  {entry.address}:{entry.port}
                </span>
              </span>
              <Icon name="ChevronRight" size={20} className="text-text-muted shrink-0" />
            </button>
          ))}
        </div>
        <div className="flex items-start gap-2 mt-3 text-xs text-text-muted leading-snug">
          {found.length === 0 && (
            <Icon name="Loader" size={14} className="animate-spin shrink-0 mt-px" />
          )}
          <span>
            {found.length === 0
              ? searched
                ? t.podium.noneFound
                : t.podium.searching
              : null}
          </span>
        </div>

        <h2 className="text-sm font-semibold text-text-primary mt-10 mb-3">{t.podium.manual}</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitManual();
          }}
        >
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder={t.podium.manualPlaceholder}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 min-w-0 h-12 px-3 rounded-lg border border-border bg-surface text-base text-text-primary font-mono"
          />
          <button
            type="submit"
            disabled={!manual.trim()}
            className="h-12 px-5 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-40"
          >
            {t.podium.connect}
          </button>
        </form>

        {error && error !== "cancelled" && (
          <p className="mt-6 flex items-start gap-2 text-sm text-danger">
            <Icon name="CircleAlert" size={16} className="shrink-0 mt-0.5" />
            {t.podium.pairErrors[error]}
          </p>
        )}
      </div>
    </div>
  );
}
