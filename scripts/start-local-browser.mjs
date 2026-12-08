import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { validatedLocalUrl } from '../src/local-origin.js'

async function checkPort(url) {
  const socket = createServer()
  try {
    const listening = once(socket, 'listening')
    socket.listen({ host: url.hostname, port: Number(url.port), exclusive: true })
    await listening
  } catch (error) {
    if (error.code === 'EADDRINUSE') {
      throw new Error(
        url.origin +
          ' is in use. Stop the other service or set WORKPANE_LOCAL_ORIGIN to an unused port.',
      )
    }
    if (error.code === 'EPERM' || error.code === 'EACCES') {
      throw new Error(
        'Cannot listen on ' +
          url.origin +
          '. Run the launcher in a regular Terminal with local networking available.',
      )
    }
    throw error
  }
  await new Promise((resolve, reject) =>
    socket.close((error) => (error ? reject(error) : resolve())),
  )
}

async function startBrowser() {
  const url = validatedLocalUrl(process.env)
  await checkPort(url)
  for (const args of [['ci'], ['run', 'build']]) {
    const result = spawnSync('npm', args, { stdio: 'inherit' })
    if (result.error) {
      throw new Error('Could not run npm. Check that npm is installed alongside Node.js.', {
        cause: result.error,
      })
    }
    if (result.status !== 0) {
      throw new Error('npm ' + args.join(' ') + ' failed. See the output above.')
    }
  }

  // Use readiness from this child before probing its HTTP endpoint.
  const child = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'scripts/local-install.mjs', 'server'],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, WORKPANE_PUSH_DISABLED: process.env.WORKPANE_PUSH_DISABLED ?? 'true' },
    },
  )
  let stopping = false
  let listening = false
  let lineBuffer = ''
  const stop = () => {
    stopping = true
    child.kill()
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  const closed = once(child, 'close')
  // An exec failure is reported when readiness checks finish.
  closed.catch(() => {})
  child.stdout.on('data', (chunk) => {
    process.stdout.write(chunk)
    if (listening) {
      return
    }
    const lines = (lineBuffer + chunk).split('\n')
    lineBuffer = lines.pop()
    listening = lines.some((line) => line.startsWith('Workpane ready'))
  })
  try {
    const deadline = Date.now() + 30_000
    while (!stopping && Date.now() < deadline) {
      await delay(200)
      if (child.exitCode !== null || child.signalCode || stopping) {
        break
      }
      if (!listening) {
        continue
      }
      const response = await fetch(new URL('/api/version', url), {
        signal: AbortSignal.timeout(1000),
      }).catch(() => null)
      if (!response?.ok) {
        continue
      }
      await response.body.cancel()
      if (stopping) {
        break
      }
      console.log('Open ' + url.origin + ' in your browser. Press Control-C to stop.')
      if (process.platform === 'darwin') {
        const open = spawnSync('/usr/bin/open', [url.origin], { stdio: 'ignore' })
        if (open.status !== 0) {
          console.error('Could not open the browser automatically.')
        }
      }
      const [code, signal] = await closed
      if (!stopping && (code !== 0 || signal)) {
        throw new Error('Workpane stopped unexpectedly.')
      }
      return
    }
    if (!stopping) {
      throw new Error('Workpane did not become ready. See the server output above.')
    }
    await closed
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    child.kill()
  }
}

startBrowser().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
