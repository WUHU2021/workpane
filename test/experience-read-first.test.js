import test from 'node:test'
import assert from 'node:assert/strict'
import { library, RUNTIME, CATALOG, getAuthorPackage } from '../src/experience/catalog.js'
import { compileProgram } from '../src/experience/engine.js'
import { presentationWrapperSchemas } from '../src/experience/presentation-catalog.js'
test('read-first controls are discoverable with explicit persistence semantics', () => {
  assert.equal(RUNTIME, 'workpane-openui/1.2.1-wp7')
  assert.equal(CATALOG, 'workpane.experience-catalog/4')
  for (const name of ['FactRow', 'InlineEdit', 'ObjectPanel']) {
    assert(library.components[name])
  }
  const pkg = getAuthorPackage()
  assert(pkg.prompt.includes('Closing never saves or reverts'))
  assert.equal(
    presentationWrapperSchemas.FactRow.parse({ label: 'unknown', value: null }).value,
    null,
  )
  assert.equal(presentationWrapperSchemas.FactRow.parse({ label: 'zero', value: 0 }).value, 0)
  assert.equal(presentationWrapperSchemas.FactRow.parse({ label: 'empty', value: '' }).value, '')
  assert.equal(
    presentationWrapperSchemas.FactRow.safeParse({ label: 'bad', value: Infinity }).success,
    false,
  )
})
test('read-first summaries can compose fields without introducing a second state binding', () => {
  const stateSchema = {
    version: 1,
    fields: [
      {
        id: 'n',
        type: 'number',
        scope: 'workspace',
        nullable: true,
        initial: 2,
        meaning: 'editable amount',
      },
    ],
  }
  const source =
    'root = ObjectPanel("Object", "Date", "Unknown", [FactRow("Amount", $n)], "Inspect evidence", [InlineEdit("Amount", $n, [NullableField($n, "Amount")])])\n$n = 2'
  assert.deepEqual(compileProgram(source, { stateSchema }).diagnostics, [])
})

test('InlineEdit accepts an optional fifth object context without changing legacy arguments', () => {
  const schema = presentationWrapperSchemas.InlineEdit
  assert.equal(
    schema.parse({ title: '费用', value: 0, children: [], context: '对象甲' }).context,
    '对象甲',
  )
  assert.equal(
    schema.safeParse({ title: '费用', value: 0, children: [], context: { name: '对象甲' } })
      .success,
    false,
  )
  assert.deepEqual(
    compileProgram('root = InlineEdit("费用", 0, [], "USD", "对象甲")').diagnostics,
    [],
  )
  assert.deepEqual(compileProgram('root = InlineEdit("费用", 0, [], "USD")').diagnostics, [])
})
