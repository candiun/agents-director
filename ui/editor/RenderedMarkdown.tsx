import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function RenderedMarkdown({ content }: { content: string }) {
  return (
    <div className="rendered-markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children }) => <span>{children}</span>,
          img: () => null,
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
