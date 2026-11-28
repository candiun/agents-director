import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { Provider } from "./types";
import { library } from "../library";

interface Form {
  id?: number;
  name: string;
  endpoint: string;
  model: string;
  temperature: number;
  is_default: boolean;
  api_key: string;
  clear_key: boolean;
}
const blank = (): Form => ({
  name: "LM Studio",
  endpoint: "http://127.0.0.1:1234/v1",
  model: "",
  temperature: 0.2,
  is_default: true,
  api_key: "",
  clear_key: false,
});

export function ProviderSettings({ hidden }: { hidden: boolean }) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [savedForm, setSavedForm] = useState(() => JSON.stringify(blank()));
  const [models, setModels] = useState<string[]>([]);
  const [modelLabels, setModelLabels] = useState<Record<string, string>>({});
  const [manualModel, setManualModel] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const result = await invoke<Provider[]>("ai_providers");
    setProviders(result);
    return result;
  }
  useEffect(() => {
    void refresh().catch((reason) => setMessage(String(reason)));
  }, []);

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const id = await invoke<number>("ai_save_provider", {
        input: { ...form, id: form.id ?? null, api_key: form.api_key || null },
      });
      const saved = { ...form, id, api_key: "", clear_key: false };
      setForm(saved);
      setSavedForm(JSON.stringify(saved));
      await refresh();
      setMessage("Provider saved.");
    } catch (reason) {
      setMessage(String(reason));
    } finally {
      setBusy(false);
    }
  }
  async function discover() {
    setBusy(true);
    setMessage("Fetching models…");
    try {
      const result =
        form.id === -1
          ? await invoke<{ slug: string; display_name: string }[]>(
              "chatgpt_models",
            )
          : (
              await invoke<string[]>("ai_models", {
                input: {
                  ...form,
                  id: form.id ?? null,
                  api_key: form.api_key || null,
                },
              })
            ).map((slug) => ({ slug, display_name: slug }));
      const unique = [
        ...new Map(
          result.map((model) => [model.slug, model.display_name]),
        ).entries(),
      ];
      setModels(unique.map(([slug]) => slug));
      setModelLabels(Object.fromEntries(unique));
      setManualModel(false);
      setMessage(
        unique.length
          ? `${unique.length} models available.`
          : "No models available. Enter a model ID manually or check the provider.",
      );
    } catch (reason) {
      setMessage(String(reason));
    } finally {
      setBusy(false);
    }
  }
  async function connectChatgpt(newAccount: boolean) {
    setBusy(true);
    setMessage("Complete sign-in and consent in your browser.");
    try {
      await invoke("chatgpt_sign_in", { newAccount });
      const items = await refresh();
      const account = items.find((item) => item.id === -1);
      if (account) {
        const connected = { ...account, api_key: "", clear_key: false };
        setForm(connected);
        setSavedForm(JSON.stringify(connected));
      }
      setModels([]);
      setModelLabels({});
      setManualModel(false);
      setMessage("ChatGPT connected. Fetch models to choose one.");
    } catch (reason) {
      setMessage(String(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings-content" hidden={hidden}>
      <h3>AI Providers</h3>
      {message && <p role="status">{message}</p>}
      <div className="provider-layout">
        <div className="provider-list">
          {providers.map((provider) => (
            <button
              key={provider.id}
              disabled={busy}
              aria-current={form.id === provider.id ? "page" : undefined}
              onClick={() => {
                const selected = { ...provider, api_key: "", clear_key: false };
                setForm(selected);
                setSavedForm(JSON.stringify(selected));
                setModels([]);
                setModelLabels({});
                setManualModel(false);
                setMessage("");
              }}
            >
              {provider.name}
              {provider.is_default ? " · Default" : ""}
            </button>
          ))}
          <button
            disabled={busy}
            onClick={() => {
              setForm(blank());
              setModels([]);
              setModelLabels({});
              setManualModel(false);
              setMessage("");
            }}
          >
            <Plus size={16} /> Add provider
          </button>
          {!providers.some((provider) => provider.id === -1) && (
            <button disabled={busy} onClick={() => void connectChatgpt(false)}>
              Continue with ChatGPT
            </button>
          )}
        </div>
        <div className="provider-detail">
          {!providers.some((provider) => provider.id === -1) && (
            <button disabled={busy} onClick={() => void connectChatgpt(true)}>
              Use a different ChatGPT account
            </button>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset className="provider-fields" disabled={busy}>
              {form.id !== -1 && (
                <>
                  <label>
                    Preset{" "}
                    <select
                      onChange={(event) => {
                        const preset = event.target.value;
                        setModels([]);
                        if (preset === "lm")
                          setForm({
                            ...form,
                            name: "LM Studio",
                            endpoint: "http://127.0.0.1:1234/v1",
                          });
                        if (preset === "openai")
                          setForm({
                            ...form,
                            name: "OpenAI",
                            endpoint: "https://api.openai.com/v1",
                          });
                      }}
                      defaultValue=""
                    >
                      <option value="">Custom</option>
                      <option value="lm">LM Studio</option>
                      <option value="openai">OpenAI</option>
                    </select>
                  </label>
                  <label>
                    Name{" "}
                    <input
                      required
                      value={form.name}
                      onChange={(event) =>
                        setForm({ ...form, name: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Endpoint{" "}
                    <input
                      required
                      type="url"
                      value={form.endpoint}
                      onChange={(event) => {
                        setModels([]);
                        setForm({ ...form, endpoint: event.target.value });
                      }}
                    />
                  </label>
                  <label>
                    API key{" "}
                    {form.id &&
                      providers.find((p) => p.id === form.id)?.has_key &&
                      "(stored)"}
                    <input
                      type="password"
                      autoComplete="off"
                      value={form.api_key}
                      onChange={(event) => {
                        setModels([]);
                        setForm({
                          ...form,
                          api_key: event.target.value,
                          clear_key: false,
                        });
                      }}
                    />
                  </label>
                  {form.id &&
                    providers.find((p) => p.id === form.id)?.has_key && (
                      <label>
                        <input
                          type="checkbox"
                          checked={form.clear_key}
                          onChange={(event) => {
                            setModels([]);
                            setForm({
                              ...form,
                              clear_key: event.target.checked,
                              api_key: "",
                            });
                          }}
                        />{" "}
                        Remove stored key
                      </label>
                    )}
                </>
              )}
              {form.id === -1 && (
                <>
                  <p>
                    Using your ChatGPT plan. Requests are sent to OpenAI and
                    count toward applicable plan limits.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void library
                        .openSource("https://chatgpt.com/settings/usage")
                        .catch((reason) => setMessage(String(reason)))
                    }
                  >
                    Manage usage
                  </button>
                </>
              )}
              <label>
                Model{" "}
                <select
                  value={manualModel ? "__manual__" : form.model}
                  onChange={(event) => {
                    if (event.target.value === "__manual__")
                      setManualModel(true);
                    else {
                      setManualModel(false);
                      setForm({ ...form, model: event.target.value });
                    }
                  }}
                >
                  <option value="">Select a model</option>
                  {form.model && !models.includes(form.model) && (
                    <option value={form.model}>{form.model}</option>
                  )}
                  {models.map((model) => (
                    <option key={model} value={model}>
                      {modelLabels[model] ?? model}
                    </option>
                  ))}
                  {form.id !== -1 && (
                    <option value="__manual__">Enter model ID manually…</option>
                  )}
                </select>
              </label>
              {manualModel && form.id !== -1 && (
                <label>
                  Model ID{" "}
                  <input
                    value={form.model}
                    onChange={(event) =>
                      setForm({ ...form, model: event.target.value })
                    }
                  />
                </label>
              )}
              <button type="button" onClick={() => void discover()}>
                Fetch models
              </button>
              {form.id !== -1 && (
                <details>
                  <summary>Advanced</summary>
                  <label>
                    Temperature{" "}
                    <input
                      type="number"
                      min="0"
                      max="2"
                      step="0.1"
                      value={form.temperature}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          temperature: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                </details>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(event) =>
                    setForm({ ...form, is_default: event.target.checked })
                  }
                />{" "}
                Default provider
              </label>
              <div className="actions">
                <button
                  type="submit"
                  disabled={JSON.stringify(form) === savedForm}
                >
                  Save
                </button>
                {form.id && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = form.id;
                      setBusy(true);
                      void ask(
                        id === -1
                          ? "Sign out of ChatGPT in Agents Director? Your browser may remain signed in."
                          : "Remove this provider and its stored API key?",
                        {
                          title: id === -1 ? "Sign out" : "Remove provider",
                          kind: "warning",
                          okLabel: id === -1 ? "Sign out" : "Remove",
                          cancelLabel: "Cancel",
                        },
                      )
                        .then(async (confirmed) => {
                          if (confirmed) {
                            if (id === -1) {
                              try {
                                await invoke("chatgpt_sign_out");
                                setMessage(
                                  "Signed out of Agents Director. Your browser may still be signed in to ChatGPT.",
                                );
                              } catch (reason) {
                                setMessage(String(reason));
                              }
                            } else await invoke("ai_delete_provider", { id });
                            setForm(blank());
                            setModels([]);
                            setManualModel(false);
                            await refresh();
                          }
                        })
                        .catch((reason) => setMessage(String(reason)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    {form.id === -1 ? "Sign out" : "Remove"}
                  </button>
                )}
              </div>
            </fieldset>
          </form>
        </div>
      </div>
    </div>
  );
}
