# Contributing

[简体中文](docs/zh-CN/CONTRIBUTING.md)

See [Code style](docs/CODE-STYLE.md) before changing source or tests.
Use the [development guide](docs/DEVELOPMENT.md) and [test matrix](docs/TESTING.md) to find the applicable checks.

Open an issue for a substantial feature or a breaking contract change. Explain the user workflow, where it fails today, and what would demonstrate the improvement. For a focused fix, open a pull request with reproduction and verification steps. Use synthetic data or a real example cleared for public sharing.

Run `npm ci`, `npm run build`, `npx playwright install --with-deps chromium`, and `npm test` before requesting review. For visible changes, include a narrow viewport screenshot and a short explanation of any changed interaction. For MCP or HTTP changes, include the updated contract and an example that exercises the normal entry point.

## Submit and review a pull request

1. Update from the official `main` and create a topic branch. External contributors push that branch to their fork and open the PR against the official `main`.
2. Commit by engineering concept. Explain the user problem, how to reproduce the old behavior, and the expected behavior after the change. Link the applicable code conventions and note any changes to public interfaces, permissions, persisted data, or setup.
3. Record the actual checks, their results, and any verification gaps. A behavior fix should have a regression test through its normal entry point. For UI changes, use matching narrow-screen before and after captures and describe the key interaction. When a bug depends on an Experience program, attach a standalone artifact JSON, the exact steps and the expected and observed behavior. Remove private identifiers, resource references and credentials before sharing. Maintain both locale catalogs or document versions when changing their content. Functional scenarios can run in one language. Use a targeted locale check when changing language selection, fallback or formatting.
4. Update the same PR in response to review. Wait for the required CI checks and maintainer approval. A maintainer merges the PR. A prior acceptance result can be referenced when it covers the same behavior on the same code. If integration changes behavior, test the affected path again.

On npm 11, `npm ci` can report transitive install scripts outside `allowScripts`. The Apple Silicon dry run completed installation and build with those defaults. Use the normal isolated `npm test` on Node.js 22.13+ or 24. Release checks run Compose smoke from the unpacked source ZIP.

The public repository receives reviewed snapshots. Pull requests are reviewed against the current snapshot. Accepted contributions are incorporated with attribution in a subsequent release. Published versions use semantic versioning and annotated `vX.Y.Z` tags. Release notes highlight user-facing changes, changes to the installation, and MCP contract changes.

See [Localization](docs/LOCALIZATION.md) for UI and documentation changes.

By submitting a contribution for inclusion, you confirm you have the right to submit it and agree to license your original contribution under the project's MIT License. Identify any third-party material and include its original attribution and license.
