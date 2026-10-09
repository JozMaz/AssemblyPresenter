"use client";

import { useEffect, useState } from "react";
import { BIBLE_KEYS, type Bible, type BibleKey } from "../lib/bibleData";

type BiblesState = Record<BibleKey, Bible | null>;

const initialState = Object.fromEntries(
  BIBLE_KEYS.map((key) => [key, null]),
) as BiblesState;

export function useBibles() {
  const [bibles, setBibles] = useState<BiblesState>(initialState);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const api = window.api;
      if (!api?.readBible) {
        setLoaded(true);
        return;
      }

      const parse = async (key: BibleKey): Promise<Bible | null> => {
        try {
          const raw = await api.readBible(key);
          if (!raw) return null;
          return JSON.parse(raw) as Bible;
        } catch (err) {
          console.error(`Failed to parse bible ${key}`, err);
          return null;
        }
      };

      const loaded = await Promise.all(BIBLE_KEYS.map(parse));

      if (!cancelled) {
        setBibles(
          Object.fromEntries(
            BIBLE_KEYS.map((key, i) => [key, loaded[i]]),
          ) as BiblesState,
        );
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { bibles, loaded };
}
