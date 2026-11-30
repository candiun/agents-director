import { useEffect, useId, useRef } from "react";
import type { Reference } from "./ReferenceTree";

export function ReferenceChangesDialog({
  changes,
  onKeep,
  onUpdate,
}: {
  changes: { item: Reference; content: string }[];
  onKeep: () => void;
  onUpdate: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const hasChanges = changes.length > 0;

  useEffect(() => {
    if (hasChanges && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
  }, [hasChanges]);

  if (!hasChanges) return null;

  return (
    <dialog
      ref={dialog}
      className="playground-reference-changes-dialog"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onKeep();
      }}
      onClose={onKeep}
    >
      <h2 id={heading}>
        {changes.length === 1 ? "Reference changed" : "References changed"}
      </h2>
      <p>
        {changes.length === 1
          ? "This reference has changed on disk."
          : "These references have changed on disk."}{" "}
        Update to use the latest contents, or keep the current copies.
      </p>
      <ul className="playground-reference-changes-list">
        {changes.map(({ item }) => (
          <li key={item.id}>
            <strong>{item.name.split(/[\\/]/).pop() || item.name}</strong>
            <small>{item.path}</small>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button onClick={onKeep}>Keep current</button>
        <button className="playground-primary" onClick={onUpdate}>
          Update references
        </button>
      </div>
    </dialog>
  );
}
