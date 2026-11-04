export function copyActiveRow(target: HTMLElement | null): boolean {
  const selection = window.getSelection();
  const clickedSinceSelecting = target?.tagName === "BUTTON";
  if (!clickedSinceSelecting && selection && !selection.isCollapsed) {
    return false;
  }
  const text = document
    .querySelector<HTMLElement>("[data-copy-text]")
    ?.dataset.copyText?.trim();
  if (!text) return false;
  void navigator.clipboard?.writeText(text);
  return true;
}
