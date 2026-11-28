import { Blocks, Library } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function CreateChoice({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (kind: "blueprint" | "snippet") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<"blueprint" | "snippet">(
    "blueprint",
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      aria-labelledby="create-choice-heading"
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.target === event.currentTarget &&
          (event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom)
        )
          onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          setSelected(event.key === "ArrowLeft" ? "blueprint" : "snippet");
          const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>(
            ".create-choices button",
          );
          buttons?.[event.key === "ArrowLeft" ? 0 : 1]?.focus();
        } else if (event.key === "Enter") {
          event.preventDefault();
          onCreate(selected);
        }
      }}
    >
      <h2 id="create-choice-heading">Create new</h2>
      <div className="create-choices">
        <button
          autoFocus
          aria-pressed={selected === "blueprint"}
          onFocus={() => setSelected("blueprint")}
          onClick={() => onCreate("blueprint")}
        >
          <Library size={26} />
          <strong>Blueprint</strong>
          <span>A complete set of reusable agent instructions.</span>
        </button>
        <button
          aria-pressed={selected === "snippet"}
          onFocus={() => setSelected("snippet")}
          onClick={() => onCreate("snippet")}
        >
          <Blocks size={26} />
          <strong>Snippet</strong>
          <span>A reusable fragment of agent instructions.</span>
        </button>
      </div>
    </dialog>
  );
}
