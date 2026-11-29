import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CodeXml,
  FileText,
  FlaskConical,
  Folder,
  FolderOpen,
  GitCompareArrows,
  History,
  Layers,
  Play,
  Sparkles,
  SquarePen,
  X,
} from "lucide-react";
import "./introduction.css";

const pages = [
  {
    title: "Compare your instructions",
    description:
      "Compare two versions of your AI instructions side by side. Edit independent copies of AGENTS.md, CLAUDE.md or SKILL.md without changing your original files.",
  },
  {
    title: "Bring your own context",
    description:
      "Add files or folders as temporary, read-only snapshots. Choose which folder files to share with both candidates.",
  },
  {
    title: "Run both and compare",
    description:
      "Run the same task with both instruction versions. Compare their independent responses and inspect meaningful differences.",
  },
  {
    title: "Iterate and improve",
    description:
      "Refine your instructions and run another fresh pass. Revisit earlier results or restore previous instruction versions at any time during the session.",
  },
];

function Badge({ variant }: { variant: "A" | "B" }) {
  return (
    <span className={`intro-badge intro-${variant.toLowerCase()}`}>
      {variant}
    </span>
  );
}

function EditorIllustration() {
  return (
    <div className="intro-editors">
      {(["A", "B"] as const).map((variant) => (
        <div
          className={`intro-card intro-editor intro-editor-${variant.toLowerCase()}`}
          key={variant}
        >
          <div className="intro-card-head">
            <Badge variant={variant} />
            <strong>AGENTS.md</strong>
          </div>
          <div className="intro-editor-lines">
            {[
              "# Architecture",
              "",
              "- Prefer composition.",
              variant === "A"
                ? "- Use protocols for services."
                : "- Add protocols only when needed.",
              "- Write unit tests.",
            ].map((line, index) => (
              <div
                className={
                  index === 3
                    ? `intro-diff intro-diff-${variant.toLowerCase()}`
                    : ""
                }
                key={index}
              >
                <span>{index + 1}</span>
                <code>{line}</code>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ContextIllustration() {
  return (
    <div className="intro-context">
      <div className="intro-drop">
        <FolderOpen size={30} />
        <strong>Drop files or folders</strong>
        <span>or browse</span>
        <small>⌘K &nbsp; Quick Add</small>
      </div>
      <ArrowRight className="intro-connector" size={25} />
      <div className="intro-card intro-tree">
        <div className="intro-card-head">
          <Folder size={16} />
          <strong>Shared context</strong>
        </div>
        <div className="intro-tree-row selected">
          <span className="intro-check">✓</span>
          <CodeXml size={15} /> ImageCache.swift
        </div>
        <div className="intro-tree-row">
          <span className="intro-check">✓</span>
          <FileText size={15} /> CachePolicy.swift
        </div>
        <div className="intro-tree-row">
          <ChevronRight size={14} />
          <Folder size={15} /> Caching/
        </div>
        <div className="intro-tree-row">
          <span className="intro-check">✓</span>
          <FileText size={15} /> README.md
        </div>
      </div>
    </div>
  );
}

function ResponseIllustration() {
  return (
    <div className="intro-comparison">
      <div className="intro-task">
        <span>Implement an image caching service.</span>
        <span>
          <Play size={12} /> Run Both
        </span>
      </div>
      <div className="intro-task-arrows">
        <ArrowRight size={16} />
        <ArrowRight size={16} />
      </div>
      <div className="intro-responses">
        {(["A", "B"] as const).map((variant) => (
          <div className="intro-card intro-response" key={variant}>
            <div className="intro-card-head">
              <Badge variant={variant} />
              <strong>Response</strong>
            </div>
            <div className="intro-response-body">
              <pre className={`intro-code intro-code-${variant.toLowerCase()}`}>
                {variant === "A" ? (
                  <>
                    <span>protocol</span>
                    {" ImageCacheProtocol {\n  ...\n}\n\n"}
                    <span>actor</span>
                    {" ImageCache: ImageCacheProtocol {\n  ...\n}"}
                  </>
                ) : (
                  <>
                    <span>actor</span>
                    {" ImageCache {\n  ...\n}"}
                  </>
                )}
              </pre>
            </div>
          </div>
        ))}
        <div className="intro-card intro-differences">
          <div className="intro-card-head">
            <Sparkles size={16} />
            <strong>Key differences</strong>
          </div>
          <div className="intro-finding">
            <strong>
              <Layers size={15} /> Abstraction level
            </strong>
            <span>A introduces a protocol. B uses a concrete actor.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function IterationIllustration() {
  return (
    <div className="intro-iteration">
      <div className="intro-flow">
        <div className="intro-flow-steps">
          <div>
            <SquarePen />
            <strong>Edit</strong>
          </div>
          <ArrowRight className="intro-connector" />
          <div>
            <Play />
            <strong>Run</strong>
          </div>
          <ArrowRight className="intro-connector" />
          <div>
            <GitCompareArrows />
            <strong>Compare</strong>
          </div>
        </div>
        <svg className="intro-loop" viewBox="0 0 340 34" aria-hidden="true">
          <path d="M302 3v8q0 10-10 10H48q-10 0-10-10V3 M33 8l5-5 5 5" />
        </svg>
        <div className="intro-loop-label">Refine and repeat</div>
      </div>
      <div className="intro-card intro-passes">
        <div className="intro-card-head">
          <History size={16} />
          <strong>Passes (3)</strong>
          <ChevronDown size={15} />
        </div>
        <div className="selected">
          <i />
          Pass 3 (latest)
        </div>
        <div>
          <i />
          Pass 2
        </div>
        <div>
          <i />
          Pass 1
        </div>
      </div>
    </div>
  );
}

const illustrations = [
  EditorIllustration,
  ContextIllustration,
  ResponseIllustration,
  IterationIllustration,
];

export function PlaygroundIntroduction({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0);
  const [direction, setDirection] = useState(1);
  const Illustration = illustrations[page] ?? EditorIllustration;
  const currentPage = pages[page] ?? pages[0]!;

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.current?.showModal();
    return () => {
      previous?.focus();
    };
  }, []);

  function go(next: number) {
    if (next < 0 || next >= pages.length || next === page) return;
    setDirection(next > page ? 1 : -1);
    setPage(next);
  }

  return (
    <dialog
      ref={dialog}
      className="playground-introduction"
      aria-labelledby="intro-title"
      aria-describedby="intro-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
          return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          go(page + (event.key === "ArrowRight" ? 1 : -1));
        } else if (event.key === "Enter" && event.target === dialog.current) {
          event.preventDefault();
          if (page === 3) onClose();
          else go(page + 1);
        }
      }}
    >
      <header>
        <span className="intro-icon">
          <FlaskConical size={21} />
        </span>
        <strong>Playground</strong>
        <button
          className="intro-close"
          aria-label="Close introduction"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </header>
      <div
        className="intro-content"
        key={page}
        style={{ "--intro-direction": direction } as React.CSSProperties}
      >
        <h2 id="intro-title">{currentPage.title}</h2>
        <p id="intro-description">{currentPage.description}</p>
        <div className="intro-illustration" aria-hidden="true">
          <Illustration />
        </div>
      </div>
      <footer>
        <button className="intro-text-button" onClick={onClose}>
          Skip
        </button>
        <nav aria-label="Introduction pages">
          {pages.map((item, index) => (
            <button
              key={item.title}
              className={index === page ? "active" : ""}
              aria-label={`Page ${index + 1}: ${item.title}`}
              aria-current={index === page ? "step" : undefined}
              onClick={() => go(index)}
            />
          ))}
        </nav>
        <div className="intro-footer-right">
          {page > 0 && (
            <button className="intro-text-button" onClick={() => go(page - 1)}>
              Back
            </button>
          )}
          <button
            className="playground-primary"
            autoFocus
            onClick={() => (page === 3 ? onClose() : go(page + 1))}
          >
            {page === 3 ? (
              <>
                Get started <Check size={16} />
              </>
            ) : (
              <>
                Next <ArrowRight size={16} />
              </>
            )}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
