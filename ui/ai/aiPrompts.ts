import playgroundAnalysisPrompt from "../../templates/playground-analysis-prompt.txt?raw";
import { invoke } from "@tauri-apps/api/core";
export type Operation = "improve" | "reduce" | "rewrite" | "merge" | "custom";
export type PromptOperation = Operation | "playground_analysis";
export const operations: Record<
  PromptOperation,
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
    template: `Improve the clarity, consistency, and actionability of the document. Make wording more specific only when supported by the document or additional instructions. Preserve its requirements, conditions, exceptions, scope, and instruction strength unless the additional instructions explicitly request a change. Do not invent facts or requirements. Preserve Markdown structure, frontmatter, commands, code, paths, links, and exact values unless asked to change them. Put the complete edited document in the markdown field.

Document name: {{document_name}}
<document>
{{document}}
</document>

<additional_instructions>
{{user_instruction}}
</additional_instructions>`,
    variables: ["document", "document_name", "user_instruction"],
    required: ["document"],
  },
  reduce: {
    name: "Reduce token usage",
    description: "Remove redundancy without weakening instructions.",
    template: `Shorten the document by removing repetition and unnecessary words. Preserve all requirements, conditions, exceptions, scope, instruction strength, and Markdown structure. Keep frontmatter, commands, code, paths, links, and exact values unchanged. Do not add requirements. If a token target is provided, treat it as a goal, but do not sacrifice meaning to reach it. Put the complete edited document in the markdown field.

<document>
{{document}}
</document>

<target_tokens>
{{target_tokens}}
</target_tokens>
<additional_instructions>
{{user_instruction}}
</additional_instructions>`,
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
    template: `Rewrite the selection according to the request. Preserve its meaning and requirements except where the request explicitly changes them. Keep commands, code, paths, links, and exact values unchanged unless asked to change them. Keep the replacement compatible with the surrounding Markdown. Put only the replacement for the selection in the markdown field, not the complete document.

<selection>
{{selection}}
</selection>

<request>
{{user_instruction}}
</request>`,
    variables: ["selection", "user_instruction"],
    required: ["selection"],
  },
  merge: {
    name: "Merge content",
    description: "Incorporate a reference while preserving the destination.",
    template: `Integrate relevant reference content into the destination without replacing unrelated content. Preserve the destination's purpose, structure, requirements, conditions, exceptions, terminology, frontmatter, and instruction strength. Preserve commands, code, paths, links, and exact values. Avoid duplication and invented details. If the reference conflicts with the destination, keep the destination's instruction and report the conflict in the conflicts array. Put the complete merged destination in the markdown field.

Destination name: {{document_name}}
<destination>
{{document}}
</destination>

Reference name: {{reference_name}}
<reference>
{{reference}}
</reference>

<additional_instructions>
{{user_instruction}}
</additional_instructions>`,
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
    template: `Apply the request to the document. Preserve unrelated content and requirements, including their conditions, exceptions, and instruction strength. Keep Markdown structure, frontmatter, commands, code, paths, links, and exact values unchanged unless the request calls for changing them. Put the complete edited document in the markdown field.

Document name: {{document_name}}
<document>
{{document}}
</document>

<request>
{{user_instruction}}
</request>`,
    variables: ["document", "document_name", "user_instruction"],
    required: ["document", "user_instruction"],
  },
  playground_analysis: {
    name: "Playground analysis",
    description:
      "Customize how Playground responses are evaluated. Comparison data and the required response format are included automatically.",
    template: playgroundAnalysisPrompt,
    variables: [],
    required: [],
  },
};
let overrides: Partial<Record<PromptOperation, string>> = {};
export async function loadPrompts() {
  overrides =
    await invoke<Partial<Record<PromptOperation, string>>>("ai_prompts");
}
export function getPrompt(operation: PromptOperation) {
  return overrides[operation] ?? operations[operation].template;
}
export async function setPrompt(
  operation: PromptOperation,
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
  operation: PromptOperation,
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
