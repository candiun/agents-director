import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { diffLines } from "diff";
import { useEffect, useRef, useState } from "react";

interface Props {
  content: string;
  onClose: () => void;
  onSaved?: (path: string) => void;
  onExported?: () => void;
}

export function ExportDialog({ content, onClose, onSaved, onExported }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const started = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [path, setPath] = useState<string>();
  const [existing, setExisting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [committing, setCommitting] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    if (started.current) return;
    started.current = true;
    let active = true;
    void (async () => {
      try {
        const selected = await save({
          defaultPath: "AGENTS.md",
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (!active) return;
        if (!selected) {
          onCloseRef.current();
          return;
        }
        const previous = await invoke<string | null>("inspect_export", {
          path: selected,
        });
        if (active) {
          setPath(selected);
          setExisting(previous);
        }
      } catch (reason) {
        if (active) setError(String(reason));
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function confirm() {
    if (!path) return;
    setBusy(true);
    setCommitting(true);
    setError("");
    try {
      await invoke("export_document", { path, expected: existing, content });
      if (onSaved) onSaved(path);
      else {
        onExported?.();
        onClose();
      }
    } catch (reason) {
      setError(
        `Export failed. Select the destination again to review its current contents. ${String(reason)}`,
      );
      setPath(undefined);
    } finally {
      setBusy(false);
      setCommitting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="source-dialog"
      onCancel={(event) => {
        if (committing) event.preventDefault();
        else onClose();
      }}
      aria-labelledby="export-heading"
    >
      <h2 id="export-heading">{onSaved ? "Save file" : "Export document"}</h2>
      {busy && <p role="status">Preparing destination…</p>}
      {error && <p role="alert">{error}</p>}
      {path && (
        <>
          <p className="source-revision">{path}</p>
          {existing !== null ? (
            <>
              <p>Review the changes before replacing this file.</p>
              <pre className="conflict-diff">
                {diffLines(existing, content).map((part, index) => (
                  <span
                    key={index}
                    className={
                      part.added
                        ? "added"
                        : part.removed
                          ? "removed"
                          : undefined
                    }
                  >
                    {part.value}
                  </span>
                ))}
              </pre>
            </>
          ) : (
            <p>A new file will be created.</p>
          )}
        </>
      )}
      <div className="actions">
        <button disabled={committing} onClick={onClose}>
          Cancel
        </button>
        {path && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => void confirm()}
          >
            {existing !== null ? "Replace file" : onSaved ? "Save" : "Export"}
          </button>
        )}
      </div>
    </dialog>
  );
}
