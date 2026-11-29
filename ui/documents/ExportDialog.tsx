import { invoke } from "@tauri-apps/api/core";
import { message, save } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef } from "react";

interface Props {
  content: string;
  onClose: () => void;
  onSaved?: (path: string) => void;
  onExported?: () => void;
}

export function ExportDialog({ content, onClose, onSaved, onExported }: Props) {
  const started = useRef(false);
  const initialContent = useRef(content);
  const callbacks = useRef({ onClose, onSaved, onExported });
  callbacks.current = { onClose, onSaved, onExported };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let active = true;
    void (async () => {
      try {
        const path = await save({
          defaultPath: "AGENTS.md",
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (!active) return;
        if (path) {
          const expected = await invoke<string | null>("inspect_export", {
            path,
          });
          if (!active) return;
          await invoke("export_document", {
            path,
            expected,
            content: initialContent.current,
          });
          if (!active) return;
          if (callbacks.current.onSaved) callbacks.current.onSaved(path);
          else callbacks.current.onExported?.();
        }
      } catch (reason) {
        if (active) {
          await message(
            `Export failed. Select the destination again to review its current contents. ${String(reason)}`,
            {
              title: "Export failed",
              kind: "error",
            },
          );
        }
      } finally {
        if (active) callbacks.current.onClose();
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return null;
}
