"use client";

import { useEffect, useState } from "react";
import {
  applyUpdate,
  getLastManifest,
  type BootstrapProgress,
} from "../lib/cloudData";
import { getThemePref, setThemePref, type ThemePref } from "../lib/theme";
import { describeSyncIssues } from "./DataSyncNotice";
import type { SequenceMarks } from "../lib/hdmiHtml";
import { LS_KEYS } from "../lib/constants";
import { usePersistedState } from "../hooks/usePersistedState";
import { useAppUpdate } from "../hooks/useAppUpdate";
import {
  FOOTER_SOURCE_ORDER,
  footerFieldsFor,
  type FooterConfig,
  type FooterFields,
  type TranslationLabelConfig,
} from "../lib/footerConfig";
import { TRANSLATION_LABEL_DEFAULT } from "../lib/constants";
import {
  MAX_GROUP_LINES,
  MIN_GROUP_LINES,
  OUTPUT_KEYS,
  clampGroupLines,
  type GroupMode,
  type OutputConfig,
  type OutputPair,
  type OutputScope,
  type OutputSettings,
} from "../lib/outputConfig";
import {
  DEFAULT_OUTPUT_NAMES,
  MAX_OUTPUT_DELAY_MS,
  OUTPUT_IDS,
  OUTPUT_TYPE_LABELS,
  outputName,
  type OutputDef,
  type OutputId,
  type OutputMode,
  type OutputsConfig,
  type OutputType,
} from "../lib/outputs";
import { DEFAULT_MAX_LINES } from "../lib/slideSplit";
import { SONGBOOK_NAMES } from "../lib/songAdapter";
import type { ContentSelection, Identity } from "../lib/access";
import type { RemoteStatus, SongSource } from "../lib/types";
import { useI18n } from "../lib/i18n/context";
import type { Dict } from "../lib/i18n";
import AdminPanel from "./AdminPanel";
import type { DrawingOutput } from "../hooks/useDrawingOutput";
import Checkbox from "./Checkbox";
import ConfirmDialog from "./ConfirmDialog";
import Icon, { type IconName } from "./Icon";
import LanguageSwitch from "./LanguageSwitch";
import PodiumSettings from "./PodiumSettings";

const footerFields = (
  t: Dict,
): { key: keyof FooterFields; label: string }[] => [
  { key: "number", label: t.settings.footerNumber },
  { key: "title", label: t.settings.footerTitle },
  { key: "key", label: t.settings.footerKey },
];

const footerSourceLabels = (t: Dict): Record<SongSource, string> => ({
  custom: t.common.mySongs,
  newSong: SONGBOOK_NAMES.newSong,
  newSongPlGb: SONGBOOK_NAMES.newSongPlGb,
  pielgrzym: SONGBOOK_NAMES.pielgrzym,
  roboczy: SONGBOOK_NAMES.roboczy,
  children: SONGBOOK_NAMES.children,
});

const SONG_SCOPES: SongSource[] = FOOTER_SOURCE_ORDER;

export type SettingsTab = "outputs" | "songbooks" | "bible" | "messages" | "app";

const settingsTabs = (
  t: Dict,
): { id: SettingsTab; label: string; icon: IconName }[] => [
  { id: "outputs", label: t.settings.outputs, icon: "MonitorPlay" },
  { id: "songbooks", label: t.common.songbooks, icon: "Music" },
  { id: "bible", label: t.common.bible, icon: "BookOpen" },
  { id: "messages", label: t.common.sermons, icon: "Mic" },
  { id: "app", label: t.settings.tabApp, icon: "SlidersHorizontal" },
];

const CARD = "bg-surface-secondary/30 border border-border rounded-md p-4";

const cloneSettings = (settings: OutputSettings): OutputSettings => ({
  group: { ...settings.group },
  chrome: { ...settings.chrome },
});

const clonePair = (pair: OutputPair): OutputPair =>
  Object.fromEntries(
    OUTPUT_KEYS.map((key) => [key, cloneSettings(pair[key])]),
  ) as OutputPair;

type LinkGroup = "output" | "footer" | "label";

type LinkPrefs = Record<LinkGroup, boolean | null>;

const LINK_GROUPS: LinkGroup[] = ["output", "footer", "label"];

const readLinkPrefs = (raw: string | null): LinkPrefs => {
  if (raw === "true" || raw === "false") {
    const linked = raw === "true";
    return { output: linked, footer: linked, label: linked };
  }
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    const pick = (group: LinkGroup) =>
      typeof parsed?.[group] === "boolean" ? parsed[group] : null;
    return { output: pick("output"), footer: pick("footer"), label: pick("label") };
  } catch {
    return { output: null, footer: null, label: null };
  }
};

const sameForEverySongbook = (signature: (source: SongSource) => string) => {
  const first = signature(SONG_SCOPES[0]);
  return SONG_SCOPES.every((source) => signature(source) === first);
};

const groupChoices = (
  t: Dict,
): { kind: GroupMode["kind"]; label: string }[] => [
  { kind: "section", label: t.settings.groupWhole },
  { kind: "max", label: t.settings.groupMaxLines },
  { kind: "stored", label: t.settings.groupSaved },
];

const chromeLabels = (
  t: Dict,
): Record<OutputScope, { header: string; footer: string }> => {
  const song = {
    header: t.settings.chromeSongHeader,
    footer: t.settings.chromeSongFooter,
  };
  return {
    newSong: song,
    newSongPlGb: song,
    pielgrzym: song,
    roboczy: song,
    children: song,
    custom: song,
    bible: {
      header: t.settings.chromeBibleHeader,
      footer: t.settings.chromeBibleFooter,
    },
    messages: {
      header: t.settings.chromeMessageHeader,
      footer: t.settings.chromeMessageFooter,
    },
  };
};

const themeOptions = (
  t: Dict,
): { value: ThemePref; label: string; icon: IconName }[] => [
  { value: "dark", label: t.settings.themeDark, icon: "Moon" },
  { value: "light", label: t.settings.themeLight, icon: "Sun" },
  { value: "system", label: t.settings.themeSystem, icon: "Monitor" },
];

const formatDelay = (delayMs: number): string =>
  (delayMs / 1000).toFixed(1).replace(/\.0$/, "");

const cleanDelayInput = (raw: string): string => {
  const [whole, ...rest] = raw.replace(",", ".").replace(/[^\d.]/g, "").split(".");
  const head = whole.slice(0, 2);
  return rest.length ? `${head}.${rest.join("").slice(0, 1)}` : head;
};

const toDelayMs = (seconds: number): number =>
  Math.min(MAX_OUTPUT_DELAY_MS, Math.max(0, Math.round(seconds * 1000)));

const outputModeLabels = (t: Dict): Record<OutputMode, string> => ({
  fullscreen: t.outputModes.fullscreen,
  lowerThirds: t.outputModes.lowerThirds,
});

function LinesStepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  label?: string;
}) {
  return (
    <span className="flex items-center gap-1">
      {label && (
        <span className="min-w-14 text-[10px] text-text-muted">{label}</span>
      )}
      <button
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onChange(value - 1)}
        disabled={value <= MIN_GROUP_LINES}
        className="w-5 h-5 flex items-center justify-center rounded border border-border text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:opacity-40"
      >
        <Icon name="Minus" size={10} />
      </button>
      <span className="w-3 text-center text-[11px] font-semibold text-text-primary tabular-nums">
        {value}
      </span>
      <button
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onChange(value + 1)}
        disabled={value >= MAX_GROUP_LINES}
        className="w-5 h-5 flex items-center justify-center rounded border border-border text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:opacity-40"
      >
        <Icon name="Plus" size={10} />
      </button>
    </span>
  );
}

function OutputPanel({
  scope,
  label,
  settings,
  wholeOnly,
  onChange,
}: {
  scope: OutputScope;
  label: string;
  settings: OutputSettings;
  wholeOnly: boolean;
  onChange: (next: OutputSettings) => void;
}) {
  const { t } = useI18n();
  const GROUP_CHOICES = groupChoices(t);
  const CHROME_LABELS = chromeLabels(t);
  const { chrome } = settings;
  const group: GroupMode = wholeOnly ? { kind: "section" } : settings.group;
  const maxLines = group.kind === "max" ? group.lines : DEFAULT_MAX_LINES;
  const twoLanguageLines =
    group.kind === "max" ? group.twoLanguageLines : maxLines;
  const isSong = scope !== "bible" && scope !== "messages";
  const splitMatters = scope !== "messages";

  const setGroup = (kind: GroupMode["kind"]) =>
    onChange({
      ...settings,
      group:
        kind === "max"
          ? { kind, lines: maxLines, twoLanguageLines }
          : { kind },
    });

  const setLines = (lines: number, twoLanguage: number) =>
    onChange({
      ...settings,
      group: {
        kind: "max",
        lines: clampGroupLines(lines),
        twoLanguageLines: clampGroupLines(twoLanguage),
      },
    });

  const setChrome = (field: keyof typeof chrome, value: boolean) =>
    onChange({ ...settings, chrome: { ...chrome, [field]: value } });

  return (
    <div className="flex-1 min-w-0 rounded border border-border p-2.5">
      <div className="text-[11px] font-semibold text-text-primary mb-2">
        {label}
      </div>
      {splitMatters && (
        <div className="flex items-center gap-1 mb-2">
          {GROUP_CHOICES.map((choice) => (
            <button
              key={choice.kind}
              onClick={() => setGroup(choice.kind)}
              disabled={wholeOnly}
              className={`px-2 py-0.5 text-[10px] font-semibold rounded border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                group.kind === choice.kind
                  ? "bg-primary border-primary text-white"
                  : "bg-surface-secondary border-border text-text-secondary hover:text-text-primary"
              }`}
            >
              {choice.label}
            </button>
          ))}
          {group.kind === "max" && !isSong && (
            <span className="ml-0.5">
              <LinesStepper
                value={maxLines}
                onChange={(lines) => setLines(lines, lines)}
              />
            </span>
          )}
        </div>
      )}
      {wholeOnly && (
        <p className="text-[10px] text-text-muted mb-2 leading-snug">
          {t.settings.songPartsOff}
        </p>
      )}
      {splitMatters && group.kind === "max" && isSong && (
        <div
          className="space-y-1 mb-2"
          title={t.settings.maxLinesPerLanguageHint}
        >
          <LinesStepper
            label={t.settings.oneLanguage}
            value={maxLines}
            onChange={(lines) => setLines(lines, twoLanguageLines)}
          />
          <LinesStepper
            label={t.settings.twoLanguages}
            value={twoLanguageLines}
            onChange={(lines) => setLines(maxLines, lines)}
          />
        </div>
      )}
      <div className="space-y-1">
        <Checkbox
          checked={chrome.header}
          onChange={(checked) => setChrome("header", checked)}
          label={CHROME_LABELS[scope].header}
        />
        {isSong && (
          <Checkbox
            checked={chrome.sequence}
            onChange={(checked) => setChrome("sequence", checked)}
            label={t.settings.chromeSequence}
          />
        )}
        <Checkbox
          checked={chrome.footer}
          onChange={(checked) => setChrome("footer", checked)}
          label={CHROME_LABELS[scope].footer}
        />
        {isSong && (
          <Checkbox
            checked={chrome.secondary}
            onChange={(checked) => setChrome("secondary", checked)}
            label={t.settings.chromeSecondary}
          />
        )}
        {scope === "bible" && (chrome.header || chrome.footer) && (
          <Checkbox
            checked={chrome.swapLabels}
            onChange={(checked) => setChrome("swapLabels", checked)}
            label={t.settings.chromeSwapLabels}
            hint={t.settings.chromeSwapLabelsHint}
          />
        )}
      </div>
    </div>
  );
}

function OutputsSection({
  outputs,
  onChange,
}: {
  outputs: OutputsConfig;
  onChange: (next: OutputsConfig) => void;
}) {
  const { t } = useI18n();
  const OUTPUT_MODE_LABELS = outputModeLabels(t);
  const [delayDrafts, setDelayDrafts] = useState<Partial<Record<OutputId, string>>>(
    {},
  );
  const patch = (id: OutputId, changes: Partial<OutputDef>) =>
    onChange({ ...outputs, [id]: { ...outputs[id], ...changes } });

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {OUTPUT_IDS.map((id) => {
        const def = outputs[id];
        const only =
          def.enabled && !OUTPUT_IDS.some((o) => o !== id && outputs[o].enabled);
        return (
          <div
            key={id}
            className={`flex-1 min-w-0 rounded border p-2.5 transition-colors ${
              def.enabled ? "border-border" : "border-border/40 opacity-60"
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              <input
                type="text"
                value={def.name}
                placeholder={DEFAULT_OUTPUT_NAMES[id]}
                onChange={(e) => patch(id, { name: e.target.value })}
                className="flex-1 min-w-0 px-2 py-1 text-[11px] font-semibold border border-border-secondary rounded bg-surface text-text-primary placeholder-text-muted focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => patch(id, { enabled: !def.enabled })}
                disabled={only}
                title={
                  only
                    ? t.settings.keepOneOutputOn
                    : def.enabled
                      ? t.settings.turnOutputOff
                      : t.settings.turnOutputOn
                }
                className={`px-2 py-1 text-[10px] font-semibold rounded border transition-colors disabled:opacity-40 ${
                  def.enabled
                    ? "bg-primary border-primary text-white"
                    : "bg-surface-secondary border-border text-text-secondary"
                }`}
              >
                {def.enabled ? t.settings.on : t.settings.off}
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-[10px] text-text-muted">
                  {t.settings.sentBy}
                </span>
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-surface-secondary">
                  {(["hdmi", "ip"] as OutputType[]).map((type) => (
                    <button
                      key={type}
                      onClick={() => patch(id, { type })}
                      title={
                        type === "hdmi" ? t.settings.hdmiHint : t.settings.ipHint
                      }
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded transition-colors ${
                        def.type === type
                          ? "bg-primary text-white"
                          : "text-text-muted hover:bg-surface-hover hover:text-text-primary"
                      }`}
                    >
                      {OUTPUT_TYPE_LABELS[type]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-[10px] text-text-muted">
                  {t.settings.shows}
                </span>
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-surface-secondary">
                  {(["fullscreen", "lowerThirds"] as OutputMode[]).map(
                    (mode) => (
                      <button
                        key={mode}
                        onClick={() => patch(id, { mode })}
                        title={
                          mode === "fullscreen"
                            ? t.settings.fullscreenHint
                            : t.settings.lowerThirdsHint
                        }
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded transition-colors ${
                          def.mode === mode
                            ? "bg-primary text-white"
                            : "text-text-muted hover:bg-surface-hover hover:text-text-primary"
                        }`}
                      >
                        {OUTPUT_MODE_LABELS[mode]}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="shrink-0 text-[10px] text-text-muted">
                  {t.settings.delay}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={delayDrafts[id] ?? formatDelay(def.delayMs)}
                  onChange={(e) => {
                    const text = cleanDelayInput(e.target.value);
                    setDelayDrafts((prev) => ({ ...prev, [id]: text }));
                    const seconds = Number(text);
                    if (text !== "" && Number.isFinite(seconds)) {
                      patch(id, { delayMs: toDelayMs(seconds) });
                    }
                  }}
                  onBlur={() => {
                    const text = delayDrafts[id];
                    if (text !== undefined && (text === "" || text === ".")) {
                      patch(id, { delayMs: 0 });
                    }
                    setDelayDrafts((prev) => {
                      const next = { ...prev };
                      delete next[id];
                      return next;
                    });
                  }}
                  className="w-16 px-1.5 py-0.5 text-[11px] text-right border border-border-secondary rounded bg-surface text-text-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <span className="text-[10px] text-text-muted">
                  {t.settings.delayUnit}
                </span>
                {def.delayMs === 0 && (
                  <span className="text-[10px] text-text-muted">
                    ({t.settings.delayOff})
                  </span>
                )}
              </div>

              {def.delayMs > 0 && (
                <div className="pl-1">
                  <Checkbox
                    checked={def.delayPreview}
                    onChange={(checked) => patch(id, { delayPreview: checked })}
                    label={t.settings.delayPreview}
                    hint={t.settings.delayPreviewHint}
                  />
                </div>
              )}

              <Checkbox
                checked={def.graphics}
                onChange={(checked) => patch(id, { graphics: checked })}
                label={t.settings.graphicsOutput}
                hint={t.settings.graphicsOutputHint}
              />
            </div>

            <p className="mt-2 text-[10px] text-text-muted leading-snug">
              {def.mode === "lowerThirds" && def.type !== "ip" ? (
                <>
                  {t.settings.hdmiNoAlphaBefore}
                  <span className="text-text-secondary font-semibold">
                    {t.settings.hdmiNoAlphaBold}
                  </span>
                  {t.settings.hdmiNoAlphaAfter}
                </>
              ) : def.mode === "lowerThirds" ? (
                t.settings.lowerThirdsNote
              ) : (
                t.settings.fullscreenNote
              )}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function DrawingOutputCard({ output }: { output: DrawingOutput }) {
  const { t } = useI18n();
  const { enabled, status, setEnabled } = output;
  const [copied, setCopied] = useState("");
  const copy = (url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopied(url);
    setTimeout(() => setCopied(""), 1500);
  };

  return (
    <div data-drawing-output className="mt-2 rounded border border-border p-2.5">
      <Checkbox
        checked={enabled}
        onChange={setEnabled}
        label={t.settings.drawingOutput}
      />
      <p className="mt-1 text-[11px] text-text-muted leading-snug">
        {t.settings.drawingOutputHint}
      </p>
      {enabled && status?.running && (
        <ul className="mt-2 space-y-1">
          {status.addresses.map(({ address, name }) => {
            const url = `http://${address}:${status.port}`;
            return (
              <li key={address} className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-text-primary">{url}</span>
                <span className="flex-1 truncate text-[10px] text-text-muted">{name}</span>
                <button
                  onClick={() => copy(url)}
                  className="shrink-0 px-2 py-0.5 text-[10px] font-semibold border border-border rounded text-text-secondary hover:bg-surface-hover transition-colors"
                >
                  {copied === url ? t.common.copied : t.common.copy}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {enabled && status?.error && (
        <p className="mt-2 text-[11px] text-danger">
          {status.error.startsWith("EADDRINUSE:")
            ? t.outputPreview.portBusy(status.error.slice("EADDRINUSE:".length))
            : t.outputPreview.couldNotStart(status.error)}
        </p>
      )}
    </div>
  );
}

function ScopePanels({
  scope,
  targets,
  outputs,
  outputConfig,
  wholeOnly,
  onChange,
}: {
  scope: OutputScope;
  targets: OutputScope[];
  outputs: OutputsConfig;
  outputConfig: OutputConfig;
  wholeOnly: boolean;
  onChange: (config: OutputConfig) => void;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {OUTPUT_KEYS.filter((output) => outputs[output].enabled).map((output) => (
        <OutputPanel
          key={output}
          scope={scope}
          label={outputName(outputs[output], output)}
          settings={outputConfig[scope][output]}
          wholeOnly={wholeOnly}
          onChange={(next) => {
            const config = { ...outputConfig };
            for (const target of targets) {
              config[target] = {
                ...config[target],
                [output]: cloneSettings(next),
              };
            }
            onChange(config);
          }}
        />
      ))}
    </div>
  );
}

function CardTitle({
  title,
  aside,
}: {
  title: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 mb-1">
      <label className="text-xs font-semibold text-text-primary">{title}</label>
      {aside}
    </div>
  );
}

function ContentCard({
  scope,
  targets,
  outputs,
  outputConfig,
  wholeOnly = false,
  onChange,
  title,
  aside,
}: {
  scope: OutputScope;
  targets: OutputScope[];
  outputs: OutputsConfig;
  outputConfig: OutputConfig;
  wholeOnly?: boolean;
  onChange: (config: OutputConfig) => void;
  title?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  const { t } = useI18n();
  const group =
    scope === "bible" ? "bible" : scope === "messages" ? "messages" : "songs";
  return (
    <div className={CARD}>
      <CardTitle title={title ?? t.settings.whatGoesOnOutputs} aside={aside} />
      <p className="text-[11px] text-text-muted mb-1 leading-snug">
        {t.settings.whatGoesOnOutputsHint}
        {scope !== "messages" && ` ${t.settings.groupHint}`}
      </p>
      <p className="text-[11px] text-text-muted mb-2 leading-snug">
        {t.settings.displayInPreview(t.displayGroups[group])}
      </p>
      <ScopePanels
        scope={scope}
        targets={targets}
        outputs={outputs}
        outputConfig={outputConfig}
        wholeOnly={wholeOnly}
        onChange={onChange}
      />
    </div>
  );
}

function SongbooksTab({
  songbook,
  onChangeSongbook,
  outputs,
  outputConfig,
  onChangeOutputConfig,
  songParts,
  onChangeSongParts,
  songFooter,
  onChangeSongFooter,
  translationLabels,
  onChangeTranslationLabels,
  dividerWidth,
  onChangeDividerWidth,
  sequenceMarks,
  onChangeSequenceMarks,
}: {
  songbook: SongSource;
  onChangeSongbook: (songbook: SongSource) => void;
  outputs: OutputsConfig;
  outputConfig: OutputConfig;
  onChangeOutputConfig: (config: OutputConfig) => void;
  songParts: boolean;
  onChangeSongParts: (enabled: boolean) => void;
  songFooter: FooterConfig;
  onChangeSongFooter: (config: FooterConfig) => void;
  translationLabels: TranslationLabelConfig;
  onChangeTranslationLabels: (config: TranslationLabelConfig) => void;
  dividerWidth: number;
  onChangeDividerWidth: (value: number) => void;
  sequenceMarks: SequenceMarks;
  onChangeSequenceMarks: (marks: SequenceMarks) => void;
}) {
  const { t } = useI18n();
  const FOOTER_FIELDS = footerFields(t);
  const SONGBOOK_LABELS = footerSourceLabels(t);
  const [linkPrefs, setLinkPrefs] = usePersistedState<LinkPrefs>(
    LS_KEYS.songbooksLinked,
    { output: null, footer: null, label: null },
    readLinkPrefs,
  );
  const fields = footerFieldsFor(songbook, songFooter);
  const sameByDefault =
    sameForEverySongbook((s) => JSON.stringify(outputConfig[s])) &&
    sameForEverySongbook((s) => translationLabels[s]?.trim() ?? "");

  const shared = LINK_GROUPS.every(
    (group) => linkPrefs[group] ?? sameByDefault,
  );
  const targetsFor = () => (shared ? SONG_SCOPES : [songbook]);

  const setShared = (next: boolean) => {
    setLinkPrefs({ output: next, footer: next, label: next });
    if (!next) return;
    const config = { ...outputConfig };
    const footer = { ...songFooter };
    const labels = { ...translationLabels };
    for (const source of SONG_SCOPES) {
      config[source] = clonePair(outputConfig[songbook]);
      footer[source] = { ...fields };
      labels[source] = translationLabels[songbook] ?? "";
    }
    onChangeOutputConfig(config);
    onChangeSongFooter(footer);
    onChangeTranslationLabels(labels);
  };

  const cardTitle = (title: string) =>
    shared ? (
      title
    ) : (
      <>
        {title}
        <span className="font-normal text-primary">
          {" "}
          · {SONGBOOK_LABELS[songbook]}
        </span>
      </>
    );

  const setFooterField = (key: keyof FooterFields, checked: boolean) => {
    const footer = { ...songFooter };
    for (const source of targetsFor())
      footer[source] = { ...fields, [key]: checked };
    onChangeSongFooter(footer);
  };

  const setTranslationLabel = (value: string) => {
    const labels = { ...translationLabels };
    for (const source of targetsFor()) labels[source] = value;
    onChangeTranslationLabels(labels);
  };

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <Checkbox
          checked={songParts}
          onChange={onChangeSongParts}
          label={t.settings.songParts}
          hint={t.settings.songPartsHint}
        />
      </div>

      <div className={CARD}>
        <Checkbox
          checked={shared}
          onChange={setShared}
          label={t.settings.sharedForAll}
          hint={t.settings.sharedForAllHint}
        />
        {!shared && (
          <p className="text-[11px] text-text-muted leading-snug mt-2">
            {t.settings.songbookPickerHint}
          </p>
        )}
        {!shared && (
          <div className="flex flex-wrap items-center gap-1 mt-2">
            {SONG_SCOPES.map((source) => (
              <button
                key={source}
                onClick={() => onChangeSongbook(source)}
                className={`px-2 py-0.5 text-[10px] font-semibold rounded border transition-colors ${
                  songbook === source
                    ? "bg-primary border-primary text-white hover:bg-primary-hover"
                    : "bg-surface-secondary border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                }`}
              >
                {SONGBOOK_LABELS[source]}
              </button>
            ))}
          </div>
        )}
      </div>

      <ContentCard
        scope={songbook}
        targets={targetsFor()}
        outputs={outputs}
        outputConfig={outputConfig}
        wholeOnly={!songParts}
        onChange={onChangeOutputConfig}
        title={cardTitle(t.settings.whatGoesOnOutputs)}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
          <div className={CARD}>
            <CardTitle
              title={cardTitle(t.settings.songFooter)}
            />
            <p className="text-[11px] text-text-muted mb-2 leading-snug">
              {t.settings.songFooterHint}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {FOOTER_FIELDS.map((f) => (
                <Checkbox
                  key={f.key}
                  checked={fields[f.key]}
                  onChange={(checked) => setFooterField(f.key, checked)}
                  label={f.label}
                />
              ))}
            </div>
          </div>

          <div className={CARD}>
            <label className="block text-xs font-semibold text-text-primary mb-1">
              {t.settings.sequenceMarks}
            </label>
            <p className="text-[11px] text-text-muted mb-2 leading-snug">
              {t.settings.sequenceMarksHint}
            </p>
            <div className="space-y-1">
              <Checkbox
                checked={sequenceMarks.current}
                onChange={(current) =>
                  onChangeSequenceMarks({ ...sequenceMarks, current })
                }
                label={t.settings.sequenceMarkCurrent}
              />
              <Checkbox
                checked={sequenceMarks.sung}
                onChange={(sung) =>
                  onChangeSequenceMarks({ ...sequenceMarks, sung })
                }
                label={t.settings.sequenceMarkSung}
              />
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <div className={CARD}>
            <CardTitle
              title={cardTitle(t.settings.translationLabel)}
            />
            <p className="text-[11px] text-text-muted mb-2 leading-snug">
              {t.settings.translationLabelHint}
            </p>
            <input
              type="text"
              value={translationLabels[songbook] ?? ""}
              onChange={(e) => setTranslationLabel(e.target.value)}
              placeholder={t.settings.translationLabelAuto(
                TRANSLATION_LABEL_DEFAULT,
              )}
              className="w-full px-2 py-1 text-[11px] border border-border-secondary rounded hover:border-primary/60 transition-colors focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted"
            />
          </div>

          <div className={CARD}>
            <label className="block text-xs font-semibold text-text-primary mb-1">
              {t.settings.divider}
            </label>
            <p className="text-[11px] text-text-muted mb-2 leading-snug">
              {t.settings.dividerHint}
            </p>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={8}
                step={1}
                value={dividerWidth}
                onChange={(e) => onChangeDividerWidth(Number(e.target.value))}
                className="flex-1 min-w-0 h-3 appearance-none bg-transparent cursor-pointer outline-none [&::-webkit-slider-runnable-track]:h-0.75 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-border-secondary [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:-mt-[4.5px] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary"
              />
              <span className="w-8 shrink-0 text-right text-[11px] font-mono tabular-nums text-text-secondary">
                {dividerWidth}px
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  outputs: OutputsConfig;
  onChangeOutputs: (outputs: OutputsConfig) => void;
  outputConfig: OutputConfig;
  onChangeOutputConfig: (config: OutputConfig) => void;
  songParts: boolean;
  onChangeSongParts: (enabled: boolean) => void;
  songFooter: FooterConfig;
  onChangeSongFooter: (config: FooterConfig) => void;
  translationLabels: TranslationLabelConfig;
  onChangeTranslationLabels: (config: TranslationLabelConfig) => void;
  dividerWidth: number;
  onChangeDividerWidth: (value: number) => void;
  sequenceMarks: SequenceMarks;
  onChangeSequenceMarks: (marks: SequenceMarks) => void;
  remoteEnabled: boolean;
  onChangeRemoteEnabled: (enabled: boolean) => void;
  remoteStatus: RemoteStatus | null;
  drawingOutput: DrawingOutput;
  initialTab?: SettingsTab;
  identity: Identity | null;
  onOpenContentPicker: () => void;
  selection: ContentSelection;
  selectionSummary: string;
}

export default function SettingsModal({
  open,
  onClose,
  outputs,
  onChangeOutputs,
  outputConfig,
  onChangeOutputConfig,
  songParts,
  onChangeSongParts,
  songFooter,
  onChangeSongFooter,
  translationLabels,
  onChangeTranslationLabels,
  dividerWidth,
  onChangeDividerWidth,
  sequenceMarks,
  onChangeSequenceMarks,
  remoteEnabled,
  onChangeRemoteEnabled,
  remoteStatus,
  drawingOutput,
  initialTab,
  identity,
  onOpenContentPicker,
  selection,
  selectionSummary,
}: SettingsModalProps) {
  const { t } = useI18n();
  const THEME_OPTIONS = themeOptions(t);
  const TABS = settingsTabs(t);
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? "outputs");
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open && initialTab) setTab(initialTab);
  }
  const [songbook, setSongbook] = useState<SongSource>(SONG_SCOPES[0]);
  const [token, setToken] = useState("");
  const [savedToken, setSavedToken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemePref>("dark");
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const update = useAppUpdate();
  const [adminView, setAdminView] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const wipeLocalData = async () => {
    await window.api?.dataClearLocal();
    localStorage.removeItem(LS_KEYS.contentSelection);
    localStorage.removeItem(LS_KEYS.seenCatalog);
    window.location.reload();
  };

  const signOut = async () => {
    await window.api?.setWriteToken("");
    localStorage.removeItem(LS_KEYS.identity);
    localStorage.removeItem(LS_KEYS.contentSelection);
    localStorage.removeItem(LS_KEYS.seenCatalog);
    window.location.reload();
  };

  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);

  const runExport = async (categories: string[]) => {
    if (!window.api?.exportData) return;
    setExporting(true);
    setExportMsg(null);
    setExportFailed(false);
    try {
      const customSongs = categories.includes("songs")
        ? (localStorage.getItem(LS_KEYS.customSongs) ?? undefined)
        : undefined;
      const r = await window.api.exportData(categories, customSongs);
      if (r?.canceled) return;
      setExportFailed(!r?.ok);
      setExportMsg(
        r?.ok
          ? t.settings.exported(r.files ?? 0, r.path ?? "")
          : (r?.error ?? t.settings.exportFailed),
      );
    } catch (err) {
      setExportFailed(true);
      setExportMsg(String((err as Error)?.message || err));
    } finally {
      setExporting(false);
    }
  };

  const [syncBusy, setSyncBusy] = useState(false);
  const [syncProgress, setSyncProgress] = useState<BootstrapProgress | null>(
    null,
  );
  const [localVersion, setLocalVersion] = useState<string | null>(null);
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSavedMsg(null);
    setSyncProgress(null);
    setExportMsg(null);
    setExportFailed(false);
    setTheme(getThemePref());
    setAdminView(false);
    (async () => {
      const v = await window.api?.getAppVersion?.();
      setAppVersion(v ?? null);
      const t = await window.api?.getWriteToken?.();
      setSavedToken(t ?? null);
      setToken(t ?? "");

      const local = getLastManifest();
      setLocalVersion(local?.version ?? null);

      const raw = await window.api?.dataFetchManifest?.();
      if (raw) {
        try {
          const remote = JSON.parse(raw);
          setRemoteVersion(remote?.version ?? null);
        } catch {
          setRemoteVersion(null);
        }
      }
    })();
  }, [open]);

  const handleSave = async () => {
    if (!window.api?.setWriteToken) return;
    setSaving(true);
    const ok = await window.api.setWriteToken(token.trim());
    setSaving(false);
    if (ok) {
      setSavedToken(token.trim() || null);
      setSavedMsg(t.settings.tokenSavedMsg);
    } else {
      setSavedMsg(t.settings.tokenSaveFailed);
    }
  };

  const handleClear = async () => {
    if (!window.api?.setWriteToken) return;
    await window.api.setWriteToken("");
    setSavedToken(null);
    setToken("");
    setSavedMsg(t.settings.tokenCleared);
  };

  const handleSync = async (forceAll: boolean) => {
    setSyncBusy(true);
    setSyncProgress({ phase: "init", ratio: 0 });
    try {
      const result = await applyUpdate((p) => setSyncProgress(p), {
        forceAll,
        selection,
      });
      const local = getLastManifest();
      setLocalVersion(local?.version ?? null);
      const issues = describeSyncIssues(result, t);
      if (issues.length > 0) {
        setSyncProgress({
          phase: "error",
          ratio: 0,
          message: [...issues, t.dataSync.retryLater].join(" "),
        });
        return;
      }
      setSyncProgress({
        phase: "done",
        ratio: 1,
        message: t.settings.dataUpdated,
      });
      setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch (err) {
      setSyncProgress({
        phase: "error",
        ratio: 0,
        message: (err as Error)?.message || t.settings.syncFailed,
      });
    } finally {
      setSyncBusy(false);
    }
  };

  if (!open) return null;

  const updateAvailable =
    remoteVersion !== null &&
    localVersion !== null &&
    remoteVersion !== localVersion;

  const card = CARD;

  return (
    <div
      data-modal
      className="fixed inset-0 z-40 bg-black/60 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <ConfirmDialog
        open={confirmWipe}
        title={t.settings.confirmWipeTitle}
        message={t.settings.confirmWipeMessage}
        confirmLabel={t.settings.confirmWipeButton}
        icon="Trash2"
        onConfirm={() => void wipeLocalData()}
        onCancel={() => setConfirmWipe(false)}
      />
      <ConfirmDialog
        open={confirmSignOut}
        title={t.settings.confirmSignOutTitle}
        message={t.settings.confirmSignOutMessage}
        confirmLabel={t.settings.confirmSignOutButton}
        icon="LogOut"
        onConfirm={() => void signOut()}
        onCancel={() => setConfirmSignOut(false)}
      />
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl h-[85vh] flex flex-col bg-surface rounded-lg border border-border shadow-xl"
      >
        <div className="shrink-0 flex items-center gap-2 px-6 pt-5 pb-3">
          {adminView && (
            <button
              onClick={() => setAdminView(false)}
              title={t.settings.backToSettings}
              className="w-7 h-7 flex items-center justify-center rounded border border-border-secondary text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              <Icon name="ChevronLeft" size={13} />
            </button>
          )}
          <h2 className="flex-1 text-lg font-semibold text-text-primary">
            {adminView ? t.settings.admin : t.settings.title}
          </h2>
          {identity?.role === "admin" && !adminView && (
            <button
              onClick={() => setAdminView(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border border-border-secondary text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              <Icon name="ShieldCheck" size={13} />
              {t.settings.admin}
            </button>
          )}
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        {!adminView && (
          <div
            role="tablist"
            className="shrink-0 flex flex-wrap items-center gap-1 px-6 pb-3 border-b border-border"
          >
            {TABS.map((entry) => (
              <button
                key={entry.id}
                role="tab"
                aria-selected={tab === entry.id}
                onClick={() => setTab(entry.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                  tab === entry.id
                    ? "bg-primary text-white hover:bg-primary-hover"
                    : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                }`}
              >
                <Icon name={entry.icon} size={13} />
                {entry.label}
              </button>
            ))}
          </div>
        )}

        {adminView && <AdminPanel />}

        <div
          className={`flex-1 overflow-y-auto px-6 pt-4 pb-5 ${adminView ? "hidden" : ""}`}
        >
          {tab === "outputs" && (
            <div className={card}>
              <label className="block text-xs font-semibold text-text-primary mb-1">
                {t.settings.outputs}
              </label>
              <p className="text-[11px] text-text-muted mb-2 leading-snug">
                {t.settings.outputsHint}
              </p>
              <p className="text-[11px] text-text-muted mb-2 leading-snug">
                {t.settings.delayHint}
              </p>
              <OutputsSection outputs={outputs} onChange={onChangeOutputs} />
              <DrawingOutputCard output={drawingOutput} />
            </div>
          )}

          {tab === "songbooks" && (
            <SongbooksTab
              songbook={songbook}
              onChangeSongbook={setSongbook}
              outputs={outputs}
              outputConfig={outputConfig}
              onChangeOutputConfig={onChangeOutputConfig}
              songParts={songParts}
              onChangeSongParts={onChangeSongParts}
              songFooter={songFooter}
              onChangeSongFooter={onChangeSongFooter}
              translationLabels={translationLabels}
              onChangeTranslationLabels={onChangeTranslationLabels}
              dividerWidth={dividerWidth}
              onChangeDividerWidth={onChangeDividerWidth}
              sequenceMarks={sequenceMarks}
              onChangeSequenceMarks={onChangeSequenceMarks}
            />
          )}

          {(tab === "bible" || tab === "messages") && (
            <ContentCard
              scope={tab}
              targets={[tab]}
              outputs={outputs}
              outputConfig={outputConfig}
              onChange={onChangeOutputConfig}
            />
          )}

          {tab === "app" && (
            <>
              <div className={`${card} mb-4`}>
                <label className="block text-xs font-semibold text-text-primary mb-1">
                  {t.appUpdate.title}
                  {appVersion && (
                    <span className="ml-1.5 font-normal text-text-muted">
                      v{appVersion}
                    </span>
                  )}
                </label>
                <p className="text-[11px] text-text-muted mb-2 leading-snug">
                  {t.appUpdate.hint}
                </p>
                {update.state?.status === "unsupported" ? (
                  <div className="text-[11px] text-text-muted">
                    {t.appUpdate.unsupported}
                  </div>
                ) : update.state?.status === "ready" ? (
                  <button
                    onClick={update.install}
                    title={t.appUpdate.installHint}
                    className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:opacity-90 transition-opacity"
                  >
                    <Icon name="Download" size={12} />
                    {t.appUpdate.install(update.state.version ?? "")}
                  </button>
                ) : (
                  <button
                    onClick={update.check}
                    disabled={
                      update.state?.status === "checking" ||
                      update.state?.status === "downloading"
                    }
                    className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-surface-secondary border border-border text-text-primary rounded hover:bg-surface-hover transition-colors disabled:opacity-50"
                  >
                    <Icon
                      name={
                        update.state?.status === "checking"
                          ? "Loader"
                          : "RefreshCw"
                      }
                      size={12}
                      className={
                        update.state?.status === "checking"
                          ? "animate-spin"
                          : undefined
                      }
                    />
                    {update.state?.status === "checking"
                      ? t.appUpdate.checking
                      : t.appUpdate.check}
                  </button>
                )}
                {update.state?.status === "latest" && (
                  <div className="text-[11px] text-success mt-2">
                    {t.appUpdate.latest}
                  </div>
                )}
                {update.state?.status === "downloading" && (
                  <div className="text-[11px] text-text-muted mt-2">
                    {t.appUpdate.downloading(
                      update.state.version ?? "",
                      update.state.percent ?? 0,
                    )}
                  </div>
                )}
                {update.state?.status === "ready" && (
                  <div className="text-[11px] text-success mt-2">
                    {t.appUpdate.ready(update.state.version ?? "")}
                  </div>
                )}
                {update.state?.status === "error" && (
                  <div className="text-[11px] text-danger mt-2 break-all">
                    {t.appUpdate.failed} {update.state.error}
                  </div>
                )}
              </div>

              <div className={`${card} mb-4`}>
                <label className="block text-xs font-semibold text-text-primary mb-1">
                  {t.remote.title}
                </label>
                <p className="text-[11px] text-text-muted mb-2 leading-snug">
                  {t.remote.hint}
                </p>
                <Checkbox
                  checked={remoteEnabled}
                  onChange={onChangeRemoteEnabled}
                  label={t.remote.title}
                />
                {remoteEnabled && remoteStatus?.running && (
                  <div className="mt-2 space-y-1">
                    {remoteStatus.addresses.map((entry) => (
                      <div
                        key={entry.address}
                        className="flex items-baseline gap-2"
                      >
                        <span className="text-[10px] text-text-muted w-20 shrink-0 truncate">
                          {entry.name}
                        </span>
                        <code className="flex-1 min-w-0 break-all select-all text-xs font-mono text-text-primary">
                          http://{entry.address}:{remoteStatus.port}
                          {remoteStatus.path}
                        </code>
                      </div>
                    ))}
                    {remoteStatus.addresses.length === 0 && (
                      <p className="text-[11px] text-danger">
                        {t.outputPreview.noNetworkAddress}
                      </p>
                    )}
                    <p className="text-[10px] text-text-muted">
                      {t.remote.connected(remoteStatus.clients)}
                    </p>
                  </div>
                )}
                {remoteEnabled && remoteStatus?.error && (
                  <p className="mt-2 text-[11px] text-danger">
                    {t.outputPreview.couldNotStart(remoteStatus.error)}
                  </p>
                )}
              </div>
              <PodiumSettings open={open && tab === "app"} card={card} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="space-y-4">
                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-2">
                      {t.settings.appearance}
                    </label>
                    <div className="flex items-center gap-1.5">
                      {THEME_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => {
                            setThemePref(opt.value);
                            setTheme(opt.value);
                          }}
                          title={opt.label}
                          aria-label={opt.label}
                          aria-pressed={theme === opt.value}
                          className={`w-8 h-7 flex items-center justify-center rounded border transition-colors ${
                            theme === opt.value
                              ? "bg-primary border-primary text-white"
                              : "bg-surface-secondary border-border text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          <Icon name={opt.icon} size={14} />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-2">
                      {t.settings.language}
                    </label>
                    <LanguageSwitch />
                  </div>

                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      {t.settings.access}
                    </label>
                    <p className="text-[11px] text-text-muted mb-2 leading-snug">
                      {identity
                        ? t.settings.signedInAs(
                            identity.name,
                            identity.role === "admin",
                          )
                        : t.settings.notSignedIn}
                    </p>
                    <button
                      onClick={() => setConfirmSignOut(true)}
                      className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded border border-border text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                    >
                      <Icon name="LogOut" size={13} />
                      {t.settings.forgetToken}
                    </button>
                  </div>

                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      {t.settings.writeToken}
                    </label>
                    <p className="text-[11px] text-text-muted mb-2 leading-snug">
                      {t.settings.writeTokenHint}
                    </p>
                    <input
                      type="password"
                      placeholder={
                        savedToken
                          ? t.settings.tokenSaved
                          : t.settings.tokenPlaceholder
                      }
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-border-secondary rounded hover:border-primary/60 transition-colors focus:outline-none focus:ring-1 focus:ring-primary bg-surface text-text-primary placeholder-text-muted font-mono"
                    />
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        onClick={handleSave}
                        disabled={saving}
                        className="px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover transition-colors disabled:opacity-50"
                      >
                        {saving ? t.common.saving : t.common.save}
                      </button>
                      {savedToken && (
                        <button
                          onClick={handleClear}
                          className="px-3 py-1 text-xs font-semibold text-danger hover:bg-danger/10 rounded transition-colors"
                        >
                          {t.common.clear}
                        </button>
                      )}
                      {savedMsg && (
                        <span className="text-[11px] text-text-muted">
                          {savedMsg}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-text-muted mt-3">
                      {t.settings.status}{" "}
                      {savedToken ? (
                        <span className="text-success">
                          {t.settings.writeEnabled}
                        </span>
                      ) : (
                        <span className="text-text-secondary">
                          {t.settings.readOnly}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      {t.settings.downloadedContent}
                    </label>
                    <p className="text-[11px] text-text-muted mb-2 leading-snug">
                      {selectionSummary
                        ? t.settings.nowDownloaded(selectionSummary)
                        : t.settings.nothingDownloaded}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={onOpenContentPicker}
                        className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded border border-primary/50 bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-white"
                      >
                        <Icon name="Download" size={13} />
                        {t.settings.chooseWhatToDownload}
                      </button>
                      <button
                        onClick={() => setConfirmWipe(true)}
                        className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded border border-border text-text-secondary transition-colors hover:bg-danger hover:text-white hover:border-danger"
                      >
                        <Icon name="Trash2" size={13} />
                        {t.settings.deleteDownloadedData}
                      </button>
                    </div>
                  </div>

                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      {t.settings.cloudData}
                    </label>
                    <div className="text-[11px] text-text-muted leading-snug space-y-0.5 mb-2">
                      <div>
                        {t.settings.localVersion}{" "}
                        <span className="font-mono text-text-primary">
                          {localVersion || "—"}
                        </span>
                      </div>
                      <div>
                        {t.settings.cloudVersion}{" "}
                        <span className="font-mono text-text-primary">
                          {remoteVersion ?? "—"}
                        </span>
                      </div>
                    </div>

                    {updateAvailable && !syncBusy && (
                      <div className="mb-2 px-2 py-1.5 bg-primary/10 border border-primary/30 rounded text-[11px] text-primary">
                        {t.settings.updateAvailable}
                      </div>
                    )}

                    <div className="flex items-center gap-2 flex-wrap">
                      {updateAvailable && !syncBusy && (
                        <button
                          onClick={() => handleSync(false)}
                          className="px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover transition-colors flex items-center gap-1.5"
                        >
                          <Icon name="Download" size={12} />
                          {t.settings.updateNow}
                        </button>
                      )}
                      <button
                        onClick={() => handleSync(true)}
                        disabled={syncBusy}
                        title={t.settings.forceResyncHint}
                        className="px-3 py-1 text-xs font-semibold bg-surface-secondary border border-border text-text-primary rounded hover:bg-surface-hover transition-colors disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {syncBusy ? (
                          <>
                            <Icon
                              name="Loader"
                              size={12}
                              className="animate-spin"
                            />
                            {t.settings.syncing}
                          </>
                        ) : (
                          <>
                            <Icon name="RefreshCw" size={12} />
                            {t.settings.forceResync}
                          </>
                        )}
                      </button>
                    </div>

                    {syncProgress && (
                      <div className="mt-2">
                        {syncProgress.phase === "downloading" && (
                          <>
                            <div className="w-full h-1.5 rounded bg-surface-secondary overflow-hidden">
                              <div
                                className="h-full bg-primary transition-all duration-200"
                                style={{
                                  width: `${Math.round(syncProgress.ratio * 100)}%`,
                                }}
                              />
                            </div>
                            <div className="text-[10px] text-text-muted mt-1 truncate">
                              {syncProgress.currentFile}
                            </div>
                          </>
                        )}
                        {syncProgress.phase === "done" && (
                          <div className="text-[11px] text-success flex items-center gap-1">
                            <Icon name="Check" size={12} />
                            {syncProgress.message ?? t.settings.upToDate}
                          </div>
                        )}
                        {syncProgress.phase === "error" && (
                          <div className="text-[11px] text-danger flex items-start gap-1">
                            <Icon
                              name="TriangleAlert"
                              size={12}
                              className="shrink-0 mt-px"
                            />
                            {syncProgress.message ?? t.settings.syncFailed}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={card}>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      {t.settings.backup}
                    </label>
                    <p className="text-[11px] text-text-muted mb-2 leading-snug">
                      {t.settings.backupHint}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        onClick={() => runExport(["songs", "bibles", "messages"])}
                        disabled={exporting}
                        className="px-3 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover transition-colors disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Icon name="FolderDown" size={12} />
                        {t.settings.exportAll}
                      </button>
                      <button
                        onClick={() => runExport(["songs"])}
                        disabled={exporting}
                        className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-surface-secondary border border-border text-text-primary rounded hover:bg-surface-hover transition-colors disabled:opacity-50"
                      >
                        <Icon name="Music" size={12} />
                        {t.common.songs}
                      </button>
                      <button
                        onClick={() => runExport(["bibles"])}
                        disabled={exporting}
                        className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-surface-secondary border border-border text-text-primary rounded hover:bg-surface-hover transition-colors disabled:opacity-50"
                      >
                        <Icon name="BookOpen" size={12} />
                        {t.common.bibles}
                      </button>
                      <button
                        onClick={() => runExport(["messages"])}
                        disabled={exporting}
                        className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-surface-secondary border border-border text-text-primary rounded hover:bg-surface-hover transition-colors disabled:opacity-50"
                      >
                        <Icon name="Mic" size={12} />
                        {t.common.messages}
                      </button>
                    </div>
                    {exporting && (
                      <div className="text-[11px] text-text-muted mt-2 flex items-center gap-1">
                        <Icon name="Loader" size={12} className="animate-spin" />
                        {t.settings.exporting}
                      </div>
                    )}
                    {exportMsg && (
                      <div
                        className={`text-[11px] mt-2 break-all ${
                          exportFailed ? "text-danger" : "text-success"
                        }`}
                      >
                        {exportMsg}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border text-[11px] text-text-muted leading-relaxed">
                <span className="text-text-primary font-semibold">
                  Assembly Presenter{appVersion ? ` v${appVersion}` : ""}
                </span>{" "}
                {t.settings.about}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
