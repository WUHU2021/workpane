# Code style

[简体中文](zh-CN/CODE-STYLE.md)

Use two spaces, LF, single quotes in JavaScript, double quotes in JSX, no semicolons, trailing commas and parenthesized arrow parameters. Aim for 100 columns. Keep one statement per line, declare one variable at a time, and use braces for control flow. Use guard clauses for exceptional cases and name conditions that encode a business rule.

Use camelCase for values and functions, PascalCase for components, and kebab-case for files. Give functions a verb and an object, predicates an is/has/can/should prefix, hooks a use prefix and event handlers a handle prefix. Use a plural name for collections and UPPER_SNAKE_CASE for module-level constants. Short indices are fine in a small loop.

Review functions over 40 lines, modules over 300 lines and React components over 200 lines. Review complexity over 10, nesting over 3 and interfaces with more than 4 positional parameters. Use these thresholds to find unclear responsibilities. Preserve a cohesive routine when splitting it would make it harder to read.

Keep domain rules close to their callers and state independently testable decisions as pure functions. Share a rule when both callers must change with it. Use one authority for a contract and derive static types from runtime schemas where possible. Explain invariants, external effects, units and ordering constraints in short English comments or JSDoc.

Commit by concept. Each commit should introduce one coherent engineering change with its own verification. Mechanical formatting, behavior fixes and domain refactoring deserve separate commits. Use synthetic or publication-approved data in examples and test artifacts. Keep commit metadata free of private information.

Put product UI copy, accessibility labels and user-facing status messages in both locale catalogs. Keep contract identifiers and authored content stable across locales. Add matching English and Simplified Chinese documentation when changing a public workflow or authoring capability. See [Localization](LOCALIZATION.md).
