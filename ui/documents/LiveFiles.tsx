import type {
  AIActionRequest,
  PromptFocusRequest,
  ReviewActions,
} from "../ai/types";
import { draftKey, savedDraft } from "./liveDrafts";
import { useLiveFileSession, type LiveFilesHandle } from "./useLiveFileSession";
export type { LiveFilesHandle } from "./useLiveFileSession";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, type Ref } from "react";
import { ConflictDiff } from "./ConflictDiff";
import { DocumentEditor } from "../editor/DocumentEditor";
import { DocumentToolbar } from "../editor/DocumentToolbar";
import { TemplateMenu } from "../shared/TemplateMenu";
import {
  copyFilePath,
  showFileInManager,
  showFileInManagerLabel,
} from "../shared/fileActions";
import {
  BookOpen,
  Copy,
  FileText,
  FileSearch,
  FolderSearch,
  PanelRight,
  PanelRightOpen,
  Pencil,
  X,
  Sparkles,
  Upload,
  WandSparkles,
} from "lucide-react";
import type { ReferenceDocument } from "../composition/types";
import { ExportDialog } from "./ExportDialog";

interface Props {
  controllerRef?: Ref<LiveFilesHandle>;
  preserveEditor: boolean;
  onMergeApplied: () => void;
  active: boolean;
  activeKey?: string;
  suppressDrop: boolean;
  onOpened: (path: string, dirty: boolean) => void;
  onRecents: (paths: string[]) => void;
  onDirty: (path: string, dirty: boolean) => void;
  onSavedAs: (oldPath: string, path: string) => void;
  onSaved: () => void;
  onFileActionError: (message: string) => void;
  onAIAction: (path: string, action: AIActionRequest["action"]) => void;
  aliases: Record<string, string>;
  onAliasFile: (path: string) => void;
  onRemoveAlias: (path: string) => void;
  onRemoveScanned: (path: string) => void;
  referenceOpen: boolean;
  insertion?: string;
  onInsertionDone: () => void;
  onReference: (path: string, content?: string) => void;
  onFork: (path: string, content: string) => void;
  onCreateSnippet: (content: string) => void;
  aiOpen: boolean;
  aiFocusRequest?: PromptFocusRequest;
  onAIFocusHandled: () => void;
  aiActionRequest?: AIActionRequest;
  onAIActionReady: (id: number) => void;
  onAIActionHandled: (id: number) => void;
  reference?: ReferenceDocument;
  aiMerge?: (ReferenceDocument & { selected: boolean }) | null;
  aiSourceRewrite?: ReferenceDocument;
  reviewActions: ReviewActions;
  onReviewActive: (active: boolean) => void;
  onToggleAI: () => void;
  onChooseReference: () => void;
  onToggleReference: () => void;
  onAISettings: (section: "providers" | "prompts") => void;
  settingsRevision: number;
}

export function LiveFiles({
  controllerRef,
  preserveEditor,
  onMergeApplied,
  active,
  activeKey,
  suppressDrop,
  onOpened,
  onRecents,
  onDirty,
  onSavedAs,
  onSaved,
  onFileActionError,
  onAIAction,
  aliases,
  onAliasFile,
  onRemoveAlias,
  onRemoveScanned,
  referenceOpen,
  insertion,
  onInsertionDone,
  onReference,
  onFork,
  onCreateSnippet,
  aiOpen,
  aiFocusRequest,
  onAIFocusHandled,
  aiActionRequest,
  onAIActionReady,
  onAIActionHandled,
  reference,
  aiMerge,
  aiSourceRewrite,
  reviewActions,
  onReviewActive,
  onToggleAI,
  onChooseReference,
  onToggleReference,
  onAISettings,
  settingsRevision,
}: Props) {
  const {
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
    savedNew,
    exportText,
    setExportText,
    rendered,
    setRendered,
    showPathMenu,
    removeRecent,
    openPath,
    edit,
    discardConflict,
    conflict,
  } = useLiveFileSession({
    controllerRef,
    active,
    suppressDrop,
    insertion,
    onOpened,
    onRecents,
    onDirty,
    onSavedAs,
    onSaved,
  });

  const currentDocumentKey = current ? `file:${current.path}` : undefined;
  const actionForCurrent =
    active &&
    !busy &&
    activeKey === currentDocumentKey &&
    aiActionRequest?.documentKey === currentDocumentKey
      ? aiActionRequest
      : undefined;

  useEffect(() => {
    if (
      !active ||
      busy ||
      !aiActionRequest ||
      activeKey !== aiActionRequest.documentKey
    )
      return;
    if (!currentDocumentKey) onAIActionHandled(aiActionRequest.id);
    else if (actionForCurrent && !aiOpen) onAIActionReady(aiActionRequest.id);
  }, [
    active,
    busy,
    aiActionRequest,
    activeKey,
    currentDocumentKey,
    actionForCurrent,
    aiOpen,
    onAIActionReady,
    onAIActionHandled,
  ]);

  return (
    <>
      {(active || preserveEditor) && (
        <main hidden={!active} aria-busy={busy} inert={busy}>
          {error && (
            <div className="notice" role="alert">
              {error}
            </div>
          )}
          {current && (
            <>
              {conflict && (
                <div className="notice" role="alert">
                  The file changed on disk. Review both sets of changes before
                  resolving the conflict.
                  <ConflictDiff
                    base={current.draft.base}
                    disk={current.disk}
                    draft={current.draft.text}
                  />
                  <button
                    onClick={() => {
                      const draft = {
                        base: current.disk,
                        text: current.draft.text,
                      };
                      try {
                        localStorage.setItem(
                          draftKey(current.path),
                          JSON.stringify(draft),
                        );
                        setCurrent({ ...current, draft });
                      } catch (reason) {
                        setError(`Cannot store the draft. ${String(reason)}`);
                      }
                    }}
                  >
                    Keep draft and review before saving
                  </button>
                  <button onClick={() => void discardConflict()}>
                    Discard draft
                  </button>
                </div>
              )}
              <DocumentToolbar visible={active}>
                <div>
                  <h1
                    title={current.path}
                    onContextMenu={(event) => showPathMenu(event, current.path)}
                  >
                    {aliases[current.path] ||
                      (current.path.startsWith("untitled:")
                        ? "Untitled"
                        : current.path.split(/[\\/]/).pop() || current.path)}
                  </h1>
                </div>
                <div className="actions">
                  <button
                    className="icon-action"
                    title="Toggle AI Assistant"
                    aria-label="Toggle AI Assistant"
                    onClick={onToggleAI}
                  >
                    <Sparkles size={18} />
                  </button>
                  <button
                    className="icon-action"
                    title="Toggle reference pane (⌃])"
                    aria-label="Toggle reference pane (⌃])"
                    onClick={onToggleReference}
                  >
                    <BookOpen size={18} />
                  </button>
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
                active={active}
                onMergeApplied={onMergeApplied}
                key={`${current.path}:${current.generation}`}
                documentKey={`file:${current.path}`}
                content={current.draft.text}
                base={current.draft.base}
                onEdit={edit}
                rendered={rendered}
                setRendered={setRendered}
                status={
                  !current.path.startsWith("untitled:") &&
                  current.draft.base === current.draft.text
                    ? "Saved"
                    : "Unsaved changes"
                }
                referenceOpen={referenceOpen}
                aiOpen={aiOpen}
                aiFocusRequest={aiFocusRequest}
                onAIFocusHandled={onAIFocusHandled}
                aiActionRequest={aiOpen ? actionForCurrent : undefined}
                onAIActionHandled={onAIActionHandled}
                reference={reference}
                aiMerge={aiMerge}
                aiSourceRewrite={aiSourceRewrite}
                reviewActions={reviewActions}
                onReviewActive={onReviewActive}
                onToggleAI={onToggleAI}
                onChooseReference={onChooseReference}
                onAISettings={onAISettings}
                settingsRevision={settingsRevision}
                documentName={current.path.split(/[\\/]/).pop()}
                insertion={insertion}
                onInsertionDone={onInsertionDone}
                onExport={() => setExporting(true)}
                onFork={() => onFork(current.path, current.draft.text)}
                onCreateSnippet={onCreateSnippet}
              />
            </>
          )}
        </main>
      )}
      {menu && (
        <TemplateMenu
          name="file"
          width={menu.sidebar ? 240 : 160}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(undefined)}
          actions={[
            ...(menu.sidebar
              ? [
                  {
                    label: "Open",
                    icon: FileText,
                    onSelect: () => {
                      const path = menu.path;
                      setMenu(undefined);
                      openPath(path);
                    },
                  },
                  {
                    label: "Set display name…",
                    icon: Pencil,
                    onSelect: () => {
                      const path = menu.path;
                      setMenu(undefined);
                      onAliasFile(path);
                    },
                  },
                  ...(aliases[menu.path]
                    ? [
                        {
                          label: "Use original file name",
                          icon: X,
                          onSelect: () => {
                            const path = menu.path;
                            setMenu(undefined);
                            onRemoveAlias(path);
                          },
                        },
                      ]
                    : []),
                  ...(menu.list
                    ? [
                        {
                          label:
                            menu.list === "recent"
                              ? "Remove from recent files"
                              : "Remove from scan results",
                          icon: X,
                          onSelect: () => {
                            const { path, list } = menu;
                            setMenu(undefined);
                            try {
                              if (list === "recent") removeRecent(path);
                              else onRemoveScanned(path);
                            } catch (reason) {
                              onFileActionError(
                                `Cannot remove file from list: ${String(reason)}`,
                              );
                            }
                          },
                        },
                      ]
                    : []),
                  {
                    label: showFileInManagerLabel,
                    icon: FolderSearch,
                    onSelect: () => {
                      const path = menu.path;
                      setMenu(undefined);
                      void showFileInManager(path).catch((reason) =>
                        onFileActionError(
                          `Cannot show file: ${String(reason)}`,
                        ),
                      );
                    },
                  },
                ]
              : []),
            {
              label: "Analyze",
              icon: FileSearch,
              onSelect: () => {
                const path = menu.path;
                setMenu(undefined);
                onAIAction(path, "analyze");
              },
            },
            {
              label: "Improve",
              icon: WandSparkles,
              onSelect: () => {
                const path = menu.path;
                setMenu(undefined);
                onAIAction(path, "improve");
              },
            },
            {
              label: "Open as Reference",
              icon: PanelRightOpen,
              onSelect: () => {
                const path = menu.path;
                setMenu(undefined);
                onReference(
                  path,
                  current?.path === path
                    ? current.draft.text
                    : savedDraft(path)?.text,
                );
              },
            },
            {
              label: "Copy file path",
              icon: Copy,
              onSelect: () => {
                const selected = menu.path;
                setMenu(undefined);
                void copyFilePath(selected).catch((reason) =>
                  menu.sidebar
                    ? onFileActionError(
                        `Cannot copy file path: ${String(reason)}`,
                      )
                    : setError(String(reason)),
                );
              },
            },
            {
              label: "Export",
              icon: Upload,
              onSelect: () => {
                const selected = menu.path;
                setMenu(undefined);
                if (current?.path === selected) {
                  setExporting(true);
                  return;
                }
                void invoke<string>("read_live_file", { path: selected })
                  .then((content) => {
                    const draft = savedDraft(selected);
                    setExportText(draft?.text ?? content);
                  })
                  .catch((reason) => setError(String(reason)));
              },
            },
          ]}
        />
      )}
      {savingNew && current && (
        <ExportDialog
          content={current.draft.text}
          onClose={() => setSavingNew(false)}
          onSaved={savedNew}
        />
      )}
      {exporting && current && (
        <ExportDialog
          content={current.draft.text}
          onExported={onSaved}
          onClose={() => setExporting(false)}
        />
      )}
      {exportText !== undefined && (
        <ExportDialog
          content={exportText}
          onClose={() => setExportText(undefined)}
        />
      )}
    </>
  );
}
