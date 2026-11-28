import { diffLines } from "diff";

interface Props {
  base: string;
  disk: string;
  draft: string;
}

function Changes({ before, after }: { before: string; after: string }) {
  if (before === after) return <p>No changes.</p>;
  return (
    <pre className="conflict-diff">
      {diffLines(before, after).map((part, index) => (
        <span
          key={index}
          className={
            part.added ? "added" : part.removed ? "removed" : undefined
          }
        >
          {part.value}
        </span>
      ))}
    </pre>
  );
}

export function ConflictDiff({ base, disk, draft }: Props) {
  return (
    <details>
      <summary>Compare changes with the last saved version</summary>
      <div className="conflict-columns">
        <section>
          <h3>Changes on disk</h3>
          <Changes before={base} after={disk} />
        </section>
        <section>
          <h3>Your draft changes</h3>
          <Changes before={base} after={draft} />
        </section>
      </div>
    </details>
  );
}
