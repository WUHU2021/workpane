import { cp, lstat, mkdir, mkdtemp, readdir, rename, rm, rmdir } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { dirname, join, resolve, sep } from 'node:path'

const [action, input, output] = process.argv.slice(2)
if (!['backup', 'restore'].includes(action) || !input || !output) {
  throw new Error(
    'Usage: node scripts/data-backup.mjs backup|restore <stopped-data-directory> <new-destination>',
  )
}
process.umask(0o077)
const source = resolve(input)
const destination = resolve(output)
if (
  [source, destination].some((path) => path === sep) ||
  source === destination ||
  destination.startsWith(source + sep) ||
  source.startsWith(destination + sep)
) {
  throw new Error('Source and destination must be separate data directories.')
}

async function verify(root) {
  if (!(await lstat(root)).isDirectory()) {
    throw new Error('Expected a data directory.')
  }
  for (const name of ['workpane.sqlite', 'tasks.sqlite']) {
    const file = join(root, name)
    const record = await lstat(file).catch((error) => {
      if (error.code !== 'ENOENT') {
        throw error
      }
    })
    if (!record && name === 'tasks.sqlite') {
      continue
    }
    if (!record?.isFile()) {
      throw new Error('Missing or invalid database: ' + name)
    }
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      if (Object.values(db.prepare('PRAGMA quick_check').get())[0] !== 'ok') {
        throw new Error('Database did not pass integrity verification: ' + name)
      }
    } finally {
      db.close()
    }
  }
}

async function validateContents(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      await validateContents(join(dir, entry.name))
    } else if (!entry.isFile() && !entry.isSocket()) {
      throw new Error('The backup contains a non-regular entry.')
    }
  }
}

await validateContents(source)
await mkdir(dirname(destination), { recursive: true })
const staging = await mkdtemp(join(dirname(destination), '.workpane-backup-'))
try {
  const copied = join(staging, 'data')
  await cp(source, copied, {
    recursive: true,
    filter: async (file) => !(await lstat(file)).isSocket(),
  })
  await verify(copied)
  // Reserve the name exclusively before promoting the copy. Never overwrite existing data.
  await mkdir(destination, { mode: 0o700 })
  try {
    await rename(copied, destination)
  } catch (error) {
    await rmdir(destination)
    throw error
  }
} finally {
  await rm(staging, { force: true, recursive: true })
}
console.log(action + ' verified')
