import { useSyncExternalStore } from "react";

export interface Preferences {
  appearance: "system" | "light" | "dark";
  restoreWorkspace: boolean;
  contextualHints: boolean;
  playgroundIntroductionDismissed: boolean;
  fontFamily: "system" | "menlo" | "monaco";
  fontSize: number;
  lineHeight: 1.3 | 1.5 | 1.7;
  wordWrap: boolean;
  lineNumbers: boolean;
  activeLine: boolean;
}
export const editorDefaults = {
  fontFamily: "system",
  fontSize: 13,
  lineHeight: 1.5,
  wordWrap: true,
  lineNumbers: true,
  activeLine: false,
} as const;
const defaults: Preferences = {
  appearance: "system",
  restoreWorkspace: true,
  contextualHints: true,
  playgroundIntroductionDismissed: false,
  ...editorDefaults,
};
const key = "agents-director.preferences.v1";
function load(): Preferences {
  try {
    const p = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      appearance: ["system", "light", "dark"].includes(p.appearance)
        ? p.appearance
        : defaults.appearance,
      restoreWorkspace:
        typeof p.restoreWorkspace === "boolean" ? p.restoreWorkspace : true,
      contextualHints:
        typeof p.contextualHints === "boolean" ? p.contextualHints : true,
      playgroundIntroductionDismissed:
        p.playgroundIntroductionDismissed === true,
      fontFamily: ["system", "menlo", "monaco"].includes(p.fontFamily)
        ? p.fontFamily
        : "system",
      fontSize:
        Number.isInteger(p.fontSize) && p.fontSize >= 10 && p.fontSize <= 24
          ? p.fontSize
          : 13,
      lineHeight: [1.3, 1.5, 1.7].includes(p.lineHeight) ? p.lineHeight : 1.5,
      wordWrap: typeof p.wordWrap === "boolean" ? p.wordWrap : true,
      lineNumbers: typeof p.lineNumbers === "boolean" ? p.lineNumbers : true,
      activeLine: typeof p.activeLine === "boolean" ? p.activeLine : false,
    };
  } catch {
    return defaults;
  }
}
let current = load();
const listeners = new Set<() => void>();
export function preferences() {
  return current;
}
export function updatePreferences(update: Partial<Preferences>) {
  current = { ...current, ...update };
  try {
    localStorage.setItem(key, JSON.stringify(current));
  } catch {
    /* Keep session preferences. */
  }
  listeners.forEach((listener) => listener());
}
export function usePreferences() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, preferences);
}
