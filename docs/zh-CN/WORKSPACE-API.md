# Workspace 接口

[English](../WORKSPACE-API.md)

原生 MCP 使用标准 stdio。可接入支持该协议的客户端。受信任的本机操作员可以管理实例内的工作空间。

1. 调用 `get_guide`（输入为 `{}`）发现当前规范与版本。用 `list_workspaces` 查找现有空间，或用 `create_workspace` 新建。
2. 使用 `workpane_design_start` 开始互动页面创作，按实际部署的组件目录和 schema 工作。Experience 工具使用 `{workspaceId, input}`。
3. 用 `workpane_capture_preview` 检查实际画面。可使用目录返回的示例请求，也可指定草稿版本或固定修订并执行临时点击、填值等操作。工具返回元数据与 MCP 图像。
4. 按服务返回的审核范围提交具体反思和实际预览证据，再提交并回读固定修订。Markdown 等阅读内容可用 `publish_content`。更新时提供当前基准修订。

参阅 [Experience 创作契约](EXPERIENCE.md) 和 [运行规范](../STANDARDS.md)。

## Workspace 协作

本机 MCP 可管理任务、提醒、通知和 workflow checkpoint。先调用 `list_operations` 查看可用能力，再用 `describe_operation` 查看精确约束。

### 受限接入

在服务器配置 `WORKPANE_WORKSPACE_GRANTS_JSON`。每个授权包含 `principal`、独立随机凭证的十六进制小写 SHA-256 `digest`、`workspaceIds`、`taskOwner`（单机安装设为 `loopback`）、`write` 和 `push`。只给接入方它自己的凭证。移除授权并重启即可撤销。

给受限 stdio 进程设置 `WORKPANE_WORKSPACE_TOKEN`，执行 `node src/mcp.js`。HTTP 调用在回环入口发送 `Authorization: Bearer <token>`。操作目录和精确契约对应 `POST /api/v1/workspace/operation-index` 与 `POST /api/v1/workspace/operation-describe`。操作调用为 `POST /api/v1/workspace/<operation>`，JSON 正文为 `{workspaceId, input}`。

用 `snapshot` 建立基线，按顺序读取 `changes`。每个独立接入流程使用自己的 workflow 标识，处理事件后再推进 checkpoint。保存单次任务提醒时可调用 `workspace_reminder_save`：

```json
{
  "workspaceId": "<workspace UUID>",
  "input": {
    "requestId": "<new UUID>",
    "taskId": "<task UUID>",
    "schedule": {
      "title": "核对草稿",
      "level": "normal",
      "when": { "local": "2030-06-03T10:00", "zone": "America/Los_Angeles" }
    }
  }
}
```

重复计划、暂停、恢复、跳过和状态查询以实时操作契约为准。重试同一个请求时复用 request ID，变更输入则生成新 ID。可根据校验错误的字段路径修正请求。

## 权限与客户端

| 能力                              | 受信任本机操作员   | 受限接入             |
| --------------------------------- | ------------------ | -------------------- |
| Workspace 及内容组织              | 单所有者的全部空间 | 仅获授权的空间及操作 |
| Experience 创作、预览和个人 State | 可用               | 不开放               |
| 任务、提醒和协作                  | 可用               | 按授权开放           |
| 浏览器会话或原始文件浏览          | 由独立网页入口提供 | 不开放               |

本机操作员可以读写所有者保存的个人 State，截图可能包含这些数据和获授权附件。受限接入无法读取这些 State 或截图。只有明确受信任的客户端应运行操作员的 stdio 工具，并须支持 MCP 图像响应。远程模型或在线聊天不会自动得到这条 stdio 连接。
