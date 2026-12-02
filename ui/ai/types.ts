import type { Clipping } from "../composition/types";
import type { EditorSelection } from "../editor/MarkdownEditor";
import type { Proposal } from "./changeGroups";
import type { Decision, ReviewParts } from "./reviewRefinement";

export interface EditorReview {
  proposal: Proposal;
  parts: ReviewParts;
  decisions: Decision[];
  onDecision: (index: number, decision: Decision) => void;
  onRemaining: (decision: Decision) => void;
  stale: boolean;
  busy: boolean;
  counts?: { original: number; proposed: number };
}

export interface PromptFocusRequest {
  id: number;
  documentKey: string;
  custom: boolean;
}

export interface AIActionRequest {
  id: number;
  documentKey: string;
  action: "analyze" | "improve";
}

export interface SelectionRequest {
  id: number;
  action: "improve" | "reduce" | "custom";
  selection: EditorSelection;
  base: string;
}

export interface Provider {
  id: number;
  name: string;
  endpoint: string;
  model: string;
  temperature: number;
  is_default: boolean;
  has_key: boolean;
}

export interface ReviewActions {
  insert: (content: string) => void;
  collect: (clipping: Clipping) => void;
  snippetCreated: () => void;
}
