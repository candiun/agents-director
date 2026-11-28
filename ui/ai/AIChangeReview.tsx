import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { Dispatch, SetStateAction } from "react";
import { operations } from "./aiPrompts";
import { library } from "../library";
import type { Proposal, groups } from "./changeGroups";
import type { ReviewActions } from "./types";

interface Props {
  proposal: Proposal;
  parts: ReturnType<typeof groups>;
  content: string;
  counts?: { original: number; proposed: number };
  accepted: boolean[];
  setAccepted: Dispatch<SetStateAction<boolean[]>>;
  status: string;
  setStatus: Dispatch<SetStateAction<string>>;
  snippetTitle: string;
  setSnippetTitle: Dispatch<SetStateAction<string>>;
  setProposal: Dispatch<SetStateAction<Proposal | undefined>>;
  onApply: (base: string, content: string) => boolean;
  onNavigate: (line: number) => void;
  reviewActions: ReviewActions;
  onRegenerate?: () => void;
}

export function AIChangeReview({
  proposal,
  parts,
  content,
  counts,
  accepted,
  setAccepted,
  status,
  setStatus,
  snippetTitle,
  setSnippetTitle,
  setProposal,
  onApply,
  onNavigate,
  reviewActions,
  onRegenerate,
}: Props) {
  let index = -1;
  let sourceLine = 1;
  let displayLine = 1;
  return (
    <div className="ai-content ai-review-panel">
      <h3>Review {operations[proposal.operation].name}</h3>
      {proposal.source && <p>Reference passage: {proposal.source.title}</p>}
      <p>
        Estimated tokens:{" "}
        {counts
          ? `${counts.original} → ${counts.proposed} (${counts.proposed - counts.original >= 0 ? "+" : ""}${counts.proposed - counts.original})`
          : "Calculating…"}
      </p>
      {content !== proposal.destination && (
        <p className="notice" role="alert">
          The document has changed since this proposal.
          {onRegenerate && <button onClick={onRegenerate}>Regenerate</button>}
        </p>
      )}
      {proposal.conflicts.map((conflict, i) => (
        <p className="notice" key={i}>
          {conflict}
        </p>
      ))}
      <div className="ai-change-list">
        {parts.map((part, i) => {
          const line = displayLine;
          if (part.unchanged !== undefined) {
            const lines = part.unchanged.split("\n").length - 1;
            sourceLine += lines;
            displayLine += lines;
            return null;
          }
          if (!part.change) return null;
          index++;
          const groupIndex = index;
          const sourceStart = sourceLine;
          const oldLines = part.change.old.split("\n").length - 1;
          sourceLine += oldLines;
          displayLine +=
            oldLines +
            (accepted[groupIndex]
              ? part.change.next.split("\n").length - 1
              : 0);
          const heading = proposal.base
            .split("\n")
            .slice(0, sourceStart)
            .reverse()
            .find((value) => /^#{1,6}\s/.test(value));
          return (
            <div className="ai-change-item" key={i}>
              <input
                type="checkbox"
                aria-label={`Include change ${groupIndex + 1}`}
                checked={!!accepted[groupIndex]}
                onChange={(event) =>
                  setAccepted((previous) =>
                    previous.map((value, n) =>
                      n === groupIndex ? event.target.checked : value,
                    ),
                  )
                }
              />
              <button onClick={() => onNavigate(line)}>
                {heading ? heading.replace(/^#+\s*/, "") : "Change"} · Line{" "}
                {sourceStart}
              </button>
            </div>
          );
        })}
      </div>
      <div className="ai-review-footer">
        <div className="ai-review-selection">
          <button onClick={() => setAccepted(accepted.map(() => true))}>
            Select all
          </button>
          <button onClick={() => setAccepted(accepted.map(() => false))}>
            Deselect all
          </button>
        </div>
        {!proposal.source && (
          <button
            className="ai-primary"
            disabled={
              content !== proposal.destination || !accepted.some(Boolean)
            }
            onClick={() => {
              let n = 0;
              const result = parts
                .map(
                  (part) =>
                    part.unchanged ??
                    (accepted[n++] ? part.change!.next : part.change!.old),
                )
                .join("");
              if (onApply(proposal.base, result)) {
                setProposal(undefined);
                setStatus("Changes applied. Save when ready.");
              } else
                setStatus(
                  "The document changed. Discard this proposal and generate again.",
                );
            }}
          >
            Apply selected ({accepted.filter(Boolean).length})
          </button>
        )}
        <button onClick={() => setProposal(undefined)}>Discard</button>
      </div>
      {proposal.source && (
        <>
          <label>
            Snippet title{" "}
            <input
              value={snippetTitle}
              onChange={(event) => setSnippetTitle(event.target.value)}
            />
          </label>
          <div className="actions">
            {(["insert", "collect", "snippet", "copy"] as const).map(
              (action) => (
                <button
                  key={action}
                  disabled={
                    !accepted.some(Boolean) ||
                    (action === "insert" && content !== proposal.destination) ||
                    (action === "snippet" && !snippetTitle.trim())
                  }
                  onClick={() => {
                    let n = 0;
                    const text = parts
                      .map(
                        (part) =>
                          part.unchanged ??
                          (accepted[n++]
                            ? part.change!.next
                            : part.change!.old),
                      )
                      .join("");
                    const original = proposal.source!;
                    const source = {
                      title: original.title,
                      url: original.url,
                      path: original.path,
                      revision: original.revision,
                      start: original.start,
                      end: original.end,
                      extracted_at: new Date().toISOString(),
                    };
                    if (action === "insert") {
                      setProposal(undefined);
                      reviewActions.insert(text);
                    } else if (action === "collect") {
                      reviewActions.collect({
                        id: crypto.randomUUID(),
                        title: snippetTitle.trim() || original.title,
                        content: text,
                        source,
                      });
                      setStatus("Collected.");
                    } else if (action === "copy")
                      void writeText(text)
                        .then(() => setStatus("Copied."))
                        .catch((reason) => setStatus(String(reason)));
                    else
                      void library
                        .create(snippetTitle.trim(), text, "snippet", source)
                        .then(() => {
                          reviewActions.snippetCreated();
                          setStatus("Snippet saved.");
                        })
                        .catch((reason) => setStatus(String(reason)));
                  }}
                >
                  {action === "insert"
                    ? "Insert"
                    : action === "collect"
                      ? "Collect"
                      : action === "snippet"
                        ? "Save as snippet"
                        : "Copy Markdown"}
                </button>
              ),
            )}
          </div>
        </>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
