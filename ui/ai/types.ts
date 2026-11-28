import type { Clipping } from "../composition/types";
import type { EditorSelection } from "../editor/MarkdownEditor";
import type { Proposal, groups } from "./changeGroups";

export interface EditorReview {
  proposal: Proposal;
  parts: ReturnType<typeof groups>;
  accepted: boolean[];
  counts?: { original: number; proposed: number };
}

export interface SelectionRequest {
  id: number;
  action: "improve" | "concise" | "custom";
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
