import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ask, open } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  Check,
  ArrowLeft,
  ArrowRight,
  CodeXml,
  Copy,
  Download,
  FileText,
  FlaskConical,
  FolderOpen,
  FolderSearch,
  GitCompareArrows,
  Globe,
  History,
  Info,
  Layers,
  Library,
  LockKeyhole,
  LoaderCircle,
  ListChecks,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Pencil,
  PanelsLeftRight,
  Plus,
  Play,
  RefreshCw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { diffLines } from "diff";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ExportDialog } from "../documents/ExportDialog";
import { CreateTemplate } from "../documents/CreateTemplate";
import { RenameTemplate } from "../documents/RenameTemplate";
import { SourcePreview } from "../discovery/SourcePreview";
import { QuickOpen, type Resource } from "../documents/QuickOpen";
import { MarkdownEditor, type EditorHandle } from "../editor/MarkdownEditor";
import {
  desktop,
  library,
  type Entry,
  type PlaygroundSnapshot,
} from "../library";
import type { Provider } from "../ai/types";
import { ReferenceTree, type Reference } from "./ReferenceTree";
import { ReferencePreview } from "./ReferencePreview";
import { ReferenceChangesDialog } from "./ReferenceChangesDialog";
import { useReferenceChanges } from "./useReferenceChanges";
import { RenderedResponse } from "./RenderedResponse";
import { AnalysisInspector } from "./AnalysisInspector";
import { parseAnalysis } from "./analysisValidation";
import { TemplateMenu } from "../shared/TemplateMenu";
import { preferences, updatePreferences } from "../settings/preferences";
import { PlaygroundIntroduction } from "./PlaygroundIntroduction";
import { samePath } from "../shared/samePath";
import {
  copyFilePath,
  showFileInManager,
  showFileInManagerLabel,
} from "../shared/fileActions";

type DropTarget = "shared" | "0" | "1";

type Pair<T> = [T, T];
type SetupStep = 0 | 1 | 2 | 3;

function referenceLabel(item: Reference): string {
  return item.source?.kind === "directory"
    ? item.source.relative
    : item.name.split(/[\\/]/).pop() || "Reference";
}

function referencePrompt(item: Reference): string {
  return `Shared reference: ${referenceLabel(item)}\n\n${item.content}`;
}

function playgroundPrompt(task: string, references: Reference[]): string {
  return [
    "This is a text-only comparison. You cannot access or modify files, run commands, or execute tests. Use only the provided reference snapshots. When a task asks for a file change, provide the proposed change in your response. Do not claim actions were performed. If necessary content is missing, identify it.",
    `Task:\n${task}`,
    ...references.map(referencePrompt),
  ].join("\n\n");
}
function referenceFromSnapshot(item: PlaygroundSnapshot): Reference {
  return {
    id: crypto.randomUUID(),
    name: item.relative_path,
    path: item.path,
    content: item.content,
    included: item.root === null,
    source:
      item.root !== null
        ? { kind: "directory", root: item.root, relative: item.relative_path }
        : { kind: "file", path: item.path },
  };
}
type Response = {
  id: string;
  text: string;
  status: string;
  startedAt: number;
  finishedAt?: number;
  usage?: { input?: number; output?: number; total?: number };
};
function updateResponse(
  response: Response,
  payload: { id: string; kind: string; text: string },
  now: number,
): Response {
  if (response.id !== payload.id) return response;
  if (payload.kind === "chunk")
    return { ...response, text: response.text + payload.text };
  if (payload.kind === "usage") {
    try {
      const usage: unknown = JSON.parse(payload.text);
      if (usage && typeof usage === "object") {
        const values = usage as Record<string, unknown>;
        const number = (value: unknown) =>
          typeof value === "number" && Number.isFinite(value) && value >= 0
            ? value
            : undefined;
        return {
          ...response,
          usage: {
            input: number(values.input),
            output: number(values.output),
            total: number(values.total),
          },
        };
      }
    } catch {
      /* Ignore malformed usage metadata. */
    }
    return response;
  }
  return {
    ...response,
    finishedAt: now,
    status:
      payload.kind === "done"
        ? "Completed"
        : payload.kind === "cancelled"
          ? "Cancelled"
          : payload.text,
  };
}
type Pass = {
  id: string;
  instructions: Pair<string>;
  task: string;
  references: Reference[];
  provider: Provider;
  responses: Pair<Response>;
  analysis?: Response;
  analysisRequest?: Response & { criteria: string };
  analysisCriteria?: string;
  criteria: string;
  preference?: "a" | "equal" | "b";
};
type View = "instruction" | "response" | `reference:${string}`;

function Workspace({
  entries,
  recents,
  access,
  active,
  onCreated,
  onSettings,
  settingsRevision,
  sessions,
  sessionId,
  onSelectSession,
  onSessionContextMenu,
  sessionName,
  onRenameSession,
  onHome,
  setupStep,
  setSetupStep,
}: {
  entries: Entry[];
  recents: string[];
  access: string[];
  active: boolean;
  onCreated: () => void;
  onSettings: () => void;
  settingsRevision: number;
  sessions: { id: string; name: string }[];
  sessionId: string;
  onSelectSession: (id: string) => void;
  onSessionContextMenu: (id: string, x: number, y: number) => void;
  sessionName: string;
  onRenameSession: (name: string) => void;
  onHome: () => void;
  setupStep: SetupStep;
  setSetupStep: (step: SetupStep) => void;
}) {
  const taskId = useId();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [instructions, setInstructions] = useState<Pair<string>>(["", ""]);
  const [candidateNames, setCandidateNames] = useState<Pair<string>>([
    "Untitled",
    "Untitled",
  ]);
  const currentInstructions = useRef(instructions);
  currentInstructions.current = instructions;
  const [configured, setConfigured] = useState<Pair<boolean>>([false, false]);
  const [revisions, setRevisions] = useState<Pair<number>>([0, 0]);
  const [references, setReferences] = useState<Reference[]>([]);
  const [views, setViews] = useState<Pair<View>>([
    "instruction",
    "instruction",
  ]);
  const [referenceTabs, setReferenceTabs] = useState<Pair<string[]>>([[], []]);
  const [rawResponses, setRawResponses] = useState<Pair<boolean>>([
    false,
    false,
  ]);
  const [task, setTask] = useState("");
  const [criteria, setCriteria] = useState("");
  const [showCriteria, setShowCriteria] = useState(false);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [providerId, setProviderId] = useState<number>();
  const [passes, setPasses] = useState<Pass[]>([]);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [scratch, setScratch] = useState<string>();
  const scratchDialog = useRef<HTMLDialogElement>(null);
  const scratchOpen = scratch !== undefined;
  const [remoteTarget, setRemoteTarget] = useState<0 | 1 | "reference">();
  const [quickOpen, setQuickOpen] = useState(false);
  const [candidateQuickOpen, setCandidateQuickOpen] = useState<0 | 1>();
  const [addMenu, setAddMenu] = useState<{ x: number; y: number }>();
  const [referenceMenu, setReferenceMenu] = useState<{
    item: Reference;
    x: number;
    y: number;
  }>();
  const [setupPreview, setSetupPreview] = useState<Reference>();
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(sessionName);
  const [candidateMenu, setCandidateMenu] = useState<{
    index: number;
    x: number;
    y: number;
  }>();
  const [passMenu, setPassMenu] = useState<{ x: number; y: number }>();
  const [showInputs, setShowInputs] = useState(false);
  const [showResponseDiff, setShowResponseDiff] = useState(false);
  const [showInstructionDiff, setShowInstructionDiff] = useState(false);
  const editorA = useRef<EditorHandle>(null);
  const editorB = useRef<EditorHandle>(null);
  useEffect(() => {
    if (active && setupStep === 0) {
      editorA.current?.measure();
      editorB.current?.measure();
    }
  }, [active, setupStep]);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [paneWidth, setPaneWidth] = useState(50);
  const panes = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [tokens, setTokens] = useState<number[]>([]);
  const tokenWorker = useRef<Worker | undefined>(undefined);
  const tokenRequest = useRef(0);
  const activeRequests = useRef(new Set<string>());
  const cancelledRequests = useRef(new Set<string>());
  const disposed = useRef(false);
  const [dropTarget, setDropTarget] = useState<DropTarget>();
  const dropHandler = useRef<(paths: string[], target: DropTarget) => void>(
    () => {},
  );
  const [exportText, setExportText] = useState<string>();
  const [saveBlueprint, setSaveBlueprint] = useState<string>();
  const pass = passes.find((item) => item.id === selected);
  const passRunning = pass?.responses.some(
    (response) => response.status === "Running",
  );
  const running = passes.some((item) =>
    item.responses.some((response) => response.status === "Running"),
  );
  const referenceChanges = useReferenceChanges(
    references,
    setReferences,
    desktop,
    running,
  );
  const provider = providers.find((item) => item.id === providerId);
  const canRun =
    listening &&
    !!provider &&
    !running &&
    configured.every(Boolean) &&
    !!task.trim();
  useEffect(() => {
    if (scratchOpen) scratchDialog.current?.showModal();
  }, [scratchOpen]);
  const includedReferences = useMemo(
    () => references.filter((item) => item.included),
    [references],
  );
  const instructionDiff = useMemo(() => {
    if (!showInstructionDiff || views.some((view) => view !== "instruction"))
      return undefined;
    const lines: Pair<number[]> = [[], []];
    const position = [1, 1];
    for (const part of diffLines(
      instructions[0].replace(/\r\n?/g, "\n"),
      instructions[1].replace(/\r\n?/g, "\n"),
    )) {
      const count = part.count ?? 0;
      if (!part.added) {
        if (part.removed)
          for (let i = 0; i < count; i++) lines[0].push(position[0]! + i);
        position[0]! += count;
      }
      if (!part.removed) {
        if (part.added)
          for (let i = 0; i < count; i++) lines[1].push(position[1]! + i);
        position[1]! += count;
      }
    }
    return lines;
  }, [instructions, showInstructionDiff, views]);
  const diffProps = useMemo(
    () =>
      instructionDiff
        ? ([
            { lines: instructionDiff[0], kind: "removed" as const },
            { lines: instructionDiff[1], kind: "added" as const },
          ] as const)
        : undefined,
    [instructionDiff],
  );

  useEffect(() => {
    const worker = new Worker(new URL("./tokens.worker.ts", import.meta.url), {
      type: "module",
    });
    tokenWorker.current = worker;
    worker.onmessage = (
      event: MessageEvent<{ id: number; counts: number[] }>,
    ) => {
      if (event.data.id === tokenRequest.current) setTokens(event.data.counts);
    };
    return () => {
      worker.terminate();
      tokenWorker.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (!active || !desktop) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        if (payload.type === "leave") {
          setDropTarget(undefined);
          return;
        }
        // shortcut: Wry 0.57 reports macOS drag positions in points, revisit when upgrading Wry.
        const { x, y } = /mac/i.test(navigator.platform)
          ? payload.position
          : payload.position.toLogical(window.devicePixelRatio);
        const element = document.elementFromPoint(x, y);
        const zone = element?.closest<HTMLElement>("[data-playground-drop]");
        const target =
          zone && workspaceRef.current?.contains(zone)
            ? (zone.dataset.playgroundDrop as DropTarget)
            : undefined;
        if (payload.type === "drop") {
          setDropTarget(undefined);
          if (target) dropHandler.current(payload.paths, target);
        } else {
          setDropTarget(target);
        }
      })
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      })
      .catch((reason) => setError(String(reason)));
    return () => {
      disposed = true;
      setDropTarget(undefined);
      stop?.();
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    function shortcut(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        event.stopPropagation();
        setQuickOpen(true);
      }
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  }, [active]);

  useEffect(() => {
    const id = ++tokenRequest.current;
    const timer = window.setTimeout(() => {
      tokenWorker.current?.postMessage({
        id,
        values: [
          instructions[0],
          instructions[1],
          playgroundPrompt(
            task,
            references.filter((item) => item.included),
          ),
          ...references.map(referencePrompt),
        ],
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [instructions, task, references]);

  useEffect(() => {
    if (!active) return;
    void library
      .providers()
      .then((items) => {
        setProviders(items);
        setProviderId((previous) =>
          items.some((item) => item.id === previous)
            ? previous
            : (items.find((item) => item.is_default) || items[0])?.id,
        );
      })
      .catch((reason) => setError(String(reason)));
  }, [active, settingsRevision]);

  useEffect(() => {
    disposed.current = false;
    let unlisten: (() => void) | undefined;
    void listen<{ id: string; kind: string; text: string }>(
      "ai-stream",
      ({ payload }) => {
        const now = Date.now();
        if (payload.kind !== "chunk" && payload.kind !== "usage") {
          activeRequests.current.delete(payload.id);
          cancelledRequests.current.delete(payload.id);
        }
        setPasses((items) =>
          items.map((item) => {
            const request = item.analysisRequest && {
              ...item.analysisRequest,
              ...updateResponse(item.analysisRequest, payload, now),
            };
            if (
              request &&
              request.id === payload.id &&
              request.status === "Completed"
            ) {
              const valid = parseAnalysis(request.text, item.instructions, [
                item.responses[0].text,
                item.responses[1].text,
              ]);
              return valid
                ? {
                    ...item,
                    analysis: request,
                    analysisCriteria: request.criteria,
                    analysisRequest: undefined,
                  }
                : {
                    ...item,
                    analysisRequest: {
                      ...request,
                      status: "Analysis returned an invalid format. Try again.",
                    },
                  };
            }
            return {
              ...item,
              analysisRequest: request,
              responses: item.responses.map((response) =>
                updateResponse(response, payload, now),
              ) as Pair<Response>,
            };
          }),
        );
      },
    )
      .then((stop) => {
        if (disposed.current) stop();
        else {
          unlisten = stop;
          setListening(true);
        }
      })
      .catch((reason) => setError(String(reason)));
    const requests = activeRequests.current;
    return () => {
      disposed.current = true;
      unlisten?.();
      for (const id of requests) void library.cancelAI(id);
    };
  }, []);

  function replace(index: number, text: string, name = "Untitled") {
    setCandidateNames(
      (previous) =>
        previous.map((value, i) =>
          i === index ? name : value,
        ) as Pair<string>,
    );
    setConfigured(
      (previous) =>
        previous.map((value, i) =>
          i === index ? true : value,
        ) as Pair<boolean>,
    );
    setInstructions(
      (previous) =>
        previous.map((value, i) =>
          i === index ? text : value,
        ) as Pair<string>,
    );
    setRevisions(
      (previous) =>
        previous.map((value, i) =>
          i === index ? value + 1 : value,
        ) as Pair<number>,
    );
  }
  async function choose(index: number) {
    try {
      const path = await open({ multiple: false, directory: false });
      if (!path) return;
      const imported = await library.importPlaygroundPaths([path]);
      if (
        imported.files.length !== 1 ||
        imported.skipped_binary ||
        imported.files[0]?.root !== null
      )
        throw new Error("Choose one text file.");
      const content = imported.files[0]!.content;
      if (
        currentInstructions.current[index] &&
        !(await ask("Replace this instruction draft?", { kind: "warning" }))
      )
        return;
      replace(index, content, path.split(/[\\/]/).pop() || path);
    } catch (reason) {
      setError(String(reason));
    }
  }
  async function chooseLibrary(index: number, id: string) {
    if (!id) return;
    try {
      const document = await library.read(Number(id));
      if (
        currentInstructions.current[index] &&
        !(await ask("Replace this instruction draft?", { kind: "warning" }))
      )
        return;
      replace(index, document.content, document.entry.name);
    } catch (reason) {
      setError(String(reason));
    }
  }
  async function addFiles() {
    try {
      const paths = await open({ multiple: true, directory: false });
      if (!paths) return;
      const result = await library.importPlaygroundPaths(paths);
      setReferences((previous) => [
        ...previous,
        ...result.files.map(referenceFromSnapshot),
      ]);
      if (result.skipped_binary)
        setError(`Skipped ${result.skipped_binary} binary or non-UTF-8 files.`);
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function addDirectory() {
    try {
      const path = await open({ multiple: false, directory: true });
      if (!path) return;
      const result = await library.importPlaygroundDirectory(path);
      setReferences((previous) => [
        ...previous,
        ...result.files.map(referenceFromSnapshot),
      ]);
      if (result.skipped_binary)
        setError(`Skipped ${result.skipped_binary} binary or non-UTF-8 files.`);
    } catch (reason) {
      setError(String(reason));
    }
  }

  dropHandler.current = (paths, target) => {
    void (async () => {
      try {
        const result = await library.importPlaygroundPaths(paths);
        if (target !== "shared") {
          const index = Number(target);
          if (
            result.files.length !== 1 ||
            result.skipped_binary ||
            result.files[0]?.root !== null
          )
            throw new Error("Drop one text file into a candidate editor.");
          if (
            currentInstructions.current[index] &&
            !(await ask("Replace this instruction draft?", { kind: "warning" }))
          )
            return;
          replace(
            index,
            result.files[0]!.content,
            result.files[0]!.relative_path,
          );
          show(index, "instruction");
        } else {
          setReferences((previous) => [
            ...previous,
            ...result.files.map(referenceFromSnapshot),
          ]);
          if (result.skipped_binary)
            setError(
              `Skipped ${result.skipped_binary} binary or non-UTF-8 files.`,
            );
        }
      } catch (reason) {
        setError(String(reason));
      }
    })();
  };
  async function addQuickReference(item: Resource) {
    const existing = references.find((reference) =>
      item.entry
        ? reference.source?.kind === "library" &&
          reference.source.id === item.entry.id
        : !!item.path &&
          (reference.source?.kind === "file" ||
            reference.source?.kind === "directory") &&
          samePath(reference.path, item.path),
    );
    if (existing) {
      setReferences((previous) =>
        previous.map((reference) =>
          reference.id === existing.id
            ? { ...reference, included: true }
            : reference,
        ),
      );
      return;
    }
    if (item.entry) {
      const document = await library.read(item.entry.id);
      const reference: Reference = {
        id: crypto.randomUUID(),
        name: document.entry.name,
        path: document.path,
        content: document.content,
        included: true,
        source: { kind: "library", id: document.entry.id },
      };
      setReferences((previous) => [...previous, reference]);
    } else if (item.path) {
      const result = await library.importPlaygroundPaths([item.path]);
      if (result.skipped_binary || result.files.length === 0)
        throw new Error("The selected item contains no supported text file.");
      const files = result.files.map(referenceFromSnapshot);
      setReferences((previous) => [...previous, ...files]);
    }
  }
  function show(index: number, view: View) {
    setViews(
      (previous) =>
        previous.map((value, i) => (i === index ? view : value)) as Pair<View>,
    );
  }
  function openReference(id: string, pane?: number) {
    const targets = pane === undefined ? [0, 1] : [pane];
    setReferenceTabs(
      (previous) =>
        previous.map((items, index) =>
          targets.includes(index) && !items.includes(id)
            ? [...items, id]
            : items,
        ) as Pair<string[]>,
    );
    setViews(
      (previous) =>
        previous.map((view, index) =>
          targets.includes(index) ? `reference:${id}` : view,
        ) as Pair<View>,
    );
  }
  async function removeReference(id: string) {
    if (
      !(await ask("Remove this reference from the Playground?", {
        kind: "warning",
      }))
    )
      return;
    setReferences((items) => items.filter((item) => item.id !== id));
    setViews(
      (items) =>
        items.map((view) =>
          view === `reference:${id}` ? "instruction" : view,
        ) as Pair<View>,
    );
    setReferenceTabs(
      (items) =>
        items.map((tabs) => tabs.filter((tab) => tab !== id)) as Pair<string[]>,
    );
  }
  function navigateEvidence(index: 0 | 1, excerpt: string) {
    if (
      !pass ||
      !excerpt ||
      pass.responses[index].text.indexOf(excerpt) < 0 ||
      pass.responses[index].text.indexOf(
        excerpt,
        pass.responses[index].text.indexOf(excerpt) + 1,
      ) >= 0
    )
      return;
    show(index, "response");
    setRawResponses(
      (previous) =>
        previous.map((value, i) =>
          i === index ? true : value,
        ) as Pair<boolean>,
    );
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const field = panes.current?.querySelector<HTMLTextAreaElement>(
          `[data-pane="${index}"] textarea[data-response="${index}"]`,
        );
        if (!field) return;
        const start = field.value.indexOf(excerpt);
        if (start < 0) return;
        field.focus();
        field.setSelectionRange(start, start + excerpt.length);
      }),
    );
  }
  function navigateInstruction(index: 0 | 1, excerpt: string) {
    if (
      !pass ||
      !excerpt ||
      pass.instructions[index].indexOf(excerpt) < 0 ||
      pass.instructions[index].indexOf(
        excerpt,
        pass.instructions[index].indexOf(excerpt) + 1,
      ) >= 0
    )
      return;
    setShowInputs(true);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const field = workspaceRef.current?.querySelector<HTMLTextAreaElement>(
          `.playground-inputs textarea[data-instruction="${index}"]`,
        );
        if (!field) return;
        const details = field.closest("details");
        if (details) details.open = true;
        const start = field.value.indexOf(excerpt);
        if (start < 0) return;
        field.focus();
        field.setSelectionRange(start, start + excerpt.length);
      }),
    );
  }
  async function run() {
    if (!provider || running) return;
    const included = includedReferences;
    const prompt = playgroundPrompt(task, included);
    const id = crypto.randomUUID();
    const requestIds: Pair<string> = [crypto.randomUUID(), crypto.randomUUID()];
    requestIds.forEach((requestId) => activeRequests.current.add(requestId));
    const snapshot: Pass = {
      id,
      instructions: [...instructions],
      task,
      references: included,
      criteria: pass?.criteria ?? criteria,
      provider: { ...provider },
      responses: requestIds.map((requestId) => ({
        id: requestId,
        text: "",
        status: "Running",
        startedAt: Date.now(),
      })) as Pair<Response>,
    };
    setPasses((items) => [...items, snapshot]);
    setSelected(id);
    setViews(["response", "response"]);
    try {
      await library.runPlayground({
        id: provider.id,
        requestIds,
        instructions: snapshot.instructions,
        prompt,
        model: provider.model,
        endpoint: provider.endpoint,
        temperature: provider.temperature,
      });
      requestIds.forEach((requestId) => {
        if (disposed.current || cancelledRequests.current.has(requestId))
          void library.cancelAI(requestId);
      });
    } catch (reason) {
      requestIds.forEach((requestId) =>
        activeRequests.current.delete(requestId),
      );
      setPasses((items) =>
        items.map((item) =>
          item.id === id
            ? {
                ...item,
                responses: item.responses.map((response) => ({
                  ...response,
                  status: String(reason),
                })) as Pair<Response>,
              }
            : item,
        ),
      );
    }
  }
  async function analyze() {
    if (!pass || pass.analysisRequest?.status === "Running") return;
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();
    const prompt = JSON.stringify({
      instructionsA: pass.instructions[0],
      instructionsB: pass.instructions[1],
      task: pass.task,
      references: pass.references.map((item) => ({
        path: referenceLabel(item),
        content: item.content,
      })),
      responseA: pass.responses[0].text,
      responseB: pass.responses[1].text,
      evaluationCriteria: pass.criteria,
      executionLimitations:
        "Responses are text only; generated code was not executed or tested.",
    });
    activeRequests.current.add(requestId);
    setPasses((items) =>
      items.map((item) =>
        item.id === pass.id
          ? {
              ...item,
              analysisRequest: {
                id: requestId,
                text: "",
                status: "Running",
                startedAt,
                criteria: pass.criteria,
              },
            }
          : item,
      ),
    );
    setShowAnalysis(true);
    try {
      await library.analyzePlayground({
        id: pass.provider.id,
        requestId,
        prompt,
      });
      if (disposed.current || cancelledRequests.current.has(requestId))
        void library.cancelAI(requestId);
    } catch (reason) {
      activeRequests.current.delete(requestId);
      setPasses((items) =>
        items.map((item) =>
          item.id === pass.id && item.analysisRequest?.id === requestId
            ? {
                ...item,
                analysisRequest: {
                  ...item.analysisRequest,
                  status: String(reason),
                },
              }
            : item,
        ),
      );
    }
  }
  const stale =
    pass &&
    (pass.task !== task ||
      pass.instructions.some((value, index) => value !== instructions[index]) ||
      pass.provider.id !== providerId ||
      pass.provider.model !== provider?.model ||
      pass.provider.endpoint !== provider?.endpoint ||
      pass.provider.temperature !== provider?.temperature ||
      pass.references.length !== includedReferences.length ||
      pass.references.some(
        (item, index) => item !== includedReferences[index],
      ));

  return (
    <div
      ref={workspaceRef}
      className="playground-layout"
      hidden={!active}
      onKeyDownCapture={(event) => {
        if (
          active &&
          (setupStep === 0 || setupStep === 3) &&
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          !event.shiftKey &&
          event.key === "Enter" &&
          !event.repeat &&
          !event.nativeEvent.isComposing &&
          !document.querySelector("dialog[open]")
        ) {
          event.preventDefault();
          event.stopPropagation();
          if (canRun) {
            if (setupStep === 3) setSetupStep(0);
            void run();
          }
        }
      }}
    >
      <aside
        className={`playground-sidebar${dropTarget === "shared" ? " drop-active" : ""}`}
        data-playground-drop="shared"
      >
        <div className="playground-recent">
          <span>Recent</span>
          {sessions.map((session) => (
            <button
              key={session.id}
              className={session.id === sessionId ? "selected" : ""}
              onClick={() => onSelectSession(session.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                onSessionContextMenu(session.id, event.clientX, event.clientY);
              }}
            >
              <span className="playground-session-dot" />
              {session.name}
            </button>
          ))}
        </div>
        <div className="section-title">
          <h2>Shared context</h2>
          <button
            className="icon-action"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setAddMenu({ x: rect.left, y: rect.bottom });
            }}
            aria-label="Add shared context"
            title="Add shared context"
          >
            <Plus size={16} />
          </button>
        </div>
        <input
          aria-label="Search references"
          placeholder="Search references"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <small>
          Files are shared when checked; folder files start unchecked.
        </small>
        <div className="playground-references">
          <ReferenceTree
            references={references}
            statuses={referenceChanges.statuses}
            tokenCounts={Object.fromEntries(
              references.map((item, index) => [
                item.id,
                tokens[index + 3] ?? 0,
              ]),
            )}
            search={search}
            views={setupStep === 0 ? views : []}
            onOpen={(id) => {
              if (setupStep === 0) openReference(id);
              else setSetupPreview(references.find((item) => item.id === id));
            }}
            onInclude={(ids, included) => {
              const selected = new Set(ids);
              setReferences((items) =>
                items.map((item) =>
                  selected.has(item.id) ? { ...item, included } : item,
                ),
              );
            }}
            onContextMenu={(item, x, y) => setReferenceMenu({ item, x, y })}
          />
          <button
            className={`playground-sidebar-drop${references.length ? "" : " empty"}`}
            onClick={() => void addFiles()}
          >
            <FolderOpen size={references.length ? 15 : 24} />
            <span>Drop files or folders</span>
            <small>Browse · ⌘K to add references</small>
          </button>
        </div>
        <small title="Temporary, read-only snapshots shared by both candidates.">
          {includedReferences.length} included · ~
          {references
            .reduce(
              (sum, item, index) =>
                sum + (item.included ? (tokens[index + 3] ?? 0) : 0),
              0,
            )
            .toLocaleString()}{" "}
          tokens{" "}
          <Info
            size={12}
            aria-label="Temporary, read-only snapshots shared by both candidates"
          />
        </small>
      </aside>
      {setupStep > 0 && (
        <main className="playground-setup">
          <header className="playground-setup-header">
            <button
              className="icon-action"
              aria-label="Previous setup step"
              onClick={() => {
                if (setupStep === 1) onHome();
                else setSetupStep((setupStep - 1) as 1 | 2);
              }}
            >
              <ArrowLeft size={17} />
            </button>
            <strong>New Playground</strong>
            <div className="playground-steps">
              {(["Instructions", "Shared context", "Task & run"] as const).map(
                (label, index) => (
                  <span
                    key={label}
                    className={
                      setupStep === index + 1
                        ? "active"
                        : setupStep > index + 1
                          ? "complete"
                          : ""
                    }
                  >
                    <b>{setupStep > index + 1 ? "✓" : index + 1}</b>
                    {label}
                  </span>
                ),
              )}
            </div>
            <button className="playground-skip" onClick={() => setSetupStep(0)}>
              Skip setup
            </button>
          </header>
          {error && (
            <p role="alert" className="playground-notice">
              {error} <button onClick={() => setError("")}>Dismiss</button>
            </p>
          )}
          {setupStep === 1 && (
            <div className="playground-setup-body">
              <h1>Choose instruction files</h1>
              <p>
                Select two instruction files to compare. They open as
                independent, editable copies.
              </p>
              <div className="playground-setup-candidates">
                {([0, 1] as const).map((index) => (
                  <section
                    key={index}
                    data-playground-drop={index}
                    className={
                      dropTarget === String(index) ? "drop-active" : ""
                    }
                  >
                    <div className="playground-setup-candidate">
                      <span className={`playground-badge candidate-${index}`}>
                        {index === 0 ? "A" : "B"}
                      </span>
                      <select
                        aria-label={`Choose instruction ${index === 0 ? "A" : "B"}`}
                        value=""
                        onChange={(event) => {
                          const value = event.target.value;
                          if (value === "file") void choose(index);
                          else if (value === "remote") setRemoteTarget(index);
                          else void chooseLibrary(index, value);
                        }}
                      >
                        <option value="">
                          {configured[index]
                            ? candidateNames[index]
                            : "Choose an instruction file"}
                        </option>
                        <option value="file">Browse files…</option>
                        <option value="remote">Open remote document…</option>
                        {entries.length > 0 && (
                          <optgroup label="Library">
                            {entries.map((entry) => (
                              <option value={entry.id} key={entry.id}>
                                {entry.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <small>
                      {configured[index]
                        ? `${candidateNames[index]} · ~${(tokens[index] ?? 0).toLocaleString()} tokens`
                        : "Choose a blueprint, snippet, local file, or remote document."}
                    </small>
                  </section>
                ))}
              </div>
              <h3>Quick actions</h3>
              <div className="playground-setup-actions">
                <button
                  disabled={!configured[0]}
                  onClick={async () => {
                    if (
                      !instructions[1] ||
                      (await ask("Replace candidate B with candidate A?", {
                        kind: "warning",
                      }))
                    )
                      replace(1, instructions[0], candidateNames[0]);
                  }}
                >
                  <Copy size={15} /> Duplicate A into B
                </button>
              </div>
              <div className="playground-setup-footer">
                <button
                  className="playground-primary"
                  disabled={!configured.every(Boolean)}
                  onClick={() => setSetupStep(2)}
                >
                  Continue <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}
          {setupStep === 2 && (
            <div className="playground-setup-body">
              <h1>Add shared context</h1>
              <p>
                Add references for both candidates, or continue without them.
                Files added individually are included; check folder files in the
                sidebar to share them.
              </p>
              <div
                className={`playground-drop-zone${dropTarget === "shared" ? " drop-active" : ""}`}
                data-playground-drop="shared"
                role="button"
                tabIndex={0}
                onClick={() => void addFiles()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    void addFiles();
                  }
                }}
              >
                <FolderOpen size={30} />
                <strong>Drag and drop files or folders here</strong>
                <span>Add files now, or continue without references.</span>
              </div>
              <div className="playground-setup-actions">
                <button onClick={() => void addFiles()}>
                  <FolderOpen size={15} /> Browse files
                </button>
                <button onClick={() => void addDirectory()}>
                  <FolderOpen size={15} /> Import folder
                </button>
                <button
                  className="playground-quick-add"
                  onClick={() => setQuickOpen(true)}
                >
                  ⌘K &nbsp; Quick add
                </button>
                <button onClick={() => setRemoteTarget("reference")}>
                  <Layers size={15} /> Remote
                </button>
              </div>
              <div className="playground-setup-selected">
                <strong>Added ({references.length})</strong>
                <span>
                  {references.length
                    ? `${includedReferences.length} included · ~${references.reduce((sum, item, index) => sum + (item.included ? (tokens[index + 3] ?? 0) : 0), 0).toLocaleString()} tokens`
                    : "No files added. You can add context later."}
                </span>
              </div>
              <div className="playground-setup-footer">
                <button
                  className="playground-primary"
                  onClick={() => setSetupStep(3)}
                >
                  Continue <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}
          {setupStep === 3 && (
            <div className="playground-setup-body">
              <h1>Describe the task</h1>
              <p>
                Both candidates receive the same task and included references.
              </p>
              <label className="playground-setup-task">
                Task / Prompt
                <textarea
                  value={task}
                  onChange={(event) => setTask(event.target.value)}
                  placeholder="Describe what both candidates should accomplish"
                />
              </label>
              <div className="playground-setup-actions">
                <label>
                  Provider{" "}
                  <select
                    aria-label="Setup provider"
                    value={providerId ?? ""}
                    onChange={(event) =>
                      setProviderId(Number(event.target.value))
                    }
                  >
                    <option value="">Select provider</option>
                    {providers.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.model}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="icon-action"
                  aria-label="Provider settings"
                  onClick={onSettings}
                >
                  <Settings size={16} />
                </button>
              </div>
              <div className="playground-setup-footer">
                <button onClick={() => setSetupStep(0)}>Open playground</button>
                <button
                  className="playground-primary"
                  disabled={!canRun}
                  title="Run comparison (⌘↵)"
                  aria-keyshortcuts="Meta+Enter Control+Enter"
                  onClick={() => {
                    setSetupStep(0);
                    void run();
                  }}
                >
                  <Play size={14} /> Run comparison
                </button>
              </div>
            </div>
          )}
        </main>
      )}
      <main className="playground-main" hidden={setupStep > 0}>
        <header className="playground-toolbar">
          <span className="playground-heading-icon">
            <FlaskConical size={18} />
          </span>
          {editingTitle ? (
            <input
              className="playground-session-title-input"
              aria-label="Playground name"
              autoFocus
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={() => {
                onRenameSession(titleDraft.trim() || sessionName);
                setEditingTitle(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  setTitleDraft(sessionName);
                  setEditingTitle(false);
                }
              }}
            />
          ) : (
            <strong
              className="playground-session-title"
              title="Double-click to rename"
              onDoubleClick={() => {
                setTitleDraft(sessionName);
                setEditingTitle(true);
              }}
            >
              {sessionName}
            </strong>
          )}
          {tokens[0] !== undefined && tokens[1] !== undefined && (
            <small title="Estimated difference in instruction tokens">
              B − A: {(tokens[1] - tokens[0]).toLocaleString()} tokens
            </small>
          )}
          <span className="playground-spacer" />
          <button
            className="icon-action"
            title="Diff instructions A and B"
            aria-label="Diff instructions A and B"
            aria-pressed={showInstructionDiff}
            onClick={() => {
              setShowInstructionDiff((value) => !value);
              setViews(["instruction", "instruction"]);
            }}
          >
            <GitCompareArrows size={17} />
          </button>
          <label className="playground-pass-select" title="Pass history">
            <select
              aria-label="Select pass"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              {passes.length === 0 && <option value="">No passes</option>}
              {passes.map((item, index) => (
                <option value={item.id} key={item.id}>
                  Pass {index + 1}
                  {index === passes.length - 1 ? " (latest)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            className="icon-action"
            aria-label="Pass actions"
            title="Pass actions"
            disabled={!pass}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setPassMenu({ x: rect.left, y: rect.bottom });
            }}
          >
            <MoreHorizontal size={17} />
          </button>
        </header>
        {stale && (
          <p className="playground-notice">
            Inputs changed since Pass{" "}
            {passes.findIndex((item) => item.id === selected) + 1}.
          </p>
        )}
        {error && (
          <p role="alert" className="playground-notice">
            {error} <button onClick={() => setError("")}>Dismiss</button>
          </p>
        )}
        {referenceChanges.error && (
          <p role="alert" className="playground-notice">
            {referenceChanges.error}
          </p>
        )}
        {pass && showInputs && (
          <details className="playground-inputs" open>
            <summary>
              Pass inputs · {pass.provider.name} · {pass.provider.model}
            </summary>
            <details>
              <summary>Instruction A</summary>
              <textarea
                className="playground-raw"
                data-instruction="0"
                readOnly
                value={pass.instructions[0]}
                aria-label="Pass instruction A"
              />
            </details>
            <details>
              <summary>Instruction B</summary>
              <textarea
                className="playground-raw"
                data-instruction="1"
                readOnly
                value={pass.instructions[1]}
                aria-label="Pass instruction B"
              />
            </details>
            <details>
              <summary>Task</summary>
              <pre>{pass.task}</pre>
            </details>
            {pass.analysisCriteria !== undefined && (
              <details>
                <summary>Analysis evaluation criteria</summary>
                <pre>{pass.analysisCriteria || "None"}</pre>
              </details>
            )}
            {pass.references.map((item) => (
              <details key={item.id}>
                <summary>{referenceLabel(item)}</summary>
                <pre>{item.content}</pre>
              </details>
            ))}
          </details>
        )}
        {pass && showResponseDiff && (
          <div
            className="playground-response-diff"
            aria-label="Response text diff"
          >
            {diffLines(pass.responses[0].text, pass.responses[1].text).map(
              (part, index) => (
                <span
                  key={index}
                  className={
                    part.added ? "added" : part.removed ? "removed" : undefined
                  }
                >
                  {part.value}
                </span>
              ),
            )}
          </div>
        )}
        <div className="playground-stage">
          {pass && showAnalysis && (pass.analysis || pass.analysisRequest) && (
            <AnalysisInspector
              key={pass.analysis?.id ?? pass.id}
              result={
                pass.analysis &&
                parseAnalysis(pass.analysis.text, pass.instructions, [
                  pass.responses[0].text,
                  pass.responses[1].text,
                ])
              }
              status={
                pass.analysisRequest?.status ?? pass.analysis?.status ?? ""
              }
              outdated={
                pass.analysis !== undefined &&
                pass.analysisCriteria !== pass.criteria
              }
              preference={pass.preference}
              onPreference={(preference) =>
                setPasses((items) =>
                  items.map((item) =>
                    item.id === pass.id ? { ...item, preference } : item,
                  ),
                )
              }
              onClose={() => setShowAnalysis(false)}
              onRefresh={() => void analyze()}
              onCancel={() => {
                if (pass.analysisRequest) {
                  cancelledRequests.current.add(pass.analysisRequest.id);
                  void library.cancelAI(pass.analysisRequest.id);
                }
              }}
              onEvidence={(index, source, excerpt) =>
                source === "response"
                  ? navigateEvidence(index, excerpt)
                  : navigateInstruction(index, excerpt)
              }
            />
          )}
          <div className="playground-panes" ref={panes}>
            {([0, 1] as const).map((index) => {
              return (
                <section
                  className={`playground-pane${dropTarget === String(index) ? " drop-active" : ""}`}
                  key={index}
                  data-pane={index}
                  data-playground-drop={index}
                  style={{
                    width: `calc(${index === 0 ? paneWidth : 100 - paneWidth}% - 4px)`,
                  }}
                >
                  <div className="playground-candidate-header">
                    <span className={`playground-badge candidate-${index}`}>
                      {index === 0 ? "A" : "B"}
                    </span>
                    <strong
                      title={
                        configured[index] ? candidateNames[index] : undefined
                      }
                    >
                      {configured[index]
                        ? candidateNames[index]
                        : "No instructions"}
                    </strong>
                    {configured[index] && (
                      <small>
                        {instructions[index]
                          ? `~${(tokens[index] ?? 0).toLocaleString()}`
                          : "0"}{" "}
                        tokens
                      </small>
                    )}
                    <button
                      className="icon-action"
                      aria-label={`Candidate ${index === 0 ? "A" : "B"} actions`}
                      onClick={(event) => {
                        const rect =
                          event.currentTarget.getBoundingClientRect();
                        setCandidateMenu({
                          index,
                          x: rect.left,
                          y: rect.bottom,
                        });
                      }}
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </div>
                  <div
                    className="playground-tabs"
                    role="tablist"
                    aria-label={`Pane ${index === 0 ? "A" : "B"} views`}
                  >
                    <button
                      role="tab"
                      aria-selected={views[index] === "instruction"}
                      className={views[index] === "instruction" ? "active" : ""}
                      onClick={() => show(index, "instruction")}
                    >
                      <FileText size={14} /> Instructions
                    </button>
                    {referenceTabs[index].map((id) => {
                      const reference = references.find(
                        (item) => item.id === id,
                      );
                      return (
                        reference && (
                          <div
                            className={`playground-reference-tab${views[index] === `reference:${id}` ? " active" : ""}`}
                            key={id}
                          >
                            <button
                              role="tab"
                              aria-selected={views[index] === `reference:${id}`}
                              title={reference.path}
                              onClick={() => show(index, `reference:${id}`)}
                            >
                              {/\.(md|mdx|txt)$/i.test(reference.name) ? (
                                <FileText size={14} />
                              ) : (
                                <CodeXml size={14} />
                              )}
                              {reference.name.split(/[\\/]/).pop()}
                            </button>
                            <button
                              className="icon-action"
                              aria-label={`Close ${reference.name} tab`}
                              onClick={() => {
                                setReferenceTabs(
                                  (previous) =>
                                    previous.map((tabs, i) =>
                                      i === index
                                        ? tabs.filter((tab) => tab !== id)
                                        : tabs,
                                    ) as Pair<string[]>,
                                );
                                if (views[index] === `reference:${id}`)
                                  show(index, "instruction");
                              }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )
                      );
                    })}
                    <button
                      role="tab"
                      aria-selected={views[index] === "response"}
                      className={views[index] === "response" ? "active" : ""}
                      onClick={() => show(index, "response")}
                    >
                      Response
                    </button>
                  </div>
                  <div
                    className="playground-instruction"
                    hidden={views[index] !== "instruction"}
                  >
                    {!configured[index] && (
                      <div className="playground-candidate-empty">
                        <span
                          className="playground-candidate-illustration"
                          aria-hidden="true"
                        >
                          <FileText size={42} strokeWidth={1.4} />
                          <FlaskConical size={16} />
                        </span>
                        <strong>Choose instructions</strong>
                        <small>
                          Choose a file, browse your library, or enter custom
                          text.
                        </small>
                        <div className="playground-candidate-primary">
                          <button
                            className="playground-primary"
                            onClick={() => void choose(index)}
                          >
                            <FolderOpen size={15} /> Choose file
                          </button>
                          <button
                            className="playground-candidate-remote"
                            aria-label="Open remote document"
                            title="Open remote document"
                            onClick={() => setRemoteTarget(index)}
                          >
                            <Globe size={16} />
                          </button>
                        </div>
                        <div>
                          <button onClick={() => setCandidateQuickOpen(index)}>
                            <Library size={15} /> Library
                          </button>
                          <button
                            onClick={() =>
                              setConfigured(
                                (previous) =>
                                  previous.map((value, i) =>
                                    i === index ? true : value,
                                  ) as Pair<boolean>,
                              )
                            }
                          >
                            <Pencil size={15} /> Custom text
                          </button>
                        </div>
                      </div>
                    )}
                    <div
                      className="playground-editor-container"
                      hidden={!configured[index]}
                    >
                      <MarkdownEditor
                        key={revisions[index]}
                        initial={instructions[index]}
                        readOnly={false}
                        editorRef={index === 0 ? editorA : editorB}
                        diff={diffProps?.[index]}
                        onScroll={
                          instructionDiff
                            ? (fraction) =>
                                (index === 0
                                  ? editorB
                                  : editorA
                                ).current?.scrollToFraction(fraction)
                            : undefined
                        }
                        label={`Candidate ${index === 0 ? "A" : "B"}`}
                        onEdit={(text) => {
                          setConfigured(
                            (previous) =>
                              previous.map((value, i) =>
                                i === index ? true : value,
                              ) as Pair<boolean>,
                          );
                          setInstructions(
                            (previous) =>
                              previous.map((value, i) =>
                                i === index ? text : value,
                              ) as Pair<string>,
                          );
                        }}
                      />
                    </div>
                  </div>
                  {!pass && views[index] === "response" && (
                    <div className="empty-state">
                      <MessageSquare size={26} aria-hidden="true" />
                      <strong>No response yet</strong>
                      <span>Run a comparison to see a response here.</span>
                    </div>
                  )}
                  {pass && (
                    <div
                      className="playground-response"
                      hidden={views[index] !== "response"}
                    >
                      <div className="playground-response-toolbar">
                        <small>
                          {pass.responses[index]!.status === "Running" && (
                            <LoaderCircle
                              className="playground-loading"
                              size={13}
                            />
                          )}
                          {pass.responses[index]!.status}
                          {pass.responses[index]!.finishedAt &&
                            ` · ${((pass.responses[index]!.finishedAt! - pass.responses[index]!.startedAt) / 1000).toFixed(1)}s`}
                          {pass.responses[index]!.usage?.output !== undefined &&
                            ` · ${pass.responses[index]!.usage!.output} output tokens`}
                        </small>
                        <span className="playground-spacer" />
                        <button
                          className="icon-action"
                          aria-label="Copy response"
                          title="Copy response"
                          disabled={passRunning}
                          onClick={() =>
                            void writeText(pass.responses[index]!.text).catch(
                              (reason) => setError(String(reason)),
                            )
                          }
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          className="icon-action"
                          disabled={passRunning}
                          aria-label={
                            rawResponses[index]
                              ? "Show rendered Markdown"
                              : "Show Markdown source"
                          }
                          title={
                            rawResponses[index]
                              ? "Show rendered Markdown"
                              : "Show Markdown source"
                          }
                          onClick={() =>
                            setRawResponses(
                              (previous) =>
                                previous.map((value, i) =>
                                  i === index ? !value : value,
                                ) as Pair<boolean>,
                            )
                          }
                        >
                          <CodeXml size={15} />
                        </button>
                        {passRunning ? (
                          <button
                            className="icon-action"
                            aria-label="Response details"
                            title="Response details"
                            disabled
                          >
                            <Info size={15} />
                          </button>
                        ) : (
                          <details className="playground-info">
                            <summary
                              aria-label="Response details"
                              title="Response details"
                            >
                              <Info size={15} />
                            </summary>
                            <div>
                              Provider-reported usage
                              <br />
                              Input:{" "}
                              {pass.responses[index]!.usage?.input ??
                                "Unavailable"}
                              <br />
                              Output:{" "}
                              {pass.responses[index]!.usage?.output ??
                                "Unavailable"}
                              <br />
                              Total:{" "}
                              {pass.responses[index]!.usage?.total ??
                                "Unavailable"}
                            </div>
                          </details>
                        )}
                      </div>
                      {!pass.responses[index]!.text &&
                      pass.responses[index]!.status !== "Running" ? (
                        <div className="empty-state">
                          <MessageSquare size={26} aria-hidden="true" />
                          <strong>No response</strong>
                        </div>
                      ) : rawResponses[index] ? (
                        <textarea
                          className="playground-raw"
                          data-response={index}
                          readOnly
                          value={pass.responses[index]!.text}
                          aria-label={`Response ${index === 0 ? "A" : "B"} Markdown`}
                        />
                      ) : (
                        <RenderedResponse
                          text={pass.responses[index]!.text}
                          onError={(reason) => setError(String(reason))}
                        />
                      )}
                    </div>
                  )}
                  {referenceTabs[index].map((id) => {
                    const reference = references.find((item) => item.id === id);
                    return (
                      reference && (
                        <div
                          className="playground-reference-preview"
                          key={id}
                          hidden={views[index] !== `reference:${id}`}
                        >
                          <small title="Temporary shared reference snapshot, read-only">
                            <span>
                              {reference.source?.kind === "directory"
                                ? reference.source.relative
                                : reference.path}
                            </span>
                            <LockKeyhole size={13} />
                          </small>
                          <MarkdownEditor
                            key={`${reference.id}:${reference.revision ?? 0}`}
                            initial={reference.content}
                            readOnly
                            onEdit={() => {}}
                            label={`Reference ${reference.name}`}
                            language={
                              /\.(tsx?|mts|cts)$/i.test(reference.name)
                                ? "typescript"
                                : /\.(jsx?|mjs|cjs)$/i.test(reference.name)
                                  ? "javascript"
                                  : /\.css$/i.test(reference.name)
                                    ? "css"
                                    : /\.html?$/i.test(reference.name)
                                      ? "html"
                                      : /\.(md|mdx)$/i.test(reference.name)
                                        ? "markdown"
                                        : "text"
                            }
                          />
                        </div>
                      )
                    );
                  })}
                  {index === 0 && (
                    <div
                      className="playground-pane-resize"
                      role="separator"
                      aria-label="Resize editor panes"
                      aria-orientation="vertical"
                      aria-valuenow={Math.round(paneWidth)}
                      aria-valuemin={20}
                      aria-valuemax={80}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (
                          event.key === "ArrowLeft" ||
                          event.key === "ArrowRight"
                        ) {
                          event.preventDefault();
                          setPaneWidth((width) =>
                            Math.max(
                              20,
                              Math.min(
                                80,
                                width + (event.key === "ArrowLeft" ? -2 : 2),
                              ),
                            ),
                          );
                        }
                      }}
                      onPointerDown={(event) => {
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onPointerMove={(event) => {
                        if (
                          !event.currentTarget.hasPointerCapture(
                            event.pointerId,
                          )
                        )
                          return;
                        const bounds = panes.current?.getBoundingClientRect();
                        if (bounds)
                          setPaneWidth(
                            Math.max(
                              20,
                              Math.min(
                                80,
                                ((event.clientX - bounds.left) / bounds.width) *
                                  100,
                              ),
                            ),
                          );
                      }}
                    />
                  )}
                </section>
              );
            })}
          </div>
        </div>
        <div className="playground-composer-area">
          <div className="playground-composer">
            <textarea
              id={taskId}
              aria-label="Task"
              value={task}
              onChange={(event) => setTask(event.target.value)}
              placeholder="Describe what both candidates should accomplish…"
            />
            {showCriteria && (
              <label className="playground-criteria">
                Evaluation criteria (optional)
                <textarea
                  value={pass?.criteria ?? criteria}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCriteria(value);
                    if (pass)
                      setPasses((items) =>
                        items.map((item) =>
                          item.id === pass.id
                            ? { ...item, criteria: value }
                            : item,
                        ),
                      );
                  }}
                  placeholder="What makes a response useful for this task?"
                />
                <small>
                  Only sent to the evaluator, not the candidates. Changes
                  require a new analysis.
                </small>
                {pass?.analysisCriteria !== undefined &&
                  pass.analysisCriteria !== pass.criteria && (
                    <small>
                      Previous analysis criteria:{" "}
                      {pass.analysisCriteria || "None"}
                    </small>
                  )}
              </label>
            )}
            <div className="playground-composer-toolbar">
              <label className="playground-provider">
                <span>
                  {provider
                    ? `${provider.name.replace(/\s*\([^)]*\)/g, "")} · ${provider.model}`
                    : "Select provider"}
                </span>
                <select
                  aria-label="Provider and model"
                  value={providerId ?? ""}
                  onChange={(event) =>
                    setProviderId(Number(event.target.value))
                  }
                >
                  <option value="">Select provider</option>
                  {providers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.model}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="icon-action"
                aria-label="Provider settings"
                title="Provider settings"
                onClick={onSettings}
              >
                <Settings size={16} />
              </button>
              <small>
                A ~{((tokens[0] ?? 0) + (tokens[2] ?? 0) + 16).toLocaleString()}{" "}
                · B ~
                {((tokens[1] ?? 0) + (tokens[2] ?? 0) + 16).toLocaleString()}{" "}
                tokens
              </small>
              <details className="playground-info">
                <summary
                  aria-label="Context information"
                  title="Context information"
                >
                  <Info size={15} />
                </summary>
                <div>
                  Estimated input includes message overhead. Model context limit
                  and output reserve are unknown. References are temporary
                  snapshots. Local cleanup does not control provider retention.
                </div>
              </details>
              <span className="playground-spacer" />
              <button
                className="icon-action"
                aria-label="Evaluation criteria"
                title="Evaluation criteria"
                aria-expanded={showCriteria}
                onClick={() => setShowCriteria((value) => !value)}
              >
                <ListChecks size={16} />
              </button>
              <span title={!pass ? "Run a comparison first." : undefined}>
                <button
                  className="playground-analyze playground-primary"
                  disabled={
                    !pass ||
                    (!pass.responses.every(
                      (response) => response.status === "Completed",
                    ) &&
                      !pass.analysis &&
                      !pass.analysisRequest)
                  }
                  aria-label={
                    pass?.analysis || pass?.analysisRequest
                      ? "Differences"
                      : "Analyze differences"
                  }
                  title={
                    !pass
                      ? "Run a comparison first."
                      : pass.analysis || pass.analysisRequest
                        ? "Show or hide analysis"
                        : "Analyze differences"
                  }
                  onClick={() =>
                    pass?.analysis || pass?.analysisRequest
                      ? setShowAnalysis((value) => !value)
                      : void analyze()
                  }
                >
                  <Sparkles size={15} />
                  <span>
                    {pass?.analysis || pass?.analysisRequest
                      ? "Differences"
                      : "Analyze differences"}
                  </span>
                </button>
              </span>
              {running ? (
                <button
                  onClick={() => {
                    for (const item of passes)
                      for (const response of item.responses)
                        if (response.status === "Running") {
                          cancelledRequests.current.add(response.id);
                          void library.cancelAI(response.id);
                        }
                  }}
                >
                  Stop
                </button>
              ) : (
                <button
                  className="playground-run"
                  disabled={!canRun}
                  onClick={() => void run()}
                  title="Compare (⌘↵)"
                  aria-keyshortcuts="Meta+Enter Control+Enter"
                >
                  <Play size={14} /> Compare
                </button>
              )}
            </div>
          </div>
          <small className="playground-disclosure">
            {provider &&
            /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(
              provider.endpoint,
            )
              ? "Local inference"
              : "Remote inference"}{" "}
            · Instructions and shared references are sent to{" "}
            {provider?.name.replace(/\s*\([^)]*\)/g, "") ||
              "the selected provider"}
            . Text responses only; source files are not modified or executed.
          </small>
        </div>
      </main>
      {exportText !== undefined && (
        <ExportDialog
          content={exportText}
          onClose={() => setExportText(undefined)}
        />
      )}
      {saveBlueprint !== undefined && (
        <CreateTemplate
          kind="blueprint"
          currentName="candidate"
          copyCurrent
          blueprints={[]}
          onClose={() => setSaveBlueprint(undefined)}
          onCreate={(name, copy) => {
            void library
              .create(name, copy ? saveBlueprint : "", "blueprint")
              .then(() => {
                setSaveBlueprint(undefined);
                onCreated();
              })
              .catch((reason) => setError(String(reason)));
          }}
        />
      )}
      {remoteTarget !== undefined && (
        <SourcePreview
          onClose={() => setRemoteTarget(undefined)}
          onOpen={(source) => {
            const target = remoteTarget;
            setRemoteTarget(undefined);
            void (async () => {
              if (target === "reference")
                setReferences((items) => [
                  ...items,
                  {
                    id: crypto.randomUUID(),
                    name: source.path.split("/").pop() || source.path,
                    path: source.source_url,
                    content: source.content,
                    included: true,
                    source: { kind: "remote", url: source.source_url },
                  },
                ]);
              else if (
                !currentInstructions.current[target] ||
                (await ask("Replace this instruction draft?", {
                  kind: "warning",
                }))
              )
                replace(
                  target,
                  source.content,
                  source.path.split("/").pop() || source.path,
                );
            })();
          }}
        />
      )}
      {scratch !== undefined && (
        <dialog
          ref={scratchDialog}
          aria-label="Add text reference"
          onCancel={() => setScratch(undefined)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!scratch.trim()) return;
              const id = crypto.randomUUID();
              setReferences((items) => [
                ...items,
                {
                  id,
                  name: "Text reference",
                  path: "Text reference",
                  content: scratch,
                  included: true,
                },
              ]);
              setScratch(undefined);
            }}
          >
            <h2>Add text reference</h2>
            <textarea
              autoFocus
              value={scratch}
              onChange={(event) => setScratch(event.target.value)}
            />
            <div className="actions">
              <button type="button" onClick={() => setScratch(undefined)}>
                Cancel
              </button>
              <button type="submit" disabled={!scratch.trim()}>
                Add
              </button>
            </div>
          </form>
        </dialog>
      )}
      {quickOpen && (
        <QuickOpen
          entries={entries}
          recents={recents}
          access={access}
          defaultReference={false}
          canReference={false}
          onOpen={async () => {}}
          onAdd={addQuickReference}
          addedKeys={references
            .filter((item) => item.included)
            .flatMap((item) =>
              item.source?.kind === "library"
                ? [`library:${item.source.id}`]
                : item.source?.kind === "file" ||
                    item.source?.kind === "directory"
                  ? [`file:${item.path}`]
                  : [],
            )}
          onClose={() => setQuickOpen(false)}
        />
      )}
      {candidateQuickOpen !== undefined && (
        <QuickOpen
          entries={entries}
          recents={recents}
          access={access}
          defaultReference={false}
          canReference={false}
          onClose={() => setCandidateQuickOpen(undefined)}
          onOpen={async (item) => {
            const index = candidateQuickOpen;
            let content: string;
            let name = item.name;
            if (item.entry) {
              const document = await library.read(item.entry.id);
              content = document.content;
              name = document.entry.name;
            } else if (item.path) {
              const imported = await library.importPlaygroundPaths([item.path]);
              if (
                imported.files.length !== 1 ||
                imported.skipped_binary ||
                imported.files[0]?.root !== null
              )
                throw new Error("Choose one text file.");
              content = imported.files[0]!.content;
            } else return;
            if (
              currentInstructions.current[index] &&
              !(await ask("Replace this instruction draft?", {
                kind: "warning",
              }))
            )
              return;
            replace(index, content, name);
          }}
        />
      )}
      {addMenu && (
        <TemplateMenu
          name="Shared context"
          x={addMenu.x}
          y={addMenu.y}
          onClose={() => setAddMenu(undefined)}
          actions={[
            {
              label: "Choose files…",
              icon: FileText,
              onSelect: () => {
                setAddMenu(undefined);
                void addFiles();
              },
            },
            {
              label: "Choose folder…",
              icon: FolderOpen,
              onSelect: () => {
                setAddMenu(undefined);
                void addDirectory();
              },
            },
            {
              label: "Add from library…",
              icon: Library,
              onSelect: () => {
                setAddMenu(undefined);
                setQuickOpen(true);
              },
            },
            {
              label: "Add remote document…",
              icon: Layers,
              onSelect: () => {
                setAddMenu(undefined);
                setRemoteTarget("reference");
              },
            },
            {
              label: "Add text reference…",
              icon: FileText,
              onSelect: () => {
                setAddMenu(undefined);
                setScratch("");
              },
            },
          ]}
        />
      )}
      {passMenu && pass && (
        <TemplateMenu
          name="Pass"
          x={passMenu.x}
          y={passMenu.y}
          width={220}
          onClose={() => setPassMenu(undefined)}
          actions={[
            {
              label: showInputs ? "Hide pass inputs" : "Show pass inputs",
              icon: FileText,
              onSelect: () => {
                setShowInputs((value) => !value);
                setPassMenu(undefined);
              },
            },
            {
              label: showResponseDiff
                ? "Hide response diff"
                : "Show response diff",
              icon: GitCompareArrows,
              onSelect: () => {
                setShowResponseDiff((value) => !value);
                setPassMenu(undefined);
              },
            },
            {
              label: "Restore instructions",
              icon: History,
              onSelect: () => {
                setPassMenu(undefined);
                void (async () => {
                  if (
                    await ask(
                      "Replace both current instruction drafts with this pass?",
                      { kind: "warning" },
                    )
                  ) {
                    replace(0, pass.instructions[0]);
                    replace(1, pass.instructions[1]);
                    setViews(["instruction", "instruction"]);
                  }
                })();
              },
            },
          ]}
        />
      )}
      {referenceMenu && (
        <TemplateMenu
          name={referenceMenu.item.name}
          x={referenceMenu.x}
          y={referenceMenu.y}
          width={220}
          onClose={() => setReferenceMenu(undefined)}
          actions={[
            ...(setupStep === 0
              ? [
                  {
                    label: "Open in both panes",
                    icon: PanelsLeftRight,
                    onSelect: () => {
                      openReference(referenceMenu.item.id);
                      setReferenceMenu(undefined);
                    },
                  },
                  {
                    label: "Open in pane A",
                    icon: PanelLeft,
                    onSelect: () => {
                      openReference(referenceMenu.item.id, 0);
                      setReferenceMenu(undefined);
                    },
                  },
                  {
                    label: "Open in pane B",
                    icon: PanelRight,
                    onSelect: () => {
                      openReference(referenceMenu.item.id, 1);
                      setReferenceMenu(undefined);
                    },
                  },
                ]
              : [
                  {
                    label: "Preview",
                    icon: FileText,
                    onSelect: () => {
                      setSetupPreview(referenceMenu.item);
                      setReferenceMenu(undefined);
                    },
                  },
                ]),
            {
              label: referenceMenu.item.included
                ? "Exclude from context"
                : "Include in context",
              icon: Check,
              onSelect: () => {
                setReferences((items) =>
                  items.map((item) =>
                    item.id === referenceMenu.item.id
                      ? { ...item, included: !item.included }
                      : item,
                  ),
                );
                setReferenceMenu(undefined);
              },
            },
            ...(referenceMenu.item.source && !running
              ? [
                  {
                    label: "Refresh from source",
                    icon: RefreshCw,
                    onSelect: () => {
                      void referenceChanges.refresh(referenceMenu.item);
                      setReferenceMenu(undefined);
                    },
                  },
                ]
              : []),
            ...(referenceMenu.item.source &&
            referenceMenu.item.source.kind !== "remote"
              ? [
                  {
                    label: showFileInManagerLabel,
                    icon: FolderSearch,
                    onSelect: () => {
                      const path = referenceMenu.item.path;
                      setReferenceMenu(undefined);
                      void showFileInManager(path).catch((reason) =>
                        setError(`Cannot show file: ${String(reason)}`),
                      );
                    },
                  },
                  {
                    label: "Copy file path",
                    icon: Copy,
                    onSelect: () => {
                      const path = referenceMenu.item.path;
                      setReferenceMenu(undefined);
                      void copyFilePath(path).catch((reason) =>
                        setError(`Cannot copy file path: ${String(reason)}`),
                      );
                    },
                  },
                ]
              : []),
            {
              label: "Remove from context",
              icon: Trash2,
              onSelect: () => {
                void removeReference(referenceMenu.item.id);
                setReferenceMenu(undefined);
              },
            },
          ]}
        />
      )}
      {candidateMenu && (
        <TemplateMenu
          name={`Candidate ${candidateMenu.index === 0 ? "A" : "B"}`}
          x={candidateMenu.x}
          y={candidateMenu.y}
          width={200}
          onClose={() => setCandidateMenu(undefined)}
          actions={[
            {
              label: "Export…",
              icon: Download,
              onSelect: () => {
                setExportText(instructions[candidateMenu.index]);
                setCandidateMenu(undefined);
              },
            },
            {
              label: "Save as blueprint",
              icon: Save,
              onSelect: () => {
                setSaveBlueprint(instructions[candidateMenu.index]);
                setCandidateMenu(undefined);
              },
            },
            ...(configured[candidateMenu.index]
              ? [
                  {
                    label: "Clear",
                    icon: Trash2,
                    onSelect: () => {
                      const index = candidateMenu.index;
                      setCandidateMenu(undefined);
                      void (async () => {
                        if (
                          currentInstructions.current[index] &&
                          !(await ask("Clear this instruction draft?", {
                            kind: "warning",
                          }))
                        )
                          return;
                        replace(index, "");
                        setConfigured(
                          (previous) =>
                            previous.map((value, i) =>
                              i === index ? false : value,
                            ) as Pair<boolean>,
                        );
                        show(index, "instruction");
                      })();
                    },
                  },
                ]
              : []),
          ]}
        />
      )}
      {setupPreview && (
        <ReferencePreview
          reference={setupPreview}
          name={setupPreview.name.split(/[\\/]/).pop() || setupPreview.name}
          onClose={() => setSetupPreview(undefined)}
        />
      )}
      {active && referenceChanges.changes.length > 0 && (
        <ReferenceChangesDialog
          changes={referenceChanges.changes}
          onKeep={referenceChanges.keep}
          onUpdate={() => void referenceChanges.update()}
        />
      )}
    </div>
  );
}

export function Playground({
  entries,
  recents,
  access,
  active,
  onCreated,
  onSettings,
  settingsRevision,
}: {
  entries: Entry[];
  recents: string[];
  access: string[];
  active: boolean;
  onCreated: () => void;
  onSettings: () => void;
  settingsRevision: number;
}) {
  const [sessions, setSessions] = useState<
    { id: string; name: string; setupStep: SetupStep }[]
  >([]);
  const [selected, setSelected] = useState<string>();
  const [introduction, setIntroduction] = useState(
    () => !preferences().playgroundIntroductionDismissed,
  );
  const [actionsMenu, setActionsMenu] = useState<{ x: number; y: number }>();
  const [sessionMenu, setSessionMenu] = useState<{
    id: string;
    x: number;
    y: number;
  }>();
  const [renaming, setRenaming] = useState<{ id: string; name: string }>();
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  async function removePlayground(id: string) {
    if (
      !(await ask("Discard this Playground and its drafts and passes?", {
        kind: "warning",
      }))
    )
      return;
    const remaining = sessionsRef.current.filter(
      (session) => session.id !== id,
    );
    setSessions(remaining);
    setSelected((current) => (current === id ? remaining[0]?.id : current));
  }

  function newPlayground() {
    const next = crypto.randomUUID();
    setSessions((items) => [
      ...items,
      { id: next, name: `Playground ${items.length + 1}`, setupStep: 0 },
    ]);
    setSelected(next);
  }
  function actionsButton() {
    return (
      <button
        className="icon-action"
        aria-label="Playground actions"
        title="Playground actions"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setActionsMenu({ x: rect.left, y: rect.bottom });
        }}
      >
        <MoreHorizontal size={16} />
      </button>
    );
  }
  return (
    <>
      {!selected && (
        <div
          className="playground-session playground-welcome-shell"
          hidden={!active}
        >
          <div className="playground-sessions">
            <strong>Playground</strong>
            {actionsButton()}
            <button
              className="icon-action"
              aria-label="New playground"
              onClick={newPlayground}
            >
              <Plus size={16} />
            </button>
          </div>
          <aside className="playground-welcome-sidebar">
            <span>Recent</span>
            <div className="playground-recent">
              {sessions.map((session) => (
                <button
                  key={session.id}
                  onClick={() => setSelected(session.id)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setSessionMenu({
                      id: session.id,
                      x: event.clientX,
                      y: event.clientY,
                    });
                  }}
                >
                  <span className="playground-session-dot" />
                  {session.name}
                </button>
              ))}
            </div>
          </aside>
          <main className="playground-welcome">
            <div className="playground-welcome-icon">
              <FlaskConical size={32} />
            </div>
            <h1>Instruction Playground</h1>
            <p>
              Compare and improve instruction files by running the same task
              with shared reference files.
            </p>
            <button className="playground-primary" onClick={newPlayground}>
              <Plus size={17} /> New Playground
            </button>
            <div className="playground-welcome-features">
              <div>
                <FileText size={19} />
                <strong>Compare instructions</strong>
                <small>AGENTS.md, CLAUDE.md…</small>
              </div>
              <div>
                <FolderOpen size={19} />
                <strong>Use project context</strong>
                <small>Add files, folders or documents</small>
              </div>
              <div>
                <Sparkles size={19} />
                <strong>Iterate and improve</strong>
                <small>Run, compare, refine</small>
              </div>
            </div>
          </main>
        </div>
      )}
      {sessions.map((session, index) => (
        <div
          className="playground-session"
          hidden={!active || selected !== session.id}
          key={session.id}
        >
          <div className="playground-sessions">
            <strong>Playground</strong>
            {actionsButton()}
            <button
              className="icon-action"
              aria-label="New playground"
              onClick={newPlayground}
            >
              <Plus size={16} />
            </button>
            <button
              className="icon-action"
              aria-label={`Discard Playground ${index + 1}`}
              onClick={() => void removePlayground(session.id)}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <Workspace
            entries={entries}
            recents={recents}
            access={access}
            active={active && selected === session.id}
            onCreated={onCreated}
            onSettings={onSettings}
            settingsRevision={settingsRevision}
            sessions={sessions}
            sessionId={session.id}
            onSelectSession={setSelected}
            onSessionContextMenu={(id, x, y) => setSessionMenu({ id, x, y })}
            sessionName={session.name}
            onHome={() => setSelected(undefined)}
            setupStep={session.setupStep}
            setSetupStep={(setupStep) =>
              setSessions((items) =>
                items.map((item) =>
                  item.id === session.id ? { ...item, setupStep } : item,
                ),
              )
            }
            onRenameSession={(name) =>
              setSessions((items) =>
                items.map((item) =>
                  item.id === session.id ? { ...item, name } : item,
                ),
              )
            }
          />
        </div>
      ))}
      {active &&
        sessionMenu &&
        (() => {
          const session = sessions.find((item) => item.id === sessionMenu.id);
          return (
            session && (
              <TemplateMenu
                name={session.name}
                x={sessionMenu.x}
                y={sessionMenu.y}
                onClose={() => setSessionMenu(undefined)}
                actions={[
                  {
                    label: "Rename",
                    icon: Pencil,
                    onSelect: () => {
                      setSessionMenu(undefined);
                      setRenaming({ id: session.id, name: session.name });
                    },
                  },
                  {
                    label: "Remove",
                    icon: Trash2,
                    onSelect: () => {
                      setSessionMenu(undefined);
                      void removePlayground(session.id);
                    },
                  },
                ]}
              />
            )
          );
        })()}
      {active && renaming && (
        <RenameTemplate
          name={renaming.name}
          onClose={() => setRenaming(undefined)}
          onRename={(name) => {
            setSessions((items) =>
              items.map((item) =>
                item.id === renaming.id ? { ...item, name } : item,
              ),
            );
            setRenaming(undefined);
          }}
        />
      )}
      {active && actionsMenu && (
        <TemplateMenu
          name="Playground"
          x={actionsMenu.x}
          y={actionsMenu.y}
          width={210}
          onClose={() => setActionsMenu(undefined)}
          actions={[
            {
              label: "How Playground works",
              icon: Info,
              onSelect: () => {
                setActionsMenu(undefined);
                setIntroduction(true);
              },
            },
          ]}
        />
      )}
      {active && introduction && (
        <PlaygroundIntroduction
          onClose={() => {
            updatePreferences({ playgroundIntroductionDismissed: true });
            setIntroduction(false);
          }}
        />
      )}
    </>
  );
}
