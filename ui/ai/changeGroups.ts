import { diffLines, type Change } from "diff";
import type { Operation } from "./aiPrompts";
import type { ReferenceDocument } from "../composition/types";

export type Proposal = {
  base: string;
  destination: string;
  markdown: string;
  conflicts: string[];
  operation: Operation;
  source?: ReferenceDocument;
};

type Group = { old: string; next: string };

export function groups(base: string, next: string) {
  const parts = diffLines(base, next),
    result: Array<{ unchanged?: string; change?: Group }> = [];

  for (let i = 0; i < parts.length; i++) {
    const part: Change = parts[i]!;
    if (!part.added && !part.removed) {
      result.push({ unchanged: part.value });
      continue;
    }

    const change: Group = { old: "", next: "" };
    while (i < parts.length && (parts[i]!.added || parts[i]!.removed)) {
      if (parts[i]!.removed) change.old += parts[i]!.value;
      else change.next += parts[i]!.value;
      i++;
    }
    i--;
    result.push({ change });
  }

  if (
    result.filter((part) => part.change).length > 1 &&
    result.some(
      (part) =>
        part.change &&
        /^(?:---\s*$| {0,3}(?:`{3,}|~{3,}))/m.test(
          part.change.old + "\n" + part.change.next,
        ),
    )
  )
    return [{ change: { old: base, next } }];

  return result;
}
