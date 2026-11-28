import type { Document, Draft } from "../library";

export interface LibrarySession {
  document: Document;
  draft: Draft;
  generation: number;
}

export interface FileSession {
  path: string;
  disk: string;
  draft: Draft;
  generation: number;
  unavailable: boolean;
}

export function reconcileLibrary(
  previous: LibrarySession | undefined,
  id: number,
  latest: Document,
): LibrarySession | undefined {
  if (
    !previous ||
    previous.document.entry.id !== id ||
    previous.document.content === latest.content
  ) {
    return previous;
  }

  if (previous.draft.text !== previous.draft.base) {
    return { ...previous, document: latest };
  }

  return {
    document: latest,
    draft: { base: latest.content, text: latest.content },
    generation: previous.generation + 1,
  };
}

export function reconcileFile(
  previous: FileSession | undefined,
  path: string,
  disk: string,
): FileSession | undefined {
  if (!previous || previous.path !== path) return previous;

  if (previous.disk === disk) {
    return previous.unavailable
      ? { ...previous, unavailable: false }
      : previous;
  }

  if (previous.draft.base !== previous.draft.text) {
    return { ...previous, disk, unavailable: false };
  }

  return {
    ...previous,
    disk,
    draft: { base: disk, text: disk },
    generation: previous.generation + 1,
    unavailable: false,
  };
}
