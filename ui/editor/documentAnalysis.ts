export interface Heading {
  title: string;
  depth: number;
  line: number;
  start: number;
}
export interface Section {
  title: string;
  tokens: number;
  line: number;
}
export interface Statistics {
  tokens: number;
  baseTokens: number;
  selectedTokens: number;
  words: number;
  characters: number;
  lines: number;
  nonempty: number;
  bytes: number;
  headings: Heading[];
  codeBlocks: number;
  listItems: number;
  links: number;
  sections: Section[];
}
