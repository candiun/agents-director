import type { SourceDocument } from "./source";
import type { Skill, SkillDocument } from "../discovery/skills";

export type Tab = (
  | { key: string; title: string; type: "library"; id: number }
  | { key: string; title: string; type: "file"; path: string }
  | { key: string; title: string; type: "remote"; source: SourceDocument }
  | {
      key: string;
      title: string;
      type: "skill";
      skill: Skill;
      document: SkillDocument;
    }
) & { dirty?: boolean };

export function upsertTab(tabs: Tab[], tab: Tab): Tab[] {
  return tabs.some((item) => item.key === tab.key)
    ? tabs.map((item) => (item.key === tab.key ? tab : item))
    : [...tabs, tab];
}

export function closeTabSelection(tabs: Tab[], key: string) {
  const remaining = tabs.filter((item) => item.key !== key);
  const index = tabs.findIndex((item) => item.key === key);
  return { remaining, next: remaining[Math.min(index, remaining.length - 1)] };
}
