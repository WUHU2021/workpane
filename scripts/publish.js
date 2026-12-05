import { localUrl } from '../src/config.js'
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { MAX_PACKAGE } from '../src/store.js'

const [workspaceId, kind, title, target, explicitEntry, contentId, expectedRevision] =
  process.argv.slice(2)
if (!target || !title) {
  console.error(
    'Usage: node scripts/publish.js <workspace-id> <kind> <title> <file-or-directory> [entry] [content-id expected-revision]',
  )
  process.exit(1)
}
const origin = localUrl(process.env).origin
const token = process.env.WORKPANE_TOKEN
if (!token) {
  throw new Error('Set WORKPANE_TOKEN')
}
const requested = resolve(target)
if (realpathSync(requested) !== requested) {
  throw new Error('Choose a direct file or directory path without symlinks')
}
const directory = lstatSync(requested).isDirectory()
if (directory && !explicitEntry) {
  throw new Error('Specify the entry file when publishing a directory')
}
const files = []
let size = 0
function walk(root, path) {
  const stat = lstatSync(path)
  if (stat.isDirectory()) {
    for (const name of readdirSync(path)) {
      walk(root, join(path, name))
    }
  } else {
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error('Resource paths must be regular files')
    }
    size += stat.size
    if (size > MAX_PACKAGE || files.length >= 150) {
      throw new Error('Package exceeds allowed capacity')
    }
    files.push({
      path: relative(root, path) || basename(path),
      encoding: 'base64',
      data: readFileSync(path).toString('base64'),
    })
  }
}
walk(requested, requested)
const response = await fetch(origin + '/api/content', {
  method: 'POST',
  headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
  body: JSON.stringify({
    workspaceId,
    kind,
    title,
    entry: explicitEntry || basename(requested),
    source: process.env.WORKPANE_SOURCE || '',
    files,
    contentId,
    expectedRevision,
  }),
})
const data = await response.json()
if (!response.ok) {
  throw new Error(data.error || 'Publishing failed')
}
console.log(JSON.stringify(data))
