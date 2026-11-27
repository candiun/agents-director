import { isolateHistory } from "@codemirror/commands";
import { EditorState, Text, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { fromMarkdown } from "mdast-util-from-markdown";

type Position = { line: number; column: number };
type Block = { position?: { start: Position } };

export function insertionPoints(view: EditorView, content: string, done: () => void): Extension {
  const source = view.state.sliceDoc();
  const blocks = fromMarkdown(source).children as Block[];
  const position = ({ line, column }: Position) => view.state.doc.line(line).from + column - 1;
  const points = new Set([0, view.state.doc.length]);
  for (const block of blocks) {
    if (block.position) {
      points.add(position(block.position.start));
    }
  }
  class InsertWidget extends WidgetType {
    constructor(readonly at: number) { super(); }
    toDOM() {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "insertion-point";
      button.setAttribute("aria-label", `Insert at line ${view.state.doc.lineAt(this.at).number}`);
      button.innerHTML = '<span class="insertion-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12" fill="none"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg></span><span class="insertion-line" aria-hidden="true"></span>';
      const preview = document.createElement("span");
      preview.className = "insertion-preview";
      preview.textContent = "Insert here";
      button.append(preview);
      const insertContent = () => {
        const current = view.state.sliceDoc();
        if (current !== source) { done(); return; }
        const normalized = view.state.doc.toString();
        const fragment = content.replace(/\r\n?|\n/g, "\n");
        const left = normalized.slice(0, this.at), right = normalized.slice(this.at);
        const before = left ? "\n".repeat(Math.max(0, 2 - (left.match(/\n*$/)?.[0].length ?? 0) - (fragment.match(/^\n*/)?.[0].length ?? 0))) : "";
        const after = right ? "\n".repeat(Math.max(0, 2 - (fragment.match(/\n*$/)?.[0].length ?? 0) - (right.match(/^\n*/)?.[0].length ?? 0))) : "";
        const insert = Text.of((before + fragment + after).split("\n"));
        view.dispatch({ changes: { from: this.at, insert }, selection: { anchor: this.at + before.length, head: this.at + before.length + fragment.length }, annotations: isolateHistory.of("full"), scrollIntoView: true });
        done();
        view.focus();
      };
      button.addEventListener("click", insertContent);
      return button;
    }
    ignoreEvent() { return false; }
  }
  const decorations = [...points].sort((a, b) => a - b).map(at => Decoration.widget({ widget: new InsertWidget(at), block: true, side: at === view.state.doc.length ? 1 : -1 }).range(at));
  return [EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.decorations.of(Decoration.set(decorations))];
}
