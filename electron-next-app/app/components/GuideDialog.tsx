"use client";

import { useState } from "react";
import { useI18n } from "../lib/i18n/context";
import {
  outputName,
  type OutputsConfig,
  type OutputType,
} from "../lib/outputs";
import type { DisplayInfo } from "../lib/types";
import AppLogo from "./AppLogo";
import Icon, { type IconName } from "./Icon";
import MonitorPicker from "./MonitorPicker";

type StreamChoice = "none" | OutputType;

interface GuideDialogProps {
  open: boolean;
  onClose: () => void;
  outputs: OutputsConfig;
  onChangeOutputs: (outputs: OutputsConfig) => void;
  displays: DisplayInfo[];
  displaysRead: boolean;
  selectedDisplayId: number | null;
  onSelectDisplayId: (id: number | null) => void;
  onRefreshDisplays: () => void;
  hdmiActive: boolean;
  onToggleHdmi: () => void;
}

const STEP_COUNT = 4;

export default function GuideDialog({
  open,
  onClose,
  outputs,
  onChangeOutputs,
  displays,
  displaysRead,
  selectedDisplayId,
  onSelectDisplayId,
  onRefreshDisplays,
  hdmiActive,
  onToggleHdmi,
}: GuideDialogProps) {
  const { t } = useI18n();
  const g = t.guide;
  const [step, setStep] = useState(0);

  if (!open) return null;

  const streamChoice: StreamChoice = outputs.out2.enabled
    ? outputs.out2.type
    : "none";
  const chooseStream = (choice: StreamChoice) =>
    onChangeOutputs({
      ...outputs,
      out2: {
        ...outputs.out2,
        enabled: choice !== "none",
        type: choice === "none" ? outputs.out2.type : choice,
        mode: choice === "ip" ? "lowerThirds" : outputs.out2.mode,
      },
    });

  const finish = () => {
    setStep(0);
    onClose();
  };
  const last = step === STEP_COUNT - 1;

  const panes: { icon: IconName; title: string; text: string }[] = [
    { icon: "Library", title: g.paneLibrary, text: g.paneLibraryText },
    { icon: "ListOrdered", title: g.paneSections, text: g.paneSectionsText },
    { icon: "MonitorPlay", title: g.paneOutputs, text: g.paneOutputsText },
  ];

  const streamOptions: { id: StreamChoice; icon: IconName; title: string; text: string }[] = [
    { id: "none", icon: "CircleSlash", title: g.streamNone, text: g.streamNoneText },
    { id: "ip", icon: "Radio", title: g.streamIp, text: g.streamIpText },
    { id: "hdmi", icon: "Monitor", title: g.streamHdmi, text: g.streamHdmiText },
  ];

  const keys: { keys: string[]; label: string }[] = [
    { keys: ["↓", t.shortcuts.space], label: t.shortcuts.nextPart },
    { keys: ["→", "←"], label: g.keysSections },
    { keys: ["X"], label: t.shortcuts.blackout },
  ];

  return (
    <div
      data-modal
      className="fixed inset-0 z-40 bg-black/60 flex items-center justify-center p-6"
    >
      <div className="w-full max-w-xl bg-surface rounded-lg border border-border shadow-xl flex flex-col">
        <div className="flex items-center gap-3 px-6 pt-5 pb-3">
          <AppLogo className="w-8 h-8 shrink-0" />
          <h2 className="flex-1 text-base font-semibold text-text-primary">
            {[g.welcomeTitle, g.screenTitle, g.streamTitle, g.controlTitle][step]}
          </h2>
          <button
            onClick={finish}
            className="text-[11px] text-text-muted hover:text-text-primary transition-colors"
          >
            {g.skip}
          </button>
        </div>

        <div className="px-6 pb-4 min-h-64">
          {step === 0 && (
            <>
              <p className="text-xs text-text-secondary leading-relaxed mb-4">
                {g.welcomeText}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {panes.map((pane, i) => (
                  <div
                    key={pane.title}
                    className="rounded-md border border-border bg-surface-secondary p-3"
                  >
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                        {i + 1}
                      </span>
                      <Icon name={pane.icon} size={14} className="text-primary" />
                    </div>
                    <div className="text-xs font-semibold text-text-primary">
                      {pane.title}
                    </div>
                    <p className="text-[11px] text-text-muted leading-snug mt-0.5">
                      {pane.text}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <p className="text-xs text-text-secondary leading-relaxed mb-3">
                {g.screenText}
              </p>
              <div className="rounded-md border border-border bg-surface-secondary p-3 flex items-center gap-2">
                <span className="text-xs font-semibold text-text-primary">
                  {outputName(outputs.out1, "out1")}
                </span>
                <MonitorPicker
                  displays={displays}
                  displaysRead={displaysRead}
                  selectedDisplayId={selectedDisplayId}
                  onSelectDisplayId={onSelectDisplayId}
                  onRefreshDisplays={onRefreshDisplays}
                  hdmiActive={hdmiActive}
                  onToggleHdmi={onToggleHdmi}
                />
              </div>
              <p className="text-[11px] text-text-muted leading-snug mt-3">
                {g.screenWindowsHint}
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-xs text-text-secondary leading-relaxed mb-3">
                {g.streamText}
              </p>
              <div className="space-y-1.5">
                {streamOptions.map((option) => (
                  <button
                    key={option.id}
                    onClick={() => chooseStream(option.id)}
                    className={`w-full flex items-start gap-2.5 text-left rounded-md border p-2.5 transition-colors ${
                      streamChoice === option.id
                        ? "border-primary bg-primary/10"
                        : "border-border bg-surface-secondary hover:bg-surface-hover"
                    }`}
                  >
                    <Icon
                      name={option.icon}
                      size={16}
                      className={`shrink-0 mt-0.5 ${streamChoice === option.id ? "text-primary" : "text-text-muted"}`}
                    />
                    <span>
                      <span className="block text-xs font-semibold text-text-primary">
                        {option.title}
                      </span>
                      <span className="block text-[11px] text-text-muted leading-snug">
                        {option.text}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <p className="text-xs text-text-secondary leading-relaxed mb-3">
                {g.controlText}
              </p>
              <div className="space-y-1.5 rounded-md border border-border bg-surface-secondary p-3">
                {keys.map((row) => (
                  <div key={row.label} className="flex items-center gap-2">
                    <div className="flex gap-1 w-24 shrink-0">
                      {row.keys.map((key) => (
                        <kbd
                          key={key}
                          className="min-w-6 px-1.5 py-0.5 text-[11px] text-center font-semibold rounded border border-border-secondary bg-surface text-text-primary"
                        >
                          {key}
                        </kbd>
                      ))}
                    </div>
                    <span className="text-[11px] text-text-secondary">
                      {row.label}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-text-muted leading-snug mt-3">
                {g.controlMore}
              </p>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 px-6 py-3 border-t border-border">
          <div className="flex gap-1">
            {Array.from({ length: STEP_COUNT }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${
                  i === step ? "w-4 bg-primary" : "w-1.5 bg-surface-hover"
                }`}
              />
            ))}
          </div>
          <div className="flex-1" />
          {step > 0 && (
            <button
              onClick={() => setStep(step - 1)}
              className="px-3 py-1 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
            >
              {g.back}
            </button>
          )}
          <button
            onClick={() => (last ? finish() : setStep(step + 1))}
            className="px-4 py-1 text-xs font-semibold bg-primary text-white rounded hover:bg-primary-hover transition-colors"
          >
            {last ? g.done : g.next}
          </button>
        </div>
      </div>
    </div>
  );
}
