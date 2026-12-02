import { invoke } from "@tauri-apps/api/core";
import {
  Checklist,
  Shortcuts,
  Welcome,
  sampleBlueprint,
  type Task,
} from "./onboarding/Onboarding";
import { usePreferences, preferences } from "./settings/preferences";
import { About } from "./settings/About";
import { PathLabel } from "./shared/PathLabel";
import { copyFilePath } from "./shared/fileActions";
import { samePath } from "./shared/samePath";
import { usePointerDrag } from "./shared/usePointerDrag";
import { TabBar } from "./documents/TabBar";
import type {
  AIActionRequest,
  PromptFocusRequest,
  ReviewActions,
} from "./ai/types";
import { upsertTab, closeTabSelection, type Tab } from "./documents/tabs";
import { useLibrarySession } from "./documents/useLibrarySession";
import type { LibrarySession as OpenDocument } from "./documents/reconciliation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Blocks,
  BookOpen,
  CodeXml,
  Copy,
  ExternalLink,
  FileText,
  FlaskConical,
  FolderOpen,
  FolderSearch,
  GitBranch,
  Globe,
  Library,
  PanelRight,
  PanelRightOpen,
  PanelsTopLeft,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { listen } from "@tauri-apps/api/event";
import { ask, open as openDialog } from "@tauri-apps/plugin-dialog";
import { CreateTemplate } from "./documents/CreateTemplate";
import { DocumentEditor } from "./editor/DocumentEditor";
import { DocumentToolbar, macTitlebar } from "./editor/DocumentToolbar";
import { RenameTemplate } from "./documents/RenameTemplate";
import { TemplateMenu } from "./shared/TemplateMenu";
import { ConflictDiff } from "./documents/ConflictDiff";
import { LiveFiles, type LiveFilesHandle } from "./documents/LiveFiles";
import { SourcePreview } from "./discovery/SourcePreview";
import { SkillsBrowser } from "./discovery/SkillsBrowser";
import { ExportDialog } from "./documents/ExportDialog";
import { CreateChoice } from "./documents/CreateChoice";
import { QuickOpen } from "./documents/QuickOpen";
import { Playground } from "./playground/Playground";
import { savedDraft } from "./documents/liveDrafts";
import {
  ReferencePane,
  type Clipping,
  type ReferenceDocument,
} from "./composition/ReferencePane";
import { AISettings } from "./ai/AISettings";
import {
  desktop,
  library,
  readDraft,
  removeDraft,
  storeDraft,
  type Document,
  type Entry,
  type Kind,
} from "./library";

export function App() {
  const startDrag = usePointerDrag();
  const prefs = usePreferences();
  const [onboarding, setOnboarding] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("agents-director.onboarding.v1") || "{}",
      ) as {
        welcome?: boolean;
        dismissed?: boolean;
        completed?: Task[];
        sampleId?: number;
        dragHint?: boolean;
        hideSamples?: boolean;
      };
    } catch {
      return {};
    }
  });
  const [welcome, setWelcome] = useState(false);
  const [about, setAbout] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const completed = onboarding.completed || [];
  function updateOnboarding(update: Partial<typeof onboarding>) {
    setOnboarding((previous) => {
      const next = { ...previous, ...update };
      try {
        localStorage.setItem(
          "agents-director.onboarding.v1",
          JSON.stringify(next),
        );
      } catch {
        /* Continue for this session. */
      }
      return next;
    });
  }
  function complete(task: Task) {
    setOnboarding((previous) => {
      if (previous.completed?.includes(task)) return previous;
      const next = {
        ...previous,
        completed: [...(previous.completed || []), task],
      };
      try {
        localStorage.setItem(
          "agents-director.onboarding.v1",
          JSON.stringify(next),
        );
      } catch {
        /* Continue for this session. */
      }
      return next;
    });
  }
  const [entries, setEntries] = useState<Entry[]>([]);
  const [quickOpen, setQuickOpen] = useState<"open" | "merge">();
  const reviewActive = useRef(false);
  const onReviewActive = useCallback((active: boolean) => {
    reviewActive.current = active;
  }, []);
  const [access, setAccess] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(
        localStorage.getItem("agents-director.quick-access.v1") || "[]",
      );
      return Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string")
        : [];
    } catch {
      return [];
    }
  });
  const [showFiles, setShowFiles] = useState(false);
  const [section, setSection] = useState<
    "files" | "blueprint" | "snippet" | "discover" | "playground"
  >("files");
  const [playgroundOpened, setPlaygroundOpened] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const [fileAliases, setFileAliases] = useState<Record<string, string>>(() => {
    try {
      const value: unknown = JSON.parse(
        localStorage.getItem("agents-director.file-aliases.v1") || "{}",
      );
      if (!value || typeof value !== "object" || Array.isArray(value))
        return {};
      return Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string" && !!entry[1],
        ),
      );
    } catch {
      return {};
    }
  });
  const [aliasPath, setAliasPath] = useState<string>();
  function updateFileAlias(path: string, alias?: string) {
    const next = { ...fileAliases };
    if (alias) next[path] = alias;
    else delete next[path];
    try {
      localStorage.setItem(
        "agents-director.file-aliases.v1",
        JSON.stringify(next),
      );
      setFileAliases(next);
    } catch (reason) {
      setScanError(`Cannot save file alias: ${String(reason)}`);
    }
  }

  const [scanResults, setScanResults] = useState<string[]>();
  const [scanError, setScanError] = useState("");
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = Number(localStorage.getItem("sidebar.width"));
    return stored >= 180 && stored <= 360 ? stored : 220;
  });
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [activeKey, setActiveKey] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const { open, setOpen } = useLibrarySession(setError);
  const [creating, setCreating] = useState<{
    kind: Kind;
    copy: boolean;
    content?: string;
  }>();
  const [showCreateChoice, setShowCreateChoice] = useState(false);
  const [editingTitle, setEditingTitle] = useState<number>();
  const [titleDraft, setTitleDraft] = useState("");
  const titleInput = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState<Entry>();
  const [showSources, setShowSources] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const [exportContent, setExportContent] = useState<string>();
  const [rendered, setRendered] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiFocusRequest, setAiFocusRequest] = useState<PromptFocusRequest>();
  const aiFocusId = useRef(0);
  const [aiActionRequest, setAiActionRequest] = useState<AIActionRequest>();
  const aiActionRequestRef = useRef<AIActionRequest | undefined>(undefined);
  const aiActionId = useRef(0);
  const [aiSettings, setAiSettings] = useState<"providers" | "prompts">();
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [reference, setReference] = useState<ReferenceDocument>();
  const [scratchpad, setScratchpad] = useState("");
  const [clippings, setClippings] = useState<Clipping[]>([]);
  const [aiMerge, setAiMerge] = useState<
    (ReferenceDocument & { selected: boolean }) | null
  >();
  const [aiSourceRewrite, setAiSourceRewrite] = useState<ReferenceDocument>();
  const [referenceWidth, setReferenceWidth] = useState(380);
  const [insertion, setInsertion] = useState<string>();
  const liveFiles = useRef<LiveFilesHandle>(null);
  const selection = useRef(0);
  const closingTabs = useRef(new Set<string>());
  const deletingItems = useRef(new Set<number>());
  const discardingConflict = useRef(false);
  const [menu, setMenu] = useState<{ entry: Entry; x: number; y: number }>();
  const [remoteMenu, setRemoteMenu] = useState<{
    tab: Extract<Tab, { type: "remote" | "skill" }>;
    x: number;
    y: number;
  }>();

  const handleAIActionHandled = useCallback((id: number) => {
    if (aiActionRequestRef.current?.id !== id) return;
    aiActionRequestRef.current = undefined;
    setAiActionRequest((request) => (request?.id === id ? undefined : request));
  }, []);

  const handleAIActionReady = useCallback((id: number) => {
    if (aiActionRequestRef.current?.id === id) setAiOpen(true);
  }, []);

  function clearAIAction() {
    const request = aiActionRequestRef.current;
    if (request) handleAIActionHandled(request.id);
  }

  function cancelFileActivation() {
    clearAIAction();
    liveFiles.current?.cancelLoad();
  }

  function activateFile(path: string) {
    if (aiActionRequestRef.current?.documentKey !== `file:${path}`)
      clearAIAction();
    selection.current++;
    liveFiles.current?.cancelLoad();
    liveFiles.current?.activate(path);
  }

  function requestFileAIAction(
    path: string,
    action: AIActionRequest["action"],
  ) {
    const request = {
      id: ++aiActionId.current,
      documentKey: `file:${path}`,
      action,
    };
    aiActionRequestRef.current = request;
    setAiActionRequest(request);
    setAiFocusRequest(undefined);
    setAiMerge(undefined);
    setAiSourceRewrite(undefined);
    setInsertion(undefined);
    activateFile(path);
  }

  function recordAccess(key: string) {
    setAccess((previous) => {
      const next = [key, ...previous.filter((item) => item !== key)].slice(
        0,
        100,
      );
      try {
        localStorage.setItem(
          "agents-director.quick-access.v1",
          JSON.stringify(next),
        );
      } catch {
        /* Recent ordering is optional. */
      }
      return next;
    });
  }

  function display(document: Document) {
    if (document.entry.kind !== "snippet") complete("blueprint");
    recordAccess(`library:${document.entry.id}`);
    clearAIAction();
    liveFiles.current?.cancelLoad();
    const draft = readDraft(document);
    setOpen((previous) => ({
      document,
      draft,
      generation: (previous?.generation ?? 0) + 1,
    }));
    setShowFiles(false);
    setSection(document.entry.kind === "snippet" ? "snippet" : "blueprint");
    const tab: Tab = {
      key: `library:${document.entry.id}`,
      title: document.entry.name,
      type: "library",
      id: document.entry.id,
      dirty: draft.base !== draft.text,
    };
    setTabs((previous) => upsertTab(previous, tab));
    setActiveKey(tab.key);
  }

  function openFileTab(path: string, dirty: boolean) {
    if (
      aiActionRequestRef.current &&
      aiActionRequestRef.current.documentKey !== `file:${path}`
    )
      cancelFileActivation();
    if (!path.startsWith("untitled:")) recordAccess(`file:${path}`);
    selection.current++;
    const tab: Tab = {
      key: `file:${path}`,
      title: path.startsWith("untitled:")
        ? "Untitled"
        : path.split(/[\\/]/).pop() || path,
      type: "file",
      path,
      dirty,
    };
    setTabs((previous) => upsertTab(previous, tab));
    setActiveKey(tab.key);
    setShowFiles(true);
    setSection("files");
  }

  function activateTab(tab: Tab) {
    setRendered(false);
    if (tab.type !== "file") cancelFileActivation();
    if (tab.type === "file") {
      activateFile(tab.path);
    } else if (tab.type === "skill" || tab.type === "remote") {
      selection.current++;
      setActiveKey(tab.key);
      setShowFiles(false);
      setSection("files");
    } else if (open?.document.entry.id === tab.id) {
      recordAccess(tab.key);
      selection.current++;
      setShowFiles(false);
      setActiveKey(tab.key);
      setSection(
        open.document.entry.kind === "snippet" ? "snippet" : "blueprint",
      );
    } else {
      const request = ++selection.current;
      void library
        .read(tab.id)
        .then((document) => {
          if (selection.current === request) display(document);
        })
        .catch((reason) => setError(String(reason)));
    }
  }

  async function closeTab(tab: Tab) {
    if (closingTabs.current.has(tab.key)) return;
    closingTabs.current.add(tab.key);
    try {
      if (tab.dirty) {
        const discard = desktop
          ? await ask(`Discard unsaved changes to "${tab.title}"?`, {
              title: "Unsaved changes",
              kind: "warning",
              okLabel: "Discard Changes",
              cancelLabel: "Cancel",
            })
          : window.confirm(`Discard unsaved changes to "${tab.title}"?`);
        if (!discard) return;
        if (tab.type === "file") liveFiles.current?.discardDraft(tab.path);
        if (tab.type === "library") {
          removeDraft(tab.id);
          setOpen((previous) =>
            previous?.document.entry.id === tab.id ? undefined : previous,
          );
        }
      }
    } catch (reason) {
      setError(
        `Cannot discard the draft. The tab remains open. ${String(reason)}`,
      );
      return;
    } finally {
      closingTabs.current.delete(tab.key);
    }
    if (aiActionRequestRef.current?.documentKey === tab.key)
      cancelFileActivation();
    if (tab.type === "file" && activeKey === tab.key)
      liveFiles.current?.cancelLoad();
    const { remaining, next } = closeTabSelection(tabs, tab.key);
    setTabs(remaining);
    if (activeKey !== tab.key) return;
    if (next) activateTab(next);
    else {
      setActiveKey(undefined);
      setShowFiles(false);
      setOpen(undefined);
    }
  }

  useEffect(() => {
    function quickOpenShortcut(event: KeyboardEvent) {
      if (section === "playground") return;
      if (
        !desktop ||
        (macTitlebar
          ? !event.metaKey || event.ctrlKey
          : !event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k"
      )
        return;
      if (
        quickOpen ||
        document.querySelector("dialog[open], [aria-modal='true']")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setQuickOpen("open");
    }
    window.addEventListener("keydown", quickOpenShortcut, true);
    return () => window.removeEventListener("keydown", quickOpenShortcut, true);
  }, [quickOpen, section]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (quickOpen) return;
      if (
        event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "BracketRight"
      ) {
        event.preventDefault();
        toggleReference();
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.altKey &&
        !event.shiftKey &&
        /^[1-5]$/.test(event.code.replace("Digit", ""))
      ) {
        const destination = (
          ["files", "blueprint", "snippet", "discover", "playground"] as const
        )[Number(event.code.slice(-1)) - 1];
        if (destination) {
          event.preventDefault();
          setSection(destination);
          if (destination === "discover") setShowSkills(true);
          if (destination === "playground") setPlaygroundOpened(true);
        }
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey)
        return;
      if (event.key.toLowerCase() === "l") {
        const tab = tabs.find((item) => item.key === activeKey);
        if (!desktop || !tab || (tab.type !== "file" && tab.type !== "library"))
          return;
        event.preventDefault();
        setSection(
          tab.type === "library" &&
            entries.find((entry) => entry.id === tab.id)?.kind === "snippet"
            ? "snippet"
            : tab.type === "library"
              ? "blueprint"
              : "files",
        );
        setAiFocusRequest({
          id: ++aiFocusId.current,
          documentKey: tab.key,
          custom: !aiOpen,
        });
        setAiOpen(true);
        setInsertion(undefined);
        return;
      }
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setShowCreateChoice(true);
        return;
      }
      if (event.key === "w") {
        const tab = tabs.find((item) => item.key === activeKey);
        if (tab) {
          event.preventDefault();
          closeTab(tab);
        }
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        const index =
          event.key === "9" ? tabs.length - 1 : Number(event.key) - 1;
        const tab = tabs[index];
        if (tab) {
          event.preventDefault();
          activateTab(tab);
        }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  useEffect(() => {
    setRendered(false);
  }, [activeKey]);
  useEffect(() => {
    setInsertion(undefined);
    setAiMerge(undefined);
    setAiSourceRewrite(undefined);
  }, [activeKey]);
  function toggleReference() {
    if (aiOpen) {
      setAiOpen(false);
      setReferenceOpen(true);
    } else {
      setReferenceOpen((previous) => !previous);
    }
    setInsertion(undefined);
  }

  function showReference() {
    setAiOpen(false);
    setReferenceOpen(true);
  }

  function toggleAI() {
    setAiOpen((previous) => !previous);
    setInsertion(undefined);
  }

  function chooseMergeReference() {
    setQuickOpen("merge");
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === ",") {
        event.preventDefault();
        setAiSettings("providers");
      }
    }
    window.addEventListener("keydown", shortcut);
    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (desktop)
      void listen<"providers" | "prompts">("open-ai-settings", (event) =>
        setAiSettings(event.payload),
      ).then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      });
    return () => {
      disposed = true;
      unlisten?.();
      window.removeEventListener("keydown", shortcut);
    };
  }, []);

  const reviewActions: ReviewActions = {
    insert(content) {
      showReference();
      setRendered(false);
      setInsertion(content);
    },
    collect(clipping) {
      setClippings((previous) => [...previous, clipping]);
    },
    snippetCreated() {
      void library
        .list()
        .then(setEntries)
        .catch((reason) => setError(String(reason)));
    },
  };

  async function loadLibraryReference(entry: Entry, destinationPath?: string) {
    const document = await library.read(entry.id);
    if (destinationPath && samePath(document.path, destinationPath))
      throw new Error("The destination cannot be its own reference.");
    const content =
      open?.document.entry.id === entry.id
        ? open.draft.text
        : readDraft(document).text;
    const reference = {
      title: entry.name,
      content,
      path: document.source?.path || document.path,
      url: document.source?.url,
      revision: document.source?.revision,
    };
    recordAccess(`library:${entry.id}`);
    return reference;
  }

  async function showLibraryReference(entry: Entry, destinationPath?: string) {
    setReference(await loadLibraryReference(entry, destinationPath));
    showReference();
  }

  function openLibraryReference(entry: Entry) {
    void showLibraryReference(entry).catch((reason) =>
      setError(String(reason)),
    );
  }

  async function loadFileReference(path: string, content?: string) {
    const text = content === undefined ? await library.readFile(path) : content;
    const reference = {
      title: path.split(/[\\/]/).pop() || path,
      content: text,
      path,
    };
    recordAccess(`file:${path}`);
    return reference;
  }

  async function showFileReference(path: string, content?: string) {
    setReference(await loadFileReference(path, content));
    showReference();
  }

  function openFileReference(path: string, content?: string) {
    void showFileReference(path, content).catch((reason) =>
      setError(String(reason)),
    );
  }

  function resizeReference(event: React.PointerEvent) {
    event.preventDefault();
    const start = event.clientX,
      width = referenceWidth;
    function move(pointer: PointerEvent) {
      setReferenceWidth(
        Math.max(260, Math.min(700, width + start - pointer.clientX)),
      );
    }
    startDrag(move);
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        desktop &&
        !navigator.platform.toLowerCase().includes("mac") &&
        event.ctrlKey &&
        event.shiftKey &&
        event.key.toLowerCase() === "l"
      ) {
        event.preventDefault();
        void library.openFolder().catch((reason) => setError(String(reason)));
        return;
      }
      if (
        event.shiftKey &&
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        event.key.toLowerCase() === "o"
      ) {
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
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  function load() {
    return perform(async () => {
      if (desktop && !onboarding.welcome) {
        try {
          if (await invoke<boolean>("first_launch")) setWelcome(true);
        } catch (reason) {
          setError(`Could not check first launch: ${String(reason)}`);
        }
      }
      const items = await library.list();
      setEntries(items);
      let saved:
        | {
            tabs: Tab[];
            activeKey?: string;
            referenceOpen?: boolean;
            aiOpen?: boolean;
          }
        | undefined;
      if (preferences().restoreWorkspace) {
        try {
          const raw = JSON.parse(
            localStorage.getItem("agents-director.workspace.v1") || "null",
          );
          if (raw && Array.isArray(raw.tabs)) {
            const tabs = raw.tabs.filter(
              (tab: Tab) =>
                tab &&
                typeof tab.key === "string" &&
                typeof tab.title === "string" &&
                ((tab.type === "library" &&
                  Number.isInteger(tab.id) &&
                  items.some((item) => item.id === tab.id)) ||
                  (tab.type === "file" && typeof tab.path === "string") ||
                  (tab.type === "remote" &&
                    tab.source &&
                    typeof tab.source === "object") ||
                  (tab.type === "skill" && tab.skill && tab.document)),
            );
            saved = {
              tabs,
              activeKey:
                typeof raw.activeKey === "string" ? raw.activeKey : undefined,
              referenceOpen: raw.referenceOpen === true,
              aiOpen: raw.aiOpen === true,
            };
          }
        } catch {
          /* Ignore invalid workspace state. */
        }
      }
      if (saved) {
        setTabs(saved.tabs);
        setReferenceOpen(!!saved.referenceOpen);
        setAiOpen(!!saved.aiOpen);
        const active =
          saved.tabs.find((tab) => tab.key === saved?.activeKey) ||
          saved.tabs[0];
        if (active) {
          setActiveKey(active.key);
          activateTab(active);
        }
      } else if (preferences().restoreWorkspace && items[0])
        display(await library.read(items[0].id));
      setWorkspaceReady(true);
    });
  }

  useEffect(() => {
    if (!workspaceReady || !prefs.restoreWorkspace) return;
    try {
      localStorage.setItem(
        "agents-director.workspace.v1",
        JSON.stringify({ tabs, activeKey, referenceOpen, aiOpen }),
      );
    } catch {
      /* Draft recovery remains separate. */
    }
  }, [
    workspaceReady,
    prefs.restoreWorkspace,
    tabs,
    activeKey,
    referenceOpen,
    aiOpen,
  ]);

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    void loadRef.current();
  }, []);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen("open-remote-file", () => setShowSources(true))
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      })
      .catch((reason) => setError(String(reason)));
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);
  async function openSample() {
    await perform(async () => {
      const items = await library.list();
      let sample = items.find((item) => item.id === onboarding.sampleId);
      if (!sample) {
        const created = await library.create(
          "Sample: My first AGENTS.md",
          sampleBlueprint,
          "blueprint",
        );
        sample = created.entry;
        updateOnboarding({
          sampleId: sample.id,
          hideSamples: false,
          welcome: true,
          dismissed: false,
        });
      } else
        updateOnboarding({
          welcome: true,
          dismissed: false,
          hideSamples: false,
        });
      setEntries(await library.list());
      display(await library.read(sample.id));
      setReference(undefined);
      showReference();
    });
  }

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen<string>("onboarding-menu", (event) => {
      if (event.payload === "show-onboarding") setWelcome(true);
      if (event.payload === "getting-started")
        updateOnboarding({ welcome: true, dismissed: false });
      if (event.payload === "sample-workspace") void openSample();
      if (event.payload === "keyboard-shortcuts") setShortcuts(true);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  });

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen("open-about", () => setAbout(true)).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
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

  async function save() {
    if (!open || !dirty || conflict || busy || !desktop) return;
    await perform(async () => {
      const { document, draft } = open;
      await library.save(document.entry.id, draft.base, draft.text);
      complete("save");
      const saved = { base: draft.text, text: draft.text };
      setOpen({
        ...open,
        document: { ...document, content: draft.text },
        draft: saved,
      });
      setTabs((previous) =>
        previous.map((tab) =>
          tab.key === `library:${document.entry.id}`
            ? { ...tab, dirty: false }
            : tab,
        ),
      );
      storeDraft(document.entry.id, saved);
    });
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        activeKey?.startsWith("library:") &&
        !showFiles &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "s"
      ) {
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
    setTabs((previous) =>
      previous.map((tab) =>
        tab.key === `library:${open.document.entry.id}`
          ? { ...tab, dirty: draft.base !== text }
          : tab,
      ),
    );
    try {
      storeDraft(open.document.entry.id, draft);
    } catch (reason) {
      setError(
        `Draft recovery unavailable. Save before closing. ${String(reason)}`,
      );
    }
  }

  function refresh() {
    if (open)
      void perform(async () =>
        display(await library.read(open.document.entry.id)),
      );
    else void load();
  }

  async function discardConflict(document: OpenDocument) {
    if (discardingConflict.current) return;
    discardingConflict.current = true;
    try {
      if (
        !(await ask(
          "Discard the unsaved draft and use the current file on disk?",
          {
            title: "Discard draft",
            kind: "warning",
            okLabel: "Discard Draft",
            cancelLabel: "Cancel",
          },
        ))
      )
        return;
      await perform(async () => {
        const latest = await library.read(document.document.entry.id);
        storeDraft(latest.entry.id, {
          base: latest.content,
          text: latest.content,
        });
        setTabs((previous) =>
          previous.map((tab) =>
            tab.key === `library:${latest.entry.id}`
              ? { ...tab, dirty: false }
              : tab,
          ),
        );
        display(latest);
      });
    } catch (reason) {
      setError(`Cannot confirm discarding the draft. ${String(reason)}`);
    } finally {
      discardingConflict.current = false;
    }
  }

  function fork(entry: Entry) {
    void perform(async () => {
      const document =
        open?.document.entry.id === entry.id
          ? open.document
          : await library.read(entry.id);
      const content =
        open?.document.entry.id === entry.id
          ? open.draft.text
          : readDraft(document).text;
      const created = await library.create(
        `${entry.name} copy`,
        content,
        entry.kind === "template" ? "blueprint" : entry.kind,
        document.source || undefined,
      );
      setEntries(await library.list());
      display(created);
    });
  }

  async function remove(entry: Entry) {
    if (deletingItems.current.has(entry.id)) return;
    deletingItems.current.add(entry.id);
    try {
      const confirmed = await ask(
        `Delete "${entry.name}" and its saved content and draft?`,
        {
          title: "Delete document",
          kind: "warning",
          okLabel: "Delete",
          cancelLabel: "Cancel",
        },
      );
      if (!confirmed) return;
      selection.current++;
      await perform(async () => {
        await library.delete(entry.id);
        removeDraft(entry.id);
        const remaining = await library.list();
        setEntries(remaining);
        setTabs((previous) =>
          previous.filter((tab) => tab.key !== `library:${entry.id}`),
        );
        if (activeKey === `library:${entry.id}`) {
          setOpen(undefined);
          if (remaining[0]) display(await library.read(remaining[0].id));
          else {
            setActiveKey(undefined);
            setShowFiles(false);
          }
        } else if (open?.document.entry.id === entry.id) {
          setOpen(undefined);
        }
      });
    } catch (reason) {
      setError(
        `Cannot confirm deletion. The document was not deleted. ${String(reason)}`,
      );
    } finally {
      deletingItems.current.delete(entry.id);
    }
  }

  function copyPath(entry: Entry) {
    void perform(async () => {
      const path =
        open?.document.entry.id === entry.id
          ? open.document.path
          : (await library.read(entry.id)).path;
      await copyFilePath(path);
    });
  }

  function resizeSidebar(event: React.PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    let next = sidebarWidth;
    function move(pointer: PointerEvent) {
      next = Math.max(
        180,
        Math.min(360, sidebarWidth + pointer.clientX - startX),
      );
      setSidebarWidth(next);
    }
    startDrag(move, () => {
      try {
        localStorage.setItem("sidebar.width", String(next));
      } catch {
        /* Keep the current session usable. */
      }
    });
  }

  async function scanDirectory() {
    try {
      setScanError("");
      const path = await openDialog({ directory: true, multiple: false });
      if (path) setScanResults(await library.scanInstructions(path));
    } catch (reason) {
      setScanError(`Directory scan failed: ${String(reason)}`);
    }
  }

  return (
    <div
      className={macTitlebar ? "shell mac-overlay" : "shell"}
      style={{
        gridTemplateColumns: `48px ${section === "discover" ? 0 : sidebarWidth}px minmax(0, 1fr)`,
      }}
      aria-busy={busy}
      inert={busy}
    >
      {macTitlebar && <div id="native-toolbar" data-tauri-drag-region />}
      <div className="rail" aria-label="Navigation">
        {(
          [
            ["files", FileText, "Files"],
            ["blueprint", Library, "Blueprints"],
            ["snippet", Blocks, "Snippets"],
            ["discover", Globe, "Discover"],
            ["playground", FlaskConical, "Playground"],
          ] as const
        ).map(([id, Icon, label], index) => (
          <button
            key={id}
            className={section === id ? "selected" : ""}
            aria-label={`${label} (⌥⌘${index + 1})`}
            title={`${label} (⌥⌘${index + 1})`}
            onClick={() => {
              setSection(id);
              if (id === "discover") setShowSkills(true);
              if (id === "playground") setPlaygroundOpened(true);
            }}
          >
            <Icon size={19} aria-hidden="true" />
          </button>
        ))}
      </div>
      <aside
        style={{
          display:
            section === "discover" || section === "playground"
              ? "none"
              : undefined,
        }}
      >
        {section === "files" && (
          <div>
            <div className="section-title">
              <h2>Files</h2>
              <span>
                <button
                  className="icon-action"
                  aria-label="Open file (⌘O)"
                  title="Open file (⌘O)"
                  onClick={() => liveFiles.current?.openFile()}
                >
                  <FolderOpen size={16} />
                </button>
                <button
                  className="icon-action"
                  aria-label="Scan directory"
                  title="Scan directory for instructions"
                  onClick={() => void scanDirectory()}
                >
                  <FolderSearch size={16} />
                </button>
                <button
                  className="icon-action"
                  aria-label="Open remote document (⇧⌥O)"
                  title="Open remote document (⇧⌥O)"
                  onClick={() => setShowSources(true)}
                >
                  <Globe size={16} />
                </button>
              </span>
            </div>
            {scanError && <p role="alert">{scanError}</p>}
            {scanResults && (
              <>
                <div className="scan-heading">
                  Scanned files{" "}
                  <button
                    className="icon-action"
                    title="Clear scan results"
                    aria-label="Clear scan results"
                    onClick={() => setScanResults(undefined)}
                  >
                    <X size={14} />
                  </button>
                </div>
                <nav aria-label="Scanned files">
                  {scanResults.map((path) => (
                    <button
                      key={path}
                      title={path}
                      aria-current={
                        activeKey === `file:${path}` ? "page" : undefined
                      }
                      onContextMenu={(event) => {
                        event.preventDefault();
                        liveFiles.current?.openContextMenu(
                          path,
                          event.clientX,
                          event.clientY,
                          true,
                          "scan",
                        );
                      }}
                      onClick={() => activateFile(path)}
                    >
                      <span className="resource-icon file">
                        <FileText size={17} />
                      </span>
                      <span className="sidebar-resource-text">
                        <strong>
                          {fileAliases[path] || path.split(/[\\/]/).pop()}
                        </strong>
                        <PathLabel
                          path={path}
                          name={path.split(/[\\/]/).pop() || path}
                        />
                      </span>
                    </button>
                  ))}
                  {!scanResults.length && <p>No instruction files found.</p>}
                </nav>
              </>
            )}
            <nav aria-label="Recent files">
              {recents.map((path) => (
                <button
                  key={path}
                  title={path}
                  aria-current={
                    activeKey === `file:${path}` ? "page" : undefined
                  }
                  onContextMenu={(event) => {
                    event.preventDefault();
                    liveFiles.current?.openContextMenu(
                      path,
                      event.clientX,
                      event.clientY,
                      true,
                      "recent",
                    );
                  }}
                  onClick={() => activateFile(path)}
                >
                  <span className="resource-icon file">
                    <FileText size={17} />
                  </span>
                  <span className="sidebar-resource-text">
                    <strong>
                      {fileAliases[path] || path.split(/[\\/]/).pop()}
                    </strong>
                    <PathLabel
                      path={path}
                      name={path.split(/[\\/]/).pop() || path}
                    />
                  </span>
                </button>
              ))}
            </nav>
            {!recents.length && (
              <div className="sidebar-empty">
                <FileText size={22} />
                <strong>No recent files</strong>
                <span>Files you open will appear here.</span>
                <button onClick={() => liveFiles.current?.openFile()}>
                  Open file
                </button>
              </div>
            )}
          </div>
        )}
        {(["blueprint", "snippet"] as const)
          .filter((kind) => section === kind)
          .map((kind) => (
            <div key={kind}>
              <div className="section-title">
                <h2>{kind === "blueprint" ? "Blueprints" : "Snippets"}</h2>
                {desktop && (
                  <button
                    className="icon-action"
                    aria-label={`New ${kind}`}
                    title={`New ${kind}`}
                    onClick={() => createUntitled(kind)}
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>
              <nav aria-label={kind}>
                {entries
                  .filter(
                    (entry) =>
                      entry.kind === kind ||
                      (kind === "blueprint" && entry.kind === "template"),
                  )
                  .map((entry) => (
                    <button
                      key={entry.id}
                      aria-current={
                        activeKey === `library:${entry.id}` ? "page" : undefined
                      }
                      onContextMenu={(event) => {
                        if (!desktop) return;
                        event.preventDefault();
                        setMenu({
                          entry,
                          x: event.clientX,
                          y: event.clientY,
                        });
                      }}
                      onDoubleClick={() => {
                        if (desktop) {
                          selection.current++;
                          setRenaming(entry);
                        }
                      }}
                      onClick={() => {
                        cancelFileActivation();
                        if (open?.document.entry.id === entry.id) {
                          selection.current++;
                          setShowFiles(false);
                          setActiveKey(`library:${entry.id}`);
                          return;
                        }
                        const request = ++selection.current;
                        void library
                          .read(entry.id)
                          .then((document) => {
                            if (selection.current === request)
                              display(document);
                          })
                          .catch((reason) => {
                            if (selection.current === request)
                              setError(String(reason));
                          });
                      }}
                    >
                      <span className={`resource-icon ${kind}`}>
                        {kind === "snippet" ? (
                          <CodeXml size={17} />
                        ) : (
                          <Library size={17} />
                        )}
                      </span>
                      <span className="sidebar-resource-text">
                        {entry.name}
                      </span>
                    </button>
                  ))}
              </nav>
              {!entries.some(
                (entry) =>
                  entry.kind === kind ||
                  (kind === "blueprint" && entry.kind === "template"),
              ) && (
                <div className="sidebar-empty">
                  {kind === "blueprint" ? (
                    <Library size={22} />
                  ) : (
                    <Blocks size={22} />
                  )}
                  <strong>No {kind}s</strong>
                  <button onClick={() => createUntitled(kind)}>
                    Create {kind}
                  </button>
                </div>
              )}
            </div>
          ))}
        <div
          className="sidebar-resize"
          role="separator"
          aria-label="Resize sidebar"
          onPointerDown={resizeSidebar}
        />
      </aside>
      {playgroundOpened && (
        <Playground
          entries={entries}
          recents={recents}
          access={access}
          active={section === "playground"}
          onSettings={() => setAiSettings("providers")}
          settingsRevision={settingsRevision}
          onCreated={() => {
            void library
              .list()
              .then(setEntries)
              .catch((reason) => setError(String(reason)));
          }}
        />
      )}
      <div
        className="workspace"
        style={{
          gridColumn: 3,
          display: section === "playground" ? "none" : undefined,
        }}
      >
        <TabBar
          tabs={tabs.map((tab) =>
            tab.type === "file" && fileAliases[tab.path]
              ? { ...tab, title: fileAliases[tab.path] ?? tab.title }
              : tab,
          )}
          activeKey={activeKey}
          onCreate={() => setShowCreateChoice(true)}
          onActivate={activateTab}
          onClose={(tab) => void closeTab(tab)}
          onContextMenu={(tab, x, y) => {
            if (tab.type === "library") {
              const entry = entries.find((item) => item.id === tab.id);
              if (entry) setMenu({ entry, x, y });
            } else if (tab.type === "file") {
              liveFiles.current?.openContextMenu(tab.path, x, y);
            } else {
              setRemoteMenu({ tab, x, y });
            }
          }}
        />
        <div className="workspace-content">
          {!showFiles &&
            (activeKey?.startsWith("skill:") ||
              activeKey?.startsWith("remote:")) &&
            (() => {
              const tab = tabs.find((item) => item.key === activeKey);
              if (!tab || (tab.type !== "skill" && tab.type !== "remote"))
                return null;
              const content =
                tab.type === "skill"
                  ? tab.document.content
                  : tab.source.content;
              const location =
                tab.type === "skill"
                  ? tab.document.source_repo || tab.document.url
                  : `${tab.source.repository}/blob/${tab.source.revision}/${tab.source.path}`;
              const revision =
                tab.type === "skill"
                  ? tab.document.revision
                  : tab.source.revision;
              return (
                <main hidden={section === "discover"}>
                  <DocumentToolbar visible={section !== "discover"}>
                    <div>
                      <h1
                        title={`${location}${revision ? ` · ${revision}` : ""}`}
                      >
                        {tab.title}{" "}
                        <small className="source-caption">
                          {revision ? revision.slice(0, 8) : "Remote"}
                        </small>
                      </h1>
                    </div>
                    <div className="actions">
                      <button
                        className="icon-action"
                        title="Toggle inspector (⌘I)"
                        aria-label="Toggle inspector (⌘I)"
                        onClick={() =>
                          window.dispatchEvent(new Event("toggle-inspector"))
                        }
                      >
                        <PanelRight size={18} />
                      </button>
                    </div>
                  </DocumentToolbar>
                  <DocumentEditor
                    key={tab.key}
                    content={content}
                    base={content}
                    readOnly
                    onEdit={() => {}}
                    rendered={rendered}
                    setRendered={setRendered}
                    status="Read-only"
                    frontmatter={tab.type === "skill"}
                    onExport={() => setExportContent(content)}
                    onFork={() =>
                      void perform(async () => {
                        const document = await library.create(
                          `${tab.title} copy`,
                          content,
                          "blueprint",
                        );
                        setEntries(await library.list());
                        display(document);
                      })
                    }
                  />
                </main>
              );
            })()}
          {!showFiles &&
            !activeKey?.startsWith("skill:") &&
            !activeKey?.startsWith("remote:") && (
              <main hidden={section === "discover"}>
                {error && (
                  <div className="notice" role="alert">
                    {error} <button onClick={refresh}>Reload from disk</button>
                  </div>
                )}
                {conflict && (
                  <div className="notice" role="alert">
                    The file changed while this draft was open. Create a copy of
                    the current text to keep it separately.
                    <ConflictDiff
                      base={open.draft.base}
                      disk={open.document.content}
                      draft={open.draft.text}
                    />
                    <button
                      onClick={() =>
                        setCreating({
                          kind:
                            open.document.entry.kind === "template"
                              ? "blueprint"
                              : open.document.entry.kind,
                          copy: true,
                        })
                      }
                    >
                      Create a copy
                    </button>
                    <button onClick={() => void discardConflict(open)}>
                      Discard draft and use disk version
                    </button>
                  </div>
                )}
                {open ? (
                  <>
                    <DocumentToolbar visible={section !== "discover"}>
                      <div>
                        {editingTitle === open.document.entry.id ? (
                          <input
                            ref={titleInput}
                            className="title-input"
                            autoFocus
                            value={titleDraft}
                            onChange={(event) =>
                              setTitleDraft(event.target.value)
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Escape")
                                setEditingTitle(undefined);
                              if (event.key === "Enter")
                                event.currentTarget.blur();
                            }}
                            onBlur={() => {
                              const id = open.document.entry.id;
                              setEditingTitle(undefined);
                              if (
                                titleDraft.trim() &&
                                titleDraft.trim() !== open.document.entry.name
                              )
                                void perform(async () => {
                                  const entry = await library.rename(
                                    id,
                                    titleDraft,
                                  );
                                  setEntries((previous) =>
                                    previous.map((item) =>
                                      item.id === id ? entry : item,
                                    ),
                                  );
                                  setTabs((previous) =>
                                    previous.map((tab) =>
                                      tab.type === "library" && tab.id === id
                                        ? { ...tab, title: entry.name }
                                        : tab,
                                    ),
                                  );
                                  setOpen((previous) =>
                                    previous &&
                                    previous.document.entry.id === id
                                      ? {
                                          ...previous,
                                          document: {
                                            ...previous.document,
                                            entry,
                                          },
                                        }
                                      : previous,
                                  );
                                });
                            }}
                          />
                        ) : (
                          <h1
                            onDoubleClick={() => {
                              if (desktop) setRenaming(open.document.entry);
                            }}
                            onContextMenu={(event) => {
                              if (desktop) {
                                event.preventDefault();
                                setMenu({
                                  entry: open.document.entry,
                                  x: event.clientX,
                                  y: event.clientY,
                                });
                              }
                            }}
                          >
                            {open.document.entry.name}
                          </h1>
                        )}
                      </div>
                      {desktop && (
                        <div className="actions">
                          <button
                            className="icon-action"
                            aria-label="Toggle AI Assistant"
                            title="Toggle AI Assistant"
                            onClick={toggleAI}
                          >
                            <Sparkles size={18} />
                          </button>
                          {open.document.source?.url && (
                            <button
                              className="icon-action"
                              aria-label="Open original source"
                              title={`Open original source: ${open.document.source.title}`}
                              onClick={() =>
                                void library
                                  .openSource(open.document.source!.url!)
                                  .catch((reason) => setError(String(reason)))
                              }
                            >
                              <ExternalLink size={18} />
                            </button>
                          )}
                          <button
                            className="icon-action"
                            aria-label="Toggle reference pane (⌃])"
                            title="Toggle reference pane (⌃])"
                            onClick={toggleReference}
                          >
                            <BookOpen size={18} />
                          </button>
                          <button
                            className="icon-action"
                            aria-label="Toggle inspector (⌘I)"
                            title="Toggle inspector (⌘I)"
                            onClick={() =>
                              window.dispatchEvent(
                                new Event("toggle-inspector"),
                              )
                            }
                          >
                            <PanelRight size={18} />
                          </button>
                        </div>
                      )}
                    </DocumentToolbar>
                    <DocumentEditor
                      active={section !== "discover"}
                      onMergeApplied={() => setAiMerge(null)}
                      key={`${open.document.entry.id}:${open.generation}`}
                      documentKey={`library:${open.document.entry.id}`}
                      content={open.draft.text}
                      base={open.draft.base}
                      onEdit={edit}
                      readOnly={!desktop}
                      rendered={rendered}
                      setRendered={setRendered}
                      status={
                        desktop
                          ? dirty
                            ? "Unsaved changes"
                            : "Saved locally"
                          : "Read-only"
                      }
                      referenceOpen={referenceOpen}
                      aiOpen={aiOpen}
                      aiFocusRequest={aiFocusRequest}
                      onAIFocusHandled={() => setAiFocusRequest(undefined)}
                      reference={reference}
                      aiMerge={aiMerge}
                      aiSourceRewrite={aiSourceRewrite}
                      reviewActions={reviewActions}
                      onReviewActive={onReviewActive}
                      onToggleAI={toggleAI}
                      onChooseReference={chooseMergeReference}
                      onAISettings={(section) => setAiSettings(section)}
                      settingsRevision={settingsRevision}
                      documentName={open.document.entry.name}
                      insertion={insertion}
                      onInsertionDone={() => setInsertion(undefined)}
                      onExport={() => setExportContent(open.draft.text)}
                      onFork={
                        desktop ? () => fork(open.document.entry) : undefined
                      }
                      onCreateSnippet={
                        desktop
                          ? (content) =>
                              setCreating({
                                kind: "snippet",
                                copy: false,
                                content,
                              })
                          : undefined
                      }
                    />
                  </>
                ) : (
                  <div className="empty-state">
                    <PanelsTopLeft size={30} />
                    <strong>No document open</strong>
                    <span>
                      Open an existing file or create a blueprint to get
                      started.
                    </span>
                    <button onClick={() => liveFiles.current?.openFile()}>
                      Open file
                    </button>
                    <button onClick={() => setShowCreateChoice(true)}>
                      Create new
                    </button>
                  </div>
                )}
              </main>
            )}
          {desktop && (
            <LiveFiles
              controllerRef={liveFiles}
              activeKey={section === "playground" ? undefined : activeKey}
              onAIAction={requestFileAIAction}
              onFileActionError={setScanError}
              aliases={fileAliases}
              onAliasFile={setAliasPath}
              onRemoveAlias={(path) => updateFileAlias(path)}
              onRemoveScanned={(path) =>
                setScanResults((items) =>
                  items?.filter((item) => item !== path),
                )
              }
              suppressDrop={section === "playground"}
              onSaved={() => complete("save")}
              active={showFiles && section !== "discover"}
              preserveEditor={showFiles && section === "discover"}
              onMergeApplied={() => setAiMerge(null)}
              onOpened={openFileTab}
              onSavedAs={(oldPath, path) => {
                setTabs((previous) =>
                  previous.filter((tab) => tab.key !== `file:${oldPath}`),
                );
                openFileTab(path, false);
              }}
              onRecents={setRecents}
              onDirty={(path, dirty) =>
                setTabs((previous) =>
                  previous.map((tab) =>
                    tab.key === `file:${path}` ? { ...tab, dirty } : tab,
                  ),
                )
              }
              referenceOpen={referenceOpen}
              aiOpen={aiOpen}
              aiFocusRequest={aiFocusRequest}
              onAIFocusHandled={() => setAiFocusRequest(undefined)}
              aiActionRequest={aiActionRequest}
              onAIActionReady={handleAIActionReady}
              onAIActionHandled={handleAIActionHandled}
              reference={reference}
              aiMerge={aiMerge}
              aiSourceRewrite={aiSourceRewrite}
              reviewActions={reviewActions}
              onReviewActive={onReviewActive}
              onToggleAI={toggleAI}
              onChooseReference={chooseMergeReference}
              onToggleReference={toggleReference}
              onAISettings={(section) => setAiSettings(section)}
              settingsRevision={settingsRevision}
              insertion={insertion}
              onInsertionDone={() => setInsertion(undefined)}
              onReference={openFileReference}
              onCreateSnippet={(content) =>
                setCreating({ kind: "snippet", copy: false, content })
              }
              onFork={(path, content) =>
                void perform(async () => {
                  const name = path.split(/[\\/]/).pop() || "Document";
                  const document = await library.create(
                    `${name} copy`,
                    content,
                    "blueprint",
                  );
                  setEntries(await library.list());
                  display(document);
                })
              }
            />
          )}
          {showSkills && (
            <SkillsBrowser
              active={section === "discover"}
              onReference={(skill, document) => {
                setReference({
                  title: skill.title,
                  content: document.content,
                  url: document.source_repo || document.url,
                  revision: document.revision || undefined,
                });
                showReference();
                const tab = tabs.find((item) => item.key === activeKey);
                setSection(
                  tab?.type === "library" &&
                    entries.find((entry) => entry.id === tab.id)?.kind ===
                      "snippet"
                    ? "snippet"
                    : tab?.type === "library"
                      ? "blueprint"
                      : "files",
                );
              }}
              onOpen={(skill, document) => {
                cancelFileActivation();
                selection.current++;
                const tab: Tab = {
                  key: `skill:${skill.slug}`,
                  title: skill.title,
                  type: "skill",
                  skill,
                  document,
                };
                setTabs((previous) => upsertTab(previous, tab));
                setActiveKey(tab.key);
                setShowFiles(false);
                setSection("files");
              }}
            />
          )}
          {referenceOpen && section !== "discover" && (
            <div
              className="reference-container"
              style={{
                width: referenceWidth,
                display: aiOpen ? "none" : undefined,
              }}
            >
              <div
                className="reference-resize"
                role="separator"
                aria-label="Resize reference pane"
                onPointerDown={resizeReference}
              />
              <ReferencePane
                entries={entries}
                showSamples={
                  onboarding.sampleId !== undefined && !onboarding.hideSamples
                }
                onHideSamples={() => updateOnboarding({ hideSamples: true })}
                showDragHint={
                  prefs.contextualHints &&
                  !onboarding.dragHint &&
                  !completed.includes("drag") &&
                  !!onboarding.sampleId
                }
                onDragHintDismiss={() => updateOnboarding({ dragHint: true })}
                onSampleDrag={() => {
                  complete("drag");
                  updateOnboarding({ dragHint: true });
                }}
                recents={recents}
                activeLibrary={
                  open
                    ? { id: open.document.entry.id, content: open.draft.text }
                    : undefined
                }
                reference={reference}
                scratchpad={scratchpad}
                setScratchpad={(content) => {
                  setScratchpad(content);
                  if (content.trim()) complete("scratchpad");
                }}
                destination={tabs.find((tab) => tab.key === activeKey)?.title}
                settingsRevision={settingsRevision}
                active={!aiOpen}
                clippings={clippings}
                setClippings={setClippings}
                setReference={(document) => {
                  setReference(document);
                  if (document && !document.custom) complete("reference");
                  setAiMerge(undefined);
                  setAiSourceRewrite(undefined);
                }}
                onClose={() => {
                  setReferenceOpen(false);
                  setInsertion(undefined);
                }}
                canInsert={
                  !!activeKey &&
                  (activeKey.startsWith("library:") ||
                    activeKey.startsWith("file:"))
                }
                onInsert={(content) => {
                  setRendered(false);
                  setInsertion(content);
                }}
                onCancelInsert={() => setInsertion(undefined)}
                onMerge={(source) => {
                  setAiSourceRewrite(undefined);
                  setAiMerge(source);
                  setAiOpen(true);
                }}
                onRewrite={(source) => {
                  setAiMerge(undefined);
                  setAiSourceRewrite(source);
                  setAiOpen(true);
                }}
                onCreated={() => {
                  void library
                    .list()
                    .then(setEntries)
                    .catch((reason) => setError(String(reason)));
                }}
              />
            </div>
          )}
        </div>
      </div>
      {about && <About onClose={() => setAbout(false)} />}
      {welcome && (
        <Welcome
          onAction={(action) => {
            setWelcome(false);
            updateOnboarding({ welcome: true, dismissed: action === "skip" });
            if (action === "sample") void openSample();
            if (action === "create") createUntitled("blueprint");
            if (action === "open") liveFiles.current?.openFile();
          }}
        />
      )}
      {!welcome && onboarding.welcome && !onboarding.dismissed && (
        <Checklist
          completed={completed}
          onClose={() => updateOnboarding({ dismissed: true })}
          onTask={(task) => {
            if (task === "blueprint") setSection("blueprint");
            if (task === "reference" || task === "drag") {
              setReference(undefined);
              showReference();
            }
            if (task === "scratchpad") {
              setReference({
                title: "Scratchpad",
                content: scratchpad,
                custom: true,
              });
              showReference();
            }
            if (task === "quick-open") setQuickOpen("open");
            if (task === "save" && open) void save();
          }}
        />
      )}
      {shortcuts && <Shortcuts onClose={() => setShortcuts(false)} />}
      {quickOpen && (
        <QuickOpen
          referenceOnly={quickOpen === "merge"}
          entries={entries}
          recents={recents}
          access={access}
          canReference={
            desktop &&
            !!activeKey &&
            (activeKey.startsWith("file:") || activeKey.startsWith("library:"))
          }
          defaultReference={
            referenceOpen &&
            !aiOpen &&
            section !== "discover" &&
            !reviewActive.current
          }
          destinationKey={activeKey}
          destinationPath={
            activeKey?.startsWith("file:")
              ? activeKey.slice(5)
              : activeKey?.startsWith("library:")
                ? open?.document.path
                : undefined
          }
          destination={tabs.find((tab) => tab.key === activeKey)?.title}
          onClose={(opened, mode) => {
            setQuickOpen(undefined);
            if (opened && quickOpen === "merge" && activeKey)
              setAiFocusRequest({
                id: ++aiFocusId.current,
                documentKey: activeKey,
                custom: false,
              });
            if (opened && mode === "editor")
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  document
                    .querySelector<HTMLElement>(
                      ".workspace-content main .editor-source:not([hidden]) .cm-content",
                    )
                    ?.focus();
                }),
              );
          }}
          onOpen={async (item, mode) => {
            if (mode === "reference") {
              if (
                !activeKey ||
                item.key === activeKey ||
                !(
                  activeKey.startsWith("file:") ||
                  activeKey.startsWith("library:")
                )
              )
                throw new Error(
                  "Choose a different reference and an editable destination.",
                );
              let chosenReference: ReferenceDocument;
              if (item.entry) {
                chosenReference = await loadLibraryReference(
                  item.entry,
                  activeKey.startsWith("file:")
                    ? activeKey.slice(5)
                    : undefined,
                );
              } else if (item.path) {
                const disk = await library.readFile(item.path);
                chosenReference = await loadFileReference(
                  item.path,
                  savedDraft(item.path)?.text ?? disk,
                );
              } else throw new Error("Reference is unavailable.");
              setReference(chosenReference);
              if (quickOpen === "merge") {
                setAiSourceRewrite(undefined);
                setAiMerge({ ...chosenReference, selected: false });
              } else showReference();
              if (section === "discover") {
                setSection(
                  activeKey.startsWith("library:")
                    ? open?.document.entry.kind === "snippet"
                      ? "snippet"
                      : "blueprint"
                    : "files",
                );
              }
            } else if (item.entry) {
              const tab = tabs.find((candidate) => candidate.key === item.key);
              if (tab && open?.document.entry.id === item.entry.id)
                activateTab(tab);
              else {
                cancelFileActivation();
                const request = ++selection.current;
                const document = await library.read(item.entry.id);
                if (selection.current === request) display(document);
              }
            } else if (item.path) {
              if (!liveFiles.current)
                throw new Error("File editor is unavailable.");
              if (
                aiActionRequestRef.current?.documentKey !== `file:${item.path}`
              )
                clearAIAction();
              selection.current++;
              liveFiles.current.cancelLoad();
              await liveFiles.current.activateChecked(item.path);
            }
            complete("quick-open");
          }}
        />
      )}
      {aiSettings && (
        <AISettings
          clearRecents={() => liveFiles.current?.clearRecents()}
          initial={aiSettings}
          onClose={() => {
            setAiSettings(undefined);
            setSettingsRevision((previous) => previous + 1);
          }}
        />
      )}
      {creating && (
        <CreateTemplate
          kind={creating.kind}
          blueprints={entries.filter((entry) => entry.kind !== "snippet")}
          currentName={creating.copy ? open?.document.entry.name : undefined}
          copyCurrent={creating.copy}
          onClose={() => setCreating(undefined)}
          onCreate={(name, copy, templateId) => {
            setCreating(undefined);
            void perform(async () => {
              let content =
                creating.content ?? (copy && open ? open.draft.text : "");
              if (templateId !== undefined)
                content = readDraft(await library.read(templateId)).text;
              const created = await library.create(
                name,
                content,
                creating.kind,
              );
              setEntries(await library.list());
              display(created);
            });
          }}
        />
      )}
      {showCreateChoice && (
        <CreateChoice
          onClose={() => setShowCreateChoice(false)}
          onCreate={(kind) => {
            setShowCreateChoice(false);
            if (kind === "file") liveFiles.current?.newFile();
            else createUntitled(kind);
          }}
        />
      )}
      {aliasPath && (
        <RenameTemplate
          heading="Set display name"
          description="Only changes how this file appears in Agents Director. The file itself is not renamed."
          actionLabel="Save"
          name={
            fileAliases[aliasPath] ||
            aliasPath.split(/[\\/]/).pop() ||
            aliasPath
          }
          onClose={() => setAliasPath(undefined)}
          onRename={(name) => {
            updateFileAlias(aliasPath, name);
            setAliasPath(undefined);
          }}
        />
      )}
      {renaming && (
        <RenameTemplate
          name={renaming.name}
          onClose={() => setRenaming(undefined)}
          onRename={(name) => {
            const id = renaming.id;
            setRenaming(undefined);
            void perform(async () => {
              const entry = await library.rename(id, name);
              setEntries((previous) =>
                previous.map((item) => (item.id === entry.id ? entry : item)),
              );
              setTabs((previous) =>
                previous.map((tab) =>
                  tab.type === "library" && tab.id === entry.id
                    ? { ...tab, title: entry.name }
                    : tab,
                ),
              );
              setOpen((previous) =>
                previous && previous.document.entry.id === entry.id
                  ? { ...previous, document: { ...previous.document, entry } }
                  : previous,
              );
            });
          }}
        />
      )}
      {showSources && (
        <SourcePreview
          onClose={() => setShowSources(false)}
          onOpen={(source) => {
            cancelFileActivation();
            selection.current++;
            try {
              const key = "agents-director.reference-remotes.v1";
              const stored: unknown = JSON.parse(
                localStorage.getItem(key) || "[]",
              );
              const previous = Array.isArray(stored) ? stored : [];
              const document = {
                title: source.path.split("/").pop() || source.path,
                content: source.content,
                url: source.source_url,
                path: source.path,
                revision: source.revision,
              };
              localStorage.setItem(
                key,
                JSON.stringify(
                  [
                    document,
                    ...previous.filter(
                      (item) =>
                        item?.url !== document.url ||
                        item?.path !== document.path ||
                        item?.revision !== document.revision,
                    ),
                  ].slice(0, 30),
                ),
              );
              window.dispatchEvent(new Event("reference-remotes-changed"));
            } catch {
              /* Recent files are optional. */
            }
            const tab: Tab = {
              key: `remote:${source.repository}:${source.revision}:${source.path}`,
              title: source.path.split("/").pop() || source.path,
              type: "remote",
              source,
            };
            setTabs((previous) =>
              previous.some((item) => item.key === tab.key)
                ? previous
                : [...previous, tab],
            );
            setActiveKey(tab.key);
            setShowFiles(false);
            setSection("files");
            setShowSources(false);
          }}
        />
      )}
      {exportContent !== undefined && (
        <ExportDialog
          content={exportContent}
          onExported={() => complete("save")}
          onClose={() => setExportContent(undefined)}
        />
      )}
      {menu && (
        <TemplateMenu
          name={menu.entry.name}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(undefined)}
          actions={[
            {
              label: "Open as Reference",
              icon: PanelRightOpen,
              onSelect: () => {
                setMenu(undefined);
                openLibraryReference(menu.entry);
              },
            },
            {
              label: "Fork",
              icon: GitBranch,
              onSelect: () => {
                setMenu(undefined);
                fork(menu.entry);
              },
            },
            {
              label: "Rename",
              icon: Pencil,
              onSelect: () => {
                setMenu(undefined);
                setRenaming(menu.entry);
              },
            },
            {
              label: "Copy document",
              icon: Copy,
              onSelect: () => {
                const entry = menu.entry;
                setMenu(undefined);
                void perform(async () => {
                  const text =
                    open?.document.entry.id === entry.id
                      ? open.draft.text
                      : readDraft(await library.read(entry.id)).text;
                  await writeText(text);
                });
              },
            },
            {
              label: "Delete",
              icon: Trash2,
              onSelect: () => {
                setMenu(undefined);
                remove(menu.entry);
              },
            },
            {
              label: "Export",
              icon: Upload,
              onSelect: () => {
                const entry = menu.entry;
                setMenu(undefined);
                void perform(async () => {
                  const text =
                    open?.document.entry.id === entry.id
                      ? open.draft.text
                      : readDraft(await library.read(entry.id)).text;
                  setExportContent(text);
                });
              },
            },
            {
              label: "Copy path to file",
              icon: Copy,
              onSelect: () => {
                setMenu(undefined);
                copyPath(menu.entry);
              },
            },
          ]}
        />
      )}
      {remoteMenu && (
        <TemplateMenu
          name={remoteMenu.tab.title}
          x={remoteMenu.x}
          y={remoteMenu.y}
          onClose={() => setRemoteMenu(undefined)}
          actions={[
            {
              label: "Open as Reference",
              icon: PanelRightOpen,
              onSelect: () => {
                const tab = remoteMenu.tab;
                setRemoteMenu(undefined);
                setReference(
                  tab.type === "skill"
                    ? {
                        title: tab.title,
                        content: tab.document.content,
                        url: tab.document.source_repo || tab.document.url,
                        revision: tab.document.revision || undefined,
                      }
                    : {
                        title: tab.title,
                        content: tab.source.content,
                        url: tab.source.source_url,
                        path: tab.source.path,
                        revision: tab.source.revision,
                      },
                );
                showReference();
              },
            },
            {
              label: "Copy document",
              icon: Copy,
              onSelect: () => {
                const tab = remoteMenu.tab;
                setRemoteMenu(undefined);
                void writeText(
                  tab.type === "skill"
                    ? tab.document.content
                    : tab.source.content,
                ).catch((reason) => setError(String(reason)));
              },
            },
            {
              label: "Fork",
              icon: GitBranch,
              onSelect: () => {
                const tab = remoteMenu.tab;
                setRemoteMenu(undefined);
                void perform(async () => {
                  const content =
                    tab.type === "skill"
                      ? tab.document.content
                      : tab.source.content;
                  const document = await library.create(
                    `${tab.title} copy`,
                    content,
                    "blueprint",
                  );
                  setEntries(await library.list());
                  display(document);
                });
              },
            },
            {
              label: "Export",
              icon: Upload,
              onSelect: () => {
                const tab = remoteMenu.tab;
                setRemoteMenu(undefined);
                setExportContent(
                  tab.type === "skill"
                    ? tab.document.content
                    : tab.source.content,
                );
              },
            },
          ]}
        />
      )}
    </div>
  );
}
