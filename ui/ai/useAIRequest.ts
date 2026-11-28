import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useRef, useState } from "react";
import { groups, type Proposal } from "./changeGroups";
import { parseProposal, type RequestSnapshot } from "./proposal";

interface SavedSession {
  proposal?: Proposal;
  accepted: boolean[];
  status: string;
  stream: string;
}

interface StartRequest {
  providerId: number;
  template: string;
  context: Record<string, string>;
  snapshot: RequestSnapshot;
}

interface ActiveRequest extends RequestSnapshot {
  id: string;
  text: string;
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
  const [accepted, setAccepted] = useState<boolean[]>(
    () => sessions.get(documentKey)?.accepted ?? [],
  );
  const request = useRef<ActiveRequest | undefined>(undefined);
  const session = useRef({ proposal, accepted, status, stream, busy });
  session.current = { proposal, accepted, status, stream, busy };

  const parts = useMemo(
    () => (proposal ? groups(proposal.base, proposal.markdown) : []),
    [proposal],
  );

  useEffect(
    () => () => {
      const current = session.current;
      sessions.set(documentKey, {
        proposal: current.proposal,
        accepted: current.accepted,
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
          setProposal(result);
          setAccepted(
            groups(result.base, result.markdown)
              .filter((part) => part.change)
              .map(() => true),
          );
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
  }: StartRequest) {
    if (request.current) return;

    const id = crypto.randomUUID();
    request.current = { ...snapshot, id, text: "" };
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
    accepted,
    setAccepted,
    parts,
    start,
    cancel,
  };
}
