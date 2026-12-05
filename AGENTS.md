# Workpane contributor instructions

Read the [development guide](docs/DEVELOPMENT.md), [code style](docs/CODE-STYLE.md) and [domain glossary](docs/GLOSSARY.md) before editing. Use the [architecture map](docs/ARCHITECTURE.md) to find the owner of a rule.

- Respect the existing HTTP, MCP, persisted data and authorization contracts. Keep pure rules separate from storage and network effects.
- Give concepts consistent names and keep control flow explicit. Reuse established modules where the callers share a rule. Prefer small, direct changes and avoid adding speculative layers.
- Explain key invariants, effects and units in English comments or JSDoc. Keep runtime schemas authoritative and derive static types from them.
- Run formatting, lint, type checking and appropriate regression tests. Test through the affected entry point, and include a narrow-screen behavior check for UI changes.
- Commit by engineering concept. Separate mechanical formatting, domain refactoring and behavior fixes. Use synthetic or publication-approved inputs and neutral commit metadata. Keep unrelated changes out.

See [testing](docs/TESTING.md) for executable checks and regression entry points.
