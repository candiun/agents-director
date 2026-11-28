import { Blocks, FileText, Library } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function CreateChoice({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (kind: "file" | "blueprint" | "snippet") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<"file" | "blueprint" | "snippet">(
    "file",
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="create-choice-dialog"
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
          const buttons = Array.from(
            dialog.current?.querySelectorAll<HTMLButtonElement>(
              ".create-choices button",
            ) ?? [],
          );
          const current = buttons.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const step = event.key === "ArrowLeft" ? -1 : 1;
          buttons[(current + step + buttons.length) % buttons.length]?.focus();
        }
      }}
    >
      <h2 id="create-choice-heading">Create new</h2>
      <div className="create-choices">
        <button
          autoFocus
          aria-pressed={selected === "file"}
          onFocus={() => setSelected("file")}
          onClick={() => onCreate("file")}
        >
          <FileText size={26} />
          <strong>File</strong>
          <span>A Markdown file saved on your computer.</span>
        </button>
        <button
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
