import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

export function useDismissMenu(
  open: boolean,
  setOpen: Dispatch<SetStateAction<boolean>>,
) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      container.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open, setOpen]);

  return container;
}
