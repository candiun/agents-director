import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const rust = JSON.parse(
  execFileSync(
    "cargo",
    [
      "about",
      "generate",
      "--workspace",
      "--locked",
      "--offline",
      "--fail",
      "--format",
      "json",
    ],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  ),
);
const sections = [
  "Third-party notices\n\nGenerated from the npm and Rust lockfiles. This inventory includes build and platform dependencies that may not be present in every distribution. Some Rust packages do not include their original license files; their upstream copyright notices require further review. See docs/third-party-license-audit.md.",
];
for (const [path, info] of Object.entries(lock.packages).sort(([a], [b]) =>
  a.localeCompare(b, "en"),
)) {
  if (!path || info.dev) continue;
  const dir = resolve(path);
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const files = readdirSync(dir)
    .filter((name) =>
      /^(license|licence|copying|notice|copyright)(\.|$|-)/i.test(name),
    )
    .sort();
  const texts = files.map(
    (name) => `${name}:\n${readFileSync(join(dir, name), "utf8")}`,
  );
  if (
    !texts.length &&
    manifest.name === "js-tiktoken" &&
    manifest.version === "1.0.21"
  )
    texts.push(readFileSync("licenses/js-tiktoken-MIT.txt", "utf8"));
  if (
    manifest.name === "@fontsource/ibm-plex-mono" &&
    manifest.version === "5.3.0"
  )
    texts.push(`Upstream OFL:\n${readFileSync("licenses/ibm-plex-mono-OFL-1.1.txt", "utf8")}`);
  if (!texts.length) throw new Error(`Missing license text for ${path}`);
  sections.push(
    `npm: ${manifest.name} ${manifest.version}\nLicense: ${info.license || "unknown"}\n\n${texts.join("\n\n")}`,
  );
}
// These crates are MIT-only at the pinned upstream revision; cargo-about lacks their copyright notice.
const objc2MitPackages = new Set([
  "block2@0.6.2",
  "objc2@0.6.5",
  "objc2-encode@4.1.0",
  "objc2-foundation@0.3.2",
]);
const objc2Crates = [];
const firstPartyCrates = [];

for (const item of rust.licenses) {
  const crates = [];
  for (const { crate: pkg } of item.used_by) {
    const name = `${pkg.name} ${pkg.version}${pkg.authors.length ? ` (${pkg.authors.join(", ")})` : ""}`;
    if (pkg.name === "agents-director" || pkg.name === "codex-runner") {
      firstPartyCrates.push(name);
      continue;
    }

    if (item.id === "MIT" && objc2MitPackages.has(`${pkg.name}@${pkg.version}`)) {
      objc2Crates.push(name);
      continue;
    }

    if (
      item.id === "BSD-3-Clause" &&
      pkg.name === "alloc-stdlib" &&
      pkg.version === "0.3.0"
    ) {
      const text = readFileSync("licenses/alloc-stdlib-0.3.0-BSD-3-Clause.txt", "utf8");
      sections.push(`Rust: ${item.id}\n${name}\n\n${text}`);
    } else {
      crates.push(name);
    }
  }
  if (crates.length) {
    crates.sort();
    sections.push(`Rust: ${item.id}\n${crates.join("\n")}\n\n${item.text}`);
  }

  if (objc2Crates.length && item.id === "MIT") {
    objc2Crates.sort();
    const text = readFileSync("licenses/objc2-MIT.txt", "utf8").trim();
    sections.push(`Rust: MIT\n${objc2Crates.join("\n")}\n\n${text}`);
  }
}
if (firstPartyCrates.length) {
  firstPartyCrates.sort();
  const license = readFileSync("LICENSE", "utf8").trim();
  sections.push(`Rust: MIT\n${firstPartyCrates.join("\n")}\n\n${license}`);
}

writeFileSync(
  "THIRD_PARTY_NOTICES.txt",
  sections
    .join("\n\n" + "=".repeat(72) + "\n\n")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "") + "\n",
);
