import { partsForMax } from "./slideSplit";
import {
  DEFAULT_OUTPUT_CONFIG,
  groupForSection,
  outputScopeFor,
  type GroupMode,
  type OutputConfig,
  type OutputPair,
} from "./outputConfig";
import type { ApiItem, Section, SlideText } from "./types";

export interface Step {
  sectionIndex: number;
  out1: SlideText;
  out2: SlideText;
  preview: SlideText;
}

export interface SongPlan {
  steps: Step[];
  sectionStart: number[];
  sectionCount: number[];
}

const EMPTY_PLAN: SongPlan = {
  steps: [],
  sectionStart: [],
  sectionCount: [],
};

export const EMPTY_TEXT: SlideText = { primary: [] };

function storedSlides(song: ApiItem, section: Section) {
  return song.slides.slice(
    section.slideStart,
    section.slideStart + section.slideCount,
  );
}

function storedCuts(song: ApiItem, section: Section): number[] {
  const total = section.primary.length;
  const cuts = [0];
  let at = 0;
  for (const slide of storedSlides(song, section)) {
    at += slide.primary.length;
    cuts.push(at);
  }
  return cuts.length > 1 && at === total ? cuts : [0, total];
}

function splitCuts(from: number, to: number, maxLines: number): number[] {
  const total = to - from;
  const parts = partsForMax(total, maxLines);
  const base = Math.floor(total / parts);
  const remainder = total % parts;
  const cuts: number[] = [];
  let at = from;
  for (let i = 0; i < parts - 1; i++) {
    at += base + (i < remainder ? 1 : 0);
    cuts.push(at);
  }
  return cuts;
}

function cutsFor(song: ApiItem, section: Section, mode: GroupMode): number[] {
  const total = section.primary.length;
  if (mode.kind === "stored") return storedCuts(song, section);
  if (mode.kind === "section") return [0, total];
  return [0, ...splitCuts(0, total, mode.lines), total];
}

function nestedCuts(
  outer: number[],
  song: ApiItem,
  section: Section,
  mode: GroupMode,
): number[] {
  if (mode.kind === "section") return outer;
  if (mode.kind === "stored") {
    const merged = new Set([...outer, ...storedCuts(song, section)]);
    return [...merged].sort((a, b) => a - b);
  }
  const cuts = [outer[0]];
  for (let i = 0; i + 1 < outer.length; i++) {
    cuts.push(...splitCuts(outer[i], outer[i + 1], mode.lines), outer[i + 1]);
  }
  return cuts;
}

function materialize(
  song: ApiItem,
  section: Section,
  cuts: number[],
  mode: GroupMode,
): SlideText[] {
  const isTranslation = section.secondaryIsTranslation === true;
  const primary = section.primary;
  const secondary = section.secondary ?? [];
  const lineCount = primary.length;
  const altCount = secondary.length;

  if (lineCount === 0) {
    return [
      {
        primary: [],
        secondary: altCount > 0 ? secondary : undefined,
        isTranslation,
      },
    ];
  }

  const stored = mode.kind === "stored" ? storedSlides(song, section) : null;
  const keepStoredAlt = stored !== null && stored.length === cuts.length - 1;
  const altAt = (cut: number) => Math.round((cut * altCount) / lineCount);

  const blocks: SlideText[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const from = cuts[i];
    const to = cuts[i + 1];
    const alt = keepStoredAlt
      ? stored[i].secondary
      : altCount > 0
        ? secondary.slice(altAt(from), altAt(to))
        : undefined;
    blocks.push({
      primary: primary.slice(from, to),
      secondary: alt?.length ? alt : undefined,
      isTranslation,
      html: section.html,
    });
  }
  return blocks;
}

function sectionCuts(song: ApiItem, section: Section, pair: OutputPair) {
  const hasSecondary = (section.secondary?.length ?? 0) > 0;
  const out1Group = groupForSection(pair.out1, hasSecondary);
  const out2Group = groupForSection(pair.out2, hasSecondary);
  const out1Own = cutsFor(song, section, out1Group);
  const out2Own = cutsFor(song, section, out2Group);
  const out1IsOuter = out1Own.length <= out2Own.length;
  const outerCuts = out1IsOuter ? out1Own : out2Own;
  const innerCuts = nestedCuts(
    outerCuts,
    song,
    section,
    out1IsOuter ? out2Group : out1Group,
  );
  return { out1Group, out2Group, out1IsOuter, outerCuts, innerCuts };
}

export function sectionSlideCounts(
  section: Section,
  slides: SlideText[],
  pair: OutputPair,
): { out1: number; out2: number } {
  const song = { slides } as ApiItem;
  const { out1IsOuter, outerCuts, innerCuts } = sectionCuts(
    song,
    { ...section, slideStart: 0, slideCount: slides.length },
    pair,
  );
  const outer = outerCuts.length - 1;
  const inner = innerCuts.length - 1;
  return out1IsOuter
    ? { out1: outer, out2: inner }
    : { out1: inner, out2: outer };
}

function graphicPlan(song: ApiItem): SongPlan {
  const steps = song.sections.map((section, sectionIndex) => {
    const text: SlideText = { primary: section.primary, html: section.html };
    return { sectionIndex, out1: text, out2: text, preview: text };
  });
  return {
    steps,
    sectionStart: steps.map((_, index) => index),
    sectionCount: steps.map(() => 1),
  };
}

export function buildPlan(song: ApiItem, config: OutputConfig): SongPlan {
  if (song.isGraphic) return graphicPlan(song);
  const scope = outputScopeFor(song);
  const pair = config[scope] ?? DEFAULT_OUTPUT_CONFIG[scope];

  const steps: Step[] = [];
  const sectionStart: number[] = [];
  const sectionCount: number[] = [];

  song.sections.forEach((section, sectionIndex) => {
    const { out1Group, out2Group, out1IsOuter, outerCuts, innerCuts } =
      sectionCuts(song, section, pair);

    const out1Blocks = materialize(
      song,
      section,
      out1IsOuter ? outerCuts : innerCuts,
      out1Group,
    );
    const out2Blocks = materialize(
      song,
      section,
      out1IsOuter ? innerCuts : outerCuts,
      out2Group,
    );

    const outerBlocks = out1IsOuter ? out1Blocks : out2Blocks;
    const innerBlocks = out1IsOuter ? out2Blocks : out1Blocks;

    sectionStart.push(steps.length);
    sectionCount.push(innerBlocks.length);

    let outerIndex = 0;
    innerBlocks.forEach((block, i) => {
      while (
        outerIndex + 2 < outerCuts.length &&
        outerCuts[outerIndex + 1] <= innerCuts[i]
      ) {
        outerIndex++;
      }
      const outer = outerBlocks[outerIndex];
      steps.push({
        sectionIndex,
        out1: out1IsOuter ? outer : block,
        out2: out1IsOuter ? block : outer,
        preview: block,
      });
    });
  });

  return { steps, sectionStart, sectionCount };
}

const cache = new WeakMap<ApiItem, { config: OutputConfig; plan: SongPlan }>();

export function planFor(song: ApiItem | null, config: OutputConfig): SongPlan {
  if (!song) return EMPTY_PLAN;
  const hit = cache.get(song);
  if (hit && hit.config === config) return hit.plan;
  const plan = buildPlan(song, config);
  cache.set(song, { config, plan });
  return plan;
}
