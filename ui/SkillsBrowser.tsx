import { invoke } from "@tauri-apps/api/core";
import { LoaderCircle, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface Skill { slug: string; title: string; description: string }
interface SkillPage { items: Skill[]; has_more: boolean }
export interface SkillDocument { url: string; source_repo: string | null; revision: string | null; content: string }

export function SkillsBrowser({ active, onOpen }: { active: boolean; onOpen: (skill: Skill, document: SkillDocument) => void }) {
  const [query, setQuery] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<Skill[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loading = useRef(false);
  const scrollHost = useRef<HTMLElement>(null);
  const [failedRequest, setFailedRequest] = useState<{ query: string; offset: number }>();
  const [failedSkill, setFailedSkill] = useState<Skill>();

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

  async function preview(skill: Skill) {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    setFailedRequest(undefined);
    try { onOpen(skill, await invoke<SkillDocument>("preview_skill", { slug: skill.slug })); }
    catch (reason) { setError(String(reason)); setFailedSkill(skill); }
    finally { loading.current = false; setBusy(false); }
  }

  useEffect(() => { void load("", 0); }, []);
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
    <div className="discover-content">
      <form onSubmit={event => { event.preventDefault(); void load(query, 0); }}>
        <label htmlFor="skill-query">Search SkillMD</label>
        <input id="skill-query" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search skills" />
      </form>
      {error && <p role="alert">{error} {failedRequest && <button onClick={() => void load(failedRequest.query, failedRequest.offset)}>Retry</button>}{failedSkill && <button onClick={() => void preview(failedSkill)}>Retry</button>}</p>}
      {!busy && !error && !items.length && <div className="empty-state"><Search size={26} /><strong>No skills found</strong><span>Change the search to find skills.</span></div>}
      <div className="skill-results">
        {items.map(skill => <button key={skill.slug} disabled={busy} onClick={() => void preview(skill)}>
          <strong>{skill.title}</strong><span>{skill.slug}</span><span>{skill.description}</span>
        </button>)}
      </div>
      {busy && <p className="loading" role="status"><LoaderCircle className="spinner" size={18} /> Loading…</p>}
    </div>
  </main>;
}
