import systemPrompt from "../../templates/ai-system-prompt.txt?raw";
import { useDismissMenu } from "../shared/useDismissMenu";
import { ChoiceGrid } from "../shared/ChoiceGrid";
import { AIChangeReview } from "./AIChangeReview";
import { actionIcons } from "./operationIcons";
import { useAIRequest } from "./useAIRequest";
import { library } from "../library";
import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Ellipsis,
  FileText,
  Pencil,
  Sparkles,
  TextSelect,
  Square,
  X,
} from "lucide-react";
import {
  getPrompt,
  loadPrompts,
  operations,
  resolvePrompt,
  resolveTemplate,
  type Operation,
} from "./aiPrompts";
import { pendingPassages, reviewText, type Decision } from "./reviewRefinement";
import type {
  PromptFocusRequest,
  Provider,
  ReviewActions,
  SelectionRequest,
} from "./types";
import type { EditorSelection } from "../editor/MarkdownEditor";
import type { ReferenceDocument } from "../composition/types";
import AnalysisWorker from "../editor/documentAnalysis.worker?worker&inline";

interface Props {
  documentKey: string;
  visible: boolean;
  selectionRequest?: SelectionRequest;
  focusRequest?: PromptFocusRequest;
  onFocusHandled?: () => void;
  name: string;
  content: string;
  selection: EditorSelection;
  reference?: ReferenceDocument;
  merge?: (ReferenceDocument & { selected: boolean }) | null;
  sourceRewrite?: ReferenceDocument;
  onApply: (base: string, content: string) => boolean;
  onClose: () => void;
  onChooseReference: () => void;
  onMergeApplied: () => void;
  onSettings: (section: "providers" | "prompts") => void;
  onReview: (review: import("./types").EditorReview | undefined) => void;
  reviewActions: ReviewActions;
  settingsRevision: number;
}
export function AIAssistant({
  documentKey,
  visible,
  selectionRequest,
  focusRequest,
  onFocusHandled,
  name,
  content,
  selection,
  reference,
  merge,
  sourceRewrite,
  onApply,
  onClose,
  onChooseReference,
  onMergeApplied,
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
  const menuContainer = useDismissMenu(menuOpen && visible, setMenuOpen);
  const [mergeEntire, setMergeEntire] = useState(false);
  const {
    busy,
    listening,
    status,
    setStatus,
    proposal,
    setProposal,
    decisions,
    setDecisions,
    parts,
    history,
    requests,
    previous,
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
  const instructionInput = useRef<HTMLTextAreaElement>(null);
  const generatedInstruction = useRef("");
  const worker = useRef<Worker | null>(null);
  const provider = providers.find((p) => p.id === providerId);
  const source =
    merge === null
      ? undefined
      : mergeEntire && reference
        ? reference
        : (merge ?? reference);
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
    setOperation(selectionRequest.action === "reduce" ? "reduce" : "rewrite");
    setRewriteReference(false);
    setSelectionOverride(
      selectionRequest.action === "reduce" ? undefined : selectionRequest,
    );
    generatedInstruction.current =
      selectionRequest.action === "improve"
        ? "Improve wording while preserving the meaning."
        : "";
    setInstruction(generatedInstruction.current);
    if (selectionRequest.action === "custom") {
      requestAnimationFrame(() => instructionInput.current?.focus());
    }
  }, [selectionRequest]);
  useEffect(() => {
    if (!visible || !focusRequest || focusRequest.documentKey !== documentKey)
      return;
    if (focusRequest.custom && !proposal) {
      setOperation("custom");
      setRewriteReference(false);
      setSelectionOverride(undefined);
    }
    if (!provider) return;
    const frame = requestAnimationFrame(() => {
      instructionInput.current?.focus();
      onFocusHandled?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, focusRequest, documentKey, proposal, provider, onFocusHandled]);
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
        content: reviewText(parts, decisions),
        base: proposal.base,
        selected: "",
      });
  }, [proposal, parts, decisions]);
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
        instruction:
          instruction === generatedInstruction.current
            ? ""
            : instruction.trim(),
        onSuccess: () =>
          setInstruction((value) => (value === instruction ? "" : value)),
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
      await start(request);
    } catch (reason) {
      setStatus(String(reason));
    }
  }
  async function refine() {
    if (!provider || !proposal || busy || !instruction.trim()) return;
    if (content !== proposal.destination) {
      setStatus("The document changed. Start a new proposal before refining.");
      return;
    }
    const draft = reviewText(parts, decisions);
    const context = {
      document: draft,
      document_name: name,
      user_instruction: `${instruction}

Only revise the pending passages listed below. Preserve all other text exactly, including accepted and rejected changes. Return the complete document.
${JSON.stringify(pendingPassages(parts, decisions))}`,
    };
    try {
      resolveTemplate("custom", getPrompt("custom"), context);
      await start({
        providerId: provider.id,
        template: getPrompt("custom"),
        context,
        snapshot: { base: draft, operation: "custom", selection },
        instruction: instruction.trim(),
        refinement: { proposal, parts, decisions, requests },
        onSuccess: () =>
          setInstruction((value) => (value === instruction ? "" : value)),
      });
    } catch (reason) {
      setStatus(String(reason));
    }
  }
  const decide = useCallback(
    (index: number, decision: Decision) => {
      setDecisions((previous) =>
        previous.map((value, i) => (i === index ? decision : value)),
      );
    },
    [setDecisions],
  );
  const decideRemaining = useCallback(
    (decision: Decision) => {
      if (
        decision === "rejected" &&
        proposal &&
        (content !== proposal.destination || !decisions.includes("pending"))
      ) {
        setProposal(undefined);
        setStatus("Proposal rejected.");
        return;
      }
      setDecisions((previous) =>
        previous.map((value) => (value === "pending" ? decision : value)),
      );
    },
    [proposal, content, decisions, setDecisions, setProposal, setStatus],
  );
  const finishReview = useCallback(() => {
    if (
      !proposal ||
      content !== proposal.destination ||
      decisions.includes("pending")
    )
      return;
    const result = reviewText(parts, decisions);
    if (result === proposal.base) {
      setProposal(undefined);
      setStatus("No changes applied.");
    } else if (proposal.source) {
      setProposal(undefined);
      reviewActions.insert(result);
    } else if (onApply(proposal.base, result)) {
      if (proposal.operation === "merge") {
        onMergeApplied();
        setMergeEntire(false);
        setIncludeReference(false);
        setInstruction("");
      }
      setProposal(undefined);
      setStatus("");
    } else
      setStatus(
        "The document changed. Reject this proposal and generate again.",
      );
  }, [
    proposal,
    content,
    decisions,
    parts,
    onApply,
    onMergeApplied,
    reviewActions,
    setProposal,
    setStatus,
  ]);
  const finalizedProposal = useRef<typeof proposal>(undefined);
  useEffect(() => {
    if (
      !proposal ||
      busy ||
      !decisions.length ||
      decisions.includes("pending") ||
      content !== proposal.destination ||
      finalizedProposal.current === proposal
    )
      return;
    finalizedProposal.current = proposal;
    finishReview();
  }, [proposal, busy, decisions, content, finishReview]);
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
    (operation !== "rewrite" ||
      (!!selectedText.trim() && !!instruction.trim())) &&
    (operation !== "merge" || !!source?.content.trim()) &&
    (operation !== "custom" || !!instruction.trim());
  const refineReady =
    !!provider?.model.trim() &&
    promptsReady &&
    listening &&
    !!instruction.trim() &&
    !!proposal &&
    decisions.includes("pending") &&
    content === proposal.destination;
  const placeholders: Record<Operation, string> = {
    improve: "Anything specific to improve?",
    reduce: "Optional target or constraints…",
    rewrite: "How should this be rewritten?",
    merge: "Add any additional information…",
    custom: "What would you like to change?",
  };
  const submitLabels: Partial<Record<Operation, string>> = {
    improve: "Improve",
    reduce: "Reduce usage",
    merge: "Preview merge",
  };
  const submitLabel = proposal ? undefined : submitLabels[operation];
  useEffect(() => {
    onReview(
      visible && proposal
        ? {
            proposal,
            parts,
            decisions,
            counts,
            onDecision: decide,
            onRemaining: decideRemaining,
            stale: content !== proposal.destination,
            busy,
          }
        : undefined,
    );
    return () => onReview(undefined);
  }, [
    visible,
    proposal,
    parts,
    decisions,
    counts,
    onReview,
    decide,
    decideRemaining,
    content,
    busy,
  ]);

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
          <div className="ai-menu-wrap" ref={menuContainer}>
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
      {!provider ? (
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
          {proposal ? (
            <AIChangeReview
              proposal={proposal}
              parts={parts}
              decisions={decisions}
              counts={counts}
              requests={requests}
              history={history}
              status={status}
              snippetTitle={snippetTitle}
              setSnippetTitle={setSnippetTitle}
              stale={content !== proposal.destination}
              busy={busy}
              canReturn={history.length > 0}
              onPrevious={previous}
              setStatus={setStatus}
              reviewActions={reviewActions}
            />
          ) : (
            <div className="ai-main">
              <ChoiceGrid
                className="ai-action-grid"
                role="group"
                aria-label="AI actions"
              >
                {(Object.keys(actionIcons) as Operation[]).map((action) => {
                  const ActionIcon = actionIcons[action];
                  return (
                    <button
                      key={action}
                      aria-pressed={operation === action}
                      onClick={() => {
                        setOperation(action);
                        setRewriteReference(false);
                        if (action === "merge") setIncludeReference(true);
                        instructionInput.current?.focus();
                      }}
                    >
                      <ActionIcon size={15} /> {operations[action].name}
                    </button>
                  );
                })}
              </ChoiceGrid>
              {operation === "rewrite" && !selectedText.trim() && (
                <p className="ai-muted">
                  Select text in the editor to rewrite.
                </p>
              )}
              {operation === "rewrite" &&
                selectedText.trim() &&
                !instruction.trim() && (
                  <p className="ai-muted">
                    Describe how to rewrite the selection.
                  </p>
                )}
              {operation === "merge" && (
                <div className="ai-merge-setup">
                  <div className="ai-merge-row">
                    <span className="ai-merge-label">From</span>
                    <button
                      type="button"
                      className="ai-merge-source"
                      onClick={onChooseReference}
                      aria-label={
                        source
                          ? `Change reference: ${source.title}`
                          : "Choose reference"
                      }
                    >
                      <span
                        className={
                          source
                            ? "resource-icon file"
                            : "resource-icon ai-merge-empty"
                        }
                      >
                        <FileText size={18} aria-hidden="true" />
                      </span>
                      <span className="ai-merge-document">
                        <strong title={source?.title}>
                          {source?.title || "No reference selected"}
                        </strong>
                        <small>
                          {!source
                            ? "Choose a file or selection"
                            : merge?.selected && !mergeEntire
                              ? "Selected passage"
                              : "Entire reference"}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-action"
                      title={source ? "Change reference" : "Choose reference"}
                      aria-label={
                        source ? "Change reference" : "Choose reference"
                      }
                      onClick={onChooseReference}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <ArrowDown
                    className="ai-merge-arrow"
                    size={17}
                    aria-hidden="true"
                  />
                  <div className="ai-merge-row">
                    <span className="ai-merge-label">Into</span>
                    <span className="resource-icon file">
                      <FileText size={18} aria-hidden="true" />
                    </span>
                    <div className="ai-merge-document">
                      <strong title={name}>{name}</strong>
                      <small>Current document</small>
                    </div>
                  </div>
                  {merge?.selected && reference && (
                    <button
                      type="button"
                      className="ai-scope"
                      onClick={() => setMergeEntire(!mergeEntire)}
                    >
                      {mergeEntire
                        ? "Use selected passage"
                        : "Use entire reference"}
                    </button>
                  )}
                </div>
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
          )}
          <div className="ai-composer">
            {!proposal && (
              <div className="ai-chips">
                {operation !== "rewrite" && operation !== "merge" && (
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
                {inputTokens !== undefined && (
                  <span title="Estimated request tokens">
                    ~{inputTokens.toLocaleString()} tokens
                  </span>
                )}
              </div>
            )}
            {!proposal && operation === "reduce" && (
              <label className="ai-target" hidden>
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
              aria-label={
                operation === "merge" && !proposal
                  ? "Merge instructions (optional)"
                  : proposal
                    ? "Refine proposed changes"
                    : "Instructions"
              }
              value={instruction}
              onChange={(event) => {
                generatedInstruction.current = "";
                setInstruction(event.target.value);
                event.currentTarget.style.height = "auto";
                event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 150)}px`;
              }}
              placeholder={
                proposal
                  ? "Refine the proposed changes…"
                  : placeholders[operation]
              }
              onKeyDown={(event) => {
                if (
                  (event.metaKey || event.ctrlKey) &&
                  event.key === "Enter" &&
                  (proposal ? refineReady : ready) &&
                  !busy
                ) {
                  event.preventDefault();
                  void (proposal ? refine() : send());
                }
              }}
            />
            <div className="ai-composer-footer">
              <label
                className="ai-provider-select"
                title={provider.name + " · " + provider.model}
              >
                <span className="sr-only">Provider and model</span>
                <span className="ai-provider-short" aria-hidden="true">
                  {provider.name.replace(/\s*\([^)]*@[^)]*\)/g, "")}{" "}
                  <ChevronDown size={13} />
                </span>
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
                  className={
                    submitLabel ? "ai-submit ai-submit-labeled" : "ai-submit"
                  }
                  disabled={proposal ? !refineReady : !ready}
                  title={
                    proposal
                      ? "Refine proposal (⌘ Enter)"
                      : `${submitLabel ?? operations[operation].name} (⌘ Enter)`
                  }
                  aria-label={
                    proposal
                      ? "Refine proposal"
                      : (submitLabel ?? operations[operation].name)
                  }
                  onClick={() => void (proposal ? refine() : send())}
                >
                  {submitLabel ? submitLabel : <ArrowUp size={17} />}
                </button>
              )}
            </div>
          </div>
          <p className="ai-disclosure">
            {provider.id === -1 || !local
              ? `Remote inference · ${operation === "merge" && !proposal ? "Document and reference" : "Content"} sent to ${provider.name.replace(/\s*\([^)]*@[^)]*\)/g, "")}.`
              : `Local inference · ${provider.name}.`}
          </p>
        </div>
      )}
    </section>
  );
}
