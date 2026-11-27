import { Copy, PanelRight } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useEffect, useRef, useState } from "react";
import { MarkdownEditor, type EditorHandle, type EditorSelection } from "./MarkdownEditor";
import { RenderedMarkdown } from "./RenderedMarkdown";
import type { Statistics } from "./documentAnalysis";
import AnalysisWorker from "./documentAnalysis.worker?worker&inline";

interface Props {
  content: string;
  base: string;
  onEdit: (text: string) => void;
  readOnly?: boolean;
  rendered: boolean;
  setRendered: (value: boolean) => void;
  status: string;
}

export function DocumentEditor({ content, base, onEdit, readOnly = false, rendered, setRendered, status }: Props) {
  const editor = useRef<EditorHandle>(null);
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const pendingLine = useRef<number | null>(null);
  const [selection, setSelection] = useState<EditorSelection>({ text: "", line: 1, column: 1 });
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
    function shortcut(event: KeyboardEvent) {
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
        <button className="copy-editor icon-action" title="Copy document (⇧⌘C)" aria-label="Copy document (⇧⌘C)" onClick={() => void copy()}><Copy size={16} /></button>
        {rendered ? <RenderedMarkdown content={content} /> :
          <MarkdownEditor editorRef={editor} initial={content} readOnly={readOnly} onEdit={onEdit} onSelection={setSelection} />}
        {toast && <div className="copy-toast" role="status">{toast}</div>}
      </div>
      {visible && <section className="inspector" style={{ width }}>
        <div className="resize-handle" onPointerDown={resize} role="separator" aria-label="Resize inspector" />
        <header><strong>Inspector</strong><button className="icon-action" title="Close inspector" aria-label="Close inspector" onClick={() => toggleInspector(false)}><PanelRight size={17} /></button></header>
        <div className="inspector-tabs"><button aria-pressed={view === "statistics"} onClick={() => setView("statistics")}>Statistics</button><button aria-pressed={view === "outline"} onClick={() => setView("outline")}>Outline</button></div>
        {view === "statistics" && stats && <>
          <p>Estimated tokens</p><div className="token-total">{stats.tokens.toLocaleString()} <small>{stats.tokens - stats.baseTokens !== 0 && (stats.tokens - stats.baseTokens > 0 ? "+" : "")}{stats.tokens - stats.baseTokens || ""}</small></div>
          <p>o200k_base · Compared with saved version</p>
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
