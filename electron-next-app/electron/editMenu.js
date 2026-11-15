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

export function popupMenu(win, items) {
  return new Promise((resolve) => {
    if (!win || !Array.isArray(items) || items.length === 0) {
      resolve(null);
      return;
    }
    const menu = Menu.buildFromTemplate(
      items.map((item) => ({
        label: String(item.label),
        enabled: item.enabled !== false,
        click: () => resolve(String(item.id)),
      })),
    );
    menu.popup({
      window: win,
      callback: () => setTimeout(() => resolve(null), 100),
    });
  });
}

export function attachEditMenu(win, strings) {
  win.webContents.on("context-menu", (_, params) => {
    const template = editMenuTemplate(params, strings());
    if (template.length === 0) return;
    Menu.buildFromTemplate(template).popup({ window: win });
  });
}
