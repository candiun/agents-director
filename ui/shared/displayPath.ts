import { homeDir } from "@tauri-apps/api/path";
import { useEffect, useState } from "react";

let homeDirectory: Promise<string> | undefined;

export function useDisplayPath() {
  const [home, setHome] = useState("");
  useEffect(() => {
    homeDirectory ??= homeDir().catch(() => "");
    void homeDirectory.then(setHome);
  }, []);
  return (path: string) => {
    const root = home.replace(/[\\/]+$/, "");
    const compare = (value: string) => {
      const normalized = value.replace(/\\/g, "/");
      return /^[a-z]:/i.test(normalized)
        ? normalized.toLowerCase()
        : normalized;
    };
    return root &&
      (compare(path) === compare(root) ||
        compare(path).startsWith(`${compare(root)}/`))
      ? `~${path.slice(root.length).replace(/\\/g, "/")}`
      : path;
  };
}
