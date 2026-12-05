# Architecture

[简体中文](zh-CN/ARCHITECTURE.md)

```mermaid
flowchart LR
  Browser --> HTTP["HTTP routes"]
  MCP["MCP stdio"] --> HTTP
  HTTP --> Workspace["Workspace and content operations"]
  HTTP --> Tasks["Task and reminder operations"]
  HTTP --> Experience["Experience authoring and host actions"]
  Workspace --> SQLite
  Tasks --> SQLite
  Experience --> SQLite
  Experience --> Validator["Isolated validation Worker"]
  Experience --> Renderer["Isolated preview renderer"]
```

| Area                  | Entry point and rule owner                                                                                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application ingress   | `src/server.js` routes authenticated requests. `src/mcp.js` presents operations to MCP clients. `src/agent-workspace.js` applies scoped grants before delegating.                                                                       |
| Workspace and content | `src/store.js` owns content revisions and persistence. `src/organization.js` owns folder and lifecycle changes. `src/file-assets.js` handles uploaded bytes and Linux-only local imports.                                               |
| Tasks and reminders   | `src/tasks/store.js` is the common write path for browser and MCP. `src/tasks/lifecycle.js` computes timestamps and state rules. The store commits the task, history, reminder effects and idempotency receipt in the same transaction. |
| Experience            | `src/experience/contracts.js` declares authoring contracts, `store.js` controls draft lifecycle, and `state.js` persists scoped values. `host.js` checks revision and task authorization for host actions.                              |
| Browser               | `web/main.jsx` owns navigation and persistence of layout. `web/pane-navigation.js` computes pane history without touching the browser. `web/experience.jsx` owns live drafts and applies save receipts.                                 |

A Content link can follow its current revision or pin an immutable Revision. A Draft carries its own version during authoring. Saved Experience State has separate revision and scope boundaries. User input entered while a save is pending stays in the draft while the receipt advances the saved baseline.

A Preview runs with isolated resources and cannot perform real writes. See the [execution boundaries decision record](adr/0001-experience-execution-boundaries.md) and the [Workspace API](WORKSPACE-API.md).
