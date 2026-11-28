import { ArrowLeft, LoaderCircle, PanelRightOpen, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TemplateMenu } from "../shared/TemplateMenu";
import { RenderedMarkdown } from "../editor/RenderedMarkdown";
import { skillFrontmatter } from "../composition/frontmatter";
import { useSkills } from "./useSkills";
import type { PopularRange, Skill, SkillDocument } from "./skills";

export type { Skill, SkillDocument } from "./skills";

export function SkillsBrowser({
  active,
  onOpen,
  onReference,
}: {
  active: boolean;
  onOpen: (skill: Skill, document: SkillDocument) => void;
  onReference?: (skill: Skill, document: SkillDocument) => void;
}) {
  const [query, setQuery] = useState("");
  const scrollHost = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<{ skill: Skill; x: number; y: number }>();
  const {
    searchQuery,
    items,
    hasMore,
    error,
    busy,
    failedRequest,
    failedSkill,
    selected,
    setSelected,
    load,
    loadMore,
    preview,
    popular,
    popularRange,
    setPopularRange,
    popularLoading,
    popularError,
    retryPopular,
  } = useSkills({ onReference });

  useEffect(() => {
    const element = scrollHost.current;
    if (
      active &&
      element &&
      !busy &&
      !error &&
      hasMore &&
      element.scrollHeight <= element.clientHeight + 200
    ) {
      loadMore();
    }
  }, [active, busy, error, hasMore, items.length, loadMore]);

  return (
    <main
      ref={scrollHost}
      className="discover"
      hidden={!active}
      onScroll={(event) => {
        const element = event.currentTarget;
        if (
          element.scrollHeight - element.scrollTop - element.clientHeight <
          200
        )
          loadMore();
      }}
    >
      <header className="document-head">
        <h1>Discover skills</h1>
      </header>
      {selected && (
        <div className="discover-preview">
          <div className="preview-heading">
            <button
              className="icon-action"
              title="Back to results"
              aria-label="Back to results"
              onClick={() => setSelected(undefined)}
            >
              <ArrowLeft size={17} />
            </button>
            <h2>{selected.skill.title}</h2>
            <button
              onClick={() => {
                onOpen(selected.skill, selected.document);
                setSelected(undefined);
              }}
            >
              Open
            </button>
          </div>
          <div className="skill-metadata">
            {skillFrontmatter(selected.document.content).fields.map(
              ([key, value]) => (
                <div key={key}>
                  <strong>{key}</strong>
                  <span>{value}</span>
                </div>
              ),
            )}
          </div>
          <RenderedMarkdown
            content={skillFrontmatter(selected.document.content).body}
          />
        </div>
      )}
      <div className="discover-content" hidden={!!selected}>
        {!searchQuery && (
          <section className="popular-skills">
            <header>
              <h2>Popular</h2>
              <select
                aria-label="Popular skills time range"
                value={popularRange}
                onChange={(event) =>
                  setPopularRange(event.target.value as PopularRange)
                }
              >
                <option value="30d">Last 30 days</option>
                <option value="all">All time</option>
              </select>
            </header>
            {popularLoading ? (
              <p className="loading" role="status">
                <LoaderCircle className="spinner" size={16} /> Loading…
              </p>
            ) : popularError ? (
              <p role="alert">
                Popular skills unavailable.{" "}
                <button onClick={retryPopular}>Retry</button>
              </p>
            ) : popular.length ? (
              <div>
                {popular.map((skill) => (
                  <button
                    key={skill.slug}
                    disabled={busy}
                    title={skill.description}
                    onClick={() => void preview(skill)}
                  >
                    <strong>{skill.title}</strong>
                    <span>{skill.slug}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p>No popular skills found.</p>
            )}
          </section>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void load(query, 0);
          }}
        >
          <input
            id="skill-query"
            aria-label="Search skills"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search skills"
          />
        </form>
        {error && (
          <p role="alert">
            {error}{" "}
            {failedRequest && (
              <button
                onClick={() =>
                  void load(failedRequest.query, failedRequest.offset)
                }
              >
                Retry
              </button>
            )}
            {failedSkill && (
              <button onClick={() => void preview(failedSkill)}>Retry</button>
            )}
          </p>
        )}
        {!busy && !error && !items.length && (
          <div className="empty-state">
            <Search size={26} />
            <strong>No skills found</strong>
            <span>Change the search to find skills.</span>
          </div>
        )}
        <div className="skill-results">
          {items.map((skill) => (
            <button
              key={skill.slug}
              disabled={busy}
              onClick={() => void preview(skill)}
              onContextMenu={(event) => {
                if (onReference) {
                  event.preventDefault();
                  setMenu({ skill, x: event.clientX, y: event.clientY });
                }
              }}
            >
              <strong>{skill.title}</strong>
              <span>{skill.slug}</span>
              <span>{skill.description}</span>
            </button>
          ))}
        </div>
        {busy && (
          <p className="loading" role="status">
            <LoaderCircle className="spinner" size={18} /> Loading…
          </p>
        )}
      </div>
      {menu && (
        <TemplateMenu
          name={menu.skill.title}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(undefined)}
          actions={[
            {
              label: "Open as Reference",
              icon: PanelRightOpen,
              onSelect: () => {
                const skill = menu.skill;
                setMenu(undefined);
                void preview(skill, true);
              },
            },
          ]}
        />
      )}
    </main>
  );
}
