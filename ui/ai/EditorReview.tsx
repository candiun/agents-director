import { markdown } from "@codemirror/lang-markdown";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { Decoration, EditorView, lineNumbers } from "@codemirror/view";
import { useEffect, useRef } from "react";
import type { EditorReview as Review } from "./types";
import { operations } from "./aiPrompts";
import { ChevronDown, ChevronUp } from "lucide-react";

export function EditorReview({
  review,
  line,
}: {
  review: Review;
  line: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const first = useRef(0);
  const positions = useRef<number[]>([]);
  const active = useRef(0);

  useEffect(() => {
    let text = "";
    const ranges: { from: number; to: number; kind: string }[] = [];
    let group = 0;
    positions.current = [];
    for (const part of review.parts) {
      if (part.unchanged !== undefined) {
        text += part.unchanged;
      } else if (part.change) {
        const selected = review.accepted[group++];
        positions.current.push(text.length);
        for (const [value, kind] of [
          [part.change.old, "removed"],
          [part.change.next, "added"],
        ] as const) {
          if (!selected && kind === "added") continue;
          if (!value) continue;
          if (kind === "added" && text && !text.endsWith("\n")) text += "\n";
          const from = text.length;
          text += value;
          ranges.push({
            from,
            to: text.length,
            kind: selected ? kind : "excluded",
          });
        }
      }
    }
    const doc = EditorState.create({ doc: text });
    const marks = ranges.flatMap(({ from, to, kind }) => {
      const result = [];
      let current = doc.doc.lineAt(from).number;
      const last = doc.doc.lineAt(Math.max(from, to - 1)).number;
      while (current <= last) {
        result.push(
          Decoration.line({ class: `ai-review-${kind}` }).range(
            doc.doc.line(current++).from,
          ),
        );
      }
      return result;
    });
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text,
        extensions: [
          markdown(),
          lineNumbers(),
          syntaxHighlighting(defaultHighlightStyle),
          EditorView.lineWrapping,
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.decorations.of(Decoration.set(marks, true)),
          EditorView.contentAttributes.of({ "aria-label": "Proposed changes" }),
        ],
      }),
    });
    editor.current = view;
    first.current = ranges[0]?.from ?? 0;
    view.dispatch({
      effects: EditorView.scrollIntoView(first.current, { y: "center" }),
    });
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [review.parts, review.accepted]);

  useEffect(() => {
    const view = editor.current;
    if (!view || !line) return;
    const position = view.state.doc.line(
      Math.min(line, view.state.doc.lines),
    ).from;
    view.dispatch({
      effects: EditorView.scrollIntoView(position, { y: "center" }),
    });
  }, [line, review]);

  function navigate(offset: number) {
    const view = editor.current;
    const targets = positions.current;
    if (!view || !targets.length) return;
    active.current =
      (active.current + offset + targets.length) % targets.length;
    view.dispatch({
      effects: EditorView.scrollIntoView(targets[active.current]!, {
        y: "center",
      }),
    });
  }

  return (
    <div className="ai-editor-review">
      <div className="ai-review-toolbar">
        <strong>{operations[review.proposal.operation].name}</strong>
        <span>
          {review.accepted.length} changes{" "}
          {review.counts &&
            `· ${review.counts.original} → ${review.counts.proposed} tokens`}
        </span>
        <div className="ai-review-navigation">
          <button
            className="icon-action"
            title="Previous change"
            aria-label="Previous change"
            onClick={() => navigate(-1)}
          >
            <ChevronUp size={15} />
          </button>
          <button
            className="icon-action"
            title="Next change"
            aria-label="Next change"
            onClick={() => navigate(1)}
          >
            <ChevronDown size={15} />
          </button>
        </div>
      </div>
      <div className="editor" ref={host} />
    </div>
  );
}
