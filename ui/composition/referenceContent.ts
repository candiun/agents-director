import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { skillFrontmatter } from "./frontmatter";

export type ReferencePart = {
  type: string;
  depth?: number;
  position?: { start: { offset?: number }; end: { offset?: number } };
};

export function referenceParts(content: string): ReferencePart[] {
  const { body, offset } = skillFrontmatter(content);
  const parts = fromMarkdown(body, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  }).children as ReferencePart[];

  return parts.map((part) => ({
    ...part,
    position: part.position && {
      start: { offset: (part.position.start.offset ?? 0) + offset },
      end: { offset: (part.position.end.offset ?? 0) + offset },
    },
  }));
}

export function sourceOffset(content: string, offset: number): number {
  let index = 0;
  let normalized = 0;

  while (normalized < offset && index < content.length) {
    if (content[index] === "\r" && content[index + 1] === "\n") index++;
    index++;
    normalized++;
  }

  return index;
}

export function selectionTitle(
  content: string,
  title: string,
  parts: ReferencePart[],
  start: number,
): string {
  const heading = parts
    .filter(
      (part) =>
        part.type === "heading" &&
        (part.position?.start.offset ?? Infinity) <= start,
    )
    .at(-1);

  return heading?.position
    ? content
        .slice(heading.position.start.offset, heading.position.end.offset)
        .replace(/^#+\s*/, "")
        .trim() || title
    : title;
}

export function sectionEnd(
  parts: ReferencePart[],
  index: number,
  contentLength: number,
): number | undefined {
  const part = parts[index];
  if (!part) return undefined;
  if (part.type !== "heading") return part.position?.end.offset;

  const next = parts
    .slice(index + 1)
    .find(
      (item) =>
        item.type === "heading" && (item.depth ?? 6) <= (part.depth ?? 6),
    );

  return next?.position?.start.offset ?? contentLength;
}
