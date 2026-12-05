# 架构

[English](../ARCHITECTURE.md)

```mermaid
flowchart LR
  Browser["浏览器"] --> HTTP["HTTP 路由"]
  MCP["MCP stdio"] --> HTTP
  HTTP --> Workspace["工作空间与内容"]
  HTTP --> Tasks["任务与提醒"]
  HTTP --> Experience["Experience 创作与宿主动作"]
  Workspace --> SQLite
  Tasks --> SQLite
  Experience --> SQLite
  Experience --> Validator["隔离校验 Worker"]
  Experience --> Renderer["独立预览渲染器"]
```

| 领域           | 入口与规则归属                                                                                                                               |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 服务入口       | `src/server.js` 路由已鉴权的请求。`src/mcp.js` 向 MCP 客户端提供操作。`src/agent-workspace.js` 检查受限授权后委托给领域模块。                |
| 工作空间与内容 | `src/store.js` 持久化内容与修订。`src/organization.js` 管理文件夹和生命周期。`src/file-assets.js` 处理上传与仅限 Linux 的本地文件导入。      |
| 任务与提醒     | 浏览器与 MCP 共用 `src/tasks/store.js` 的写入口。`src/tasks/lifecycle.js` 计算生命周期字段。任务、历史、提醒副作用和幂等回执在同一事务提交。 |
| Experience     | `src/experience/contracts.js` 声明创作契约，`store.js` 管理草稿，`state.js` 保存不同作用域的值。`host.js` 检验宿主动作的修订和任务权限。     |
| 浏览器         | `web/main.jsx` 处理导航和布局缓存。`web/pane-navigation.js` 计算窗格历史。`web/experience.jsx` 管理正在编辑的草稿并处理保存回执。            |

Content 链接可以跟随最新修订，也可以固定到一个不可变的 Revision。Draft 在创作期间独立计版本。已保存的 Experience State 按修订及作用域区分。回执推进保存基线时，用户在等待过程中输入的内容仍留在草稿。

预览使用隔离资源，不能产生真实写入。参阅[运行边界决策](adr/0001-experience-execution-boundaries.md)和 [Workspace API](WORKSPACE-API.md)。
