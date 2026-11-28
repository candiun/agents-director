import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { groups, type Proposal } from "./changeGroups";
import {
  refinePending,
  reviewText,
  type Decision,
  type ReviewParts,
} from "./reviewRefinement";
import { parseProposal, type RequestSnapshot } from "./proposal";

interface SavedSession {
  proposal?: Proposal;
  decisions: Decision[];
  parts: ReviewParts;
  history: ReviewVersion[];
  requests: string[];
  status: string;
  stream: string;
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
  instruction?: string;
  refinement?: ReviewVersion;
  onSuccess?: () => void;
}

const sessions = new Map<string, SavedSession>();

export function useAIRequest(documentKey: string) {
  const [stream, setStream] = useState(
    () => sessions.get(documentKey)?.stream ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState(
    () => sessions.get(documentKey)?.status ?? "",
  );
  const [proposal, setProposal] = useState<Proposal | undefined>(
    () => sessions.get(documentKey)?.proposal,
  );
  const [decisions, setDecisions] = useState<Decision[]>(
    () => sessions.get(documentKey)?.decisions ?? [],
  );
  const [parts, setParts] = useState<ReviewParts>(
    () => sessions.get(documentKey)?.parts ?? [],
  );
  const [history, setHistory] = useState<ReviewVersion[]>(
    () => sessions.get(documentKey)?.history ?? [],
  );
  const [requests, setRequests] = useState<string[]>(
    () => sessions.get(documentKey)?.requests ?? [],
  );
  const request = useRef<ActiveRequest | undefined>(undefined);
  const session = useRef({
    proposal,
    decisions,
    parts,
    history,
    requests,
    status,
    stream,
    busy,
  });
  session.current = {
    proposal,
    decisions,
    parts,
    history,
    requests,
    status,
    stream,
    busy,
  };

  useEffect(
    () => () => {
      const current = session.current;
      sessions.set(documentKey, {
        proposal: current.proposal,
        decisions: current.decisions,
        parts: current.parts,
        history: current.history,
        requests: current.requests,
        status: current.busy
          ? "Generation cancelled when the document was closed."
          : current.status,
        stream: current.stream,
      });
    },
    [documentKey],
  );

  useEffect(() => {
    let stop: (() => void) | undefined;
    let disposed = false;

    void listen<{ id: string; kind: string; text: string }>(
      "ai-stream",
      (event) => {
        const current = request.current;
        if (!current || current.id !== event.payload.id) return;

        if (event.payload.kind === "chunk") {
          current.text += event.payload.text;
          setStream(current.text);
          return;
        }

        setBusy(false);
        request.current = undefined;
        if (event.payload.kind !== "done") {
          setStatus(
            event.payload.kind === "cancelled"
              ? "Generation cancelled."
              : event.payload.text,
          );
          return;
        }

        try {
          const result = parseProposal(current.text, current);
          if (result.base === result.markdown) {
            setStatus("No changes proposed.");
            return;
          }
          if (current.refinement) {
            const previous = current.refinement;
            const revisedParts = refinePending(
              previous.parts,
              previous.decisions,
              result.markdown,
            );
            setHistory((items) => [...items, previous]);
            setParts(revisedParts);
            setDecisions(previous.decisions);
            setProposal({
              ...previous.proposal,
              markdown: reviewText(revisedParts, previous.decisions),
              conflicts: result.conflicts,
            });
            setRequests([...previous.requests, current.instruction || ""]);
          } else {
            const initialParts = groups(result.base, result.markdown);
            setProposal(result);
            setParts(initialParts);
            setDecisions(
              initialParts.filter((part) => part.change).map(() => "pending"),
            );
            setHistory([]);
            setRequests(
              current.instruction?.trim() ? [current.instruction] : [],
            );
          }
          current.onSuccess?.();
          setStatus("Review the proposed changes.");
        } catch (reason) {
          setStatus(`The response could not be processed: ${String(reason)}`);
        }
      },
    )
      .then((unlisten) => {
        if (disposed) unlisten();
        else {
          stop = unlisten;
          setListening(true);
        }
      })
      .catch((reason) => setStatus(String(reason)));

    return () => {
      disposed = true;
      stop?.();
      if (request.current)
        void invoke("ai_cancel", { requestId: request.current.id });
    };
  }, []);

  async function start({
    providerId,
    template,
    context,
    snapshot,
    instruction,
    refinement,
    onSuccess,
  }: StartRequest) {
    if (request.current) return;

    const id = crypto.randomUUID();
    request.current = {
      ...snapshot,
      id,
      text: "",
      instruction,
      refinement,
      onSuccess,
    };
    setStream("");
    setStatus("Generating…");
    setBusy(true);

    try {
      await invoke("ai_start", {
        input: {
          id: providerId,
          requestId: id,
          operation: snapshot.operation,
          template,
          context,
        },
      });
    } catch (reason) {
      request.current = undefined;
      setBusy(false);
      setStatus(String(reason));
    }
  }

  function cancel() {
    if (request.current)
      void invoke("ai_cancel", { requestId: request.current.id });
    setStatus("Cancelling…");
  }

  return {
    stream,
    busy,
    listening,
    status,
    setStatus,
    proposal,
    setProposal,
    decisions,
    setDecisions,
    parts,
    history,
    requests,
    previous: () => {
      const version = history.at(-1);
      if (!version) return;
      setProposal(version.proposal);
      setParts(version.parts);
      setDecisions(version.decisions);
      setRequests(version.requests);
      setHistory((items) => items.slice(0, -1));
      setStatus("Restored previous proposal.");
    },
    start,
    cancel,
  };
}
