import { createRoot } from 'react-dom/client'
import { ExperienceDocument } from '../../web/experience.jsx'
import { FORMAT, RUNTIME, CATALOG } from '../../src/experience/catalog.js'
import '../../web/style.css'
const params = new URLSearchParams(location.search)
const preview = params.has('preview')
const rootOnly = params.has('root')
const amountNode = params.has('editor') ? 'editor' : 'amount'
const artifact = {
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title: 'TaskRef fixture' },
  stateSchema: {
    version: 1,
    fields: [
      {
        id: 'note',
        type: 'string',
        nullable: false,
        initial: '默认记录',
        scope: 'workspace',
        meaning: 'local evidence',
      },
      {
        id: 'amount',
        type: 'number',
        nullable: true,
        initial: 12,
        scope: 'workspace',
        meaning: 'known cost',
      },
    ],
  },
  sources: [{ id: 'access', type: 'task', taskId: 'task-a' }],
  actions: params.has('readonly')
    ? []
    : [{ id: 'complete', type: 'task.complete', taskId: 'task-a' }],
  assets: [],
  designBrief: {
    readerGoal: 'Read task, keep evidence',
    consequence: 'Avoid fake completion',
    firstScreen: 'Task near evidence',
  },
  program: `root = ${rootOnly ? 'TaskRef("access", "complete")' : 'Col([Title("先核实设备间开放", "xl"), task, note, ' + amountNode + '], 3)'}
task = TaskRef("access"${params.has('readonly') ? '' : ', "complete"'})
note = Input($note, "家人补充记录")
editor = InlineEdit("费用编辑", $amount, [amount])
amount = MoneyField($amount, "费用", "USD")
$note = "默认记录"
$amount = 12`,
}
const initialTask = {
  id: 'task-a',
  title: '核实物业设备间开放安排与现场接待人',
  state: 'open',
  version: 1,
  due: { type: 'date', date: '2027-04-12', zone: 'America/Los_Angeles' },
  deferred: { local: '2027-04-10T09:30', zone: 'America/Los_Angeles' },
  deferUntil: Date.parse('2027-04-10T16:30:00Z'),
}
window.control = {
  task: initialTask,
  requests: [],
  saved: { note: '已保存记录', amount: null },
  error: false,
  delay: 0,
  conflict: false,
}
async function patchState(c, input) {
  await new Promise((resolve) => {
    c.releaseSave = resolve
  })
  c.releaseSave = null
  if (c.saveConflict) {
    throw Object.assign(Error('State conflict'), { code: 'STATE_CONFLICT' })
  }
  for (const change of input.changes) {
    c.saved[change.path[0]] = change.value
  }
  return { values: structuredClone(c.saved), version: input.expectedVersion + 1 }
}
const api = async (path, input) => {
  const c = window.control
  c.requests.push({ path, input: structuredClone(input) })
  if (path.endsWith('/context')) {
    const task = structuredClone(c.task)
    const error = c.error
    if (c.delay) {
      await new Promise((r) => setTimeout(r, c.delay))
    }
    if (error) {
      throw Error('无法读取授权任务')
    }
    return { tasks: task ? { [task.id]: task } : {}, resources: [], historical: c.historical }
  }
  if (path.endsWith('/state-read')) {
    return { values: structuredClone(c.saved), version: 1 }
  }
  if (path.endsWith('/state-patch')) {
    return patchState(c, input)
  }
  if (path.endsWith('/action')) {
    if (c.conflict) {
      c.task = { ...c.task, state: 'completed', version: c.task.version + 1 }
      throw Object.assign(Error('任务版本冲突，请核对最新状态'), { status: 409 })
    }
    if (c.task.version !== input.expectedVersion) {
      throw Error('任务版本冲突')
    }
    c.task = { ...c.task, state: 'completed', version: c.task.version + 1 }
    return { task: structuredClone(c.task) }
  }
  throw Error('Unexpected API ' + path)
}
const root = createRoot(document.getElementById('root'))
window.control.unmount = () => root.unmount()
root.render(
  <ExperienceDocument
    artifact={artifact}
    reference={{ workspaceId: 'workspace', contentId: 'content', revisionId: 'revision' }}
    api={api}
    preview={preview}
    tasks={preview ? { 'task-a': initialTask } : undefined}
    onStateChange={(state) => (window.currentState = state)}
  />,
)
