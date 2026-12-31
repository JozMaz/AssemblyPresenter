"use client";

import { useSyncExternalStore } from "react";
import Icon, { type IconName } from "../components/Icon";
import { useI18n } from "../lib/i18n/context";
import type { InkEditor } from "../lib/ink/editor";
import { INK_COLORS, INK_WIDTHS } from "../lib/ink/model";

const ZOOM_STEP = 1.4;
const BUTTON =
  "h-14 w-14 shrink-0 flex items-center justify-center rounded-xl transition-[background-color,transform,opacity] duration-150 active:scale-95 disabled:opacity-30";

function ToolButton({
  icon,
  label,
  active = false,
  disabled = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      onClick={onPress}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`${BUTTON} ${
        active ? "bg-primary text-white" : "text-text-primary hover:bg-surface-hover"
      }`}
    >
      <Icon name={icon} size={28} />
    </button>
  );
}

export default function DrawToolbar({ editor }: { editor: InkEditor }) {
  const { t } = useI18n();
  const view = useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const pen = view.tool === "pen";

  return (
    <footer
      data-draw-toolbar
      className="shrink-0 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-2 py-2 border-t border-border bg-surface"
    >
      <div className="flex items-center" role="group" aria-label={t.podium.draw.colors}>
        {INK_COLORS.map(({ key, value }) => {
          const active = pen && view.color === value;
          return (
            <button
              key={key}
              onClick={() => editor.setColor(value)}
              data-draw-color={key}
              title={t.podium.draw.colorNames[key]}
              aria-label={t.podium.draw.colorNames[key]}
              aria-pressed={active}
              className="h-14 w-14 shrink-0 flex items-center justify-center active:scale-95 transition-transform"
            >
              <span
                className={`rounded-full border-2 transition-all duration-150 ${
                  active
                    ? "h-11 w-11 border-white ring-[3px] ring-primary"
                    : "h-9 w-9 border-white/40"
                }`}
                style={{ backgroundColor: value }}
              />
            </button>
          );
        })}
      </div>

      <div className="flex items-center" role="group" aria-label={t.podium.draw.widths}>
        {INK_WIDTHS.map((width, i) => {
          const active = pen && view.width === width;
          return (
            <button
              key={width}
              onClick={() => editor.setWidth(width)}
              data-draw-width={i}
              title={t.podium.draw.widthNames[i]}
              aria-label={t.podium.draw.widthNames[i]}
              aria-pressed={active}
              className={`${BUTTON} ${
                active ? "bg-primary text-white" : "text-text-primary hover:bg-surface-hover"
              }`}
            >
              <span className="w-8 rounded-full bg-current" style={{ height: width }} />
            </button>
          );
        })}
      </div>

      <div className="flex items-center">
        <ToolButton
          icon="Eraser"
          label={t.podium.draw.eraser}
          active={!pen}
          onPress={() => editor.setTool(pen ? "eraser" : "pen")}
        />
        <ToolButton
          icon="Undo2"
          label={t.podium.draw.undo}
          disabled={!view.canUndo}
          onPress={() => editor.undo()}
        />
        <ToolButton
          icon="Trash2"
          label={t.podium.draw.clear}
          disabled={view.empty}
          onPress={() => editor.clear()}
        />
      </div>

      <div className="flex items-center">
        <ToolButton
          icon="ZoomOut"
          label={t.podium.draw.zoomOut}
          onPress={() => editor.zoomBy(1 / ZOOM_STEP)}
        />
        <ToolButton
          icon="ZoomIn"
          label={t.podium.draw.zoomIn}
          onPress={() => editor.zoomBy(ZOOM_STEP)}
        />
        <ToolButton
          icon="Fullscreen"
          label={t.podium.draw.showAll}
          onPress={() => editor.showAll()}
        />
      </div>
    </footer>
  );
}
