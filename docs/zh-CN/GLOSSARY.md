# 领域术语

[English](../GLOSSARY.md)

| 术语      | 在 Workpane 中的含义                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------- |
| Workspace | 组织和共享工作的边界。API 使用 `workspaceId`。                                                                 |
| Content   | 已发布对象的稳定标识。API 使用 `contentId`，窗格缓存使用 `id`。                                                |
| Revision  | 已发布内容的不可变修订。API 使用 `revisionId`，固定窗格引用使用 `rev`。                                        |
| Artifact  | Experience 创作载荷，包含程序及声明的状态、附件、来源和动作。                                                  |
| Pane      | 一个浏览器窗格，有独立内容引用、工作空间及有上限的导航历史。                                                   |
| Draft     | 未发布的 Experience 创作状态，有独立草稿版本。发布后的 Revision ID 单独记录。                                  |
| Scope     | Experience State 有 `workspace`、`personal` 和临时 `view` 三种作用域。授权范围描述调用者可执行的工作空间操作。 |
| Task      | 具有状态与乐观并发版本的权威工作事项。TaskRef 读取该对象。                                                     |
| Action    | 声明式交互宿主动作，例如 `task.complete`。                                                                     |
| Operation | 有公开输入契约的命名 HTTP 或 MCP 操作。                                                                        |

局部命名优化保持序列化字段稳定。对外契约见 [Workspace API](WORKSPACE-API.md)。
