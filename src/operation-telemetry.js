import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { governanceOperations } from './operation-contract.js'

export function openOperationCounters(stateDir) {
  const db = new DatabaseSync(join(stateDir, 'operation-counters.sqlite'))
  db.exec(`CREATE TABLE IF NOT EXISTS operation_daily (
    day TEXT NOT NULL, operation TEXT NOT NULL, surface TEXT NOT NULL, outcome TEXT NOT NULL,
    count INTEGER NOT NULL, PRIMARY KEY(day,operation,surface,outcome)
  ) STRICT`)
  const increment = db.prepare(`INSERT INTO operation_daily VALUES (?,?,?,?,1)
    ON CONFLICT(day,operation,surface,outcome) DO UPDATE SET count=count+1`)
  const prune = db.prepare("DELETE FROM operation_daily WHERE day < date(?, '-29 days')")
  let day
  let reportedFailure = false
  return (res, operation, surface) => {
    if (!governanceOperations.has(operation) || !['local-http', 'scoped-http'].includes(surface)) {
      return
    }
    res.once('finish', () => {
      try {
        const today = new Date().toISOString().slice(0, 10)
        if (today !== day) {
          prune.run(today)
          day = today
        }
        const status = res.statusCode
        const outcome =
          status < 400
            ? 'ok'
            : status === 400 || status === 422
              ? 'invalid'
              : status === 401 || status === 403
                ? 'denied'
                : status === 404
                  ? 'missing'
                  : status === 409
                    ? 'conflict'
                    : status === 429
                      ? 'limited'
                      : 'other'
        increment.run(today, operation, surface, outcome)
      } catch {
        if (!reportedFailure) {
          reportedFailure = true
          console.error('Workspace operation counters unavailable')
        }
      }
    })
  }
}
