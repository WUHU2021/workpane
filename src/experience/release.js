import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { version } from '../about.js'
import { RUNTIME, CATALOG, FORMAT } from './catalog.js'
import { POLICY } from './policy.js'
const digest = (names) =>
  createHash('sha256')
    .update(names.map((name) => readFileSync(new URL(name, import.meta.url), 'utf8')).join('\n'))
    .digest('hex')
export const experienceRelease = Object.freeze({
  version,
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  policy: POLICY,
  authorContractHash: digest([
    'catalog.js',
    'layout-spacing.js',
    'presentation-catalog.js',
    'calculation-contract.js',
    'contracts.js',
    'author.js',
    'author-patterns.js',
    'author-task-pattern.js',
    'state-schema.js',
    'capture-contract.js',
    'policy.js',
  ]),
  engineHash: digest([
    'engine.js',
    'engine-worker.js',
    'calculation-core.js',
    'calculation-contract.js',
    'calculation-input.js',
    'state-schema.js',
    'calculation-materialize.js',
  ]),
})
