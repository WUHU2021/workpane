import React from 'react'
import { createRoot } from 'react-dom/client'
import { ExperienceDocument } from '../../web/experience.jsx'
import { FORMAT, RUNTIME, CATALOG } from '../../src/experience/catalog.js'
import '../../web/style.css'
const min = Number(new URLSearchParams(location.search).get('min') || 150)
const field = (id, type, initial) => ({
  id,
  type,
  initial,
  nullable: type === 'number',
  scope: 'workspace',
  meaning: id,
})
const artifact = {
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title: 'Readable grid regression' },
  sources: [],
  assets: [],
  actions: [],
  stateSchema: {
    version: 1,
    fields: [
      field('amount', 'number', 1234.5),
      field('other', 'number', 48),
      field('inlineValue', 'number', 1234.5),
      field(
        'note',
        'string',
        '确认资料日期：2027-06-07 18:00 America/Los_Angeles；本条是来源记录，不代表预约。',
      ),
      field('show', 'boolean', true),
    ],
  },
  program: `root = Col([Title("候选条件与可维护记录", "xl"), compact, objects, inlineGrid, toggle, conditional, repeated, nested, unitFacts, contextGrid, inheritedPanel], 3)
$amount = 1234.5
$other = 48
$inlineValue = 1234.5
$note = "确认资料日期：2027-06-07 18:00 America/Los_Angeles；本条是来源记录，不代表预约。"
$show = true
compact = Grid([Card([Title("已知成本", "lg"), Text("$1,234.50")]), Card([Title("预算余量", "lg"), Text("$415.50")])], 2, 120, 2)
objects = Grid([first, second], 2, ${min}, 2)
first = ObjectPanel("湖边住宿 · 候选一", "2027-06-11 至 2027-06-14 · 三人三晚", "步行已核实；雨天接驳仍需书面确认", [FactRow("三晚报价", 1234.5, "USD"), FactRow("退订截止", "2027-06-07 18:00 America/Los_Angeles", "书面条款来源：住宿方确认函，尚未预订")], "核对雨天接驳是否适用，再决定。", [amount, note, nestedEdit])
second = ObjectPanel("湖边住宿 · 候选二", "2027-06-11 至 2027-06-14", "费用已知；连续步行待核实", [FactRow("三晚报价", 1190, "USD"), FactRow("重量", 18, "kg")], "先核实连续步行与中途座位。", [other])
amount = MoneyField($amount, "三人三晚实际报价，含已明确的必要税费", "USD")
note = TextArea($note, "书面依据与核实日期", "保留完整时区与来源", 3)
other = NullableField($other, "到达速率", "每分钟到达人数（人/分钟）")
nestedEdit = InlineEdit("进一步核实", "保留本地记录", [nestedField])
nestedField = Input($note, "补充来源")
inlineGrid = Grid([Card([inline]), Card([Text("另一条短比较")])], 2, 120, 2)
inline = InlineEdit("待更新报价", "$1234.50", [inlineAmount])
inlineAmount = MoneyField($inlineValue, "精确报价", "USD")
toggle = Checkbox($show, "显示复杂对象")
conditional = Grid([$show ? conditionalObject : null, Text("短说明")], 2, ${min}, 2)
conditionalObject = ObjectPanel("条件对象", "完整日期 2027-06-07", "待核实", [FactRow("重量", 18, "kg")], "核对来源。")
repeated = Grid(@Each([{name:"对象甲"},{name:"对象乙"}], "item", ObjectPanel(item.name, "2027-06-07 18:00 America/Los_Angeles", "待核实", [FactRow("数量", 8, "张")], "核实交付。")), 2, ${min}, 2)
nested = Grid([Card([Grid([nestedObject, Text("邻近依据")], 2, 120, 2)]), Card([Text("保留相邻内容")])], 2, 120, 2)
nestedObject = ObjectPanel("嵌套对象", "2027-06-07", "待核实", [FactRow("数量", 8, "张")], "核实交付。")
contextAmount = MoneyField($amount, "对象甲费用", "USD")
contextOther = MoneyField($other, "对象乙费用", "USD")
inheritedAmount = MoneyField($amount, "继承费用", "USD")
overrideOther = MoneyField($other, "覆盖费用", "USD")
contextGrid = Grid([contextFirst, contextSecond], 2, 120, 2)
contextFirst = InlineEdit("费用", $amount, [contextAmount], "USD", "对象甲 · 完整较长身份")
contextSecond = InlineEdit("费用", $other, [contextOther], "USD", "对象乙")
inheritedPanel = ObjectPanel("继承对象", "来源", "待核实", [inheritedEdit, overrideEdit], "核对来源")
inheritedEdit = InlineEdit("费用", $amount, [inheritedAmount])
overrideEdit = InlineEdit("费用", $other, [overrideOther], "", "明确覆盖对象")
unitFacts = Col([FactRow("总价", 1596, "USD"), FactRow("单张重量", 18, "kg"), FactRow("首年使用", 48, "场次"), FactRow("摊销", 33.25, "USD/场"), FactRow("未知费用", null, "USD"), FactRow("付款状态", 125, "已付款"), FactRow("来源摘要", 125, "书面报价已含税，运费另待确认。"), FactRow("项目代码", 125, "ABC")], 1)`,
}
window.fixture = artifact
createRoot(document.getElementById('root')).render(
  <ExperienceDocument
    artifact={artifact}
    preview
    onStateChange={(state) => (window.currentState = state)}
  />,
)
