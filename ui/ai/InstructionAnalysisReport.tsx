import { useId, useMemo, useState, type KeyboardEvent } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode2,
  FlaskConical,
  FileSearch,
  GitCompareArrows,
  Link,
  Lightbulb,
  ListFilter,
  Minimize2,
  ListTree,
  MessageCircleQuestion,
  RefreshCw,
  Shield,
  Sparkles,
} from "lucide-react";
import { library } from "../library";
import type { InstructionAnalysis } from "./instructionAnalysis";

interface Props {
  report: InstructionAnalysis;
  documentName: string;
  analyzedContent: string;
  currentContent: string;
  stale: boolean;
  disabled: boolean;
  reanalyzeDisabled: boolean;
  onReanalyze: () => void;
  onEvidence: (excerpt: string) => void;
  onImprove: (instructions: string) => void;
  onError: (message: string) => void;
}

const tabs = ["overview", "findings", "standards"] as const;
type Tab = (typeof tabs)[number];

function findingIcon(title: string) {
  if (/\b(test\w*|verif\w*|check\w*)\b/i.test(title)) return FlaskConical;
  if (/\b(portab\w*|machine-specific|absolute path|reference)\b/i.test(title))
    return Link;
  if (/\b(scope|task-specific|missing)\b/i.test(title)) return ListFilter;
  if (/\b(token\w*|efficien\w*)\b/i.test(title)) return Minimize2;
  if (/\b(skill\w*|metadata)\b/i.test(title)) return FileCode2;
  if (
    /\b(conflict|conflicting|contradict\w*|inconsisten\w*|overlap\w*)\b/i.test(
      title,
    )
  )
    return GitCompareArrows;
  if (/\b(redundan\w*|duplicat\w*|repeat\w*)\b/i.test(title)) return Copy;
  if (/\b(ambig\w*|unclear|clarity|vague|specific\w*)\b/i.test(title))
    return MessageCircleQuestion;
  if (/\b(constraint\w*|boundar\w*|safety|secur\w*)\b/i.test(title))
    return Shield;
  if (/\b(structur\w*|format\w*|organi[sz]\w*|section\w*)\b/i.test(title))
    return ListTree;
  if (/\b(guidance|standard\w*|prompting)\b/i.test(title)) return BookOpen;
  return Lightbulb;
}

function findingTone(Icon: ReturnType<typeof findingIcon>) {
  if (Icon === Link) return "amber";
  if (Icon === FlaskConical) return "green";
  if (Icon === GitCompareArrows || Icon === Copy || Icon === ListTree)
    return "purple";
  return "blue";
}

function uniqueOffset(content: string, excerpt: string) {
  if (!excerpt) return -1;
  const first = content.indexOf(excerpt);
  return first !== -1 && content.indexOf(excerpt, first + 1) === -1
    ? first
    : -1;
}

function lineLabel(content: string, offset: number, length: number) {
  let start = 1;
  for (let i = 0; i < offset; i++) {
    if (content[i] === "\n" || (content[i] === "\r" && content[i + 1] !== "\n"))
      start++;
  }
  let end = start;
  for (let i = offset; i < offset + length - 1; i++) {
    if (content[i] === "\n" || (content[i] === "\r" && content[i + 1] !== "\n"))
      end++;
  }
  return start === end ? `Line ${start}` : `Lines ${start}–${end}`;
}

function EvidenceExcerpt({
  excerpt,
  analyzedContent,
  currentContent,
  onEvidence,
}: {
  excerpt: string;
  analyzedContent: string;
  currentContent: string;
  onEvidence: (excerpt: string) => void;
}) {
  const analyzed = useMemo(() => {
    const offset = uniqueOffset(analyzedContent, excerpt);
    return {
      offset,
      location:
        offset === -1
          ? undefined
          : lineLabel(analyzedContent, offset, excerpt.length),
    };
  }, [analyzedContent, excerpt]);
  const contentChanged = analyzedContent !== currentContent;
  const currentOffset =
    analyzed.offset === -1 || !contentChanged
      ? analyzed.offset
      : uniqueOffset(currentContent, excerpt);
  const location = analyzed.location
    ? `${analyzed.location}${contentChanged ? " in analyzed document" : ""}`
    : undefined;
  const navigable = currentOffset !== -1;

  return (
    <blockquote className="instruction-evidence">
      {navigable ? (
        <button type="button" onClick={() => onEvidence(excerpt)}>
          <span className="instruction-evidence-text">{excerpt}</span>
          <span className="instruction-evidence-location">
            {location} <span>Show in document</span> <ArrowUpRight size={13} />
          </span>
        </button>
      ) : (
        <div>
          <span className="instruction-evidence-text">
            {excerpt || "Empty excerpt"}
          </span>
          <span className="instruction-evidence-unavailable">
            {location ? `${location}. ` : ""}
            Not uniquely found in the{" "}
            {analyzed.offset === -1 ? "analyzed" : "current"} document.
          </span>
        </div>
      )}
    </blockquote>
  );
}

export function InstructionAnalysisReport({
  report,
  documentName,
  analyzedContent,
  currentContent,
  stale,
  disabled,
  reanalyzeDisabled,
  onReanalyze,
  onEvidence,
  onImprove,
  onError,
}: Props) {
  const id = useId();
  const [tab, setTab] = useState<Tab>("overview");
  const [selected, setSelected] = useState(() =>
    report.findings.map(() => true),
  );
  const [expanded, setExpanded] = useState(() =>
    report.findings.map(() => false),
  );
  const count = selected.filter(Boolean).length;

  function openGuidance(url: string) {
    void library.openSource(url).catch((reason) => onError(String(reason)));
  }

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.indexOf(tab);
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = (index + 1) % tabs.length;
        break;
      case "ArrowLeft":
        next = (index + tabs.length - 1) % tabs.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setTab(tabs[next]!);
    const buttons =
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons[next]?.focus();
  }

  return (
    <div className="instruction-analysis">
      <header className="instruction-analysis-heading">
        <span className="instruction-analysis-icon">
          <FileSearch size={18} aria-hidden="true" />
        </span>
        <div className="instruction-analysis-heading-text">
          <h2>Document analysis</h2>
          <p title={documentName}>{documentName}</p>
        </div>
        <button
          type="button"
          className="instruction-reanalyze"
          aria-label="Reanalyze document"
          title="Reanalyze document"
          disabled={reanalyzeDisabled}
          onClick={onReanalyze}
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      </header>

      {stale && (
        <p className="instruction-analysis-stale" role="status">
          The document changed since this analysis. Reanalyze before reviewing
          improvements.
        </p>
      )}

      <div
        className="instruction-analysis-tabs"
        role="tablist"
        aria-label="Analysis report"
        onKeyDown={moveTab}
      >
        {tabs.map((item) => (
          <button
            type="button"
            role="tab"
            key={item}
            id={`${id}-tab-${item}`}
            aria-controls={`${id}-panel-${item}`}
            aria-selected={tab === item}
            tabIndex={tab === item ? 0 : -1}
            onClick={() => setTab(item)}
          >
            {item === "overview"
              ? "Overview"
              : item === "findings"
                ? "Findings"
                : "Standards"}
            {item === "findings" && (
              <span className="instruction-tab-count">
                {report.findings.length}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="instruction-analysis-scroll">
        <section
          className="instruction-analysis-panel"
          role="tabpanel"
          id={`${id}-panel-overview`}
          aria-labelledby={`${id}-tab-overview`}
          hidden={tab !== "overview"}
          tabIndex={0}
        >
          <h3>
            {report.findings.length}{" "}
            {report.findings.length === 1 ? "finding" : "findings"}
          </h3>
          {report.summary.length > 240 ? (
            <details className="instruction-summary-expand">
              <summary>
                {report.summary.slice(0, 240).trimEnd()}…{" "}
                <span>Show full summary</span>
              </summary>
              <p className="instruction-analysis-summary">{report.summary}</p>
            </details>
          ) : (
            <p className="instruction-analysis-summary">{report.summary}</p>
          )}
          {report.findings.length > 0 && (
            <div className="instruction-overview-findings">
              <h3>Key findings</h3>
              {report.findings.map((finding, index) => {
                const Icon = findingIcon(finding.title);
                return (
                  <div className="instruction-overview-finding" key={index}>
                    <input
                      type="checkbox"
                      aria-label={`Include ${finding.title} in improvements`}
                      checked={selected[index]}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setSelected((previous) =>
                          previous.map((value, i) =>
                            i === index ? checked : value,
                          ),
                        );
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setExpanded(report.findings.map((_, i) => i === index));
                        setTab("findings");
                        requestAnimationFrame(() =>
                          document
                            .getElementById(`${id}-finding-${index}`)
                            ?.scrollIntoView({ block: "nearest" }),
                        );
                      }}
                    >
                      <span
                        className="instruction-finding-icon"
                        data-tone={findingTone(Icon)}
                      >
                        <Icon size={15} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>{finding.title}</strong>
                        <small>{finding.description}</small>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="instruction-analysis-panel"
          role="tabpanel"
          id={`${id}-panel-findings`}
          aria-labelledby={`${id}-tab-findings`}
          hidden={tab !== "findings"}
          tabIndex={0}
        >
          {report.findings.length === 0 ? (
            <p className="ai-muted">No supported findings were identified.</p>
          ) : (
            <>
              <div className="instruction-analysis-title">
                <h3>Findings</h3>
                <span className="instruction-tab-count">
                  {report.findings.length}
                </span>
              </div>
              <div className="instruction-findings">
                {report.findings.map((finding, index) => {
                  const Icon = findingIcon(finding.title);
                  return (
                    <div
                      className="instruction-finding"
                      id={`${id}-finding-${index}`}
                      key={index}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Include ${finding.title} in improvements`}
                        checked={selected[index]}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setSelected((previous) =>
                            previous.map((value, i) =>
                              i === index ? checked : value,
                            ),
                          );
                        }}
                      />
                      <details
                        open={expanded[index]}
                        onToggle={(event) => {
                          const open = event.currentTarget.open;
                          setExpanded((previous) =>
                            previous[index] === open
                              ? previous
                              : previous.map((_, i) => i === index && open),
                          );
                        }}
                      >
                        <summary>
                          <span
                            className="instruction-finding-icon"
                            data-tone={findingTone(Icon)}
                          >
                            <Icon size={15} aria-hidden="true" />
                          </span>
                          <span className="instruction-finding-copy">
                            <strong>{finding.title}</strong>
                            <small>{finding.description}</small>
                          </span>
                          <ChevronDown size={16} aria-hidden="true" />
                        </summary>
                        {expanded[index] && (
                          <div className="instruction-finding-detail">
                            <p>{finding.description}</p>
                            <strong>Evidence</strong>
                            {finding.evidence.length === 0 ? (
                              <p className="ai-muted">
                                No excerpt was provided.
                              </p>
                            ) : (
                              finding.evidence.map((excerpt, i) => (
                                <EvidenceExcerpt
                                  key={i}
                                  excerpt={excerpt}
                                  analyzedContent={analyzedContent}
                                  currentContent={currentContent}
                                  onEvidence={onEvidence}
                                />
                              ))
                            )}
                            <strong>Suggested improvement</strong>
                            <p className="instruction-finding-suggestion">
                              {finding.suggestion}
                            </p>
                          </div>
                        )}
                      </details>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section
          className="instruction-analysis-panel instruction-guidance"
          role="tabpanel"
          id={`${id}-panel-standards`}
          aria-labelledby={`${id}-tab-standards`}
          hidden={tab !== "standards"}
          tabIndex={0}
        >
          <h3>
            <BookOpen size={17} aria-hidden="true" /> Evaluation guidance
          </h3>
          <p>These sources inform the analysis, not a compliance score.</p>
          <button
            type="button"
            onClick={() =>
              openGuidance(
                "https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api",
              )
            }
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>
              OpenAI prompt-writing guidance
              <small>Writing clear and specific instructions.</small>
            </span>
            <ExternalLink size={14} />
          </button>
          <button
            type="button"
            onClick={() =>
              openGuidance(
                "https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/prompt-templates-and-variables",
              )
            }
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>
              Anthropic prompting guidance
              <small>Structuring prompts and their context.</small>
            </span>
            <ExternalLink size={14} />
          </button>
        </section>
      </div>

      {report.findings.length > 0 && (
        <footer className="instruction-improve">
          <div>
            <span aria-live="polite">
              {count} of {report.findings.length} findings selected
            </span>
            <button
              type="button"
              className="instruction-select-all"
              onClick={() =>
                setSelected(
                  report.findings.map(() => count !== report.findings.length),
                )
              }
            >
              {count === report.findings.length ? "Deselect all" : "Select all"}
            </button>
          </div>
          <div>
            <button
              type="button"
              disabled={disabled || count === 0}
              onClick={() =>
                onImprove(
                  report.findings
                    .filter((_, index) => selected[index])
                    .map(
                      (finding) =>
                        `- ${finding.title}: ${finding.suggestion}\n  Evidence: ${finding.evidence.join("; ")}`,
                    )
                    .join("\n"),
                )
              }
            >
              <Sparkles size={15} aria-hidden="true" /> Review improvements
            </button>
          </div>
          <small>No changes are applied without your review.</small>
        </footer>
      )}
    </div>
  );
}
