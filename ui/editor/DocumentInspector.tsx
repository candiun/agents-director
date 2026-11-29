import {
  AlignLeft,
  BarChart3,
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  CodeXml,
  FileText,
  HardDrive,
  Hash,
  Info,
  Link,
  List,
  X,
} from "lucide-react";
import {
  useState,
  type Dispatch,
  type PointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Statistics } from "./documentAnalysis";

interface Props {
  width: number;
  resize: (event: PointerEvent) => void;
  documentKey: string;
  cursorLine: number;
  hasSelection: boolean;
  onClose: () => void;
  stats?: Statistics;
  tokenInfo: RefObject<HTMLParagraphElement | null>;
  tokenInfoId: string;
  tokenInfoOpen: boolean;
  setTokenInfoOpen: Dispatch<SetStateAction<boolean>>;
  onHeading: (line: number) => void;
}

const outlineStates = new Map<
  string,
  { open: boolean; collapsed: Set<number> }
>();
const colors = [
  "#527fa9",
  "#57977a",
  "#8973a8",
  "#ad8056",
  "#4f929b",
  "#ae6e78",
];
const number = (value: number) => value.toLocaleString();
const percentage = (value: number, total: number) =>
  `${(total ? (value / total) * 100 : 0).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;

function fileSize(bytes: number) {
  if (bytes < 1024) return `${number(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export function DocumentInspector(props: Props) {
  return <InspectorContent key={props.documentKey} {...props} />;
}

function InspectorContent({
  width,
  resize,
  documentKey,
  cursorLine,
  hasSelection,
  onClose,
  stats,
  tokenInfo,
  tokenInfoId,
  tokenInfoOpen,
  setTokenInfoOpen,
  onHeading,
}: Props) {
  const [outline, setOutline] = useState(
    () =>
      outlineStates.get(documentKey) ?? {
        open: false,
        collapsed: new Set<number>(),
      },
  );
  function updateOutline(next: typeof outline) {
    outlineStates.set(documentKey, next);
    setOutline(next);
  }

  const sections = stats?.sections ?? [];
  const total = sections.reduce((sum, section) => sum + section.tokens, 0);
  const activeHeading = (stats?.headings ?? []).reduce(
    (active, heading, index) => (heading.line <= cursorLine ? index : active),
    -1,
  );
  const hiddenDepths: number[] = [];

  return (
    <section
      className="inspector"
      style={{ width }}
      aria-label="Document Inspector"
    >
      <div
        className="resize-handle"
        onPointerDown={resize}
        role="separator"
        aria-label="Resize inspector"
      />
      <header className="inspector-header">
        <BarChart3 size={16} />
        <strong>Document Inspector</strong>
        <button
          className="icon-action"
          aria-label="Close inspector"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </header>
      {stats && (
        <>
          <div className="inspector-primary">
            <p className="token-label" ref={tokenInfo}>
              Estimated tokens
              <button
                className="icon-action"
                aria-label="About estimated tokens"
                aria-describedby={tokenInfoId}
                aria-expanded={tokenInfoOpen}
                onClick={() => setTokenInfoOpen((open) => !open)}
              >
                <Info size={14} />
              </button>
              <span
                id={tokenInfoId}
                role="tooltip"
                className="token-info-popup"
              >
                Tokens are pieces of text processed by an AI model. Larger
                documents use more of the model's available space and may cost
                more to process. The full request can also include instructions
                and references. Actual counts vary by model. The change shown is
                relative to the saved document.
              </span>
            </p>
            <div className="token-total">
              {number(stats.tokens)}{" "}
              <small>
                {stats.tokens !== stats.baseTokens &&
                  `${stats.tokens > stats.baseTokens ? "+" : ""}${number(stats.tokens - stats.baseTokens)}`}
              </small>
            </div>
            {hasSelection && (
              <p className="selection-tokens">
                Selection: ~{number(stats.selectedTokens)} tokens
              </p>
            )}
            <div className="inspector-grid primary-grid">
              {[
                [FileText, number(stats.words), "Words"],
                [CodeXml, number(stats.lines), "Lines"],
                [HardDrive, fileSize(stats.bytes), "Size"],
              ].map(([Icon, value, label]) => {
                const MetricIcon = Icon as typeof FileText;
                return (
                  <div className="inspector-tile" key={label as string}>
                    <MetricIcon size={15} />
                    <strong>{value as string}</strong>
                    <span>{label as string}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <section className="inspector-section">
            <div className="inspector-section-heading">
              <h3>Token distribution</h3>
              <span>{number(sections.length)} sections</span>
            </div>
            <div className="distribution" aria-label="Token distribution">
              {sections.map((section, index) => (
                <button
                  key={index}
                  className="distribution-segment"
                  style={{
                    flexGrow: total ? section.tokens : 1,
                    backgroundColor: colors[index % colors.length],
                  }}
                  title={`${section.title}: ${number(section.tokens)} tokens (${percentage(section.tokens, total)})`}
                  aria-label={`${section.title}: ${number(section.tokens)} tokens, ${percentage(section.tokens, total)}`}
                  onClick={() => onHeading(section.line)}
                />
              ))}
            </div>
          </section>
          <section className="inspector-section">
            <button
              className="outline-toggle"
              aria-expanded={outline.open}
              onClick={() => updateOutline({ ...outline, open: !outline.open })}
            >
              {outline.open ? (
                <ChevronDown size={15} />
              ) : (
                <ChevronRight size={15} />
              )}
              <strong>Outline</strong>
              <span>{number(stats.headings.length)}</span>
            </button>
            {outline.open && (
              <nav className="inspector-outline" aria-label="Document outline">
                {stats.headings.map((heading, index) => {
                  while (
                    hiddenDepths.length &&
                    (hiddenDepths[hiddenDepths.length - 1] ?? 0) >=
                      heading.depth
                  )
                    hiddenDepths.pop();
                  const hidden = hiddenDepths.length > 0;
                  const collapsed = outline.collapsed.has(heading.line);
                  if (collapsed) hiddenDepths.push(heading.depth);
                  if (hidden) return null;
                  const sectionIndex =
                    index + sections.length - stats.headings.length;
                  const section = sections[sectionIndex];
                  const hasChildren =
                    (stats.headings[index + 1]?.depth ?? 0) > heading.depth;
                  return (
                    <div
                      className={`outline-row${activeHeading === index ? " active" : ""}`}
                      key={index}
                      style={{ paddingLeft: (heading.depth - 1) * 12 }}
                    >
                      {hasChildren ? (
                        <button
                          className="outline-disclosure"
                          aria-label={`${collapsed ? "Expand" : "Collapse"} ${heading.title || "Untitled heading"}`}
                          aria-expanded={!collapsed}
                          onClick={() => {
                            const next = new Set(outline.collapsed);
                            if (collapsed) next.delete(heading.line);
                            else next.add(heading.line);
                            updateOutline({ ...outline, collapsed: next });
                          }}
                        >
                          {collapsed ? (
                            <ChevronRight size={13} />
                          ) : (
                            <ChevronDown size={13} />
                          )}
                        </button>
                      ) : (
                        <span className="outline-disclosure" />
                      )}
                      <button
                        className="outline-link"
                        title={`Line ${number(heading.line)}`}
                        onClick={() => onHeading(heading.line)}
                      >
                        <span
                          className="outline-dot"
                          style={{
                            backgroundColor:
                              colors[sectionIndex % colors.length],
                          }}
                        />
                        <span className="outline-title">
                          {heading.title || "Untitled heading"}
                        </span>
                        <span className="outline-value">
                          {number(section?.tokens ?? 0)}
                        </span>
                        <span className="outline-percent">
                          {percentage(section?.tokens ?? 0, total)}
                        </span>
                      </button>
                    </div>
                  );
                })}
                {!stats.headings.length && (
                  <p className="outline-empty">No headings</p>
                )}
              </nav>
            )}
          </section>
          <section className="inspector-section">
            <div className="inspector-section-heading">
              <h3>Additional statistics</h3>
            </div>
            <div className="inspector-grid additional-grid">
              {[
                [Hash, stats.headings.length, "Headings"],
                [List, stats.listItems, "List items"],
                [CodeXml, stats.codeBlocks, "Code blocks"],
                [Link, stats.links, "Links"],
                [CaseSensitive, stats.characters, "Characters"],
                [AlignLeft, stats.nonempty, "Non-empty lines"],
              ].map(([Icon, value, label]) => {
                const MetricIcon = Icon as typeof FileText;
                return (
                  <div className="inspector-tile" key={label as string}>
                    <MetricIcon size={14} />
                    <strong>{number(value as number)}</strong>
                    <span>{label as string}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
