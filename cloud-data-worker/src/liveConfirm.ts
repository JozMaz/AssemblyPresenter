export interface ConfirmCandidate {
  id: string;
  kind: "bible" | "sermon";
  label: string;
  text: string;
}

export interface ConfirmPayload {
  transcript: string;
  candidates: ConfirmCandidate[];
  note?: string;
}

export const RELATIONS = ["quotes", "retells", "names", "same_topic"] as const;

export type ConfirmRelation = (typeof RELATIONS)[number];

export interface ConfirmMatch {
  id: string;
  relation: ConfirmRelation;
  confidence: number;
  evidence: string;
}

export const CONFIRM_MODEL = "claude-haiku-5-5";

const MAX_TRANSCRIPT = 4000;
const MAX_CANDIDATES = 12;
const MAX_CANDIDATE_TEXT = 1500;
const MAX_NOTE = 600;

const SYSTEM = `You help the operator of a church presentation app during a live sermon.
The user message holds the last minute of an automatic Polish transcript of the preacher (it can contain recognition errors and has no punctuation guarantees), followed by candidate sources: Bible verses and paragraphs from William Branham's sermons in Polish translation.
Pick the candidates the preacher is quoting, paraphrasing, retelling or explicitly pointing to, giving most weight to the end of the transcript. A candidate qualifies only when the preacher conveys its specific content, not when it merely shares a topic or a few words.
Preachers often read Bible passages aloud, and Branham's sermons quote the same passages. When the shared words are Bible text, the match is the Bible verse, never a sermon paragraph that merely quotes it; pick a sermon paragraph only for Branham's own words, stories or explanations. A paragraph that only names the same book and chapter is not a match. A verse whose wording merely resembles the verse being read (a similar list or phrase from another book) is not a match.
An optional context element names a sermon the preacher mentioned earlier and what the operator was already offered; when the preacher retells that sermon, prefer its paragraph that fits best.
Classify each match by its relation to the transcript: "quotes" when the preacher says its words (exactly or nearly), "retells" when he retells its specific story, image or statement in his own words, "names" when he names it explicitly (a sermon title or a verse reference), "same_topic" when only the subject, doctrine or some common words are shared. Most paragraphs that share a doctrine with the sermon are same_topic.
Confidence: 0.9 and above when the relation is certain; about 0.75 when it is likely; 0.5 or below when doubtful.
Return at most three matches, best first. Return an empty list when nothing qualifies; an empty list is better than a weak match.
For each match give its id, the relation, the confidence, and as evidence the few transcript words that show the match.`;

const SCHEMA = {
  type: "object",
  properties: {
    matches: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          relation: { type: "string", enum: [...RELATIONS] },
          confidence: { type: "number" },
          evidence: { type: "string" },
        },
        required: ["id", "relation", "confidence", "evidence"],
        additionalProperties: false,
      },
    },
  },
  required: ["matches"],
  additionalProperties: false,
};

export function parseConfirmPayload(raw: unknown): ConfirmPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const { transcript, candidates, note } = raw as Record<string, unknown>;
  if (typeof transcript !== "string" || !Array.isArray(candidates)) return null;
  const clean: ConfirmCandidate[] = [];
  for (const candidate of candidates.slice(0, MAX_CANDIDATES)) {
    if (!candidate || typeof candidate !== "object") continue;
    const { id, kind, label, text } = candidate as Record<string, unknown>;
    if (typeof id !== "string" || typeof label !== "string" || typeof text !== "string") continue;
    if (kind !== "bible" && kind !== "sermon") continue;
    clean.push({
      id: id.slice(0, 64),
      kind,
      label: label.slice(0, 200),
      text: text.slice(0, MAX_CANDIDATE_TEXT),
    });
  }
  if (clean.length === 0) return null;
  const payload: ConfirmPayload = { transcript: transcript.slice(-MAX_TRANSCRIPT), candidates: clean };
  if (typeof note === "string" && note.trim()) payload.note = note.slice(0, MAX_NOTE);
  return payload;
}

export function confirmUserText(payload: ConfirmPayload): string {
  const sources = payload.candidates
    .map(
      (candidate) =>
        `<candidate id="${candidate.id}" kind="${candidate.kind}" label="${candidate.label.replace(/"/g, "'")}">\n${candidate.text}\n</candidate>`,
    )
    .join("\n");
  const context = payload.note ? `<context>\n${payload.note}\n</context>\n` : "";
  return `${context}<transcript>\n${payload.transcript}\n</transcript>\n<candidates>\n${sources}\n</candidates>`;
}

export function confirmRequest(payload: ConfirmPayload) {
  return {
    model: CONFIRM_MODEL,
    max_tokens: 600,
    thinking: { type: "disabled" as const },
    output_config: {
      effort: "low" as const,
      format: { type: "json_schema" as const, schema: SCHEMA },
    },
    system: SYSTEM,
    messages: [{ role: "user" as const, content: confirmUserText(payload) }],
  };
}

export function readConfirmText(
  text: string,
  payload: ConfirmPayload,
): ConfirmMatch[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const matches = (parsed as { matches?: unknown })?.matches;
  if (!Array.isArray(matches)) return [];
  const known = new Set(payload.candidates.map((candidate) => candidate.id));
  const out: ConfirmMatch[] = [];
  for (const match of matches) {
    const { id, relation, confidence, evidence } = (match ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !known.has(id)) continue;
    out.push({
      id,
      relation: RELATIONS.includes(relation as ConfirmRelation)
        ? (relation as ConfirmRelation)
        : "same_topic",
      confidence: typeof confidence === "number" ? Math.max(0, Math.min(1, confidence)) : 0,
      evidence: typeof evidence === "string" ? evidence.slice(0, 300) : "",
    });
  }
  return out.slice(0, 3);
}
