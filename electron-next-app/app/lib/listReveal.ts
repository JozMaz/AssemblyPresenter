export function revealInList(
  row: HTMLElement | null | undefined,
  list: HTMLElement | null | undefined,
  behavior: ScrollBehavior = "smooth",
): void {
  if (!row) return;
  const taller = !!list && row.offsetHeight > list.clientHeight;
  row.scrollIntoView({ block: taller ? "start" : "center", behavior });
}
