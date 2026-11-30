import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Columns2,
  FileText,
  FlaskConical,
  GitCompareArrows,
  Layers,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  Maximize2,
  MessageSquare,
  Minimize2,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import "./analysis-inspector.css";

export type AnalysisResult = {
  assessment: {
    preference: "a" | "b" | "comparable" | "inconclusive";
    justification: string;
  };
  findings: {
    id: string;
    category: string;
    title: string;
    summary: string;
    a: string;
    b: string;
    labelA: string;
    labelB: string;
    significance: string;
    excerptA: string;
    excerptB: string;
    instructionA: string;
    instructionB: string;
    hypothesis: string;
  }[];
  limitations: string[];
};

type Finding = AnalysisResult["findings"][number];
type View = "summary" | "details" | "side-by-side";
type Candidate = 0 | 1;
type EvidenceSource = "response" | "instructions";
type OnEvidence = (
  candidate: Candidate,
  source: EvidenceSource,
  excerpt: string,
) => void;

const views: { value: View; label: string; icon: LucideIcon }[] = [
  { value: "summary", label: "Summary", icon: Sparkles },
  { value: "details", label: "Details", icon: ListChecks },
  { value: "side-by-side", label: "Side by side", icon: Columns2 },
];

function categoryIcon(category: string): LucideIcon {
  const value = category.toLowerCase();
  if (/test|verif|valid/.test(value)) return FlaskConical;
  if (/architect|design|approach|structur/.test(value)) return Layers;
  if (/instruct|adher|complet|task/.test(value)) return ListChecks;
  if (/error|safety|reliab/.test(value)) return ShieldCheck;
  if (/refer|context|source/.test(value)) return BookOpen;
  if (/depend|package/.test(value)) return Package;
  if (/lang|response|concis/.test(value)) return MessageSquare;
  if (/assumpt|uncertain/.test(value)) return Lightbulb;
  if (/code|implement/.test(value)) return FileText;
  return GitCompareArrows;
}

function CandidateBadge({ candidate }: { candidate: Candidate }) {
  return (
    <span
      className="analysis-inspector__badge"
      data-candidate={candidate === 0 ? "a" : "b"}
      aria-label={`Candidate ${candidate === 0 ? "A" : "B"}`}
    >
      {candidate === 0 ? "A" : "B"}
    </span>
  );
}

function Evidence({
  candidate,
  source,
  excerpt,
  onEvidence,
  showCandidate = true,
}: {
  candidate: Candidate;
  source: EvidenceSource;
  excerpt: string;
  onEvidence: OnEvidence;
  showCandidate?: boolean;
}) {
  const name = candidate === 0 ? "A" : "B";
  const sourceName = source === "response" ? "response" : "instructions";
  return (
    <div
      className="analysis-inspector__evidence"
      data-candidate={candidate === 0 ? "a" : "b"}
    >
      <div className="analysis-inspector__evidence-label">
        {showCandidate && <CandidateBadge candidate={candidate} />}
        <span>
          {source === "response" ? "Response evidence" : "Instructions"}
        </span>
      </div>
      {excerpt.trim() ? (
        <button
          type="button"
          className="analysis-inspector__excerpt"
          title={`Show in candidate ${name} ${sourceName}`}
          onClick={() => onEvidence(candidate, source, excerpt)}
        >
          <span className="analysis-inspector__sr-only">
            Show in candidate {name} {sourceName}:{" "}
          </span>
          {excerpt}
        </button>
      ) : (
        <span className="analysis-inspector__unavailable">
          Evidence unavailable
        </span>
      )}
    </div>
  );
}

function Summary({
  result,
  onFinding,
}: {
  result: AnalysisResult;
  onFinding: (id: string) => void;
}) {
  const assessment = result.assessment;
  const outcome = {
    a: "A preferred for this task",
    b: "B preferred for this task",
    comparable: "Comparable for this task",
    inconclusive: "Inconclusive for this task",
  }[assessment.preference];
  const candidate =
    assessment.preference === "a"
      ? 0
      : assessment.preference === "b"
        ? 1
        : null;

  return (
    <>
      <section className="analysis-inspector__assessment">
        <h3>AI assessment</h3>
        <div className="analysis-inspector__outcome">
          {candidate !== null && <CandidateBadge candidate={candidate} />}
          <strong>{outcome}</strong>
        </div>
        <p>{assessment.justification}</p>
      </section>
      <section className="analysis-inspector__section">
        <h3>Comparison</h3>
        {result.findings.length ? (
          <div className="analysis-inspector__summary-list">
            {result.findings.map((finding) => {
              const Icon = categoryIcon(finding.category);
              return (
                <button
                  type="button"
                  className="analysis-inspector__summary-row"
                  key={finding.id}
                  onClick={() => onFinding(finding.id)}
                >
                  <Icon
                    className="analysis-inspector__category-icon"
                    size={16}
                    aria-hidden="true"
                  />
                  <span className="analysis-inspector__summary-content">
                    <strong>{finding.title}</strong>
                    <span className="analysis-inspector__summary-text">
                      {finding.summary}
                    </span>
                    <span className="analysis-inspector__summary-values">
                      <span>
                        <CandidateBadge candidate={0} />{" "}
                        {finding.labelA || "Not reported"}
                      </span>
                      <span>
                        <CandidateBadge candidate={1} />{" "}
                        {finding.labelB || "Not reported"}
                      </span>
                    </span>
                  </span>
                  <ChevronRight
                    className="analysis-inspector__chevron"
                    size={15}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="analysis-inspector__empty">
            No meaningful differences were reported.
          </p>
        )}
      </section>
    </>
  );
}

function FindingDetails({
  finding,
  onEvidence,
}: {
  finding: Finding;
  onEvidence: OnEvidence;
}) {
  const hasInstructions = Boolean(finding.instructionA || finding.instructionB);
  return (
    <div className="analysis-inspector__finding-content">
      <div className="analysis-inspector__observations">
        <div>
          <CandidateBadge candidate={0} />
          <p>{finding.a || "Not reported"}</p>
        </div>
        <div>
          <CandidateBadge candidate={1} />
          <p>{finding.b || "Not reported"}</p>
        </div>
      </div>
      {finding.significance && (
        <div className="analysis-inspector__explanation">
          <strong>Why it matters</strong>
          <p>{finding.significance}</p>
        </div>
      )}
      <div className="analysis-inspector__evidence-group">
        <h4>Supporting response evidence</h4>
        <Evidence
          candidate={0}
          source="response"
          excerpt={finding.excerptA}
          onEvidence={onEvidence}
        />
        <Evidence
          candidate={1}
          source="response"
          excerpt={finding.excerptB}
          onEvidence={onEvidence}
        />
      </div>
      {hasInstructions && (
        <div className="analysis-inspector__evidence-group">
          <h4>
            {finding.hypothesis
              ? "Possible instruction influence"
              : "Relevant instructions"}
          </h4>
          {finding.hypothesis && <p>{finding.hypothesis}</p>}
          <Evidence
            candidate={0}
            source="instructions"
            excerpt={finding.instructionA}
            onEvidence={onEvidence}
          />
          <Evidence
            candidate={1}
            source="instructions"
            excerpt={finding.instructionB}
            onEvidence={onEvidence}
          />
        </div>
      )}
    </div>
  );
}

function Details({
  findings,
  expanded,
  onExpand,
  onEvidence,
  id,
}: {
  findings: Finding[];
  expanded: string | undefined;
  onExpand: (id: string | undefined) => void;
  onEvidence: OnEvidence;
  id: string;
}) {
  if (!findings.length) {
    return (
      <p className="analysis-inspector__empty">
        No meaningful differences were reported.
      </p>
    );
  }
  return (
    <section
      className="analysis-inspector__details"
      aria-label="Comparison details"
    >
      {findings.map((finding, index) => {
        const Icon = categoryIcon(finding.category);
        const isExpanded = finding.id === expanded;
        const panelId = `${id}-finding-${index}`;
        return (
          <div className="analysis-inspector__finding" key={finding.id}>
            <button
              type="button"
              className="analysis-inspector__finding-toggle"
              aria-expanded={isExpanded}
              aria-controls={panelId}
              onClick={() => onExpand(isExpanded ? undefined : finding.id)}
            >
              <Icon
                className="analysis-inspector__category-icon"
                size={16}
                aria-hidden="true"
              />
              <span>
                <strong>{finding.title}</strong>
                <small>{finding.summary}</small>
              </span>
              {isExpanded ? (
                <ChevronDown size={15} aria-hidden="true" />
              ) : (
                <ChevronRight size={15} aria-hidden="true" />
              )}
            </button>
            <div id={panelId} hidden={!isExpanded}>
              {isExpanded && (
                <FindingDetails finding={finding} onEvidence={onEvidence} />
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function SideBySide({
  findings,
  onEvidence,
  onExpand,
}: {
  findings: Finding[];
  onEvidence: OnEvidence;
  onExpand: () => void;
}) {
  if (!findings.length) {
    return (
      <p className="analysis-inspector__empty">
        No meaningful differences were reported.
      </p>
    );
  }
  return (
    <section
      className="analysis-inspector__side"
      aria-label="Side-by-side comparison"
    >
      <p className="analysis-inspector__narrow-note">
        <button type="button" onClick={onExpand}>
          Expand for a wider comparison
        </button>
      </p>
      {findings.map((finding) => {
        const Icon = categoryIcon(finding.category);
        return (
          <div className="analysis-inspector__side-finding" key={finding.id}>
            <h3>
              <Icon size={15} aria-hidden="true" /> {finding.title}
            </h3>
            <div className="analysis-inspector__side-pair">
              {([0, 1] as const).map((candidate) => (
                <div
                  className="analysis-inspector__side-candidate"
                  key={candidate}
                >
                  <div className="analysis-inspector__side-heading">
                    <CandidateBadge candidate={candidate} />
                    <strong>Candidate {candidate === 0 ? "A" : "B"}</strong>
                  </div>
                  <p>
                    {(candidate === 0 ? finding.a : finding.b) ||
                      "Not reported"}
                  </p>
                  <Evidence
                    candidate={candidate}
                    source="response"
                    excerpt={
                      candidate === 0 ? finding.excerptA : finding.excerptB
                    }
                    onEvidence={onEvidence}
                    showCandidate={false}
                  />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function AnalysisInspector({
  result,
  status,
  onClose,
  onRefresh,
  onCancel,
  onEvidence,
  preference,
  onPreference,
  outdated,
}: {
  result: AnalysisResult | undefined;
  status: string;
  onClose: () => void;
  onRefresh: () => void;
  onCancel: () => void;
  onEvidence: OnEvidence;
  preference: "a" | "equal" | "b" | undefined;
  onPreference: (value: "a" | "equal" | "b" | undefined) => void;
  outdated: boolean;
}) {
  const [view, setView] = useState<View>("summary");
  const [expanded, setExpanded] = useState<string>();
  const [focused, setFocused] = useState(false);
  const id = useId();
  const running = status === "Running";

  useEffect(() => {
    if (status === "Completed") {
      setView("summary");
      setExpanded(undefined);
    }
  }, [status]);

  return (
    <aside
      className={`analysis-inspector${focused ? " analysis-inspector--focused" : ""}`}
      aria-label="Differences analysis"
    >
      <div className="analysis-inspector__shell">
        <header className="analysis-inspector__header">
          <Sparkles
            className="analysis-inspector__sparkles"
            size={17}
            aria-hidden="true"
          />
          <h2>Differences</h2>
          <button
            type="button"
            className="analysis-inspector__icon"
            title="Run analysis again"
            aria-label="Run analysis again"
            disabled={running}
            onClick={onRefresh}
          >
            <RefreshCw size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="analysis-inspector__icon"
            title={focused ? "Restore inspector size" : "Expand inspector"}
            aria-label={focused ? "Restore inspector size" : "Expand inspector"}
            aria-pressed={focused}
            onClick={() => setFocused(!focused)}
          >
            {focused ? (
              <Minimize2 size={15} aria-hidden="true" />
            ) : (
              <Maximize2 size={15} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="analysis-inspector__icon"
            title="Close analysis"
            aria-label="Close analysis"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div
          className="analysis-inspector__views"
          role="group"
          aria-label="Analysis view"
        >
          {views.map(({ value, label, icon: Icon }) => (
            <button
              type="button"
              key={value}
              aria-pressed={view === value}
              onClick={() => setView(value)}
            >
              <Icon size={14} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <div className="analysis-inspector__body">
          {outdated && result && (
            <p className="analysis-inspector__notice">
              Evaluation criteria changed since this analysis. Refresh to use
              the current criteria.
            </p>
          )}
          {running && (
            <div className="analysis-inspector__status" role="status">
              <LoaderCircle
                className="analysis-inspector__spinner"
                size={15}
                aria-hidden="true"
              />
              <span>
                {result
                  ? "Updating analysis; showing the previous result."
                  : "Comparing responses and gathering evidence…"}
              </span>
              <button type="button" onClick={onCancel}>
                Stop
              </button>
            </div>
          )}
          {!running && status === "Cancelled" && (
            <p className="analysis-inspector__notice" role="status">
              {result
                ? "Analysis stopped. Showing the previous result."
                : "Analysis stopped. Refresh to try again."}
            </p>
          )}
          {!running && status !== "Completed" && status !== "Cancelled" && (
            <p
              className="analysis-inspector__notice analysis-inspector__notice--error"
              role="alert"
            >
              {result
                ? "Could not update analysis. Showing the previous result. "
                : "Analysis failed. "}
              {status}
            </p>
          )}
          {status === "Completed" && !result && (
            <p
              className="analysis-inspector__notice analysis-inspector__notice--error"
              role="alert"
            >
              Analysis returned an invalid format. Refresh to try again.
            </p>
          )}
          {result && (
            <>
              {view === "summary" && (
                <Summary
                  result={result}
                  onFinding={(findingId) => {
                    setExpanded(findingId);
                    setView("details");
                  }}
                />
              )}
              {view === "details" && (
                <Details
                  findings={result.findings}
                  expanded={expanded}
                  onExpand={setExpanded}
                  onEvidence={onEvidence}
                  id={id}
                />
              )}
              {view === "side-by-side" && (
                <SideBySide
                  findings={result.findings}
                  onEvidence={onEvidence}
                  onExpand={() => setFocused(true)}
                />
              )}
              {result.limitations.length > 0 && (
                <section className="analysis-inspector__limitations">
                  <h3>Limitations</h3>
                  <ul>
                    {result.limitations.map((limitation, index) => (
                      <li key={index}>{limitation}</li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
          <section className="analysis-inspector__preference">
            <div className="analysis-inspector__preference-heading">
              <h3>Your preference</h3>
              {preference !== undefined && (
                <button type="button" onClick={() => onPreference(undefined)}>
                  Clear
                </button>
              )}
            </div>
            <p>Which response works better for you?</p>
            <div
              className="analysis-inspector__preference-options"
              role="group"
              aria-label="Your preference"
            >
              {(["a", "equal", "b"] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  data-preference={value}
                  aria-pressed={preference === value}
                  onClick={() =>
                    onPreference(preference === value ? undefined : value)
                  }
                >
                  {value === "equal" ? "Equal" : value.toUpperCase()}
                </button>
              ))}
            </div>
          </section>
          <p className="analysis-inspector__disclaimer">
            AI-assisted assessment of a single pass. Observed differences do not
            establish causation. Generated code is not executed or tested in the
            Playground.
          </p>
        </div>
      </div>
    </aside>
  );
}
