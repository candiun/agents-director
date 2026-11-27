import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, LoaderCircle, PanelRightOpen, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TemplateMenu } from "./TemplateMenu";
import { RenderedMarkdown } from "./RenderedMarkdown";
import { skillFrontmatter } from "./frontmatter";

export interface Skill { slug: string; title: string; description: string }
interface SkillPage { items: Skill[]; has_more: boolean }
export interface SkillDocument { url: string; source_repo: string | null; revision: string | null; content: string }

export function SkillsBrowser({ active, onOpen, onReference }: { active: boolean; onOpen: (skill: Skill, document: SkillDocument) => void; onReference?: (skill: Skill, document: SkillDocument) => void }) {
  const [query, setQuery] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<Skill[]>([]);
  const [popular, setPopular] = useState<Skill[]>([]);
  const [popularRange, setPopularRange] = useState<"30d" | "all">("30d");
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularError, setPopularError] = useState(false);
  const [popularRetry, setPopularRetry] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loading = useRef(false);
  const scrollHost = useRef<HTMLElement>(null);
  const [failedRequest, setFailedRequest] = useState<{ query: string; offset: number }>();
  const [failedSkill, setFailedSkill] = useState<Skill>();
  const [menu, setMenu] = useState<{ skill: Skill; x: number; y: number }>();
  const [selected, setSelected] = useState<{ skill: Skill; document: SkillDocument }>();

  async function load(search: string, nextOffset: number) {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    setFailedSkill(undefined);
    try {
      const result = await invoke<SkillPage>("search_skills", { query: search, offset: nextOffset });
      setItems(previous => {
        const combined = nextOffset === 0 ? result.items : [...previous, ...result.items];
        return Array.from(new Map(combined.map(item => [item.slug, item])).values());
      });
      setSearchQuery(search);
      setOffset(nextOffset);
      setHasMore(result.has_more);
      setFailedRequest(undefined);
    } catch (reason) { setError(String(reason)); setFailedRequest({ query: search, offset: nextOffset }); }
    finally { loading.current = false; setBusy(false); }
  }

  async function preview(skill: Skill, reference = false) {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    setFailedRequest(undefined);
    try { const document = await invoke<SkillDocument>("preview_skill", { slug: skill.slug }); if (reference && onReference) onReference(skill, document); else setSelected({ skill, document }); }
    catch (reason) { setError(String(reason)); setFailedSkill(skill); }
    finally { loading.current = false; setBusy(false); }
  }

  useEffect(() => { void load("", 0); }, []);
  useEffect(() => {
    let active = true;
    setPopularLoading(true);
    setPopularError(false);
    setPopular([]);
    void invoke<Skill[]>("popular_skills", { range: popularRange }).then(items => {
      if (active) setPopular(items);
    }).catch(() => { if (active) setPopularError(true); }).finally(() => { if (active) setPopularLoading(false); });
    return () => { active = false; };
  }, [popularRange, popularRetry]);
  useEffect(() => {
    const element = scrollHost.current;
    if (active && element && !busy && !error && hasMore && element.scrollHeight <= element.clientHeight + 200) {
      void load(searchQuery, offset + 20);
    }
  }, [active, busy, error, hasMore, items.length, offset]);
  return <main ref={scrollHost} className="discover" hidden={!active} onScroll={event => {
    const element = event.currentTarget;
    if (!error && hasMore && !loading.current && element.scrollHeight - element.scrollTop - element.clientHeight < 200) void load(searchQuery, offset + 20);
  }}>
    <header className="document-head"><h1>Discover skills</h1></header>
    {selected && <div className="discover-preview"><div className="preview-heading"><button className="icon-action" title="Back to results" aria-label="Back to results" onClick={() => setSelected(undefined)}><ArrowLeft size={17} /></button><h2>{selected.skill.title}</h2><button onClick={() => { onOpen(selected.skill, selected.document); setSelected(undefined); }}>Open</button></div><div className="skill-metadata">{skillFrontmatter(selected.document.content).fields.map(([key, value]) => <div key={key}><strong>{key}</strong><span>{value}</span></div>)}</div><RenderedMarkdown content={skillFrontmatter(selected.document.content).body} /></div>}
    <div className="discover-content" hidden={!!selected}>
      {!searchQuery && <section className="popular-skills"><header><h2>Popular</h2><select aria-label="Popular skills time range" value={popularRange} onChange={event => setPopularRange(event.target.value as "30d" | "all")}><option value="30d">Last 30 days</option><option value="all">All time</option></select></header>
        {popularLoading ? <p className="loading" role="status"><LoaderCircle className="spinner" size={16} /> Loading…</p> : popularError ? <p role="alert">Popular skills unavailable. <button onClick={() => setPopularRetry(value => value + 1)}>Retry</button></p> : popular.length ? <div>{popular.map(skill => <button key={skill.slug} disabled={busy} title={skill.description} onClick={() => void preview(skill)}><strong>{skill.title}</strong><span>{skill.slug}</span></button>)}</div> : <p>No popular skills found.</p>}
      </section>}
      <form onSubmit={event => { event.preventDefault(); void load(query, 0); }}>
        <input id="skill-query" aria-label="Search skills" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search skills" />
      </form>
      {error && <p role="alert">{error} {failedRequest && <button onClick={() => void load(failedRequest.query, failedRequest.offset)}>Retry</button>}{failedSkill && <button onClick={() => void preview(failedSkill)}>Retry</button>}</p>}
      {!busy && !error && !items.length && <div className="empty-state"><Search size={26} /><strong>No skills found</strong><span>Change the search to find skills.</span></div>}
      <div className="skill-results">
        {items.map(skill => <button key={skill.slug} disabled={busy} onClick={() => void preview(skill)} onContextMenu={event => { if (onReference) { event.preventDefault(); setMenu({ skill, x: event.clientX, y: event.clientY }); } }}>
          <strong>{skill.title}</strong><span>{skill.slug}</span><span>{skill.description}</span>
        </button>)}
      </div>
      {busy && <p className="loading" role="status"><LoaderCircle className="spinner" size={18} /> Loading…</p>}
    </div>
    {menu && <TemplateMenu name={menu.skill.title} x={menu.x} y={menu.y} onClose={() => setMenu(undefined)} actions={[{ label: "Open as Reference", icon: PanelRightOpen, onSelect: () => { const skill = menu.skill; setMenu(undefined); void preview(skill, true); } }]} />}
  </main>;
}
