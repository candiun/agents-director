import { useEffect, useRef } from "react";
import {
  Blocks,
  Check,
  FileText,
  FlaskConical,
  Library,
  Sparkles,
  X,
} from "lucide-react";

export const sampleBlueprint = `# Project instructions\n\n## Architecture\n\nKeep changes within the existing feature boundaries.\n\n## Coding conventions\n\nUse clear names and follow nearby patterns.\n\n## Verification\n\nAdd the checks this project needs here.\n`;

export const sampleResources = [
  {
    title: "Testing rules",
    content:
      "## Testing\n\nRun the checks relevant to each change. Report any checks that could not run.\n",
    kind: "snippet",
  },
  {
    title: "Code style",
    content:
      "## Code style\n\nFollow existing conventions and prefer clear, focused functions.\n",
    kind: "snippet",
  },
  {
    title: "Change scope",
    content:
      "## Change scope\n\nKeep changes focused on the request and preserve unrelated behavior.\n",
    kind: "snippet",
  },
  {
    title: "Example SKILL.md",
    content:
      "# Reviewing a change\n\n## When to use\n\nUse this skill before delivering a focused code change.\n\n## Inspect\n\nRead the affected code and identify callers.\n\n## Verify\n\nRun relevant checks and report their results.\n",
    kind: "skill",
  },
] as const;

export type Task =
  "blueprint" | "reference" | "drag" | "scratchpad" | "quick-open" | "save";
export const tasks: { id: Task; label: string }[] = [
  { id: "blueprint", label: "Open a blueprint" },
  { id: "reference", label: "Explore a reference" },
  { id: "drag", label: "Drag a snippet into your document" },
  { id: "scratchpad", label: "Write an idea in the Scratchpad" },
  { id: "quick-open", label: "Try Quick Open using ⌘K" },
  { id: "save", label: "Save or export your instructions" },
];

export function Welcome({
  onAction,
}: {
  onAction: (action: "sample" | "create" | "open" | "skip") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="onboarding-welcome"
      onCancel={(event) => {
        event.preventDefault();
        onAction("skip");
      }}
      aria-labelledby="welcome-title"
    >
      <span className="onboarding-icon">
        <Sparkles size={26} />
      </span>
      <h2 id="welcome-title">Welcome to Agents Director</h2>
      <p>
        A workspace for creating, composing and refining instructions for AI
        coding agents.
      </p>
      <div className="onboarding-concepts">
        <span>
          <Library size={19} />
          <strong>Blueprints</strong>
          <small>Reusable instruction documents</small>
        </span>
        <span>
          <Blocks size={19} />
          <strong>Snippets</strong>
          <small>Reusable pieces of instructions</small>
        </span>
        <span>
          <FileText size={19} />
          <strong>References</strong>
          <small>Skills, files and your library</small>
        </span>
        <span>
          <FlaskConical size={19} />
          <strong>Playground</strong>
          <small>Compare two instruction versions on the same task</small>
        </span>
      </div>
      <div className="onboarding-actions">
        <button className="primary" onClick={() => onAction("sample")}>
          Explore sample documents <small>Recommended</small>
        </button>
        <button onClick={() => onAction("create")}>Create a blueprint</button>
        <button onClick={() => onAction("open")}>Open an existing file</button>
      </div>
      <button className="onboarding-skip" onClick={() => onAction("skip")}>
        Skip
      </button>
    </dialog>
  );
}

export function Checklist({
  completed,
  onClose,
  onTask,
}: {
  completed: Task[];
  onClose: () => void;
  onTask: (task: Task) => void;
}) {
  return (
    <aside className="onboarding-checklist" aria-label="Getting Started">
      <header>
        <strong>Getting Started</strong>
        <button
          className="icon-action"
          aria-label="Dismiss Getting Started"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </header>
      <div className="onboarding-progress">
        <span
          style={{ width: `${(completed.length / tasks.length) * 100}%` }}
        />
      </div>
      <small>
        {completed.length} of {tasks.length} complete
      </small>
      {completed.length === tasks.length && (
        <p>You're ready to use your instructions.</p>
      )}
      {tasks.map((task) => (
        <button
          key={task.id}
          className="onboarding-task"
          onClick={() => onTask(task.id)}
        >
          <span className={completed.includes(task.id) ? "done" : ""}>
            {completed.includes(task.id) && <Check size={13} />}
          </span>
          {task.label}
        </button>
      ))}
      <small>Optional: Refine your instructions with AI</small>
    </aside>
  );
}

export function Shortcuts({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="shortcuts-dialog"
      onCancel={onClose}
      aria-labelledby="shortcuts-title"
    >
      <header>
        <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
        <button className="icon-action" aria-label="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      {[
        [
          "Navigation",
          [
            ["Quick Open", "⌘ K"],
            ["Switch Quick Open mode", "Tab"],
            ["Switch editor tab", "⌘ 1–9"],
          ],
        ],
        [
          "Documents",
          [
            ["Create document", "⌘ N"],
            ["Open file", "⌘ O"],
            ["Save", "⌘ S"],
            ["Close tab", "⌘ W"],
          ],
        ],
        [
          "Editing",
          [
            ["Submit AI instructions", "⌘ Enter"],
            ["Undo", "⌘ Z"],
          ],
        ],
        ["Application", [["Settings", "⌘ ,"]]],
      ].map(([heading, rows]) => (
        <section key={heading as string}>
          <h3>{heading as string}</h3>
          {(rows as string[][]).map(([label, key]) => (
            <div key={label}>
              <span>{label}</span>
              <kbd>{key}</kbd>
            </div>
          ))}
        </section>
      ))}
    </dialog>
  );
}
