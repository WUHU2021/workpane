import { version } from '../../package.json'
import { createDemoData } from './sample-data/index.js'
import { createTaskRoutes } from './task-api.js'
import { createWorkspaceRoutes } from './workspace-api.js'

const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
const unavailable = () => json({ error: 'This action is unavailable in the demo.' }, 404)
const respond = (value) => (value == null ? unavailable() : json(value))
const run = (routes, key, input) => (Object.hasOwn(routes, key) ? routes[key](input) : null)

function workspaceRead(workspace, route, parts, query) {
  const [type, id, view] = parts
  if (type === 'workspaces' && id) {
    return workspace.findWorkspace(id)
  }
  if (type === 'content' && id) {
    return workspace.contentRead(id, view)
  }
  return run(route, parts.join('/'), query)
}

function workspaceWrite(workspace, parts, input) {
  if (parts[0] === 'organization') {
    return workspace.organize(parts[1], input)
  }
  return run(workspace.writes, parts.join('/'), input)
}

function dispatch({ workspace, read, tasks }, { write, parts, input }) {
  if (parts[0] === 'browser') {
    return run(write ? tasks.writes : tasks.reads, parts.slice(1).join('/'), input)
  }
  return write
    ? workspaceWrite(workspace, parts, input)
    : workspaceRead(workspace, read, parts, input)
}

export function createDemoRequest(locale) {
  const data = createDemoData(locale)
  const workspace = createWorkspaceRoutes(data)
  const tasks = createTaskRoutes(data)
  const read = {
    ...workspace.reads,
    version: () => ({ version, tasks: true }),
    'file-browser': () => ({ available: true }),
    dictation: () => ({ available: false }),
    'examples/object-comparison': workspace.example,
  }
  return async (path, options = {}) => {
    options.signal?.throwIfAborted()
    const url = new URL(path, location.origin)
    if (url.origin !== location.origin) {
      return unavailable()
    }
    const [kind, ...parts] = url.pathname.split('/').slice(1).map(decodeURIComponent)
    if (kind === 'files' && parts[0] === '_entry') {
      return respond(workspace.fileEntry(parts.slice(1)))
    }
    if (kind !== 'api') {
      return unavailable()
    }
    const write = options.method === 'POST'
    const input = write ? JSON.parse(options.body ?? '{}') : url.searchParams
    return respond(dispatch({ workspace, read, tasks }, { write, parts, input }))
  }
}
