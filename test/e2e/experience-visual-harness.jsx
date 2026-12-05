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
    ...Object.entries(presentationWrapperSchemas).map(([name, props]) =>
      defineComponent({
        name,
        props,
        component: (input) => {
          const Component = experienceComponents[name]
          return (
            <Component
              {...input}
              statementId={name === 'Playback' ? 'playback' : input.statementId}
            />
          )
        },
      }),
    ),
  ],
})
const program = `root = Col([date, progress, pendingProgress, steps, playback])
$position = 0
date = DateStamp("2026-12-04", "观察日期", "计划 · 尚未核实")
progress = Progress(3, 8, "已记录")
pendingProgress = Progress(null, 8, "未知进度")
steps = StatusSteps([{id:"a",label:"第一步",status:"complete",detail:"用户记录的状态"},{id:"b",label:"当前步骤",status:"current",detail:"此标记不代表事实已核实"},{id:"c",label:"等待输入",status:"pending"},{id:"d",label:"需要解决",status:"blocked"},{id:"e",label:"暂时跳过",status:"skipped"}], "flow")
playback = Playback($position, 0, 10, 1, "演示位置", 200)`
window.currentState = { $position: 0 }
window.updates = 0
window.rejectChanges = false
const root = createRoot(document.getElementById('root'))
window.unmount = () => root.unmount()
root.render(
  <div className="experience-document">
    <ExperienceHost.Provider value={{ checkChange: () => !window.rejectChanges }}>
      <ThemeProvider mode={matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'}>
        <Renderer
          response={program}
          library={library}
          initialState={{ $position: 0 }}
          onStateUpdate={(state) => {
            window.currentState = state
            window.updates++
          }}
          isStreaming={false}
        />
      </ThemeProvider>
    </ExperienceHost.Provider>
  </div>,
)
