import { useDisplayPath } from "./displayPath";

export function PathLabel({
  path,
  name,
  remote = false,
}: {
  path: string;
  name: string;
  remote?: boolean;
}) {
  const displayPath = useDisplayPath();
  let value = remote
    ? path.replace(/^https?:\/\//i, "")
    : displayPath(path).replace(/\\/g, "/");
  const suffix = `/${name}`;
  if (value.endsWith(suffix)) value = value.slice(0, -name.length);
  const match = value.match(/^(~\/|\/|[A-Za-z]:\/|[^/]+\/)/);
  const prefix = match?.[0] ?? "";
  const tail = value.slice(prefix.length);

  return (
    <small className="path-label" title={path}>
      <span>{prefix}</span>
      <span>
        <bdi dir="ltr">{tail}</bdi>
      </span>
    </small>
  );
}
