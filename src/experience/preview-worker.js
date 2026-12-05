import { createServer } from 'node:http'
import { connect } from 'node:net'
import { chmod, lstat, unlink } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { once } from 'node:events'
import { experienceCaptureRenderer, CaptureFailure } from './capture-renderer.js'
const dist = process.env.WORKPANE_PREVIEW_DIST
const socket = process.env.WORKPANE_PREVIEW_SOCKET
const activated = process.env.LISTEN_PID === String(process.pid) && process.env.LISTEN_FDS === '1'
if (!dist || (!activated && (!socket || !isAbsolute(socket)))) {
  throw new Error('Specify a build directory and an isolated Unix preview socket.')
}
const renderer = experienceCaptureRenderer(dist)
const respond = (res, status, payload) => {
  if (!res.destroyed) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(payload))
  }
}
const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/render') {
    return respond(res, 404, { code: 'PREVIEW_ROUTE_UNKNOWN', error: 'Unknown route.' })
  }
  try {
    const chunks = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 8 * 1024 * 1024) {
        throw new CaptureFailure(
          400,
          'PREVIEW_INPUT_TOO_LARGE',
          'Authorized snapshot exceeds 8 MiB.',
        )
      }
      chunks.push(chunk)
    }
    respond(res, 200, await renderer.render(JSON.parse(Buffer.concat(chunks))))
  } catch (error) {
    respond(
      res,
      error instanceof CaptureFailure ? error.status : 503,
      error instanceof CaptureFailure
        ? { code: error.code, error: error.message, path: error.path, remedy: error.remedy }
        : { code: 'PREVIEW_RENDER_FAILED', error: 'Cannot render the authorized snapshot.' },
    )
  }
})
if (!activated) {
  try {
    const entry = await lstat(socket)
    if (!entry.isSocket()) {
      throw new Error('Preview socket path is occupied by a file.')
    }
    const existing = connect(socket)
    try {
      await once(existing, 'connect')
      throw new Error('A preview worker is already listening.')
    } catch (error) {
      if (error.code !== 'ECONNREFUSED') {
        throw error
      }
      await unlink(socket)
    } finally {
      existing.destroy()
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
  }
  process.umask(0o077)
}
server.listen(activated ? { fd: 3 } : socket)
await once(server, 'listening')
if (!activated) {
  await chmod(socket, 0o600)
}
async function stop() {
  server.close()
  await renderer.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
