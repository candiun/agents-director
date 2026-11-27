import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { ask } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { getPrompt, loadPrompts, operations, resolveTemplate, setPrompt, type Operation } from "./aiPrompts";

export interface Provider { id: number; name: string; endpoint: string; model: string; temperature: number; is_default: boolean; has_key: boolean }
interface Form { id?: number; name: string; endpoint: string; model: string; temperature: number; is_default: boolean; api_key: string; clear_key: boolean }
const blank = (): Form => ({ name: "LM Studio", endpoint: "http://127.0.0.1:1234/v1", model: "", temperature: 0.2, is_default: true, api_key: "", clear_key: false });

export function AISettings({ initial, onClose }: { initial: "providers" | "prompts"; onClose: () => void }) {
  const [tab, setTab] = useState(initial);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [models, setModels] = useState<string[]>([]);
  const [manualModel, setManualModel] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<Operation>("improve");
  const [prompt, setPromptText] = useState(() => getPrompt("improve"));
  const [showDefault, setShowDefault] = useState(false);
  const [promptsLoaded, setPromptsLoaded] = useState(false);
  const [promptPreview, setPromptPreview] = useState<string>();
  async function refresh() { setProviders(await invoke<Provider[]>("ai_providers")); }
  useEffect(() => { void refresh().catch(reason => setMessage(String(reason))); void loadPrompts().then(() => setPromptsLoaded(true)).catch(reason => setMessage(String(reason))); }, []);
  useEffect(() => { setPromptText(getPrompt(operation)); setShowDefault(false); setPromptPreview(undefined); }, [operation, promptsLoaded]);
  async function save() {
    setBusy(true); setMessage("");
    try { const id = await invoke<number>("ai_save_provider", { input: { ...form, id: form.id ?? null, api_key: form.api_key || null } }); setForm({ ...form, id, api_key: "", clear_key: false }); await refresh(); setMessage("Provider saved."); }
    catch (reason) { setMessage(String(reason)); } finally { setBusy(false); }
  }
  async function discover() {
    setBusy(true); setMessage("Fetching models…");
    try { const result = await invoke<string[]>("ai_models", { input: { ...form, id: form.id ?? null, api_key: form.api_key || null } }); const unique = [...new Set(result)].sort((a, b) => a.localeCompare(b)); setModels(unique); setManualModel(false); setMessage(unique.length ? `${unique.length} models available.` : "No models available. Enter a model ID manually or check the provider."); }
    catch (reason) { setMessage(String(reason)); } finally { setBusy(false); }
  }
  return <div className="settings-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section className="ai-settings" role="dialog" aria-modal="true" aria-label="Settings" onKeyDown={event => { if (event.key === "Escape") onClose(); }}>
    <header><h2>Settings</h2><button className="icon-action" title="Close settings" aria-label="Close settings" onClick={onClose}><X size={18} /></button></header><div className="settings-layout"><nav><button aria-current={tab === "providers" ? "page" : undefined} onClick={() => setTab("providers")}>AI Providers</button><button aria-current={tab === "prompts" ? "page" : undefined} onClick={() => setTab("prompts")}>AI Prompts</button></nav>
    {tab === "providers" ? <div className="settings-content"><h3>AI Providers</h3><p>Credentials are stored in system credential storage. HTTP endpoints outside this computer do not accept API keys.</p>
      <div className="provider-list">{providers.map(provider => <button key={provider.id} disabled={busy} onClick={() => { setForm({ ...provider, api_key: "", clear_key: false }); setModels([]); setManualModel(false); setMessage(""); }}>{provider.name}{provider.is_default ? " · Default" : ""}</button>)}<button disabled={busy} onClick={() => { setForm(blank()); setModels([]); setManualModel(false); setMessage(""); }}>Add provider</button></div>
      <form onSubmit={event => { event.preventDefault(); void save(); }}><fieldset className="provider-fields" disabled={busy}><label>Preset <select onChange={event => { const preset = event.target.value; setModels([]); if (preset === "lm") setForm({ ...form, name: "LM Studio", endpoint: "http://127.0.0.1:1234/v1" }); if (preset === "openai") setForm({ ...form, name: "OpenAI", endpoint: "https://api.openai.com/v1" }); }} defaultValue=""><option value="">Custom</option><option value="lm">LM Studio</option><option value="openai">OpenAI</option></select></label>
      <label>Name <input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label><label>Endpoint <input required type="url" value={form.endpoint} onChange={event => { setModels([]); setForm({ ...form, endpoint: event.target.value }); }} /></label>
      <label>API key {form.id && providers.find(p => p.id === form.id)?.has_key && "(stored)"}<input type="password" autoComplete="off" value={form.api_key} onChange={event => { setModels([]); setForm({ ...form, api_key: event.target.value, clear_key: false }); }} /></label>{form.id && providers.find(p => p.id === form.id)?.has_key && <label><input type="checkbox" checked={form.clear_key} onChange={event => { setModels([]); setForm({ ...form, clear_key: event.target.checked, api_key: "" }); }} /> Remove stored key</label>}
      <label>Model <select value={manualModel ? "__manual__" : form.model} onChange={event => { if (event.target.value === "__manual__") setManualModel(true); else { setManualModel(false); setForm({ ...form, model: event.target.value }); } }}><option value="">Select a model</option>{form.model && !models.includes(form.model) && <option value={form.model}>{form.model}</option>}{models.map(model => <option key={model} value={model}>{model}</option>)}<option value="__manual__">Enter model ID manually…</option></select></label>{manualModel && <label>Model ID <input value={form.model} onChange={event => setForm({ ...form, model: event.target.value })} /></label>}<button type="button" onClick={() => void discover()}>Fetch models</button>
      <label>Temperature <input type="number" min="0" max="2" step="0.1" value={form.temperature} onChange={event => setForm({ ...form, temperature: Number(event.target.value) })} /></label><label><input type="checkbox" checked={form.is_default} onChange={event => setForm({ ...form, is_default: event.target.checked })} /> Default provider</label>
      <div className="actions"><button type="submit">Save</button>{form.id && <button type="button" onClick={() => { const id = form.id; setBusy(true); void ask("Remove this provider and its stored API key?", { title: "Remove provider", kind: "warning", okLabel: "Remove", cancelLabel: "Cancel" }).then(async confirmed => { if (confirmed) { await invoke("ai_delete_provider", { id }); setForm(blank()); setModels([]); setManualModel(false); await refresh(); } }).catch(reason => setMessage(String(reason))).finally(() => setBusy(false)); }}>Remove</button>}</div></fieldset></form>{message && <p role="status">{message}</p>}</div>
    : <div className="settings-content"><h3>AI Prompts</h3><div className="prompt-layout"><nav>{(Object.keys(operations) as Operation[]).map(key => <button key={key} aria-current={key === operation ? "page" : undefined} onClick={() => setOperation(key)}>{operations[key].name}</button>)}</nav><div><h4>{operations[operation].name}</h4><p>{operations[operation].description}</p><p>Variables: {operations[operation].variables.map(v => `{{${v}}}`).join(", ")}</p><p>{getPrompt(operation) === operations[operation].template ? "Default prompt" : "Customized prompt"}</p><textarea className="prompt-editor" value={showDefault ? operations[operation].template : prompt} readOnly={showDefault} onChange={event => setPromptText(event.target.value)} /><div className="actions"><button onClick={() => { void setPrompt(operation, prompt).then(() => setMessage("Prompt saved.")).catch(reason => setMessage(String(reason))); }}>Save</button><button onClick={() => { void setPrompt(operation, undefined).then(() => { setPromptText(operations[operation].template); setShowDefault(false); }).catch(reason => setMessage(String(reason))); }}>Reset to default</button><button onClick={() => setShowDefault(!showDefault)}>{showDefault ? "Edit prompt" : "View default"}</button><button onClick={() => void writeText(showDefault ? operations[operation].template : prompt)}>Copy</button><button onClick={() => { try { setPromptPreview(resolveTemplate(operation, showDefault ? operations[operation].template : prompt, { document: "[Example document]", document_name: "Example document", selection: "[Example selection]", reference: "[Example reference]", reference_name: "Example reference", user_instruction: "[Example instruction]", target_tokens: "1000" })); } catch (reason) { setPromptPreview(String(reason)); } }}>Preview request</button></div>{promptPreview && <><p>Example context. The assistant shows the exact request before sending.</p><pre className="ai-prompt-preview">{promptPreview}</pre></>}{message && <p role="status">{message}</p>}</div></div></div>}
    </div></section></div>;
}
