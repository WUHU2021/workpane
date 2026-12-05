# WebKit 回归

[English](../../test/e2e/experience-webkit-deps.md)

在 Playwright 支持的 Linux 主机上运行 `npx playwright install --with-deps webkit` 安装浏览器和系统依赖。用 `npm run build` 构建应用，然后运行 `WORKPANE_TEST_WEBKIT=true node --test test/p0.test.js`。测试使用临时数据与动态端口，分别覆盖 WebKit 和 Chromium。iPhone 真机另行验收。
