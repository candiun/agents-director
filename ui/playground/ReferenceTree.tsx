import { CodeXml, FileText, Folder, MoreHorizontal } from "lucide-react";
import { useMemo } from "react";

export type Reference = {
  id: string;
  name: string;
  path: string;
  content: string;
  included: boolean;
  revision?: number;
  source?:
    | { kind: "file"; path: string }
    | { kind: "library"; id: number }
    | { kind: "directory"; root: string; relative: string }
    | { kind: "remote"; url: string };
};

type Node = { folders: Map<string, Node>; files: Reference[] };
const node = (): Node => ({ folders: new Map(), files: [] });
const compact = (value: number) =>
  value >= 1000
    ? `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`
    : String(value);

function Branch({
  tree,
  path,
  query,
  views,
  tokenCounts,
  statuses,
  duplicateNames,
  onOpen,
  onInclude,
  onContextMenu,
}: {
  tree: Node;
  path: string;
  query: string;
  views: string[];
  tokenCounts: Record<string, number>;
  statuses?: Record<string, "changed" | "unavailable">;
  duplicateNames: Set<string>;
  onOpen: (id: string) => void;
  onInclude: (ids: string[], included: boolean) => void;
  onContextMenu: (item: Reference, x: number, y: number) => void;
}) {
  function descendants(item: Node): Reference[] {
    return [
      ...item.files,
      ...Array.from(item.folders.values()).flatMap(descendants),
    ];
  }
  return (
    <>
      {Array.from(tree.folders, ([name, child]) => {
        const files = descendants(child);
        const folderPath = path ? `${path}/${name}` : name;
        return (
          <details key={`${name}:${Boolean(query)}`} open>
            <summary>
              <input
                type="checkbox"
                disabled={!!query}
                title={
                  query
                    ? "Clear the search to change a whole folder"
                    : undefined
                }
                checked={files.every((item) => item.included)}
                ref={(input) => {
                  if (input)
                    input.indeterminate =
                      files.some((item) => item.included) &&
                      files.some((item) => !item.included);
                }}
                aria-label={`Include folder ${folderPath}`}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) =>
                  onInclude(
                    files.map((item) => item.id),
                    event.target.checked,
                  )
                }
              />
              <Folder size={14} />{" "}
              {path ? name : name.split(/[\\/]/).filter(Boolean).pop() || name}
              <small className="playground-tree-tokens">
                ~
                {compact(
                  files
                    .filter((item) => item.included)
                    .reduce(
                      (sum, item) => sum + (tokenCounts[item.id] ?? 0),
                      0,
                    ),
                )}
              </small>
            </summary>
            <div className="playground-tree-branch">
              <Branch
                tree={child}
                path={folderPath}
                query={query}
                views={views}
                tokenCounts={tokenCounts}
                statuses={statuses}
                duplicateNames={duplicateNames}
                onOpen={onOpen}
                onInclude={onInclude}
                onContextMenu={onContextMenu}
              />
            </div>
          </details>
        );
      })}
      {tree.files.map((item) => (
        <div
          className={`playground-reference${views.includes(`reference:${item.id}`) ? " selected" : ""}${item.included ? "" : " excluded"}`}
          key={item.id}
          onContextMenu={(event) => {
            event.preventDefault();
            onContextMenu(item, event.clientX, event.clientY);
          }}
        >
          <input
            type="checkbox"
            checked={item.included}
            aria-label={`Include ${item.name}`}
            onChange={(event) => onInclude([item.id], event.target.checked)}
          />
          {/\.(md|mdx|txt)$/i.test(item.name) ? (
            <FileText size={14} />
          ) : (
            <CodeXml size={14} />
          )}
          <button title={item.path} onClick={() => onOpen(item.id)}>
            <span>{item.name.split(/[\\/]/).pop()}</span>
            {duplicateNames.has(
              (item.name.split(/[\\/]/).pop() || item.name).toLowerCase(),
            ) && (
              <small className="playground-reference-path">
                {item.path.replace(/[\\/][^\\/]+$/, "")}
              </small>
            )}
          </button>
          {statuses?.[item.id] && (
            <small
              className={`playground-reference-status ${statuses[item.id]}`}
              title={
                statuses[item.id] === "changed"
                  ? "Changed on disk"
                  : "Source unavailable"
              }
            >
              {statuses[item.id] === "changed" ? "Changed" : "Unavailable"}
            </small>
          )}
          <small className="playground-tree-tokens">
            ~{compact(tokenCounts[item.id] ?? 0)}
          </small>
          {views[0] !== views[1] && views[0] === `reference:${item.id}` && (
            <small aria-label="Displayed in pane A">A</small>
          )}
          {views[0] !== views[1] && views[1] === `reference:${item.id}` && (
            <small aria-label="Displayed in pane B">B</small>
          )}
          <button
            className="icon-action"
            aria-label={`Actions for ${item.name}`}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              onContextMenu(item, bounds.left, bounds.bottom);
            }}
          >
            <MoreHorizontal size={14} />
          </button>
        </div>
      ))}
    </>
  );
}

export function ReferenceTree({
  references,
  search,
  views,
  tokenCounts,
  statuses,
  onOpen,
  onInclude,
  onContextMenu,
}: {
  references: Reference[];
  search: string;
  views: string[];
  tokenCounts: Record<string, number>;
  statuses?: Record<string, "changed" | "unavailable">;
  onOpen: (id: string) => void;
  onInclude: (ids: string[], included: boolean) => void;
  onContextMenu: (item: Reference, x: number, y: number) => void;
}) {
  const tree = useMemo(() => {
    const result = node();
    for (const item of references) {
      if (
        !`${item.name} ${item.path}`
          .toLowerCase()
          .includes(search.toLowerCase())
      )
        continue;
      let current = result;
      const folders =
        item.source?.kind === "directory"
          ? [
              item.source.root,
              ...item.source.relative.split(/[\\/]/).slice(0, -1),
            ]
          : [];
      for (const name of folders) {
        if (!current.folders.has(name)) current.folders.set(name, node());
        current = current.folders.get(name)!;
      }
      current.files.push(item);
    }
    return result;
  }, [references, search]);
  const duplicateNames = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const item of references) {
      const name = (item.name.split(/[\\/]/).pop() || item.name).toLowerCase();
      if (seen.has(name)) duplicates.add(name);
      seen.add(name);
    }
    return duplicates;
  }, [references]);
  return (
    <Branch
      tree={tree}
      path=""
      query={search}
      views={views}
      tokenCounts={tokenCounts}
      statuses={statuses}
      duplicateNames={duplicateNames}
      onOpen={onOpen}
      onInclude={onInclude}
      onContextMenu={onContextMenu}
    />
  );
}
