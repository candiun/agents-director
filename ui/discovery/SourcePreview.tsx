import { Globe, Link, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { library } from "../library";

import type { SourceDocument } from "../documents/source";
export type { SourceDocument } from "../documents/source";

export function SourcePreview({
  onClose,
  onOpen,
}: {
  onClose: () => void;
  onOpen: (source: SourceDocument) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [repository, setRepository] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function preview() {
    setBusy(true);
    setError("");
    try {
      const source = await library.previewRemote(repository.trim());
      onOpen(source);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      className="source-dialog"
      ref={dialog}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      aria-labelledby="source-heading"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void preview();
        }}
      >
        <header className="source-dialog-header">
          <span className="source-dialog-icon" aria-hidden="true">
            <Globe size={22} />
          </span>
          <div>
            <h2 id="source-heading">Open remote file</h2>
            <p>Open a GitHub repository or Markdown file.</p>
          </div>
          <button
            type="button"
            className="icon-action"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>
        <label className="source-dialog-url" htmlFor="source-url">
          <Link size={17} aria-hidden="true" />
          <span className="sr-only">
            GitHub repository or Markdown file URL
          </span>
          <input
            id="source-url"
            type="url"
            autoFocus
            required
            value={repository}
            onChange={(event) => setRepository(event.target.value)}
            placeholder="https://github.com/owner/repository"
          />
        </label>
        {busy && <p role="status">Loading…</p>}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy || !repository.trim()}>
            Open
          </button>
        </div>
      </form>
    </dialog>
  );
}
