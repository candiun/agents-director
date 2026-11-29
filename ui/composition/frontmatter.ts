import { parse } from "yaml";

export function skillFrontmatter(content: string): {
  body: string;
  offset: number;
  fields: [string, string][];
} {
  const match =
    /^(?:\uFEFF)?---\s*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!match) return { body: content, offset: 0, fields: [] };
  try {
    const data: unknown = parse(match[1] ?? "");
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error("Invalid frontmatter");
    const fields = Object.entries(data)
      .filter(
        ([, value]) =>
          typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean",
      )
      .map(([key, value]) => [key, String(value)] as [string, string]);
    return {
      body: content.slice(match[0].length),
      offset: match[0].length,
      fields,
    };
  } catch {
    return { body: content, offset: 0, fields: [] };
  }
}
