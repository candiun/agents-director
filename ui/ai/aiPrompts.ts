import { invoke } from "@tauri-apps/api/core";
export type Operation = "improve" | "reduce" | "rewrite" | "merge" | "custom";
export const operations: Record<
  Operation,
  {
    name: string;
    description: string;
    template: string;
    variables: string[];
    required: string[];
  }
> = {
  improve: {
    name: "Improve instructions",
    description: "Improve clarity while preserving requirements.",
    template:
      "Improve clarity, specificity, consistency, and actionability. Preserve every requirement, condition, exception, and instruction strength.\n\nDocument: {{document_name}}\n\n{{document}}\n\nAdditional instructions: {{user_instruction}}",
    variables: ["document", "document_name", "user_instruction"],
    required: ["document"],
  },
  reduce: {
    name: "Reduce token usage",
    description: "Remove redundancy without weakening instructions.",
    template:
      "Reduce verbosity and duplication. Preserve all requirements, exceptions, commands, paths, and instruction strength. Do not add requirements.\n\n{{document}}\n\nTarget tokens: {{target_tokens}}\n{{user_instruction}}",
    variables: [
      "document",
      "document_name",
      "target_tokens",
      "user_instruction",
    ],
    required: ["document"],
  },
  rewrite: {
    name: "Rewrite selection",
    description: "Propose a replacement for selected Markdown.",
    template:
      "Rewrite only this selection as requested. Preserve its requirements and Markdown compatibility.\n\nSelection:\n{{selection}}\n\nRequest: {{user_instruction}}",
    variables: ["selection", "user_instruction"],
    required: ["selection"],
  },
  merge: {
    name: "Merge content",
    description: "Incorporate a reference while preserving the destination.",
    template:
      "Integrate relevant reference content into the destination. Preserve existing purpose, structure, requirements, terminology, frontmatter, technical details, exceptions, and instruction strength. Avoid duplication and unrelated changes. Preserve the destination on conflicts and report each conflict separately.\n\nDestination: {{document_name}}\n{{document}}\n\nReference: {{reference_name}}\n{{reference}}\n\nAdditional instructions: {{user_instruction}}",
    variables: [
      "document",
      "document_name",
      "reference",
      "reference_name",
      "user_instruction",
    ],
    required: ["document", "reference"],
  },
  custom: {
    name: "Custom prompt",
    description: "Propose a transformation described by the user.",
    template:
      "Transform the document according to this request while preserving unrelated requirements and Markdown structure.\n\nRequest: {{user_instruction}}\n\nDocument: {{document_name}}\n{{document}}",
    variables: ["document", "document_name", "user_instruction"],
    required: ["document", "user_instruction"],
  },
};
let overrides: Partial<Record<Operation, string>> = {};
export async function loadPrompts() {
  overrides = await invoke<Partial<Record<Operation, string>>>("ai_prompts");
}
export function getPrompt(operation: Operation) {
  return overrides[operation] ?? operations[operation].template;
}
export async function setPrompt(
  operation: Operation,
  value: string | undefined,
) {
  await invoke("ai_save_prompt", { operation, template: value ?? null });
  if (value === undefined) delete overrides[operation];
  else overrides[operation] = value;
}
export function resolvePrompt(
  operation: Operation,
  context: Record<string, string>,
) {
  return resolveTemplate(operation, getPrompt(operation), context);
}
export function resolveTemplate(
  operation: Operation,
  template: string,
  context: Record<string, string>,
) {
  const definition = operations[operation];
  for (const variable of definition.required) {
    if (!context[variable]?.trim())
      throw new Error(`Missing required context: ${variable}.`);
    if (!template.includes(`{{${variable}}}`))
      throw new Error(`Prompt must include {{${variable}}}.`);
  }
  let result = "",
    rest = template;
  while (rest.includes("{{")) {
    const start = rest.indexOf("{{"),
      end = rest.indexOf("}}", start + 2);
    if (end < 0) throw new Error("Unclosed prompt variable.");
    const name = rest.slice(start + 2, end);
    if (!definition.variables.includes(name))
      throw new Error(`Unknown prompt variable: ${name}.`);
    result += rest.slice(0, start) + (context[name] ?? "");
    rest = rest.slice(end + 2);
  }
  return result + rest;
}
