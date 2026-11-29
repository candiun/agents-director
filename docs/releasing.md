# CI and releases

## Continuous integration

[CI](../.github/workflows/ci.yml) runs on pull requests and pushes to `main`. Its Linux job installs the Tauri prerequisites and locked npm dependencies, then checks frontend formatting, lint and build, Rust formatting, and workspace Clippy. It does not run tests or package desktop installers. See [CONTRIBUTING.md](../CONTRIBUTING.md) for local development checks.

## Repository setup

Enable GitHub Actions and GitHub-hosted macOS, Ubuntu, and Windows runners. Repository or organization policy must permit the release job to request `contents: write`; validation and build jobs use only `contents: read`. The workflow uses the automatic `GITHUB_TOKEN`; no personal token or signing secrets are configured. The pinned actions need periodic security updates.

Restrict creation and updates of `v*` tags to trusted maintainers with a tag ruleset, and do not move or reuse release tags. A tag runs the workflow from the tagged commit, so only tag reviewed, trusted code. The workflow checks that the tag still resolves to that commit before creating a release, but ruleset protection is needed to prevent changes around that check.

## Prepare a release

1. Set the same stable `MAJOR.MINOR.PATCH` version in `package.json`, `src-tauri/tauri.conf.json`, and the workspace `Cargo.toml`; the Tauri crate inherits the workspace version. Update `package-lock.json` and `Cargo.lock` too (for example, with `npm install --package-lock-only --ignore-scripts` and `cargo update --workspace`). Review and commit the changes.
2. Merge to `main` and confirm the existing CI workflow succeeded for that exact commit. This is a maintainer check: the release workflow does not enforce the CI result or branch ancestry.
3. Create and push one matching tag, for example `git tag v0.1.0 <commit>` followed by `git push origin v0.1.0`. Tag pushes are visible immediately; this is not a private staging mechanism. Only `vMAJOR.MINOR.PATCH` tags without leading zeroes are accepted; prerelease and build-metadata tags are not supported.
4. In Actions, wait for every Release job to succeed. The workflow checks the tag against the Tauri, npm, workspace, app manifest, and lockfile versions, builds using the lockfiles, and creates a **draft** only after all builds complete. Expected assets are macOS Apple Silicon and Intel DMGs, Linux x86-64 Debian and AppImage packages, and a Windows x86-64 NSIS installer. The draft job refuses to modify an existing release. Tags, workflow logs, and Actions artifacts may be visible independently of the draft.
5. Review the draft, release notes, asset inventory, and license obligations. For alpha releases, successful build jobs plus clear notes about untested platforms are sufficient; target-platform runtime testing is optional and must not be implied by successful builds. Do not publish while a run is in progress. Only a maintainer may explicitly publish the draft in GitHub; no workflow step publishes it.

The macOS build uses an ad-hoc identity, not a Developer ID certificate, and is not notarized. The Windows installer is not code signed. Downloads may trigger OS security warnings; arrange and verify appropriate [macOS signing/notarization](https://v2.tauri.app/distribute/sign/macos/) and [Windows signing](https://v2.tauri.app/distribute/sign/windows/) before distributing production releases. The current workflow has no Tauri updater signing or update manifest.

If a run fails, inspect its logs and do not publish any partial draft. If the draft creation or upload failed after creating a draft, delete that incomplete draft **without deleting its tag**, then choose **Re-run all jobs** in Actions. If fixing the source or versions requires a new commit, use a new version and tag rather than moving the old tag. The build jobs use attempt-specific artifacts, so rerun all jobs rather than only failed jobs.

The workflow follows the [Tauri GitHub Actions guide](https://v2.tauri.app/distribute/pipelines/github/) and [Tauri action inputs](https://github.com/tauri-apps/tauri-action#usage).
