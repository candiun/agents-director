import { invoke } from "@tauri-apps/api/core";
import { ask, open as openDialog } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { ConflictDiff } from "./ConflictDiff";
import { DocumentEditor } from "./DocumentEditor";
import { DocumentToolbar } from "./DocumentToolbar";
import { TemplateMenu } from "./TemplateMenu";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { BookOpen, CodeXml, Columns2, Copy, PanelRight, PanelRightOpen, Sparkles, Upload } from "lucide-react";
import type { ReferenceDocument } from "./ReferencePane";
import { ExportDialog } from "./ExportDialog";

interface Draft { base: string; text: string }
interface Current { path: string; disk: string; draft: Draft; generation: number; unavailable: boolean }

const recentKey = "agents-director.files.recent.v1";
const draftKey = (path: string) => `agents-director.file-draft.v1.${path}`;

export function discardLiveDraft(path: string) {
  localStorage.removeItem(draftKey(path));
  window.dispatchEvent(new CustomEvent("discard-live-file-draft", { detail: path }));
}

function paths(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function savedDraft(path: string): Draft | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(draftKey(path)) ?? "null");
    if (value && typeof value === "object" && "base" in value && "text" in value &&
        typeof value.base === "string" && typeof value.text === "string") {
      return { base: value.base, text: value.text };
    }
  } catch {
    // Keep the file usable if stored draft data is malformed.
  }
  return undefined;
}

function draftFor(path: string, disk: string): Draft {
  const draft = savedDraft(path);
  return draft && draft.text !== disk ? draft : { base: disk, text: disk };
}

interface Props {
  active: boolean;
  onOpened: (path: string, dirty: boolean) => void;
  onRecents: (paths: string[]) => void;
  onDirty: (path: string, dirty: boolean) => void;
  referenceOpen: boolean;
  insertion?: string;
  onInsertionDone: () => void;
  onReference: (path: string, content?: string) => void;
  onFork: (path: string, content: string) => void;
  aiOpen: boolean;
  reference?: ReferenceDocument;
  aiMerge?: ReferenceDocument & { selected: boolean };
  aiSourceRewrite?: ReferenceDocument;
}

export function LiveFiles({ active, onOpened, onRecents, onDirty, referenceOpen, insertion, onInsertionDone, onReference, onFork, aiOpen, reference, aiMerge, aiSourceRewrite }: Props) {
  const [recents, setRecents] = useState(() => paths(recentKey));
  const [current, setCurrent] = useState<Current>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ path: string; x: number; y: number }>();
  const [exporting, setExporting] = useState(false);
  const [exportText, setExportText] = useState<string>();
  const [rendered, setRendered] = useState(false);
  const picking = useRef(false);
  const pickRef = useRef<() => Promise<void>>(async () => {});
  const loadRef = useRef<(path: string) => Promise<void>>(async () => {});
  const loadVersion = useRef(0);
  const discarding = useRef(false);
  useEffect(() => { if (insertion !== undefined) setRendered(false); }, [insertion]);

  function showPathMenu(event: React.MouseEvent, selected: string) {
    event.preventDefault();
    setMenu({ path: selected, x: event.clientX, y: event.clientY });
  }

  async function load(selected: string) {
    if (current?.path === selected) {
      onOpened(selected, current.draft.base !== current.draft.text);
      return;
    }
    const version = ++loadVersion.current;
    setRendered(false);
    setBusy(true);
    setError("");
    try {
      const disk = await invoke<string>("read_live_file", { path: selected });
      if (version !== loadVersion.current) return;
      const next = recents.includes(selected) ? recents : [selected, ...recents].slice(0, 30);
      localStorage.setItem(recentKey, JSON.stringify(next));
      setRecents(next);
      const draft = draftFor(selected, disk);
      setCurrent(previous => ({ path: selected, disk, draft, generation: (previous?.generation ?? 0) + 1, unavailable: false }));
      onOpened(selected, draft.base !== draft.text);
    } catch (reason) {
      if (version !== loadVersion.current) return;
      setError(String(reason));
      const draft = savedDraft(selected);
      if (draft) {
        setCurrent(previous => ({ path: selected, disk: draft.base, draft, generation: (previous?.generation ?? 0) + 1, unavailable: true }));
      } else setCurrent(undefined);
      onOpened(selected, !!draft && draft.base !== draft.text);
    } finally {
      if (version === loadVersion.current) setBusy(false);
    }
  }

  async function pick() {
    if (picking.current) return;
    picking.current = true;
    try {
      const selected = await openDialog({ multiple: false, directory: false, filters: [{ name: "Markdown", extensions: ["md"] }] });
      if (selected) await load(selected);
    } catch (reason) {
      setError(String(reason));
    } finally {
      picking.current = false;
    }
  }
  pickRef.current = pick;
  loadRef.current = load;

  useEffect(() => {
    void invoke("update_recent_files", { paths: recents }).catch(reason => setError(String(reason)));
    onRecents(recents);
  }, [recents]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let stopRecent: (() => void) | undefined;
    void listen("open-live-file", () => void pickRef.current()).then(stop => {
      if (disposed) stop();
      else unlisten = stop;
    }).catch(reason => setError(String(reason)));
    void listen<string>("open-recent-file", event => void loadRef.current(event.payload)).then(stop => {
      if (disposed) stop(); else stopRecent = stop;
    }).catch(reason => setError(String(reason)));
    function activate(event: Event) {
      const selected = (event as CustomEvent<string>).detail;
      if (selected) void loadRef.current(selected);
    }
    function openPicker() { void pickRef.current(); }
    function cancelLoad() { loadVersion.current++; setBusy(false); }
    function discardDraft(event: Event) {
      const path = (event as CustomEvent<string>).detail;
      setCurrent(previous => previous?.path === path ? undefined : previous);
    }
    function contextMenu(event: Event) {
      setMenu((event as CustomEvent<{ path: string; x: number; y: number }>).detail);
    }
    window.addEventListener("activate-live-file", activate);
    window.addEventListener("request-open-live-file", openPicker);
    window.addEventListener("cancel-live-file-load", cancelLoad);
    window.addEventListener("discard-live-file-draft", discardDraft);
    window.addEventListener("live-file-context-menu", contextMenu);
    function keydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void pickRef.current();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => { disposed = true; unlisten?.(); stopRecent?.(); window.removeEventListener("activate-live-file", activate); window.removeEventListener("request-open-live-file", openPicker); window.removeEventListener("cancel-live-file-load", cancelLoad); window.removeEventListener("discard-live-file-draft", discardDraft); window.removeEventListener("live-file-context-menu", contextMenu); window.removeEventListener("keydown", keydown); };
  }, []);

  useEffect(() => {
    if (!current) return;
    const activePath = current.path;
    let active = true;
    let checking = false;
    async function check() {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const disk = await invoke<string>("read_live_file", { path: activePath });
        if (active) setCurrent(previous => {
          if (!previous || previous.path !== activePath) return previous;
          if (previous.disk === disk) return previous.unavailable ? { ...previous, unavailable: false } : previous;
          if (previous.draft.base !== previous.draft.text) return { ...previous, disk, unavailable: false };
          return { ...previous, disk, draft: { base: disk, text: disk }, generation: previous.generation + 1, unavailable: false };
        });
      } catch (reason) {
        if (active) {
          setCurrent(previous => previous?.path === activePath ? { ...previous, unavailable: true } : previous);
          setError(`Cannot read the file. The draft is preserved. ${String(reason)}`);
        }
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(() => void check(), 3000);
    window.addEventListener("focus", check);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [current?.path, current?.disk]);

  function edit(text: string) {
    if (!current) return;
    const draft = { base: current.draft.base, text };
    setCurrent({ ...current, draft });
    onDirty(current.path, draft.base !== text);
    try {
      if (draft.base === text) localStorage.removeItem(draftKey(current.path));
      else localStorage.setItem(draftKey(current.path), JSON.stringify(draft));
    } catch (reason) {
      setError(`Draft recovery unavailable. Save before closing. ${String(reason)}`);
    }
  }

  async function save() {
    if (!current || current.unavailable || current.disk !== current.draft.base) return;
    setBusy(true);
    try {
      await invoke("save_live_file", { path: current.path, base: current.draft.base, content: current.draft.text });
      const text = current.draft.text;
      setCurrent({ ...current, disk: text, draft: { base: text, text } });
      onDirty(current.path, false);
      localStorage.removeItem(draftKey(current.path));
      setError("");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!active) return;
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [active]);

  async function discardConflict() {
    if (!current || discarding.current) return;
    discarding.current = true;
    const path = current.path;
    try {
      if (!await ask("Discard the unsaved draft and use the current file on disk?", { title: "Discard draft", kind: "warning", okLabel: "Discard Draft", cancelLabel: "Cancel" })) return;
      setBusy(true);
      const disk = await invoke<string>("read_live_file", { path });
      localStorage.removeItem(draftKey(path));
      setCurrent(previous => previous?.path === path ? { ...previous, disk, unavailable: false, draft: { base: disk, text: disk }, generation: previous.generation + 1 } : previous);
      onDirty(path, false);
      setError("");
    } catch (reason) {
      setError(`Cannot discard the draft. The draft remains available. ${String(reason)}`);
    } finally {
      discarding.current = false;
      setBusy(false);
    }
  }

  const conflict = current && current.draft.base !== current.disk;
  return <>
    {active && <main aria-busy={busy} inert={busy}>
      {error && <div className="notice" role="alert">{error}</div>}
      {current && <>
        {conflict && <div className="notice" role="alert">
          The file changed on disk. Review both sets of changes before resolving the conflict.
          <ConflictDiff base={current.draft.base} disk={current.disk} draft={current.draft.text} />
          <button onClick={() => {
            const draft = { base: current.disk, text: current.draft.text };
            try {
              localStorage.setItem(draftKey(current.path), JSON.stringify(draft));
              setCurrent({ ...current, draft });
            } catch (reason) { setError(`Cannot store the draft. ${String(reason)}`); }
          }}>Keep draft and review before saving</button>
          <button onClick={() => void discardConflict()}>Discard draft</button>
        </div>}
        <DocumentToolbar><div><h1 onContextMenu={event => showPathMenu(event, current.path)}>{current.path.split(/[\\/]/).pop() || current.path}</h1></div>
          <div className="actions">
            <button className="icon-action" title="Toggle AI Assistant" aria-label="Toggle AI Assistant" onClick={() => window.dispatchEvent(new Event("toggle-ai"))}><Sparkles size={18} /></button>
            <button className="icon-action" title="Toggle reference pane (⌃])" aria-label="Toggle reference pane (⌃])" onClick={() => window.dispatchEvent(new Event("toggle-reference"))}><Columns2 size={18} /></button>
            <button className="icon-action" title={rendered ? "View Markdown source (⇧⌘X)" : "View rendered Markdown (⇧⌘X)"} aria-label={rendered ? "View Markdown source (⇧⌘X)" : "View rendered Markdown (⇧⌘X)"} onClick={() => setRendered(!rendered)}>{rendered ? <CodeXml size={18} /> : <BookOpen size={18} />}</button>
            <button className="icon-action" title="Toggle inspector (⌘I)" aria-label="Toggle inspector (⌘I)" onClick={() => window.dispatchEvent(new Event("toggle-inspector"))}><PanelRight size={18} /></button>
          </div>
        </DocumentToolbar>
        <DocumentEditor key={`${current.path}:${current.generation}`} documentKey={`file:${current.path}`} content={current.draft.text} base={current.draft.base} onEdit={edit} rendered={rendered} setRendered={setRendered} status={current.draft.base === current.draft.text ? "Saved" : "Unsaved changes"} referenceOpen={referenceOpen} aiOpen={aiOpen} reference={reference} aiMerge={aiMerge} aiSourceRewrite={aiSourceRewrite} documentName={current.path.split(/[\\/]/).pop()} insertion={insertion} onInsertionDone={onInsertionDone} onExport={() => setExporting(true)} onFork={() => onFork(current.path, current.draft.text)} />
      </>}
    </main>}
    {menu && <TemplateMenu name="file" x={menu.x} y={menu.y} onClose={() => setMenu(undefined)} actions={[
      { label: "Open as Reference", icon: PanelRightOpen, onSelect: () => { const path = menu.path; setMenu(undefined); onReference(path, current?.path === path ? current.draft.text : savedDraft(path)?.text); } },
      { label: "Copy path to file", icon: Copy, onSelect: () => {
        const selected = menu.path;
        setMenu(undefined);
        void writeText(selected).catch(reason => setError(String(reason)));
      } },
      { label: "Export", icon: Upload, onSelect: () => {
        const selected = menu.path;
        setMenu(undefined);
        if (current?.path === selected) { setExporting(true); return; }
        void invoke<string>("read_live_file", { path: selected }).then(content => {
          const draft = savedDraft(selected);
          setExportText(draft?.text ?? content);
        }).catch(reason => setError(String(reason)));
      } },
    ]} />}
    {exporting && current && <ExportDialog content={current.draft.text} onClose={() => setExporting(false)} />}
    {exportText !== undefined && <ExportDialog content={exportText} onClose={() => setExportText(undefined)} />}
  </>;
}
