import { readFile } from 'node:fs/promises'
import { relative } from 'node:path'
import { ESLint } from 'eslint'

const eslint = new ESLint()
const results = await eslint.lintFiles(['.'])
const baseline = JSON.parse(
  await readFile(new URL('../config/lint-warning-budget.json', import.meta.url), 'utf8'),
)
const counts = {}
const failures = []

for (const result of results) {
  const file = relative(process.cwd(), result.filePath).replaceAll('\\', '/')
  const seen = {}
  for (const { ruleId, severity, line, column, message } of result.messages) {
    const diagnostic = `${file}:${line}:${column} ${ruleId ?? 'parser'} ${message}`
    if (severity === 2) {
      failures.push(diagnostic)
      continue
    }
    counts[ruleId] = (counts[ruleId] ?? 0) + 1
    seen[ruleId] = (seen[ruleId] ?? 0) + 1
    if (seen[ruleId] > (baseline[file]?.[ruleId] ?? 0)) {
      failures.push(diagnostic)
    }
  }
}

const warnings = Object.entries(counts).sort(([left], [right]) => left.localeCompare(right))
for (const [rule, count] of warnings) {
  console.log(`${rule}: ${count}`)
}
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log('ESLint passed. All advisory warnings are within the reviewed file budgets.')
}
