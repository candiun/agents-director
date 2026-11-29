import { invoke } from "@tauri-apps/api/core";
import { ask, open as openDialog } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { draftFor, draftKey, paths, recentKey, savedDraft } from "./liveDrafts";
import { reconcileFile, type FileSession as Current } from "./reconciliation";

export interface LiveFilesHandle {
  openFile: () => void;
  clearRecents: () => void;
  newFile: () => void;
  activate: (path: string) => void;
  activateChecked: (path: string) => Promise<void>;
  cancelLoad: () => void;
  discardDraft: (path: string) => void;
  openContextMenu: (
    path: string,
    x: number,
    y: number,
    sidebar?: boolean,
    list?: "recent" | "scan",
  ) => void;
}

interface Options {
  controllerRef?: Ref<LiveFilesHandle>;
  active: boolean;
  suppressDrop: boolean;
  insertion?: string;
  onOpened: (path: string, dirty: boolean) => void;
  onRecents: (paths: string[]) => void;
  onDirty: (path: string, dirty: boolean) => void;
  onSavedAs: (oldPath: string, path: string) => void;
  onSaved: () => void;
}

export function useLiveFileSession({
  controllerRef,
  active,
  suppressDrop,
  insertion,
  onOpened,
  onRecents,
  onDirty,
  onSavedAs,
  onSaved,
}: Options) {
  const [recents, setRecents] = useState(() => paths(recentKey));
  const recentPaths = useRef(recents);
  const [current, setCurrent] = useState<Current>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{
    path: string;
    x: number;
    y: number;
    sidebar?: boolean;
    list?: "recent" | "scan";
  }>();
  const [exporting, setExporting] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [exportText, setExportText] = useState<string>();
  const [rendered, setRendered] = useState(false);
  const picking = useRef(false);
  const pickRef = useRef<() => Promise<void>>(async () => {});
  const loadRef = useRef<(path: string, strict?: boolean) => Promise<void>>(
    async () => {},
  );
  const loadVersion = useRef(0);
  const dropSuppressed = useRef(suppressDrop);
  dropSuppressed.current = suppressDrop;
  const discarding = useRef(false);
  useEffect(() => {
    if (insertion !== undefined) setRendered(false);
  }, [insertion]);

  function showPathMenu(event: React.MouseEvent, selected: string) {
    event.preventDefault();
    setMenu({ path: selected, x: event.clientX, y: event.clientY });
  }

  async function load(selected: string, strict = false) {
    if (current?.path === selected) {
      if (strict && !selected.startsWith("untitled:"))
        await invoke<string>("read_live_file", { path: selected });
      onOpened(selected, current.draft.base !== current.draft.text);
      return;
    }
    if (selected.startsWith("untitled:")) {
      loadVersion.current++;
      setBusy(false);
      setError("");
      const draft = savedDraft(selected) ?? { base: "", text: "" };
      setCurrent((previous) => ({
        path: selected,
        disk: "",
        draft,
        generation: (previous?.generation ?? 0) + 1,
        unavailable: false,
      }));
      onOpened(selected, true);
      return;
    }
    const version = ++loadVersion.current;
    if (!strict) setRendered(false);
    setBusy(true);
    setError("");
    try {
      const disk = await invoke<string>("read_live_file", { path: selected });
      if (version !== loadVersion.current)
        throw new Error("Opening the file was cancelled.");
      setRendered(false);
      const next = recentPaths.current.includes(selected)
        ? recentPaths.current
        : [selected, ...recentPaths.current].slice(0, 30);
      recentPaths.current = next;
      localStorage.setItem(recentKey, JSON.stringify(next));
      setRecents(next);
      const draft = draftFor(selected, disk);
      setCurrent((previous) => ({
        path: selected,
        disk,
        draft,
        generation: (previous?.generation ?? 0) + 1,
        unavailable: false,
      }));
      onOpened(selected, draft.base !== draft.text);
    } catch (reason) {
      if (strict) throw reason;
      if (version !== loadVersion.current) return;
      setError(String(reason));
      const draft = savedDraft(selected);
      if (draft) {
        setCurrent((previous) => ({
          path: selected,
          disk: draft.base,
          draft,
          generation: (previous?.generation ?? 0) + 1,
          unavailable: true,
        }));
      } else setCurrent(undefined);
      onOpened(selected, !!draft && draft.base !== draft.text);
    } finally {
      if (version === loadVersion.current) setBusy(false);
    }
  }

  async function pick() {
    if (picking.current) return;
    picking.current = true;
    try {
      const selected = await openDialog({
        multiple: false,
        directory: false,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (selected) await load(selected);
    } catch (reason) {
      setError(String(reason));
    } finally {
      picking.current = false;
    }
  }
  pickRef.current = pick;
  loadRef.current = load;

  useEffect(() => {
    void invoke("update_recent_files", { paths: recents }).catch((reason) =>
      setError(String(reason)),
    );
    onRecents(recents);
  }, [recents, onRecents]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let stopRecent: (() => void) | undefined;
    let stopDrop: (() => void) | undefined;
    void listen("open-live-file", () => void pickRef.current())
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((reason) => setError(String(reason)));
    void listen<string>(
      "open-recent-file",
      (event) => void loadRef.current(event.payload),
    )
      .then((stop) => {
        if (disposed) stop();
        else stopRecent = stop;
      })
      .catch((reason) => setError(String(reason)));
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop" || dropSuppressed.current) return;
        const paths = event.payload.paths;
        void (async () => {
          for (const path of paths) {
            if (disposed) break;
            await loadRef.current(path);
          }
        })();
      })
      .then((stop) => {
        if (disposed) stop();
        else stopDrop = stop;
      })
      .catch((reason) => setError(String(reason)));
    function keydown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "o"
      ) {
        event.preventDefault();
        void pickRef.current();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => {
      disposed = true;
      unlisten?.();
      stopRecent?.();
      stopDrop?.();
      window.removeEventListener("keydown", keydown);
    };
  }, []);

  useImperativeHandle(controllerRef, () => ({
    openFile: () => void pickRef.current(),
    clearRecents: () => {
      localStorage.removeItem(recentKey);
      recentPaths.current = [];
      setRecents([]);
    },
    newFile: () => void loadRef.current(`untitled:${crypto.randomUUID()}`),
    activate: (path) => void loadRef.current(path),
    activateChecked: (path) => loadRef.current(path, true),
    cancelLoad: () => {
      loadVersion.current++;
      setBusy(false);
    },
    discardDraft: (path) => {
      localStorage.removeItem(draftKey(path));
      setCurrent((previous) =>
        previous?.path === path ? undefined : previous,
      );
    },
    openContextMenu: (path, x, y, sidebar, list) =>
      setMenu({ path, x, y, sidebar, list }),
  }));

  const activePath = current?.path;
  const diskRevision = current?.disk;

  useEffect(() => {
    if (activePath === undefined || activePath.startsWith("untitled:")) return;
    const path = activePath;
    let active = true;
    let checking = false;
    async function check() {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const disk = await invoke<string>("read_live_file", {
          path,
        });
        if (active)
          setCurrent((previous) => reconcileFile(previous, path, disk));
      } catch (reason) {
        if (active) {
          setCurrent((previous) =>
            previous?.path === path
              ? { ...previous, unavailable: true }
              : previous,
          );
          setError(
            `Cannot read the file. The draft is preserved. ${String(reason)}`,
          );
        }
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(() => void check(), 3000);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [activePath, diskRevision]);

  function edit(text: string) {
    if (!current) return;
    const draft = { base: current.draft.base, text };
    setCurrent({ ...current, draft });
    onDirty(
      current.path,
      current.path.startsWith("untitled:") || draft.base !== text,
    );
    try {
      if (draft.base === text) localStorage.removeItem(draftKey(current.path));
      else localStorage.setItem(draftKey(current.path), JSON.stringify(draft));
    } catch (reason) {
      setError(
        `Draft recovery unavailable. Save before closing. ${String(reason)}`,
      );
    }
  }

  async function save() {
    if (!current || current.unavailable || current.disk !== current.draft.base)
      return;
    if (current.path.startsWith("untitled:")) {
      setSavingNew(true);
      return;
    }
    setBusy(true);
    try {
      await invoke("save_live_file", {
        path: current.path,
        base: current.draft.base,
        content: current.draft.text,
      });
      const text = current.draft.text;
      setCurrent({ ...current, disk: text, draft: { base: text, text } });
      onDirty(current.path, false);
      onSaved();
      localStorage.removeItem(draftKey(current.path));
      setError("");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!active) return;
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [active]);

  async function discardConflict() {
    if (!current || discarding.current) return;
    discarding.current = true;
    const path = current.path;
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
      setBusy(true);
      const disk = await invoke<string>("read_live_file", { path });
      localStorage.removeItem(draftKey(path));
      setCurrent((previous) =>
        previous?.path === path
          ? {
              ...previous,
              disk,
              unavailable: false,
              draft: { base: disk, text: disk },
              generation: previous.generation + 1,
            }
          : previous,
      );
      onDirty(path, false);
      setError("");
    } catch (reason) {
      setError(
        `Cannot discard the draft. The draft remains available. ${String(reason)}`,
      );
    } finally {
      discarding.current = false;
      setBusy(false);
    }
  }

  const conflict = current && current.draft.base !== current.disk;
  return {
    current,
    setCurrent,
    error,
    setError,
    busy,
    menu,
    setMenu,
    exporting,
    setExporting,
    savingNew,
    setSavingNew,
    savedNew: (path: string) => {
      if (!current) return;
      localStorage.removeItem(draftKey(current.path));
      const text = current.draft.text;
      setCurrent({
        ...current,
        path,
        disk: text,
        draft: { base: text, text },
        generation: current.generation + 1,
      });
      const next = [
        path,
        ...recentPaths.current.filter((item) => item !== path),
      ].slice(0, 30);
      recentPaths.current = next;
      localStorage.setItem(recentKey, JSON.stringify(next));
      setRecents(next);
      onSavedAs(current.path, path);
      onSaved();
      setSavingNew(false);
    },
    exportText,
    setExportText,
    rendered,
    setRendered,
    showPathMenu,
    removeRecent: (path: string) => {
      const next = recentPaths.current.filter((item) => item !== path);
      localStorage.setItem(recentKey, JSON.stringify(next));
      recentPaths.current = next;
      setRecents(next);
    },
    openPath: (path: string) => void loadRef.current(path),
    edit,
    discardConflict,
    conflict,
  };
}
