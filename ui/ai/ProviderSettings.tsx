import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bot,
  Cloud,
  Ellipsis,
  Globe,
  Monitor,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useDismissMenu } from "../shared/useDismissMenu";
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
type Kind = "chatgpt" | "lm" | "openai" | "custom";
const blank = (kind: Kind): Form => ({
  name: kind === "lm" ? "LM Studio" : kind === "openai" ? "OpenAI" : "",
  endpoint:
    kind === "lm"
      ? "http://127.0.0.1:1234/v1"
      : kind === "openai"
        ? "https://api.openai.com/v1"
        : "",
  model: "",
  temperature: 0.2,
  is_default: true,
  api_key: "",
  clear_key: false,
});
const kindFor = (provider: Pick<Provider, "id" | "endpoint">): Kind =>
  provider.id === -1
    ? "chatgpt"
    : provider.endpoint === "http://127.0.0.1:1234/v1"
      ? "lm"
      : provider.endpoint === "https://api.openai.com/v1"
        ? "openai"
        : "custom";
const info: Record<
  Kind,
  { name: string; description: string; icon: typeof Bot }
> = {
  chatgpt: {
    name: "ChatGPT",
    description: "Connect your ChatGPT account",
    icon: Bot,
  },
  lm: {
    name: "LM Studio",
    description: "Run models on your computer",
    icon: Monitor,
  },
  openai: {
    name: "OpenAI",
    description: "Connect with an API key",
    icon: Cloud,
  },
  custom: {
    name: "Custom API",
    description: "Use an OpenAI-compatible endpoint",
    icon: Globe,
  },
};
function ProviderIcon({ kind }: { kind: Kind }) {
  const Icon = info[kind].icon;
  return (
    <span className={`provider-icon ${kind}`}>
      <Icon size={18} aria-hidden="true" />
    </span>
  );
}

export function ProviderSettings({
  hidden,
  onDirtyChange,
}: {
  hidden: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [form, setForm] = useState<Form>(blank("lm"));
  const [savedForm, setSavedForm] = useState("");
  const [kind, setKind] = useState<Kind>("lm");
  const [view, setView] = useState<"picker" | "form" | "chatgpt">("picker");
  const [models, setModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const modelRequest = useRef(0);
  const [modelLabels, setModelLabels] = useState<Record<string, string>>({});
  const [manualModel, setManualModel] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useDismissMenu(menu, setMenu);
  const dirty = view === "form" && JSON.stringify(form) !== savedForm;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  async function refresh() {
    const result = await invoke<Provider[]>("ai_providers");
    setProviders(result);
    return result;
  }
  const discover = useCallback(async (input: Form) => {
    const request = ++modelRequest.current;
    setModelsLoading(true);
    setMessage("Fetching models…");
    try {
      const result =
        input.id === -1
          ? await invoke<{ slug: string; display_name: string }[]>(
              "chatgpt_models",
            )
          : (
              await invoke<string[]>("ai_models", {
                input: {
                  ...input,
                  id: input.id ?? null,
                  api_key: input.api_key || null,
                },
              })
            ).map((slug) => ({ slug, display_name: slug }));
      if (request !== modelRequest.current) return;
      const unique = [
        ...new Map(
          result.map((model) => [model.slug, model.display_name]),
        ).entries(),
      ];
      setModels(unique.map(([slug]) => slug));
      setModelLabels(Object.fromEntries(unique));
      setMessage(
        unique.length
          ? ""
          : "No models available. Enter a model ID manually or check the provider.",
      );
    } catch (reason) {
      if (request === modelRequest.current) setMessage(String(reason));
    } finally {
      if (request === modelRequest.current) setModelsLoading(false);
    }
  }, []);
  const clearModels = useCallback(() => {
    modelRequest.current += 1;
    setModelsLoading(false);
    setModels([]);
    setModelLabels({});
    setMessage((current) => (current === "Fetching models…" ? "" : current));
  }, []);

  const select = useCallback(
    (provider: Provider) => {
      const selected = { ...provider, api_key: "", clear_key: false };
      setForm(selected);
      setSavedForm(JSON.stringify(selected));
      setKind(kindFor(provider));
      setView("form");
      clearModels();
      setManualModel(false);
      setMessage("");
      setMenu(false);
      void discover(selected);
    },
    [clearModels, discover],
  );
  useEffect(() => {
    let cancelled = false;
    void refresh()
      .then((items) => {
        if (!cancelled && items[0]) select(items[0]);
      })
      .catch((reason) => {
        if (!cancelled) setMessage(String(reason));
      });
    return () => {
      cancelled = true;
      modelRequest.current += 1;
    };
  }, [select]);
  async function navigate(action: () => void) {
    if (
      dirty &&
      !(await ask("Discard unsaved provider changes?", {
        title: "Unsaved changes",
        kind: "warning",
        okLabel: "Discard",
        cancelLabel: "Cancel",
      }))
    )
      return;
    action();
  }
  function create(next: Kind) {
    setKind(next);
    clearModels();
    setManualModel(false);
    setMessage("");
    if (next === "chatgpt") {
      setView("chatgpt");
      return;
    }
    setForm(blank(next));
    setSavedForm("");
    setView("form");
  }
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
  async function makeDefault(provider: Provider) {
    setBusy(true);
    setMessage("");
    try {
      await invoke<number>("ai_save_provider", {
        input: {
          ...provider,
          is_default: true,
          api_key: null,
          clear_key: false,
        },
      });
      setForm((current) => ({ ...current, is_default: true }));
      setSavedForm(
        JSON.stringify({
          ...provider,
          is_default: true,
          api_key: "",
          clear_key: false,
        }),
      );
      await refresh();
      setMessage("Default provider updated.");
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
      if (account) select(account);
      setMessage("ChatGPT connected. Refresh models to choose one.");
    } catch (reason) {
      setMessage(String(reason));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    const id = form.id;
    if (id === undefined) return;
    setMenu(false);
    setBusy(true);
    try {
      const confirmed = await ask(
        id === -1
          ? "Sign out of ChatGPT in Agents Director? Your browser may remain signed in."
          : "Remove this provider and its stored API key?",
        {
          title: id === -1 ? "Sign out" : "Remove provider",
          kind: "warning",
          okLabel: id === -1 ? "Sign out" : "Remove",
          cancelLabel: "Cancel",
        },
      );
      if (!confirmed) return;
      let signOutError = "";
      if (id === -1) {
        try {
          await invoke("chatgpt_sign_out");
        } catch (reason) {
          signOutError = String(reason);
        }
      } else await invoke("ai_delete_provider", { id });
      const items = await refresh();
      if (items[0]) select(items[0]);
      else {
        setView("picker");
        setMessage("");
      }
      if (signOutError) setMessage(signOutError);
    } catch (reason) {
      setMessage(String(reason));
    } finally {
      setBusy(false);
    }
  }
  const selected = providers.find((provider) => provider.id === form.id);
  const storedKey = !!selected?.has_key;
  return (
    <div className="settings-content provider-settings" hidden={hidden}>
      <h3>AI Providers</h3>
      <div className="provider-layout">
        <div className="provider-list">
          {providers.map((provider) => {
            const type = kindFor(provider);
            return (
              <button
                key={provider.id}
                disabled={busy}
                aria-current={
                  view === "form" && form.id === provider.id
                    ? "page"
                    : undefined
                }
                onClick={() => void navigate(() => select(provider))}
              >
                <ProviderIcon kind={type} />
                <span className="provider-list-text">
                  <strong>
                    {type === "chatgpt" ? "ChatGPT" : provider.name}
                    {type !== "chatgpt" &&
                      providers.some(
                        (other) =>
                          other.id !== provider.id &&
                          other.name === provider.name &&
                          other.endpoint === provider.endpoint,
                      ) &&
                      ` #${provider.id}`}
                  </strong>
                  <small
                    title={
                      type === "chatgpt"
                        ? "Account connection"
                        : provider.endpoint
                    }
                  >
                    {type === "chatgpt"
                      ? "Account connection"
                      : provider.endpoint}
                  </small>
                  {provider.is_default && (
                    <span className="provider-default">Default</span>
                  )}
                </span>
              </button>
            );
          })}
          <button
            className="provider-add"
            disabled={busy}
            onClick={() =>
              void navigate(() => {
                setView("picker");
                setMessage("");
              })
            }
          >
            <Plus size={16} /> Add Provider
          </button>
        </div>
        <div className="provider-detail">
          {view === "picker" ? (
            <div className="provider-picker">
              <h4>Add a provider</h4>
              <p>Choose a connection to configure.</p>
              {(
                [
                  ["Account-based connections", ["chatgpt"]],
                  ["Local models", ["lm"]],
                  ["API connections", ["openai", "custom"]],
                ] as [string, Kind[]][]
              ).map(([group, kinds]) => (
                <section key={group}>
                  <h5>{group}</h5>
                  {kinds
                    .filter(
                      (type) =>
                        type !== "chatgpt" ||
                        !providers.some((p) => p.id === -1),
                    )
                    .map((type) => (
                      <button
                        key={type}
                        disabled={busy}
                        onClick={() => create(type)}
                      >
                        <ProviderIcon kind={type} />
                        <span>
                          <strong>{info[type].name}</strong>
                          <small>{info[type].description}</small>
                        </span>
                      </button>
                    ))}
                </section>
              ))}
            </div>
          ) : (
            <>
              {form.id === undefined || view === "chatgpt" ? (
                <div className="provider-navigation">
                  <button
                    className="icon-action"
                    title="Back to provider types"
                    aria-label="Back to provider types"
                    onClick={() => void navigate(() => setView("picker"))}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void navigate(() =>
                        providers[0] ? select(providers[0]) : setView("picker"),
                      )
                    }
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
              <header className="provider-header">
                <ProviderIcon kind={kind} />
                <span>
                  <strong>
                    {kind === "chatgpt"
                      ? "ChatGPT"
                      : form.name || info[kind].name}
                  </strong>
                  <small>
                    {kind === "chatgpt"
                      ? selected?.name || "Account connection"
                      : form.endpoint || info[kind].description}
                  </small>
                </span>
                {view === "form" && form.id !== undefined && (
                  <div className="provider-menu" ref={menuRef}>
                    <button
                      className="icon-action"
                      title="Provider actions"
                      aria-label="Provider actions"
                      aria-expanded={menu}
                      onClick={() => setMenu(!menu)}
                    >
                      <Ellipsis size={18} />
                    </button>
                    {menu && (
                      <div className="ai-popover">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void remove()}
                        >
                          {kind === "chatgpt" ? "Sign out" : "Remove provider"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </header>
              {message && (
                <p className="provider-message" role="status">
                  {message}
                </p>
              )}
              {view === "chatgpt" ? (
                <div className="provider-connect">
                  <p>
                    Connect your ChatGPT account for AI-assisted editing.
                    Requests count toward applicable plan limits.
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void connectChatgpt(false)}
                  >
                    Sign in with ChatGPT
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void connectChatgpt(true)}
                  >
                    Use a different account
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void save();
                  }}
                >
                  <fieldset className="provider-fields" disabled={busy}>
                    <section className="provider-section">
                      <h5>Connection</h5>
                      {kind === "chatgpt" ? (
                        <>
                          <p>
                            Connected to your ChatGPT account. Requests count
                            toward applicable plan limits.
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              void library
                                .openSource(
                                  "https://chatgpt.com/settings/usage",
                                )
                                .catch((reason) => setMessage(String(reason)))
                            }
                          >
                            Manage usage
                          </button>
                        </>
                      ) : (
                        <>
                          <label>
                            Name
                            <input
                              required
                              value={form.name}
                              onChange={(event) =>
                                setForm({ ...form, name: event.target.value })
                              }
                            />
                          </label>
                          <label>
                            {kind === "lm" ? "Server address" : "Endpoint"}
                            <input
                              required
                              type="url"
                              value={form.endpoint}
                              onChange={(event) => {
                                clearModels();
                                setForm({
                                  ...form,
                                  endpoint: event.target.value,
                                });
                              }}
                            />
                          </label>
                          {kind !== "lm" && (
                            <label>
                              API key {storedKey && <small>(stored)</small>}
                              <input
                                type="password"
                                autoComplete="off"
                                value={form.api_key}
                                onChange={(event) => {
                                  clearModels();
                                  setForm({
                                    ...form,
                                    api_key: event.target.value,
                                    clear_key: false,
                                  });
                                }}
                              />
                            </label>
                          )}
                        </>
                      )}
                    </section>
                    <section className="provider-section">
                      <h5>Model{models.length > 0 && ` (${models.length})`}</h5>
                      <div className="provider-model">
                        <label>
                          <span className="sr-only">Model</span>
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
                            {kind !== "chatgpt" && (
                              <option value="__manual__">
                                Enter model ID manually…
                              </option>
                            )}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="icon-action"
                          title="Refresh models"
                          aria-label="Refresh models"
                          disabled={modelsLoading}
                          onClick={() => void discover(form)}
                        >
                          <RefreshCw size={16} />
                        </button>
                      </div>
                      {manualModel && kind !== "chatgpt" && (
                        <label>
                          Model ID
                          <input
                            value={form.model}
                            onChange={(event) =>
                              setForm({ ...form, model: event.target.value })
                            }
                          />
                        </label>
                      )}
                      {kind === "lm" && (
                        <small>
                          Start the local server in LM Studio to discover
                          models.
                        </small>
                      )}
                    </section>
                    {kind !== "chatgpt" && (
                      <section className="provider-section">
                        <h5>Settings</h5>
                        <label>
                          Temperature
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
                        {kind === "lm" && (
                          <label>
                            API key {storedKey && <small>(stored)</small>}
                            <input
                              type="password"
                              autoComplete="off"
                              value={form.api_key}
                              onChange={(event) => {
                                clearModels();
                                setForm({
                                  ...form,
                                  api_key: event.target.value,
                                  clear_key: false,
                                });
                              }}
                            />
                          </label>
                        )}
                        {storedKey && (
                          <label>
                            <input
                              type="checkbox"
                              checked={form.clear_key}
                              onChange={(event) => {
                                clearModels();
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
                      </section>
                    )}
                    <div className="provider-save">
                      <button
                        type="button"
                        disabled={!selected || selected.is_default}
                        onClick={() => {
                          if (selected) void makeDefault(selected);
                        }}
                      >
                        Make default
                      </button>
                      <button
                        className="primary"
                        type="submit"
                        disabled={!dirty}
                      >
                        Save Changes
                      </button>
                    </div>
                  </fieldset>
                </form>
              )}
            </>
          )}
          {view === "picker" && message && <p role="status">{message}</p>}
        </div>
      </div>
    </div>
  );
}
