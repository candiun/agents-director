import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { library } from "../library";
import type { Reference } from "./ReferenceTree";

type Source = NonNullable<Reference["source"]>;
type Observation = {
  item: Reference;
  content?: string;
  acknowledged?: string;
  unavailable: boolean;
};
type ReadRequest = {
  item: Reference;
  version: number;
  runGeneration: number;
  pollGeneration?: number;
};

function sameSource(a: Reference["source"], b: Reference["source"]): boolean {
  if (!a || !b) return a === b;
  if (a.kind === "file" && b.kind === "file") return a.path === b.path;
  if (a.kind === "directory" && b.kind === "directory")
    return a.root === b.root && a.relative === b.relative;
  if (a.kind === "library" && b.kind === "library") return a.id === b.id;
  if (a.kind === "remote" && b.kind === "remote") return a.url === b.url;
  return false;
}

function sameSnapshot(a: Reference, b: Reference): boolean {
  return (
    a.id === b.id &&
    a.content === b.content &&
    a.revision === b.revision &&
    sameSource(a.source, b.source)
  );
}

async function readSource(source: Source): Promise<string> {
  switch (source.kind) {
    case "file":
      return library.refreshPlaygroundSource(source.path);
    case "directory":
      return library.refreshPlaygroundFile(source.root, source.relative);
    case "remote":
      return (await library.previewRemote(source.url)).content;
    case "library":
      return (await library.read(source.id)).content;
  }
}

function nextVersion(versions: Map<string, number>, id: string): number {
  const version = (versions.get(id) ?? 0) + 1;
  versions.set(id, version);
  return version;
}

export function useReferenceChanges(
  references: Reference[],
  setReferences: Dispatch<SetStateAction<Reference[]>>,
  enabled: boolean,
  running: boolean,
) {
  const [observations, setObservations] = useState(
    () => new Map<string, Observation>(),
  );
  const [error, setError] = useState("");
  const referenceById = useMemo(
    () => new Map(references.map((item) => [item.id, item])),
    [references],
  );
  const latest = useRef({ references, referenceById, enabled, running });
  latest.current = { references, referenceById, enabled, running };
  const mounted = useRef(false);
  const runGeneration = useRef(0);
  const pollGeneration = useRef(0);
  const versions = useRef(new Map<string, number>());
  const manualReads = useRef(new Map<string, number>());
  const checking = useRef(false);
  const checkAgain = useRef(false);
  const knownReferences = useRef(referenceById);

  useEffect(() => {
    const run = runGeneration;
    const poll = pollGeneration;
    mounted.current = true;
    return () => {
      mounted.current = false;
      run.current++;
      poll.current++;
    };
  }, []);

  useEffect(() => {
    const run = runGeneration;
    return () => {
      run.current++;
    };
  }, [running]);

  useEffect(() => {
    const next = referenceById;
    const removed: string[] = [];
    for (const [id, previous] of knownReferences.current) {
      const item = next.get(id);
      if (!item || !sameSnapshot(previous, item)) {
        nextVersion(versions.current, id);
        if (!item) removed.push(id);
      }
    }
    knownReferences.current = next;
    if (removed.length) {
      setObservations((previous) => {
        let result = previous;
        for (const id of removed) {
          if (result.has(id)) {
            if (result === previous) result = new Map(previous);
            result.delete(id);
          }
        }
        return result;
      });
    }
  }, [referenceById]);

  const isCurrent = useCallback((request: ReadRequest) => {
    const current = latest.current;
    const item = current.referenceById.get(request.item.id);
    return (
      mounted.current &&
      !current.running &&
      request.runGeneration === runGeneration.current &&
      (versions.current.get(request.item.id) ?? 0) === request.version &&
      (request.pollGeneration === undefined ||
        (current.enabled &&
          request.pollGeneration === pollGeneration.current)) &&
      item !== undefined &&
      sameSnapshot(item, request.item)
    );
  }, []);

  const record = useCallback(
    (
      request: ReadRequest,
      result: { content: string } | { unavailable: true },
    ) => {
      setObservations((previous) => {
        if (!isCurrent(request)) return previous;
        const prior = previous.get(request.item.id);
        if ("content" in result && result.content === request.item.content) {
          if (!prior) return previous;
          const next = new Map(previous);
          next.delete(request.item.id);
          return next;
        }
        const observation =
          prior && sameSnapshot(prior.item, request.item) ? prior : undefined;
        let next: Observation;
        if ("content" in result) {
          const acknowledged =
            observation?.acknowledged === result.content
              ? result.content
              : undefined;
          if (
            observation &&
            observation.content === result.content &&
            observation.acknowledged === acknowledged &&
            !observation.unavailable
          )
            return previous;
          next = {
            item: request.item,
            content: result.content,
            acknowledged,
            unavailable: false,
          };
        } else {
          if (observation?.unavailable) return previous;
          next = {
            item: request.item,
            content: observation?.content,
            acknowledged: observation?.acknowledged,
            unavailable: true,
          };
        }
        return new Map(previous).set(request.item.id, next);
      });
    },
    [isCurrent],
  );

  const check = useCallback(() => {
    if (!mounted.current || !latest.current.enabled || latest.current.running)
      return;
    if (checking.current) {
      checkAgain.current = true;
      return;
    }
    checking.current = true;
    void (async () => {
      try {
        do {
          checkAgain.current = false;
          if (
            !mounted.current ||
            !latest.current.enabled ||
            latest.current.running
          )
            return;
          const run = runGeneration.current;
          const poll = pollGeneration.current;
          await Promise.all(
            latest.current.references.map(async (item) => {
              const source = item.source;
              if (
                !source ||
                (source.kind !== "file" && source.kind !== "directory") ||
                manualReads.current.has(item.id)
              )
                return;
              const request: ReadRequest = {
                item,
                version: versions.current.get(item.id) ?? 0,
                runGeneration: run,
                pollGeneration: poll,
              };
              try {
                const content = await readSource(source);
                if (isCurrent(request)) record(request, { content });
              } catch {
                if (isCurrent(request)) record(request, { unavailable: true });
              }
            }),
          );
        } while (checkAgain.current);
      } finally {
        checking.current = false;
      }
    })();
  }, [isCurrent, record]);

  useEffect(() => {
    if (!enabled || running) return;
    const poll = pollGeneration;
    check();
    const timer = window.setInterval(check, 3000);
    window.addEventListener("focus", check);
    return () => {
      poll.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [check, enabled, running]);

  const { changes, statuses } = useMemo(() => {
    const changes: { item: Reference; content: string }[] = [];
    const statuses: Record<string, "changed" | "unavailable"> = {};
    for (const item of references) {
      const observation = observations.get(item.id);
      if (!observation || !sameSnapshot(item, observation.item)) continue;
      const changed =
        observation.content !== undefined &&
        observation.content !== item.content;
      if (observation.unavailable) statuses[item.id] = "unavailable";
      else if (changed) statuses[item.id] = "changed";
      if (
        enabled &&
        !running &&
        changed &&
        observation.content !== observation.acknowledged
      )
        changes.push({ item, content: observation.content! });
    }
    return { changes, statuses };
  }, [references, observations, enabled, running]);

  const keep = useCallback(() => {
    if (!latest.current.enabled || latest.current.running) return;
    const selected = changes.map(({ item }) => ({
      item,
      observation: observations.get(item.id),
    }));
    setObservations((previous) => {
      if (!mounted.current || !latest.current.enabled || latest.current.running)
        return previous;
      let result = previous;
      for (const { item, observation } of selected) {
        const current = latest.current.referenceById.get(item.id);
        if (
          !observation ||
          observation.content === undefined ||
          previous.get(item.id) !== observation ||
          !current ||
          !sameSnapshot(current, item)
        )
          continue;
        if (result === previous) result = new Map(previous);
        result.set(item.id, {
          ...observation,
          acknowledged: observation.content,
        });
      }
      return result;
    });
  }, [changes, observations]);

  const refreshItem = useCallback(
    async (item: Reference) => {
      const current = latest.current.referenceById.get(item.id);
      if (
        !mounted.current ||
        latest.current.running ||
        !item.source ||
        !current ||
        !sameSnapshot(current, item)
      )
        return;
      const request: ReadRequest = {
        item,
        version: nextVersion(versions.current, item.id),
        runGeneration: runGeneration.current,
      };
      manualReads.current.set(item.id, request.version);
      try {
        const content = await readSource(item.source);
        if (!isCurrent(request)) return;
        setReferences((previous) => {
          if (!isCurrent(request)) return previous;
          return previous.map((current) =>
            sameSnapshot(current, item)
              ? { ...current, content, revision: (current.revision ?? 0) + 1 }
              : current,
          );
        });
        setObservations((previous) => {
          if (!isCurrent(request) || !previous.has(item.id)) return previous;
          const next = new Map(previous);
          next.delete(item.id);
          return next;
        });
      } catch (reason) {
        if (!isCurrent(request)) return;
        if (item.source.kind === "file" || item.source.kind === "directory")
          record(request, { unavailable: true });
        const message = `${item.name}: ${String(reason)}`;
        setError((previous) => {
          if (!isCurrent(request)) return previous;
          return previous ? `${previous}\n${message}` : message;
        });
      } finally {
        if (manualReads.current.get(item.id) === request.version)
          manualReads.current.delete(item.id);
      }
    },
    [isCurrent, record, setReferences],
  );

  const update = useCallback(async () => {
    if (!mounted.current || !latest.current.enabled || latest.current.running)
      return;
    setError("");
    await Promise.all(changes.map(({ item }) => refreshItem(item)));
  }, [changes, refreshItem]);

  const refresh = useCallback(
    async (item: Reference) => {
      if (!mounted.current || latest.current.running) return;
      setError("");
      await refreshItem(item);
    },
    [refreshItem],
  );

  return { changes, statuses, keep, update, refresh, error };
}
