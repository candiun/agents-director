export type MenuPosition = { x: number; y: number };

export function selectionMenuPosition(
  anchor: { left: number; top: number; bottom: number } | null | undefined,
  area: DOMRect | undefined,
): MenuPosition | undefined {
  if (!anchor || !area || anchor.top < area.top || anchor.bottom > area.bottom)
    return undefined;

  return {
    x: Math.max(8, Math.min(anchor.left - area.left - 90, area.width - 320)),
    y:
      anchor.top - area.top >= 48
        ? anchor.top - area.top - 44
        : anchor.bottom - area.top + 6,
  };
}
