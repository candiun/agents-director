export interface Skill {
  slug: string;
  title: string;
  description: string;
}

export interface SkillDocument {
  url: string;
  source_repo: string | null;
  revision: string | null;
  content: string;
}

export interface SkillPage {
  items: Skill[];
  has_more: boolean;
}

export type PopularRange = "30d" | "all";
