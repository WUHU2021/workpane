import { workspaceAgentApi } from './agent-workspace.js'
import { standardsService } from './standards.js'
import { createServer } from 'node:http'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import { z, ZodError } from 'zod'
import { openStore, Problem } from './store.js'
import { createSessions } from './collaboration.js'
import { version } from './about.js'
import { copyBody, readSource } from './content-text.js'
import { serverConfig } from './config.js'
import {
  createTranscriber,
  dictationTypes,
  maxDictationBytes,
  maxDictationSeconds,
} from './dictation.js'
import { createFileBrowser } from './file-browser.js'
import { listWorkspacesInput } from './organization-input.js'
import { assetIdentifier, embeddedAssetIds } from './asset-embeds.js'
import {
  assetGetInput,
  fileAssets,
  localAssetImportAvailable,
  maxUploadBytes,
  uploadMetadata,
} from './file-assets.js'

import {
  nativeExperienceOperations,
  operationContract,
  operationError,
} from './operation-contract.js'
import { openOperationCounters } from './operation-telemetry.js'
import { experienceCaptureInput } from './experience/capture-contract.js'
import { renderExperiencePreview } from './experience/capture.js'
import {
  patterns as experiencePatterns,
  quoteComparisonArtifact,
} from './experience/author-patterns.js'
import { digest as experienceDigest } from './experience/policy.js'
import { experienceHost } from './experience/host.js'
import { experienceSchemas } from './experience/contracts.js'
import { artifactSchema } from './experience/catalog.js'
import { experienceAuthor, authorSchemas } from './experience/author.js'
import { previewProof } from './experience/preview-proof.js'
import { experienceRelease } from './experience/release.js'
import { openTaskStore } from './tasks/store.js'
import { taskBrowserRoutes } from './tasks/browser.js'

process.umask(0o077)
const config = serverConfig()
const {
  localOrigin,
  webOrigin,
  webHost,
  webPort,
  webUser,
  webPassword,
  token,
  stateDir,
  dictationCommand,
} = config
const transcribe = createTranscriber(dictationCommand)
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const shell = readFileSync(join(dist, 'index.html'))
const frontendBuild = createHash('sha256').update(shell).digest('hex')
const store = openStore(stateDir)
const assets = await fileAssets(store, stateDir, config.assetImportRoots, config.assetQuotaBytes)
const tasks = config.tasksDisabled
  ? null
  : openTaskStore(stateDir, {
      webHiddenWorkspaces: config.webHiddenWorkspaces,
      workspace: (id) => store.getWorkspace(id, 0),
      validateReference(ref) {
        if (ref.kind === 'external') {
          const url = new URL(ref.url)
          if (url.username || url.password) {
            throw new Problem(400, '外部引用不能包含凭据。')
          }
        } else if (ref.kind === 'content' || ref.kind === 'asset') {
          if (ref.kind === 'asset') {
            return assets.lookup(ref.workspaceId, ref.contentId, ref.revisionId)
          }
          const item = store.getContent(ref.contentId, ref.revisionId)
          if (item.workspaceId !== ref.workspaceId || item.status === 'trashed') {
            throw new Problem(404, '引用内容不可用。')
          }
        }
      },
    })
store.experience.setTaskResolver((workspace, id, owner) => {
  try {
    return Boolean(tasks?.taskDetails({ id: owner, workspace, verified: true }, id).task)
  } catch {
    return false
  }
})
const experienceUi = experienceHost(store, tasks, assets, Problem)
const experienceProof = previewProof(stateDir, Problem, frontendBuild)
const taskUi =
  tasks &&
  taskBrowserRoutes(tasks, {
    canonicalOrigin: webOrigin ?? localOrigin,
    pushDisabled: config.pushDisabled,
    subject: config.pushSubject,
    workspaces(query) {
      const cursor = Math.min(100_000, Math.max(0, Number.parseInt(query.offset || '0', 10) || 0))
      const rows = store.listWorkspaces(
        (query.q || '').slice(0, 180),
        41,
        cursor,
        'all',
        null,
        config.webHiddenWorkspaces,
      )
      return {
        items: rows.slice(0, 40).map(({ id, title, status }) => ({ id, title, status })),
        hasMore: rows.length > 40,
      }
    },
  })
const sessions = createSessions(store, Problem)
const previewSocket = process.env.WORKPANE_PREVIEW_SOCKET
const collaborationApi = workspaceAgentApi(
  store,
  tasks,
  assets,
  process.env.WORKPANE_WORKSPACE_GRANTS_JSON,
)
const captureCommand = z.object({ workspaceId: z.uuid(), input: experienceCaptureInput }).strict()
const trackOperation = openOperationCounters(stateDir)
const readGuide = standardsService(join(stateDir, 'standards-revisions'))
const signingKey = randomBytes(32)
const files = await createFileBrowser(config, signingKey)
// A bounded observer of rejected browser authentication attempts. Trusted proxy
// headers aren't an identity source. Valid credentials remain usable after throttling.
const webAuthFailures = new Map()
function allowWebAuthFailure(peer, now = Date.now()) {
  for (const [address, window] of webAuthFailures) {
    if (window.until <= now) {
      webAuthFailures.delete(address)
    }
  }
  const current = webAuthFailures.get(peer)
  if (current) {
    return ++current.attempts <= 12
  }
  if (webAuthFailures.size >= 256) {
    return false
  }
  webAuthFailures.set(peer, { until: now + 60_000, attempts: 1 })
  return true
}
const appCsp =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; media-src 'self'; frame-src 'self'; worker-src 'self'; manifest-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"

async function captureExperience(command, owner, principal, revalidate = () => {}) {
  const { target } = command.input
  function snapshot() {
    revalidate()
    store.requireWorkspaceOwner(command.workspaceId, owner)
    if (target.kind === 'example') {
      const artifact = artifactSchema.parse(
        target.example === 'object-comparison' && command.input.locale === 'en-US'
          ? quoteComparisonArtifact('en-US')
          : experiencePatterns[target.example].artifact,
      )
      return {
        artifact,
        savedState: {},
        sourceHash: experienceDigest(artifact),
        example: target.example,
      }
    }
    if (target.kind === 'draft') {
      const preview = store.experience.preview(
        command.workspaceId,
        principal,
        target.draftId,
        target.draftVersion,
      )
      const d = store.experience.route(command.workspaceId, principal, 'experience-read', {
        draftId: target.draftId,
      })
      const savedState = {}
      if (d.base) {
        for (const scope of ['workspace', 'personal']) {
          Object.assign(
            savedState,
            store.experience.route(
              command.workspaceId,
              principal,
              'experience-state-read',
              { ...d.base, scope },
              { stateOwner: owner },
            ).values,
          )
        }
      }
      return { ...preview, savedState }
    }
    const d = store.experience.document(command.workspaceId, target)
    const reference = {
      workspaceId: command.workspaceId,
      contentId: d.content.id,
      revisionId: d.content.revisionId,
    }
    const savedState = {}
    for (const scope of ['workspace', 'personal']) {
      Object.assign(
        savedState,
        store.experience.route(
          command.workspaceId,
          principal,
          'experience-state-read',
          { contentId: d.content.id, revisionId: d.content.revisionId, scope },
          { stateOwner: owner },
        ).values,
      )
    }
    return { artifact: d.artifact, reference, savedState, sourceHash: d.review.sourceHash }
  }
  const document = snapshot()
  // Library Task examples use only bundled synthetic snapshots. This
  // branch is unavailable to draft/published artifacts; those still go
  // through ordinary owner/Workspace resource checks below. No Task is
  // created and the isolated renderer cannot dispatch a real action.
  const fixture = target.kind === 'example' ? experiencePatterns[target.example].previewTasks : null
  const resolved = fixture
    ? { resources: [], tasks: fixture }
    : experienceUi.resolved(document.artifact, command.workspaceId, owner)
  document.resources = resolved.resources
  document.tasks = resolved.tasks
  const resources = []
  let total = 0
  for (const asset of resolved.resources) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(asset.mimeType)) {
      continue
    }
    total += asset.sizeBytes
    if (resources.length >= 12 || total > 4 * 1024 * 1024) {
      throw Object.assign(
        new Problem(413, 'Preview images exceed the authorized 4 MiB resource budget.'),
        { operationCode: 'PREVIEW_RESOURCE_BUDGET' },
      )
    }
    if (!/^[a-f0-9]{64}$/.test(asset.sha256)) {
      throw new Problem(500, 'Invalid stored asset hash.')
    }
    const bytes = readFileSync(join(stateDir, 'file-assets', 'blobs', asset.sha256))
    resources.push({ path: asset.url, mimeType: asset.mimeType, data: bytes.toString('base64') })
  }
  const result = await renderExperiencePreview(
    previewSocket,
    { document, input: command.input, resources },
    Problem,
  )
  snapshot()
  if (result.build !== frontendBuild) {
    throw Object.assign(
      new Problem(503, 'Preview and application builds differ; retry after deployment completes.'),
      { operationCode: 'PREVIEW_BUILD_MISMATCH' },
    )
  }
  // A library illustration is not evidence that the author's own draft
  // has been inspected, even when its bytes are copied unchanged.
  if (target.kind === 'draft') {
    experienceProof.record(command.workspaceId, principal, target.draftId, result)
  }
  return {
    target,
    purpose: target.kind === 'example' ? 'library-example' : 'authored-content',
    theme: command.input.theme,
    palette: command.input.palette,
    locale: command.input.locale,
    renderer: 'chromium',
    ...result,
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}
function headers(res, csp = appCsp) {
  res.setHeader('Content-Security-Policy', csp)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-DNS-Prefetch-Control', 'off')
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  )
  res.setHeader('Cache-Control', 'no-store')
}
function json(res, body, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}
async function readBytes(req, limit) {
  if (Number(req.headers['content-length']) > limit) {
    throw new Problem(413, 'Request too large')
  }
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) {
      req.resume()
      throw new Problem(413, 'Request too large')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function body(req, limit = 34 * 1024 * 1024) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new Problem(415, 'Expected JSON')
  }
  const bytes = await readBytes(req, limit)
  try {
    return JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new Problem(400, 'Invalid JSON')
  }
}
function shareLink(content) {
  return '/w/' + content.workspaceId + '?content=' + content.id + '&revision=' + content.revisionId
}
function sendAsset(req, res, asset) {
  const { type, bytes, hash } = asset
  res.setHeader('Content-Type', type)
  res.setHeader('ETag', `"${hash}"`)
  res.setHeader('Accept-Ranges', 'bytes')
  let start = 0
  let end = bytes.length - 1
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    const suffix = range?.[1] === '' ? Number(range[2]) : null
    if (range) {
      start = suffix === null ? Number(range[1]) : Math.max(0, bytes.length - suffix)
      end = suffix !== null || range[2] === '' ? end : Math.min(end, Number(range[2]))
    }
    if (!range || start > end || start < 0) {
      res.writeHead(416, { 'Content-Range': `bytes */${bytes.length}` })
      return res.end()
    }
    res.statusCode = 206
    res.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`)
  }
  res.setHeader('Content-Length', Math.max(0, end - start + 1))
  res.end(req.method === 'HEAD' ? undefined : bytes.subarray(start, end + 1))
}
function markdown(bytes, origin) {
  const markup = marked.parse(bytes.toString('utf8'), {
    renderer: (() => {
      const renderer = new marked.Renderer()
      const image = renderer.image.bind(renderer)
      renderer.image = (token) => {
        const id =
          token.href.startsWith('workpane-asset:') && token.href.slice('workpane-asset:'.length)
        return id && assetIdentifier.test(id)
          ? '<span class="document-asset" data-wp-asset="' + id + '"></span>'
          : image(token)
      }
      return renderer
    })(),
  })
  return sanitizeHtml(markup, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'del'],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      code: ['class'],
      span: ['class', 'data-wp-asset'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attributes) => {
        let internal = false
        try {
          const url = new URL(attributes.href, origin)
          internal =
            url.origin === origin.origin &&
            /^\/w\/[0-9a-f-]{36}\/?$/.test(url.pathname) &&
            !url.hash &&
            /^(?:\?content=[0-9a-f-]{36}(?:&revision=[0-9a-f-]{36})?)?$/.test(url.search)
        } catch {
          /* Keep invalid URLs subject to the sanitizer. */
        }
        const { target, ...attribs } = attributes
        if (!internal || target === '_blank') {
          Object.assign(attribs, { target: '_blank', rel: 'noopener noreferrer' })
        }
        return { tagName, attribs }
      },
    },
  })
}
function embedMetadata(markup, workspaceId) {
  return embeddedAssetIds(markup).map((id) => {
    try {
      const { filename, kind, revisionId, status, link, sizeBytes } = assets.lookup(workspaceId, id)
      if (status === 'trashed') {
        return { id }
      }
      return {
        id,
        filename,
        kind,
        link,
        sizeBytes,
        url: '/api/assets/' + workspaceId + '/' + id + '/' + revisionId,
      }
    } catch (error) {
      if (error instanceof Problem && error.status === 404) {
        return { id }
      }
      throw error
    }
  })
}
function offset(url) {
  const value = url.searchParams.get('offset') ?? '0'
  if (!/^\d{1,8}$/.test(value)) {
    throw new Problem(400, 'Invalid offset')
  }
  return Number(value)
}
const id = '[a-f0-9-]{36}'
const workspaceRoute = new RegExp('^/api/workspaces/(' + id + ')$')
const contentRoute = new RegExp('^/api/content/(' + id + ')(?:/(revisions|copy|source))?$')
const assetRoute = new RegExp('^/api/assets/(' + id + ')/(' + id + ')/(' + id + ')$')
const mediaRoute = new RegExp('^/media/(' + id + ')/(' + id + ')$')
const shellRoute = new RegExp('^/w/(' + id + ')/?$')

async function route(req, res, remote) {
  headers(res)
  const origin = remote ? webOrigin : localOrigin
  if (req.headers.host !== origin.host) {
    throw new Problem(403, 'Unexpected host')
  }
  if (remote) {
    const expected = 'Basic ' + Buffer.from(webUser + ':' + webPassword, 'utf8').toString('base64')
    if (!safeEqual(req.headers.authorization || '', expected)) {
      if (req.headers.authorization && !allowWebAuthFailure(req.socket.remoteAddress)) {
        res.setHeader('Retry-After', '60')
        return json(res, { error: 'Too many failed browser authentication attempts' }, 429)
      }
      res.setHeader('WWW-Authenticate', 'Basic realm="Workpane", charset="UTF-8"')
      return json(res, { error: 'Workpane browser authentication required' }, 401)
    }
    // Only this ingress consumes the browser credential. Domain handlers still
    // distinguish same-origin browser requests from local MCP Bearer requests.
    delete req.headers.authorization
  }
  const identity = 'loopback'
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) {
    throw new Problem(400, 'Invalid request path')
  }
  const url = new URL(req.url, origin)
  if (url.origin !== origin.origin) {
    throw new Problem(400, 'Invalid request origin')
  }
  const { pathname } = url
  const read = req.method === 'GET' || req.method === 'HEAD'
  let match
  const bearer = !remote && safeEqual(req.headers.authorization || '', `Bearer ${token}`)
  const scopedAgent = remote ? null : collaborationApi.grant(req.headers.authorization)
  if (pathname === '/api/v1/guide') {
    if (read || !scopedAgent) {
      throw new Problem(403, 'Scoped workspace agent credential required')
    }
    return json(res, readGuide(await body(req, 4096)))
  }
  if (!pathname.startsWith('/api/v1/workspace/') && scopedAgent) {
    throw new Problem(
      403,
      'Scoped credentials are only accepted by the workspace collaboration API',
    )
  }
  // Opaque frames cannot read these responses or load them as scripts.
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  if (pathname === '/files' || pathname.startsWith('/files/')) {
    if (!files) {
      throw new Problem(404, '这个 Workpane 实例尚未配置文件浏览器。')
    }
    return files.route(req, res, { url, origin, identity, remote, shell, json })
  }
  if (pathname === '/api/file-browser' && read) {
    return json(res, { available: Boolean(files) && (!remote || config.fileBrowserOnWeb) })
  }
  if (!read && req.method !== 'POST') {
    throw new Problem(405, 'Method not supported')
  }
  if (taskUi && pathname.startsWith('/api/browser/')) {
    return json(res, await taskUi.route(req, { url, origin, identity, remote, read, body }))
  }
  if (
    !read &&
    !bearer &&
    !pathname.startsWith('/api/v1/workspace/') &&
    (req.headers.origin !== origin.origin || req.headers['sec-fetch-site'] !== 'same-origin')
  ) {
    throw new Problem(403, 'Same-origin request or local API token required')
  }
  if (pathname.startsWith('/api/experience/')) {
    if (read) {
      throw new Problem(405, 'Use POST for Experience operations.')
    }
    res.workpaneOperation = true
    const owner = identity
    const payload = await body(req, 1048576)
    const { workspaceId, ...input } = payload
    store.requireWorkspaceOwner(workspaceId, owner)
    const operation = pathname.slice('/api/experience/'.length)
    if (operation === 'context') {
      return json(res, experienceUi.context(payload, owner))
    }
    if (operation === 'action') {
      return json(res, experienceUi.action(payload, owner))
    }
    if (
      !bearer &&
      (operation === 'capture' ||
        authorSchemas[operation] ||
        (experienceSchemas[operation] && !['state-read', 'state-patch'].includes(operation)))
    ) {
      throw new Problem(403, 'Local operator credential required.')
    }
    if (bearer) {
      if (operation === 'capture') {
        if (!previewSocket) {
          throw new Problem(
            503,
            'Preview capture requires the isolated renderer. Use the Linux Docker Compose setup to enable it.',
          )
        }
        return json(res, await captureExperience(captureCommand.parse(payload), owner, owner))
      }
      if (authorSchemas[operation]) {
        return json(
          res,
          experienceAuthor(store, workspaceId, owner, operation, input.input ?? input),
        )
      }
      if (experienceSchemas[operation]) {
        const command = input.input ?? input
        if (operation === 'experience-review' && command.scope === 'final') {
          experienceProof.require(workspaceId, owner, command.draftId, command.sourceHash)
        }
        return json(
          res,
          await store.experience.execute(workspaceId, owner, operation, command, {
            stateOwner: owner,
          }),
        )
      }
    }
    if (!['state-read', 'state-patch'].includes(operation)) {
      throw new Problem(404, 'Unknown browser Experience operation.')
    }
    return json(
      res,
      store.experience.route(workspaceId, owner, 'experience-' + operation, input, {
        stateOwner: owner,
      }),
    )
  }
  if (pathname.startsWith('/api/v1/workspace/')) {
    if (read) {
      throw new Problem(405, 'Use POST for workspace collaboration.')
    }
    const access = bearer
      ? {
          owner: identity,
          principal: 'local-operator',
          taskOwner: identity,
          write: true,
          push: true,
        }
      : scopedAgent
    res.workpaneOperation = true
    if (!access) {
      throw new Problem(403, 'Workspace agent credential required')
    }
    const operation = pathname.slice('/api/v1/workspace/'.length)
    if (operation === 'operation-index' || operation === 'operation-describe') {
      return json(
        res,
        describeOperations(await body(req, 4096), operation === 'operation-describe', access),
      )
    }
    trackOperation(res, operation, bearer ? 'local-http' : 'scoped-http')
    return json(res, await collaborationApi.route(operation, await body(req, 1048576), access))
  }
  if (pathname.startsWith('/api/stage2/browser/')) {
    if (
      read ||
      req.headers.authorization ||
      req.headers.origin !== origin.origin ||
      req.headers['sec-fetch-site'] !== 'same-origin'
    ) {
      throw new Problem(403, 'Same-origin Workpane browser required')
    }
    const principal = identity
    const operation = pathname.slice('/api/stage2/browser/'.length)
    const payload = await body(req, 32768)
    return json(
      res,
      collaborationApi.route(operation, payload, {
        browser: true,
        principal,
        taskOwner: principal,
        write: false,
      }),
    )
  }
  if (pathname === '/api/assets/config' && read) {
    return json(res, { maxUploadBytes })
  }
  if (pathname === '/api/assets/upload' && !read) {
    const input = uploadMetadata(req)
    try {
      const result = await assets.upload(input, req, { type: 'web-upload' })
      console.log('asset.upload', result.assetId, result.workspaceId, result.sizeBytes)
      return json(res, result, 201)
    } catch (error) {
      req.resume()
      throw error
    }
  }
  if (pathname === '/api/assets/import-local' && !read) {
    if (!bearer) {
      throw new Problem(403, 'Local import requires the local API token.')
    }
    const result = await assets.importLocal(await body(req, 8192))
    console.log('asset.import.local', result.assetId, result.workspaceId, result.sizeBytes)
    return json(res, result, 201)
  }
  if (pathname === '/api/assets/roots' && read) {
    if (!bearer) {
      throw new Problem(403, 'Local import requires the local API token.')
    }
    return json(res, {
      roots: localAssetImportAvailable
        ? config.assetImportRoots.map(({ id, label }) => ({ id, label }))
        : [],
    })
  }
  if (pathname === '/api/assets/list' && !read) {
    return json(res, assets.list(await body(req, 4096)))
  }
  if (pathname === '/api/assets/get' && !read) {
    const { workspaceId, assetId } = assetGetInput.parse(await body(req, 4096))
    return json(res, assets.lookup(workspaceId, assetId))
  }
  if (read && (match = assetRoute.exec(pathname))) {
    const [, workspaceId, assetId, revisionId] = match
    return assets.send(
      req,
      res,
      assets.lookup(workspaceId, assetId, revisionId),
      url.searchParams.has('download'),
    )
  }
  if (pathname === '/api/dictation') {
    if (read) {
      return json(res, { available: Boolean(transcribe), maxSeconds: maxDictationSeconds })
    }
    if (!transcribe) {
      throw new Problem(503, '这个 Workpane 实例尚未配置语音转写。')
    }
    const type = req.headers['content-type']?.split(';')[0].toLowerCase()
    if (!dictationTypes.includes(type)) {
      throw new Problem(415, '浏览器的录音格式暂不支持。')
    }
    const controller = new AbortController()
    const abort = () => controller.abort()
    res.once('close', abort)
    try {
      const audio = await readBytes(req, maxDictationBytes)
      const text = await transcribe(audio, type, controller.signal)
      return json(res, { text })
    } finally {
      res.off('close', abort)
    }
  }
  if (pathname === '/api/examples/object-comparison' && read) {
    return json(res, { artifact: quoteComparisonArtifact(url.searchParams.get('locale')) })
  }
  if (pathname === '/api/version' && read) {
    return json(res, {
      version,
      tasks: Boolean(taskUi),
      experience: { ...experienceRelease, frontendBuild },
    })
  }
  if (pathname === '/api/workspaces') {
    if (read) {
      const { query, status } = listWorkspacesInput.parse({
        query: (url.searchParams.get('q') || '').slice(0, 180),
        status: url.searchParams.get('status') ?? undefined,
      })
      return json(
        res,
        store.listWorkspaces(
          query,
          20,
          offset(url),
          status,
          null,
          bearer ? [] : config.webHiddenWorkspaces,
        ),
      )
    }
    const workspace = store.createWorkspace(await body(req), identity)
    console.log('workspace.create', workspace.id)
    return json(res, workspace, 201)
  }
  if (pathname === '/api/workspaces/lifecycle' && !read) {
    const workspace = store.changeWorkspaceStatus(await body(req, 4096))
    console.log('workspace.lifecycle', workspace.id, workspace.status)
    return json(res, workspace)
  }
  if (read && (match = workspaceRoute.exec(pathname))) {
    return json(
      res,
      store.getWorkspace(
        match[1],
        url.searchParams.get('metadata') === 'true' ? 0 : 100,
        offset(url),
      ),
    )
  }
  if (pathname === '/api/guide' && req.method === 'POST') {
    return json(res, readGuide(await body(req, 4096)))
  }
  if (pathname === '/api/library' && read) {
    return json(res, store.listContents(Object.fromEntries(url.searchParams)))
  }
  if (!read) {
    const management = {
      '/api/organization/folder': store.manageFolder,
      '/api/organization/content': store.updateContent,
      '/api/organization/lifecycle': store.changeContentStatus,
      '/api/organization/workspace': store.updateWorkspace,
    }[pathname]
    if (management) {
      return json(res, management(await body(req, 8192)))
    }
  }
  if (pathname.startsWith('/api/reviews')) {
    if (!bearer && req.headers['sec-fetch-site'] !== 'same-origin') {
      throw new Problem(403, 'Same-origin review request required.')
    }
    const input = read ? Object.fromEntries(url.searchParams) : await body(req, 8192)
    const workspaceId = input?.workspaceId ?? input?.reference?.workspaceId
    if (bearer && !config.reviewAgentScopes.has(workspaceId)) {
      throw new Problem(403, 'This workspace has no native review grant.')
    }
    const actor = { id: bearer ? 'local-token' : identity, verified: remote }
    if (read && pathname === '/api/reviews') {
      return json(res, store.listReviews(input, actor))
    }
    if (read && pathname === '/api/reviews/item') {
      return json(res, store.getReview(input, actor))
    }
    if (read && pathname === '/api/reviews/changes') {
      return json(res, store.readReviewChanges(input))
    }
    if (!read && pathname === '/api/reviews/update') {
      return json(res, store.updateReview(input, actor))
    }
    if (!read && !bearer && pathname === '/api/reviews') {
      return json(res, store.createReview(input, actor), 201)
    }
    throw new Problem(404, 'Review endpoint not found.')
  }
  if (pathname === '/api/annotations') {
    if (read) {
      return json(res, store.listAnnotations(Object.fromEntries(url.searchParams)))
    }
    const annotation = store.createAnnotation(await body(req, 16 * 1024), 'Workpane')
    console.log('annotation.write', annotation.id, annotation.reference.revisionId)
    return json(res, annotation, 201)
  }
  if (pathname === '/api/context' && read) {
    const params = Object.fromEntries(url.searchParams)
    const context = store.readContext(params)
    const clients = sessions.context(params.workspaceId)
    const selections = context.selections.map((selection) => ({
      ...selection,
      active: clients.some(
        (client) =>
          client.clientId === selection.clientId &&
          client.views.some(
            (view) =>
              view.pane === selection.pane &&
              view.reference?.revisionId === selection.reference.revisionId,
          ),
      ),
    }))
    return json(res, { ...context, selections, clients })
  }
  if (pathname === '/api/state' && read) {
    return json(res, store.readState(Object.fromEntries(url.searchParams)))
  }
  if (pathname === '/api/state' && !read) {
    const result = store.writeState(await body(req, 64 * 1024))
    console.log('state.write', result.key, result.version)
    return json(res, result)
  }
  if (pathname === '/api/messages') {
    if (read) {
      return json(res, store.getMessages(Object.fromEntries(url.searchParams)))
    }
    const result = store.sendMessage(await body(req, 16 * 1024))
    console.log('message.write', result.id, result.workspaceId)
    return json(res, result, 201)
  }
  if (pathname === '/api/session' && !read) {
    if (bearer) {
      throw new Problem(403, 'Display sessions require a browser request')
    }
    return json(res, sessions.start(identity), 201)
  }
  if (pathname === '/api/session/poll' && !read) {
    if (bearer) {
      throw new Problem(403, 'Display sessions require a browser request')
    }
    return json(res, sessions.poll(await body(req, 4096), identity))
  }
  if (pathname === '/api/selection' && !read) {
    if (bearer) {
      throw new Problem(403, 'Selections require an active browser view')
    }
    return json(res, sessions.setSelection(await body(req, 4096), identity))
  }
  if (pathname === '/api/show' && !read) {
    if (!bearer) {
      throw new Problem(403, 'Display commands require the local API token')
    }
    const result = sessions.show(await body(req, 4096), shareLink)
    console.log('display.' + result.status, result.clientId || '')
    return json(res, result)
  }
  if (pathname === '/api/content' && !read) {
    if (!bearer) {
      throw new Problem(403, 'Publishing requires the local API token')
    }
    const content = store.publish(await body(req))
    console.log('content.publish', content.id, content.revisionId)
    return json(res, { ...content, link: shareLink(content) }, 201)
  }
  if (read && (match = contentRoute.exec(pathname))) {
    const content = store.getContent(match[1], url.searchParams.get('revision'))
    if (
      url.searchParams.has('workspaceId') &&
      url.searchParams.get('workspaceId') !== content.workspaceId
    ) {
      throw new Problem(404, 'Content is outside the requested workspace')
    }
    if (content.status === 'trashed') {
      if (match[2]) {
        throw new Problem(410, '内容已移至废纸篓。')
      }
      return json(res, { ...content, link: shareLink(content) })
    }
    if (match[2] === 'revisions') {
      return json(res, store.revisions(match[1]))
    }
    if (match[2] === 'copy') {
      return json(res, copyBody(store, content))
    }
    if (match[2] === 'source') {
      return json(res, readSource(store, content, url.searchParams.get('path'), offset(url)))
    }
    const result = { ...content, link: shareLink(content) }
    if (content.kind === 'experience') {
      return json(res, {
        ...result,
        experience: store.experience.readRevision(content.revisionId).artifact,
      })
    }
    if (content.kind === 'composition') {
      throw new Problem(410, '此实验页面已退役，请使用新版交互页面。')
    }
    const file = store.assetMeta(content.revisionId)
    if (file) {
      result.file = file
      result.preview =
        '/api/assets/' + content.workspaceId + '/' + content.id + '/' + content.revisionId
      result.download = result.preview + '?download=1'
      return json(res, result)
    }
    if (
      ['markdown', 'text'].includes(content.kind) ||
      (bearer && url.searchParams.get('excerpt') === 'true' && content.kind === 'html')
    ) {
      const { bytes } = store.asset(content.revisionId, content.entry)
      if (bearer && url.searchParams.get('excerpt') === 'true') {
        const start = offset(url)
        const decoded = bytes.toString('utf8')
        result.text = decoded.slice(start, start + 8000)
        result.nextOffset = decoded.length > start + 8000 ? start + 8000 : null
      } else if (!bearer) {
        if (content.kind === 'markdown') {
          result.markup = markdown(bytes.subarray(0, 1_000_000), origin)
          result.embeds = embedMetadata(result.markup, content.workspaceId)
        } else {
          result.text = bytes.subarray(0, 1_000_000).toString('utf8')
        }
      }
    }
    if (content.kind === 'video' || content.kind === 'image') {
      result.preview = '/media/' + content.id + '/' + content.revisionId
    }
    return json(res, result)
  }
  if (read && (match = mediaRoute.exec(pathname))) {
    const content = store.getContent(match[1], match[2])
    if (content.status === 'trashed') {
      throw new Problem(410, 'Content is in Trash')
    }
    if (!['image', 'video'].includes(content.kind)) {
      throw new Problem(404, 'Media not found')
    }
    return sendAsset(req, res, store.asset(content.revisionId, content.entry))
  }
  if (
    read &&
    (pathname === '/' ||
      pathname === '/workspaces' ||
      pathname === '/settings' ||
      pathname === '/examples/object-comparison' ||
      shellRoute.test(pathname) ||
      (taskUi && ['/tasks', '/notifications'].includes(pathname)))
  ) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (transcribe) {
      res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
      )
    }
    return res.end(req.method === 'HEAD' ? undefined : shell)
  }
  if (
    read &&
    /^\/(?:manifest\.webmanifest|push-sw\.js|appearance\.js|workpane-(?:180|192|512)\.png)$/.test(
      pathname,
    )
  ) {
    const types = {
      '.js': 'text/javascript; charset=utf-8',
      '.webmanifest': 'application/manifest+json',
      '.png': 'image/png',
    }
    res.setHeader('Content-Type', types[extname(pathname)])
    return res.end(req.method === 'HEAD' ? undefined : readFileSync(join(dist, pathname)))
  }
  if (
    read &&
    (/^\/static\/[\w.-]+\.(?:m?js|css|wasm)$/.test(pathname) ||
      /^\/static\/pdfjs\/(?:cmaps|standard_fonts|wasm|iccs)\/[\w.-]+$/.test(pathname))
  ) {
    const types = {
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
      '.css': 'text/css',
      '.wasm': 'application/wasm',
    }
    res.setHeader('Content-Type', types[extname(pathname)] ?? 'application/octet-stream')
    if (pathname.startsWith('/static/pdf.worker-')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
      )
    }
    try {
      return res.end(req.method === 'HEAD' ? undefined : readFileSync(join(dist, pathname)))
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
    }
  }
  throw new Problem(404, 'Not found')
}
function describeOperations(input, describe, access) {
  let eligible
  return operationContract(input, {
    describe,
    Problem,
    available: (workspace, operation, mode) => {
      eligible ??= collaborationApi.discovery(workspace, access)
      if (nativeExperienceOperations.has(operation)) {
        if (!access.owner || (operation === 'experience-capture' && !previewSocket)) {
          return false
        }
        return mode === 'read' || store.getWorkspace(workspace, 0).status === 'active'
      }
      return eligible(operation, mode)
    },
  })
}
function httpServer(handler) {
  return createServer((req, res) => {
    handler(req, res).catch((error) => {
      if (req.aborted || res.destroyed) {
        return
      }
      if (res.headersSent) {
        return res.destroy()
      }
      const status = error instanceof Problem ? error.status : error instanceof ZodError ? 400 : 500
      if (status === 500) {
        console.error('Request failed', error.name, error.code || '')
      }
      if (res.workpaneOperation) {
        return json(res, operationError(error, status), status)
      }
      if (status === 400 && error instanceof ZodError) {
        const issues = error.issues
          .flatMap(({ path, code, message, keys }) =>
            code === 'unrecognized_keys'
              ? keys.map((key) => ({
                  path: [...path, key].join('.'),
                  code,
                  message: 'Unrecognized field',
                }))
              : [{ path: path.join('.') || '$', code, message }],
          )
          .slice(0, 24)
        return json(
          res,
          { error: issues.map((issue) => `${issue.path}: ${issue.message}`).join('; '), issues },
          400,
        )
      }
      if (status >= 400 && req.method === 'POST') {
        console.log('write.rejected', status)
      }
      json(res, { error: status === 500 ? 'Workpane request failed' : error.message }, status)
    })
  })
}
const local = httpServer((req, res) => route(req, res, false))
local.listen(Number(localOrigin.port), '127.0.0.1')
await once(local, 'listening')
let remote
if (webOrigin) {
  remote = httpServer((req, res) => route(req, res, true))
  remote.listen(webPort, webHost)
  await once(remote, 'listening')
  console.log('Authenticated Workpane browser ready', webOrigin.origin)
}
console.log('Workpane ready', localOrigin.origin)
process.on('SIGTERM', async () => {
  await Promise.all(
    [local, remote]
      .filter(Boolean)
      .map((listener) => new Promise((resolve) => listener.close(resolve))),
  )
  await files?.close()
  await taskUi?.close()
  tasks?.close()
  store.close()
  process.exit(0)
})
