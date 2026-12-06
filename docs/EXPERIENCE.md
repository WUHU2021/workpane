# Experience authoring

[简体中文](zh-CN/EXPERIENCE.md)

Start with `workpane_design_start` with `{workspaceId, input: {intent, contentId?}}`. It returns the deployed runtime/catalog, Workspace context, short design principles, relevant capability groups and exact next tools. Use `workpane_experience_catalog` for more groups or one component. The running catalog generates the language and component schemas; do not copy positional arguments from an older prompt.

Its short `mechanisms` index connects time/process, object differences, quantity/space, evidence and real Task coordination to available groups and one inspectable example. View one relevant example, then request its artifact or the component schemas you need. Each includes concrete `checks` and a short `qa` counterexample or maintenance note; these do not belong in the reader’s page. Adapt the mechanism rather than copying its layout or domain.

The format is `workpane.experience/1`. There is one renderer and one author language. Old experimental Composition pages, revisions and tools are retired; no format conversion or compatibility renderer is provided. Markdown remains useful for reading documents. HTML authoring remains paused.

## Design before authoring

Describe what currently blocks the reader’s decision or action, its consequence, first-screen focus and next step in `designBrief`. Order the page by that actual obstacle, not by the source’s field order. Prefer a useful compact object with identity, date, real status and next action. Keep inputs and their results together. Conclusions, explanations and next actions must respond to actual changed inputs, constraints and selections. Compare decisive differences together on screen and place editing beside its object. Do not prepopulate empty candidate placeholders. Use progressive disclosure for a separate secondary task, not to hide essential context. A table is useful when readers edit or compare cells; do not repeat all source data below a visualization by default.

Choose the relationship, changing state or process before choosing components. A spatial explanation can use SVG; a sequence can use StatusSteps and Playback; a comparison can align each object’s input and result. These are composable mechanisms for arbitrary domains, not a fixed set of business templates. More cards are not a substitute for a useful relationship. Reading-only explanations can remain short text. When an input changes, trace every related current number, object summary, status, recommendation and next action; keep keyboard focus stable. Confirm a condition, then withdraw it: the previous recommendation and instructions must reverse where appropriate. Label dated quotations as original evidence, separate from current claims.

Put the current judgment, consequence and direct next action before a dense comparison. Then align only the differences that change the decision, with related conditions visible together; do not turn every source field into a two-column matrix. Keep a fact and its occasional editor at the same reading location, rather than a summary followed by a duplicate edit list. Group one natural update instead of an equal-height row per field. Short human-readable dates and values fit narrow columns; exact zones and longer source records belong in related wider detail. When editing expands, its object identity must stay clear. Tables and aligned objects are choices, not mandatory templates.

Keep author protocol in the delivery evidence, not the reader's page: do not add an “artifact / State / revision / how to ask the Agent to maintain this” tutorial. A short instruction beside an operation is appropriate when it affects the user's choice, such as whether entering a value submits a booking. The host already owns saving and state status.

Show one main consequence on the first screen, with the object, relevant date/status and next action. Put the changed amount or decision feedback beside its editor, so readers do not have to scroll back to the top. Do not repeat whole object summaries before each editing section. Normal input values, including zero, false and empty text, need no automatic “completed” or “filled” label; null and errors must remain distinguishable.

State an actionable unknown once near the action that can resolve it; do not repeat it as a disclaimer in every section. Unknown values are `null`, never fake zeroes. A checklist records the user's check; it does not prove a fact. A photo identifies an object; it is not live evidence. Bind real Task actions to Task IDs rather than storing a second completion flag.

For each numerical input that affects a decision, actually clear it, enter a real zero, enter a normal precise value, and cross its meaningful boundary. Inspect every dependent amount, feasibility label and recommendation after the result settles. A “parameter invalid” warning does not make a numeric balance derived from unknown safe. In pure JavaScript, explicitly guard nullable operands before arithmetic (`null - amount` otherwise behaves like `0 - amount`). Keep independently known totals readable while unknown dependent balances remain null. The public comparison example demonstrates this propagation; runtime type/bounds checks cannot establish domain correctness.

Budgets, counts and hard constraints need precise entry. Use MoneyField or NullableField when an arbitrary exact value matters; a coarse Slider alone is insufficient. MoneyField can bind a required non-nullable amount or a genuinely nullable quote/budget. Clearing a required field is invalid input, whereas clearing a nullable field is a valid unknown that the formula must handle. Do not make all fields required just to avoid reasoning about unknowns. The author still supplies meaningful domain bounds and tests them.

A readable default and an editable record serve different moments. Do not squeeze a complex editor into a narrow comparison column just to keep objects side by side; choose usable width, and keep the decisive differences easy to compare. Show the current fact, decisive difference, state and next action first. Open occasional factual updates in place, beside that value. Keep the main quantity, threshold or other exploration parameter directly operable when changing it is the page's purpose. Do not transform every available fact into a permanent input, put the priority field after unrelated fields, or bury a decisive risk in an editor. These are design trade-offs for the author, not semantic rules enforced by the backend.

Respect the evidence boundary. Use a confirmed quote within its scope without inventing missing costs; retain actual exclusions. If changed inputs move beyond that scope, withdraw current complete/confirmed totals and dependent conclusions. A remaining estimate must be labelled as an estimate. Date original quotations separately, and keep another supported option usable rather than making every option pending.

### Readable facts and local editing

Read the deployed catalog for exact signatures. The current components are optional mechanisms; a simple note, ordinary control, table or other layout can still be the better choice.

| Component     | Positional arguments                                     | Use / avoid                                                                                                                                                                                   |
| ------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FactRow`     | `label, value, detail?, icon?, tone?`                    | Read one decisive fact as a label/value pair. Do not reproduce every source field or repeat the same facts in a table and prose.                                                              |
| `InlineEdit`  | `title, value, children, detail?, context?`              | Default to a readable summary and open an occasional local update beside it. Keep main exploration controls directly visible.                                                                 |
| `ObjectPanel` | `title, meta, status, facts, nextStep, children?, tone?` | Keep identity, metadata, status, decisive facts and the real next step visible; optional children edit that object. Do not hide its deciding risk inside children or wrap every small metric. |

`FactRow.value` and `InlineEdit.value` accept string, finite number or null. Icons are `info/date/amount/time/check/warning`. Tone is `neutral/accent/success/warning/danger`, with text still carrying meaning. ObjectPanel `facts` and editor `children` are component arrays. A panel without editor children is read-only and has no editing action.

The following source fragments illustrate distinct choices, not a page template. Declare the referenced fields and their scopes/types in `stateSchema` before using them. `$quote` is a nullable numeric quote in USD; `$quantity` is a nullable numeric quantity. Replace the synthetic labels with actual evidence.

```text
quoteFact = FactRow("报价内合计", $quote, "USD · 按已确认报价范围", "amount")
quoteEdit = InlineEdit("更新报价", $quote, [MoneyField($quote, "报价内合计", "USD")], "仅在报价变化时打开", "方案 A")
option = ObjectPanel("方案 A", "已取得书面报价", "交付时间待确认", [quoteFact], "核实整批交付时间", [MoneyField($quote, "更新报价", "USD")], "warning")
quantity = NullableField($quantity, "需要数量", "台")
```

`quoteEdit` and `option` demonstrate alternative editing arrangements; do not nest them merely to add two editor layers for the same field. The quantity control stays visible if the reader is exploring quantity vs cost. Likewise, an always-open bulk editor is justified when the user's actual task is bulk entry; the component names alone do not establish good design.

InlineEdit accepts an optional context string naming its object. The collapsed visible summary stays concise; the trigger accessible name, open editor heading and group name include the object and field. Within an ObjectPanel it inherits that panel title unless explicitly overridden. This preserves identity when Grid expands an editor to full width without moving its input DOM. InlineEdit and ObjectPanel editors start closed, keep child input state mounted while hidden, focus the first available control when opened, and return focus to the trigger when closed or escaped. Closing does not save, undo or discard an invalid raw entry; a collapsed invalid entry remains indicated. Persistent changes still require the host's successful Save. Capture uses `id:edit` and `id:close` click targets; open an editor before interacting with its hidden children. Check closed → open → changed value → closed → reopened, including invalid input and the affected visible result.

## Lifecycle and exact contracts

Native MCP uses `{workspaceId,input}` and the deployed schema. Trusted local authoring maps to `POST /api/experience/<operation>` (capture uses `/api/experience/capture`). Restricted credentials use `POST /api/v1/workspace/<operation>` and cannot access Experience authoring.

| Operation                                | Input inside the operation                                                                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `design-start`                           | `intent`, optional `contentId`, `groups`                                                                                                                            |
| `experience-catalog`                     | optional `groups`, `component`, `example`                                                                                                                           |
| `experience-draft`                       | `artifact`, `requestId`, optional `baseRevision:{contentId,revisionId}`                                                                                             |
| `experience-read`                        | `draftId` OR `contentId` and optional `revisionId`                                                                                                                  |
| `experience-patch`                       | `draftId`, `expectedVersion`, `requestId`; optional `edits`, `metadata`, `stateSchema`, `designBrief`, `calculations`, `sources`, `assets`, `actions`               |
| `experience-review`                      | `draftId`, `expectedVersion`, `requestId`, `sourceHash`, either `scope`, `reflection` or `reviews:[{scope,reflection},…]`; final scope also needs `previewEvidence` |
| `experience-commit` / `experience-abort` | `draftId`, `expectedVersion`, `requestId`                                                                                                                           |
| `experience-state-read`                  | `contentId`, `revisionId`, `scope`                                                                                                                                  |
| `experience-state-patch`                 | state reference plus `expectedVersion`, `requestId`, `changes`                                                                                                      |

A draft can contain incomplete program diagnostics. Commit requires complete validation, every returned Policy scope reviewed, and a final review matching the whole-artifact source hash. Metadata title is revision-bound. Statement edits are complete named statements: `{statementId:"heading",source:'heading = Title("Updated heading", "lg")'}`; `source:null` deletes that statement. Patches retain unchanged review scopes and invalidate the affected visual regions, their ancestors and relevant interaction/calculation scopes. Read the returned `draftVersion` after every mutation and use it as `expectedVersion`.

Batch pending non-final scopes in `reviews:[{scope,reflection},…]` to avoid one tool round trip per statement. Review the visual groups and calculation scopes returned by the current Policy, using concrete changed-input and boundary evidence rather than a repeated essay for every leaf field. Every returned scope still needs its own substantive reflection. Duplicate scope IDs and a final scope in the batch are rejected atomically; missing scopes remain pending and block final closure. A successful batch increments the draft version once. Put these fields directly within the native MCP operation input.

Policy `workpane.experience-policy/10` reviews design, root presentation, named visual boundaries, the interaction journey and each independent calculation. InlineEdit and ObjectPanel are visual boundaries; FactRow is covered by its enclosing region. Returned `coveredStatements`, `coveredState` and `dependsOn` explain coverage. Non-rendered declarations remain covered by root. An old open draft returns `409 POLICY_CHANGED` for review/commit; explicitly call `experience-patch` with the current version and a new request ID (edits may be omitted) to revalidate and receive current scopes. Read and abort have no migration side effect.

Reflections must challenge the current design and compare a concrete simpler alternative. They are authored judgments, not an automatic backend claim that a recommendation is correct. Review `scope:"final"` only after all scoped challenges and actual preview inspection. Its `previewEvidence` is `{sourceHash,viewport,observed}`; describe the operation and what was observed. A changed artifact requires new matching evidence. Do not claim a screenshot was viewed when only text was received.

Reuse `requestId` only for an identical retry. A different payload with the same ID returns `REQUEST_CONFLICT`. Updates pin the current base revision, preserve the Content ID and create a new fixed Revision ID. Wrong Workspace and wrong draft principal cannot read each other's targets.

## Persisted fields and concurrent edits

Declare `stateSchema:{version:1,fields:[...]}`. Each root field has `id`, `scope`, `type`, `nullable`, `initial` and `meaning`; optional type declarations include `unit`, enum `values`, object `properties`, array `items` and `maxItems`. Types are string, boolean, number, date-only, enum, object and bounded array. Nested object rows require unique stable string `id` values. `view` is ephemeral; `personal` is private to the authenticated owner; `workspace` is shared.

Inputs recompute immediately, but **personal/workspace edits persist only after the user clicks the host’s “保存更改” and saving succeeds**. View state is ephemeral. Do not promise autosave or add a separate author-drawn save button. Saving errors/conflicts retain local input; capture/preview never writes real state.

Defaults apply only to previously unsaved fields. Saving null, zero, false or empty text does not restore the original default. A source/title/layout patch preserves saved values. Current implementation rejects deletion or changed meaning/type/scope of a saved field with `STATE_SCHEMA_CHANGE`; it does not silently migrate or discard it. Introduce a separate new field for a genuinely different meaning.

Patch only touched paths, never a stale complete form. For example:

```json
{
  "contentId": "<content UUID>",
  "revisionId": "<current revision UUID>",
  "scope": "workspace",
  "expectedVersion": 3,
  "requestId": "quote-edit-4",
  "changes": [{ "path": ["rows", { "recordId": "candidate-a" }, "amount"], "value": null }]
}
```

Those placeholders must be replaced with returned IDs. A read returns `values`, `version`, `pathVersions`, `historical`, `revisionId`. Disjoint edits can merge from an older version. An overlapping edit returns `STATE_CONFLICT` with current version and conflict paths; retain the local input for resolution. Record identity is immutable and numeric array indexes are rejected. Array reordering is a whole-array change and conservatively conflicts with concurrent child edits. Superseded revisions read frozen snapshots and cannot save current state.

## Compact layout

Use `Col`, `Row` or `Grid` to group related controls, headings and figures. Their optional `gap` accepts `"paired"` (4 CSS px) for a label and value, `"compact"` (8 px) for related controls or a heading and figure, `"group"` (12 px) for nearby reading blocks and `"section"` (20 px) for separate sections. Numeric gaps still use 4 CSS px units. Keep touch targets at least 44 CSS px and check at 320 and 390 CSS px.

At widths up to 430 CSS px, previews report `spacingWarnings` for visible `Col` stacks and `Grid` layouts that render as one column. Each item reports the measured `gap` and advisory `limit` in CSS pixels, along with `layout`, `before` and `after` IDs where available. Review more than 12 px within a group or 24 px between sections. Valid recalculations keep the last drawing visible until new results arrive. Invalid inputs and failed calculations withhold affected results.

## Captures and real actions

Use `workpane_capture_preview` with a draft target `{kind:"draft",draftId,draftVersion}` or published target `{kind:"published",contentId,revisionId}`. Default viewport is 390 × 844. Width 320–1440, height 480–1080; light/dark themes, current palette and locale values come from the shared capture schema. Each frame returns up to 200 distinct currently visible target IDs; open a disclosure and recapture to discover its fields. Named statement IDs remain preferred. Inline components may have parser-generated IDs such as `more.1`; read these from the current source's capture rather than guessing or reusing them after a source edit. They are preview targets, not persistent annotation anchors. Up to 12 actions use `target` IDs:

```json
[
  { "type": "click", "target": "tabs:cost" },
  { "type": "fill", "target": "quotes:candidate-a:amount", "value": "" }
]
```

Other actions are `select` with string `value`, `check` with boolean `value`, and `slide` with a finite numeric value on a Slider or Playback position. `select` supports Select, RadioGroup, SegmentedControl and enum RecordField with the declared option value. RecordField uses its statement ID for fill/select/check; Playback uses `id:play`, `id:previous`, `id:next`, `id:reset` and `id:position`. Sliders use real pointer/keyboard interaction, respect the declared range/step and report an error rather than inject state when viewport precision is insufficient. Read the actual generated target IDs for your artifact. Capture supports `sectionId` and `scrollY` up to 40000. The result includes actual JPEG image content blocks and build/source metadata. Preview runs on an isolated state clone and blocks real business effects; it must not complete Tasks or send notifications.

An intentionally invalid edit can be inspected: after an action, `calculationStatus: "blocked"` with `CALCULATION_INPUT` returns the real validation-state screenshot and diagnostics. `calculationSteps` records each action's status, so a clear → refill sequence can demonstrate recovery. This does not claim a successful calculation. Invalid initial models, formula exceptions, output-contract errors and computation timeouts still fail capture. Nullable inputs remain legal; authors must explicitly prevent unknown values from being coerced to zero in their formulas and verify every dependent result.

Assets are authorized Workpane file references, never arbitrary remote image URLs. `TaskRef(sourceId, actionId?)` reads the title, status and dates of a declared `type:"task"` source. Its optional action must be `task.complete` for that same task; local records never complete it. Keep the active Task visible, refresh its host state, and use explicit completion separately. Supported host actions also include `content.navigate` and `asset.open`; the host rechecks Workspace identity and authority. No renderer network client, backend model service or automatic Agent invocation is available.

## Agent instructions

Use the [suggested system prompt](AGENT-INSTRUCTIONS.md) in the agent client. Follow [Visual design and maintenance](en/STANDARDS.md#visual-design-and-maintenance) to choose page boundaries, revisit a design after a state change and decide when to show a concept to the user.

## Composable state, diagrams and calculations

Discover exact signatures through catalog. Progress preserves unknown as null; StatusSteps conveys declared state with text and icons; DateStamp keeps a date-only value unchanged across timezones. These controls do not certify a fact. RecordField binds a declared record array and edits one scalar field of one stable record ID beside its object. The host schema supplies type, nullable and enum choices; IDs and nested objects are not editable through this control. Clearing a nullable number preserves unknown rather than zero.

Playback binds a numeric **view** field with a finite range and positive step. It starts paused, supports keyboard/range positioning, pauses when hidden and stops at the end. Use it to inspect a process, not to manufacture live events or real task completion.

For a domain formula or geometry beyond the built-in functions, declare `calculations:[{id,inputs,source,output}]` on the artifact. `source` is a pure function expression receiving an object containing the named state inputs; `output` declares its JSON shape and array bounds. The isolated calculation runtime provides no network, host actions, current time or randomness. The renderer exposes the validated result as read-only `$derived_<id>`; do not declare it in stateSchema, write to it, or use it as a control binding. Keep editable state in the authored fields. Failures must be shown honestly rather than retaining an old answer as current. Inspect catalog for current limits and schema; use the `parameter-calculator` example to see an exact input, complete calculation and SVG together; Playback is separately discoverable when a process actually needs stepping.

The current discoverable author patterns live in `src/experience/author-patterns.js`; `docs/examples/experience-fixtures.js` contains engineering test fixtures, not product answers to copy. Source files in this repository are engineering references; external authors should discover the current examples through Design Start and catalog, not depend on repository access. Refresh the MCP tool definitions after a deployment; an existing chat can retain stale tool metadata.

Before authoring, choose one relevant example and inspect its real deployed screenshot using the returned `previewRequest` (`target:{kind:"example",example:"object-comparison"}`, width 390, light theme). The example capture uses the same renderer and may exercise declared inputs; it does not create a user draft and cannot serve as final-review evidence for one. Then inspect the artifact to understand the composition, not to copy a business answer.

Request a runnable pattern with `workpane_experience_catalog` with `{workspaceId, input: {example: "action-home"}}`. The five IDs are `action-home` (stage/date/next action), `object-comparison` (candidate differences and local updates), `parameter-calculator` (exact dimensions, SVG and threshold), `evidence-index` (short reading with dated sources) and `task-linked` (host Task with separate local verification). Each returns a current artifact and use/avoid guidance. Library Task preview records `would-dispatch` only; it cannot complete a task. Replace its fixture taskId in both sources and actions with an actual authorized Workspace Task before authoring. Synthetic values explain mechanisms, not user facts or candidate suggestions.

Validation proves contracts, not design quality. Inspect actual screenshots and perform the decisive interaction: change a parameter, clear a value, select another object or step the process. Check that the visual emphasis and next action follow the changed state, at 320/390 widths and both themes where applicable. Check unknowns, keyboard focus and long labels; do not repeat raw data merely because it is available.

The connected service’s Design Start and `/api/version` identify its actual runtime, catalog, policy and build. Local code, catalog validation and preview checks do not prove a production rollout or refreshed client tool definitions. For SVG drawings the named outer Svg is the review/capture anchor; nested shapes share its coordinate space and do not acquire HTML wrappers. Explicit Title sizes remain effective inside Card and Grid.

A final review requires a real captured frame for the same draft, author principal, artifact hash and frontend build within seven days. The receipt confirms rendering. It does not establish whether anyone looked at the image or independently validated its layout, interactions or live business data. Review observations are supplied by the author.
