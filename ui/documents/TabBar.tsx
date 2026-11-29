import { X } from "lucide-react";
import type { Tab } from "./tabs";

interface Props {
  tabs: Tab[];
  activeKey?: string;
  onActivate: (tab: Tab) => void;
  onClose: (tab: Tab) => void;
  onContextMenu: (tab: Tab, x: number, y: number) => void;
  onCreate: () => void;
}

export function TabBar({
  tabs,
  activeKey,
  onActivate,
  onClose,
  onContextMenu,
  onCreate,
}: Props) {
  return (
    <div
      className="tabs"
      role="tablist"
      aria-label="Open items"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCreate();
      }}
    >
      {tabs.map((tab) => (
        <div
          key={tab.key}
          className={activeKey === tab.key ? "tab active" : "tab"}
          onMouseDown={(event) => {
            if (event.button === 1) event.preventDefault();
          }}
          onAuxClick={(event) => {
            if (event.button === 1) {
              event.preventDefault();
              onClose(tab);
            }
          }}
        >
          <button
            role="tab"
            aria-selected={activeKey === tab.key}
            title={tab.type === "file" ? tab.path : tab.title}
            onClick={() => onActivate(tab)}
            onContextMenu={(event) => {
              event.preventDefault();
              onContextMenu(tab, event.clientX, event.clientY);
            }}
          >
            {tab.title}
            {tab.dirty && (
              <span className="tab-dirty" aria-label="Unsaved changes">
                {" "}
                ●
              </span>
            )}
          </button>
          <button
            className="close-tab"
            aria-label={`Close ${tab.title}`}
            onClick={() => onClose(tab)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
