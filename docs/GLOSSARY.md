# Domain glossary

[简体中文](zh-CN/GLOSSARY.md)

| Term      | Meaning in Workpane                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace | Boundary for organizing and sharing work. APIs use `workspaceId`.                                                                                            |
| Content   | Stable identity of a published object. APIs use `contentId`, and the pane cache uses `id`.                                                                   |
| Revision  | Immutable version of published Content. APIs use `revisionId`, and a pinned pane reference uses `rev`.                                                       |
| Artifact  | Experience authoring payload containing the program and declared state, assets, sources and actions.                                                         |
| Pane      | One browser surface with its own reference, workspace and bounded navigation history.                                                                        |
| Draft     | Versioned, unpublished Experience authoring state. Draft version and published revision ID are distinct fields.                                              |
| Scope     | Experience State lives in `workspace`, `personal` or ephemeral `view` scope. Scoped authorization grants describe a caller's access to workspace operations. |
| Task      | Authoritative work item with a state and optimistic version. TaskRef reads that object.                                                                      |
| Action    | Declared interactive host action, such as `task.complete`.                                                                                                   |
| Operation | Named HTTP or MCP command with a published input contract.                                                                                                   |

Keep serialized names stable when improving local identifiers. The [Workspace API](WORKSPACE-API.md) describes the external contract.
