export type BibleKey = "warszawska" | "gdanska" | "kjv";

export const BIBLE_LABELS: Record<BibleKey, string> = {
  warszawska: "Biblia Warszawska",
  gdanska: "Uwspółcześniona Biblia Gdańska",
  kjv: "King James Version",
};

export const BIBLE_KEYS = Object.keys(BIBLE_LABELS) as BibleKey[];

export interface BibleVerse {
  ID?: number;
  Text?: string;
  Style?: unknown;
}

export interface BibleChapter {
  ID?: number;
  Verses?: BibleVerse[];
}

export interface BibleBook {
  ID?: number;
  Chapters?: BibleChapter[];
}

export interface BibleTestament {
  Books?: BibleBook[];
}

export interface Bible {
  Guid?: string;
  Testaments?: BibleTestament[];
}

export const BOOK_NAMES: string[] = [
  "Ks. Rodzaju",
  "Ks. Wyjścia",
  "Ks. Kapłańska",
  "Ks. Liczb",
  "Ks. Powt. Prawa",
  "Ks. Jozuego",
  "Ks. Sędziów",
  "Ks. Rut",
  "I Ks. Samuela",
  "II Ks. Samuela",
  "I Ks. Królewska",
  "II Ks. Królewska",
  "I Ks. Kronik",
  "II Ks. Kronik",
  "Ks. Ezdrasza",
  "Ks. Nehemiasza",
  "Ks. Estery",
  "Ks. Hioba",
  "Ks. Psalmów",
  "Ks. Przysłów",
  "Ks. Kaznodziei",
  "Pieśń nad Pieśniami",
  "Ks. Izajasza",
  "Ks. Jeremiasza",
  "Lamentacje",
  "Ks. Ezechiela",
  "Ks. Daniela",
  "Ks. Ozeasza",
  "Ks. Joela",
  "Ks. Amosa",
  "Ks. Abdiasza",
  "Ks. Jonasza",
  "Ks. Micheasza",
  "Ks. Nahuma",
  "Ks. Habakuka",
  "Ks. Sofoniasza",
  "Ks. Aggeusza",
  "Ks. Zachariasza",
  "Ks. Malachiasza",
  "Ew. Mateusza",
  "Ew. Marka",
  "Ew. Łukasza",
  "Ew. Jana",
  "Dzieje Apostolskie",
  "List do Rzymian",
  "I List do Koryntian",
  "II List do Koryntian",
  "List do Galatów",
  "List do Efezjan",
  "List do Filipian",
  "List do Kolosan",
  "I List do Tesaloniczan",
  "II List do Tesaloniczan",
  "I List do Tymoteusza",
  "II List do Tymoteusza",
  "List do Tytusa",
  "List do Filemona",
  "List do Hebrajczyków",
  "List Jakuba",
  "I List Piotra",
  "II List Piotra",
  "I List Jana",
  "II List Jana",
  "III List Jana",
  "List Judy",
  "Objawienie Jana",
];

export function getBookByFlatIndex(
  bible: Bible,
  flatIndex: number,
): { book: BibleBook; testamentIdx: number; bookIdx: number } | null {
  let cumulative = 0;
  const testaments = bible.Testaments || [];
  for (let t = 0; t < testaments.length; t++) {
    const books = testaments[t].Books || [];
    if (flatIndex < cumulative + books.length) {
      const bookIdx = flatIndex - cumulative;
      return { book: books[bookIdx], testamentIdx: t, bookIdx };
    }
    cumulative += books.length;
  }
  return null;
}

const ENGLISH_BOOK_NAMES: string[] = [
  "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua",
  "Judges", "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings",
  "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job",
  "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon", "Isaiah",
  "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
  "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai",
  "Zechariah", "Malachi", "Matthew", "Mark", "Luke", "John", "Acts",
  "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
  "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians",
  "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews", "James",
  "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
];

const BOOK_NAMES_BY_BIBLE: Partial<Record<BibleKey, string[]>> = {
  kjv: ENGLISH_BOOK_NAMES,
};

export function getBookName(flatIndex: number, bible?: BibleKey | null): string {
  const names = (bible && BOOK_NAMES_BY_BIBLE[bible]) || BOOK_NAMES;
  return names[flatIndex] ?? `Book ${flatIndex + 1}`;
}

export function stripBookAlias(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

export function getTotalBookCount(bible: Bible): number {
  return (bible.Testaments || []).reduce(
    (sum, t) => sum + (t.Books?.length || 0),
    0,
  );
}
