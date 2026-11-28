import type { PromptFocusRequest, ReviewActions } from "../ai/types";
import { draftKey, savedDraft } from "./liveDrafts";
import { useLiveFileSession, type LiveFilesHandle } from "./useLiveFileSession";
export type { LiveFilesHandle } from "./useLiveFileSession";
import { invoke } from "@tauri-apps/api/core";
import type { Ref } from "react";
import { ConflictDiff } from "./ConflictDiff";
import { DocumentEditor } from "../editor/DocumentEditor";
import { DocumentToolbar } from "../editor/DocumentToolbar";
import { TemplateMenu } from "../shared/TemplateMenu";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  BookOpen,
  CodeXml,
  Columns2,
  Copy,
  PanelRight,
  PanelRightOpen,
  Sparkles,
  Upload,
} from "lucide-react";
import type { ReferenceDocument } from "../composition/types";
import { ExportDialog } from "./ExportDialog";

interface Props {
  controllerRef?: Ref<LiveFilesHandle>;
  active: boolean;
  onOpened: (path: string, dirty: boolean) => void;
  onRecents: (paths: string[]) => void;
  onDirty: (path: string, dirty: boolean) => void;
  onSavedAs: (oldPath: string, path: string) => void;
  onSaved: () => void;
  referenceOpen: boolean;
  insertion?: string;
  onInsertionDone: () => void;
  onReference: (path: string, content?: string) => void;
  onFork: (path: string, content: string) => void;
  aiOpen: boolean;
  aiFocusRequest?: PromptFocusRequest;
  onAIFocusHandled: () => void;
  reference?: ReferenceDocument;
  aiMerge?: ReferenceDocument & { selected: boolean };
  aiSourceRewrite?: ReferenceDocument;
  reviewActions: ReviewActions;
  onReviewActive: (active: boolean) => void;
  onToggleAI: () => void;
  onToggleReference: () => void;
  onAISettings: (section: "providers" | "prompts") => void;
  settingsRevision: number;
}

export function LiveFiles({
  controllerRef,
  active,
  onOpened,
  onRecents,
  onDirty,
  onSavedAs,
  onSaved,
  referenceOpen,
  insertion,
  onInsertionDone,
  onReference,
  onFork,
  aiOpen,
  aiFocusRequest,
  onAIFocusHandled,
  reference,
  aiMerge,
  aiSourceRewrite,
  reviewActions,
  onReviewActive,
  onToggleAI,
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
    edit,
    discardConflict,
    conflict,
  } = useLiveFileSession({
    controllerRef,
    active,
    insertion,
    onOpened,
    onRecents,
    onDirty,
    onSavedAs,
    onSaved,
  });

  return (
    <>
      {active && (
        <main aria-busy={busy} inert={busy}>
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
              <DocumentToolbar>
                <div>
                  <h1
                    onContextMenu={(event) => showPathMenu(event, current.path)}
                  >
                    {current.path.startsWith("untitled:")
                      ? "Untitled"
                      : current.path.split(/[\\/]/).pop() || current.path}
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
                    <Columns2 size={18} />
                  </button>
                  <button
                    className="icon-action"
                    title={
                      rendered
                        ? "View Markdown source (⇧⌘X)"
                        : "View rendered Markdown (⇧⌘X)"
                    }
                    aria-label={
                      rendered
                        ? "View Markdown source (⇧⌘X)"
                        : "View rendered Markdown (⇧⌘X)"
                    }
                    onClick={() => setRendered(!rendered)}
                  >
                    {rendered ? <CodeXml size={18} /> : <BookOpen size={18} />}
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
                reference={reference}
                aiMerge={aiMerge}
                aiSourceRewrite={aiSourceRewrite}
                reviewActions={reviewActions}
                onReviewActive={onReviewActive}
                onToggleAI={onToggleAI}
                onAISettings={onAISettings}
                settingsRevision={settingsRevision}
                documentName={current.path.split(/[\\/]/).pop()}
                insertion={insertion}
                onInsertionDone={onInsertionDone}
                onExport={() => setExporting(true)}
                onFork={() => onFork(current.path, current.draft.text)}
              />
            </>
          )}
        </main>
      )}
      {menu && (
        <TemplateMenu
          name="file"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(undefined)}
          actions={[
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
              label: "Copy path to file",
              icon: Copy,
              onSelect: () => {
                const selected = menu.path;
                setMenu(undefined);
                void writeText(selected).catch((reason) =>
                  setError(String(reason)),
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
