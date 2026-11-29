import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { Heading, Statistics } from "./documentAnalysis";

const encoding = new Tiktoken(ranks);

type Node = {
  type: string;
  value?: string;
  depth?: number;
  children?: Node[];
  position?: { start: { line: number; offset?: number } };
};

function text(node: Node): string {
  return node.value ?? node.children?.map(text).join("") ?? "";
}

self.onmessage = (
  event: MessageEvent<{
    id: number;
    content: string;
    base: string;
    selected: string;
  }>,
) => {
  const { id, content, base, selected } = event.data;
  const headings: Heading[] = [];
  let codeBlocks = 0,
    listItems = 0,
    links = 0;

  function visit(node: Node) {
    if (node.type === "heading" && node.position)
      headings.push({
        title: text(node),
        depth: node.depth ?? 1,
        line: node.position.start.line,
        start: node.position.start.offset ?? 0,
      });
    if (node.type === "code") codeBlocks++;
    if (node.type === "listItem") listItems++;
    if (node.type === "link" || node.type === "linkReference") links++;
    node.children?.forEach(visit);
  }

  visit(fromMarkdown(content) as Node);

  const count = (value: string) => encoding.encode(value, [], []).length;
  const ranges = headings.map((heading, index) => ({
    title: heading.title || "Untitled heading",
    start: heading.start,
    line: heading.line,
    end: headings[index + 1]?.start ?? content.length,
  }));
  if (headings[0]?.start !== 0 && (content.length || !headings.length))
    ranges.unshift({
      title: "Before first heading",
      start: 0,
      line: 1,
      end: headings[0]?.start ?? content.length,
    });

  const lines = content.split(/\r\n|\r|\n/);
  const stats: Statistics = {
    tokens: count(content),
    baseTokens: count(base),
    selectedTokens: count(selected),
    words: content.trim() ? content.trim().split(/\s+/u).length : 0,
    characters: Array.from(content).length,
    lines: lines.length,
    nonempty: lines.filter((line) => line.trim()).length,
    bytes: new TextEncoder().encode(content).length,
    headings,
    codeBlocks,
    listItems,
    links,
    sections: ranges.map((range) => ({
      title: range.title,
      tokens: count(content.slice(range.start, range.end)),
      line: range.line,
    })),
  };

  self.postMessage({ id, stats });
};
