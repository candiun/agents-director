import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState, Text } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

export interface EditorHandle { goToLine: (line: number) => void }
export interface EditorSelection { text: string; line: number; column: number }

interface Props {
  initial: string;
  readOnly: boolean;
  onEdit: (text: string) => void;
  label?: string;
  editorRef?: Ref<EditorHandle>;
  onSelection?: (selection: EditorSelection) => void;
}

// Mount once per opened revision so undo history belongs to exactly one document.
export function MarkdownEditor({ initial, readOnly, onEdit, label = "Library item Markdown", editorRef, onSelection }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const initialText = useRef(initial);
  const onChange = useRef(onEdit);
  const onSelect = useRef(onSelection);
  useEffect(() => { onChange.current = onEdit; }, [onEdit]);
  useEffect(() => { onSelect.current = onSelection; }, [onSelection]);
  useImperativeHandle(editorRef, () => ({ goToLine(line) {
    const view = editor.current;
    if (!view) return;
    const position = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines))).from;
    view.dispatch({ selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: "center" }) });
    view.focus();
  } }), []);
  useEffect(() => {
    const content = initialText.current;
    const separator = content.includes("\r\n") ? "\r\n" : "\n";
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: Text.of(content.split(separator)),
        extensions: [
          EditorState.lineSeparator.of(separator), markdown(), lineNumbers(), history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          syntaxHighlighting(defaultHighlightStyle), EditorView.lineWrapping,
          EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
          EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "false" }),
          EditorView.updateListener.of(update => {
            if (update.docChanged) onChange.current(update.state.sliceDoc());
            if (update.selectionSet || update.docChanged) {
              const range = update.state.selection.main;
              const line = update.state.doc.lineAt(range.head);
              onSelect.current?.({ text: update.state.sliceDoc(range.from, range.to), line: line.number, column: range.head - line.from + 1 });
            }
          }),
        ],
      }),
    });
    editor.current = view;
    return () => { editor.current = null; view.destroy(); };
  }, [readOnly, label]);
  return <div className="editor" ref={host} />;
}
