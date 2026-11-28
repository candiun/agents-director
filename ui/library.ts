import type { Provider } from "./ai/types";
import type {
  PopularRange,
  Skill,
  SkillDocument,
  SkillPage,
} from "./discovery/skills";
import { invoke, isTauri } from "@tauri-apps/api/core";
import starter from "../templates/project-instructions.md?raw";

export type Kind = "template" | "snippet" | "blueprint";
export interface Entry {
  id: number;
  name: string;
  kind: Kind;
}
export interface SourceMetadata {
  title: string;
  url?: string;
  path?: string;
  revision?: string;
  heading?: string;
  start?: number;
  end?: number;
  extracted_at: string;
}
export interface Document {
  entry: Entry;
  path: string;
  content: string;
  source?: SourceMetadata | null;
}
export interface Draft {
  base: string;
  text: string;
}

export const desktop = isTauri();
const preview: Document = {
  entry: { id: 1, name: "Project instructions", kind: "template" as const },
  path: "templates/project-instructions.md",
  content: starter,
};

export const library = {
  providers: () => invoke<Provider[]>("ai_providers"),
  searchSkills: (query: string, offset: number) =>
    invoke<SkillPage>("search_skills", { query, offset }),
  previewSkill: (slug: string) =>
    invoke<SkillDocument>("preview_skill", { slug }),
  popularSkills: (range: PopularRange) =>
    invoke<Skill[]>("popular_skills", { range }),
  list: () =>
    desktop
      ? invoke<Entry[]>("list_templates")
      : Promise.resolve([preview.entry]),
  read: (id: number) =>
    desktop
      ? invoke<Document>("read_template", { id })
      : Promise.resolve(preview),
  create: (
    name: string,
    content: string,
    kind: Kind,
    source?: SourceMetadata,
  ) => invoke<Document>("create_template", { name, content, kind, source }),
  delete: (id: number) => invoke<void>("delete_item", { id }),
  rename: (id: number, name: string) =>
    invoke<Entry>("rename_template", { id, name }),
  save: (id: number, base: string, content: string) =>
    invoke<void>("save_template", { id, base, content }),
  libraryLocation: () => invoke<string>("library_location"),
  openFolder: () => invoke<void>("open_library_folder"),
  readFile: (path: string) => invoke<string>("read_live_file", { path }),
  scanInstructions: (path: string) =>
    invoke<string[]>("scan_instruction_files", { path }),
  openSource: (url: string) => invoke<void>("open_source_url", { url }),
};

const key = (id: number) => `agents-director.draft.v1.${id}`;

export function readDraft(document: Document): Draft {
  const raw = desktop && localStorage.getItem(key(document.entry.id));
  if (raw) {
    const saved: unknown = JSON.parse(raw);
    if (
      saved &&
      typeof saved === "object" &&
      "base" in saved &&
      "text" in saved &&
      typeof saved.base === "string" &&
      typeof saved.text === "string" &&
      saved.text !== document.content
    ) {
      return { base: saved.base, text: saved.text };
    }
  }
  return { base: document.content, text: document.content };
}

export function storeDraft(id: number, draft: Draft) {
  if (draft.base === draft.text) localStorage.removeItem(key(id));
  else localStorage.setItem(key(id), JSON.stringify(draft));
}

export function removeDraft(id: number) {
  localStorage.removeItem(key(id));
}
