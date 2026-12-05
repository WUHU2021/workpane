import { DatabaseSync } from 'node:sqlite'
import { join, resolve } from 'node:path'
import { dataDirectory } from '../src/config.js'

const target = process.argv[2]
if (!target) {
  throw new Error('Usage: node scripts/backup.js /path/to/new-workpane.sqlite')
}
process.umask(0o077)
const directory = dataDirectory(process.env)
const db = new DatabaseSync(join(directory, 'workpane.sqlite'), { readOnly: true })
try {
  db.exec('PRAGMA busy_timeout=5000')
  db.prepare('VACUUM INTO ?').run(resolve(target))
} finally {
  db.close()
}
console.log('Snapshot written to ' + resolve(target))
