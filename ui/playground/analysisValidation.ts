import type { AnalysisResult } from "./AnalysisInspector";

export function parseAnalysis(
  text: string,
  instructions: [string, string],
  responses: [string, string],
): AnalysisResult | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object") return;
    const result = value as Record<string, unknown>;
    if (
      !result.assessment ||
      typeof result.assessment !== "object" ||
      !Array.isArray(result.findings) ||
      !Array.isArray(result.limitations) ||
      !result.limitations.every((item: unknown) => typeof item === "string")
    )
      return;
    const assessment = result.assessment as Record<string, unknown>;
    if (
      !["a", "b", "comparable", "inconclusive"].includes(
        String(assessment.preference),
      ) ||
      typeof assessment.justification !== "string"
    )
      return;
    const keys = [
      "id",
      "category",
      "title",
      "summary",
      "a",
      "b",
      "labelA",
      "labelB",
      "significance",
      "excerptA",
      "excerptB",
      "instructionA",
      "instructionB",
      "hypothesis",
    ];
    const ids = new Set<string>();
    for (const item of result.findings) {
      if (
        !item ||
        typeof item !== "object" ||
        !keys.every((key) => typeof item[key] === "string") ||
        !item.id ||
        ids.has(item.id)
      )
        return;
      ids.add(item.id);
      for (const [key, source] of [
        ["excerptA", responses[0]],
        ["excerptB", responses[1]],
        ["instructionA", instructions[0]],
        ["instructionB", instructions[1]],
      ] as const) {
        const excerpt = item[key] as string;
        const index = excerpt ? source.indexOf(excerpt) : -1;
        if (index < 0 || source.indexOf(excerpt, index + 1) !== -1)
          item[key] = "";
      }
      if (!item.instructionA && !item.instructionB) item.hypothesis = "";
    }
    const supported = result.findings.filter(
      (item: Record<string, string>) => item.excerptA || item.excerptB,
    );
    if (
      (supported.length === 0 || supported.length !== result.findings.length) &&
      (assessment.preference === "a" || assessment.preference === "b")
    ) {
      assessment.preference = "inconclusive";
      assessment.justification = "The response evidence could not be verified.";
    }
    result.findings = supported;
    return value as AnalysisResult;
  } catch {
    return;
  }
}
