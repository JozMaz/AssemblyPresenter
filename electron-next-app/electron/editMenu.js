import { Menu } from "electron";

export function editMenuTemplate(params, t) {
  const { isEditable, editFlags, selectionText } = params;
  if (!isEditable && selectionText.trim() === "") return [];

  const items = [];
  if (isEditable) {
    items.push({ label: t.cut, role: "cut", enabled: editFlags.canCut });
  }
  items.push({ label: t.copy, role: "copy", enabled: editFlags.canCopy });
  if (isEditable) {
    items.push({ label: t.paste, role: "paste", enabled: editFlags.canPaste });
    items.push({ type: "separator" });
    items.push({
      label: t.selectAll,
      role: "selectAll",
      enabled: editFlags.canSelectAll,
    });
  }
  return items;
}

export function attachEditMenu(win, strings) {
  win.webContents.on("context-menu", (_, params) => {
    const template = editMenuTemplate(params, strings());
    if (template.length === 0) return;
    Menu.buildFromTemplate(template).popup({ window: win });
  });
}
