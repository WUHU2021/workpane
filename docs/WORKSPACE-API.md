# Workspace API

[简体中文](zh-CN/WORKSPACE-API.md)

The native MCP endpoint runs over stdio. See [the quickstart](../README.md). The protocol does not assume a chat platform or a model provider. A trusted local MCP process can manage all workspaces in its instance.

1. Use `get_guide` with `{}` to discover the current topics and version. Use `list_workspaces` to find the target or `create_workspace` to create one.
2. For interactive content use `workpane_design_start`, then use the deployed catalog and schemas. Experience calls use `{workspaceId, input}`. Invoke `workpane_capture_preview` with the returned catalog preview request or an exact draft/revision and optional actions. The tool returns metadata and MCP image blocks.
3. Review the returned Policy scopes using actual preview evidence, then commit and read the fixed revision. Use `publish_content` for Markdown or other supported static content. For existing pages, include the current base revision.

See [Experience authoring](EXPERIENCE.md) and the [runtime Standards](en/STANDARDS.md) for artifact details.

## Workspace collaboration

Local operator tools include tasks, reminders, notifications and workflow checkpoints. Start with `list_operations` to discover what this instance supports.

### Scoped access

For a restricted integration, configure `WORKPANE_WORKSPACE_GRANTS_JSON` on the local server. Each entry has `principal`, the lowercase hex SHA-256 `digest` of an independent random token, `workspaceIds`, `taskOwner` (use `loopback` on a standalone instance), `write` and `push`. Give that integration only its own token. Removing the grant and restarting revokes this access. The default installation has no scoped grants.

Set `WORKPANE_WORKSPACE_TOKEN` for the scoped stdio process and run `node src/mcp.js` without the operator token. Use `list_operations` and `describe_operation` to find the exact allowed operations and input schemas. The HTTP equivalents are `POST /api/v1/workspace/operation-index` and `POST /api/v1/workspace/operation-describe` with `Authorization: Bearer <token>`. Operation calls use `POST /api/v1/workspace/<operation>` and a JSON body containing `{workspaceId, input}`. The scoped listener is available on loopback. A separate deployment may supply its own integration transport and authorization.

Typical collaboration starts with `snapshot`, then reads `changes` in order. Use one workflow identifier per independent integration or handoff. Advance its checkpoint only after handling the events. For an exact single reminder example, `workspace_reminder_save` uses this shape:

```json
{
  "workspaceId": "<workspace UUID>",
  "input": {
    "requestId": "<new UUID>",
    "taskId": "<task UUID>",
    "schedule": {
      "title": "Review the draft",
      "level": "normal",
      "when": { "local": "2030-06-03T10:00", "zone": "America/Los_Angeles" }
    }
  }
}
```

Use the operation descriptions for repeat rules, pause/resume/skip, and status queries. Reuse the same request ID for an identical retry. Keep a new ID for a changed mutation. Validation errors provide field paths when applicable.

## Access and client capabilities

| Capability                                                  | Trusted local operator              | Scoped integration                            |
| ----------------------------------------------------------- | ----------------------------------- | --------------------------------------------- |
| Workspace and organization                                  | All workspaces for the single owner | Granted workspaces and allowlisted operations |
| Experience authoring, capture and personal Experience state | Yes                                 | Unavailable                                   |
| Tasks, reminders and collaboration                          | Yes                                 | As granted                                    |
| Browser session or raw file browsing                        | Separate browser interface          | Unavailable                                   |

Trusted local operator capture may include the owner's saved personal state and authorized assets. The same principal can read and modify that state. A scoped token cannot do either. Run the stdio process for an authorized client that supports MCP image blocks. A remote model provider or hosted chat does not automatically gain stdio access, and no platform-specific remote connector ships here.
