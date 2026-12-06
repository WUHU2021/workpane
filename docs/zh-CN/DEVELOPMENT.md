# 开发

[English](../DEVELOPMENT.md)

使用 Node.js 22.13 或以上版本，运行 `npm ci`。使用 `npm run build` 和 `npm start` 启动本地网页。`npm start` 的环境配置、独立数据目录和隔离预览渲染器见[部署文档](HOSTING.md)。

用 `npm run format` 格式化代码，用 `npm run lint:fix` 修复可自动处理的 JavaScript 规则，然后审查差异。CI 在干净工作树执行 `npm run format:check`、`npm run lint` 和 `npm run typecheck`。告警基线按文件和规则计数，债务清理后同步下调，有理由增加时在相关变更里说明。

类型检查使用 `allowJs`、`noEmit` 与逐文件 `@ts-check`。`tsconfig.json` 列出检查边界，`src/domain-types.d.ts` 从 Zod 推导 Workspace、Content、Task 和 Experience 契约。JSX 渲染、HTTP 编排和 SQLite 行映射仍是动态边界，待针对性测试和类型收紧后再扩大覆盖。

参阅[代码风格](CODE-STYLE.md)、[架构](ARCHITECTURE.md)、[术语](GLOSSARY.md)和[测试](TESTING.md)。不同工程概念分别提交，从已验证的提交发布。`scripts/release-source.mjs` 按提交树白名单归档，CI 从解压后的源码包验收安装。

## 浏览器 Gallery

运行 `npm run dev:gallery` 打开 Gallery。用 `npm run build:gallery` 生成静态站点，再运行 `npm run test:gallery` 验证 GitHub Pages 项目子路径。常规应用构建会清空 `dist`，之后再构建 Gallery。

Gallery 用内存数据和 hash 路由启动共用应用界面。合成记录放在 `web/gallery/sample-data/`，示例素材放在 `web/gallery/media/`。演示不支持的操作会在浏览器内返回错误，每个标签页从初始示例开始。主应用的请求和偏好沿用 HTTP 和浏览器存储。

在正式仓库的 **Settings → Pages → GitHub Actions** 选择部署来源。Checks 工作流只部署已成功验证的正式仓库最新 `main` 构建。
