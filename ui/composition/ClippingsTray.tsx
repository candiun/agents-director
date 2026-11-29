import type { Clipping } from "./types";

interface Props {
  clippings: Clipping[];
  canInsert: boolean;
  onInsert: (content: string) => void;
  onSaveSnippet: (clipping: Clipping) => void;
  onRemove: (id: string) => void;
}

export function ClippingsTray({
  clippings,
  canInsert,
  onInsert,
  onSaveSnippet,
  onRemove,
}: Props) {
  return (
    <div className="clippings-list">
      {!clippings.length && <p>No clippings collected.</p>}
      {clippings.map((clip) => (
        <details key={clip.id}>
          <summary>{clip.title}</summary>
          <p>{clip.source.title}</p>
          <pre>{clip.content}</pre>
          <div className="actions">
            <button
              disabled={!canInsert}
              onClick={() => onInsert(clip.content)}
            >
              Insert
            </button>
            <button onClick={() => onSaveSnippet(clip)}>Save as snippet</button>
            <button onClick={() => onRemove(clip.id)}>Remove</button>
          </div>
        </details>
      ))}
    </div>
  );
}
