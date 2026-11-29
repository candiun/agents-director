import type { SourceMetadata } from "../library";

export interface ReferenceDocument {
  title: string;
  content: string;
  url?: string;
  path?: string;
  revision?: string;
  custom?: boolean;
  start?: number;
  end?: number;
}

export interface Clipping {
  id: string;
  title: string;
  content: string;
  source: SourceMetadata;
}
