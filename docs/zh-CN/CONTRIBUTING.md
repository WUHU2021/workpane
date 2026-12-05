# 参与贡献

[English](../../CONTRIBUTING.md)

修改源码或测试前，请阅读[代码风格](CODE-STYLE.md)。
查找适用检查时参阅[开发指南](DEVELOPMENT.md)和[测试矩阵](TESTING.md)。

较大的功能或破坏接口兼容性的变更，请先开 issue 说明用户流程、当前问题及验收方式。小范围修复可直接提交 PR，附上复现和验证步骤。测试数据、截图和附件均使用合成示例。

使用 Node.js 22.13 或以上版本，运行 `npm ci`、`npx playwright install --with-deps chromium`、`npm run build` 和 `npm test`。界面改动请附窄屏截图及交互变化。MCP/HTTP 改动需同步接口契约和可执行示例。维护 [中英文案与文档](LOCALIZATION.md) 时，确保目录、链接和插值参数对应。

npm 11 的 `npm ci` 可能提示某些传递依赖的安装脚本未纳入 `allowScripts`。Apple Silicon 试装保留默认设置，成功安装并构建。用 Node.js 22.13 或以上版本运行默认进程隔离的 `npm test`。发布检查会从解压后的源码包运行 Compose 冒烟测试。

公开仓定期接收经过审核的快照。PR 按当前快照审阅，接受的贡献随之后的版本合并并保留署名。版本遵循语义化规则并使用 `vX.Y.Z` 标签。发布说明列出用户可见的变化、安装变化和 MCP 契约变化。

提交供项目合并的贡献即表示你有权提交，并同意按项目的 MIT 许可证授权原创部分。包含第三方材料时，请注明来源并保留原始版权和许可证。
