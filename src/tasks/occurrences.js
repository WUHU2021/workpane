import { randomUUID } from 'node:crypto'
import { transaction } from '../organization.js'
import { nextOccurrence } from './recurrence.js'
import { pushLevels } from './push.js'

// The legacy version column remains the per-reminder occurrence sequence. A generation
// identifies the scheduling rule revision even across multiple sends or a single skip.
export function migrateOccurrences(db) {
  const column = (table, name) =>
    db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(table, name)
  transaction(db, () => {
    for (const table of ['reminder', 'occurrence']) {
      if (column(table, 'generation')) {
        continue
      }
      db.exec('ALTER TABLE ' + table + ' ADD COLUMN generation INTEGER')
      // Do not emit a new change-feed event for old reminder rows during migration.
      if (table === 'reminder') {
        db.exec('DROP TRIGGER IF EXISTS wp_event_reminder_update')
      }
      db.exec('UPDATE ' + table + ' SET generation=version')
    }
    db.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS occurrence_rule_slot ON occurrence(reminderId,generation,scheduledAt)',
    )
  })
}

export function scheduleAfter(db, reminder, schedule, cutoff) {
  const scheduledAt = nextOccurrence(schedule, cutoff)
  if (scheduledAt === null) {
    return null
  }
  const id = randomUUID()
  const sequence =
    db.prepare('SELECT max(version) AS seq FROM occurrence WHERE reminderId=?').get(reminder.id)
      .seq ?? 0
  const expiresAt = scheduledAt + pushLevels[schedule.level].lifetime
  db.prepare(
    `INSERT INTO occurrence (id,reminderId,version,scheduledAt,expiresAt,state,startedAt,generation)
    VALUES (?,?,?,?,?,'scheduled',NULL,?)`,
  ).run(id, reminder.id, sequence + 1, scheduledAt, expiresAt, reminder.generation)
  return { id, scheduledAt, expiresAt }
}
