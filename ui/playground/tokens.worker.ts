import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";

const encoding = new Tiktoken(ranks);
let previous = new Map<string, number>();

self.onmessage = (event: MessageEvent<{ id: number; values: string[] }>) => {
  const next = new Map<string, number>();
  const counts = event.data.values.map((value) => {
    const count = previous.get(value) ?? encoding.encode(value, [], []).length;
    next.set(value, count);
    return count;
  });
  previous = next;
  self.postMessage({
    id: event.data.id,
    counts,
  });
};
