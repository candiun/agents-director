import { useEffect, useId, useRef } from "react";
import type { Reference } from "./ReferenceTree";

export function ReferencePreview({
  reference,
  name,
  onClose,
}: {
  reference: Reference;
  name: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="playground-preview-dialog"
      aria-labelledby={heading}
      onCancel={onClose}
    >
      <h2 id={heading}>{name}</h2>
      <p>{reference.path} · Read-only</p>
      <pre>{reference.content}</pre>
      <div className="actions">
        <button onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}
