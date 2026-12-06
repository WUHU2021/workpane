# Experience 创作契约

[English](../EXPERIENCE.md)

Experience 使用 `workpane.experience/1` 格式。以当前部署返回的 schema、组件目录和 Policy 为准。通过声明式 OpenUI 程序描述页面，Workpane 提供渲染、持久状态、受控动作和预览。

## 先设计读者路径

按[视觉设计与日常维护规范](../STANDARDS.md#视觉设计与日常维护)划分页面、判断何时重做表达及何时向用户展示设计原型。可将[建议的系统指令](AGENT-INSTRUCTIONS.md)加入 Agent 客户端的长期设置。

先明确读者要判断什么、延后处理有什么后果、首屏下一步在哪里，写入 `designBrief.readerGoal`、`consequence` 和 `firstScreen`。首屏并置判断、关键证据和下一步。用状态、候选比较、时间线、流程或计算表达关系，把独立的历史和低频细节移到按需展开的位置。只有表格能表达需要的对照或支持具体动作时才增加表格。

同一对象只保留一个主要阅读位置。将关键事实和下一步放在与对象相邻的位置，使用 `InlineEdit` 原位打开编辑。省略与本次更新无关的字段。内容不确定时显示未知，保留已经核实的事实。日期或证据变化后检查结论、状态、金额和下一步是否仍成立。

## 草稿、预览、审核和提交

所有创作 MCP 调用的外层是 `{workspaceId, input}`。以下是工具顺序，精确参数可从当前工具定义和组件目录取得。

例如，调用 `workpane_experience_catalog` 时使用 `{"workspaceId":"<工作空间 UUID>","input":{"example":"object-comparison"}}`。将返回的 `previewRequest` 放入同一工作空间的 `workpane_capture_preview` 的 `input`。

| 操作                          | 输入与要点                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `workpane_design_start`       | 描述 `intent`，持续维护时带现有 `contentId`。                                                                               |
| `workpane_experience_catalog` | 按能力组、组件或示例查询。示例的 `previewRequest` 可以直接使用。                                                            |
| `workpane_experience_draft`   | 提交 `artifact` 和 `requestId`；更新时带 `baseRevision:{contentId,revisionId}`。                                            |
| `workpane_experience_read`    | 读取草稿或固定业务修订。                                                                                                    |
| `workpane_experience_patch`   | 带 `draftId`、`expectedVersion`、`requestId` 和 `edits`。每项 `{statementId,source}` 包含完整命名语句，`source:null` 删除。 |
| `workpane_capture_preview`    | 以固定版本打开渲染结果，配合宽度、主题、语言和交互步骤检查真实画面。                                                        |
| `workpane_experience_review`  | 以精确草稿版本和 `sourceHash` 记录范围审核。非 final 范围可以用 `reviews:[{scope,reflection}]` 批量提交。                   |
| `workpane_experience_commit`  | 提交审核已闭合的确切草稿版本。随后按回执读回固定修订。                                                                      |
| `workpane_experience_abort`   | 使用当前预期版本放弃开放草稿。                                                                                              |

原样重试时复用 request ID，变更输入时使用新 ID。每次修改后使用返回的最新 `draftVersion`。草稿诊断可用于调试，提交需要通过技术校验。按 Policy 返回的范围写具体反思，比较更简单的表达，检查条件变化后的读者路径。final 审核单独提交，使用实际截图产生的 `previewEvidence`，绑定当前 `sourceHash`。示例截图只用于学习。检查过程应包括手机首屏、关键交互前后和无效输入反馈。提交回读时验证 Workspace、Content ID、修订及作者提供的资产引用。

## 状态与并发编辑

`stateSchema:{version:1,fields:[...]}` 中的字段声明稳定的 ID、作用域、类型、可空性、初值和含义。临时 UI 状态使用 `view`，个人状态用 `personal`，Workspace 协作数据用 `workspace`。使用宿主保存界面持久化，输入即时反应只是预览。明确区分未知 `null`、零和空字符串。对象数组使用稳定的记录 ID。

`workpane_experience_state_read` 按 `contentId`、`revisionId` 和 `scope` 读取。写入时发送 `expectedVersion`、`requestId` 和变更路径。例如 `{path:["rows",{recordId:"candidate"},"amount"],value:null}`。不同路径的变更可合并。重叠修改时提示冲突并保留输入，读回后只重提需要修改的路径。不要重传旧快照覆盖他人修改。历史修订是只读快照。

## 紧凑布局

用 `Col`、`Row` 或 `Grid` 将相关的控件、标题与图形归组。可选的 `gap` 接受 `"paired"`（4 CSS px，标签与值）、`"compact"`（8 px，同组控件或标题与图）、`"group"`（12 px，相邻阅读块）和 `"section"`（20 px，独立章节）。数字间距继续以 4 CSS px 为单位。触控区至少 44 CSS px，并在 320 和 390 CSS px 验证。

视口宽度不超过 430 CSS px 时，预览通过 `spacingWarnings` 提示可见 `Col` 和实际排成单列的 `Grid` 中的纵向留白。每项返回实际 `gap`、建议 `limit`（均为 CSS px），以及可用的 `layout`、`before`、`after` 标识。检查组内超过 12 px 和章节间超过 24 px 的间距。有效重算期间保留上一帧图形，结果返回后原位更新。输入无效或计算失败时隐藏受影响的结果。

## 捕获与动作

预览可指定 320 或 390 像素窄屏、浅深主题和 `locale`，返回图像和诊断。用命名语句 ID 定位控件，通过 `click`、`fill`、`select`、`check`、`slide` 验证关键变化。对 `InlineEdit` 先点击 `id:edit`，验证结束后用 `id:close` 收起。试算要检查清空、零、正常和边界输入，确保所有相关结果随之变化。

用 `TaskRef` 读取真实任务状态。公开写动作须显式声明，并由宿主按 Workspace 权限执行。预览不执行真实任务或推送。链接、附件和真任务引用仍服从其源权限。

## 图形、计算和示例

使用图表、SVG、时间线或局部控件表达实际关系。纯计算函数的输入来自已声明状态，输出经过类型和大小检查。计算环境没有网络、文件、时钟或随机源；未知值需显式判断。样本、测量误差和限制按读者当前判断需要说明。

通过 Design Start 发现已部署的可运行示例。按读者任务挑一个参考其表达机制，再按自己的数据、意图和权限创作。参阅 [运行规范](../STANDARDS.md) 和 [Workspace 接口](WORKSPACE-API.md)。

最终审核要求作者在七天内实际捕获对应草稿、内容哈希和前端版本的画面。回执证明截图已生成，阅读截图及判断布局、业务数据与交互是否正确仍由作者负责。审核观察由作者提交。
