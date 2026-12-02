import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  useCallback,
  useRef,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import { groups, type Proposal } from "./changeGroups";
import {
  refinePending,
  reviewText,
  type Decision,
  type ReviewParts,
} from "./reviewRefinement";
import { parseProposal, type RequestSnapshot } from "./proposal";

export type AIRequestPhase =
  "idle" | "running" | "cancelling" | "cancelled" | "failed" | "completed";

interface SavedSession {
  proposal?: Proposal;
  decisions: Decision[];
  parts: ReviewParts;
  history: ReviewVersion[];
  requests: string[];
  status: string;
  stream: string;
  phase: AIRequestPhase;
  error: string;
  listening: boolean;
}

interface ReviewVersion {
  proposal: Proposal;
  parts: ReviewParts;
  decisions: Decision[];
  requests: string[];
}

interface StartRequest {
  providerId: number;
  template: string;
  context: Record<string, string>;
  snapshot: RequestSnapshot;
  instruction?: string;
  refinement?: ReviewVersion;
  onSuccess?: () => void;
}

interface ActiveRequest extends RequestSnapshot {
  id: string;
  text: string;
  registered: boolean;
  cancelRequested: boolean;
  instruction?: string;
  refinement?: ReviewVersion;
  onSuccess?: () => void;
}

interface RequestSession {
  documentKey: string;
  snapshot: SavedSession;
  request?: ActiveRequest;
  subscribers: Set<() => void>;
  stopListening?: () => void;
  pendingListener?: Promise<void>;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SavedSession;
}

const sessions = new Map<string, RequestSession>();

function updateSession(session: RequestSession, update: Partial<SavedSession>) {
  session.snapshot = { ...session.snapshot, ...update };
  session.subscribers.forEach((subscriber) => subscriber());
}

function stopIfUnused(session: RequestSession) {
  if (session.subscribers.size || session.request) return;
  const stop = session.stopListening;
  session.stopListening = undefined;
  if (stop) {
    stop();
    updateSession(session, { listening: false });
  }
}

function sendCancellation(session: RequestSession, current: ActiveRequest) {
  void invoke("ai_cancel", { requestId: current.id }).catch((reason) => {
    if (session.request !== current) return;
    current.cancelRequested = false;
    const error = String(reason);
    updateSession(session, { phase: "running", error, status: error });
  });
}

function cancelRequest(session: RequestSession) {
  const current = session.request;
  if (!current || current.cancelRequested) return;
  current.cancelRequested = true;
  updateSession(session, {
    phase: "cancelling",
    error: "",
    status: "Cancelling…",
  });
  if (current.registered) sendCancellation(session, current);
}

function handleStream(
  session: RequestSession,
  payload: { id: string; kind: string; text: string },
) {
  const current = session.request;
  if (!current || current.id !== payload.id) return;

  if (payload.kind === "chunk") {
    current.text += payload.text;
    updateSession(session, { stream: current.text });
    return;
  }
  if (
    payload.kind !== "done" &&
    payload.kind !== "cancelled" &&
    payload.kind !== "error"
  )
    return;

  session.request = undefined;
  if (payload.kind === "cancelled") {
    updateSession(session, {
      phase: "cancelled",
      error: "",
      status: "Generation cancelled.",
    });
  } else if (payload.kind === "error") {
    updateSession(session, {
      phase: "failed",
      error: payload.text,
      status: payload.text,
    });
  } else {
    try {
      const result = parseProposal(current.text, current);
      if (result.base === result.markdown) {
        updateSession(session, {
          phase: "completed",
          error: "",
          status: "No changes proposed.",
        });
      } else {
        if (current.refinement) {
          const previous = current.refinement;
          const revisedParts = refinePending(
            previous.parts,
            previous.decisions,
            result.markdown,
          );
          updateSession(session, {
            history: [...session.snapshot.history, previous],
            parts: revisedParts,
            decisions: previous.decisions,
            proposal: {
              ...previous.proposal,
              markdown: reviewText(revisedParts, previous.decisions),
              conflicts: result.conflicts,
            },
            requests: [...previous.requests, current.instruction || ""],
            phase: "completed",
            error: "",
            status: "Review the proposed changes.",
          });
        } else {
          const initialParts = groups(result.base, result.markdown);
          updateSession(session, {
            proposal: result,
            parts: initialParts,
            decisions: initialParts
              .filter((part) => part.change)
              .map(() => "pending"),
            history: [],
            requests: current.instruction?.trim() ? [current.instruction] : [],
            phase: "completed",
            error: "",
            status: "Review the proposed changes.",
          });
        }
        current.onSuccess?.();
      }
    } catch (reason) {
      if (!session.request) {
        const error = String(reason);
        updateSession(session, {
          phase: "failed",
          error,
          status: `The response could not be processed: ${error}`,
        });
      }
    }
  }
  stopIfUnused(session);
}

function ensureListening(session: RequestSession): Promise<void> {
  if (session.stopListening) return Promise.resolve();
  if (session.pendingListener) return session.pendingListener;

  session.pendingListener = listen<{
    id: string;
    kind: string;
    text: string;
  }>("ai-stream", ({ payload }) => handleStream(session, payload)).then(
    (stop) => {
      session.pendingListener = undefined;
      if (!session.subscribers.size && !session.request) {
        stop();
      } else {
        session.stopListening = stop;
        updateSession(session, { listening: true });
      }
    },
    (reason) => {
      session.pendingListener = undefined;
      if (session.subscribers.size || session.request) {
        const error = String(reason);
        updateSession(session, { error, status: error });
      }
      throw reason;
    },
  );
  return session.pendingListener;
}

function getSession(documentKey: string): RequestSession {
  const existing = sessions.get(documentKey);
  if (existing) return existing;

  const session: RequestSession = {
    documentKey,
    snapshot: {
      decisions: [],
      parts: [],
      history: [],
      requests: [],
      status: "",
      stream: "",
      phase: "idle",
      error: "",
      listening: false,
    },
    subscribers: new Set(),
    subscribe: (listener) => {
      session.subscribers.add(listener);
      void ensureListening(session).catch(() => {});
      return () => {
        session.subscribers.delete(listener);
        if (!session.subscribers.size) {
          if (session.request) cancelRequest(session);
          else stopIfUnused(session);
        }
      };
    },
    getSnapshot: () => session.snapshot,
  };
  sessions.set(documentKey, session);
  return session;
}

async function startRequest(
  session: RequestSession,
  {
    providerId,
    template,
    context,
    snapshot,
    instruction,
    refinement,
    onSuccess,
  }: StartRequest,
  owner: { current: string },
) {
  if (session.request) return;

  const current: ActiveRequest = {
    ...snapshot,
    id: crypto.randomUUID(),
    text: "",
    registered: false,
    cancelRequested: false,
    instruction,
    refinement,
    onSuccess: onSuccess
      ? () => {
          if (owner.current === session.documentKey && session.subscribers.size)
            onSuccess();
        }
      : undefined,
  };
  session.request = current;
  updateSession(session, {
    stream: "",
    status: "Generating…",
    phase: "running",
    error: "",
  });

  try {
    await ensureListening(session);
    await invoke("ai_start", {
      input: {
        id: providerId,
        requestId: current.id,
        operation: snapshot.operation,
        template,
        context,
      },
    });
    if (session.request !== current) return;
    current.registered = true;
    if (current.cancelRequested) sendCancellation(session, current);
  } catch (reason) {
    if (session.request !== current) return;
    session.request = undefined;
    const error = String(reason);
    updateSession(session, { phase: "failed", error, status: error });
    stopIfUnused(session);
  }
}

export function useAIRequest(documentKey: string) {
  const session = getSession(documentKey);
  const state = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );
  const owner = useRef(documentKey);
  owner.current = documentKey;

  const setStatus: Dispatch<SetStateAction<string>> = useCallback(
    (value) => {
      const status =
        typeof value === "function" ? value(session.snapshot.status) : value;
      if (status !== session.snapshot.status)
        updateSession(session, { status });
    },
    [session],
  );
  const setProposal: Dispatch<SetStateAction<Proposal | undefined>> =
    useCallback(
      (value) => {
        const proposal =
          typeof value === "function"
            ? value(session.snapshot.proposal)
            : value;
        if (proposal !== session.snapshot.proposal)
          updateSession(session, { proposal });
      },
      [session],
    );
  const setDecisions: Dispatch<SetStateAction<Decision[]>> = useCallback(
    (value) => {
      const decisions =
        typeof value === "function" ? value(session.snapshot.decisions) : value;
      if (decisions !== session.snapshot.decisions)
        updateSession(session, { decisions });
    },
    [session],
  );
  const previous = useCallback(() => {
    const version = session.snapshot.history.at(-1);
    if (!version) return;
    updateSession(session, {
      proposal: version.proposal,
      parts: version.parts,
      decisions: version.decisions,
      requests: version.requests,
      history: session.snapshot.history.slice(0, -1),
      status: "Restored previous proposal.",
    });
  }, [session]);
  const start = useCallback(
    (input: StartRequest) => startRequest(session, input, owner),
    [session],
  );
  const cancel = useCallback(() => cancelRequest(session), [session]);

  return {
    stream: state.stream,
    busy: state.phase === "running" || state.phase === "cancelling",
    listening: state.listening,
    status: state.status,
    phase: state.phase,
    error: state.error,
    setStatus,
    proposal: state.proposal,
    setProposal,
    decisions: state.decisions,
    setDecisions,
    parts: state.parts,
    history: state.history,
    requests: state.requests,
    previous,
    start,
    cancel,
  };
}
