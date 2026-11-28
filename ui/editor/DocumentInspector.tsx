import { Info } from "lucide-react";
import type { Dispatch, PointerEvent, RefObject, SetStateAction } from "react";
import type { Statistics } from "./documentAnalysis";

interface Props {
  width: number;
  resize: (event: PointerEvent) => void;
  view: "statistics" | "outline";
  setView: Dispatch<SetStateAction<"statistics" | "outline">>;
  stats?: Statistics;
  tokenInfo: RefObject<HTMLParagraphElement | null>;
  tokenInfoId: string;
  tokenInfoOpen: boolean;
  setTokenInfoOpen: Dispatch<SetStateAction<boolean>>;
  onHeading: (line: number) => void;
}

export function DocumentInspector({
  width,
  resize,
  view,
  setView,
  stats,
  tokenInfo,
  tokenInfoId,
  tokenInfoOpen,
  setTokenInfoOpen,
  onHeading,
}: Props) {
  return (
    <section className="inspector" style={{ width }}>
      <div
        className="resize-handle"
        onPointerDown={resize}
        role="separator"
        aria-label="Resize inspector"
      />
      <div className="inspector-tabs">
        <button
          aria-pressed={view === "statistics"}
          onClick={() => setView("statistics")}
        >
          Statistics
        </button>
        <button
          aria-pressed={view === "outline"}
          onClick={() => setView("outline")}
        >
          Outline
        </button>
      </div>
      {view === "statistics" && stats && (
        <>
          <p className="token-label" ref={tokenInfo}>
            Estimated tokens{" "}
            <button
              className="icon-action"
              aria-label="About estimated tokens"
              aria-describedby={tokenInfoId}
              aria-expanded={tokenInfoOpen}
              onClick={() => setTokenInfoOpen((open) => !open)}
            >
              <Info size={14} />
            </button>
            <span id={tokenInfoId} role="tooltip" className="token-info-popup">
              Estimated using the o200k_base tokenizer. The change shown is
              relative to the saved document; actual model usage varies.
            </span>
          </p>
          <div className="token-total">
            {stats.tokens.toLocaleString()}{" "}
            <small>
              {stats.tokens - stats.baseTokens !== 0 &&
                (stats.tokens - stats.baseTokens > 0 ? "+" : "")}
              {stats.tokens - stats.baseTokens || ""}
            </small>
          </div>
          <dl>
            {Object.entries({
              Words: stats.words,
              Characters: stats.characters,
              Lines: stats.lines,
              "Non-empty lines": stats.nonempty,
              "File size": `${stats.bytes} bytes`,
              Headings: stats.headings.length,
              "Code blocks": stats.codeBlocks,
              "List items": stats.listItems,
              Links: stats.links,
              "Selected tokens": stats.selectedTokens,
            }).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {typeof value === "number" ? value.toLocaleString() : value}
                </dd>
              </div>
            ))}
          </dl>
          <h3>Tokens by section</h3>
          {stats.sections.map((section, index) => (
            <div className="token-section" key={index}>
              <div>
                <span>{section.title}</span>
                <span>{section.tokens.toLocaleString()}</span>
              </div>
              <progress
                max={Math.max(stats.tokens, 1)}
                value={section.tokens}
              />
            </div>
          ))}
        </>
      )}
      {view === "outline" && stats && (
        <nav className="outline">
          {stats.headings.map((heading, index) => (
            <button
              key={index}
              style={{ paddingLeft: 8 + (heading.depth - 1) * 12 }}
              onClick={() => onHeading(heading.line)}
            >
              {heading.title || "Untitled heading"}{" "}
              <small>{heading.line}</small>
            </button>
          ))}
        </nav>
      )}
    </section>
  );
}
