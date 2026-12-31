import type { OutputId, OutputsConfig } from "../outputs";

interface InkScreenOutput {
  show: boolean;
  delayMs: number;
  delayPreview: boolean;
}

export interface InkScreenState {
  live: boolean;
  visible: boolean;
  outputs: Record<OutputId, InkScreenOutput>;
}

export function inkScreenState(
  live: boolean,
  blackout: boolean,
  outputs: OutputsConfig,
): InkScreenState {
  const output = (id: OutputId): InkScreenOutput => ({
    show: live && outputs[id].enabled && outputs[id].graphics,
    delayMs: outputs[id].delayMs,
    delayPreview: outputs[id].delayPreview,
  });
  const shown = { out1: output("out1"), out2: output("out2") };
  return {
    live,
    visible: !blackout && (shown.out1.show || shown.out2.show),
    outputs: shown,
  };
}
