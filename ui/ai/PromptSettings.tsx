import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Ellipsis } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDismissMenu } from "../shared/useDismissMenu";
import {
  getPrompt,
  loadPrompts,
  operations,
  resolveTemplate,
  setPrompt,
  type PromptOperation,
} from "./aiPrompts";

const variableDescriptions: Record<string, string> = {
  document: "The current document content",
  document_name: "The current document name",
  user_instruction: "The instructions provided for this request",
  target_tokens: "The requested token target",
  selection: "The selected document content",
  reference: "The reference content to merge",
  reference_name: "The reference name",
};

export function PromptSettings({
  hidden,
  onDirtyChange,
}: {
  hidden: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [operation, setOperation] = useState<PromptOperation>("improve");
  const [prompt, setPromptText] = useState(() => getPrompt("improve"));
  const [showDefault, setShowDefault] = useState(false);
  const [promptsLoaded, setPromptsLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainer = useDismissMenu(menuOpen && !hidden, setMenuOpen);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const saved = getPrompt(operation);
  const dirty = promptsLoaded && prompt !== saved;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    void loadPrompts()
      .then(() => setPromptsLoaded(true))
      .catch((reason) => setError(String(reason)));
  }, []);
  useEffect(() => {
    setPromptText(getPrompt(operation));
    setShowDefault(false);
    setError("");
    setMessage("");
  }, [operation, promptsLoaded]);
  async function save() {
    setError("");
    setMessage("");
    try {
      const context = Object.fromEntries(
        operations[operation].variables.map((variable) => [variable, "value"]),
      );
      resolveTemplate(operation, prompt, context);
      setBusy(true);
      await setPrompt(operation, prompt);
      setMessage("Prompt saved.");
      onDirtyChange(false);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await setPrompt(operation, undefined);
      setPromptText(operations[operation].template);
      setShowDefault(false);
      setMessage("Prompt reset to default.");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings-content prompt-settings" hidden={hidden}>
      <div className="prompt-layout">
        <nav className="prompt-list" aria-label="Built-in prompts">
          <h3>Built-in prompts</h3>
          {(Object.keys(operations) as PromptOperation[]).map((key) => (
            <button
              key={key}
              disabled={!promptsLoaded || busy}
              aria-current={key === operation ? "page" : undefined}
              onClick={() => {
                if (dirty && !window.confirm("Discard unsaved prompt changes?"))
                  return;
                setOperation(key);
              }}
            >
              <span>{operations[key].name}</span>
              {getPrompt(key) !== operations[key].template && (
                <span
                  className="prompt-custom-dot"
                  title="Customized prompt"
                  aria-label="Customized prompt"
                />
              )}
            </button>
          ))}
        </nav>
        <div className="prompt-detail">
          <header className="prompt-header">
            <div>
              <h3>{operations[operation].name}</h3>
              <p>{operations[operation].description}</p>
              <span className="prompt-status">
                {saved === operations[operation].template
                  ? "Default"
                  : "Customized"}
              </span>
            </div>
            <div className="ai-menu-wrap" ref={menuContainer}>
              <button
                className="icon-action"
                title="Prompt actions"
                aria-label="Prompt actions"
                aria-expanded={menuOpen}
                disabled={!promptsLoaded || busy}
                onClick={() => setMenuOpen(!menuOpen)}
              >
                <Ellipsis size={18} />
              </button>
              {menuOpen && (
                <div className="ai-popover" role="menu">
                  <button
                    role="menuitem"
                    onClick={() => {
                      setShowDefault(!showDefault);
                      setMenuOpen(false);
                    }}
                  >
                    {showDefault ? "Hide default" : "View default"}
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      void writeText(prompt).catch((reason) =>
                        setError(String(reason)),
                      );
                      setMenuOpen(false);
                    }}
                  >
                    Copy prompt
                  </button>
                </div>
              )}
            </div>
          </header>
          {showDefault && (
            <div className="prompt-default-preview">
              <strong>Default template</strong>
              <pre>{operations[operation].template}</pre>
              <button onClick={() => setShowDefault(false)}>Close</button>
            </div>
          )}
          <div
            className="prompt-variable-section"
            hidden={operations[operation].variables.length === 0}
          >
            <strong>Available variables</strong>
            <div className="prompt-variables">
              {operations[operation].variables.map((variable) => (
                <button
                  key={variable}
                  disabled={!promptsLoaded || busy}
                  title={`${variableDescriptions[variable]} (click to insert)`}
                  onClick={() => {
                    const input = editor.current;
                    if (!input) return;
                    const start = input.selectionStart;
                    const token = `{{${variable}}}`;
                    setPromptText(
                      prompt.slice(0, start) +
                        token +
                        prompt.slice(input.selectionEnd),
                    );
                    requestAnimationFrame(() => {
                      input.focus();
                      input.setSelectionRange(
                        start + token.length,
                        start + token.length,
                      );
                    });
                  }}
                >{`{{${variable}}}`}</button>
              ))}
            </div>
          </div>
          <textarea
            ref={editor}
            className="prompt-editor"
            aria-label={`${operations[operation].name} template`}
            aria-invalid={!!error}
            disabled={!promptsLoaded || busy}
            value={prompt}
            onChange={(event) => {
              setPromptText(event.target.value);
              setError("");
              setMessage("");
            }}
          />
          {error && (
            <p className="prompt-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="prompt-message" role="status">
              {message}
            </p>
          )}
          <footer className="prompt-footer">
            <button
              disabled={
                !promptsLoaded ||
                busy ||
                (!dirty && saved === operations[operation].template)
              }
              onClick={() => void reset()}
            >
              Reset to default
            </button>
            <button
              className="primary"
              disabled={!dirty || busy}
              onClick={() => void save()}
            >
              Save changes
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
