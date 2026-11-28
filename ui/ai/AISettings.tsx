import { ask } from "@tauri-apps/plugin-dialog";
import { Layers, Plug, Settings, SquarePen, X } from "lucide-react";
import { useState } from "react";
import { PromptSettings } from "./PromptSettings";
import {
  GeneralSettings,
  EditorSettings,
} from "../settings/PreferencesSettings";
import { ProviderSettings } from "./ProviderSettings";

export function AISettings({
  initial,
  onClose,
  clearRecents,
}: {
  initial: "providers" | "prompts";
  onClose: () => void;
  clearRecents: () => void;
}) {
  const [tab, setTab] = useState<
    "general" | "editor" | "providers" | "prompts"
  >(initial);
  const [providerDirty, setProviderDirty] = useState(false);
  const [promptDirty, setPromptDirty] = useState(false);
  async function close() {
    if (
      (providerDirty || promptDirty) &&
      !(await ask("Discard unsaved settings changes?", {
        title: "Unsaved changes",
        kind: "warning",
        okLabel: "Discard",
        cancelLabel: "Cancel",
      }))
    )
      return;
    onClose();
  }
  return (
    <div
      className="fixed inset-0 z-20 grid place-items-center bg-[#142b4066]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) void close();
      }}
    >
      <section
        className="flex h-[min(720px,88vh)] w-[min(920px,94vw)] flex-col rounded-lg border border-solid border-[var(--line)] bg-[var(--surface)] shadow-[0_10px_30px_#0004]"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onKeyDown={(event) => {
          if (event.key === "Escape") void close();
        }}
      >
        <header className="flex items-center justify-between border-0 border-b border-solid border-[var(--line)] px-4 py-3">
          <h2 className="m-0 text-[16px]">Settings</h2>
          <button
            className="icon-action"
            title="Close settings"
            aria-label="Close settings"
            onClick={() => void close()}
          >
            <X size={18} />
          </button>
        </header>
        <div className="settings-layout grid min-h-0 flex-1 grid-cols-[160px_minmax(0,1fr)]">
          <nav>
            <button
              aria-current={tab === "general" ? "page" : undefined}
              onClick={() => setTab("general")}
            >
              <Settings size={16} /> General
            </button>
            <button
              aria-current={tab === "editor" ? "page" : undefined}
              onClick={() => setTab("editor")}
            >
              <SquarePen size={16} /> Editor
            </button>
            <hr />
            <button
              aria-current={tab === "providers" ? "page" : undefined}
              onClick={() => setTab("providers")}
            >
              <Plug size={16} /> AI Providers
            </button>
            <button
              aria-current={tab === "prompts" ? "page" : undefined}
              onClick={() => setTab("prompts")}
            >
              <Layers size={16} /> AI Prompts
            </button>
          </nav>
          <GeneralSettings
            hidden={tab !== "general"}
            clearRecents={clearRecents}
          />
          <EditorSettings hidden={tab !== "editor"} />
          <ProviderSettings
            hidden={tab !== "providers"}
            onDirtyChange={setProviderDirty}
          />
          <PromptSettings
            hidden={tab !== "prompts"}
            onDirtyChange={setPromptDirty}
          />
        </div>
      </section>
    </div>
  );
}
