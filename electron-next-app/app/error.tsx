"use client";

import { useEffect } from "react";
import { AppCrash } from "./components/CrashNotice";

export default function PageError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[page] crashed:", error);
  }, [error]);

  return <AppCrash onContinue={reset} />;
}
