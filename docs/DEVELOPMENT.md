# Development

[简体中文](zh-CN/DEVELOPMENT.md)

Run `npm ci` with Node.js 22.13 or later. Use `npm run build` and `npm start` for the local browser app. See [hosting](HOSTING.md) for the isolated preview renderer, deployments and independent data directories.

Use `npm run format` for an intentional formatting pass and `npm run lint:fix` for fixable JavaScript rules. Review both diffs. CI runs `npm run format:check`, `npm run lint` and `npm run typecheck` on a clean checkout. The warning budget records counts by file and rule. Lower counts when clearing debt and explain any justified increase in the relevant change.

Type checking uses `allowJs`, `noEmit` and per-file `@ts-check`. `tsconfig.json` lists the checked boundary modules. Workspace, content, task and Experience contracts derive from Zod in `src/domain-types.d.ts`. JSX rendering, HTTP orchestration and SQLite row mapping stay dynamically typed until their boundaries can be narrowed with meaningful tests.

See [code style](CODE-STYLE.md), the [architecture map](ARCHITECTURE.md), the [glossary](GLOSSARY.md) and [testing](TESTING.md). Use separate commits for distinct engineering changes, and publish releases from verified commits. `scripts/release-source.mjs` archives the committed allowlist, and CI tests installation from the unpacked archive.
