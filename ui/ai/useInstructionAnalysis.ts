import { listen } from "@tauri-apps/api/event";
import { useCallback, useSyncExternalStore } from "react";
import { library } from "../library";
import { parseInstructionAnalysis } from "./instructionAnalysis";

type AnalysisPhase =
  "idle" | "running" | "cancelling" | "cancelled" | "failed" | "completed";

interface AnalysisState {
  report: string;
  revision: number;
  status: string;
  phase: AnalysisPhase;
  error: string;
  listening: boolean;
  base?: string;
}

interface AnalysisRequest {
  id: string;
  text: string;
  base: string;
  started: Promise<void>;
  cancelling: boolean;
  closed: boolean;
}

interface AnalysisSession {
  state: AnalysisState;
  request?: AnalysisRequest;
  unlisten?: () => void;
  connecting: boolean;
  listeners: Set<() => void>;
}

interface StreamEvent {
  id: string;
  kind: string;
  text: string;
}

const sessions = new Map<string, AnalysisSession>();

function getSession(documentKey: string) {
  let session = sessions.get(documentKey);
  if (!session) {
    session = {
      state: {
        report: "",
        revision: 0,
        status: "",
        phase: "idle",
        error: "",
        listening: false,
      },
      connecting: false,
      listeners: new Set(),
    };
    sessions.set(documentKey, session);
  }
  return session;
}

function update(session: AnalysisSession, changes: Partial<AnalysisState>) {
  session.state = { ...session.state, ...changes };
  session.listeners.forEach((listener) => listener());
}

function releaseListener(session: AnalysisSession) {
  if (session.listeners.size || session.request) return;
  session.unlisten?.();
  session.unlisten = undefined;
  if (session.state.listening) update(session, { listening: false });
}

function receive(session: AnalysisSession, payload: StreamEvent) {
  const current = session.request;
  if (!current || current.id !== payload.id) return;
  if (payload.kind === "chunk") {
    current.text += payload.text;
    return;
  }
  if (
    payload.kind !== "done" &&
    payload.kind !== "cancelled" &&
    payload.kind !== "error"
  )
    return;

  session.request = undefined;
  const completed =
    payload.kind === "done" && !!parseInstructionAnalysis(current.text);
  const cancelled = payload.kind === "cancelled";
  const error =
    payload.kind === "error"
      ? payload.text
      : payload.kind === "done" && !completed
        ? "The analysis response was not in the expected format."
        : "";
  update(session, {
    report: completed ? current.text : session.state.report,
    revision: completed ? session.state.revision + 1 : session.state.revision,
    status: completed
      ? "Analysis complete."
      : cancelled
        ? current.closed
          ? "Analysis cancelled when the document was closed."
          : "Analysis cancelled."
        : error,
    phase: completed ? "completed" : cancelled ? "cancelled" : "failed",
    base: completed ? current.base : session.state.base,
    error,
  });
  releaseListener(session);
}

function connect(session: AnalysisSession) {
  if (session.connecting || session.unlisten) return;
  session.connecting = true;
  void listen<StreamEvent>("ai-stream", ({ payload }) =>
    receive(session, payload),
  )
    .then((stop) => {
      session.connecting = false;
      if (!session.listeners.size && !session.request) {
        stop();
        return;
      }
      session.unlisten = stop;
      update(session, { listening: true });
    })
    .catch((reason) => {
      session.connecting = false;
      if (!session.listeners.size) return;
      const error = String(reason);
      update(session, { phase: "failed", status: error, error });
    });
}

async function cancelSession(session: AnalysisSession, closed = false) {
  const current = session.request;
  if (!current) return;
  if (current.cancelling) {
    if (closed) current.closed = true;
    return;
  }
  current.cancelling = true;
  current.closed = closed;
  update(session, { phase: "cancelling", status: "Cancelling…", error: "" });

  try {
    await current.started;
  } catch {
    return;
  }
  if (session.request !== current) return;
  try {
    await library.cancelAI(current.id);
  } catch (reason) {
    if (session.request !== current) return;
    current.cancelling = false;
    const error = String(reason);
    update(session, { phase: "running", status: error, error });
  }
}

function subscribe(session: AnalysisSession, listener: () => void) {
  session.listeners.add(listener);
  connect(session);
  return () => {
    session.listeners.delete(listener);
    if (session.listeners.size) return;
    if (session.request) void cancelSession(session, true);
    else releaseListener(session);
  };
}

async function startAnalysis(
  session: AnalysisSession,
  id: number,
  documentName: string,
  content: string,
) {
  if (
    session.request ||
    !session.state.listening ||
    !session.listeners.size ||
    !content.trim()
  )
    return;
  const requestId = crypto.randomUUID();
  const current: AnalysisRequest = {
    id: requestId,
    text: "",
    base: content,
    cancelling: false,
    closed: false,
    started: Promise.resolve().then(() =>
      library.analyzeInstructionFile({ id, requestId, documentName, content }),
    ),
  };
  session.request = current;
  update(session, {
    status: "Analyzing…",
    phase: "running",
    error: "",
  });
  try {
    await current.started;
  } catch (reason) {
    if (session.request !== current) return;
    session.request = undefined;
    const error = String(reason);
    update(session, {
      status: error,
      phase: "failed",
      error,
    });
    releaseListener(session);
  }
}

export function useInstructionAnalysis(documentKey: string) {
  const session = getSession(documentKey);
  const state = useSyncExternalStore(
    useCallback((listener) => subscribe(session, listener), [session]),
    useCallback(() => session.state, [session]),
  );

  return {
    ...state,
    busy: state.phase === "running" || state.phase === "cancelling",
    start: (id: number, documentName: string, content: string) =>
      startAnalysis(session, id, documentName, content),
    cancel: () => void cancelSession(session),
  };
}
