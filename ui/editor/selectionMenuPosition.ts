export type MenuPosition = { x: number; y: number };

export function selectionMenuPosition(
  anchor: { left: number; top: number; bottom: number } | null | undefined,
  area: DOMRect | undefined,
): MenuPosition | undefined {
  if (!anchor || !area) return undefined;

  const top = Math.max(area.top, Math.min(anchor.top, area.bottom));
  const bottom = Math.max(area.top, Math.min(anchor.bottom, area.bottom));
  return {
    x: Math.max(8, Math.min(anchor.left - area.left - 90, area.width - 370)),
    y: top - area.top >= 48 ? top - area.top - 44 : bottom - area.top + 6,
  };
}
