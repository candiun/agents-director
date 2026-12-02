import {
  CircleAlert,
  CircleCheck,
  CircleStop,
  RotateCw,
  Sparkles,
} from "lucide-react";
import type { Operation } from "./aiPrompts";

export type OperationPhase =
  "idle" | "running" | "cancelling" | "cancelled" | "failed" | "completed";

const wording: Record<
  Operation | "analyze",
  { title: string; description: string }
> = {
  analyze: {
    title: "Analyzing document",
    description:
      "Reviewing instructions for issues and improvement opportunities.",
  },
  improve: {
    title: "Improving instructions",
    description: "Refining clarity and preserving requirements.",
  },
  reduce: {
    title: "Reducing token usage",
    description:
      "Making instructions more concise while preserving their meaning.",
  },
  rewrite: {
    title: "Rewriting selection",
    description: "Preparing a revised version of the selected text.",
  },
  merge: {
    title: "Merging content",
    description: "Incorporating the reference into the current document.",
  },
  custom: {
    title: "Generating response",
    description: "Processing your instructions.",
  },
};

export function AIOperationStatus({
  operation,
  phase,
  error,
  retry,
  retryDisabled,
  noChanges,
}: {
  operation: Operation | "analyze";
  phase: OperationPhase;
  error?: string;
  retry?: () => void;
  retryDisabled?: boolean;
  noChanges?: boolean;
}) {
  if (phase === "idle" || (phase === "completed" && !noChanges)) return null;
  const active = phase === "running" || phase === "cancelling";
  const Icon = active
    ? Sparkles
    : phase === "cancelled"
      ? CircleStop
      : phase === "failed"
        ? CircleAlert
        : CircleCheck;
  const title =
    phase === "running"
      ? wording[operation].title
      : phase === "cancelling"
        ? "Cancelling operation"
        : phase === "cancelled"
          ? operation === "analyze"
            ? "Analysis cancelled"
            : operation === "improve"
              ? "Improvement cancelled"
              : "Operation cancelled"
          : phase === "failed"
            ? "Operation failed"
            : "No changes needed";
  return (
    <div
      className={`ai-operation-status${phase === "failed" ? " is-failed" : ""}`}
      role="status"
    >
      <div className="ai-operation-status-row">
        <Icon size={16} aria-hidden="true" />
        <div className="ai-operation-status-copy">
          <strong>{title}</strong>
          {phase === "running" && <p>{wording[operation].description}</p>}
          {phase === "running" && error && (
            <p>Cancellation could not be requested. Try Stop again.</p>
          )}
          {phase === "cancelling" && <p>Waiting for cancellation to finish.</p>}
          {phase === "failed" && <p>Review the details and try again.</p>}
        </div>
        {(phase === "cancelled" || phase === "failed") && retry && (
          <button
            type="button"
            className="icon-action"
            title="Retry"
            aria-label="Retry operation"
            disabled={retryDisabled}
            onClick={retry}
          >
            <RotateCw size={15} />
          </button>
        )}
      </div>
      {active && (
        <div className="ai-operation-progress" aria-label="In progress">
          <span />
        </div>
      )}
      {(phase === "failed" || phase === "running") && error && (
        <details>
          <summary>Error details</summary>
          <pre>{error}</pre>
        </details>
      )}
    </div>
  );
}
