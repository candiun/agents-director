import { diffChars } from "diff";
import type { groups } from "./changeGroups";

export type Decision = "pending" | "accepted" | "rejected";
export type ReviewParts = ReturnType<typeof groups>;

export function reviewText(parts: ReviewParts, decisions: Decision[]) {
  let index = 0;
  return parts
    .map(
      (part) =>
        part.unchanged ??
        (decisions[index++] === "rejected"
          ? part.change!.old
          : part.change!.next),
    )
    .join("");
}

export function pendingPassages(parts: ReviewParts, decisions: Decision[]) {
  let index = 0;
  let offset = 0;
  const passages: { start: number; end: number; markdown: string }[] = [];
  for (const part of parts) {
    const decision = part.change ? decisions[index++] : undefined;
    const text =
      part.unchanged ??
      (decision === "rejected" ? part.change!.old : part.change!.next);
    if (decision === "pending")
      passages.push({
        start: offset,
        end: offset + text.length,
        markdown: text,
      });
    offset += text.length;
  }
  return passages;
}

export function refinePending(
  parts: ReviewParts,
  decisions: Decision[],
  revised: string,
): ReviewParts {
  let index = 0;
  let offset = 0;
  const spans = parts.map((part) => {
    const decision = part.change ? decisions[index++] : undefined;
    const text =
      part.unchanged ??
      (decision === "rejected" ? part.change!.old : part.change!.next);
    const span = {
      start: offset,
      end: offset + text.length,
      text,
      pending: decision === "pending",
      next: "",
    };
    offset = span.end;
    return span;
  });
  const original = spans.map((span) => span.text).join("");
  let position = 0;
  for (const change of diffChars(original, revised)) {
    if (change.added) {
      const candidates = spans.filter(
        (span) =>
          span.pending && position >= span.start && position <= span.end,
      );
      if (candidates.length !== 1)
        throw new Error(
          "The refinement changes reviewed or unchanged content. Try a more specific instruction.",
        );
      candidates[0]!.next += change.value;
      continue;
    }
    let remaining = change.value.length;
    while (remaining) {
      const span = spans.find(
        (item) => position >= item.start && position < item.end,
      );
      if (!span)
        throw new Error(
          "The refinement could not be mapped to pending changes.",
        );
      const length = Math.min(remaining, span.end - position);
      if (change.removed && !span.pending)
        throw new Error(
          "The refinement changes reviewed or unchanged content. Try a more specific instruction.",
        );
      if (!change.removed && span.pending)
        span.next += original.slice(position, position + length);
      position += length;
      remaining -= length;
    }
  }
  return parts.map((part, i) =>
    part.change && spans[i]!.pending
      ? { change: { ...part.change, next: spans[i]!.next } }
      : part,
  );
}
