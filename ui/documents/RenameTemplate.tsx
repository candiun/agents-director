import { useEffect, useRef, useState } from "react";

interface Props {
  name: string;
  onRename: (name: string) => void;
  onClose: () => void;
}

export function RenameTemplate({ name, onRename, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(name);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="rename-heading">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onRename(value.trim());
        }}
      >
        <h2 id="rename-heading">Rename item</h2>
        <label htmlFor="rename-name">Name</label>
        <input
          id="rename-name"
          autoFocus
          required
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!value.trim()}>
            Rename
          </button>
        </div>
      </form>
    </dialog>
  );
}
