export interface Draft {
  base: string;
  text: string;
}
export const recentKey = "agents-director.files.recent.v1";
export const draftKey = (path: string) =>
  `agents-director.file-draft.v1.${path}`;

export function paths(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function savedDraft(path: string): Draft | undefined {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(draftKey(path)) ?? "null",
    );
    if (
      value &&
      typeof value === "object" &&
      "base" in value &&
      "text" in value &&
      typeof value.base === "string" &&
      typeof value.text === "string"
    ) {
      return { base: value.base, text: value.text };
    }
  } catch {
    // Keep the file usable if stored draft data is malformed.
  }
  return undefined;
}

export function draftFor(path: string, disk: string): Draft {
  const draft = savedDraft(path);
  return draft && draft.text !== disk ? draft : { base: disk, text: disk };
}
