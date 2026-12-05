import React from 'react'
import { createRoot } from 'react-dom/client'
import { Renderer } from '@openuidev/react-lang'
import { createLibrary, defineComponent } from '@openuidev/lang-core'
import { library as upstream, ThemeProvider } from '@openuidev/intelligent-ui-library'
import { presentationWrapperSchemas } from '../../src/experience/presentation-catalog.js'
import { ExperienceHost, experienceComponents } from '../../web/experience-components.jsx'
import '../../web/style.css'
import '../../web/experience.css'
const library = createLibrary({
  root: 'Col',
  components: [
    upstream.components.Col,
    defineComponent({
      name: 'RecordField',
      props: presentationWrapperSchemas.RecordField,
      component: (input) => (
        <experienceComponents.RecordField
          {...input}
          statementId={input.statementId || input.props.field}
        />
      ),
    }),
  ],
})
const fields = {
  id: { type: 'string', nullable: false },
  amount: { type: 'number', nullable: true },
  title: { type: 'string', nullable: true },
  day: { type: 'date', nullable: true },
  category: { type: 'enum', values: ['alpha', 'beta'], nullable: true },
  active: { type: 'boolean', nullable: true },
}
const rows = [
  { id: 'a', amount: 12, title: '对象 A', day: '2026-12-04', category: 'alpha', active: null },
  { id: 'b', amount: 34, title: '对象 B', day: null, category: 'beta', active: false },
]
const program = `root = Col([amount, title, day, category, active, missing])
$rows = ${JSON.stringify(rows)}
amount = RecordField($rows, "a", "amount", "数量", "件")
title = RecordField($rows, "a", "title", "对象名称")
day = RecordField($rows, "a", "day", "日期")
category = RecordField($rows, "a", "category", "类别")
active = RecordField($rows, "a", "active", "是否启用")
missing = RecordField($rows, "missing", "absent", "不存在的对象")`
window.currentState = { $rows: rows }
window.invalid = {}
window.rejectChanges = false
const host = {
  stateSchema: {
    fields: [{ id: 'rows', type: 'array', items: { type: 'object', properties: fields } }],
  },
  setInvalid: (id, value) => {
    window.invalid[id] = value
  },
  checkChange: (target, next) => !window.rejectChanges && next[0].amount <= 100,
}
createRoot(document.getElementById('root')).render(
  <div className="experience-document">
    <ExperienceHost.Provider value={host}>
      <ThemeProvider mode={matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'}>
        <Renderer
          response={program}
          library={library}
          initialState={{ $rows: rows }}
          onStateUpdate={(state) => {
            window.currentState = state
          }}
          isStreaming={false}
          publishObservability={false}
        />
      </ThemeProvider>
    </ExperienceHost.Provider>
  </div>,
)
