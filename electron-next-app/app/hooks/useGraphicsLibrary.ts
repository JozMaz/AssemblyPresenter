"use client";

import { useEffect, useRef, useState } from "react";
import { readGraphicFolders, type GraphicFolder } from "../lib/graphics";

export type GraphicsStatus = "loading" | "ready" | "failed";

export const releaseGraphicFiles = (files: string[]) => {
  if (files.length === 0) return;
  void window.api?.graphicsCollect?.(files);
};

export function useGraphicsLibrary() {
  const [folders, setFolders] = useState<GraphicFolder[]>([]);
  const [status, setStatus] = useState<GraphicsStatus>("loading");
  const latest = useRef<GraphicFolder[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    let dropped = false;
    void (async () => {
      const api = window.api;
      if (!api?.graphicsLoad) {
        loaded.current = true;
        setStatus("ready");
        return;
      }
      try {
        const result = await api.graphicsLoad();
        if (dropped) return;
        if (!result?.ok) {
          setStatus("failed");
          return;
        }
        const list = readGraphicFolders(result.library);
        latest.current = list;
        loaded.current = true;
        setFolders(list);
        setStatus("ready");
      } catch (err) {
        console.error("Failed to load the graphics library", err);
        if (!dropped) setStatus("failed");
      }
    })();
    return () => {
      dropped = true;
    };
  }, []);

  const update = async (
    change: (prev: GraphicFolder[]) => GraphicFolder[],
  ): Promise<boolean> => {
    if (!loaded.current) return false;
    const before = latest.current;
    const next = change(before);
    if (next === before) return true;
    latest.current = next;
    setFolders(next);
    const api = window.api;
    if (!api?.graphicsSave) return true;
    let saved = false;
    try {
      saved = await api.graphicsSave({ version: 1, folders: next });
    } catch (err) {
      console.error("Failed to save the graphics library", err);
    }
    if (saved) {
      void api.graphicsCollect?.([]);
      return true;
    }
    if (latest.current === next) {
      latest.current = before;
      setFolders(before);
    }
    return false;
  };

  return { folders, status, update };
}
