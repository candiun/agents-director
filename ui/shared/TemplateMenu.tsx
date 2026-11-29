import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

interface Props {
  name: string;
  x: number;
  y: number;
  width?: number;
  actions: { label: string; icon: LucideIcon; onSelect: () => void }[];
  onClose: () => void;
}

export function TemplateMenu({
  name,
  x,
  y,
  width = 160,
  actions,
  onClose,
}: Props) {
  const menu = useRef<HTMLDivElement>(null);
  const menuWidth = Math.min(width, Math.max(0, window.innerWidth - 20));
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    menu.current?.querySelector("button")?.focus();
    function dismiss(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) onClose();
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", keydown);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      ref={menu}
      role="menu"
      aria-label={`Actions for ${name}`}
      className="context-menu"
      style={{
        width: menuWidth,
        left: Math.max(0, Math.min(x, window.innerWidth - menuWidth - 10)),
        top: Math.max(
          0,
          Math.min(y, window.innerHeight - (actions.length * 39 + 10)),
        ),
      }}
    >
      {actions.map((action) => (
        <button
          role="menuitem"
          key={action.label}
          onClick={action.onSelect}
          style={width > 160 ? { whiteSpace: "nowrap" } : undefined}
        >
          <action.icon size={16} aria-hidden="true" />
          {action.label}
        </button>
      ))}
    </div>
  );
}
