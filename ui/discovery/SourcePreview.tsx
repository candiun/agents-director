import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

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
      const source = await invoke<SourceDocument>("preview_repository", {
        repository: repository.trim(),
        revision: null,
      });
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
        <h2 id="source-heading">Open remote file</h2>
        <label htmlFor="source-url">Repository or Markdown file URL</label>
        <input
          id="source-url"
          type="url"
          autoFocus
          required
          style={{ width: "80%", marginTop: "10px" }}
          value={repository}
          onChange={(event) => setRepository(event.target.value)}
          placeholder="https://github.com/owner/repository"
        />
        {busy && <p role="status">Loading…</p>}
      </form>
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
