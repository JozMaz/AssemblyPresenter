"use client";

import Icon, { type IconName } from "../components/Icon";
import { useI18n } from "../lib/i18n/context";
import { INK_COLORS, INK_WIDTHS, type InkTool, type InkToolState } from "../lib/ink/model";

const ZOOM_STEP = 1.4;
export interface InkTools {
  setTool: (tool: InkTool) => void;
  setColor: (color: string) => void;
  setWidth: (width: number) => void;
  undo: () => void;
  clear: () => void;
  zoomBy: (factor: number) => void;
  showAll: () => void;
}

const LARGE = { button: "h-14 w-14", icon: 28, picked: "h-11 w-11", color: "h-9 w-9", line: 1 };
const COMPACT = { button: "h-9 w-9", icon: 18, picked: "h-7 w-7", color: "h-6 w-6", line: 0.65 };

const BUTTON =
  "shrink-0 flex items-center justify-center rounded-xl transition-[background-color,transform,opacity] duration-150 active:scale-95 disabled:opacity-30";

function ToolButton({
  icon,
  label,
  active = false,
  disabled = false,
  compact,
  onPress,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  disabled?: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  const size = compact ? COMPACT : LARGE;
  return (
    <button
      onClick={onPress}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`${size.button} ${BUTTON} ${
        active ? "bg-primary text-white" : "text-text-primary hover:bg-surface-hover"
      }`}
    >
      <Icon name={icon} size={size.icon} />
    </button>
  );
}

export default function DrawToolbar({
  view,
  tools,
  compact = false,
  clearOnly = false,
}: {
  view: InkToolState;
  tools: InkTools;
  compact?: boolean;
  clearOnly?: boolean;
}) {
  const { t } = useI18n();
  const size = compact ? COMPACT : LARGE;
  const pen = view.tool === "pen";

  return (
    <footer
      data-draw-toolbar
      className={`shrink-0 flex flex-wrap items-center justify-center ${
        compact ? "gap-x-3 gap-y-1 px-2 py-1.5" : "gap-x-5 gap-y-1 px-2 py-2"
      } border-t border-border bg-surface`}
    >
      <div className="flex items-center" role="group" aria-label={t.podium.draw.colors}>
        {INK_COLORS.map(({ key, value }) => {
          const active = pen && view.color === value;
          return (
            <button
              key={key}
              onClick={() => tools.setColor(value)}
              data-draw-color={key}
              title={t.podium.draw.colorNames[key]}
              aria-label={t.podium.draw.colorNames[key]}
              aria-pressed={active}
              disabled={clearOnly}
              className={`${size.button} shrink-0 flex items-center justify-center active:scale-95 transition-[transform,opacity] disabled:opacity-30`}
            >
              <span
                className={`rounded-full border-2 transition-all duration-150 ${
                  active
                    ? `${size.picked} border-white ring-[3px] ring-primary`
                    : `${size.color} border-white/40`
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
              onClick={() => tools.setWidth(width)}
              data-draw-width={i}
              title={t.podium.draw.widthNames[i]}
              aria-label={t.podium.draw.widthNames[i]}
              aria-pressed={active}
              disabled={clearOnly}
              className={`${size.button} ${BUTTON} ${
                active ? "bg-primary text-white" : "text-text-primary hover:bg-surface-hover"
              }`}
            >
              <span
                className={`${compact ? "w-5" : "w-8"} rounded-full bg-current`}
                style={{ height: width * size.line }}
              />
            </button>
          );
        })}
      </div>

      <div className="flex items-center">
        <ToolButton
          compact={compact}
          icon="Eraser"
          disabled={clearOnly}
          label={t.podium.draw.eraser}
          active={!pen}
          onPress={() => tools.setTool(pen ? "eraser" : "pen")}
        />
        <ToolButton
          compact={compact}
          icon="Undo2"
          label={t.podium.draw.undo}
          disabled={clearOnly || !view.canUndo}
          onPress={() => tools.undo()}
        />
        <ToolButton
          compact={compact}
          icon="Trash2"
          label={t.podium.draw.clear}
          disabled={view.empty}
          onPress={() => tools.clear()}
        />
      </div>

      <div className="flex items-center">
        <ToolButton
          compact={compact}
          icon="ZoomOut"
          disabled={clearOnly}
          label={t.podium.draw.zoomOut}
          onPress={() => tools.zoomBy(1 / ZOOM_STEP)}
        />
        <ToolButton
          compact={compact}
          icon="ZoomIn"
          disabled={clearOnly}
          label={t.podium.draw.zoomIn}
          onPress={() => tools.zoomBy(ZOOM_STEP)}
        />
        <ToolButton
          compact={compact}
          icon="Fullscreen"
          disabled={clearOnly}
          label={t.podium.draw.showAll}
          onPress={() => tools.showAll()}
        />
      </div>
    </footer>
  );
}
