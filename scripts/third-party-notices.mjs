import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const target = resolve(process.argv[2] || 'dist/static/third-party')
const graph = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const noticeName = /^(?:licen[cs]e|notice|copying|copyright)(?:[._-]|$)/i
const section = [
  'Workpane third-party notices',
  'Package sources are available at the exact npm archive URLs listed below.',
  'Each package retains its own copyright and license. See the corresponding README or source header where a package does not ship a separate license file.',
]
const manifest = []

for (const [location, lock] of Object.entries(graph).sort(([a], [b]) => a.localeCompare(b))) {
  if (!location.startsWith('node_modules/') || !existsSync(join(location, 'package.json'))) {
    continue
  }
  const info = JSON.parse(readFileSync(join(location, 'package.json'), 'utf8'))
  const paths = readdirSync(location, { withFileTypes: true })
    .filter((entry) => entry.isFile() && noticeName.test(entry.name))
    .map((entry) => entry.name)
  if (info.name === 'pdfjs-dist') {
    for (const folder of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) {
      for (const entry of readdirSync(join(location, folder), { withFileTypes: true })) {
        if (entry.isFile() && noticeName.test(entry.name)) {
          paths.push(join(folder, entry.name))
        }
      }
    }
  }
  const license =
    typeof info.license === 'string'
      ? info.license
      : info.license?.type || info.licenses?.map((value) => value.type).join(' OR ') || lock.license
  if (!license) {
    throw new Error('Missing license declaration for ' + info.name + '@' + info.version)
  }
  manifest.push({
    name: info.name,
    version: info.version,
    license,
    integrity: lock.integrity,
    sourceArchive: lock.resolved,
    noticeFiles: paths.sort(),
  })
  section.push(`\n${info.name}@${info.version} — ${license}\n${lock.resolved}`)
  for (const file of paths) {
    section.push('\n' + file + '\n' + readFileSync(join(location, file), 'utf8').trimEnd())
  }
  if (info.name === 'format' && info.version === '0.2.2') {
    const mit = readFileSync('LICENSE', 'utf8').replace(
      /^Copyright .+$/m,
      'Copyright 2010–2013 Sami Samhuri',
    )
    section.push('\n' + mit.trimEnd())
  } else if (!paths.length) {
    section.push(
      'No separate notice file in this package. See the declared license and the project source listed above.',
    )
  }
}
const includedPackages = new Set(manifest.map(({ name }) => name))
for (const packageName of [
  'pdfjs-dist',
  'katex',
  '@jitl/quickjs-wasmfile-release-sync',
  '@openuidev/lang-core',
]) {
  if (!includedPackages.has(packageName)) {
    throw new Error('Distribution notice inventory is incomplete: ' + packageName)
  }
}
mkdirSync(target, { recursive: true })
writeFileSync(join(target, 'WORKPANE-LICENSE.txt'), readFileSync('LICENSE'))
writeFileSync(join(target, 'NOTICES.txt'), section.join('\n') + '\n')
writeFileSync(join(target, 'packages.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('Wrote notices for ' + manifest.length + ' installed packages')
