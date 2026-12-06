import { cpSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const pdfResourceFolders = ['cmaps', 'standard_fonts', 'wasm', 'iccs']

export const pdfResources = {
  name: 'bundle-pdf-resources',
  apply: 'build',
  writeBundle(output) {
    const source = dirname(require.resolve('pdfjs-dist/package.json'))
    const target = join(output.dir, 'static', 'pdfjs')
    mkdirSync(target, { recursive: true })
    for (const folder of pdfResourceFolders) {
      cpSync(join(source, folder), join(target, folder), { recursive: true })
    }
  },
}
