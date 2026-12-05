import React from 'react'
import { createRoot } from 'react-dom/client'
import { ExperienceDocument } from '../../web/experience.jsx'
import { FORMAT, RUNTIME, CATALOG } from '../../src/experience/catalog.js'
import '../../web/style.css'
const field = (id, initial) => ({
  id,
  type: 'number',
  nullable: true,
  initial,
  scope: 'workspace',
  meaning: id,
})
const artifact = {
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title: 'Read-first controls' },
  stateSchema: {
    version: 1,
    fields: [
      field('amount', 12),
      field('nestedValue', 3),
      field('inlineValue', 5),
      field('adjacentValue', 20),
      field('longValue', 30),
    ],
  },
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: 'Inspect an object and edit locally',
    consequence: 'Avoid losing invalid draft input',
    firstScreen: 'Identity, facts and next action',
  },
  program: `root = Col([panel, inline, longSummary], 3)
$amount = 12
$nestedValue = 3
$inlineValue = 5
$adjacentValue = 20
$longValue = 30
panel = ObjectPanel("对象 A · 较长名称仍保留完整身份", "2027-04-16 · 合成资料", "开放时间仍需与技师及在场家人逐一核对，尚未形成预约", [FactRow("费用", $amount, "估算，尚未付款", "amount", "accent"), FactRow("关键条件", "尚待确认一个具有决定意义的条件", "完整条件保留换行"), FactRow("零值", 0), FactRow("空文本", "")], "先核对缺失条件，再记录选择。", [amount, adjacent, Text($amount == null ? "局部结果：费用未知" : "局部结果：" + $amount), nested], "warning")
amount = NullableField($amount, "编辑费用", "单位")
adjacent = MoneyField($adjacentValue, "相邻费用编辑字段", "USD")
nested = InlineEdit("附加数字", $nestedValue, [nestedField], "可选详情")
nestedField = NullableField($nestedValue, "编辑附加数字", "单位")
inline = InlineEdit("独立数字", $inlineValue, [inlineField, Text($inlineValue == null ? "仍未知" : "局部结果：" + $inlineValue)], "不是所有参数都需要折叠")
longSummary = InlineEdit("候选对象 · 银行核对", "到账 $1,050 / 应收 $1,640；固定待付 $1,075，尚需核对银行证据", [longField], "保持来源与下一步可读，不压缩到窄小状态列。")
longField = NullableField($longValue, "候选金额")
inlineField = NullableField($inlineValue, "编辑独立数字", "单位")`,
}
window.fixture = artifact
createRoot(document.getElementById('root')).render(
  <ExperienceDocument
    artifact={artifact}
    preview
    onStateChange={(state) => (window.currentState = state)}
  />,
)
