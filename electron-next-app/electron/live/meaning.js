import { BOOK_LABELS } from "./books.js";
import { contentStems, fold } from "./text.js";

const QUERY_WORDS = 45;
const TRANSCRIPT_WORDS = 110;
const STEP_WORDS = 10;
const MIN_INTERVAL_MS = 3500;
const REPEAT_MS = 20000;
const MIN_CONFIDENCE = 0.7;
const MIN_SERMON_CONFIDENCE = 0.75;
const CALLS_PER_MINUTE = 8;
const SERMON_CANDIDATES = 6;
const CONTEXT_CANDIDATES = 3;
const BIBLE_CANDIDATES = 4;
const HEARD_WORDS = 14;
const CANDIDATE_CHARS = 900;
const VERIFY_WORDS = 70;
const ACCEPTED = new Set(["quotes", "retells", "names"]);

const TRIGGER =
  /(branham|prorok|poselstw|kazani|powiedzial|mowil|cytuj|napisan|czytamy|pismo|slowo boze|jezus powiedzial|apostol|pawel|piotr|biblia|ewangeli|psalm|wiadomosc|wiecie co|pamietacie)/;

function pickMatches(raw, byId) {
  let sermonTaken = false;
  const out = [];
  for (const match of [...raw].sort((a, b) => b.confidence - a.confidence)) {
    const meta = byId.get(match.id);
    if (!meta || !ACCEPTED.has(match.relation)) continue;
    const sermon = meta.kind === "sermon";
    if (match.confidence < (sermon ? MIN_SERMON_CONFIDENCE : MIN_CONFIDENCE)) continue;
    if (sermon && sermonTaken) continue;
    sermonTaken ||= sermon;
    out.push({ ...meta, confidence: match.confidence, evidence: match.evidence });
  }
  return out;
}

const joinRaw = (words) =>
  words
    .map((w) => w.raw)
    .join(" ")
    .replace(/\s+([,:.;!?])/g, "$1");

export class MeaningMatcher {
  constructor({ library, confirm, onMatches, log = () => {} }) {
    this.library = library;
    this.confirm = confirm;
    this.onMatches = onMatches;
    this.log = log;
    this.busy = false;
    this.disabled = false;
    this.lastAt = 0;
    this.lastCount = 0;
    this.lastSignature = "";
    this.lastSignatureAt = 0;
    this.calls = [];
  }

  get available() {
    return !!this.confirm && !this.disabled;
  }

  canSend() {
    return this.available && !this.busy && this.withinBudget(Date.now());
  }

  send(payload, byId, label, onDone) {
    this.busy = true;
    this.calls.push(Date.now());
    const started = Date.now();
    this.confirm(payload)
      .then((result) => {
        if (result?.disabled) {
          this.disabled = true;
          this.log("meaning matching disabled: confirmation is not configured");
          onDone(null);
          return;
        }
        const matches = pickMatches(result?.matches ?? [], byId);
        this.log(`${label}: ${payload.candidates.length} candidates, ${matches.length} matches in ${Date.now() - started} ms`);
        onDone(matches);
      })
      .catch((err) => {
        this.log(`${label} failed: ${err.message}`);
        onDone(null);
      })
      .finally(() => {
        this.busy = false;
      });
  }

  verify(checks, words, onResult) {
    const entries = checks
      .map((check) => ({ check, candidate: this.verseCandidate(check.quote) }))
      .filter((entry) => entry.candidate);
    if (entries.length === 0) return;
    const payload = {
      transcript: joinRaw(words.slice(-VERIFY_WORDS)),
      candidates: entries.map(({ candidate: { id, kind, label, text } }) => ({ id, kind, label, text })),
      note: "These verses share a few words with the end of the transcript. Return one only if the preacher actually quotes it or retells it.",
    };
    const byId = new Map(entries.map(({ check, candidate }) => [candidate.id, { ...candidate.meta, check }]));
    this.send(payload, byId, "verify", (matches) =>
      onResult(matches === null ? checks : matches.map((match) => match.check)),
    );
  }

  withinBudget(now) {
    this.calls = this.calls.filter((time) => now - time < 60000);
    return this.calls.length < CALLS_PER_MINUTE;
  }

  sermonHits(stems, sermon) {
    const terms = this.library.sermonTerms;
    if (!terms) return { focused: [], general: [] };
    const prefix = sermon ? `${sermon.date}:` : null;
    const focused = prefix
      ? terms.query(stems, {
          limit: CONTEXT_CANDIDATES,
          minHits: 3,
          maxShare: 0.08,
          filter: (key) => key.startsWith(prefix),
        })
      : [];
    const taken = new Set(focused.map((hit) => hit.key));
    const general = terms
      .query(stems, { limit: SERMON_CANDIDATES, minHits: 3 })
      .filter((hit) => !taken.has(hit.key))
      .slice(0, SERMON_CANDIDATES - (focused.length ? 1 : 0));
    return { focused, general };
  }

  consider(words, totalWords, sermon = null, offered = []) {
    if (!this.canSend()) return;
    if (totalWords - this.lastCount < STEP_WORDS) return;
    if (Date.now() - this.lastAt < MIN_INTERVAL_MS) return;
    const tail = words.slice(-QUERY_WORDS).filter((w) => /[a-z]/.test(w.word));
    if (tail.length < 12) return;
    const stems = contentStems(tail.map((w) => w.raw).join(" "));
    const { focused, general } = this.sermonHits(stems, sermon);
    const verses = this.library.bibleTerms
      ? this.dedupeVerses(this.library.bibleTerms.query(stems, { limit: BIBLE_CANDIDATES * 2, minHits: 3 }))
      : [];
    const best = Math.max(general[0]?.share ?? 0, verses[0]?.share ?? 0);
    const strongest = Math.max(general[0]?.hits ?? 0, verses[0]?.hits ?? 0);
    const triggered = TRIGGER.test(fold(joinRaw(words.slice(-TRANSCRIPT_WORDS))));
    const inSermon = (focused[0]?.hits ?? 0) >= 4;
    if (!(triggered && strongest >= 3) && !(best >= 0.55 && strongest >= 4) && !inSermon) return;
    const candidates = [
      ...focused.map((hit) => this.sermonCandidate(hit)).filter(Boolean),
      ...general.map((hit) => this.sermonCandidate(hit)).filter(Boolean),
      ...verses.slice(0, BIBLE_CANDIDATES).map((hit) => this.verseCandidate(hit)).filter(Boolean),
    ];
    if (candidates.length === 0) return;
    const signature = candidates.map((c) => c.id).sort().join("|");
    if (signature === this.lastSignature && Date.now() - this.lastSignatureAt < REPEAT_MS) return;
    this.lastSignature = signature;
    this.lastSignatureAt = Date.now();
    this.lastCount = totalWords;
    this.lastAt = Date.now();
    const recent = words.slice(-TRANSCRIPT_WORDS);
    const payload = {
      transcript: joinRaw(recent),
      candidates: candidates.map(({ id, kind, label, text }) => ({ id, kind, label, text })),
    };
    const notes = [];
    if (sermon) notes.push(`Earlier the preacher named the sermon „${sermon.title}” (${sermon.date}).`);
    if (offered.length) notes.push(`Already offered to the operator: ${offered.join("; ")}.`);
    if (notes.length) payload.note = notes.join("\n");
    const byId = new Map(candidates.map((c) => [c.id, c.meta]));
    const timing = {
      at: recent[0]?.start ?? null,
      audioEnd: recent[recent.length - 1]?.end ?? null,
      heard: joinRaw(recent.slice(-HEARD_WORDS)),
    };
    this.send(payload, byId, "meaning", (matches) => {
      if (matches?.length) this.onMatches(matches, timing);
    });
  }

  dedupeVerses(hits) {
    const seen = new Map();
    for (const hit of hits) {
      const [, book, chapter, verseIdx] = hit.key.split(":").map(Number);
      const id = `${book}:${chapter}:${verseIdx}`;
      const current = seen.get(id);
      if (!current || hit.score > current.score) seen.set(id, { ...hit, book, chapter, verseIdx });
    }
    return [...seen.values()].sort((a, b) => b.score - a.score);
  }

  sermonCandidate(hit) {
    const split = hit.key.lastIndexOf(":");
    const date = hit.key.slice(0, split);
    const chunkIdx = Number(hit.key.slice(split + 1));
    const chunk = this.library.sermonChunk(date, chunkIdx);
    if (!chunk) return null;
    return {
      id: `s:${date}:${chunkIdx}`,
      kind: "sermon",
      label: `${date} „${chunk.title}” ¶${chunk.pnum}`,
      text: chunk.text.slice(0, CANDIDATE_CHARS),
      meta: { kind: "sermon", date, chunkIdx, pnum: chunk.pnum, title: chunk.title, text: chunk.text },
    };
  }

  verseCandidate(hit) {
    const verses = this.library.chapterVerses(hit.book, hit.chapter, "gdanska");
    const verse = verses?.[hit.verseIdx];
    if (!verse) return null;
    const number = verse.ID ?? hit.verseIdx + 1;
    return {
      id: `b:${hit.book}:${hit.chapter}:${hit.verseIdx}`,
      kind: "bible",
      label: `${BOOK_LABELS[hit.book]} ${hit.chapter + 1}:${number}`,
      text: (verse.Text || "").slice(0, CANDIDATE_CHARS),
      meta: { kind: "bible", book: hit.book, chapter: hit.chapter, verseIdx: hit.verseIdx, verse: number },
    };
  }
}
