import {
  GitMerge,
  MessageSquare,
  Minimize2,
  Pencil,
  WandSparkles,
} from "lucide-react";
import type { Operation } from "./aiPrompts";

export const actionIcons: Record<Operation, typeof WandSparkles> = {
  improve: WandSparkles,
  reduce: Minimize2,
  rewrite: Pencil,
  merge: GitMerge,
  custom: MessageSquare,
};
