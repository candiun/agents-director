import {
  selectionMenuPosition,
  type MenuPosition,
} from "./selectionMenuPosition";
import { DocumentInspector } from "./DocumentInspector";
import { usePointerDrag } from "../shared/usePointerDrag";
import type {
  AIActionRequest,
  EditorReview as EditorReviewState,
  ReviewActions,
  SelectionRequest,
  PromptFocusRequest,
} from "../ai/types";
import {
  Blocks,
  CodeXml,
  Copy,
  Ellipsis,
  Eye,
  GitBranch,
  Minimize2,
  PanelRight,
  Pencil,
  Upload,
  WandSparkles,
} from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  MarkdownEditor,
  type EditorHandle,
  type EditorSelection,
} from "./MarkdownEditor";
import { RenderedMarkdown } from "./RenderedMarkdown";
import type { Statistics } from "./documentAnalysis";
import AnalysisWorker from "./documentAnalysis.worker?worker&inline";
import { skillFrontmatter } from "../composition/frontmatter";
import { TemplateMenu } from "../shared/TemplateMenu";
import { AIAssistant } from "../ai/AIAssistant";
import { EditorReview } from "../ai/EditorReview";
import type { ReferenceDocument } from "../composition/types";

interface Props {
  active?: boolean;
  onMergeApplied?: () => void;
  content: string;
  base: string;
  onEdit: (text: string) => void;
  readOnly?: boolean;
  rendered: boolean;
  setRendered: (value: boolean) => void;
  status: string;
  referenceOpen?: boolean;
  insertion?: string;
  onInsertionDone?: () => void;
  onExport?: () => void;
  onFork?: () => void;
  onCreateSnippet?: (content: string) => void;
  frontmatter?: boolean;
  aiOpen?: boolean;
  aiFocusRequest?: PromptFocusRequest;
  onAIFocusHandled?: () => void;
  aiActionRequest?: AIActionRequest;
  onAIActionHandled?: (id: number) => void;
  documentName?: string;
  documentKey?: string;
  reference?: ReferenceDocument;
  aiMerge?: (ReferenceDocument & { selected: boolean }) | null;
  aiSourceRewrite?: ReferenceDocument;
  reviewActions?: ReviewActions;
  onReviewActive?: (active: boolean) => void;
  onToggleAI?: () => void;
  onChooseReference?: () => void;
  onAISettings?: (section: "providers" | "prompts") => void;
  settingsRevision?: number;
}

export function DocumentEditor({
  active = true,
  onMergeApplied,
  content,
  base,
  onEdit,
  readOnly = false,
  rendered,
  setRendered,
  status,
  referenceOpen = false,
  insertion,
  onInsertionDone,
  onExport,
  onFork,
  onCreateSnippet,
  frontmatter = false,
  aiOpen = false,
  aiFocusRequest,
  onAIFocusHandled,
  aiActionRequest,
  onAIActionHandled,
  documentName = "Document",
  documentKey = documentName,
  reference,
  aiMerge,
  aiSourceRewrite,
  reviewActions,
  onReviewActive,
  onToggleAI,
  onChooseReference,
  onAISettings,
  settingsRevision = 0,
}: Props) {
  const startDrag = usePointerDrag();
  const editor = useRef<EditorHandle>(null);
  const editorArea = useRef<HTMLDivElement>(null);
  const aiActivated = useRef(false);
  if (aiOpen) aiActivated.current = true;
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const pendingLine = useRef<number | null>(null);
  const pendingEvidence = useRef<{
    snapshot: string;
    excerpt: string;
    draft: string;
  } | null>(null);
  const evidenceFrame = useRef(0);
  const tokenInfo = useRef<HTMLParagraphElement>(null);
  const tokenInfoId = useId();
  const [tokenInfoOpen, setTokenInfoOpen] = useState(false);
  const [actionsMenu, setActionsMenu] = useState<MenuPosition>();
  const [selection, setSelection] = useState<EditorSelection>({
    text: "",
    line: 1,
    column: 1,
    start: 0,
    end: 0,
  });
  const [selectionRequest, setSelectionRequest] = useState<SelectionRequest>();
  const selectionRequestId = useRef(0);
  const [selectionMenu, setSelectionMenu] = useState<MenuPosition>();
  const selectionMenuDismissed = useRef(false);
  const [review, setReview] = useState<EditorReviewState>();
  const applyReview = useCallback(
    (base: string, next: string) =>
      editor.current?.applyProposal(base, next) ?? false,
    [],
  );
  const navigateEvidence = useCallback(
    (snapshot: string, excerpt: string) => {
      window.cancelAnimationFrame(evidenceFrame.current);
      pendingEvidence.current = null;
      if (!active || review) return false;
      const found =
        editor.current?.showEvidence(snapshot, excerpt, content, !rendered) ??
        false;
      if (!found) return false;
      if (rendered) {
        pendingEvidence.current = { snapshot, excerpt, draft: content };
        setRendered(false);
      }
      return true;
    },
    [active, content, rendered, review, setRendered],
  );
  const handleReview = useCallback(
    (next: EditorReviewState | undefined) => {
      if (next) setActionsMenu(undefined);
      setReview(next);
      onReviewActive?.(!!next);
    },
    [onReviewActive],
  );
  const [stats, setStats] = useState<Statistics>();
  // prettier-ignore
  const [visible, setVisible] = useState(() => localStorage.getItem("inspector.visible") === "true");
  const [width, setWidth] = useState(
    () => Number(localStorage.getItem("inspector.width")) || 260,
  );
  const [toast, setToast] = useState("");
  const [analysisError, setAnalysisError] = useState("");

  useEffect(() => {
    if (active) editor.current?.measure();
  }, [active]);

  useEffect(() => {
    const instance = new AnalysisWorker();
    worker.current = instance;
    instance.onerror = (event) =>
      setAnalysisError(
        `Document analysis unavailable: ${event.message || "worker failed"}`,
      );
    instance.onmessage = (
      event: MessageEvent<{ id: number; stats: Statistics }>,
    ) => {
      if (event.data.id === request.current) setStats(event.data.stats);
    };
    return () => {
      worker.current = null;
      instance.terminate();
    };
  }, []);

  useEffect(() => {
    const id = ++request.current;
    const timer = window.setTimeout(
      () =>
        worker.current?.postMessage({
          id,
          content,
          base,
          selected: selection.text,
        }),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [content, base, selection.text]);

  useEffect(() => {
    if (!rendered && pendingLine.current !== null) {
      const line = pendingLine.current;
      pendingLine.current = null;
      window.requestAnimationFrame(() => editor.current?.goToLine(line));
    }
  }, [rendered]);

  useEffect(() => {
    if (!active || review) {
      pendingEvidence.current = null;
      return;
    }
    if (rendered || !pendingEvidence.current) return;
    const target = pendingEvidence.current;
    pendingEvidence.current = null;
    const frame = window.requestAnimationFrame(() => {
      if (
        !editor.current?.showEvidence(
          target.snapshot,
          target.excerpt,
          target.draft,
        )
      ) {
        setToast("This evidence is no longer available in the document.");
      }
    });
    evidenceFrame.current = frame;
    return () => window.cancelAnimationFrame(frame);
  }, [active, rendered, review]);

  useEffect(() => {
    if (
      readOnly ||
      rendered ||
      insertion !== undefined ||
      !selection.text.trim()
    ) {
      setSelectionMenu(undefined);
      return;
    }

    selectionMenuDismissed.current = false;
    let frame = 0;
    function updatePosition() {
      if (selectionMenuDismissed.current) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const anchor = editor.current?.selectionAnchor();
        const area = editorArea.current?.getBoundingClientRect();
        setSelectionMenu(selectionMenuPosition(anchor, area));
      });
    }
    updatePosition();
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [selection, readOnly, rendered, insertion]);

  useEffect(() => {
    if (!selectionMenu) return;
    function dismiss(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (
        event instanceof PointerEvent &&
        editorArea.current?.contains(event.target as Node)
      )
        return;
      selectionMenuDismissed.current = true;
      setSelectionMenu(undefined);
    }
    window.addEventListener("keydown", dismiss);
    window.addEventListener("pointerdown", dismiss);
    return () => {
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("pointerdown", dismiss);
    };
  }, [selectionMenu]);

  function requestSelectionAction(action: SelectionRequest["action"]) {
    setSelectionRequest({
      id: ++selectionRequestId.current,
      action,
      selection: { ...selection },
      base: content,
    });
    selectionMenuDismissed.current = true;
    setSelectionMenu(undefined);
    if (!aiOpen) onToggleAI?.();
  }

  useEffect(() => {
    if (!active) return;
    function toggle() {
      toggleInspector(!visible);
    }
    window.addEventListener("toggle-inspector", toggle);
    return () => window.removeEventListener("toggle-inspector", toggle);
  }, [visible, active]);

  useEffect(() => {
    if (!active || insertion === undefined) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onInsertionDone?.();
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, insertion, onInsertionDone]);

  const copy = useCallback(async () => {
    try {
      await writeText(content);
      setToast("Copied");
    } catch (reason) {
      setToast(`Copy failed: ${String(reason)}`);
    }
  }, [content]);

  useEffect(() => {
    if (!active) return;
    function shortcut(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "i"
      ) {
        event.preventDefault();
        toggleInspector(!visible);
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "x"
      ) {
        event.preventDefault();
        setRendered(!rendered);
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "c"
      ) {
        event.preventDefault();
        void copy();
      }
    }
    function copyFromToolbar() {
      void copy();
    }
    window.addEventListener("keydown", shortcut);
    window.addEventListener("copy-document", copyFromToolbar);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("copy-document", copyFromToolbar);
    };
  }, [copy, visible, rendered, setRendered, active]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!tokenInfoOpen) return;
    function dismiss(event: PointerEvent) {
      if (!tokenInfo.current?.contains(event.target as Node))
        setTokenInfoOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") setTokenInfoOpen(false);
    }
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", escape);
    };
  }, [tokenInfoOpen]);

  function toggleInspector(next: boolean) {
    setVisible(next);
    try {
      localStorage.setItem("inspector.visible", String(next));
    } catch {
      /* Keep the current session usable. */
    }
  }

  function resize(event: React.PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    function move(moveEvent: PointerEvent) {
      setWidth(
        Math.max(220, Math.min(500, startWidth + startX - moveEvent.clientX)),
      );
    }
    startDrag(move);
  }

  useEffect(() => {
    try {
      localStorage.setItem("inspector.width", String(width));
    } catch {
      /* Keep the current session usable. */
    }
  }, [width]);

  const frontmatterData =
    rendered && frontmatter ? skillFrontmatter(content) : undefined;

  return (
    <>
      <div className="editor-layout">
        <div className="editor-area" ref={editorArea}>
          {!review && (
            <div className="editor-actions">
              <button
                className="icon-action"
                title="Copy document (⇧⌘C)"
                aria-label="Copy document (⇧⌘C)"
                onClick={() => void copy()}
              >
                <Copy size={16} />
              </button>
              <button
                className="icon-action"
                title={
                  rendered
                    ? "View Markdown source (⇧⌘X)"
                    : "View rendered Markdown (⇧⌘X)"
                }
                aria-label={
                  rendered
                    ? "View Markdown source (⇧⌘X)"
                    : "View rendered Markdown (⇧⌘X)"
                }
                onClick={() => setRendered(!rendered)}
              >
                {rendered ? <CodeXml size={16} /> : <Eye size={16} />}
              </button>
              {(onFork || onExport) && (
                <button
                  className="icon-action"
                  title="Document actions"
                  aria-label="Document actions"
                  aria-haspopup="menu"
                  aria-expanded={!!actionsMenu}
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setActionsMenu({ x: rect.right - 160, y: rect.bottom });
                  }}
                >
                  <Ellipsis size={16} />
                </button>
              )}
            </div>
          )}
          {!review && actionsMenu && (
            <TemplateMenu
              name="document"
              x={actionsMenu.x}
              y={actionsMenu.y}
              onClose={() => setActionsMenu(undefined)}
              actions={[
                ...(onFork
                  ? [
                      {
                        label: "Fork",
                        icon: GitBranch,
                        onSelect: () => {
                          setActionsMenu(undefined);
                          onFork();
                        },
                      },
                    ]
                  : []),
                ...(onExport
                  ? [
                      {
                        label: "Export",
                        icon: Upload,
                        onSelect: () => {
                          setActionsMenu(undefined);
                          onExport();
                        },
                      },
                    ]
                  : []),
              ]}
            />
          )}
          <div className="editor-source" hidden={rendered || !!review}>
            <MarkdownEditor
              editorRef={editor}
              initial={content}
              readOnly={readOnly}
              onEdit={onEdit}
              onSelection={setSelection}
              insertion={insertion}
              onInsertionDone={onInsertionDone}
            />
          </div>
          {review && <EditorReview review={review} />}
          {selectionMenu && !review && (
            <div
              className="selection-toolbar editor-selection-toolbar"
              role="toolbar"
              aria-label="Actions for selected text"
              style={{ left: selectionMenu.x, top: selectionMenu.y }}
              onMouseDown={(event) => event.preventDefault()}
            >
              <button
                type="button"
                title="Improve wording. Sends the selection to the configured AI provider, which may be remote."
                onClick={() => requestSelectionAction("improve")}
              >
                <WandSparkles size={15} aria-hidden="true" /> Improve
              </button>
              <button
                type="button"
                title="Reduce token usage for the document. Sends its content to the configured AI provider, which may be remote."
                onClick={() => requestSelectionAction("reduce")}
              >
                <Minimize2 size={15} aria-hidden="true" /> Reduce token usage
              </button>
              <button
                type="button"
                title="Rewrite selection with custom instructions"
                onClick={() => requestSelectionAction("custom")}
              >
                <Pencil size={15} aria-hidden="true" /> Rewrite…
              </button>
              {onCreateSnippet && (
                <button
                  type="button"
                  onClick={() => {
                    onCreateSnippet(selection.text);
                    selectionMenuDismissed.current = true;
                    setSelectionMenu(undefined);
                  }}
                >
                  <Blocks size={15} aria-hidden="true" /> Create snippet
                </button>
              )}
            </div>
          )}
          {rendered && !review && (
            <div className="rendered-document">
              {frontmatterData && frontmatterData.fields.length > 0 && (
                <dl className="skill-metadata">
                  {frontmatterData.fields.map(([name, value]) => (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <RenderedMarkdown content={frontmatterData?.body ?? content} />
            </div>
          )}
          {insertion !== undefined && (
            <div className="insertion-hint">
              Choose where to insert the selected content.{" "}
              <button onClick={onInsertionDone}>Cancel</button>
            </div>
          )}
          {toast && (
            <div className="copy-toast" role="status">
              {toast}
            </div>
          )}
        </div>
        {!readOnly && aiActivated.current && reviewActions && (
          <AIAssistant
            documentKey={documentKey}
            visible={aiOpen}
            selectionRequest={selectionRequest}
            focusRequest={aiFocusRequest}
            onFocusHandled={onAIFocusHandled}
            actionRequest={aiActionRequest}
            onActionHandled={onAIActionHandled}
            name={documentName}
            content={content}
            selection={selection}
            reference={reference}
            merge={aiMerge}
            sourceRewrite={aiSourceRewrite}
            reviewActions={reviewActions}
            onReview={handleReview}
            onApply={applyReview}
            onNavigateEvidence={navigateEvidence}
            settingsRevision={settingsRevision}
            onClose={() => onToggleAI?.()}
            onChooseReference={() => onChooseReference?.()}
            onMergeApplied={() => onMergeApplied?.()}
            onSettings={(section) => onAISettings?.(section)}
          />
        )}
        {visible && !referenceOpen && !aiOpen && (
          <DocumentInspector
            width={width}
            resize={resize}
            documentKey={documentKey}
            cursorLine={selection.line}
            hasSelection={selection.text.length > 0}
            onClose={() => toggleInspector(false)}
            stats={stats}
            tokenInfo={tokenInfo}
            tokenInfoId={tokenInfoId}
            tokenInfoOpen={tokenInfoOpen}
            setTokenInfoOpen={setTokenInfoOpen}
            onHeading={(line) => {
              if (rendered) {
                pendingLine.current = line;
                setRendered(false);
              } else editor.current?.goToLine(line);
            }}
          />
        )}
      </div>
      <footer className="editor-status">
        <span>Markdown</span>
        <span>
          Ln {selection.line}, Col {selection.column}
        </span>
        <span>{stats?.lines ?? 1} lines</span>
        <span>{stats?.bytes ?? 0} bytes</span>
        <button
          onClick={() => {
            toggleInspector(true);
          }}
        >
          {stats
            ? `~${stats.tokens.toLocaleString()} tokens`
            : analysisError || "Estimating…"}
        </button>
        <span>{status}</span>
        <button
          className="icon-action"
          title={visible ? "Close inspector" : "Open inspector"}
          aria-label={visible ? "Close inspector" : "Open inspector"}
          onClick={() => toggleInspector(!visible)}
        >
          <PanelRight size={15} />
        </button>
      </footer>
    </>
  );
}
