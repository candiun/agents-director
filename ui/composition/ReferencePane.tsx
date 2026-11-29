import { open } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  ChevronDown,
  FolderOpen,
  Link,
  Search,
  BookmarkPlus,
  ClipboardList,
  ClipboardPlus,
  CodeXml,
  Copy,
  ExternalLink,
  Eye,
  FilePenLine,
  FileText,
  GitMerge,
  Globe,
  GripVertical,
  Library,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PathLabel } from "../shared/PathLabel";
import { RenderedMarkdown } from "../editor/RenderedMarkdown";
import { ChoiceGrid } from "../shared/ChoiceGrid";
import { SkillsBrowser } from "../discovery/SkillsBrowser";
import { SourcePreview } from "../discovery/SourcePreview";
import {
  library,
  readDraft,
  type Entry,
  type SourceMetadata,
} from "../library";
import AnalysisWorker from "../editor/documentAnalysis.worker?worker&inline";
import {
  referenceParts,
  sectionEnd,
  selectionTitle,
  sourceOffset,
} from "./referenceContent";
import { insertionTargetAt, type InsertionTarget } from "./insertionTarget";
import { sampleResources } from "../onboarding/Onboarding";
import { ClippingsTray } from "./ClippingsTray";
import type { Clipping, ReferenceDocument } from "./types";

export type { Clipping, ReferenceDocument } from "./types";
interface Props {
  entries: Entry[];
  showSamples: boolean;
  onHideSamples: () => void;
  showDragHint: boolean;
  onDragHintDismiss: () => void;
  onSampleDrag: () => void;
  recents: string[];
  activeLibrary?: { id: number; content: string };
  reference?: ReferenceDocument;
  scratchpad: string;
  setScratchpad: (content: string) => void;
  destination?: string;
  settingsRevision: number;
  active: boolean;
  setReference: (document?: ReferenceDocument) => void;
  onInsert: (content: string) => void;
  onCancelInsert: () => void;
  onClose: () => void;
  canInsert: boolean;
  onCreated: () => void;
  onMerge: (reference: ReferenceDocument & { selected: boolean }) => void;
  onRewrite: (reference: ReferenceDocument) => void;
  clippings: Clipping[];
  setClippings: (update: (previous: Clipping[]) => Clipping[]) => void;
}
export function ReferencePane({
  entries,
  showSamples,
  onHideSamples,
  showDragHint,
  onDragHintDismiss,
  onSampleDrag,
  recents,
  activeLibrary,
  reference,
  scratchpad,
  setScratchpad,
  destination,
  settingsRevision,
  active,
  setReference,
  onInsert,
  onCancelInsert,
  onClose,
  canInsert,
  onCreated,
  onMerge,
  onRewrite,
  clippings,
  setClippings,
}: Props) {
  useEffect(() => {
    if (!showDragHint) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") onDragHintDismiss();
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [showDragHint, onDragHintDismiss]);
  const [category, setCategory] = useState<"home" | "skills" | "library">(
    "home",
  );
  const [query, setQuery] = useState("");
  const [remoteRecents, setRemoteRecents] = useState<ReferenceDocument[]>([]);
  useEffect(() => {
    function update() {
      try {
        const stored: unknown = JSON.parse(
          localStorage.getItem("agents-director.reference-remotes.v1") || "[]",
        );
        setRemoteRecents(
          Array.isArray(stored)
            ? stored.filter(
                (item): item is ReferenceDocument =>
                  item &&
                  typeof item.title === "string" &&
                  typeof item.content === "string" &&
                  typeof item.url === "string",
              )
            : [],
        );
      } catch {
        setRemoteRecents([]);
      }
    }
    update();
    window.addEventListener("reference-remotes-changed", update);
    return () =>
      window.removeEventListener("reference-remotes-changed", update);
  }, []);
  const [providerStatus, setProviderStatus] = useState<
    "loading" | "available" | "unavailable" | "error"
  >("loading");
  const [customStats, setCustomStats] = useState({ words: 0, tokens: 0 });
  const analysisWorker = useRef<Worker | null>(null);
  const [resourceStats, setResourceStats] = useState<
    Record<string, { content: string; tokens: number }>
  >({});
  const requestedStats = useRef(new Map<string, string>());
  const pendingStats = useRef(
    new Map<number, { key: string; content: string }>(),
  );
  const nextStatsId = useRef(2);
  const activeLibraryId = activeLibrary?.id;
  const activeLibraryContent = activeLibrary?.content;
  const statResources = useMemo(
    () => [
      ...(activeLibraryId !== undefined && activeLibraryContent !== undefined
        ? [
            {
              key: `library:${activeLibraryId}`,
              content: activeLibraryContent,
            },
          ]
        : []),
      ...remoteRecents
        .filter((item) => item.url)
        .map((item) => ({
          key: `remote:${item.url}:${item.path || ""}:${item.revision || ""}`,
          content: item.content,
        })),
    ],
    [activeLibraryId, activeLibraryContent, remoteRecents],
  );
  function tokenFor(key: string, content?: string) {
    const stats = resourceStats[key];
    return content !== undefined && stats?.content === content ? (
      <span className="reference-tokens">
        ~{stats.tokens.toLocaleString()} tok
      </span>
    ) : null;
  }

  const [raw, setRaw] = useState(false);
  const [selected, setSelected] = useState<{
    content: string;
    start: number;
    end: number;
  }>();
  const [selectionPosition, setSelectionPosition] = useState({ x: 20, y: 50 });
  const [snippet, setSnippet] = useState<{
    title: string;
    content: string;
    source: SourceMetadata;
  }>();
  const snippetOpen = snippet !== undefined;
  const [error, setError] = useState("");
  const [snippetError, setSnippetError] = useState("");
  const [sourceDialog, setSourceDialog] = useState(false);
  const [fileChoice, setFileChoice] = useState(false);
  const [showMarketplace, setShowMarketplace] = useState(false);
  const [showClippings, setShowClippings] = useState(false);
  const [dragPreview, setDragPreview] = useState<{
    x: number;
    y: number;
    title: string;
  }>();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const snippetDialog = useRef<HTMLDialogElement>(null);
  const fileChoiceDialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    started: boolean;
    target: InsertionTarget | undefined;
  } | null>(null);
  const suppressDragClick = useRef(false);
  const parts = useMemo(() => {
    if (!reference || reference.custom) return [];
    return referenceParts(reference.content);
  }, [reference]);
  useEffect(() => {
    if (!reference?.custom) return;
    let cancelled = false;
    void library
      .providers()
      .then((providers) => {
        if (!cancelled)
          setProviderStatus(
            providers.some((provider) => provider.model.trim())
              ? "available"
              : "unavailable",
          );
      })
      .catch(() => {
        if (!cancelled) setProviderStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [reference?.custom, settingsRevision]);
  useEffect(() => {
    if (reference?.custom && active && !showClippings)
      textarea.current?.focus();
  }, [reference?.custom, active, showClippings]);
  useLayoutEffect(() => {
    const input = textarea.current;
    if (!reference?.custom || !input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [reference?.custom, reference?.content]);
  useEffect(() => {
    setRaw(false);
    setSelected(undefined);
    setError("");
  }, [reference]);
  useEffect(() => {
    if (snippetOpen) snippetDialog.current?.showModal();
  }, [snippetOpen]);
  useEffect(() => {
    if (fileChoice) fileChoiceDialog.current?.showModal();
  }, [fileChoice]);
  useEffect(() => {
    const worker = new AnalysisWorker();
    analysisWorker.current = worker;
    worker.onmessage = (event) => {
      if (event.data.id === 1) {
        setCustomStats({
          words: event.data.stats.words,
          tokens: event.data.stats.tokens,
        });
        return;
      }
      const pending = pendingStats.current.get(event.data.id);
      if (!pending) return;
      pendingStats.current.delete(event.data.id);
      setResourceStats((previous) => ({
        ...previous,
        [pending.key]: {
          content: pending.content,
          tokens: event.data.stats.tokens,
        },
      }));
    };
    return () => {
      analysisWorker.current = null;
      worker.terminate();
    };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        analysisWorker.current?.postMessage({
          id: 1,
          content: scratchpad,
          base: "",
          selected: "",
        }),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [scratchpad]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const item of statResources) {
        if (requestedStats.current.get(item.key) === item.content) continue;
        requestedStats.current.set(item.key, item.content);
        const id = nextStatsId.current++;
        pendingStats.current.set(id, item);
        analysisWorker.current?.postMessage({
          id,
          content: item.content,
          base: "",
          selected: "",
        });
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [statResources]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setSelected(undefined);
      drag.current?.target?.element.classList.remove("drag-over");
      if (drag.current?.started) {
        suppressDragClick.current = true;
        setDragPreview(undefined);
        drag.current = null;
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function selectContent(point?: { x: number; y: number }) {
    const input = textarea.current;
    if (!input || !reference) return;
    const start = sourceOffset(reference.content, input.selectionStart),
      end = sourceOffset(reference.content, input.selectionEnd);
    setSelected(
      start === end
        ? undefined
        : { content: reference.content.slice(start, end), start, end },
    );
    const rect = input.getBoundingClientRect();
    setSelectionPosition({
      x: Math.max(
        8,
        Math.min(
          rect.width - 130,
          (point?.x ?? rect.left + rect.width / 2) - rect.left - 65,
        ),
      ),
      y: Math.max(4, (point?.y ?? rect.top + 50) - rect.top - 48),
    });
  }
  function prepareSnippet(
    content: string,
    title: string,
    start: number,
    end: number,
  ) {
    setSnippetError("");
    if (reference)
      setSnippet({
        title,
        content,
        source: {
          title: reference.title,
          url: reference.url,
          path: reference.path,
          revision: reference.revision,
          heading: title === reference.title ? undefined : title,
          start,
          end,
          extracted_at: new Date().toISOString(),
        },
      });
  }
  function actions(content: string, title: string, start: number, end: number) {
    return (
      <span className="reference-actions">
        <button
          className="icon-action"
          title="Insert into destination"
          aria-label="Insert into destination"
          disabled={!canInsert}
          onClick={() => onInsert(content)}
        >
          <ArrowLeftToLine size={16} />
        </button>
        <button
          className="icon-action"
          title="Collect passage"
          aria-label="Collect passage"
          onClick={() => {
            if (!reference) return;
            setClippings((previous) => [
              ...previous,
              {
                id: crypto.randomUUID(),
                title:
                  title === reference.title
                    ? content.trim().split("\n")[0]?.slice(0, 80) || title
                    : title,
                content,
                source: {
                  title: reference.title,
                  url: reference.url,
                  path: reference.path,
                  revision: reference.revision,
                  heading: title === reference.title ? undefined : title,
                  start,
                  end,
                  extracted_at: new Date().toISOString(),
                },
              },
            ]);
          }}
        >
          <ClipboardPlus size={16} />
        </button>
        <button
          className="icon-action"
          title={
            reference?.custom && providerStatus !== "available"
              ? "Configure an AI provider with a model in Settings to merge."
              : "Merge with AI"
          }
          aria-label="Merge with AI"
          disabled={
            !canInsert || (reference?.custom && providerStatus !== "available")
          }
          onClick={() =>
            onMerge({ ...reference, title, content, selected: true })
          }
        >
          <GitMerge size={16} />
        </button>
        <button
          className="icon-action"
          title="Ask AI about this passage"
          aria-label="Ask AI about this passage"
          disabled={!canInsert}
          onClick={() =>
            onRewrite({ ...reference, title, content, start, end })
          }
        >
          <Sparkles size={16} />
        </button>
        <button
          className="icon-action"
          title="Save as snippet"
          aria-label="Save as snippet"
          onClick={() => prepareSnippet(content, title, start, end)}
        >
          <BookmarkPlus size={16} />
        </button>
        <button
          className="icon-action"
          title="Copy Markdown"
          aria-label="Copy Markdown"
          onClick={() =>
            void writeText(content).catch((reason) => setError(String(reason)))
          }
        >
          <Copy size={16} />
        </button>
      </span>
    );
  }
  function dragTarget(x: number, y: number) {
    const target = insertionTargetAt(x, y);
    const previous = drag.current?.target;
    if (previous !== target) {
      previous?.element.classList.remove("drag-over");
      target?.element.classList.add("drag-over");
      if (drag.current) drag.current.target = target;
    }
  }
  async function readFile(path: string) {
    try {
      setReference({
        title: path.split(/[\\/]/).pop() || path,
        path,
        content: await library.readFile(path),
      });
    } catch (reason) {
      setError(String(reason));
    }
  }
  function resourceHandle(
    title: string,
    read: () => Promise<ReferenceDocument>,
    sampleSnippet = false,
  ) {
    return (
      <button
        className="resource-drag icon-action"
        title="Drag to insert into destination"
        aria-label={`Drag ${title} into destination`}
        disabled={!canInsert}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            started: false,
            target: undefined,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state) return;
          if (
            !state.started &&
            Math.hypot(event.clientX - state.x, event.clientY - state.y) >= 5
          ) {
            state.started = true;
            void read()
              .then((document) => {
                if (drag.current === state) {
                  onInsert(document.content);
                  requestAnimationFrame(() => {
                    if (drag.current === state) dragTarget(state.x, state.y);
                  });
                }
              })
              .catch((reason) => setError(String(reason)));
          }
          if (state.started) {
            state.x = event.clientX;
            state.y = event.clientY;
            dragTarget(event.clientX, event.clientY);
            setDragPreview({ x: event.clientX, y: event.clientY, title });
          }
        }}
        onPointerUp={(event) => {
          const state = drag.current;
          if (!state) return;
          if (state.started) {
            dragTarget(event.clientX, event.clientY);
            if (state.target) {
              state.target.insert();
              if (sampleSnippet) onSampleDrag();
            }
            state.target?.element.classList.remove("drag-over");
            onCancelInsert();
          }
          drag.current = null;
          setDragPreview(undefined);
        }}
        onPointerCancel={() => {
          drag.current?.target?.element.classList.remove("drag-over");
          drag.current = null;
          onCancelInsert();
          setDragPreview(undefined);
        }}
      >
        <GripVertical size={17} />
      </button>
    );
  }
  return (
    <section className="reference-pane" aria-label="Reference pane">
      <header className="reference-head">
        {(reference || showClippings || category !== "home") && (
          <button
            className="icon-action"
            title="Back"
            aria-label="Back"
            onClick={() => {
              if (showClippings) setShowClippings(false);
              else if (reference) setReference(undefined);
              else setCategory("home");
            }}
          >
            <ArrowLeft size={17} />
          </button>
        )}
        {!showClippings && reference?.custom && (
          <span className="resource-icon skill scratchpad-icon">
            <FilePenLine size={18} />
          </span>
        )}
        <strong
          title={[reference?.path || reference?.url, reference?.revision]
            .filter(Boolean)
            .join(" · ")}
        >
          {showClippings
            ? "Clippings"
            : reference?.title ||
              (category === "library" ? "Library" : "Add reference")}
        </strong>
        {!showClippings && reference && !reference.custom && (
          <button
            className="icon-action"
            title="Save entire document as snippet"
            aria-label="Save entire document as snippet"
            onClick={() =>
              prepareSnippet(
                reference.content,
                reference.title,
                0,
                reference.content.length,
              )
            }
          >
            <BookmarkPlus size={17} />
          </button>
        )}
        {!showClippings && reference && !reference.custom && (
          <button
            className="icon-action"
            title={
              selected
                ? "Merge selected passage with AI"
                : "Merge entire reference with AI"
            }
            aria-label={
              selected
                ? "Merge selected passage with AI"
                : "Merge entire reference with AI"
            }
            disabled={
              !canInsert || !(selected?.content ?? reference.content).trim()
            }
            onClick={() =>
              onMerge(
                selected
                  ? { ...reference, content: selected.content, selected: true }
                  : { ...reference, selected: false },
              )
            }
          >
            <GitMerge size={17} />
          </button>
        )}
        {!showClippings && reference?.url && (
          <button
            className="icon-action"
            title="Open original source"
            aria-label="Open original source"
            onClick={() =>
              void library
                .openSource(reference.url!)
                .catch((reason) => setError(String(reason)))
            }
          >
            <ExternalLink size={17} />
          </button>
        )}
        {!showClippings && reference && !reference.custom && (
          <button
            className="icon-action"
            title={raw ? "View rendered Markdown" : "View Markdown source"}
            aria-label={raw ? "View rendered Markdown" : "View Markdown source"}
            onClick={() => setRaw(!raw)}
          >
            {raw ? <Eye size={17} /> : <CodeXml size={17} />}
          </button>
        )}
        <button
          className="icon-action"
          title={`Clippings (${clippings.length})`}
          aria-label={`Clippings (${clippings.length})`}
          aria-pressed={showClippings}
          onClick={() => setShowClippings(!showClippings)}
        >
          <ClipboardList size={17} />
          {clippings.length > 0 && <small>{clippings.length}</small>}
        </button>
        <button
          className="icon-action"
          title="Close reference pane"
          aria-label="Close reference pane"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {showClippings && (
        <ClippingsTray
          clippings={clippings}
          canInsert={canInsert}
          onInsert={onInsert}
          onSaveSnippet={(clip) => {
            setSnippetError("");
            setSnippet({
              title: clip.title,
              content: clip.content,
              source: clip.source,
            });
          }}
          onRemove={(id) =>
            setClippings((previous) =>
              previous.filter((item) => item.id !== id),
            )
          }
        />
      )}
      <div className="reference-browser" hidden={!!reference || showClippings}>
        {(category === "home" || category === "library") && (
          <>
            {category === "home" && (
              <>
                <label className="reference-search">
                  <Search size={18} />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Find a reference…"
                    aria-label="Search references"
                  />
                </label>
                <ChoiceGrid className="reference-categories">
                  {(
                    [
                      [
                        Globe,
                        "Browse skills",
                        "Marketplace",
                        () => {
                          setShowMarketplace(true);
                          setCategory("skills");
                        },
                      ],
                      [
                        FilePenLine,
                        "Write an idea",
                        "Scratchpad",
                        () =>
                          setReference({
                            title: "Scratchpad",
                            content: scratchpad,
                            custom: true,
                          }),
                      ],
                      [
                        Library,
                        "Library",
                        "Blueprints & snippets",
                        () => setCategory("library"),
                      ],
                      [
                        FolderOpen,
                        "Open file",
                        "Local file or URL",
                        () => setFileChoice(true),
                      ],
                    ] as const
                  ).map(([Icon, title, description, action]) => (
                    <button key={title} onClick={action}>
                      <Icon size={23} />
                      <span>
                        <strong>{title}</strong>
                        <small>{description}</small>
                      </span>
                    </button>
                  ))}
                </ChoiceGrid>
              </>
            )}
            {showSamples && category === "home" && (
              <details className="reference-group" open>
                <summary>
                  <ChevronDown size={16} />
                  <strong>Sample resources</strong>
                  <button
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onHideSamples();
                    }}
                  >
                    Hide
                  </button>
                </summary>
                <div className="reference-list">
                  {sampleResources
                    .filter((item) =>
                      item.title.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((item, index) => (
                      <div
                        className="reference-row sample-reference"
                        key={item.title}
                      >
                        {resourceHandle(
                          item.title,
                          async () => ({
                            title: item.title,
                            content: item.content,
                          }),
                          item.kind === "snippet",
                        )}
                        {index === 0 && showDragHint && canInsert && (
                          <div className="onboarding-drag-hint" role="note">
                            <strong>Make it yours</strong>
                            <p>
                              Drag this content into your document and drop it
                              onto a highlighted insertion point.
                            </p>
                            <button onClick={onDragHintDismiss}>Dismiss</button>
                          </div>
                        )}
                        <span
                          className={`resource-icon ${item.kind === "snippet" ? "snippet" : "skill"}`}
                        >
                          <CodeXml size={19} />
                        </span>
                        <button
                          className="reference-row-open"
                          onClick={() =>
                            setReference({
                              title: item.title,
                              content: item.content,
                            })
                          }
                        >
                          <span>
                            <strong>{item.title}</strong>
                            <small>Sample {item.kind}</small>
                          </span>
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    ))}
                </div>
              </details>
            )}
            <details className="reference-group" id="reference-library" open>
              <summary hidden={category === "library"}>
                <ChevronDown size={16} />
                <strong>Library</strong>
                <span>{entries.length}</span>
                {entries.filter((entry) =>
                  entry.name.toLowerCase().includes(query.toLowerCase()),
                ).length > 5 && (
                  <button
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setCategory("library");
                    }}
                  >
                    View all <ArrowRight size={15} />
                  </button>
                )}
              </summary>
              <div className="reference-list">
                {entries
                  .filter(
                    (entry) =>
                      category === "library" ||
                      entry.name.toLowerCase().includes(query.toLowerCase()),
                  )
                  .slice(0, category === "library" ? undefined : 5)
                  .map((entry) => {
                    const read = async () => {
                      const document = await library.read(entry.id);
                      return {
                        title: entry.name,
                        content: readDraft(document).text,
                        url: document.source?.url,
                        path: document.source?.path || document.path,
                        revision: document.source?.revision,
                      };
                    };
                    const Icon = entry.kind === "snippet" ? CodeXml : Library;
                    return (
                      <div className="reference-row" key={entry.id}>
                        {resourceHandle(
                          entry.name,
                          read,
                          entry.kind === "snippet",
                        )}
                        <span
                          className={`resource-icon ${entry.kind === "snippet" ? "snippet" : "blueprint"}`}
                        >
                          <Icon size={19} />
                        </span>
                        <button
                          className="reference-row-open"
                          onClick={() =>
                            void read()
                              .then(setReference)
                              .catch((reason) => setError(String(reason)))
                          }
                        >
                          <span>
                            <strong>{entry.name}</strong>
                            <small>
                              {entry.kind === "snippet"
                                ? "Snippet"
                                : "Blueprint"}
                            </small>
                          </span>
                          {tokenFor(
                            `library:${entry.id}`,
                            activeLibrary?.id === entry.id
                              ? activeLibrary?.content
                              : undefined,
                          )}
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    );
                  })}
                {!entries.length && <p>No library items yet.</p>}
              </div>
            </details>
            {category === "home" && (
              <details className="reference-group" open>
                <summary>
                  <ChevronDown size={16} />
                  <strong>Recent files</strong>
                  <span>{recents.length + remoteRecents.length}</span>
                </summary>
                <div className="reference-list">
                  {[
                    ...recents.map((path) => ({
                      title: path.split(/[\\/]/).pop() || path,
                      path,
                    })),
                    ...remoteRecents,
                  ]
                    .filter((item) =>
                      `${item.title} ${item.path || ""} ${"url" in item ? item.url || "" : ""}`
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )
                    .map((item) => {
                      const remote = "url" in item && item.url;
                      const read = async (): Promise<ReferenceDocument> =>
                        remote
                          ? (item as ReferenceDocument)
                          : {
                              ...item,
                              content: await library.readFile(item.path!),
                            };
                      return (
                        <div
                          className="reference-row"
                          key={
                            remote
                              ? `${remote}:${item.path || ""}:${"revision" in item ? item.revision || "" : ""}`
                              : item.path
                          }
                        >
                          {resourceHandle(item.title, read)}
                          <span
                            className={`resource-icon ${remote ? "remote" : "file"}`}
                          >
                            {remote ? (
                              <Link size={19} />
                            ) : (
                              <FileText size={19} />
                            )}
                          </span>
                          <button
                            className="reference-row-open"
                            onClick={() =>
                              void read()
                                .then(setReference)
                                .catch((reason) => setError(String(reason)))
                            }
                          >
                            <span>
                              <strong>{item.title}</strong>
                              <PathLabel
                                path={remote || item.path || ""}
                                name={item.title}
                                remote={!!remote}
                              />
                            </span>
                            {tokenFor(
                              `remote:${remote}:${item.path || ""}:${"revision" in item ? item.revision || "" : ""}`,
                              remote && "content" in item
                                ? item.content
                                : undefined,
                            )}
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      );
                    })}
                  {!recents.length && !remoteRecents.length && (
                    <p>No recent files yet.</p>
                  )}
                </div>
              </details>
            )}
          </>
        )}
        {showMarketplace && (
          <SkillsBrowser
            active={!reference && category === "skills"}
            onOpen={(skill, document) =>
              setReference({
                title: skill.title,
                content: document.content,
                url: document.source_repo || document.url,
                revision: document.revision || undefined,
              })
            }
          />
        )}
      </div>
      {reference && !showClippings && (
        <div
          className={`reference-document${reference.custom ? " scratchpad" : ""}`}
        >
          {raw || reference.custom ? (
            <>
              {reference.custom && (
                <p className="scratchpad-description">
                  Write an idea, paste instructions or describe what you want to
                  incorporate into your document.
                </p>
              )}
              <div className="reference-raw">
                <textarea
                  ref={textarea}
                  value={reference.content}
                  readOnly={!reference.custom}
                  placeholder={
                    reference.custom
                      ? "Paste content, write ideas, or describe requirements…"
                      : undefined
                  }
                  onChange={(event) => {
                    if (reference.custom) {
                      setScratchpad(event.target.value);
                      setReference({
                        ...reference,
                        content: event.target.value,
                      });
                    }
                  }}
                  aria-label={
                    reference.custom
                      ? "Scratchpad"
                      : "Reference Markdown source"
                  }
                  onMouseUp={(event) =>
                    selectContent({ x: event.clientX, y: event.clientY })
                  }
                  onKeyUp={() => selectContent()}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    selectContent({ x: event.clientX, y: event.clientY });
                  }}
                />
                {selected && (
                  <div
                    className="selection-toolbar"
                    style={{
                      left: selectionPosition.x,
                      top: selectionPosition.y,
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    {actions(
                      selected.content,
                      selectionTitle(
                        reference.content,
                        reference.title,
                        parts,
                        selected.start,
                      ),
                      selected.start,
                      selected.end,
                    )}
                  </div>
                )}
              </div>
              {reference.custom && (
                <>
                  <div className="scratchpad-stats">
                    <span>
                      {customStats.words} words · ~{customStats.tokens} tokens
                    </span>
                    <div className="scratchpad-tools">
                      <button
                        className="icon-action"
                        title="Save as snippet"
                        aria-label="Save as snippet"
                        disabled={!reference.content.trim()}
                        onClick={() =>
                          prepareSnippet(
                            reference.content,
                            reference.title,
                            0,
                            reference.content.length,
                          )
                        }
                      >
                        <BookmarkPlus size={16} />
                      </button>
                      <button
                        className="icon-action"
                        title="Copy Markdown"
                        aria-label="Copy Markdown"
                        disabled={!reference.content.trim()}
                        onClick={() =>
                          void writeText(reference.content).catch((reason) =>
                            setError(String(reason)),
                          )
                        }
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        className="icon-action"
                        title="Clear scratchpad"
                        aria-label="Clear scratchpad"
                        disabled={!reference.content}
                        onClick={() => {
                          setScratchpad("");
                          setReference({ ...reference, content: "" });
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="scratchpad-actions">
                    <button
                      disabled={!canInsert || !reference.content.trim()}
                      onClick={() => onInsert(reference.content)}
                    >
                      <ArrowLeftToLine size={17} /> Insert manually
                    </button>
                    <span
                      title={
                        providerStatus === "loading"
                          ? "Checking AI providers…"
                          : providerStatus === "error"
                            ? "Unable to load AI providers."
                            : providerStatus === "unavailable"
                              ? "Configure an AI provider with a model in Settings to merge."
                              : !canInsert
                                ? "Open an editable destination document to merge."
                                : !reference.content.trim()
                                  ? "Write something to merge."
                                  : "Merge with AI"
                      }
                    >
                      <button
                        className="primary"
                        disabled={
                          !canInsert ||
                          !reference.content.trim() ||
                          providerStatus !== "available"
                        }
                        onClick={() =>
                          onMerge({ ...reference, selected: false })
                        }
                      >
                        <GitMerge size={17} /> Merge with AI
                      </button>
                    </span>
                    <p>
                      <FileText size={14} />{" "}
                      {canInsert && destination
                        ? `Destination: ${destination}`
                        : "No editable destination"}
                    </p>
                  </div>
                </>
              )}
            </>
          ) : (
            <div
              className="reference-rendered"
              onMouseUp={() => {
                if (window.getSelection()?.toString())
                  setError(
                    "For exact Markdown selection, switch to source view.",
                  );
              }}
            >
              {parts.map((part, index) => {
                const start = part.position?.start.offset,
                  end = part.position?.end.offset;
                if (start === undefined || end === undefined) return null;
                const extractionEnd =
                  sectionEnd(parts, index, reference.content.length) ?? end;
                const title =
                  part.type === "heading"
                    ? reference.content
                        .slice(start, end)
                        .replace(/^#+\s*/, "")
                        .trim()
                    : reference.title;
                const content = reference.content.slice(start, extractionEnd);
                return (
                  <div className="reference-block" key={`${start}-${end}`}>
                    <button
                      className="reference-drag-handle icon-action"
                      title="Drag to insert into destination"
                      aria-label="Drag or select to insert into destination"
                      disabled={!canInsert}
                      onPointerDown={(event) => {
                        if (event.button !== 0) return;
                        suppressDragClick.current = false;
                        drag.current = {
                          x: event.clientX,
                          y: event.clientY,
                          started: false,
                          target: undefined,
                        };
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={(event) => {
                        const state = drag.current;
                        if (!state) return;
                        if (
                          !state.started &&
                          Math.hypot(
                            event.clientX - state.x,
                            event.clientY - state.y,
                          ) >= 5
                        ) {
                          state.started = true;
                          suppressDragClick.current = true;
                          onInsert(content);
                        }
                        if (state.started) {
                          dragTarget(event.clientX, event.clientY);
                          setDragPreview({
                            x: event.clientX,
                            y: event.clientY,
                            title:
                              part.type === "heading"
                                ? title
                                : content.trim().split("\n")[0] ||
                                  reference.title,
                          });
                        }
                      }}
                      onPointerUp={(event) => {
                        const state = drag.current;
                        if (!state) return;
                        if (state.started) {
                          dragTarget(event.clientX, event.clientY);
                          state.target?.insert();
                          state.target?.element.classList.remove("drag-over");
                          onCancelInsert();
                        }
                        setDragPreview(undefined);
                        drag.current = null;
                      }}
                      onPointerCancel={() => {
                        drag.current?.target?.element.classList.remove(
                          "drag-over",
                        );
                        if (drag.current?.started) onCancelInsert();
                        setDragPreview(undefined);
                        drag.current = null;
                      }}
                      onClick={() => {
                        if (suppressDragClick.current) {
                          suppressDragClick.current = false;
                          return;
                        }
                        onInsert(content);
                      }}
                    >
                      <GripVertical size={16} />
                    </button>
                    <RenderedMarkdown
                      content={reference.content.slice(start, end)}
                    />
                    {actions(content, title, start, extractionEnd)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {dragPreview &&
        createPortal(
          <div
            className="reference-drag-preview"
            aria-hidden="true"
            style={{ left: dragPreview.x + 14, top: dragPreview.y + 14 }}
          >
            <GripVertical size={16} />
            <span>{dragPreview.title}</span>
          </div>,
          document.body,
        )}
      {fileChoice && (
        <dialog
          ref={fileChoiceDialog}
          aria-labelledby="reference-file-choice-heading"
          onCancel={() => setFileChoice(false)}
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (
              event.target === event.currentTarget &&
              (event.clientX < bounds.left ||
                event.clientX > bounds.right ||
                event.clientY < bounds.top ||
                event.clientY > bounds.bottom)
            )
              setFileChoice(false);
          }}
        >
          <h2 id="reference-file-choice-heading">Open file</h2>
          <div className="reference-file-options">
            <button
              autoFocus
              onClick={() => {
                setFileChoice(false);
                void open({
                  multiple: false,
                  directory: false,
                  filters: [{ name: "Markdown", extensions: ["md"] }],
                })
                  .then((path) => {
                    if (path) void readFile(path);
                  })
                  .catch((reason) => setError(String(reason)));
              }}
            >
              <FolderOpen size={18} /> Local file…
            </button>
            <button
              onClick={() => {
                setFileChoice(false);
                setSourceDialog(true);
              }}
            >
              <Link size={18} /> Remote URL…
            </button>
          </div>
          <div className="actions">
            <button onClick={() => setFileChoice(false)}>Cancel</button>
          </div>
        </dialog>
      )}
      {sourceDialog && (
        <SourcePreview
          onClose={() => setSourceDialog(false)}
          onOpen={(source) => {
            const document = {
              title: source.path.split("/").pop() || source.path,
              content: source.content,
              url: source.source_url,
              path: source.path,
              revision: source.revision,
            };
            setReference(document);
            const next = [
              document,
              ...remoteRecents.filter(
                (item) =>
                  item.url !== document.url ||
                  item.path !== document.path ||
                  item.revision !== document.revision,
              ),
            ].slice(0, 30);
            setRemoteRecents(next);
            try {
              localStorage.setItem(
                "agents-director.reference-remotes.v1",
                JSON.stringify(next),
              );
            } catch {
              /* Recent files are optional. */
            }
            setSourceDialog(false);
          }}
        />
      )}
      {snippet && (
        <dialog ref={snippetDialog} onCancel={() => setSnippet(undefined)}>
          <h2>Save as snippet</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void library
                .create(
                  snippet.title,
                  snippet.content,
                  "snippet",
                  snippet.source,
                )
                .then(() => {
                  setSnippet(undefined);
                  onCreated();
                })
                .catch((reason) => setSnippetError(String(reason)));
            }}
          >
            {snippetError && <p role="alert">{snippetError}</p>}
            <label>
              Title
              <input
                autoFocus
                value={snippet.title}
                onChange={(event) =>
                  setSnippet({ ...snippet, title: event.target.value })
                }
                required
              />
            </label>
            <label>
              Markdown
              <textarea
                className="snippet-content"
                value={snippet.content}
                onChange={(event) =>
                  setSnippet({ ...snippet, content: event.target.value })
                }
              />
            </label>
            <div className="actions">
              <button type="button" onClick={() => setSnippet(undefined)}>
                Cancel
              </button>
              <button className="primary">Save snippet</button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
