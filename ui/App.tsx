import { useEffect, useRef, useState } from "react";
import { Blocks, BookOpen, CodeXml, Copy, FileText, FolderOpen, GitBranch, Globe, Layers, Library, PanelRight, PanelsTopLeft, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { listen } from "@tauri-apps/api/event";
import { CreateTemplate } from "./CreateTemplate";
import { DocumentEditor } from "./DocumentEditor";
import { RenameTemplate } from "./RenameTemplate";
import { TemplateMenu } from "./TemplateMenu";
import { ConflictDiff } from "./ConflictDiff";
import { LiveFiles } from "./LiveFiles";
import { SourcePreview, type SourceDocument } from "./SourcePreview";
import { SkillsBrowser, type Skill, type SkillDocument } from "./SkillsBrowser";
import { ExportDialog } from "./ExportDialog";
import { CreateChoice } from "./CreateChoice";
import { desktop, library, readDraft, removeDraft, storeDraft, type Document, type Draft, type Entry, type Kind } from "./library";

interface OpenDocument { document: Document; draft: Draft; generation: number }
type Tab = (
  | { key: string; title: string; type: "library"; id: number }
  | { key: string; title: string; type: "file"; path: string }
  | { key: string; title: string; type: "remote"; source: SourceDocument }
  | { key: string; title: string; type: "skill"; skill: Skill; document: SkillDocument }
) & { dirty?: boolean };

export function App() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [showFiles, setShowFiles] = useState(false);
  const [section, setSection] = useState<"files" | "blueprint" | "snippet" | "discover">("blueprint");
  const [recents, setRecents] = useState<string[]>([]);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = Number(localStorage.getItem("sidebar.width"));
    return stored >= 180 && stored <= 360 ? stored : 220;
  });
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeKey, setActiveKey] = useState<string>();
  const [open, setOpen] = useState<OpenDocument>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState<{ kind: Kind; copy: boolean }>();
  const [showCreateChoice, setShowCreateChoice] = useState(false);
  const [editingTitle, setEditingTitle] = useState<number>();
  const [titleDraft, setTitleDraft] = useState("");
  const titleInput = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState<Entry>();
  const [showSources, setShowSources] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const [exportContent, setExportContent] = useState<string>();
  const [rendered, setRendered] = useState(false);
  const selection = useRef(0);
  const [menu, setMenu] = useState<{ entry: Entry; x: number; y: number }>();
  const [remoteMenu, setRemoteMenu] = useState<{ tab: Extract<Tab, { type: "remote" | "skill" }>; x: number; y: number }>();

  function display(document: Document) {
    window.dispatchEvent(new Event("cancel-live-file-load"));
    const draft = readDraft(document);
    setOpen(previous => ({ document, draft, generation: (previous?.generation ?? 0) + 1 }));
    setShowFiles(false);
    setSection(document.entry.kind === "snippet" ? "snippet" : "blueprint");
    const tab: Tab = { key: `library:${document.entry.id}`, title: document.entry.name, type: "library", id: document.entry.id, dirty: draft.base !== draft.text };
    setTabs(previous => previous.some(item => item.key === tab.key) ? previous.map(item => item.key === tab.key ? tab : item) : [...previous, tab]);
    setActiveKey(tab.key);
  }

  function openFileTab(path: string, dirty: boolean) {
    selection.current++;
    const tab: Tab = { key: `file:${path}`, title: path.split(/[\\/]/).pop() || path, type: "file", path, dirty };
    setTabs(previous => previous.some(item => item.key === tab.key) ? previous.map(item => item.key === tab.key ? tab : item) : [...previous, tab]);
    setActiveKey(tab.key);
    setShowFiles(true);
    setSection("files");
  }

  function activateTab(tab: Tab) {
    setRendered(false);
    if (tab.type === "file") {
      selection.current++;
      window.dispatchEvent(new CustomEvent("activate-live-file", { detail: tab.path }));
    } else if (tab.type === "skill" || tab.type === "remote") {
      selection.current++;
      window.dispatchEvent(new Event("cancel-live-file-load"));
      setActiveKey(tab.key);
      setShowFiles(false);
      setSection("files");
    } else if (open?.document.entry.id === tab.id) {
      selection.current++;
      setShowFiles(false);
      setActiveKey(tab.key);
      setSection(open.document.entry.kind === "snippet" ? "snippet" : "blueprint");
    } else {
      const request = ++selection.current;
      void library.read(tab.id).then(document => {
        if (selection.current === request) display(document);
      }).catch(reason => setError(String(reason)));
    }
  }

  function closeTab(tab: Tab) {
    if (tab.dirty && !window.confirm(`Close "${tab.title}"? Your changes have not been saved to the document.`)) return;
    if (tab.type === "file") window.dispatchEvent(new Event("cancel-live-file-load"));
    const remaining = tabs.filter(item => item.key !== tab.key);
    setTabs(remaining);
    if (activeKey !== tab.key) return;
    const index = tabs.findIndex(item => item.key === tab.key);
    const next = remaining[Math.min(index, remaining.length - 1)];
    if (next) activateTab(next);
    else { setActiveKey(undefined); setShowFiles(false); setOpen(undefined); }
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setShowCreateChoice(true);
        return;
      }
      if (event.key === "w") {
        const tab = tabs.find(item => item.key === activeKey);
        if (tab) { event.preventDefault(); closeTab(tab); }
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        const index = event.key === "9" ? tabs.length - 1 : Number(event.key) - 1;
        const tab = tabs[index];
        if (tab) { event.preventDefault(); activateTab(tab); }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  useEffect(() => { setRendered(false); }, [activeKey]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (desktop && !navigator.platform.toLowerCase().includes("mac") && event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "l") {
        event.preventDefault();
        void library.openFolder().catch(reason => setError(String(reason)));
        return;
      }
      if (event.shiftKey && event.altKey && !event.metaKey && !event.ctrlKey && event.key.toLowerCase() === "o") {
        event.preventDefault();
        setShowSources(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }

  function load() {
    return perform(async () => {
      const items = await library.list();
      setEntries(items);
      if (items[0]) display(await library.read(items[0].id));
    });
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen("open-remote-file", () => setShowSources(true)).then(unlisten => {
      if (disposed) unlisten(); else stop = unlisten;
    }).catch(reason => setError(String(reason)));
    return () => { disposed = true; stop?.(); };
  }, []);
  const dirty = open && open.draft.text !== open.draft.base;
  const conflict = open && open.document.content !== open.draft.base;

  useEffect(() => {
    if (editingTitle !== undefined && !busy) {
      titleInput.current?.focus();
      titleInput.current?.select();
    }
  }, [editingTitle, busy]);

  function createUntitled(kind: Kind) {
    void perform(async () => {
      const document = await library.create(`Untitled ${kind}`, "", kind);
      setEntries(await library.list());
      display(document);
      setTitleDraft(document.entry.name);
      setEditingTitle(document.entry.id);
    });
  }

  useEffect(() => {
    if (!desktop || !open) return;
    const id = open.document.entry.id;
    let active = true;
    let checking = false;
    async function checkDisk() {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const latest = await library.read(id);
        if (!active) return;
        setOpen(previous => {
          if (!previous || previous.document.entry.id !== id ||
              previous.document.content === latest.content) return previous;
          const changed = previous.draft.text !== previous.draft.base;
          if (changed) return { ...previous, document: latest };
          return {
            document: latest,
            draft: { base: latest.content, text: latest.content },
            generation: previous.generation + 1,
          };
        });
      } catch (reason) {
        if (active) setError(`Cannot read the item on disk. Your draft is preserved. ${String(reason)}`);
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(() => void checkDisk(), 3000);
    window.addEventListener("focus", checkDisk);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkDisk);
    };
  }, [open?.document.entry.id, open?.document.content]);

  async function save() {
    if (!open || !dirty || conflict || busy || !desktop) return;
    await perform(async () => {
      const { document, draft } = open;
      await library.save(document.entry.id, draft.base, draft.text);
      const saved = { base: draft.text, text: draft.text };
      setOpen({ ...open, document: { ...document, content: draft.text }, draft: saved });
      setTabs(previous => previous.map(tab => tab.key === `library:${document.entry.id}` ? { ...tab, dirty: false } : tab));
      storeDraft(document.entry.id, saved);
    });
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (activeKey?.startsWith("library:") && !showFiles && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  function edit(text: string) {
    if (!open) return;
    const draft = { base: open.draft.base, text };
    setOpen({ ...open, draft });
    setTabs(previous => previous.map(tab => tab.key === `library:${open.document.entry.id}` ? { ...tab, dirty: draft.base !== text } : tab));
    try { storeDraft(open.document.entry.id, draft); }
    catch (reason) { setError(`Draft recovery unavailable. Save before closing. ${String(reason)}`); }
  }

  function refresh() {
    if (open) void perform(async () => display(await library.read(open.document.entry.id)));
    else void load();
  }

  function fork(entry: Entry) {
    void perform(async () => {
      const source = open?.document.entry.id === entry.id
        ? open.draft.text : readDraft(await library.read(entry.id)).text;
      const created = await library.create(`${entry.name} copy`, source, entry.kind === "template" ? "blueprint" : entry.kind);
      setEntries(await library.list());
      display(created);
    });
  }

  function remove(entry: Entry) {
    if (!window.confirm(`Delete "${entry.name}" and its saved content and draft?`)) return;
    selection.current++;
    void perform(async () => {
      await library.delete(entry.id);
      removeDraft(entry.id);
      const remaining = await library.list();
      setEntries(remaining);
      setTabs(previous => previous.filter(tab => tab.key !== `library:${entry.id}`));
      if (activeKey === `library:${entry.id}`) {
        setOpen(undefined);
        if (remaining[0]) display(await library.read(remaining[0].id));
        else { setActiveKey(undefined); setShowFiles(false); }
      } else if (open?.document.entry.id === entry.id) {
        setOpen(undefined);
      }
    });
  }

  function copyPath(entry: Entry) {
    void perform(async () => {
      const path = open?.document.entry.id === entry.id ? open.document.path : (await library.read(entry.id)).path;
      await writeText(path);
    });
  }

  function resizeSidebar(event: React.PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    let next = sidebarWidth;
    function move(pointer: PointerEvent) {
      next = Math.max(180, Math.min(360, sidebarWidth + pointer.clientX - startX));
      setSidebarWidth(next);
    }
    function end() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      try { localStorage.setItem("sidebar.width", String(next)); } catch { /* Keep the current session usable. */ }
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
  }

  return <div className="shell" style={{ gridTemplateColumns: `48px ${sidebarWidth}px minmax(0, 1fr)` }} aria-busy={busy} inert={busy}>
    <div className="rail" aria-label="Navigation">
      <span className="rail-brand" title="Agents Director"><Layers size={20} aria-hidden="true" /></span>
      {([
        ["files", FileText, "Files"],
        ["blueprint", Library, "Blueprints"],
        ["snippet", Blocks, "Snippets"],
        ["discover", Globe, "Discover"],
      ] as const).map(([id, Icon, label]) =>
        <button key={id} className={section === id ? "selected" : ""} aria-label={label} title={label}
          onClick={() => { setSection(id); if (id === "discover") setShowSkills(true); }}>
          <Icon size={19} aria-hidden="true" />
        </button>)}
    </div>
    <aside>
      {section === "files" && <div>
        <div className="section-title"><h2>Files</h2><span>
          <button className="icon-action" aria-label="Open file (⌘O)" title="Open file (⌘O)" onClick={() => window.dispatchEvent(new Event("request-open-live-file"))}><FolderOpen size={16} /></button>
          <button className="icon-action" aria-label="Open remote document (⇧⌥O)" title="Open remote document (⇧⌥O)" onClick={() => setShowSources(true)}><Globe size={16} /></button>
        </span></div>
        <nav aria-label="Recent files">{recents.map(path => <button key={path} title={path}
          onContextMenu={event => { event.preventDefault(); window.dispatchEvent(new CustomEvent("live-file-context-menu", { detail: { path, x: event.clientX, y: event.clientY } })); }}
          onClick={() => window.dispatchEvent(new CustomEvent("activate-live-file", { detail: path }))}>{path.split(/[\\/]/).pop()}<small>{path}</small></button>)}</nav>
        {!recents.length && <div className="sidebar-empty"><FileText size={22} /><strong>No recent files</strong><span>Files you open will appear here.</span><button onClick={() => window.dispatchEvent(new Event("request-open-live-file"))}>Open file</button></div>}
      </div>}
      {(["blueprint", "snippet"] as const).filter(kind => section === kind).map(kind => <div key={kind}>
      <div className="section-title"><h2>{kind === "blueprint" ? "Blueprints" : "Snippets"}</h2>
        {desktop && <button className="icon-action" aria-label={`New ${kind}`} title={`New ${kind}`} onClick={() => createUntitled(kind)}><Plus size={16} /></button>}</div>
      <nav aria-label={kind}>{entries.filter(entry => entry.kind === kind || (kind === "blueprint" && entry.kind === "template")).map(entry =>
        <button key={entry.id} aria-current={activeKey === `library:${entry.id}` ? "page" : undefined}
          onContextMenu={event => {
            if (!desktop) return;
            event.preventDefault();
            setMenu({ entry, x: event.clientX, y: event.clientY });
          }}
          onDoubleClick={() => {
            if (desktop) {
              selection.current++;
              setRenaming(entry);
            }
          }}
          onClick={() => {
            if (open?.document.entry.id === entry.id) { selection.current++; setShowFiles(false); setActiveKey(`library:${entry.id}`); return; }
            const request = ++selection.current;
            void library.read(entry.id).then(document => {
              if (selection.current === request) display(document);
            }).catch(reason => {
              if (selection.current === request) setError(String(reason));
            });
          }}>
          {entry.name}
        </button>
      )}</nav>
      {!entries.some(entry => entry.kind === kind || (kind === "blueprint" && entry.kind === "template")) && <div className="sidebar-empty">{kind === "blueprint" ? <Library size={22} /> : <Blocks size={22} />}<strong>No {kind}s</strong><button onClick={() => createUntitled(kind)}>Create {kind}</button></div>}
      </div>)}
      {section === "discover" && <div className="section-title"><h2>Discover</h2></div>}
      <div className="sidebar-resize" role="separator" aria-label="Resize sidebar" onPointerDown={resizeSidebar} />
    </aside>
    <div className="workspace">
    <div className="tabs" role="tablist" aria-label="Open items">
      {tabs.map(tab => <div key={tab.key} className={activeKey === tab.key ? "tab active" : "tab"}
        onMouseDown={event => { if (event.button === 1) event.preventDefault(); }}
        onAuxClick={event => { if (event.button === 1) { event.preventDefault(); closeTab(tab); } }}>
        <button role="tab" aria-selected={activeKey === tab.key} title={tab.type === "file" ? tab.path : tab.title} onClick={() => activateTab(tab)}
          onContextMenu={event => {
            event.preventDefault();
            if (tab.type === "library") {
              const entry = entries.find(item => item.id === tab.id);
              if (entry) setMenu({ entry, x: event.clientX, y: event.clientY });
            } else if (tab.type === "file") {
              window.dispatchEvent(new CustomEvent("live-file-context-menu", { detail: { path: tab.path, x: event.clientX, y: event.clientY } }));
            } else {
              setRemoteMenu({ tab, x: event.clientX, y: event.clientY });
            }
          }}>{tab.title}{tab.dirty && <span className="tab-dirty" aria-label="Unsaved changes"> ●</span>}</button>
        <button className="close-tab" aria-label={`Close ${tab.title}`} onClick={() => closeTab(tab)}><X size={14} aria-hidden="true" /></button>
      </div>)}
    </div>
    {!showFiles && section !== "discover" && (activeKey?.startsWith("skill:") || activeKey?.startsWith("remote:")) && (() => {
      const tab = tabs.find(item => item.key === activeKey);
      if (!tab || (tab.type !== "skill" && tab.type !== "remote")) return null;
      const content = tab.type === "skill" ? tab.document.content : tab.source.content;
      const location = tab.type === "skill" ? tab.document.source_repo || tab.document.url : `${tab.source.repository}/blob/${tab.source.revision}/${tab.source.path}`;
      const revision = tab.type === "skill" ? tab.document.revision : tab.source.revision;
      return <main><header className="document-head"><div><h1>{tab.title}</h1></div><div className="actions">
          <button className="icon-action" title="Copy document (⇧⌘C)" aria-label="Copy document (⇧⌘C)" onClick={() => window.dispatchEvent(new Event("copy-document"))}><Copy size={18} /></button>
          <button className="icon-action" title="Fork" aria-label="Fork" onClick={() => void perform(async () => { const document = await library.create(`${tab.title} copy`, content, "blueprint"); setEntries(await library.list()); display(document); })}><GitBranch size={18} /></button>
          <button className="icon-action" title="Export" aria-label="Export" onClick={() => setExportContent(content)}><Upload size={18} /></button>
          <button className="icon-action" title={rendered ? "View Markdown source" : "View rendered Markdown"} aria-label={rendered ? "View Markdown source" : "View rendered Markdown"} onClick={() => setRendered(!rendered)}>{rendered ? <CodeXml size={18} /> : <BookOpen size={18} />}</button>
          <button className="icon-action" title="Toggle inspector" aria-label="Toggle inspector" onClick={() => window.dispatchEvent(new Event("toggle-inspector"))}><PanelRight size={18} /></button>
        </div></header>
        <p className="skill-source">{location}{revision ? ` · ${revision}` : ""}</p>
        <DocumentEditor key={tab.key} content={content} base={content} readOnly onEdit={() => {}} rendered={rendered} setRendered={setRendered} status="Read-only" />
      </main>;
    })()}
    {!showFiles && section !== "discover" && !activeKey?.startsWith("skill:") && !activeKey?.startsWith("remote:") && <main>
      {error && <div className="notice" role="alert">{error} <button onClick={refresh}>Reload from disk</button></div>}
      {conflict && <div className="notice" role="alert">
        The file changed while this draft was open. Create a copy of the current text to keep it separately.
        <ConflictDiff base={open.draft.base} disk={open.document.content} draft={open.draft.text} />
        <button onClick={() => setCreating({ kind: open.document.entry.kind === "template" ? "blueprint" : open.document.entry.kind, copy: true })}>Create a copy</button>
        <button onClick={() => {
          if (!window.confirm("Discard the unsaved draft and use the current file on disk?")) return;
          void perform(async () => {
          const latest = await library.read(open.document.entry.id);
          storeDraft(latest.entry.id, { base: latest.content, text: latest.content });
          setTabs(previous => previous.map(tab => tab.key === `library:${latest.entry.id}` ? { ...tab, dirty: false } : tab));
          display(latest);
          });
        }}>Discard draft and use disk version</button>
      </div>}
      {open ? <>
        <header className="document-head">
          <div>{editingTitle === open.document.entry.id ? <input ref={titleInput} className="title-input" autoFocus value={titleDraft} onChange={event => setTitleDraft(event.target.value)} onKeyDown={event => {
            if (event.key === "Escape") setEditingTitle(undefined);
            if (event.key === "Enter") event.currentTarget.blur();
          }} onBlur={() => {
            const id = open.document.entry.id;
            setEditingTitle(undefined);
            if (titleDraft.trim() && titleDraft.trim() !== open.document.entry.name) void perform(async () => {
              const entry = await library.rename(id, titleDraft);
              setEntries(previous => previous.map(item => item.id === id ? entry : item));
              setTabs(previous => previous.map(tab => tab.type === "library" && tab.id === id ? { ...tab, title: entry.name } : tab));
              setOpen(previous => previous && previous.document.entry.id === id ? { ...previous, document: { ...previous.document, entry } } : previous);
            });
          }} /> : <h1 onDoubleClick={() => { if (desktop) setRenaming(open.document.entry); }}
            onContextMenu={event => { if (desktop) { event.preventDefault(); setMenu({ entry: open.document.entry, x: event.clientX, y: event.clientY }); } }}>{open.document.entry.name}</h1>}</div>
          {desktop && <div className="actions">
            <button className="icon-action" aria-label="Fork" title="Fork" onClick={() => fork(open.document.entry)}><GitBranch size={18} aria-hidden="true" /></button>
            <button className="icon-action" aria-label="Copy document (⇧⌘C)" title="Copy document (⇧⌘C)" onClick={() => window.dispatchEvent(new Event("copy-document"))}><Copy size={18} aria-hidden="true" /></button>
            <button className="icon-action" aria-label="Rename" title="Rename" onClick={() => setRenaming(open.document.entry)}><Pencil size={18} aria-hidden="true" /></button>
            <button className="icon-action" aria-label="Delete" title="Delete" onClick={() => remove(open.document.entry)}><Trash2 size={18} aria-hidden="true" /></button>
            <button className="icon-action" aria-label="Export" title="Export" onClick={() => setExportContent(open.draft.text)}><Upload size={18} aria-hidden="true" /></button>
            <button className="primary" disabled={!dirty || !!conflict} onClick={() => void save()}>Save changes</button>
            <button className="icon-action" aria-label={rendered ? "View Markdown source" : "View rendered Markdown"} title={rendered ? "View Markdown source" : "View rendered Markdown"} onClick={() => setRendered(!rendered)}>{rendered ? <CodeXml size={18} /> : <BookOpen size={18} />}</button>
            <button className="icon-action" aria-label="Toggle inspector" title="Toggle inspector" onClick={() => window.dispatchEvent(new Event("toggle-inspector"))}><PanelRight size={18} /></button>
          </div>}
        </header>
        <DocumentEditor key={`${open.document.entry.id}:${open.generation}`} content={open.draft.text} base={open.draft.base} onEdit={edit} readOnly={!desktop} rendered={rendered} setRendered={setRendered} status={desktop ? dirty ? "Unsaved changes" : "Saved locally" : "Read-only"} />
      </> : <div className="empty-state"><PanelsTopLeft size={30} /><strong>No document open</strong><span>Open an existing file or create a blueprint to get started.</span><button onClick={() => window.dispatchEvent(new Event("request-open-live-file"))}>Open file</button><button onClick={() => setShowCreateChoice(true)}>Create new</button></div>}
    </main>}
    {desktop && <LiveFiles active={showFiles && section !== "discover"} onOpened={openFileTab} onRecents={setRecents} onDirty={(path, dirty) => setTabs(previous => previous.map(tab => tab.key === `file:${path}` ? { ...tab, dirty } : tab))} />}
    {showSkills && <SkillsBrowser active={section === "discover"} onOpen={(skill, document) => {
      selection.current++;
      const tab: Tab = { key: `skill:${skill.slug}`, title: skill.title, type: "skill", skill, document };
      setTabs(previous => previous.some(item => item.key === tab.key) ? previous.map(item => item.key === tab.key ? tab : item) : [...previous, tab]);
      setActiveKey(tab.key);
      setShowFiles(false);
      setSection("files");
    }} />}
    </div>
    {creating && <CreateTemplate kind={creating.kind} blueprints={entries.filter(entry => entry.kind !== "snippet")} currentName={creating.copy ? open?.document.entry.name : undefined} copyCurrent={creating.copy} onClose={() => setCreating(undefined)}
      onCreate={(name, copy, templateId) => {
        setCreating(undefined);
        void perform(async () => {
          let content = copy && open ? open.draft.text : "";
          if (templateId !== undefined) content = readDraft(await library.read(templateId)).text;
          const created = await library.create(name, content, creating.kind);
          setEntries(await library.list());
          display(created);
        });
      }} />}
    {showCreateChoice && <CreateChoice onClose={() => setShowCreateChoice(false)} onCreate={kind => {
      setShowCreateChoice(false);
      createUntitled(kind);
    }} />}
    {renaming && <RenameTemplate name={renaming.name} onClose={() => setRenaming(undefined)}
      onRename={name => {
        const id = renaming.id;
        setRenaming(undefined);
        void perform(async () => {
          const entry = await library.rename(id, name);
          setEntries(previous => previous.map(item => item.id === entry.id ? entry : item));
          setTabs(previous => previous.map(tab => tab.type === "library" && tab.id === entry.id ? { ...tab, title: entry.name } : tab));
          setOpen(previous => previous && previous.document.entry.id === entry.id
            ? { ...previous, document: { ...previous.document, entry } } : previous);
        });
      }} />}
    {showSources && <SourcePreview onClose={() => setShowSources(false)} onOpen={source => {
      selection.current++;
      const tab: Tab = { key: `remote:${source.repository}:${source.revision}:${source.path}`, title: source.path.split("/").pop() || source.path, type: "remote", source };
      setTabs(previous => previous.some(item => item.key === tab.key) ? previous : [...previous, tab]);
      setActiveKey(tab.key);
      setShowFiles(false);
      setSection("files");
      setShowSources(false);
    }} />}
    {exportContent !== undefined && <ExportDialog content={exportContent} onClose={() => setExportContent(undefined)} />}
    {menu && <TemplateMenu name={menu.entry.name} x={menu.x} y={menu.y} onClose={() => setMenu(undefined)}
      actions={[
        { label: "Fork", icon: GitBranch, onSelect: () => { setMenu(undefined); fork(menu.entry); } },
        { label: "Rename", icon: Pencil, onSelect: () => { setMenu(undefined); setRenaming(menu.entry); } },
        { label: "Copy document", icon: Copy, onSelect: () => {
          const entry = menu.entry;
          setMenu(undefined);
          void perform(async () => {
            const text = open?.document.entry.id === entry.id ? open.draft.text : readDraft(await library.read(entry.id)).text;
            await writeText(text);
          });
        } },
        { label: "Delete", icon: Trash2, onSelect: () => { setMenu(undefined); remove(menu.entry); } },
        { label: "Export", icon: Upload, onSelect: () => {
          const entry = menu.entry;
          setMenu(undefined);
          void perform(async () => {
            const text = open?.document.entry.id === entry.id ? open.draft.text : readDraft(await library.read(entry.id)).text;
            setExportContent(text);
          });
        } },
        { label: "Copy path to file", icon: Copy, onSelect: () => { setMenu(undefined); copyPath(menu.entry); } },
      ]} />}
    {remoteMenu && <TemplateMenu name={remoteMenu.tab.title} x={remoteMenu.x} y={remoteMenu.y} onClose={() => setRemoteMenu(undefined)} actions={[
      { label: "Copy document", icon: Copy, onSelect: () => {
        const tab = remoteMenu.tab;
        setRemoteMenu(undefined);
        void writeText(tab.type === "skill" ? tab.document.content : tab.source.content).catch(reason => setError(String(reason)));
      } },
      { label: "Fork", icon: GitBranch, onSelect: () => {
        const tab = remoteMenu.tab;
        setRemoteMenu(undefined);
        void perform(async () => {
          const content = tab.type === "skill" ? tab.document.content : tab.source.content;
          const document = await library.create(`${tab.title} copy`, content, "blueprint");
          setEntries(await library.list());
          display(document);
        });
      } },
      { label: "Export", icon: Upload, onSelect: () => {
        const tab = remoteMenu.tab;
        setRemoteMenu(undefined);
        setExportContent(tab.type === "skill" ? tab.document.content : tab.source.content);
      } },
    ]} />}
  </div>;
}
