# 开发

[English](../DEVELOPMENT.md)

使用 Node.js 22.13 或以上版本，运行 `npm ci`。使用 `npm run build` 和 `npm start` 启动本地网页。`npm start` 的环境配置、独立数据目录和隔离预览渲染器见[部署文档](HOSTING.md)。

用 `npm run format` 格式化代码，用 `npm run lint:fix` 修复可自动处理的 JavaScript 规则，然后审查差异。CI 在干净工作树执行 `npm run format:check`、`npm run lint` 和 `npm run typecheck`。告警基线按文件和规则计数，债务清理后同步下调，有理由增加时在相关变更里说明。

类型检查使用 `allowJs`、`noEmit` 与逐文件 `@ts-check`。`tsconfig.json` 列出检查边界，`src/domain-types.d.ts` 从 Zod 推导 Workspace、Content、Task 和 Experience 契约。JSX 渲染、HTTP 编排和 SQLite 行映射仍是动态边界，待针对性测试和类型收紧后再扩大覆盖。

参阅[代码风格](CODE-STYLE.md)、[架构](ARCHITECTURE.md)、[术语](GLOSSARY.md)和[测试](TESTING.md)。不同工程概念分别提交，从已验证的提交发布。`scripts/release-source.mjs` 按提交树白名单归档，CI 从解压后的源码包验收安装。

## 浏览器 Gallery

在仓库根目录运行 `npm run dev:gallery` 打开独立 Gallery。`npm run build:gallery` 将静态页面和许可证声明输出到 `dist/gallery`。构建后运行 `npm run test:gallery`，在 GitHub Pages 项目子路径下验证页面，测试无需 Workpane 服务。常规应用构建会清空 `dist`，之后可重新构建 Gallery。

Gallery 入口复用主应用和查看器。它用 `web/browser-runtime.js` 选择浏览器内的演示数据和静态路由。示例数据放在 `web/gallery/sample-data/`，可视化程序按 Workspace 组织，合成文件放在 `web/gallery/media/`。演示数据和布局保留在当前标签页，刷新恢复。

Gallery 按界面语言载入三个示例工作区。英文和简体中文的演示记录有各自的 ID，示例共用布局和计算。扩展示例时，请一起更新示例文案与对应语言的附件。正式 Workpane 的工作区列表与界面语言无关。

切回工作空间标签时会恢复原来的窗格。在工作空间里再次选择该标签，会在侧边栏打开工作空间目录。窗格的返回按钮会按该窗格实际打开过的链接逐页返回。

分享前按 `/workpane/` 路径验证手机导航、重置和各主要功能的使用路径。检查样例事实、引用和文件元数据全部来自合成资料。共享界面的文案使用主应用语言目录。

在官方仓库的 **Settings → Pages** 中，将发布来源设置为 **GitHub Actions**。Checks 工作流在 PR 中验证 Gallery，仅在官方 `main` 的检查成功后发布静态产物。发布前会确认该提交仍是 `main` 的最新版本。
