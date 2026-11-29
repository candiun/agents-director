import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Copy } from "lucide-react";
import { cssLanguage } from "@codemirror/lang-css";
import { htmlLanguage } from "@codemirror/lang-html";
import {
  javascriptLanguage,
  jsxLanguage,
  typescriptLanguage,
  tsxLanguage,
} from "@codemirror/lang-javascript";
import { markdownLanguage } from "@codemirror/lang-markdown";
import type { Language } from "@codemirror/language";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import { isValidElement, useMemo, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function CodeBlock({
  code,
  language,
  onError,
}: {
  code: string;
  language: string;
  onError: (reason: unknown) => void;
}) {
  const content = useMemo(() => {
    const parser = (
      {
        js: javascriptLanguage,
        javascript: javascriptLanguage,
        jsx: jsxLanguage,
        ts: typescriptLanguage,
        typescript: typescriptLanguage,
        tsx: tsxLanguage,
        css: cssLanguage,
        html: htmlLanguage,
        md: markdownLanguage,
        markdown: markdownLanguage,
      } as Record<string, Language>
    )[language.toLowerCase()]?.parser;
    if (!parser) return code;
    const parts: ReactNode[] = [];
    let offset = 0;
    highlightTree(parser.parse(code), classHighlighter, (from, to, classes) => {
      if (from > offset) parts.push(code.slice(offset, from));
      parts.push(
        <span key={from} className={classes}>
          {code.slice(from, to)}
        </span>,
      );
      offset = to;
    });
    if (offset < code.length) parts.push(code.slice(offset));
    return parts;
  }, [code, language]);
  return (
    <div className="playground-code-block">
      <button
        className="icon-action"
        aria-label="Copy code"
        title="Copy code"
        onClick={() => void writeText(code).catch(onError)}
      >
        <Copy size={14} />
      </button>
      <pre>
        <code>{content}</code>
      </pre>
    </div>
  );
}

export function RenderedResponse({
  text,
  onError,
}: {
  text: string;
  onError: (reason: unknown) => void;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        pre({ children }) {
          if (
            !isValidElement<{ className?: string; children?: ReactNode }>(
              children,
            )
          )
            return <pre>{children}</pre>;
          const language =
            /language-([^\s]+)/.exec(children.props.className || "")?.[1] || "";
          return (
            <CodeBlock
              code={String(children.props.children ?? "")}
              language={language}
              onError={onError}
            />
          );
        },
      }}
    >
      {text}
    </ReactMarkdown>
  );
}
