import type { Operation } from "./aiPrompts";
import type { EditorSelection } from "../editor/MarkdownEditor";
import type { ReferenceDocument } from "../composition/types";
import type { Proposal } from "./changeGroups";

export interface RequestSnapshot {
  base: string;
  operation: Operation;
  selection: EditorSelection;
  source?: ReferenceDocument;
}

export function parseProposal(
  text: string,
  snapshot: RequestSnapshot,
): Proposal {
  if (
    snapshot.operation === "rewrite" &&
    !snapshot.source &&
    (snapshot.selection.start < 0 ||
      snapshot.selection.end > snapshot.base.length ||
      snapshot.selection.start >= snapshot.selection.end ||
      snapshot.base.slice(snapshot.selection.start, snapshot.selection.end) !==
        snapshot.selection.text)
  ) {
    throw new Error("The selected passage no longer matches the document.");
  }
  const value: unknown = JSON.parse(text);
  if (
    !value ||
    typeof value !== "object" ||
    !("markdown" in value) ||
    typeof value.markdown !== "string" ||
    !("conflicts" in value) ||
    !Array.isArray(value.conflicts) ||
    !value.conflicts.every((item) => typeof item === "string")
  ) {
    throw new Error("Response must contain Markdown and a conflicts list.");
  }

  if (!value.markdown.trim() && snapshot.base.trim()) {
    throw new Error("The proposed document is empty.");
  }

  const markdown =
    snapshot.operation === "rewrite" && !snapshot.source
      ? snapshot.base.slice(0, snapshot.selection.start) +
        value.markdown +
        snapshot.base.slice(snapshot.selection.end)
      : value.markdown;

  return {
    base: snapshot.source?.content ?? snapshot.base,
    destination: snapshot.base,
    markdown,
    conflicts: value.conflicts as string[],
    operation: snapshot.operation,
    source: snapshot.source,
  };
}
