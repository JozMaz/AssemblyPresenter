import type { InkEditor } from "./editor";
import { INK_COLORS, INK_WIDTHS, type InkCommand } from "./model";

const FAR = 1e8;

const near = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) < FAR;

export function applyInkCommand(editor: InkEditor, command: InkCommand): void {
  switch (command.action) {
    case "undo":
      editor.undo();
      return;
    case "clear":
      editor.clear();
      return;
    case "showAll":
      editor.showAll();
      return;
    case "tool":
      if (command.tool === "pen" || command.tool === "eraser") editor.setTool(command.tool);
      return;
    case "color":
      if (INK_COLORS.some(({ value }) => value === command.color)) editor.setColor(command.color);
      return;
    case "width":
      if (INK_WIDTHS.some((width) => width === command.width)) editor.setWidth(command.width);
      return;
    case "zoom":
      if (!near(command.factor) || command.factor <= 0) return;
      if (near(command.x) && near(command.y)) {
        editor.zoomAt({ x: command.x, y: command.y }, command.factor);
      } else editor.zoomBy(command.factor);
      return;
    case "move":
      if (near(command.x) && near(command.y)) editor.centreOn({ x: command.x, y: command.y });
  }
}
