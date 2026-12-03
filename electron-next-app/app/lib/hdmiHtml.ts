import type { ApiItem, SlideText } from "./types";
import { buildSongFooter } from "./songAdapter";
import { sequenceTokens } from "./songSchema";
import type { FooterConfig } from "./footerConfig";
import type { OutputChrome } from "./outputConfig";
import type { OutputMode } from "./outputs";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

const linesToHtml = (lines: string[]): string =>
  lines.map(escapeHtml).join("<br>");

const labelRow = (label: string): string =>
  label
    ? `<div class="title-row"><span class="sequence">${escapeHtml(label)}</span></div>`
    : "";

const linedLabelRow = (
  label: string,
  side: "top" | "bottom",
  italic = false,
): string => {
  if (!label) return "";
  const style = italic ? ` style="font-style: italic"` : "";
  const name = `<span class="sequence"${style}>${escapeHtml(label)}</span>`;
  const line = `<div class="divider label-divider"></div>`;
  return `<div class="title-row lined">${
    side === "top" ? name + line : line + name
  }</div>`;
};

export interface SequenceProgress {
  sectionIndex: number;
  visitedSections: number[];
}

export interface SequenceMarks {
  current: boolean;
  sung: boolean;
}

export const DEFAULT_SEQUENCE_MARKS: SequenceMarks = {
  current: true,
  sung: true,
};

export function readSequenceMarks(raw: string | null): SequenceMarks {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      current:
        typeof parsed?.current === "boolean"
          ? parsed.current
          : DEFAULT_SEQUENCE_MARKS.current,
      sung:
        typeof parsed?.sung === "boolean"
          ? parsed.sung
          : DEFAULT_SEQUENCE_MARKS.sung,
    };
  } catch {
    return DEFAULT_SEQUENCE_MARKS;
  }
}

function sequenceHtml(
  song: ApiItem,
  progress?: SequenceProgress | null,
  marks: SequenceMarks = DEFAULT_SEQUENCE_MARKS,
) {
  const tokens = sequenceTokens(song.sections);
  if (!progress || tokens.length === 0 || (!marks.current && !marks.sung))
    return escapeHtml(song.sequence || "");
  return tokens
    .map(({ label, sectionIndexes }) => {
      const isCurrent = sectionIndexes.includes(progress.sectionIndex);
      const state =
        isCurrent && marks.current
          ? " current"
          : !isCurrent &&
              marks.sung &&
              sectionIndexes.some((i) => progress.visitedSections.includes(i))
            ? " sung"
            : "";
      return `<span class="seq-token${state}">${escapeHtml(label)}</span>`;
    })
    .join(" ");
}

interface BuildOutputHtmlArgs {
  song: ApiItem | null;
  text: SlideText;
  sectionLabel: string;
  chrome: OutputChrome;
  mode: OutputMode;
  footerConfig?: FooterConfig;
  translationLabel?: string;
  progress?: SequenceProgress | null;
  sequenceMarks?: SequenceMarks;
}

function buildCenteredHtml(
  lines: string[],
  topLabel: string,
  bottomLabel: string,
  options: {
    justify?: boolean;
    bible?: boolean;
    message?: boolean;
    spacerTop?: boolean;
    html?: string;
    italicLabels?: boolean;
  } = {},
) {
  const textClass = [
    "text-fit text-flow",
    options.justify ? "text-justify" : "",
    options.bible ? "text-bible" : "",
    options.message ? "text-message" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const top =
    topLabel || !options.spacerTop
      ? linedLabelRow(topLabel, "top", options.italicLabels)
      : `<div class="title-row spacer"></div>`;
  return (
    top +
    `<div class="text-block"><div class="${textClass}">${options.html ?? linesToHtml(lines)}</div></div>` +
    linedLabelRow(bottomLabel, "bottom", options.italicLabels)
  );
}

function buildBody(
  primary: string[],
  secondary: string[] | undefined,
  isTranslation?: boolean,
  translationLabel?: string,
  hugDivider?: boolean,
  roomy?: boolean,
): string {
  const hasPrimary = primary.length > 0;
  const hasSecondary = (secondary?.length ?? 0) > 0;
  const hug = hugDivider === true && hasPrimary && hasSecondary;
  const split = hasPrimary && hasSecondary;
  const topExtra = roomy ? (split ? " roomy-top" : " roomy") : "";
  const bottomExtra = roomy ? (split ? " roomy-bottom" : " roomy") : "";

  const badge = isTranslation && translationLabel ? translationLabel : "";

  let html = "";
  if (hasPrimary) {
    const block = hug ? "text-block align-bottom" : `text-block${topExtra}`;
    html += `<div class="${block}"><div class="text-fit">${linesToHtml(primary)}</div></div>`;
  }
  if (hasSecondary && (hasPrimary || badge)) {
    html += badge
      ? `<div class="divider labeled"><span class="divider-label">${escapeHtml(badge)}</span></div>`
      : `<div class="divider"></div>`;
  }
  if (hasSecondary) {
    const cls = isTranslation ? "text-fit text-italic" : "text-fit";
    const block = hug ? "text-block align-top" : `text-block${bottomExtra}`;
    html += `<div class="${block}"><div class="${cls}">${linesToHtml(secondary!)}</div></div>`;
  }
  return html;
}

export const buildRichTextHtml = (html: string, fontSize: number): string =>
  html
    ? `<div class="text-block"><div class="text-rich" style="--rich-size: ${fontSize}">${html}</div></div>`
    : "";

const isEmpty = (t: SlideText) =>
  t.primary.length === 0 && (t.secondary?.length ?? 0) === 0;

export function buildOutputHtml({
  song,
  text,
  sectionLabel,
  chrome,
  mode,
  footerConfig,
  translationLabel,
  progress,
  sequenceMarks,
}: BuildOutputHtmlArgs): string {
  if (!song || isEmpty(text)) return "";
  const lower = mode === "lowerThirds";

  if (song.isBible && song.bibleMeta) {
    const reference = chrome.header ? sectionLabel : "";
    const bibleName = chrome.footer ? song.bibleMeta.bibleName : "";
    return buildCenteredHtml(
      text.primary,
      chrome.swapLabels ? bibleName : reference,
      chrome.swapLabels ? reference : bibleName,
      { bible: true },
    );
  }

  if (song.isText && song.textMeta) {
    return buildRichTextHtml(text.primary.join(""), song.textMeta.fontSize);
  }

  if (song.isMessage && song.messageMeta) {
    const top = chrome.header ? sectionLabel : "";
    const bottom = chrome.footer ? sectionLabel : "";
    const flow = lower && !song.ownMeta;
    const unbreak = (s: string) => (flow ? s.replace(/\n/g, " ") : s);
    return buildCenteredHtml(text.primary.map(unbreak), top, bottom, {
      justify: true,
      message: true,
      spacerTop: !lower && !top && bottom !== "",
      html: text.html && unbreak(text.html),
      italicLabels: true,
    });
  }

  const header =
    chrome.header || chrome.sequence
      ? `<div class="header"><span class="sequence">${escapeHtml(
          chrome.header ? sectionLabel : "",
        )}</span><span class="sequence">${
          chrome.sequence ? sequenceHtml(song, progress, sequenceMarks) : ""
        }</span></div>`
      : "";
  const footer = chrome.footer
    ? labelRow(buildSongFooter(song, footerConfig))
    : "";

  const body = buildBody(
    text.primary,
    chrome.secondary ? text.secondary : undefined,
    text.isTranslation,
    translationLabel || song.translationLabel,
    lower,
    !lower,
  );

  const html = header + body + footer;
  return lower ? `<div class="out2">${html}</div>` : html;
}

export function withFitPeers(html: string, peers: string[]): string {
  if (!html || peers.length < 2) return html;
  return `${html}<template class="fit-peers">${peers
    .map((peer) => `<div>${peer}</div>`)
    .join("")}</template>`;
}
