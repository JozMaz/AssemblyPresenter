"use client";

import { useEffect, useState } from "react";
import type { UpdateState } from "../lib/types";

export function useAppUpdate() {
  const [state, setState] = useState<UpdateState | null>(null);

  useEffect(() => {
    const api = window.api;
    if (!api?.updateGetState) return;
    let alive = true;
    api.updateGetState().then((s) => alive && setState(s));
    const off = api.onUpdateState((s) => setState(s));
    return () => {
      alive = false;
      off();
    };
  }, []);

  const check = async () => {
    const s = await window.api?.updateCheck?.();
    if (s) setState(s);
  };

  const install = () => window.api?.updateInstall?.();

  return { state, check, install };
}
