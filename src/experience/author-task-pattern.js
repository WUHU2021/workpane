import { FORMAT, RUNTIME, CATALOG } from './catalog.js'

// Only the server-owned library-example capture may supply this fixture.
// A copied authored document must bind a real authorized Workspace Task.
export const exampleTaskId = '11111111-1111-4111-8111-111111111117'
export const taskLinkedPattern = {
  mechanism: '当前真实待办 → 就近核实与记录 → 显式完成后回读',
  use: '当前下一步已有Task时，默认显示TaskRef；事实核实使用独立局部编辑。任务标题和状态由宿主读取，不抄成静态Caption或共享State。',
  avoid:
    '示例Task ID只用于隔离预览，制作自己的页面必须换成当前Workspace中的实际Task。填写回复不等于任务完成；不把活跃待办藏进编辑区。',
  bindingsRequired: [
    {
      sourceId: 'handoffTask',
      type: 'task',
      taskId: exampleTaskId,
      replaceWith:
        'Read the actual authorized Workspace Task and replace this taskId in both sources and actions. Never publish the example fixture ID.',
    },
  ],
  checks: [
    '任务行默认可见，实际状态由Task上下文提供。',
    '记录联系人和确认结果不会改变Task。只有显式完成动作才会请求任务更新。',
    '例子预览点击完成只记录would-dispatch，不能创建或完成任何真实Task。',
  ],
  qa: {
    counterexample:
      '用户记录了物业回复，页面就自己把待办改成完成；或者任务已完成，页面仍显示作者抄写的未完成。',
    trace: '本地记录与真实待办分开；返回页面刷新来源后更新任务行，未保存的本地输入仍保留。',
  },
  previewTasks: {
    [exampleTaskId]: {
      id: exampleTaskId,
      title: '确认摄影展钥匙交接',
      state: 'open',
      version: 1,
      due: { type: 'date', date: '2026-12-11', zone: 'America/Los_Angeles' },
      deferUntil: null,
    },
  },
  artifact: {
    format: FORMAT,
    runtime: RUNTIME,
    catalog: CATALOG,
    metadata: {
      title: '钥匙交接 · 真实待办与本地记录',
      summary: '合成示例：可读Task来源与局部记录并置。',
    },
    designBrief: {
      readerGoal: '看见正在推进的交接待办，就近补核实记录，再按实际结果完成任务。',
      consequence: '只记录了回复不代表钥匙已安排；把未完成任务藏起来会误以为可以直接入场。',
      firstScreen: '当前Task默认可见，联系人与交接依据在附近一层编辑；不重复复制Task状态。',
    },
    stateSchema: {
      version: 1,
      fields: [
        {
          id: 'contact',
          scope: 'workspace',
          type: 'string',
          nullable: false,
          initial: '小林',
          meaning: '负责确认交接的人',
        },
        {
          id: 'confirmed',
          scope: 'workspace',
          type: 'boolean',
          nullable: false,
          initial: false,
          meaning: '用户已核实值班员的交接回复；不代表Task已完成',
        },
        {
          id: 'evidence',
          scope: 'workspace',
          type: 'string',
          nullable: false,
          initial: '',
          meaning: '确认人、具体时间和原消息依据',
        },
      ],
    },
    calculations: [],
    assets: [],
    sources: [{ id: 'handoffTask', type: 'task', taskId: exampleTaskId }],
    actions: [{ id: 'finishHandoff', type: 'task.complete', taskId: exampleTaskId }],
    program: `root = Col([Caption("社区摄影展 · 合成协作示例"), Title("摄影展 · 钥匙交接", "2xl"), currentTask, contactEdit, confirmationEdit, original], 3)
$contact = "小林"
$confirmed = false
$evidence = ""
currentTask = TaskRef("handoffTask", "finishHandoff")
contactEdit = InlineEdit("联系交接的人", $contact, [contactInput])
contactInput = Input($contact, "联系人")
confirmationEdit = InlineEdit("交接记录", $confirmed ? "回复已核实" : "记录待补", [confirmationInput, evidenceInput])
confirmationInput = Checkbox($confirmed, "已核实值班员的交接回复")
evidenceInput = TextArea($evidence, "填写确认人、时间和消息依据")
original = Disclosure("原始场地回复", "12月8日存档", [Quote("周五可从东门入场，钥匙请另与值班员确认。"), Text("先记录联系结果，再按实际完成情况处理上方待办。")])`,
  },
}
