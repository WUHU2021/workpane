# Experience execution boundaries

[简体中文](../zh-CN/adr/0001-experience-execution-boundaries.md)

**Status** · Current architecture, documented from the implementation.

Workpane runs author calculations in a bounded QuickJS worker. The preview process uses a Chromium renderer with isolated resources. These boundaries let a caller exercise a draft before publication while keeping network access and host writes outside author-controlled code. The server owns authorization for declared task, content and asset actions.

SQLite is the shared authority for published revisions and persistent State. Workspace State is shared, personal State belongs to the authorized user, and view State disappears with the view. Transaction scope includes mutation receipts. Validation that waits on a worker can overlap a retry, so the write transaction checks the receipt again before mutating.

Verify changes with the [Experience HTTP tests and browser scenarios](../TESTING.md).
