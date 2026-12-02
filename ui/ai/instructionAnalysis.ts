export interface InstructionAnalysisFinding {
  title: string;
  description: string;
  evidence: string[];
  suggestion: string;
}

export interface InstructionAnalysis {
  summary: string;
  findings: InstructionAnalysisFinding[];
}

function isFinding(value: unknown): value is InstructionAnalysisFinding {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (
    "title" in value &&
    typeof value.title === "string" &&
    "description" in value &&
    typeof value.description === "string" &&
    "evidence" in value &&
    Array.isArray(value.evidence) &&
    value.evidence.every((item: unknown) => typeof item === "string") &&
    "suggestion" in value &&
    typeof value.suggestion === "string"
  );
}

export function parseInstructionAnalysis(
  text: string,
): InstructionAnalysis | undefined {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?[\t ]*\r?\n([\s\S]*?)\r?\n```[\t ]*$/i.exec(
    trimmed,
  );
  try {
    const value: unknown = JSON.parse(fenced ? fenced[1]! : trimmed);
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !("summary" in value) ||
      typeof value.summary !== "string" ||
      !("findings" in value) ||
      !Array.isArray(value.findings) ||
      !value.findings.every(isFinding)
    )
      return undefined;
    return { summary: value.summary, findings: value.findings };
  } catch {
    return undefined;
  }
}
