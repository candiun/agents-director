import { useEffect, useRef, useState } from "react";
import type { Entry, Kind } from "../library";

interface Props {
  currentName?: string;
  copyCurrent: boolean;
  kind: Kind;
  blueprints: Entry[];
  onCreate: (name: string, copy: boolean, blueprintId?: number) => void;
  onClose: () => void;
}

export function CreateTemplate({
  currentName,
  copyCurrent,
  kind,
  blueprints,
  onCreate,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [copy, setCopy] = useState(copyCurrent);
  const [blueprintId, setBlueprintId] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="create-heading">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onCreate(
            name.trim(),
            copy,
            blueprintId ? Number(blueprintId) : undefined,
          );
        }}
      >
        <h2 id="create-heading">New {kind}</h2>
        <label htmlFor="name">Name</label>
        <input
          id="name"
          autoFocus
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {currentName && (
          <label className="choice">
            <input
              type="checkbox"
              checked={copy}
              onChange={(e) => setCopy(e.target.checked)}
            />
            Copy the current text of {currentName}
          </label>
        )}
        {kind === "blueprint" && !currentName && (
          <label>
            Start from
            <select
              value={blueprintId}
              onChange={(event) => setBlueprintId(event.target.value)}
            >
              <option value="">Empty blueprint</option>
              {blueprints.map((blueprint) => (
                <option value={blueprint.id} key={blueprint.id}>
                  {blueprint.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!name.trim()}>
            Create {kind}
          </button>
        </div>
      </form>
    </dialog>
  );
}
