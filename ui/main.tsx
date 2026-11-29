import { createRoot } from "react-dom/client";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import { App } from "./App";
import "./styles.css";
import "./onboarding/onboarding.css";
import "./composition/onboarding-hint.css";
import "./ai/provider-settings.css";
import "./ai/prompt-settings.css";
import "./settings/preferences.css";
import "./settings/about.css";
import "./editor/editor.css";
import "./playground/playground.css";
import { preferences, usePreferences } from "./settings/preferences";
import { useEffect } from "react";

function Root() {
  const { appearance } = usePreferences();
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.dataset.theme =
        appearance === "system"
          ? media.matches
            ? "dark"
            : "light"
          : appearance;
    }
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [appearance]);
  return <App />;
}
document.documentElement.dataset.theme =
  preferences().appearance === "system"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light"
    : preferences().appearance;

createRoot(document.getElementById("root")!).render(<Root />);
