import { X } from "lucide-react";
import { useState } from "react";
import { PromptSettings } from "./PromptSettings";
import { ProviderSettings } from "./ProviderSettings";

export function AISettings({
  initial,
  onClose,
}: {
  initial: "providers" | "prompts";
  onClose: () => void;
}) {
  const [tab, setTab] = useState(initial);
  return (
    <div
      className="settings-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="ai-settings"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <header>
          <h2>Settings</h2>
          <button
            className="icon-action"
            title="Close settings"
            aria-label="Close settings"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="settings-layout">
          <nav>
            <button
              aria-current={tab === "providers" ? "page" : undefined}
              onClick={() => setTab("providers")}
            >
              AI Providers
            </button>
            <button
              aria-current={tab === "prompts" ? "page" : undefined}
              onClick={() => setTab("prompts")}
            >
              AI Prompts
            </button>
          </nav>
          <ProviderSettings hidden={tab !== "providers"} />
          <PromptSettings hidden={tab !== "prompts"} />
        </div>
      </section>
    </div>
  );
}
