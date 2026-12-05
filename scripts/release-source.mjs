import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

const paths = [
  '.dockerignore',
  '.editorconfig',
  '.git-blame-ignore-revs',
  '.github',
  '.gitignore',
  '.prettierignore',
  '.prettierrc.json',
  'AGENTS.md',
  'CONTRIBUTING.md',
  'Dockerfile',
  'LICENSE',
  'README.md',
  'README.zh-CN.md',
  'SECURITY.md',
  'Start-Workpane.command',
  'compose.yaml',
  'config',
  'docs',
  'eslint.config.mjs',
  'index.html',
  'package-lock.json',
  'package.json',
  'public',
  'scripts',
  'src',
  'test',
  'tsconfig.json',
  'vite.config.js',
  'web',
]
const [file, reference = 'HEAD'] = process.argv.slice(2)
if (!file || !file.endsWith('.zip')) {
  throw new Error('Usage: node scripts/release-source.mjs <output.zip> [ref]')
}
const target = resolve(file)
const commit = execFileSync(
  'git',
  ['rev-parse', '--verify', '--end-of-options', reference + '^{commit}'],
  { encoding: 'utf8' },
).trim()
const entries = execFileSync('git', ['ls-tree', '-r', '-z', commit, '--', ...paths], {
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean)
const forbiddenDirectory =
  /(?:^|\/)(?:\.git|node_modules|dist|data|backups|playwright-report|test-results)(?:\/|$)/i
const forbiddenFile =
  /^(?:\.env(?:\.|$)|workpane\.env$|operator-token(?:[.-]|$))|\.local\.env$|\.(?:sqlite[\w-]*|db(?:-wal|-shm)?|pem|key|p12|log|zip|tgz)$/i
for (const entry of entries) {
  const [metadata, path] = entry.split('\t')
  if (
    !metadata.startsWith('100') ||
    forbiddenDirectory.test(path) ||
    forbiddenFile.test(basename(path))
  ) {
    throw new Error('Unexpected release path: ' + path)
  }
}
execFileSync('git', [
  'archive',
  '--format=zip',
  '--prefix=workpane-public/',
  '--output=' + target,
  commit,
  '--',
  ...paths,
])
const hash = createHash('sha256').update(readFileSync(target)).digest('hex')
console.log(commit + ' · ' + entries.length + ' files\n' + hash + '  ' + basename(target))
