import { invoke } from "@tauri-apps/api/core";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { ConflictDiff } from "./ConflictDiff";
import { DocumentEditor } from "./DocumentEditor";
import { TemplateMenu } from "./TemplateMenu";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { BookOpen, CodeXml, Copy, PanelRight, Upload } from "lucide-react";
import { ExportDialog } from "./ExportDialog";

interface Draft { base: string; text: string }
interface Current { path: string; disk: string; draft: Draft; generation: number; unavailable: boolean }

const recentKey = "agents-director.files.recent.v1";
const draftKey = (path: string) => `agents-director.file-draft.v1.${path}`;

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
}

export function LiveFiles({ active, onOpened, onRecents, onDirty }: Props) {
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

  function showPathMenu(event: React.MouseEvent, selected: string) {
    event.preventDefault();
    setMenu({ path: selected, x: event.clientX, y: event.clientY });
  }

  async function load(selected: string) {
    const version = ++loadVersion.current;
    setRendered(false);
    setBusy(true);
    setError("");
    try {
      const disk = await invoke<string>("read_live_file", { path: selected });
      if (version !== loadVersion.current) return;
      const next = [selected, ...recents.filter(item => item !== selected)].slice(0, 30);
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
    function contextMenu(event: Event) {
      setMenu((event as CustomEvent<{ path: string; x: number; y: number }>).detail);
    }
    window.addEventListener("activate-live-file", activate);
    window.addEventListener("request-open-live-file", openPicker);
    window.addEventListener("cancel-live-file-load", cancelLoad);
    window.addEventListener("live-file-context-menu", contextMenu);
    function keydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void pickRef.current();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => { disposed = true; unlisten?.(); stopRecent?.(); window.removeEventListener("activate-live-file", activate); window.removeEventListener("request-open-live-file", openPicker); window.removeEventListener("cancel-live-file-load", cancelLoad); window.removeEventListener("live-file-context-menu", contextMenu); window.removeEventListener("keydown", keydown); };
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

  async function saveCopy() {
    if (!current) return;
    try {
      const destination = await saveDialog({ defaultPath: "AGENTS.md", filters: [{ name: "Markdown", extensions: ["md"] }] });
      if (!destination) return;
      setBusy(true);
      await invoke("save_live_copy", { path: destination, content: current.draft.text });
      await load(destination);
    } catch (reason) {
      setError(`Cannot save copy. Choose a new path. ${String(reason)}`);
    } finally {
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
          <button onClick={() => {
            if (!window.confirm("Discard the draft and use the current disk version?")) return;
            localStorage.removeItem(draftKey(current.path));
            setCurrent({ ...current, draft: { base: current.disk, text: current.disk }, generation: current.generation + 1 });
            onDirty(current.path, false);
          }}>Discard draft</button>
        </div>}
        <header className="document-head"><div><h1 onContextMenu={event => showPathMenu(event, current.path)}>{current.path.split(/[\\/]/).pop() || current.path}</h1></div>
          <div className="actions">
            <button onClick={() => void saveCopy()}>Save a copy</button>
            <button className="icon-action" title="Export" aria-label="Export" onClick={() => setExporting(true)}><Upload size={18} /></button>
            <button className="icon-action" title="Copy document (⇧⌘C)" aria-label="Copy document (⇧⌘C)" onClick={() => window.dispatchEvent(new Event("copy-document"))}><Copy size={18} /></button>
            <button className="primary" disabled={current.unavailable || !!conflict || current.draft.base === current.draft.text} onClick={() => void save()}>Save changes</button>
            <button className="icon-action" title={rendered ? "View Markdown source" : "View rendered Markdown"} aria-label={rendered ? "View Markdown source" : "View rendered Markdown"} onClick={() => setRendered(!rendered)}>{rendered ? <CodeXml size={18} /> : <BookOpen size={18} />}</button>
            <button className="icon-action" title="Toggle inspector" aria-label="Toggle inspector" onClick={() => window.dispatchEvent(new Event("toggle-inspector"))}><PanelRight size={18} /></button>
          </div>
        </header>
        <DocumentEditor key={`${current.path}:${current.generation}`} content={current.draft.text} base={current.draft.base} onEdit={edit} rendered={rendered} setRendered={setRendered} status={current.draft.base === current.draft.text ? "Saved" : "Unsaved changes"} />
      </>}
    </main>}
    {menu && <TemplateMenu name="file" x={menu.x} y={menu.y} onClose={() => setMenu(undefined)} actions={[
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
