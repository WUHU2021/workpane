import React from 'react'
import { createRoot } from 'react-dom/client'
import { ExperienceDocument } from '../../web/experience.jsx'
import { FORMAT, RUNTIME, CATALOG } from '../../src/experience/catalog.js'
import '../../web/style.css'
const field = (id, initial) => ({
  id,
  type: 'number',
  initial,
  nullable: true,
  scope: 'workspace',
  meaning: id,
})
const artifact = {
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title: 'Numeric field container layout' },
  sources: [],
  assets: [],
  actions: [],
  stateSchema: {
    version: 1,
    fields: [
      field('quantity', 8),
      field('budget', 1800),
      field('events', 48),
      field('narrowA', 1234.56789),
      field('narrowB', null),
      field('long', 22.123456),
      field('editAmount', 190.25),
      field('panelAmount', 145),
    ],
  },
  program: `
root = Col([Title("采购参数 · 精确录入", "xl"), full, Text("数量与现金共同影响下一步；本页为合成布局测试。"), Title("窄列内仍可读", "lg"), narrow, long, edit, panel], 3)
full = Col([quantity, budget, events], 2)
quantity = NullableField($quantity, "数量", "张")
budget = MoneyField($budget, "现金上限", "USD")
events = NullableField($events, "首年活动", "场")
narrow = Grid([narrowA, narrowB], 2, 130, 2)
narrowA = MoneyField($narrowA, "精确报价", "USD")
narrowB = NullableField($narrowB, "未知速率", "每分钟到达人数（人/分钟）")
long = NullableField($long, "检查后核实的连续运行时间及设备计费依据", "每台设备每日使用小时数（小时/台/天）")
edit = InlineEdit("维修报价", $editAmount, [editAmount], "展开后精确修改，收起不保存或撤销")
editAmount = MoneyField($editAmount, "实际报价", "USD")
panel = ObjectPanel("检查候选", "未预约", "待核实", [FactRow("检查费", $panelAmount, "USD")], "核实检查报价。", [panelAmount])
panelAmount = MoneyField($panelAmount, "检查费", "USD")
$quantity = 8
$budget = 1800
$events = 48
$narrowA = 1234.56789
$narrowB = null
$long = 22.123456
$editAmount = 190.25
$panelAmount = 145
`,
}
// Limit the test's comparison group to two ~170px fields even on desktop.
createRoot(document.getElementById('root')).render(
  <>
    <style>{'.experience-grid[data-experience-id="narrow"]{max-width:348px}'}</style>
    <ExperienceDocument
      artifact={artifact}
      preview
      onStateChange={(state) => (window.currentState = state)}
    />
  </>,
)
