import { useEffect, useState } from "react";
import { desktop, library } from "../library";
import { reconcileLibrary, type LibrarySession } from "./reconciliation";

export function useLibrarySession(onError: (message: string) => void) {
  const [open, setOpen] = useState<LibrarySession>();
  const id = open?.document.entry.id;
  const content = open?.document.content;

  useEffect(() => {
    if (!desktop || id === undefined) return;

    const activeId = id;
    let active = true;
    let checking = false;

    async function checkDisk() {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const latest = await library.read(activeId);
        if (active)
          setOpen((previous) => reconcileLibrary(previous, activeId, latest));
      } catch (reason) {
        if (active) {
          onError(
            `Cannot read the item on disk. Your draft is preserved. ${String(reason)}`,
          );
        }
      } finally {
        checking = false;
      }
    }

    const timer = window.setInterval(() => void checkDisk(), 3000);
    window.addEventListener("focus", checkDisk);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkDisk);
    };
  }, [id, content, onError]);

  return { open, setOpen };
}
