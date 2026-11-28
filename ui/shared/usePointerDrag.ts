import { useCallback, useEffect, useRef } from "react";

export function usePointerDrag() {
  const stop = useRef<(() => void) | undefined>(undefined);

  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (move: (event: PointerEvent) => void, finish?: () => void) => {
      stop.current?.();

      function end() {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        stop.current = undefined;
        finish?.();
      }

      stop.current = end;
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [],
  );
}
