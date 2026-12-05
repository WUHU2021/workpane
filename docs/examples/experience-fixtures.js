import { FORMAT, RUNTIME, CATALOG } from '../../src/experience/catalog.js'
const f = (id, type, initial, scope = 'workspace', extra = {}) => ({
  id,
  type,
  initial,
  scope,
  nullable: initial === null,
  meaning: id,
  ...extra,
})
const rows = (id, initial) =>
  f(id, 'array', initial, 'workspace', {
    maxItems: 20,
    items: {
      type: 'object',
      nullable: false,
      properties: {
        id: { type: 'string', nullable: false },
        label: { type: 'string', nullable: false },
        amount: { type: 'number', nullable: true },
      },
    },
    unit: 'USD decimal',
  })
function artifact(title, program, fields, brief, extra = {}) {
  return {
    format: FORMAT,
    runtime: RUNTIME,
    catalog: CATALOG,
    metadata: { title },
    program,
    stateSchema: { version: 1, fields },
    sources: [],
    assets: [],
    actions: [],
    designBrief: {
      readerGoal: brief,
      consequence: '缺少报价与证据时，不能把估算当作完整决定。',
      firstScreen: '当前判断、未知与下一步在同一首屏。',
    },
    ...extra,
  }
}
export const feeEditor = artifact(
  '合成费用编辑器',
  `
root = Col([Title("实验台组装报价", "2xl"), Caption("合成验收 · USD · 留空表示待查"), tabs], 4)
$view = "edit"
$fees = [{id:"air",label:"传感器",amount:285},{id:"hotel",label:"支架",amount:425},{id:"car",label:"校准服务",amount:null}]
tabs = WorkspaceTabs($view, [{id:"edit",label:"录入费用"},{id:"summary",label:"查看结果"}], [editor, result])
editor = Col([rows, result], 4)
rows = KeyedRows($fees,"USD",true)
amounts = @Each($fees,"fee",fee.amount)
subtotal = @KnownSubtotal(amounts)
total = @CompleteTotal(amounts)
result = Card([Caption("已知小计"),Title("$" + subtotal.amount,"xl"),Text(subtotal.known + " / " + subtotal.total + " 项已知"),Text(total == null ? "完整合计：待查" : "完整合计：$" + total)], "soft", 2, 4)
`,
  [
    f('view', 'enum', 'edit', 'personal', { values: ['edit', 'summary'] }),
    rows('fees', [
      { id: 'air', label: '传感器', amount: 285 },
      { id: 'hotel', label: '支架', amount: 425 },
      { id: 'car', label: '校准服务', amount: null },
    ]),
  ],
  '录入、清空并保存费用，明确区分小计与完整合计。',
)
