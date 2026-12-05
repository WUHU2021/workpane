import { experienceCaptureRenderer } from '../../src/experience/capture-renderer.js'
import { referenceFixtures } from '../../docs/examples/experience-reference-fixtures.js'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const out = process.env.REFERENCE_CAPTURE_DIR || '/tmp/workpane-reference-captures'
mkdirSync(out, { recursive: true })
const renderer = experienceCaptureRenderer('dist')
const reports = []
const widths = (process.env.REFERENCE_WIDTHS || '320,390').split(',').map(Number)
const themes = (process.env.REFERENCE_THEMES || 'light,dark').split(',')
try {
  for (const width of widths) {
    for (const theme of themes) {
      for (const { id, artifact, actions } of referenceFixtures) {
        if (process.env.REFERENCE_CASE && !process.env.REFERENCE_CASE.split(',').includes(id)) {
          continue
        }
        const result = await renderer.render({
          document: { artifact, reference: {}, resources: [], tasks: {}, sourceHash: id },
          input: {
            width,
            height: 844,
            theme,
            palette: 'forest',
            locale: 'zh-CN',
            scrollY: 0,
            actions,
          },
        })
        assert.equal(result.diagnostics.blockedRequests, 0, id)
        assert.equal(result.diagnostics.calculationStatus, 'ready', id)
        for (const frame of result.captures) {
          assert.equal(frame.horizontalOverflow, false, id)
          writeFileSync(
            `${out}/${id}-${width}-${theme}-${frame.phase}.jpg`,
            Buffer.from(frame.data, 'base64'),
          )
        }
        reports.push({
          id,
          width,
          theme,
          build: result.build,
          applied: result.applied,
          diagnostics: result.diagnostics,
          frames: result.captures.map(({ data, ...frame }) => frame),
        })
        console.log(`${id} ${width} ${theme}: ${actions.length} actions; ready, no overflow`)
      }
    }
  }
} finally {
  await renderer.close()
  writeFileSync(`${out}/report.json`, JSON.stringify(reports, null, 2))
}
