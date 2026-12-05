# WebKit regression

[简体中文](../../docs/zh-CN/WEBKIT.md)
Install Playwright's browser and system packages using `npx playwright install --with-deps webkit` on a supported Linux host. Build the app with `npm run build`, then run `WORKPANE_TEST_WEBKIT=true node --test test/p0.test.js`. This runs on WebKit and Chromium with temporary data and dynamic ports. Browser tests on Linux are not physical iPhone testing.
