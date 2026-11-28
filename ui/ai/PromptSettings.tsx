import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useEffect, useRef, useState } from "react";
import { useDismissMenu } from "../shared/useDismissMenu";
import {
  getPrompt,
  loadPrompts,
  operations,
  setPrompt,
  type Operation,
} from "./aiPrompts";

export function PromptSettings({ hidden }: { hidden: boolean }) {
  const [operation, setOperation] = useState<Operation>("improve");
  const [prompt, setPromptText] = useState(() => getPrompt("improve"));
  const [showDefault, setShowDefault] = useState(false);
  const [promptsLoaded, setPromptsLoaded] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainer = useDismissMenu(menuOpen && !hidden, setMenuOpen);
  const [message, setMessage] = useState("");
  useEffect(() => {
    void loadPrompts()
      .then(() => setPromptsLoaded(true))
      .catch((reason) => setMessage(String(reason)));
  }, []);
  useEffect(() => {
    setPromptText(getPrompt(operation));
    setShowDefault(false);
  }, [operation, promptsLoaded]);
  return (
    <div className="settings-content" hidden={hidden}>
      <h3>AI Prompts</h3>
      <div className="prompt-layout">
        <nav>
          {(Object.keys(operations) as Operation[]).map((key) => (
            <button
              key={key}
              aria-current={key === operation ? "page" : undefined}
              onClick={() => {
                if (
                  prompt !== getPrompt(operation) &&
                  !window.confirm("Discard unsaved prompt changes?")
                )
                  return;
                setOperation(key);
              }}
            >
              {operations[key].name}
            </button>
          ))}
        </nav>
        <div>
          <h4>{operations[operation].name}</h4>
          <p>{operations[operation].description}</p>
          <p className="ai-muted">
            {getPrompt(operation) === operations[operation].template
              ? "Default"
              : "Customized"}
          </p>
          <div className="prompt-variables">
            {operations[operation].variables.map((variable) => (
              <button
                key={variable}
                disabled={showDefault}
                title={`Insert ${variable}`}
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
          <textarea
            ref={editor}
            className="prompt-editor"
            value={showDefault ? operations[operation].template : prompt}
            readOnly={showDefault}
            onChange={(event) => setPromptText(event.target.value)}
          />
          <div className="actions">
            <button
              disabled={showDefault || prompt === getPrompt(operation)}
              onClick={() => {
                void setPrompt(operation, prompt)
                  .then(() => setMessage("Prompt saved."))
                  .catch((reason) => setMessage(String(reason)));
              }}
            >
              Save
            </button>
            <button
              onClick={() => {
                void setPrompt(operation, undefined)
                  .then(() => {
                    setPromptText(operations[operation].template);
                    setShowDefault(false);
                  })
                  .catch((reason) => setMessage(String(reason)));
              }}
            >
              Reset to default
            </button>
            <div className="ai-menu-wrap" ref={menuContainer}>
              <button
                className="icon-action"
                title="Prompt actions"
                aria-label="Prompt actions"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(!menuOpen)}
              >
                ···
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
                    {showDefault ? "Edit prompt" : "View default"}
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      void writeText(
                        showDefault ? operations[operation].template : prompt,
                      ).catch((reason) => setMessage(String(reason)));
                      setMenuOpen(false);
                    }}
                  >
                    Copy prompt
                  </button>
                </div>
              )}
            </div>
          </div>
          {message && <p role="status">{message}</p>}
        </div>
      </div>
    </div>
  );
}
