import { createRoot } from 'react-dom/client'
import { ExperienceDocument } from '../../web/experience.jsx'
import { FORMAT } from '../../src/experience/catalog.js'
import '../../web/style.css'
import transformerBefore from '../fixtures/experience-transformer/before.json'
import transformerAfter from '../fixtures/experience-transformer/after.json'
const number = { type: 'number', nullable: false }
const inputArtifact = {
  format: FORMAT,
  program: `root = Col([heading, supporting, editor, table, fact, object, independent, Text("Inline: " + $derived_value)])
heading = Text("Computed: " + $derived_value)
supporting = Text("Change the amount to update the result.")
editor = InlineEdit("Amount", $derived_value, [amount], "Derived " + $derived_value)
amount = MoneyField($amount, "Required amount", "USD")
table = Table(["Result", "Editable operand"], [[$derived_value, optional]])
fact = FactRow("Result", $derived_value)
object = ObjectPanel("Another result", "Literal metadata", "Status " + $derived_value, [FactRow("Inline result", $derived_value)], "Next " + $derived_value)
independent = Text("Independent note")
optional = MoneyField($optional, "Nullable amount", "USD")
$amount = 100
$optional = null`,
  stateSchema: {
    version: 1,
    fields: [
      { id: 'amount', ...number, scope: 'workspace', initial: 100, meaning: 'Required operand' },
      {
        id: 'optional',
        ...number,
        nullable: true,
        scope: 'workspace',
        initial: null,
        meaning: 'Optional operand',
      },
    ],
  },
  calculations: [
    {
      id: 'value',
      inputs: ['amount', 'optional'],
      source: '({amount,optional})=>amount - 12 + (optional === null ? 0 : optional)',
      output: number,
    },
  ],
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: 'Inspect input validity',
    consequence: 'Invalid numeric result',
    firstScreen: 'Editable operand and computed views',
  },
}
const layout = new URLSearchParams(location.search).get('layout')
const transformerLayouts = new Map([
  ['before', transformerBefore],
  ['after', transformerAfter],
])
const artifact = transformerLayouts.get(layout) ?? inputArtifact

createRoot(document.getElementById('root')).render(
  <ExperienceDocument
    artifact={artifact}
    preview
    onStateChange={(state) => (window.currentState = state)}
  />,
)
