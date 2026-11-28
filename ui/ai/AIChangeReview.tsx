import { Sparkles, TriangleAlert } from "lucide-react";
import { actionIcons } from "./operationIcons";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { library } from "../library";
import { operations } from "./aiPrompts";
import {
  reviewText,
  type Decision,
  type ReviewParts,
} from "./reviewRefinement";
import type { Proposal } from "./changeGroups";
import type { ReviewActions } from "./types";

export function AIChangeReview({
  proposal,
  parts,
  decisions,
  counts,
  requests,
  history,
  status,
  snippetTitle,
  setSnippetTitle,
  stale,
  busy,
  canReturn,
  onPrevious,
  setStatus,
  reviewActions,
}: {
  proposal: Proposal;
  parts: ReviewParts;
  decisions: Decision[];
  counts?: { original: number; proposed: number };
  requests: string[];
  history: { proposal: Proposal; requests: string[] }[];
  status: string;
  snippetTitle: string;
  setSnippetTitle: (title: string) => void;
  stale: boolean;
  busy: boolean;
  canReturn: boolean;
  onPrevious: () => void;
  setStatus: (status: string) => void;
  reviewActions: ReviewActions;
}) {
  const text = reviewText(parts, decisions);
  const Icon = actionIcons[proposal.operation];
  const pending = decisions.filter((decision) => decision === "pending").length;
  const difference = counts ? counts.proposed - counts.original : undefined;
  const percent =
    counts && counts.original
      ? Math.round(
          ((counts.proposed - counts.original) * 100) / counts.original,
        )
      : undefined;
  const initialFeedback =
    history.find((version) => version.requests.length === 0)?.proposal
      .conflicts ?? (requests.length === 0 ? proposal.conflicts : []);
  function feedback(conflicts: string[]) {
    return conflicts.map((conflict, index) => (
      <div className="ai-review-notice" key={index}>
        <TriangleAlert size={15} aria-hidden="true" />
        <span>{conflict}</span>
      </div>
    ));
  }
  return (
    <div className="ai-main ai-refinement-summary">
      <div className="ai-review-summary-heading">
        <span className="resource-icon blueprint">
          <Icon size={19} aria-hidden="true" />
        </span>
        <span>
          <strong>{operations[proposal.operation].name}</strong>
          <small>
            {pending} pending {pending === 1 ? "change" : "changes"}
          </small>
        </span>
      </div>
      {counts && difference !== undefined && (
        <div className={`ai-token-impact${difference < 0 ? " reduction" : ""}`}>
          <div>
            <strong>
              {difference > 0 ? "+" : ""}
              {difference.toLocaleString()} tokens
            </strong>
            {percent !== undefined && (
              <span>
                {percent > 0 ? "+" : ""}
                {percent}%
              </span>
            )}
          </div>
          <small>
            Estimated · {counts.original.toLocaleString()} →{" "}
            {counts.proposed.toLocaleString()} tokens
          </small>
        </div>
      )}
      {stale && (
        <div className="ai-review-notice blocking" role="alert">
          <TriangleAlert size={15} aria-hidden="true" />
          <span>
            The document has changed since this proposal. Reject the proposal to
            start again.
          </span>
        </div>
      )}
      {feedback(initialFeedback)}
      {requests.map((request, index) => {
        const response =
          history.find((version) => version.requests.length === index + 1)
            ?.proposal ??
          (index === requests.length - 1 ? proposal : undefined);
        return (
          <div className="ai-refinement-message" key={index}>
            <p className="ai-refinement-request">{request}</p>
            {response?.conflicts.map((message, i) => (
              <p className="ai-model-feedback" key={i}>
                <Sparkles size={15} aria-hidden="true" />
                <span>{message}</span>
              </p>
            ))}
          </div>
        );
      })}
      {canReturn && (
        <button disabled={busy} onClick={onPrevious}>
          Previous proposal
        </button>
      )}
      {proposal.source && (
        <div className="actions">
          <label>
            Snippet title{" "}
            <input
              value={snippetTitle}
              onChange={(event) => setSnippetTitle(event.target.value)}
            />
          </label>
          <button
            onClick={() =>
              void writeText(text)
                .then(() => setStatus("Copied."))
                .catch((reason) => setStatus(String(reason)))
            }
          >
            Copy Markdown
          </button>
          <button
            onClick={() => {
              const original = proposal.source!;
              reviewActions.collect({
                id: crypto.randomUUID(),
                title: original.title,
                content: text,
                source: {
                  title: original.title,
                  url: original.url,
                  path: original.path,
                  revision: original.revision,
                  start: original.start,
                  end: original.end,
                  extracted_at: new Date().toISOString(),
                },
              });
              setStatus("Collected.");
            }}
          >
            Collect
          </button>
          <button
            disabled={!snippetTitle.trim()}
            onClick={() => {
              const original = proposal.source!;
              void library
                .create(snippetTitle.trim(), text, "snippet", {
                  title: original.title,
                  url: original.url,
                  path: original.path,
                  revision: original.revision,
                  start: original.start,
                  end: original.end,
                  extracted_at: new Date().toISOString(),
                })
                .then(() => {
                  reviewActions.snippetCreated();
                  setStatus("Snippet saved.");
                })
                .catch((reason) => setStatus(String(reason)));
            }}
          >
            Save as snippet
          </button>
        </div>
      )}
      {status && status !== "Review the proposed changes." && (
        <p className="ai-muted" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
