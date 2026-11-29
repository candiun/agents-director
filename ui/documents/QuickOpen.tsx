import {
  ArrowDown,
  ArrowUp,
  CodeXml,
  CornerDownLeft,
  FileText,
  Library,
  PanelRightOpen,
  Search,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Entry } from "../library";
import { PathLabel } from "../shared/PathLabel";
import { samePath } from "../shared/samePath";

export type Resource = {
  key: string;
  name: string;
  entry?: Entry;
  path?: string;
};
type Mode = "editor" | "reference";

function rank(item: Resource, query: string): number {
  const name = item.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  let index = 0;
  for (const char of name) if (char === query[index]) index++;
  if (index === query.length) return 2;
  return item.path?.toLowerCase().includes(query) ? 3 : Infinity;
}

export function QuickOpen({
  entries,
  recents,
  access,
  defaultReference,
  referenceOnly = false,
  canReference,
  destinationKey,
  destinationPath,
  destination,
  onOpen,
  onClose,
  onAdd,
  addedKeys = [],
}: {
  entries: Entry[];
  recents: string[];
  access: string[];
  defaultReference: boolean;
  referenceOnly?: boolean;
  canReference: boolean;
  destinationKey?: string;
  destinationPath?: string;
  destination?: string;
  onOpen: (item: Resource, mode: Mode) => Promise<void>;
  onClose: (opened: boolean, mode?: Mode) => void;
  onAdd?: (item: Resource) => Promise<void>;
  addedKeys?: string[];
}) {
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const previousFocus = useRef(
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>(
    referenceOnly || (defaultReference && canReference)
      ? "reference"
      : "editor",
  );
  const [selectedKey, setSelectedKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [addedHere, setAddedHere] = useState<string[]>([]);
  const adding = useRef(false);
  const isAdded = (item: Resource) =>
    addedKeys.includes(item.key) || addedHere.includes(item.key);
  const resources = useMemo(() => {
    const items: Resource[] = [
      ...entries.map((entry) => ({
        key: `library:${entry.id}`,
        name: entry.name,
        entry,
      })),
      ...recents.map((path) => ({
        key: `file:${path}`,
        name: path.split(/[\\/]/).pop() || path,
        path,
      })),
    ];
    const order = [
      ...new Set([...access, ...recents.map((path) => `file:${path}`)]),
    ];
    return items
      .map((item, index) => ({ item, order: order.indexOf(item.key), index }))
      .sort(
        (a, b) =>
          (a.order < 0 ? Infinity : a.order) -
            (b.order < 0 ? Infinity : b.order) || a.index - b.index,
      );
  }, [entries, recents, access]);
  function find(value: string) {
    const term = value.trim().toLowerCase();
    if (!term) {
      const recent = resources.filter((item) => item.order >= 0);
      return (recent.length ? recent : resources)
        .slice(0, 8)
        .map(({ item }) => item);
    }
    return resources
      .map((item) => ({ ...item, rank: rank(item.item, term) }))
      .filter((item) => Number.isFinite(item.rank))
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          (a.order < 0 ? Infinity : a.order) -
            (b.order < 0 ? Infinity : b.order) ||
          a.index - b.index,
      )
      .map(({ item }) => item);
  }
  const results = find(query);
  const selected = results.findIndex((item) => item.key === selectedKey);
  const current = results[Math.max(0, selected)];
  function isDestination(item: Resource) {
    return (
      item.key === destinationKey ||
      (!!item.path && !!destinationPath && samePath(item.path, destinationPath))
    );
  }
  const unavailable =
    !current || (mode === "reference" && isDestination(current));
  useEffect(() => {
    const previous = previousFocus.current;
    dialog.current?.showModal();
    input.current?.focus();
    return () => {
      previous?.focus();
    };
  }, []);
  async function activate(item: Resource) {
    if (busy || (mode === "reference" && isDestination(item))) return;
    setBusy(true);
    setError("");
    try {
      await onOpen(item, mode);
      onClose(true, mode);
    } catch (reason) {
      setError(`Cannot open ${item.name}: ${String(reason)}`);
    } finally {
      setBusy(false);
    }
  }
  async function addReference(item: Resource) {
    if (!onAdd || adding.current || isAdded(item)) return;
    adding.current = true;
    setBusy(true);
    setError("");
    try {
      await onAdd(item);
      setAddedHere((items) => [...items, item.key]);
    } catch (reason) {
      setError(`Cannot add ${item.name}: ${String(reason)}`);
    } finally {
      adding.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      className="quick-open"
      ref={dialog}
      aria-label={referenceOnly ? "Choose merge reference" : "Quick Open"}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose(false);
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget || busy) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (!busy) onClose(false);
        } else if (
          event.key === " " &&
          onAdd &&
          current &&
          !event.shiftKey &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          void addReference(current);
        } else if (event.key === "Tab" && !referenceOnly && !onAdd) {
          event.preventDefault();
          if (canReference)
            setMode((previous) =>
              previous === "editor" ? "reference" : "editor",
            );
          input.current?.focus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (!results.length) return;
          const index = Math.max(0, selected);
          const next =
            (index + (event.key === "ArrowDown" ? 1 : -1) + results.length) %
            results.length;
          setSelectedKey(results[next]!.key);
          requestAnimationFrame(() =>
            document
              .getElementById(`${listId}-${next}`)
              ?.scrollIntoView({ block: "nearest" }),
          );
        } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (onAdd && current) void addReference(current);
          else if (!unavailable && current) void activate(current);
        }
      }}
    >
      <label className="quick-open-search">
        <Search size={19} />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={
            current ? `${listId}-${Math.max(0, selected)}` : undefined
          }
          value={query}
          aria-label="Search documents"
          placeholder="Search blueprints, snippets, or local files…"
          onChange={(event) => {
            const value = event.target.value;
            const next = find(value);
            setQuery(value);
            setSelectedKey(
              next.some((item) => item.key === current?.key)
                ? current!.key
                : next[0]?.key || "",
            );
            setError("");
          }}
        />
      </label>
      {onAdd ? (
        <p className="quick-open-reference">
          Select references to add them immediately. Use Shift+Space in a
          search.
        </p>
      ) : referenceOnly ? (
        <p className="quick-open-reference">
          Choose a reference to merge into {destination}.
        </p>
      ) : (
        <div
          className="quick-open-modes"
          role="group"
          aria-label="Opening mode"
        >
          <button
            aria-pressed={mode === "editor"}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setMode("editor");
              input.current?.focus();
            }}
          >
            <FileText size={15} /> Open in editor
          </button>
          <button
            aria-pressed={mode === "reference"}
            disabled={!canReference}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setMode("reference");
              input.current?.focus();
            }}
          >
            <PanelRightOpen size={15} /> Open as reference
          </button>
          {mode === "reference" && (
            <span title={destination}>Reference for {destination}</span>
          )}
        </div>
      )}
      {error && (
        <p className="quick-open-error" role="alert">
          {error}
        </p>
      )}
      <h3 className="quick-open-heading">
        {query.trim() ? "Results" : "Recently used"}
      </h3>
      <div
        id={listId}
        className="quick-open-results"
        role="listbox"
        aria-label="Documents"
        aria-busy={busy}
        aria-multiselectable={onAdd ? true : undefined}
      >
        {results.map((item, index) => {
          const Icon = item.path
            ? FileText
            : item.entry?.kind === "snippet"
              ? CodeXml
              : Library;
          const kind = item.path
            ? "file"
            : item.entry?.kind === "snippet"
              ? "snippet"
              : "blueprint";
          const blocked = mode === "reference" && isDestination(item);
          return (
            <button
              key={item.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={
                onAdd ? isAdded(item) : index === Math.max(0, selected)
              }
              aria-disabled={blocked || busy || (!!onAdd && isAdded(item))}
              className={
                onAdd && index === Math.max(0, selected)
                  ? "quick-open-current"
                  : undefined
              }
              title={
                blocked
                  ? "The destination cannot be its own reference"
                  : item.path || item.name
              }
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setSelectedKey(item.key)}
              onFocus={() => setSelectedKey(item.key)}
              onClick={() =>
                onAdd ? void addReference(item) : void activate(item)
              }
            >
              <span className={`resource-icon ${kind}`}>
                <Icon size={19} />
              </span>
              <span className="quick-open-item">
                <strong>{item.name}</strong>
                {item.path ? (
                  <PathLabel path={item.path} name={item.name} />
                ) : (
                  <small>{kind === "snippet" ? "Snippet" : "Blueprint"}</small>
                )}
              </span>
              {onAdd && isAdded(item) && <span>Added</span>}
              {!onAdd && index === Math.max(0, selected) && !blocked && (
                <CornerDownLeft size={16} aria-hidden="true" />
              )}
            </button>
          );
        })}
        {!results.length && (
          <p>
            {query.trim()
              ? "No matching documents."
              : "Blueprints, snippets and opened files will appear here."}
          </p>
        )}
      </div>
      <div className="quick-open-legend">
        <span>
          <kbd>
            <ArrowUp size={12} />
            <ArrowDown size={12} />
          </kbd>{" "}
          Navigate
        </span>
        <span>
          <kbd>↵</kbd>{" "}
          {onAdd
            ? "Add reference"
            : referenceOnly
              ? "Choose reference"
              : "Open"}
        </span>
        {!referenceOnly && !onAdd && (
          <span>
            <kbd>Tab</kbd> Switch mode
          </span>
        )}
        <span>
          <kbd>Esc</kbd> Close
        </span>
        {onAdd && (
          <button disabled={busy} onClick={() => onClose(true)}>
            Done
          </button>
        )}
      </div>
    </dialog>
  );
}
