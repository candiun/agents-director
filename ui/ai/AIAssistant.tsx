import systemPrompt from "../../templates/ai-system-prompt.txt?raw";
import { AIChangeReview } from "./AIChangeReview";
import { useAIRequest } from "./useAIRequest";
import { library } from "../library";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  ChevronDown,
  Ellipsis,
  FileText,
  Sparkles,
  TextSelect,
  GitMerge,
  MessageSquare,
  Minimize2,
  Pencil,
  Square,
  WandSparkles,
  X,
} from "lucide-react";
import {
  getPrompt,
  loadPrompts,
  operations,
  resolvePrompt,
  type Operation,
} from "./aiPrompts";
import type { Provider, ReviewActions, SelectionRequest } from "./types";
import type { EditorSelection } from "../editor/MarkdownEditor";
import type { ReferenceDocument } from "../composition/types";
import AnalysisWorker from "../editor/documentAnalysis.worker?worker&inline";

interface Props {
  documentKey: string;
  visible: boolean;
  selectionRequest?: SelectionRequest;
  name: string;
  content: string;
  selection: EditorSelection;
  reference?: ReferenceDocument;
  merge?: ReferenceDocument & { selected: boolean };
  sourceRewrite?: ReferenceDocument;
  onApply: (base: string, content: string) => boolean;
  onNavigate: (line: number) => void;
  onClose: () => void;
  onSettings: (section: "providers" | "prompts") => void;
  onReview: (review: import("./types").EditorReview | undefined) => void;
  reviewActions: ReviewActions;
  settingsRevision: number;
}
const actionIcons = {
  improve: WandSparkles,
  reduce: Minimize2,
  rewrite: Pencil,
  merge: GitMerge,
  custom: MessageSquare,
};
export function AIAssistant({
  documentKey,
  visible,
  selectionRequest,
  name,
  content,
  selection,
  reference,
  merge,
  sourceRewrite,
  onApply,
  onNavigate,
  onClose,
  onSettings,
  onReview,
  reviewActions,
  settingsRevision,
}: Props) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [providerLoadError, setProviderLoadError] = useState(false);
  const [providerId, setProviderId] = useState<number>();
  const [promptsReady, setPromptsReady] = useState(false);
  const [operation, setOperation] = useState<Operation>("improve");
  const [instruction, setInstruction] = useState("");
  const [includeReference, setIncludeReference] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [operationOpen, setOperationOpen] = useState(false);
  const [inspectContext, setInspectContext] = useState(false);
  const [mergeEntire, setMergeEntire] = useState(false);
  const {
    busy,
    listening,
    status,
    setStatus,
    proposal,
    setProposal,
    accepted,
    setAccepted,
    parts,
    start,
    cancel,
  } = useAIRequest(documentKey);
  const [counts, setCounts] = useState<{
    original: number;
    proposed: number;
  }>();
  const [inputTokens, setInputTokens] = useState<number>();
  const [targetTokens, setTargetTokens] = useState("");
  const [rewriteReference, setRewriteReference] = useState(false);
  const [snippetTitle, setSnippetTitle] = useState("");
  const [selectionOverride, setSelectionOverride] =
    useState<SelectionRequest>();
  const handledSelection = useRef<number | undefined>(undefined);
  const lastRequest = useRef<Parameters<typeof start>[0] | undefined>(
    undefined,
  );
  const instructionInput = useRef<HTMLTextAreaElement>(null);
  const worker = useRef<Worker | null>(null);
  const provider = providers.find((p) => p.id === providerId);
  const source = mergeEntire && reference ? reference : (merge ?? reference);
  useEffect(() => {
    if (merge) {
      setOperation("merge");
      setRewriteReference(false);
      setIncludeReference(true);
      setMergeEntire(false);
    }
  }, [merge]);
  useEffect(() => {
    if (sourceRewrite) {
      setOperation("rewrite");
      setRewriteReference(true);
      setSnippetTitle(sourceRewrite.title);
    }
  }, [sourceRewrite]);
  useEffect(() => {
    if (!selectionRequest || handledSelection.current === selectionRequest.id)
      return;

    handledSelection.current = selectionRequest.id;
    setOperation("rewrite");
    setRewriteReference(false);
    setSelectionOverride(selectionRequest);
    setInstruction(
      selectionRequest.action === "improve"
        ? "Improve wording while preserving the meaning."
        : selectionRequest.action === "concise"
          ? "Make this concise without losing requirements."
          : "",
    );
    if (selectionRequest.action === "custom") {
      requestAnimationFrame(() => instructionInput.current?.focus());
    }
  }, [selectionRequest]);
  useEffect(() => {
    if (
      !proposal &&
      !busy &&
      selectionOverride &&
      selection.text &&
      (selection.start !== selectionOverride.selection.start ||
        selection.end !== selectionOverride.selection.end)
    ) {
      setSelectionOverride(undefined);
    }
  }, [selection, selectionOverride, proposal, busy]);
  useEffect(() => {
    function refresh() {
      void invoke<Provider[]>("ai_providers")
        .then((items) => {
          setProviders(items);
          setProviderId((previous) =>
            items.some((p) => p.id === previous)
              ? previous
              : (items.find((p) => p.is_default) ?? items[0])?.id,
          );
          setProviderLoadError(false);
          setProvidersLoaded(true);
        })
        .catch((reason) => {
          setProviderLoadError(true);
          setProvidersLoaded(true);
          setStatus(String(reason));
        });
      void loadPrompts()
        .then(() => setPromptsReady(true))
        .catch((reason) => {
          setPromptsReady(false);
          setStatus(String(reason));
        });
    }
    refresh();
  }, [settingsRevision, setStatus]);
  useEffect(() => {
    const instance = new AnalysisWorker();
    worker.current = instance;
    instance.onmessage = (event) => {
      if (event.data.id === 1)
        setCounts({
          original: event.data.stats.baseTokens,
          proposed: event.data.stats.tokens,
        });
      else setInputTokens(event.data.stats.tokens);
    };
    return () => {
      worker.current = null;
      instance.terminate();
    };
  }, []);
  useEffect(() => {
    if (proposal)
      worker.current?.postMessage({
        id: 1,
        content: (() => {
          let n = 0;
          return parts
            .map(
              (part) =>
                part.unchanged ??
                (accepted[n++] ? part.change!.next : part.change!.old),
            )
            .join("");
        })(),
        base: proposal.base,
        selected: "",
      });
  }, [proposal, parts, accepted]);
  function context() {
    const values: Record<string, string> = {
      document: content,
      document_name: name,
      selection: rewriteReference
        ? (sourceRewrite?.content ?? "")
        : (selectionOverride?.selection.text ?? selection.text),
      reference: includeReference ? (source?.content ?? "") : "",
      reference_name: includeReference ? (source?.title ?? "") : "",
      user_instruction: instruction,
      target_tokens: targetTokens,
    };
    return Object.fromEntries(
      operations[operation].variables.map((key) => [key, values[key] ?? ""]),
    );
  }
  function resolved() {
    return resolvePrompt(operation, context());
  }
  async function send() {
    if (!provider || busy) return;
    try {
      if (
        operation === "rewrite" &&
        !rewriteReference &&
        selectionOverride &&
        content !== selectionOverride.base
      ) {
        throw new Error("The document changed. Select the passage again.");
      }
      resolved();
      const request: Parameters<typeof start>[0] = {
        providerId: provider.id,
        template: getPrompt(operation),
        context: context(),
        snapshot: {
          base: content,
          operation,
          selection: { ...(selectionOverride?.selection ?? selection) },
          source:
            operation === "rewrite" && rewriteReference
              ? sourceRewrite
              : undefined,
        },
      };
      lastRequest.current = request;
      await start(request);
    } catch (reason) {
      setStatus(String(reason));
    }
  }
  function regenerate() {
    const previous = lastRequest.current;
    if (!previous) return;
    const target = previous.snapshot.selection;
    if (
      previous.snapshot.operation === "rewrite" &&
      !previous.snapshot.source &&
      content.slice(target.start, target.end) !== target.text
    ) {
      setStatus("Select the passage again before regenerating.");
      return;
    }
    const next = {
      ...previous,
      context: { ...previous.context },
      snapshot: { ...previous.snapshot, base: content },
    };
    if ("document" in next.context) next.context.document = content;
    lastRequest.current = next;
    setProposal(undefined);
    void start(next);
  }
  const local = (() => {
    try {
      return ["localhost", "127.0.0.1", "[::1]"].includes(
        new URL(provider?.endpoint ?? "").hostname,
      );
    } catch {
      return false;
    }
  })();
  let promptPreview = "";
  try {
    promptPreview = resolved();
  } catch (reason) {
    promptPreview = String(reason);
  }
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        worker.current?.postMessage({
          id: 2,
          content: systemPrompt + "\n" + promptPreview,
          base: "",
          selected: "",
        }),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [promptPreview]);
  const selectedText = rewriteReference
    ? (sourceRewrite?.content ?? "")
    : (selectionOverride?.selection.text ?? selection.text);
  const ready =
    !!provider?.model.trim() &&
    promptsReady &&
    listening &&
    (operation !== "rewrite" || !!selectedText.trim()) &&
    (operation !== "merge" || !!source?.content.trim()) &&
    (operation !== "custom" || !!instruction.trim());
  const placeholders: Record<Operation, string> = {
    improve: "Anything specific to improve?",
    reduce: "Optional target or constraints…",
    rewrite: "How should this be rewritten?",
    merge: "Anything specific to preserve?",
    custom: "What would you like to change?",
  };
  const Icon = actionIcons[operation];

  useEffect(() => {
    onReview(
      visible && proposal ? { proposal, parts, accepted, counts } : undefined,
    );
    return () => onReview(undefined);
  }, [visible, proposal, parts, accepted, counts, onReview]);

  return (
    <section
      className="ai-assistant"
      hidden={!visible}
      aria-label="AI Assistant"
    >
      <header>
        <strong>
          <Sparkles size={16} /> {proposal ? "Review changes" : "AI Assistant"}
        </strong>
        <div className="ai-header-actions">
          <div className="ai-menu-wrap">
            <button
              className="icon-action"
              title="AI options"
              aria-label="AI options"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Ellipsis size={17} />
            </button>
            {menuOpen && (
              <div className="ai-popover" role="menu">
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSettings("providers");
                  }}
                >
                  AI Provider Settings
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSettings("prompts");
                  }}
                >
                  Edit AI Prompts
                </button>
                {provider?.id === -1 && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      void library
                        .openSource("https://chatgpt.com/settings/usage")
                        .catch((reason) => setStatus(String(reason)));
                    }}
                  >
                    Manage Usage
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            className="icon-action"
            title="Close AI Assistant"
            aria-label="Close AI Assistant"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
      </header>
      {proposal ? (
        <AIChangeReview
          proposal={proposal}
          parts={parts}
          content={content}
          counts={counts}
          accepted={accepted}
          setAccepted={setAccepted}
          status={status}
          setStatus={setStatus}
          snippetTitle={snippetTitle}
          setSnippetTitle={setSnippetTitle}
          setProposal={setProposal}
          onApply={onApply}
          onNavigate={onNavigate}
          reviewActions={reviewActions}
          onRegenerate={lastRequest.current ? regenerate : undefined}
        />
      ) : !provider ? (
        <div className="ai-content">
          <p role="status">
            {!providersLoaded
              ? "Loading providers…"
              : providerLoadError
                ? "Providers unavailable."
                : "No provider configured."}
          </p>
          {status && <p role="status">{status}</p>}
        </div>
      ) : (
        <div className="ai-workspace">
          <div className="ai-main">
            <div className="ai-menu-wrap">
              <button
                className="ai-operation"
                aria-expanded={operationOpen}
                onClick={() => setOperationOpen(!operationOpen)}
              >
                <Icon size={16} /> {operations[operation].name}{" "}
                <ChevronDown size={15} />
              </button>
              {operationOpen && (
                <div className="ai-popover" role="menu">
                  {(Object.keys(actionIcons) as Operation[]).map((action) => {
                    const ActionIcon = actionIcons[action];
                    return (
                      <button
                        key={action}
                        role="menuitem"
                        onClick={() => {
                          setOperation(action);
                          setRewriteReference(false);
                          if (action === "merge") setIncludeReference(true);
                          setOperationOpen(false);
                        }}
                      >
                        <ActionIcon size={15} /> {operations[action].name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {operation === "rewrite" && !selectedText.trim() && (
              <p className="ai-muted">Select text in the editor to rewrite.</p>
            )}
            {operation === "merge" && !source?.content.trim() && (
              <p className="ai-muted">Open a reference to merge its content.</p>
            )}
            {busy && (
              <p className="ai-progress" role="status">
                <span className="ai-spinner" />
                {operations[operation].name}…
              </p>
            )}
            {!busy && status && (
              <p role="status" className="ai-muted">
                {status}
              </p>
            )}
          </div>
          <div className="ai-composer">
            <div className="ai-chips">
              {operation !== "rewrite" && (
                <span title={name}>
                  <FileText size={13} /> {name}
                </span>
              )}
              {operation === "rewrite" && selectedText && (
                <span
                  title={
                    rewriteReference ? sourceRewrite?.title : "Selected text"
                  }
                >
                  <TextSelect size={13} /> Selection ·{" "}
                  {selectedText.split("\n").length} lines
                </span>
              )}
              {operation === "merge" && source && (
                <span title={source.title}>
                  <BookOpen size={13} /> {source.title} ·{" "}
                  {merge?.selected && !mergeEntire
                    ? "Selection"
                    : "Entire reference"}
                </span>
              )}
              {operation === "merge" && merge?.selected && reference && (
                <button
                  className="ai-scope"
                  onClick={() => setMergeEntire(!mergeEntire)}
                >
                  {mergeEntire ? "Use selection" : "Use entire reference"}
                </button>
              )}
              <button
                className="ai-scope"
                aria-expanded={inspectContext}
                onClick={() => setInspectContext(!inspectContext)}
              >
                {inspectContext ? "Hide context" : "Inspect context"}
              </button>
              {inputTokens !== undefined && (
                <span title="Estimated request tokens">
                  ~{inputTokens.toLocaleString()} tokens
                </span>
              )}
            </div>
            {inspectContext && (
              <div className="ai-context-preview">
                <pre>{operation === "rewrite" ? selectedText : content}</pre>
                {operation === "merge" && source && <pre>{source.content}</pre>}
              </div>
            )}
            {operation === "reduce" && (
              <label className="ai-target">
                Target tokens{" "}
                <input
                  aria-label="Target tokens (optional)"
                  type="number"
                  min="1"
                  value={targetTokens}
                  onChange={(event) => setTargetTokens(event.target.value)}
                  placeholder="Optional"
                />
              </label>
            )}
            <textarea
              ref={instructionInput}
              value={instruction}
              onChange={(event) => {
                setInstruction(event.target.value);
                event.currentTarget.style.height = "auto";
                event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 150)}px`;
              }}
              placeholder={placeholders[operation]}
              onKeyDown={(event) => {
                if (
                  (event.metaKey || event.ctrlKey) &&
                  event.key === "Enter" &&
                  ready &&
                  !busy
                ) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <div className="ai-composer-footer">
              <label
                className="ai-provider-select"
                title={provider.name + " · " + provider.model}
              >
                <span className="sr-only">Provider and model</span>
                <select
                  value={providerId ?? ""}
                  onChange={(event) =>
                    setProviderId(Number(event.target.value))
                  }
                >
                  {providers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.model}
                    </option>
                  ))}
                </select>
              </label>
              {busy ? (
                <button
                  className="ai-submit"
                  title="Stop generation"
                  aria-label="Stop generation"
                  onClick={cancel}
                >
                  <Square size={15} />
                </button>
              ) : (
                <button
                  className="ai-submit"
                  disabled={!ready}
                  title={`${operations[operation].name} (⌘ Enter)`}
                  aria-label={operations[operation].name}
                  onClick={() => void send()}
                >
                  <ArrowUp size={17} />
                </button>
              )}
            </div>
          </div>
          <p className="ai-disclosure">
            {provider.id === -1 || !local
              ? `Remote inference · Content is sent to ${provider.name}.`
              : `Local inference · ${provider.name}.`}
          </p>
        </div>
      )}
    </section>
  );
}
