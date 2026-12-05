# Testing

[简体中文](zh-CN/TESTING.md)

Run `npm run build` before tests that serve the application. Install Chromium with `npx playwright install chromium`; on Linux use `--with-deps` when browser libraries are missing.

| Area                         | Command                                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Default suite                | `npm test`                                                                                                                                                         |
| HTTP, localization and MCP   | `npm run test:e2e`                                                                                                                                                 |
| State receipts               | `node --test test/experience-save-response.test.js test/experience-store.test.js`                                                                                  |
| Tasks and scheduler          | `node --test test/task-lifecycle.test.js test/task-core.test.js test/recurring.test.js`                                                                            |
| Pane and shell               | `node --test test/pane-navigation.test.js test/interaction-vnext.test.js test/global-home.test.js`                                                                 |
| Interactive browser fixtures | `npm run test:scenarios`                                                                                                                                           |
| WebKit core                  | `WORKPANE_TEST_WEBKIT=true node --test test/p0.test.js` after installing WebKit and its system dependencies.                                                       |
| Release path                 | Create a ZIP with `node scripts/release-source.mjs /tmp/workpane.zip`, unpack it, run `npm ci` inside, then run `node scripts/smoke-compose.mjs` on a Docker host. |

The default runner collects top-level `test/*.test.js`. The browser scenario command runs the TaskRef and calculation-input harnesses, including narrow-screen rendering, keyboard recovery, save races and the host action's expected version. Other scripts in `test/e2e` are targeted harnesses. Some require their own fixture server or specific browser libraries. See [WebKit setup](../test/e2e/experience-webkit-deps.md).

CI also runs the scroll and focus regression in WebKit. With WebKit available locally, run `EXPERIENCE_BROWSER=webkit node test/e2e/experience-calculation-input-ui.mjs`. Functional scenarios use one locale. `test/i18n.test.js` checks catalog parity and the language switch separately.

Fixtures use isolated stores and synthetic or publication-approved data. For an Experience issue, attach a standalone artifact JSON and exact interaction steps. The [Transformer replay](../test/fixtures/experience-transformer/README.md) includes the reported and fixed artifacts. For a regression, keep the failing operation, actual error and reproduction with the evidence. A screenshot check should record the browser, viewport and theme.
