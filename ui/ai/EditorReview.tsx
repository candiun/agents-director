import { markdown } from "@codemirror/lang-markdown";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  WidgetType,
  lineNumbers,
} from "@codemirror/view";
import { useEffect, useRef } from "react";
import type { EditorReview as Review } from "./types";
import { operations } from "./aiPrompts";
import { Check, X } from "lucide-react";

class HunkActions extends WidgetType {
  constructor(
    private index: number,
    private review: Review,
  ) {
    super();
  }
  toDOM() {
    const controls = document.createElement("span");
    controls.className = "ai-hunk-controls";
    controls.dataset.group = String(this.index);
    for (const [label, symbol, decision] of [
      ["Reject", "✕", "rejected"],
      ["Accept", "✓", "accepted"],
    ] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = symbol;
      button.title = `${label} change ${this.index + 1}`;
      button.setAttribute("aria-label", button.title);
      button.setAttribute(
        "aria-pressed",
        String(this.review.decisions[this.index] === decision),
      );
      button.disabled = this.review.busy;
      button.addEventListener("click", () =>
        this.review.onDecision(this.index, decision),
      );
      controls.append(button);
    }
    return controls;
  }
  ignoreEvent() {
    return false;
  }
}

export function EditorReview({ review }: { review: Review }) {
  const host = useRef<HTMLDivElement>(null);
  const scrollTop = useRef<number | undefined>(undefined);

  useEffect(() => {
    let text = "";
    const ranges: { from: number; to: number; kind: string; group: number }[] =
      [];
    let group = 0;
    for (const part of review.parts) {
      if (part.unchanged !== undefined) {
        text += part.unchanged;
      } else if (part.change) {
        const decision = review.decisions[group++];
        if (decision === "accepted") {
          text += part.change.next;
          continue;
        }
        const selected = decision !== "rejected";
        for (const [value, kind] of [
          [part.change.old, "removed"],
          [part.change.next, "added"],
        ] as const) {
          if (!selected && kind === "added" && part.change.old) continue;
          if (!value) continue;
          if (kind === "added" && text && !text.endsWith("\n")) text += "\n";
          const from = text.length;
          text += value;
          ranges.push({
            from,
            to: text.length,
            kind: selected ? kind : "excluded",
            group: group - 1,
          });
        }
      }
    }
    const doc = EditorState.create({ doc: text });
    const anchors = new Map<number, { position: number; added: boolean }>();
    const marks = ranges.flatMap(({ from, to, kind, group }) => {
      const result = [];
      let current = doc.doc.lineAt(from).number;
      const last = doc.doc.lineAt(Math.max(from, to - 1)).number;
      const firstLine = doc.doc.line(current).from;
      const existing = anchors.get(group);
      if (!existing || (kind === "added" && !existing.added)) {
        anchors.set(group, { position: firstLine, added: kind === "added" });
      }
      while (current <= last) {
        const lineStart = doc.doc.line(current++).from;
        result.push(
          Decoration.line({
            class: `ai-review-${kind} ai-review-hunk-${group}`,
          }).range(lineStart),
        );
      }
      return result;
    });
    for (const [group, anchor] of anchors) {
      marks.push(
        Decoration.widget({
          widget: new HunkActions(group, review),
          side: 1,
        }).range(anchor.position),
      );
    }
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
    function highlightHunk(event: PointerEvent) {
      const target =
        event.target instanceof Element
          ? event.target.closest(".cm-line")
          : null;
      const groupClass = Array.from(target?.classList ?? []).find((name) =>
        /^ai-review-hunk-\d+$/.test(name),
      );
      const group = groupClass?.slice("ai-review-hunk-".length);
      view.dom
        .querySelectorAll<HTMLElement>(".ai-hunk-controls")
        .forEach((control) =>
          control.classList.toggle(
            "is-hovered",
            group !== undefined && control.dataset.group === group,
          ),
        );
    }
    function clearHighlight() {
      view.dom
        .querySelectorAll(".ai-hunk-controls.is-hovered")
        .forEach((control) => control.classList.remove("is-hovered"));
    }
    view.dom.addEventListener("pointermove", highlightHunk);
    view.dom.addEventListener("pointerleave", clearHighlight);
    const first = ranges[0]?.from ?? 0;
    if (scrollTop.current === undefined) {
      view.dispatch({
        effects: EditorView.scrollIntoView(first, { y: "center" }),
      });
    } else {
      view.scrollDOM.scrollTop = scrollTop.current;
    }
    return () => {
      scrollTop.current = view.scrollDOM.scrollTop;
      view.dom.removeEventListener("pointermove", highlightHunk);
      view.dom.removeEventListener("pointerleave", clearHighlight);
      view.destroy();
    };
  }, [review]);

  return (
    <div className="ai-editor-review">
      <div className="ai-review-toolbar">
        <strong>{operations[review.proposal.operation].name}</strong>
        <span>
          {review.decisions.filter((decision) => decision === "pending").length}{" "}
          pending{" "}
          {review.counts &&
            `· ${review.counts.original} → ${review.counts.proposed} tokens`}
        </span>
        <button
          className="icon-action"
          disabled={review.busy}
          title={
            review.stale || !review.decisions.includes("pending")
              ? "Reject proposal"
              : "Reject remaining changes"
          }
          aria-label={
            review.stale || !review.decisions.includes("pending")
              ? "Reject proposal"
              : "Reject remaining changes"
          }
          onClick={() => review.onRemaining("rejected")}
        >
          <X size={18} />
        </button>
        <button
          className="icon-action"
          disabled={
            review.busy || review.stale || !review.decisions.includes("pending")
          }
          title="Accept remaining changes"
          aria-label="Accept remaining changes"
          onClick={() => review.onRemaining("accepted")}
        >
          <Check size={18} />
        </button>
      </div>
      <div className="editor" ref={host} />
    </div>
  );
}
