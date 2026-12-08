# Workpane

[![自动检查](https://github.com/ltxom/workpane/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/ltxom/workpane/actions/workflows/checks.yml)&nbsp;[![MIT 许可证](https://img.shields.io/github/license/ltxom/workpane?label=%E8%AE%B8%E5%8F%AF%E8%AF%81)](LICENSE) [![Node.js 22.13 或以上版本](https://img.shields.io/badge/Node.js-22.13%2B-3C873A?logo=nodedotjs&logoColor=white)](#本机运行)&nbsp;[![MCP stdio 接入](https://img.shields.io/badge/MCP-stdio-6B4F9F)](#接入-agent)

[English](README.md) · [快速开始](#本机运行) · [接入 Agent](#接入-agent) · [示例展厅](docs/showcase/README.zh-CN.md) · [中文文档](docs/zh-CN/INDEX.md)

**给 AI Agent 一个可以持续使用的工作空间。** Workpane 是一个自托管工作区。你可以让 Agent 把项目做成可操作的页面，自己拖动滑块调整布局、确认报价、勾选任务。下次让 Agent 更新项目时，它可以沿用你保存的选择。

## [打开在线 Gallery 试玩 →](https://ltxom.github.io/workpane/?lang=zh-CN)

直接在浏览器里打开旅行计划、操作 Transformer 架构图，或试试任务管理，无需安装。

<a href="docs/showcase/film/workpane-demo-zh.mp4"><img src="docs/screenshots/readme-preview-zh.gif" width="720" alt="六个可操作的项目页面，以及空间布局、流量曲线和内存位定位的操作特写"></a>

[看 25 秒工作区操作演示](docs/showcase/film/workpane-demo-zh.mp4) · [浏览全部 12 个示例](docs/showcase/README.zh-CN.md)

## 本机运行

### Linux 与 Docker Compose

这条路径同时启动应用和独立截图渲染器。在解压后的源码目录运行：

```sh
docker compose up --build -d
curl -fsS http://127.0.0.1:18930/api/version
```

打开 [Workpane](http://127.0.0.1:18930)。第一次进入首页可点 **试用报价对照**，调整预算，看推荐如何变化。刷新会恢复示例的初始值。Workpane 数据卷会在重启后保留。启动失败时可用 `docker compose logs --tail=80 app preview` 查看日志。

如果 Compose 报 buildx 版本低于 0.17，请升级插件，或参考[分开构建并启动](docs/zh-CN/HOSTING.md#compose-buildx)。

### macOS 与 Node.js

在装有 Node.js 24 和 npm 的 Apple Silicon Mac 上，在 Finder 双击 `Start-Workpane.command`，或在 Terminal 进入解压目录运行 `./Start-Workpane.command`。启动器检查 Node 和本机端口、安装锁定依赖、构建应用，在应用就绪后打开浏览器。在 Terminal 按 Control-C 可停止。浏览器与本机 MCP 工具可以使用该实例。截图需要单独配置的隔离渲染器。

界面语言可在 **设置 → 语言** 中切换。参阅 [多语言](docs/zh-CN/LOCALIZATION.md) 和 [部署配置](docs/zh-CN/HOSTING.md)。

## Agent 可以构建什么

<table align="left"><tr><td width="364" valign="top">
  <strong>可交互平面图</strong><br>
  <a href="docs/showcase/media/g01-zh.mp4"><img src="docs/showcase/media/g01-zh.gif" width="336" alt="拖动工作台，观察净通道在什么位置低于 90 cm 目标。"></a><br>
  拖动工作台，观察净通道在什么位置低于 90 cm 目标。
</td></tr></table>
<table align="left"><tr><td width="364" valign="top">
  <strong>流量分析</strong><br>
  <a href="docs/showcase/media/g02-zh.mp4"><img src="docs/showcase/media/g02-zh.gif" width="336" alt="从近 7 天切换到近 30 天，对比本期与上期的每日访问量。"></a><br>
  从近 7 天切换到近 30 天，对比本期与上期的每日访问量。
</td></tr></table>
<br clear="all">

<table align="left"><tr><td width="364" valign="top">
  <strong>生成式 SVG 示意图</strong><br>
  <a href="docs/showcase/media/g03-zh.mp4"><img src="docs/showcase/media/g03-zh.gif" width="336" alt="选中 32 位总线上的一个数据位，沿连线找到所属字节、芯片引脚和字节掩码。"></a><br>
  选中 32 位总线上的一个数据位，沿连线找到所属字节、芯片引脚和字节掩码。
</td></tr></table>
<table align="left"><tr><td width="364" valign="top">
  <strong>报价决策</strong><br>
  <a href="docs/showcase/media/g04-zh.mp4"><img src="docs/showcase/media/g04-zh.gif" width="336" alt="确认周五送达后切换推荐报价，印刷预算余额从 ¥20 增至 ¥60。"></a><br>
  确认周五送达后切换推荐报价，印刷预算余额从 ¥20 增至 ¥60。
</td></tr></table>
<br clear="all">

<table align="left"><tr><td width="364" valign="top">
  <strong>项目进度</strong><br>
  <a href="docs/showcase/media/g05-zh.mp4"><img src="docs/showcase/media/g05-zh.gif" width="336" alt="勾选「领取展厅钥匙」，查看布展进度和下一项待办。"></a><br>
  勾选「领取展厅钥匙」，查看布展进度和下一项待办。
</td></tr></table>
<table align="left"><tr><td width="364" valign="top">
  <strong>正文批注</strong><br>
  <a href="docs/showcase/media/g06-zh.mp4"><img src="docs/showcase/media/g06-zh.gif" width="336" alt="选中入口导览图的布置说明，在原文旁建议增设儿童高度的导览图。"></a><br>
  选中入口导览图的布置说明，在原文旁建议增设儿童高度的导览图。
</td></tr></table>
<br clear="all">

## 下次打开，接着上次的选择做

你已经填好了 48 份物料。下次会话里，Agent 把单价从 ¥18 更新为 ¥15，订单沿用原来的 48 份，总价随之从 ¥864 变为 ¥720。

<a href="docs/showcase/media/p06-zh.mp4"><img src="docs/showcase/media/p06-zh.gif" width="704" alt="Agent 更新单价和总价，已保存的 48 份保持可见"></a>

在同一工作区里，还可以[并排查看场地简报和报名图表](docs/showcase/media/p01-zh.mp4)，或[用手机重新打开桌面保存的印制计划](docs/showcase/media/p03-zh.mp4)。项目原件、提醒和正文批注也都留在工作区里。

## 接入 Agent

Workpane 通过标准 MCP stdio 接入，无需单独配置模型服务账号。若 MCP 客户端支持图像响应，Agent 可以在发布前查看页面在桌面和手机宽度下的实际渲染效果。

让 MCP 客户端在运行 Workpane 的主机启动 stdio 服务。使用 Compose 时，将下面的示例路径换成解压目录的绝对路径。

```json
{
  "mcpServers": {
    "workpane": {
      "command": "docker",
      "args": ["compose", "--project-directory", "/absolute/path/workpane-public", "exec", "-T", "app", "node", "--disable-warning=ExperimentalWarning", "scripts/local-install.mjs", "mcp"]
    }
  }
}
```

如果部署使用了自定义 Compose 项目名或配置，MCP 应使用相同的项目设置，或[直接连接运行中的 app 容器](docs/zh-CN/HOSTING.md#compose-mcp)。

直接用 Node 时，参见 [本机 MCP 配置](docs/zh-CN/HOSTING.md#native-node)。连接后，让 Agent 先调用 `get_guide({})` 和 `list_workspaces({})`，确认能访问正在运行的应用。

将[建议的系统指令](docs/zh-CN/AGENT-INSTRUCTIONS.md)复制到 Agent 客户端的自定义指令。协助安装的 Agent 应向用户展示这段指令，并提出协助添加到用户的客户端。

1. 新建一个试用工作空间，调用 `workpane_experience_catalog`，参数为 `{"workspaceId":"<试用工作空间 UUID>","input":{"example":"object-comparison"}}`。
2. 调用 `workpane_capture_preview`，沿用同一个 `workspaceId`，并将返回的 `previewRequest` 作为 `input`。
3. 确认 Agent 能看到 390px 的实际截图。客户端须支持 MCP 图片结果。之后可用 `workpane_design_start` 开始自己的互动页面。

权限和受限接入见 [Agent 接口](docs/zh-CN/WORKSPACE-API.md)。

开发需要 Node.js 22.13+ 和 npm。运行 `npm ci`、`npm run build`、`npx playwright install --with-deps chromium` 和 `npm test`。参阅 [贡献指南](docs/zh-CN/CONTRIBUTING.md)。

## 许可证

Workpane 的原创源码、文档、示例与图像采用 [MIT 许可证](LICENSE)。第三方组件沿用各自的许可条款，见 [第三方分发说明](docs/zh-CN/THIRD-PARTY.md)。
