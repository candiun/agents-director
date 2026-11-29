import { useEffect, useRef, useState } from "react";
import { ExternalLink, Bug, X } from "lucide-react";
import icon from "../../src-tauri/icons/icon.png";
import metadata from "../../src-tauri/tauri.conf.json?raw";
import notices from "../../THIRD_PARTY_NOTICES.txt?raw";
import { library } from "../library";

const app = JSON.parse(metadata) as { productName: string; version: string };
export function About({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  function open(url: string) {
    void library.openSource(url).catch((reason) => setError(String(reason)));
  }
  return (
    <dialog
      ref={dialog}
      className="about-dialog"
      onCancel={onClose}
      aria-labelledby="about-title"
    >
      <button
        className="icon-action about-close"
        aria-label="Close About"
        title="Close"
        onClick={onClose}
      >
        <X size={16} />
      </button>
      <img src={icon} alt="" />
      <h2 id="about-title">{app.productName}</h2>
      <p>Version {app.version}</p>
      <p>A workspace for crafting better AI agent instructions.</p>
      <div className="about-links">
        <button
          onClick={() => open("https://github.com/candiun/agents-director")}
        >
          <ExternalLink size={17} /> GitHub
        </button>
        <button
          onClick={() =>
            open("https://github.com/candiun/agents-director/issues")
          }
        >
          <Bug size={17} /> Report an issue
        </button>
      </div>
      <details className="about-notices">
        <summary>Third-party notices</summary>
        <pre>{notices}</pre>
      </details>
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
