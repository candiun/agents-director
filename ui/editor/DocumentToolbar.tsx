import { createPortal } from "react-dom";
import { useEffect, useState, type ReactNode } from "react";
import { desktop } from "../library";

export const macTitlebar = desktop && /mac/i.test(navigator.platform);

export function DocumentToolbar({
  children,
  visible = true,
}: {
  children: ReactNode;
  visible?: boolean;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (macTitlebar) setTarget(document.getElementById("native-toolbar"));
  }, []);

  const header = (
    <header
      className="document-head"
      style={{ display: visible ? undefined : "none" }}
      data-tauri-drag-region="deep"
    >
      {children}
    </header>
  );

  return macTitlebar ? target && createPortal(header, target) : header;
}
