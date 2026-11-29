import {
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory,
} from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { Compartment, EditorState, Text } from "@codemirror/state";
import {
  drawSelection,
  Decoration,
  highlightActiveLine,
  EditorView,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { usePreferences } from "../settings/preferences";
import { insertionPoints } from "./insertionPoints";

export interface EditorHandle {
  measure: () => void;
  goToLine: (line: number) => void;
  applyProposal: (base: string, content: string) => boolean;
  selectionAnchor: () => { left: number; top: number; bottom: number } | null;
  scrollToFraction: (fraction: number) => void;
}
export interface EditorSelection {
  text: string;
  line: number;
  column: number;
  start: number;
  end: number;
}

interface Props {
  initial: string;
  readOnly: boolean;
  onEdit: (text: string) => void;
  label?: string;
  editorRef?: Ref<EditorHandle>;
  onSelection?: (selection: EditorSelection) => void;
  insertion?: string;
  onInsertionDone?: () => void;
  diff?: { lines: number[]; kind: "added" | "removed" };
  onScroll?: (fraction: number) => void;
  language?: "markdown" | "javascript" | "typescript" | "css" | "html" | "text";
}

// Mount once per opened revision so undo history belongs to exactly one document.
export function MarkdownEditor({
  initial,
  readOnly,
  onEdit,
  label = "Library item Markdown",
  editorRef,
  onSelection,
  insertion,
  onInsertionDone,
  diff,
  onScroll,
  language = "markdown",
}: Props) {
  const prefs = usePreferences();
  const appearance = useRef(new Compartment());
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const initialText = useRef(initial);
  const mode = useRef(new Compartment());
  const diffDecoration = useRef(new Compartment());
  const scrollCallback = useRef(onScroll);
  scrollCallback.current = onScroll;
  const wasInserting = useRef(false);
  const onChange = useRef(onEdit);
  const onSelect = useRef(onSelection);
  useEffect(() => {
    onChange.current = onEdit;
  }, [onEdit]);
  useEffect(() => {
    onSelect.current = onSelection;
  }, [onSelection]);
  useImperativeHandle(
    editorRef,
    () => ({
      measure() {
        editor.current?.requestMeasure();
      },
      scrollToFraction(fraction) {
        const scroll = editor.current?.scrollDOM;
        if (!scroll) return;
        const target = fraction * (scroll.scrollHeight - scroll.clientHeight);
        if (Math.abs(scroll.scrollTop - target) > 1) scroll.scrollTop = target;
      },
      selectionAnchor() {
        const view = editor.current;
        if (!view || view.state.selection.main.empty) return null;
        const range = view.state.selection.main;
        if (range.to < view.viewport.from || range.from > view.viewport.to)
          return null;
        const position = Math.max(
          range.from,
          view.viewport.from,
          Math.min(range.head, range.to, view.viewport.to),
        );
        return view.coordsAtPos(position);
      },
      goToLine(line) {
        const view = editor.current;
        if (!view) return;
        const position = view.state.doc.line(
          Math.max(1, Math.min(line, view.state.doc.lines)),
        ).from;
        view.dispatch({
          selection: { anchor: position },
          effects: EditorView.scrollIntoView(position, { y: "center" }),
        });
        view.focus();
      },
      applyProposal(base, content) {
        const view = editor.current;
        if (!view || view.state.readOnly || view.state.sliceDoc() !== base)
          return false;
        view.dispatch({
          changes: {
            from: 0,
            to: view.state.doc.length,
            insert: Text.of(content.split(/\r\n|\r|\n/)),
          },
          annotations: isolateHistory.of("full"),
        });
        view.focus();
        return true;
      },
    }),
    [],
  );
  useEffect(() => {
    const content = initialText.current;
    const separator = content.includes("\r\n") ? "\r\n" : "\n";
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: Text.of(content.split(separator)),
        extensions: [
          EditorState.lineSeparator.of(separator),
          language === "markdown"
            ? markdown()
            : language === "javascript"
              ? javascript({ jsx: true })
              : language === "typescript"
                ? javascript({ typescript: true, jsx: true })
                : language === "css"
                  ? css()
                  : language === "html"
                    ? html()
                    : [],
          appearance.current.of([]),
          diffDecoration.current.of([]),
          drawSelection(),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          syntaxHighlighting(defaultHighlightStyle),
          mode.current.of([
            EditorState.readOnly.of(readOnly),
            EditorView.editable.of(!readOnly),
          ]),
          EditorView.contentAttributes.of({
            "aria-label": label,
            spellcheck: "false",
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChange.current(update.state.sliceDoc());
            if (update.selectionSet || update.docChanged) {
              const range = update.state.selection.main;
              const line = update.state.doc.lineAt(range.head);
              onSelect.current?.({
                text: update.state.sliceDoc(range.from, range.to),
                line: line.number,
                column: range.head - line.from + 1,
                start: update.state.sliceDoc(0, range.from).length,
                end: update.state.sliceDoc(0, range.to).length,
              });
            }
          }),
        ],
      }),
    });
    editor.current = view;
    const reportScroll = () => {
      const scroll = view.scrollDOM;
      const range = scroll.scrollHeight - scroll.clientHeight;
      if (range > 0) scrollCallback.current?.(scroll.scrollTop / range);
    };
    view.scrollDOM.addEventListener("scroll", reportScroll, { passive: true });
    return () => {
      view.scrollDOM.removeEventListener("scroll", reportScroll);
      editor.current = null;
      view.destroy();
    };
  }, [readOnly, label, language]);
  useEffect(() => {
    const view = editor.current;
    if (!view) return;
    const ranges = (diff?.lines ?? [])
      .filter((line) => line >= 1 && line <= view.state.doc.lines)
      .map((line) =>
        Decoration.line({ class: `playground-diff-${diff!.kind}` }).range(
          view.state.doc.line(line).from,
        ),
      );
    view.dispatch({
      effects: diffDecoration.current.reconfigure(
        EditorView.decorations.of(Decoration.set(ranges, true)),
      ),
    });
  }, [diff, label, readOnly]);
  useEffect(() => {
    const view = editor.current;
    if (!view) return;
    view.dispatch({
      effects: appearance.current.reconfigure([
        ...(prefs.lineNumbers ? [lineNumbers()] : []),
        ...(prefs.wordWrap ? [EditorView.lineWrapping] : []),
        ...(prefs.activeLine ? [highlightActiveLine()] : []),
      ]),
    });
  }, [
    prefs.fontFamily,
    prefs.fontSize,
    prefs.lineHeight,
    prefs.lineNumbers,
    prefs.wordWrap,
    prefs.activeLine,
    readOnly,
    label,
  ]);
  useEffect(() => {
    const view = editor.current;
    if (!view) return;
    view.dispatch({
      effects: mode.current.reconfigure(
        insertion !== undefined
          ? insertionPoints(view, insertion, () => onInsertionDone?.())
          : [
              EditorState.readOnly.of(readOnly),
              EditorView.editable.of(!readOnly),
            ],
      ),
    });
    if (wasInserting.current && insertion === undefined) view.focus();
    wasInserting.current = insertion !== undefined;
  }, [insertion, readOnly, onInsertionDone]);
  const family =
    prefs.fontFamily === "menlo"
      ? "Menlo, monospace"
      : prefs.fontFamily === "monaco"
        ? "Monaco, monospace"
        : "ui-monospace, monospace";
  return (
    <div
      className="editor"
      data-preferences
      ref={host}
      style={{
        fontFamily: family,
        fontSize: prefs.fontSize,
        lineHeight: prefs.lineHeight,
      }}
    />
  );
}
