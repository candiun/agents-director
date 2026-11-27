import { Copy, Ellipsis, GitBranch, Info, PanelRight, Sparkles, Upload } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useEffect, useId, useRef, useState } from "react";
import { MarkdownEditor, type EditorHandle, type EditorSelection } from "./MarkdownEditor";
import { RenderedMarkdown } from "./RenderedMarkdown";
import type { Statistics } from "./documentAnalysis";
import AnalysisWorker from "./documentAnalysis.worker?worker&inline";
import { skillFrontmatter } from "./frontmatter";
import { TemplateMenu } from "./TemplateMenu";
import { AIAssistant } from "./AIAssistant";
import type { ReferenceDocument } from "./ReferencePane";

interface Props {
  content: string;
  base: string;
  onEdit: (text: string) => void;
  readOnly?: boolean;
  rendered: boolean;
  setRendered: (value: boolean) => void;
  status: string;
  referenceOpen?: boolean;
  insertion?: string;
  onInsertionDone?: () => void;
  onExport?: () => void;
  onFork?: () => void;
  frontmatter?: boolean;
  aiOpen?: boolean;
  documentName?: string;
  documentKey?: string;
  reference?: ReferenceDocument;
  aiMerge?: ReferenceDocument & { selected: boolean };
  aiSourceRewrite?: ReferenceDocument;
}

export function DocumentEditor({ content, base, onEdit, readOnly = false, rendered, setRendered, status, referenceOpen = false, insertion, onInsertionDone, onExport, onFork, frontmatter = false, aiOpen = false, documentName = "Document", documentKey = documentName, reference, aiMerge, aiSourceRewrite }: Props) {
  const editor = useRef<EditorHandle>(null);
  const aiActivated = useRef(false);
  if (aiOpen) aiActivated.current = true;
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const pendingLine = useRef<number | null>(null);
  const tokenInfo = useRef<HTMLParagraphElement>(null);
  const tokenInfoId = useId();
  const [tokenInfoOpen, setTokenInfoOpen] = useState(false);
  const [actionsMenu, setActionsMenu] = useState<{ x: number; y: number }>();
  const [selection, setSelection] = useState<EditorSelection>({ text: "", line: 1, column: 1, start: 0, end: 0 });
  const [askSelection, setAskSelection] = useState(0);
  const [stats, setStats] = useState<Statistics>();
  const [visible, setVisible] = useState(() => localStorage.getItem("inspector.visible") === "true");
  const [width, setWidth] = useState(() => Number(localStorage.getItem("inspector.width")) || 260);
  const [view, setView] = useState<"statistics" | "outline">("statistics");
  const [toast, setToast] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  useEffect(() => {
    const instance = new AnalysisWorker();
    worker.current = instance;
    instance.onerror = event => setAnalysisError(`Document analysis unavailable: ${event.message || "worker failed"}`);
    instance.onmessage = (event: MessageEvent<{ id: number; stats: Statistics }>) => {
      if (event.data.id === request.current) setStats(event.data.stats);
    };
    return () => { worker.current = null; instance.terminate(); };
  }, []);
  useEffect(() => {
    const id = ++request.current;
    const timer = window.setTimeout(() => worker.current?.postMessage({ id, content, base, selected: selection.text }), 250);
    return () => window.clearTimeout(timer);
  }, [content, base, selection.text]);
  useEffect(() => {
    if (!rendered && pendingLine.current !== null) {
      const line = pendingLine.current;
      pendingLine.current = null;
      window.requestAnimationFrame(() => editor.current?.goToLine(line));
    }
  }, [rendered]);
  useEffect(() => {
    function toggle() { toggleInspector(!visible); }
    window.addEventListener("toggle-inspector", toggle);
    return () => window.removeEventListener("toggle-inspector", toggle);
  }, [visible]);
  useEffect(() => {
    if (insertion === undefined) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onInsertionDone?.(); }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [insertion, onInsertionDone]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "i") {
        event.preventDefault(); toggleInspector(!visible); return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === "x") {
        event.preventDefault(); setRendered(!rendered); return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        void copy();
      }
    }
    function copyFromToolbar() { void copy(); }
    window.addEventListener("keydown", shortcut);
    window.addEventListener("copy-document", copyFromToolbar);
    return () => { window.removeEventListener("keydown", shortcut); window.removeEventListener("copy-document", copyFromToolbar); };
  });
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!tokenInfoOpen) return;
    function dismiss(event: PointerEvent) { if (!tokenInfo.current?.contains(event.target as Node)) setTokenInfoOpen(false); }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") setTokenInfoOpen(false); }
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", dismiss); window.removeEventListener("keydown", escape); };
  }, [tokenInfoOpen]);
  async function copy() {
    try { await writeText(content); setToast("Copied"); }
    catch (reason) { setToast(`Copy failed: ${String(reason)}`); }
  }
  function toggleInspector(next: boolean) {
    setVisible(next);
    try { localStorage.setItem("inspector.visible", String(next)); } catch { /* Keep the current session usable. */ }
  }
  function resize(event: React.PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    function move(moveEvent: PointerEvent) {
      setWidth(Math.max(220, Math.min(500, startWidth + startX - moveEvent.clientX)));
    }
    function end() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
  }
  useEffect(() => {
    try { localStorage.setItem("inspector.width", String(width)); } catch { /* Keep the current session usable. */ }
  }, [width]);
  return <>
    <div className="editor-layout">
      <div className="editor-area">
        <div className="editor-actions">{!readOnly && selection.text && <button className="icon-action" title="Ask AI about selection" aria-label="Ask AI about selection" onClick={() => { setAskSelection(value => value + 1); if (!aiOpen) window.dispatchEvent(new Event("toggle-ai")); }}><Sparkles size={16} /></button>}<button className="icon-action" title="Copy document (⇧⌘C)" aria-label="Copy document (⇧⌘C)" onClick={() => void copy()}><Copy size={16} /></button>{(onFork || onExport) && <button className="icon-action" title="Document actions" aria-label="Document actions" aria-haspopup="menu" aria-expanded={!!actionsMenu} onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setActionsMenu({ x: rect.right - 160, y: rect.bottom }); }}><Ellipsis size={16} /></button>}</div>
        {actionsMenu && <TemplateMenu name="document" x={actionsMenu.x} y={actionsMenu.y} onClose={() => setActionsMenu(undefined)} actions={[
          ...(onFork ? [{ label: "Fork", icon: GitBranch, onSelect: () => { setActionsMenu(undefined); onFork(); } }] : []),
          ...(onExport ? [{ label: "Export", icon: Upload, onSelect: () => { setActionsMenu(undefined); onExport(); } }] : []),
        ]} />}
        <div className="editor-source" hidden={rendered}><MarkdownEditor editorRef={editor} initial={content} readOnly={readOnly} onEdit={onEdit} onSelection={setSelection} insertion={insertion} onInsertionDone={onInsertionDone} /></div>
        {rendered && <div className="rendered-document">{frontmatter && skillFrontmatter(content).fields.length > 0 && <dl className="skill-metadata">{skillFrontmatter(content).fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}<RenderedMarkdown content={frontmatter ? skillFrontmatter(content).body : content} /></div>}
        {insertion !== undefined && <div className="insertion-hint">Choose where to insert the selected content. <button onClick={onInsertionDone}>Cancel</button></div>}
        {toast && <div className="copy-toast" role="status">{toast}</div>}
      </div>
      {!readOnly && aiActivated.current && <AIAssistant documentKey={documentKey} visible={aiOpen} askSelection={askSelection} name={documentName} content={content} selection={selection} reference={reference} merge={aiMerge} sourceRewrite={aiSourceRewrite} onApply={(base, next) => editor.current?.applyProposal(base, next) ?? false} onNavigate={line => { if (rendered) { pendingLine.current = line; setRendered(false); } else editor.current?.goToLine(line); }} onClose={() => window.dispatchEvent(new Event("toggle-ai"))} onSettings={() => window.dispatchEvent(new CustomEvent("request-ai-settings", { detail: "providers" }))} />}
      {visible && !referenceOpen && !aiOpen && <section className="inspector" style={{ width }}>
        <div className="resize-handle" onPointerDown={resize} role="separator" aria-label="Resize inspector" />
        <div className="inspector-tabs"><button aria-pressed={view === "statistics"} onClick={() => setView("statistics")}>Statistics</button><button aria-pressed={view === "outline"} onClick={() => setView("outline")}>Outline</button></div>
        {view === "statistics" && stats && <>
          <p className="token-label" ref={tokenInfo}>Estimated tokens <button className="icon-action" aria-label="About estimated tokens" aria-describedby={tokenInfoId} aria-expanded={tokenInfoOpen} onClick={() => setTokenInfoOpen(open => !open)}><Info size={14} /></button><span id={tokenInfoId} role="tooltip" className="token-info-popup">Estimated using the o200k_base tokenizer. The change shown is relative to the saved document; actual model usage varies.</span></p><div className="token-total">{stats.tokens.toLocaleString()} <small>{stats.tokens - stats.baseTokens !== 0 && (stats.tokens - stats.baseTokens > 0 ? "+" : "")}{stats.tokens - stats.baseTokens || ""}</small></div>
          <dl>{Object.entries({ Words: stats.words, Characters: stats.characters, Lines: stats.lines, "Non-empty lines": stats.nonempty, "File size": `${stats.bytes} bytes`, Headings: stats.headings.length, "Code blocks": stats.codeBlocks, "List items": stats.listItems, Links: stats.links, "Selected tokens": stats.selectedTokens }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{typeof value === "number" ? value.toLocaleString() : value}</dd></div>)}</dl>
          <h3>Tokens by section</h3>{stats.sections.map((section, index) => <div className="token-section" key={index}><div><span>{section.title}</span><span>{section.tokens.toLocaleString()}</span></div><progress max={Math.max(stats.tokens, 1)} value={section.tokens} /></div>)}
        </>}
        {view === "outline" && stats && <nav className="outline">{stats.headings.map((heading, index) => <button key={index} style={{ paddingLeft: 8 + (heading.depth - 1) * 12 }} onClick={() => {
          if (rendered) { pendingLine.current = heading.line; setRendered(false); }
          else editor.current?.goToLine(heading.line);
        }}>{heading.title || "Untitled heading"} <small>{heading.line}</small></button>)}</nav>}
      </section>}
    </div>
    <footer><span>Markdown</span><span>Ln {selection.line}, Col {selection.column}</span><span>{stats?.lines ?? 1} lines</span><span>{stats?.bytes ?? 0} bytes</span><button onClick={() => { setView("statistics"); toggleInspector(true); }}>{stats ? `~${stats.tokens.toLocaleString()} tokens` : analysisError || "Estimating…"}</button><span>{status}</span><button className="icon-action" title={visible ? "Close inspector" : "Open inspector"} aria-label={visible ? "Close inspector" : "Open inspector"} onClick={() => toggleInspector(!visible)}><PanelRight size={15} /></button></footer>
  </>;
}
