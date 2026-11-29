# Third-party license audit

This is an incomplete inventory, not a legal clearance or a substitute for the notices required when distributing the app. Platform-specific rights and notice review remains open.

## Scope and evidence

- The release workflow builds macOS arm64 and x86_64 DMGs, Linux x86_64 DEB and AppImage packages, and a Windows x86_64 NSIS installer. `THIRD_PARTY_NOTICES.txt` is imported into the About dialog. The release procedure now permits alpha builds without target-platform runtime testing when release notes clearly identify untested platforms; this does not waive license or notice checks.
- `scripts/generate-notices.mjs` collects npm lockfile entries and `cargo about generate --workspace --locked --offline --fail`. `about.toml` now scopes the Rust report to the release target triples and prefers Apache-2.0 when a crate declares it as an alternative to MIT. The generated list is still an inventory, not proof of what each artifact contains.
- Cargo's lockfile includes optional and platform-specific crates. Cargo-about evaluates the configured targets together, so the report can still include dependencies that do not ship in a particular artifact.
- The regenerated notice uses the project's actual `LICENSE` for its own Rust packages and selects the declared Apache-2.0 option for `eventsource-stream` 0.2.3. The four MIT-only objc2 core crates use the retained notice from upstream's [MIT license file](https://github.com/madsmtm/objc2/blob/main/LICENSE-MIT.txt); the pinned workspace identifies Mads Marquart as author. This supplies the missing attribution, but does not settle the separate Apple SDK-derived distribution question.
- The `alloc-stdlib` 0.3.0 crate archive matches the Cargo.lock checksum but omits a license file. Its archive identifies upstream commit `0a81fd6928ea3b33c8cd484aa4575d50ffb98012`, whose [BSD-3-Clause license](https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE) identifies Dropbox. The generator uses the retained `licenses/alloc-stdlib-0.3.0-BSD-3-Clause.txt` for that exact crate version rather than the generic placeholder.
- The app imports `js-tiktoken` 1.0.21 and its `o200k_base` ranks in two workers. The npm archive matches the lockfile integrity and contains no license file. Its [npm metadata](https://registry.npmjs.org/js-tiktoken/1.0.21) identifies upstream commit `4c8b748e07992c00386f3180af5c574b27b65139`; the retained `licenses/js-tiktoken-MIT.txt` is byte-identical to that commit's [MIT license](https://github.com/dqbd/tiktoken/blob/4c8b748e07992c00386f3180af5c574b27b65139/LICENSE), and is included in the generated notice.
- The packaged `o200k_base` rank map matches the 199,998 entries in OpenAI's separately hosted [rank file](https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken), whose SHA-256 matches the hash in OpenAI's [loader](https://github.com/openai/tiktoken/blob/main/tiktoken_ext/openai_public.py). The loader and the js-tiktoken [rank-generation script](https://github.com/dqbd/tiktoken/blob/4c8b748e07992c00386f3180af5c574b27b65139/scripts/ranks.ts) identify the source, but the separately hosted rank data's redistribution terms were not independently established by those references.
- The frontend imports Inter and IBM Plex Mono from `@fontsource` 5.3.0. Both npm archives match the lockfile integrity and include OFL-1.1 notices; the packaged WOFF files carry 2016 Inter Project Authors and 2017 IBM Corp. copyright metadata, respectively. The `@fontsource/ibm-plex-mono` notice does not mention a reserved name, while the [underlying Google Fonts license](https://github.com/google/fonts/blob/66f91f10f8e8590367c541bcb5adbe66c933f15f/ofl/ibmplexmono/OFL.txt) specifies the Reserved Font Name “Plex”. The original upstream OFL is retained in `licenses/ibm-plex-mono-OFL-1.1.txt` and included alongside the package notice. Whether the distributed subset and naming meet the OFL's conditions remains to be reviewed.
- The tracked `.agents/skills/refactor/SKILL.md` is byte-identical to [github/awesome-copilot at the locked commit](https://github.com/github/awesome-copilot/blob/93fc8b9ee3ef56b9b5e7261e6ce92d314cb2c1cf/skills/refactor/SKILL.md). Its corresponding [MIT license](https://github.com/github/awesome-copilot/blob/93fc8b9ee3ef56b9b5e7261e6ce92d314cb2c1cf/LICENSE), copyright GitHub, Inc., is retained beside the skill. Include it when distributing the skill or a substantial portion of it.
- `rusqlite` enables its bundled SQLite feature. The checksum-verified `libsqlite3-sys` 0.40.0 archive contains the SQLite 3.54.1 amalgamation; SQLite's [copyright statement](https://www.sqlite.org/copyright.html) describes its deliverable code as public domain. This does not establish the contents or terms of every other bundled or system-native component.
- `src-tauri/icons/` is configured for app bundles, `ui/settings/About.tsx` imports the app icon, and `media/screenshots/` is used by the README. The source asset `assets/director.svg` and these image files have no provenance or rights record established by this inspection.

## Outstanding work

1. For each release target and installer format, determine the enabled Cargo and npm dependencies, embedded fonts, native libraries and other bundled assets. Compare the actual feature graph and packaged contents with the notices, including system or externally supplied components where relevant. The unfiltered Rust graph also contains MPL-2.0 crates; determine which actually ship and review any applicable source-availability requirements.
2. Obtain legal review of the Apple SDK-derived bindings. The pinned upstream license notes say it is unclear whether distribution of these derived works is permitted; an MIT notice does not settle that separate question.
3. Establish the redistribution rights for the separately hosted `o200k_base` data and review the OFL requirements for the distributed IBM Plex Mono subset and its Reserved Font Name. Retaining the text is not a conclusion that those questions are resolved.
4. Establish the origin and redistribution rights of the app icon, SVG and README screenshots, including any third-party material visible in the screenshots. Review trademarks, permissions and any other applicable restrictions separately.
5. Review the applicable license choices, attributions, notices and source availability for each shipped component, and verify that every installer actually supplies the complete notices offline. Regenerate and review notices whenever dependencies, features, assets or release targets change; the retained version-specific fallbacks must be revisited when their versions change.

## Regenerating notices

Install `cargo-about` 0.9.3 with its `cli` feature, install the locked npm dependencies, and populate the Cargo cache before running the offline generator:

```sh
cargo install cargo-about --version 0.9.3 --locked --features cli
npm ci
cargo fetch --locked
node scripts/generate-notices.mjs
```

Review the generated `THIRD_PARTY_NOTICES.txt` against the locked dependencies and the findings above before distribution. Generation and inclusion in the About dialog do not establish that the notices are complete or that any particular artifact satisfies its obligations.
