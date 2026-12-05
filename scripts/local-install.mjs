import { randomBytes, randomUUID } from 'node:crypto'
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dataDirectory } from '../src/config.js'

process.umask(0o077)
const directory = dataDirectory(process.env)

// The first launch provisions one local operator secret. Later server and MCP
// processes use the same persistent file without printing its contents.
async function operatorToken() {
  if (process.env.WORKPANE_TOKEN) {
    return process.env.WORKPANE_TOKEN
  }
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const path = join(directory, 'operator-token')
  try {
    return (await readFile(path, 'utf8')).trim()
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
  }
  const staged = path + '.' + randomUUID()
  await writeFile(staged, randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 })
  try {
    await link(staged, path)
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw error
    }
  } finally {
    await unlink(staged)
  }
  return (await readFile(path, 'utf8')).trim()
}

const mode = process.argv[2]
if (!['server', 'mcp'].includes(mode)) {
  throw new Error('Use node scripts/local-install.mjs server|mcp')
}
process.env.WORKPANE_TOKEN = await operatorToken()
if (mode === 'server') {
  await import('../src/server.js')
} else {
  await import('../src/mcp.js')
}
