# Contributing

Bug reports, documentation improvements, and pull requests are welcome. Search existing issues before opening a new one. For a substantial change, open an issue first to discuss its scope.

## Report a problem

Include your operating system, application version, steps to reproduce the problem, and what you expected to happen. Remove credentials and private document contents from logs and screenshots.

For suspected vulnerabilities, follow the [security policy](SECURITY.md) instead of sharing details in an issue. For community expectations and conduct reporting, see the [code of conduct](CODE_OF_CONDUCT.md).

## Set up the project

Install Node.js 22.12 or newer, stable Rust, and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/). Then run:

```sh
npm ci
npm run desktop
```

See the README for other development commands. Follow the project boundaries and coding practices in [AGENTS.md](AGENTS.md).

## Submit a change

Keep pull requests focused and describe the problem and the change. Include relevant checks and manual verification steps. For interface changes, include screenshots when useful. Review generated or AI-assisted changes before submitting them.

Run the checks relevant to your changes:

```sh
npm run format:check
npm run lint
npm run build
cargo fmt --all -- --check
npm run lint:rust
```

Do not include secrets or private files in a contribution.
