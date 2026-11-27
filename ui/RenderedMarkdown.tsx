import Markdown from "react-markdown";

export function RenderedMarkdown({ content }: { content: string }) {
  return <div className="rendered-markdown"><Markdown components={{
    a: ({ children }) => <span>{children}</span>,
    img: () => null,
  }}>{content}</Markdown></div>;
}
