# Contributing

[简体中文](docs/zh-CN/CONTRIBUTING.md)

See [Code style](docs/CODE-STYLE.md) before changing source or tests.
Use the [development guide](docs/DEVELOPMENT.md) and [test matrix](docs/TESTING.md) to find the applicable checks.

Open an issue for a substantial feature or a breaking contract change. Explain the user workflow, where it fails today, and what would demonstrate the improvement. For a focused fix, open a pull request with reproduction and verification steps. Use synthetic data in fixtures and screenshots.

Run `npm ci`, `npm run build`, `npx playwright install --with-deps chromium`, and `npm test` before requesting review. For visible changes, include a narrow viewport screenshot and a short explanation of any changed interaction. For MCP or HTTP changes, include the updated contract and an example that exercises the normal entry point.

On npm 11, `npm ci` can report transitive install scripts outside `allowScripts`. The Apple Silicon dry run completed installation and build with those defaults. Use the normal isolated `npm test` on Node.js 22.13+ or 24. Release checks run Compose smoke from the unpacked source ZIP.

The public repository receives reviewed snapshots. Pull requests are reviewed against the current snapshot. Accepted contributions are incorporated with attribution in a subsequent release. Published versions use semantic versioning and annotated `vX.Y.Z` tags. Release notes highlight user-facing changes, changes to the installation, and MCP contract changes.

See [Localization](docs/LOCALIZATION.md) for UI and documentation changes.

By submitting a contribution for inclusion, you confirm you have the right to submit it and agree to license your original contribution under the project's MIT License. Identify any third-party material and include its original attribution and license.
