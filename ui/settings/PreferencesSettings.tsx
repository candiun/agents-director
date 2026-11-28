import { useEffect, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { MarkdownEditor } from "../editor/MarkdownEditor";
import { library } from "../library";
import { useDisplayPath } from "../shared/displayPath";
import {
  editorDefaults,
  updatePreferences,
  usePreferences,
} from "./preferences";

const preview = `# Project instructions\n\n## Architecture\n\n- Prefer composition over inheritance.\n- Avoid unnecessary abstractions.\n- Keep changes focused on the requested behavior, and preserve existing functionality when changing a document.\n\n## Verification\n\n- Run relevant tests before completion.\n`;
function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="preference-row">
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
export function GeneralSettings({
  hidden,
  clearRecents,
}: {
  hidden: boolean;
  clearRecents: () => void;
}) {
  const prefs = usePreferences();
  const displayPath = useDisplayPath();
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void library
      .libraryLocation()
      .then(setPath)
      .catch((reason) => setError(String(reason)));
  }, []);
  return (
    <div className="settings-content general-settings" hidden={hidden}>
      <h3>General</h3>
      <p className="preferences-description">
        Customize your application experience.
      </p>
      <section className="preference-section">
        <h4>Appearance</h4>
        <div className="appearance-options">
          {(["system", "light", "dark"] as const).map((mode) => (
            <button
              key={mode}
              className={`appearance-option ${mode}`}
              aria-pressed={prefs.appearance === mode}
              onClick={() => updatePreferences({ appearance: mode })}
            >
              <span className="appearance-preview">
                <i />
                <i />
                <i />
              </span>
              <span>
                {mode === "system"
                  ? "System"
                  : mode === "light"
                    ? "Light"
                    : "Dark"}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="preference-section">
        <h4>Startup and discovery</h4>
        <Toggle
          label="Restore workspace on launch"
          description="Reopen documents and workspace layout."
          checked={prefs.restoreWorkspace}
          onChange={(restoreWorkspace) =>
            updatePreferences({ restoreWorkspace })
          }
        />
        <Toggle
          label="Show contextual hints"
          description="Show feature discovery hints as you work."
          checked={prefs.contextualHints}
          onChange={(contextualHints) => updatePreferences({ contextualHints })}
        />
      </section>
      <section className="preference-section">
        <h4>Library</h4>
        <div className="preference-row">
          <span>
            <strong>Library location</strong>
            <small title={path}>{path ? displayPath(path) : "Loading…"}</small>
          </span>
          <button
            onClick={() =>
              void library
                .openFolder()
                .catch((reason) => setError(String(reason)))
            }
          >
            {navigator.platform.toLowerCase().includes("mac")
              ? "Open in Finder"
              : "Open folder"}
          </button>
        </div>
        <div className="preference-row">
          <span>
            <strong>Recent files</strong>
            <small>Remove the recent files list.</small>
          </span>
          <button
            onClick={() =>
              void ask(
                "Clear the recent files list? Files and drafts will not be deleted.",
                {
                  title: "Clear recent files",
                  kind: "warning",
                  okLabel: "Clear",
                  cancelLabel: "Cancel",
                },
              )
                .then((confirmed) => {
                  if (confirmed) clearRecents();
                })
                .catch((reason) => setError(String(reason)))
            }
          >
            Clear Recent Files
          </button>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function EditorSettings({ hidden }: { hidden: boolean }) {
  const prefs = usePreferences();
  const mac = navigator.platform.toLowerCase().includes("mac");
  return (
    <div className="settings-content editor-settings" hidden={hidden}>
      <h3>Editor</h3>
      <p className="preferences-description">
        Customize your writing experience.
      </p>
      <div className="editor-preferences-layout">
        <div>
          <section className="preference-section">
            <h4>Typography</h4>
            <label className="preference-control">
              Font family
              <select
                value={prefs.fontFamily}
                onChange={(event) =>
                  updatePreferences({
                    fontFamily: event.target.value as typeof prefs.fontFamily,
                  })
                }
              >
                <option value="system">System monospace</option>
                {mac && (
                  <>
                    <option value="menlo">Menlo</option>
                    <option value="monaco">Monaco</option>
                  </>
                )}
              </select>
            </label>
            <label className="preference-control">
              Font size
              <input
                type="number"
                min={10}
                max={24}
                value={prefs.fontSize}
                onChange={(event) => {
                  const value = event.target.valueAsNumber;
                  if (Number.isInteger(value) && value >= 10 && value <= 24)
                    updatePreferences({ fontSize: value });
                }}
              />
            </label>
            <label className="preference-control">
              Line height
              <select
                value={prefs.lineHeight}
                onChange={(event) =>
                  updatePreferences({
                    lineHeight: Number(event.target.value) as 1.3 | 1.5 | 1.7,
                  })
                }
              >
                <option value={1.3}>Compact</option>
                <option value={1.5}>Normal</option>
                <option value={1.7}>Relaxed</option>
              </select>
            </label>
          </section>
          <section className="preference-section">
            <h4>Editor behavior</h4>
            <Toggle
              label="Word wrap"
              checked={prefs.wordWrap}
              onChange={(wordWrap) => updatePreferences({ wordWrap })}
            />
            <Toggle
              label="Show line numbers"
              checked={prefs.lineNumbers}
              onChange={(lineNumbers) => updatePreferences({ lineNumbers })}
            />
            <Toggle
              label="Highlight active line"
              checked={prefs.activeLine}
              onChange={(activeLine) => updatePreferences({ activeLine })}
            />
          </section>
          <button onClick={() => updatePreferences(editorDefaults)}>
            Reset to Defaults
          </button>
        </div>
        <section className="editor-preview">
          <h4>Preview</h4>
          <MarkdownEditor
            initial={preview}
            readOnly
            onEdit={() => {}}
            label="Editor preferences preview"
          />
        </section>
      </div>
    </div>
  );
}
