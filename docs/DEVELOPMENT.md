# Development

[简体中文](zh-CN/DEVELOPMENT.md)

Run `npm ci` with Node.js 22.13 or later. Use `npm run build` and `npm start` for the local browser app. See [hosting](HOSTING.md) for the isolated preview renderer, deployments and independent data directories.

Use `npm run format` for an intentional formatting pass and `npm run lint:fix` for fixable JavaScript rules. Review both diffs. CI runs `npm run format:check`, `npm run lint` and `npm run typecheck` on a clean checkout. The warning budget records counts by file and rule. Lower counts when clearing debt and explain any justified increase in the relevant change.

Type checking uses `allowJs`, `noEmit` and per-file `@ts-check`. `tsconfig.json` lists the checked boundary modules. Workspace, content, task and Experience contracts derive from Zod in `src/domain-types.d.ts`. JSX rendering, HTTP orchestration and SQLite row mapping stay dynamically typed until their boundaries can be narrowed with meaningful tests.

See [code style](CODE-STYLE.md), the [architecture map](ARCHITECTURE.md), the [glossary](GLOSSARY.md) and [testing](TESTING.md). Use separate commits for distinct engineering changes, and publish releases from verified commits. `scripts/release-source.mjs` archives the committed allowlist, and CI tests installation from the unpacked archive.

## Browser Gallery

Run `npm run dev:gallery` from the repository root to open the standalone Gallery. `npm run build:gallery` builds the static site and license notices under `dist/gallery`. Run `npm run test:gallery` after building to verify the site under the GitHub Pages project path without a Workpane server. Rebuild Gallery after a normal application build, which clears `dist`.

The Gallery entry reuses the main application shell and every viewer. `web/browser-runtime.js` selects the in-browser data adapter and static hash routes when the Gallery entry loads. Keep transport fixtures in `web/gallery/sample-data/`, SVG and interaction programs in the corresponding Workspace module, and illustrative files in `web/gallery/media/`. The demo adapter handles local examples and never forwards unsupported operations to a server. Business data and layout changes live in memory until reload.

Returning to the Workspace tab restores the open panes. Selecting it again opens the workspace catalog in the sidebar. The pane’s Back button follows the links opened in that pane.

Build and verify under the `/workpane/` project path before sharing. Put synthetic facts and references in fixture code and file metadata. Verify mobile navigation, reset and at least one real flow in each major surface. Gallery shell strings use the same locale catalogs as the main app.

The Gallery starts with three sample workspaces for the selected language. English and Simplified Chinese demo records have different IDs, while their examples share layouts and calculations. To extend a sample, update its authored copy and any localized files together. The main application lists workspaces independently of the interface language.

On the official repository, configure Pages under **Settings → Pages** with **GitHub Actions** as the source. The Checks workflow exercises the Gallery on pull requests and deploys the verified static artifact only for a successful run on official `main`. The deployment checks that the commit still matches `main` before publishing.
