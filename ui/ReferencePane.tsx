import { open } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { ArrowLeft, ArrowLeftToLine, Blocks, BookmarkPlus, BookOpen, ClipboardList, ClipboardPlus, CodeXml, Copy, ExternalLink, FilePenLine, FileText, GitMerge, Globe, GripVertical, Library, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RenderedMarkdown } from "./RenderedMarkdown";
import { SkillsBrowser } from "./SkillsBrowser";
import { SourcePreview } from "./SourcePreview";
import { library, readDraft, type Entry, type SourceMetadata } from "./library";
import { skillFrontmatter } from "./frontmatter";
import AnalysisWorker from "./documentAnalysis.worker?worker&inline";

export interface ReferenceDocument { title: string; content: string; url?: string; path?: string; revision?: string; custom?: boolean; start?: number; end?: number }
export interface Clipping { id: string; title: string; content: string; source: SourceMetadata }
interface Props {
  entries: Entry[]; recents: string[]; reference?: ReferenceDocument;
  setReference: (document?: ReferenceDocument) => void;
  onInsert: (content: string) => void; onCancelInsert: () => void; onClose: () => void;
  canInsert: boolean; onCreated: () => void;
  clippings: Clipping[]; setClippings: (update: (previous: Clipping[]) => Clipping[]) => void;
}
type Part = { type: string; depth?: number; position?: { start: { offset?: number }; end: { offset?: number } } };

export function ReferencePane({ entries, recents, reference, setReference, onInsert, onCancelInsert, onClose, canInsert, onCreated, clippings, setClippings }: Props) {
  const [category, setCategory] = useState<"skills" | "blueprint" | "snippet" | "file" | "github" | "custom">("skills");
  const [customText, setCustomText] = useState("");
  const [customStats, setCustomStats] = useState({ words: 0, tokens: 0 });
  const analysisWorker = useRef<Worker | null>(null);
  const [raw, setRaw] = useState(false);
  const [selected, setSelected] = useState<{ content: string; start: number; end: number }>();
  const [selectionPosition, setSelectionPosition] = useState({ x: 20, y: 50 });
  const [snippet, setSnippet] = useState<{ title: string; content: string; source: SourceMetadata }>();
  const [error, setError] = useState("");
  const [snippetError, setSnippetError] = useState("");
  const [sourceDialog, setSourceDialog] = useState(false);
  const [showMarketplace, setShowMarketplace] = useState(true);
  const [showClippings, setShowClippings] = useState(false);
  const [dragPreview, setDragPreview] = useState<{ x: number; y: number; title: string }>();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const snippetDialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; y: number; started: boolean; target: HTMLElement | null } | null>(null);
  const suppressDragClick = useRef(false);
  const parts = useMemo(() => {
    if (!reference || reference.custom) return [];
    const { body, offset } = skillFrontmatter(reference.content);
    return (fromMarkdown(body, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }).children as Part[]).map(part => ({
      ...part,
      position: part.position && { start: { offset: (part.position.start.offset ?? 0) + offset }, end: { offset: (part.position.end.offset ?? 0) + offset } },
    }));
  }, [reference]);
  useEffect(() => { setRaw(false); setSelected(undefined); setError(""); }, [reference]);
  useEffect(() => { if (snippet) snippetDialog.current?.showModal(); }, [!!snippet]);
  useEffect(() => {
    const worker = new AnalysisWorker(); analysisWorker.current = worker;
    worker.onmessage = event => setCustomStats({ words: event.data.stats.words, tokens: event.data.stats.tokens });
    return () => { analysisWorker.current = null; worker.terminate(); };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => analysisWorker.current?.postMessage({ id: 1, content: customText, base: "", selected: "" }), 250);
    return () => window.clearTimeout(timer);
  }, [customText]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setSelected(undefined);
      drag.current?.target?.classList.remove("drag-over");
      if (drag.current?.started) { suppressDragClick.current = true; setDragPreview(undefined); drag.current = null; }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function selectContent(point?: { x: number; y: number }) {
    const input = textarea.current;
    if (!input || !reference) return;
    function sourceOffset(offset: number) {
      let index = 0, normalized = 0;
      while (normalized < offset && index < reference!.content.length) {
        if (reference!.content[index] === "\r" && reference!.content[index + 1] === "\n") index++;
        index++; normalized++;
      }
      return index;
    }
    const start = sourceOffset(input.selectionStart), end = sourceOffset(input.selectionEnd);
    setSelected(start === end ? undefined : { content: reference.content.slice(start, end), start, end });
    const rect = input.getBoundingClientRect();
    setSelectionPosition({ x: Math.max(8, Math.min(rect.width - 130, (point?.x ?? rect.left + rect.width / 2) - rect.left - 65)), y: Math.max(4, (point?.y ?? rect.top + 50) - rect.top - 48) });
  }
  function prepareSnippet(content: string, title: string, start: number, end: number) {
    setSnippetError("");
    if (reference) setSnippet({ title, content, source: { title: reference.title, url: reference.url, path: reference.path, revision: reference.revision, heading: title === reference.title ? undefined : title, start, end, extracted_at: new Date().toISOString() } });
  }
  function actions(content: string, title: string, start: number, end: number) {
    return <span className="reference-actions">
      <button className="icon-action" title="Insert into destination" aria-label="Insert into destination" disabled={!canInsert} onClick={() => onInsert(content)}><ArrowLeftToLine size={16} /></button>
      <button className="icon-action" title="Collect passage" aria-label="Collect passage" onClick={() => { if (!reference) return; setClippings(previous => [...previous, { id: crypto.randomUUID(), title: title === reference.title ? content.trim().split("\n")[0]?.slice(0, 80) || title : title, content, source: { title: reference.title, url: reference.url, path: reference.path, revision: reference.revision, heading: title === reference.title ? undefined : title, start, end, extracted_at: new Date().toISOString() } }]); }}><ClipboardPlus size={16} /></button>
      <button className="icon-action" title="Merge with AI" aria-label="Merge with AI" disabled={!canInsert} onClick={() => window.dispatchEvent(new CustomEvent("request-ai-merge", { detail: { ...reference, title, content, selected: true } }))}><GitMerge size={16} /></button>
      <button className="icon-action" title="Ask AI about this passage" aria-label="Ask AI about this passage" disabled={!canInsert} onClick={() => window.dispatchEvent(new CustomEvent("request-ai-rewrite-source", { detail: { ...reference, title, content, start, end } }))}><Sparkles size={16} /></button>
      <button className="icon-action" title="Save as snippet" aria-label="Save as snippet" onClick={() => prepareSnippet(content, title, start, end)}><BookmarkPlus size={16} /></button>
      <button className="icon-action" title="Copy Markdown" aria-label="Copy Markdown" onClick={() => void writeText(content).catch(reason => setError(String(reason)))}><Copy size={16} /></button>
    </span>;
  }
  function dragTarget(x: number, y: number) {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>(".insertion-point") ?? null;
    const previous = drag.current?.target;
    if (previous !== element) {
      previous?.classList.remove("drag-over");
      element?.classList.add("drag-over");
      if (drag.current) drag.current.target = element;
    }
  }
  function selectionTitle(start: number) {
    const heading = parts.filter(part => part.type === "heading" && (part.position?.start.offset ?? Infinity) <= start).at(-1);
    return heading?.position ? reference!.content.slice(heading.position.start.offset, heading.position.end.offset).replace(/^#+\s*/, "").trim() || reference!.title : reference!.title;
  }
  async function readFile(path: string) {
    try { setReference({ title: path.split(/[\\/]/).pop() || path, path, content: await library.readFile(path) }); }
    catch (reason) { setError(String(reason)); }
  }
  return <section className="reference-pane" aria-label="Reference pane">
    <header className="reference-head">
      {(reference || showClippings) && <button className="icon-action" title="Back" aria-label="Back" onClick={() => { if (showClippings) setShowClippings(false); else setReference(undefined); }}><ArrowLeft size={17} /></button>}
      <strong title={[reference?.path || reference?.url, reference?.revision].filter(Boolean).join(" · ")}>{showClippings ? "Clippings" : reference?.title || "Add from source"}</strong>
      {!showClippings && reference && <button className="icon-action" title="Save entire document as snippet" aria-label="Save entire document as snippet" onClick={() => prepareSnippet(reference.content, reference.title, 0, reference.content.length)}><BookmarkPlus size={17} /></button>}
      {!showClippings && reference && <button className="icon-action" title={selected ? "Merge selected passage with AI" : "Merge entire reference with AI"} aria-label={selected ? "Merge selected passage with AI" : "Merge entire reference with AI"} disabled={!canInsert || !(selected?.content ?? reference.content).trim()} onClick={() => window.dispatchEvent(new CustomEvent("request-ai-merge", { detail: selected ? { ...reference, content: selected.content, selected: true } : { ...reference, selected: false } }))}><GitMerge size={17} /></button>}
      {!showClippings && reference?.url && <button className="icon-action" title="Open original source" aria-label="Open original source" onClick={() => void library.openSource(reference.url!).catch(reason => setError(String(reason)))}><ExternalLink size={17} /></button>}
      {!showClippings && reference && !reference.custom && <button className="icon-action" title={raw ? "View rendered Markdown" : "View Markdown source"} aria-label={raw ? "View rendered Markdown" : "View Markdown source"} onClick={() => setRaw(!raw)}>{raw ? <BookOpen size={17} /> : <CodeXml size={17} />}</button>}
      <button className="icon-action" title={`Clippings (${clippings.length})`} aria-label={`Clippings (${clippings.length})`} aria-pressed={showClippings} onClick={() => setShowClippings(!showClippings)}><ClipboardList size={17} />{clippings.length > 0 && <small>{clippings.length}</small>}</button>
      <button className="icon-action" title="Close reference pane" aria-label="Close reference pane" onClick={onClose}><X size={17} /></button>
    </header>
    {error && <p role="alert" className="notice">{error}</p>}
    {showClippings && <div className="clippings-list">{!clippings.length && <p>No clippings collected.</p>}{clippings.map(clip => <details key={clip.id}><summary>{clip.title}</summary><p>{clip.source.title}</p><pre>{clip.content}</pre><div className="actions"><button disabled={!canInsert} onClick={() => onInsert(clip.content)}>Insert</button><button onClick={() => { setSnippetError(""); setSnippet({ title: clip.title, content: clip.content, source: clip.source }); }}>Save as snippet</button><button onClick={() => setClippings(previous => previous.filter(item => item.id !== clip.id))}>Remove</button></div></details>)}</div>}
    <div className="reference-browser" hidden={!!reference || showClippings}>
      <div className="reference-categories">{([ ["skills", Globe, "Skills marketplace"], ["blueprint", Library, "Blueprints"], ["snippet", Blocks, "Snippets"], ["file", FileText, "Files"], ["github", Globe, "GitHub"], ["custom", FilePenLine, "Custom text"] ] as const).map(([value, Icon, label]) => <button key={value} className="icon-action" title={label} aria-label={label} aria-pressed={category === value} onClick={() => { setCategory(value); if (value === "skills") setShowMarketplace(true); if (value === "custom") setReference({ title: "Custom Text", content: customText, custom: true }); }}><Icon size={18} /></button>)}</div>
      {showMarketplace && <SkillsBrowser active={!reference && category === "skills"} onOpen={(skill, document) => setReference({ title: skill.title, content: document.content, url: document.source_repo || document.url, revision: document.revision || undefined })} />}
      {(category === "blueprint" || category === "snippet") && <nav>{entries.filter(entry => entry.kind === category || (category === "blueprint" && entry.kind === "template")).map(entry => <button key={entry.id} onClick={() => void library.read(entry.id).then(document => setReference({ title: entry.name, content: readDraft(document).text, url: document.source?.url, path: document.source?.path || document.path, revision: document.source?.revision })).catch(reason => setError(String(reason)))}>{entry.name}</button>)}</nav>}
      {category === "file" && <><button onClick={() => void open({ multiple: false, directory: false, filters: [{ name: "Markdown", extensions: ["md"] }] }).then(path => { if (path) void readFile(path); }).catch(reason => setError(String(reason)))}>Open file…</button><nav>{recents.map(path => <button key={path} title={path} onClick={() => void readFile(path)}>{path.split(/[\\/]/).pop()}</button>)}</nav></>}
      {category === "github" && <button onClick={() => setSourceDialog(true)}>Open GitHub document…</button>}
    </div>
    {reference && !showClippings && <div className="reference-document">
      {(raw || reference.custom) ? <><div className="reference-raw"><textarea ref={textarea} value={reference.content} readOnly={!reference.custom} placeholder={reference.custom ? "Paste content, write ideas, or describe requirements…" : undefined} onChange={event => { if (reference.custom) { setCustomText(event.target.value); setReference({ ...reference, content: event.target.value }); } }} aria-label={reference.custom ? "Custom text" : "Reference Markdown source"} onMouseUp={event => selectContent({ x: event.clientX, y: event.clientY })} onKeyUp={() => selectContent()} onContextMenu={event => { event.preventDefault(); selectContent({ x: event.clientX, y: event.clientY }); }} />{selected && <div className="selection-toolbar" style={{ left: selectionPosition.x, top: selectionPosition.y }} onMouseDown={event => event.preventDefault()}>{actions(selected.content, selectionTitle(selected.start), selected.start, selected.end)}</div>}</div>{reference.custom && <footer><span>{customStats.words} words · ~{customStats.tokens} tokens</span><button onClick={() => { setCustomText(""); setReference({ ...reference, content: "" }); }}>Clear</button></footer>}</> : <div className="reference-rendered" onMouseUp={() => { if (window.getSelection()?.toString()) setError("For exact Markdown selection, switch to source view."); }}>
        {parts.map((part, index) => {
          const start = part.position?.start.offset, end = part.position?.end.offset;
          if (start === undefined || end === undefined) return null;
          let sectionEnd = end;
          if (part.type === "heading") {
            const next = parts.slice(index + 1).find(item => item.type === "heading" && (item.depth ?? 6) <= (part.depth ?? 6));
            sectionEnd = next?.position?.start.offset ?? reference.content.length;
          }
          const title = part.type === "heading" ? reference.content.slice(start, end).replace(/^#+\s*/, "").trim() : reference.title;
          const content = reference.content.slice(start, sectionEnd);
          return <div className="reference-block" key={`${start}-${end}`}>
            <button className="reference-drag-handle icon-action" title="Drag to insert into destination" aria-label="Drag or select to insert into destination" disabled={!canInsert}
              onPointerDown={event => { if (event.button !== 0) return; suppressDragClick.current = false; drag.current = { x: event.clientX, y: event.clientY, started: false, target: null }; event.currentTarget.setPointerCapture(event.pointerId); }}
              onPointerMove={event => {
                const state = drag.current;
                if (!state) return;
                if (!state.started && Math.hypot(event.clientX - state.x, event.clientY - state.y) >= 5) { state.started = true; suppressDragClick.current = true; onInsert(content); }
                if (state.started) { dragTarget(event.clientX, event.clientY); setDragPreview({ x: event.clientX, y: event.clientY, title: part.type === "heading" ? title : content.trim().split("\n")[0] || reference.title }); }
              }}
              onPointerUp={event => {
                const state = drag.current;
                if (!state) return;
                if (state.started) { dragTarget(event.clientX, event.clientY); state.target?.click(); state.target?.classList.remove("drag-over"); onCancelInsert(); }
                setDragPreview(undefined);
                drag.current = null;
              }}
              onPointerCancel={() => { drag.current?.target?.classList.remove("drag-over"); if (drag.current?.started) onCancelInsert(); setDragPreview(undefined); drag.current = null; }}
              onClick={() => { if (suppressDragClick.current) { suppressDragClick.current = false; return; } onInsert(content); }}><GripVertical size={16} /></button>
            <RenderedMarkdown content={reference.content.slice(start, end)} />{actions(content, title, start, sectionEnd)}</div>;
        })}
      </div>}
    </div>}
    {dragPreview && createPortal(<div className="reference-drag-preview" aria-hidden="true" style={{ left: dragPreview.x + 14, top: dragPreview.y + 14 }}><GripVertical size={16} /><span>{dragPreview.title}</span></div>, document.body)}
    {sourceDialog && <SourcePreview onClose={() => setSourceDialog(false)} onOpen={source => { setReference({ title: source.path.split("/").pop() || source.path, content: source.content, url: source.source_url, path: source.path, revision: source.revision }); setSourceDialog(false); }} />}
    {snippet && <dialog ref={snippetDialog} onCancel={() => setSnippet(undefined)}><h2>Save as snippet</h2><form onSubmit={event => { event.preventDefault(); void library.create(snippet.title, snippet.content, "snippet", snippet.source).then(() => { setSnippet(undefined); onCreated(); }).catch(reason => setSnippetError(String(reason))); }}>{snippetError && <p role="alert">{snippetError}</p>}<label>Title<input autoFocus value={snippet.title} onChange={event => setSnippet({ ...snippet, title: event.target.value })} required /></label><label>Markdown<textarea className="snippet-content" value={snippet.content} onChange={event => setSnippet({ ...snippet, content: event.target.value })} /></label><div className="actions"><button type="button" onClick={() => setSnippet(undefined)}>Cancel</button><button className="primary">Save snippet</button></div></form></dialog>}
  </section>;
}
