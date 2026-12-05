import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { constants } from 'node:fs'
import { open, opendir } from 'node:fs/promises'
import { extname, isAbsolute, resolve } from 'node:path'
import { homedir } from 'node:os'
import { pipeline } from 'node:stream/promises'
import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import { Problem } from './store.js'

const textLimit = 1_000_000
const scanLimit = 5000
const pageSize = 200
const cookieLifetime = 8 * 3600_000
const previewLifetime = 3600_000
const noFollow = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const directoryFlags = noFollow | constants.O_DIRECTORY

const kinds = {
  markdown: ['md', 'markdown', 'mdown', 'mkd', 'mkdown', 'mdx', 'rmd'],
  html: ['html', 'htm', 'xhtml'],
  code: [
    'txt',
    'log',
    'csv',
    'tsv',
    'js',
    'cjs',
    'mjs',
    'jsx',
    'ts',
    'tsx',
    'css',
    'scss',
    'sass',
    'less',
    'json',
    'jsonl',
    'yaml',
    'yml',
    'toml',
    'xml',
    'ini',
    'conf',
    'cfg',
    'py',
    'rb',
    'php',
    'go',
    'rs',
    'java',
    'kt',
    'swift',
    'c',
    'h',
    'cpp',
    'hpp',
    'cs',
    'sh',
    'bash',
    'sql',
    'diff',
    'patch',
    'tex',
    'rst',
  ],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico'],
  video: ['mp4', 'webm', 'mov', 'm4v', 'ogv'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'flac'],
  pdf: ['pdf'],
  download: ['xlsx', 'xls', 'ods', 'docx', 'doc', 'odt', 'pptx', 'ppt', 'odp'],
  font: ['woff', 'woff2'],
}
const mimeTypes = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  pdf: 'application/pdf',
  css: 'text/css; charset=utf-8',
  woff: 'font/woff',
  woff2: 'font/woff2',
}
const byExtension = new Map(
  Object.entries(kinds).flatMap(([kind, extensions]) =>
    extensions.map((extension) => [extension, kind]),
  ),
)
const extensionOf = (name) => extname(name).slice(1).toLowerCase()
function kindOf(name) {
  if (
    /^(readme|license|makefile|dockerfile|changelog)$/i.test(name) ||
    /[.]env[.]example$/i.test(name)
  ) {
    return 'code'
  }
  return byExtension.get(extensionOf(name))
}

const unavailable = () => new Problem(404, '文件或文件夹不可用。')
function permittedName(name) {
  return (
    Boolean(name) &&
    !name.startsWith('.') &&
    !/[/\\\u0000-\u001f\u007f]/.test(name) &&
    !/^(?:node_modules|__pycache__|secrets?|credentials?|private[-_]keys?|id_(?:rsa|ed25519)|cookies)(?:[.]|$)/i.test(
      name,
    ) &&
    !/[.](?:env|pem|key|p12|pfx|kdbx|sqlite3?|db|ppk)$/i.test(name)
  )
}
function segmentsOf(path) {
  if (!path) {
    return []
  }
  try {
    const segments = path.split('/').map(decodeURIComponent)
    if (segments.length <= 64 && segments.every(permittedName)) {
      return segments
    }
  } catch {
    /* Reject invalid URL encoding. */
  }
  throw unavailable()
}
const urlPath = (root, mount, parts) => [root, mount, ...parts.map(encodeURIComponent)].join('/')
const cookieValue = (req, name) =>
  (req.headers.cookie ?? '')
    .split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(name + '='))
    ?.slice(name.length + 1)

function fileMeta(name, stat) {
  return {
    name,
    kind: stat.isDirectory() ? 'directory' : kindOf(name),
    size: stat.size,
    modified: stat.mtime.toISOString(),
    stamp: [stat.mtimeMs, stat.ctimeMs, stat.size].join(':'),
  }
}

function mdMarkup(source, mount, parts) {
  const parent = parts.slice(0, -1)
  function resolveLocal(value, raw) {
    if (!value || value.startsWith('//')) {
      return
    }
    if (/^(?:https?:|mailto:|#)/i.test(value)) {
      return raw ? undefined : value
    }
    if (value.startsWith('/') || /^[a-z][\w+.-]*:/i.test(value)) {
      return
    }
    try {
      const from = new URL(urlPath('/files', mount, parent) + '/', 'http://workpane.invalid')
      const link = new URL(value, from)
      const prefix = '/files/' + mount + '/'
      if (!link.pathname.startsWith(prefix)) {
        return
      }
      const target = segmentsOf(link.pathname.slice(prefix.length))
      if (!target.length || (raw && !['image'].includes(kindOf(target.at(-1))))) {
        return
      }
      return urlPath(raw ? '/files/_raw' : '/files', mount, target) + link.hash
    } catch {
      return undefined
    }
  }
  return sanitizeHtml(marked.parse(source), {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'del', 'img', 'input'],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'title'],
      code: ['class'],
      input: ['type', 'checked', 'disabled'],
    },
    allowProtocolRelative: false,
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: (_name, attrs) => ({
        tagName: 'a',
        attribs: {
          ...attrs,
          href: resolveLocal(attrs.href, false) ?? '',
          ...(/^https?:/i.test(attrs.href ?? '')
            ? { target: '_blank', rel: 'noopener noreferrer' }
            : {}),
        },
      }),
      img: (_name, attrs) => {
        const src = resolveLocal(attrs.src, true)
        return src
          ? { tagName: 'img', attribs: { ...attrs, src } }
          : { tagName: 'span', text: attrs.alt ?? '' }
      },
      input: (_name, attrs) => ({
        tagName: 'input',
        attribs: { type: 'checkbox', disabled: '', ...('checked' in attrs ? { checked: '' } : {}) },
      }),
    },
  })
}

function cleanHtml(source) {
  return (
    '<!doctype html>\n' +
    sanitizeHtml(source, {
      allowedTags: [
        ...sanitizeHtml.defaults.allowedTags,
        'html',
        'head',
        'title',
        'body',
        'style',
        'link',
        'img',
        'details',
        'summary',
        'del',
        'video',
        'source',
      ],
      allowedAttributes: {
        '*': ['id', 'class', 'style', 'lang', 'dir', 'title', 'aria-*'],
        link: ['rel', 'href', 'media'],
        img: ['src', 'alt', 'width', 'height'],
        a: ['href'],
        video: ['src', 'poster', 'controls', 'width', 'height'],
        source: ['src', 'type'],
      },
      allowProtocolRelative: false,
      allowedSchemes: [],
      allowedSchemesByTag: { img: ['data'] },
      transformTags: {
        a: (_name, attrs) => ({
          tagName: 'a',
          attribs: { ...attrs, href: attrs.href?.startsWith('#') ? attrs.href : '' },
        }),
        link: (_name, attrs) =>
          attrs.rel === 'stylesheet'
            ? { tagName: 'link', attribs: attrs }
            : { tagName: 'span', attribs: {} },
      },
      nonTextTags: ['script', 'textarea', 'option', 'noscript', 'template'],
      allowVulnerableTags: true, // CSS is contained inside a script-disabled iframe with its own CSP.
    })
  )
}

async function boundedText(handle, size) {
  const data = Buffer.allocUnsafe(Math.min(size, textLimit))
  const { bytesRead } = await handle.read(data, 0, data.length, 0)
  if (data.subarray(0, bytesRead).includes(0)) {
    throw new Problem(415, '这个文件不是可预览的文本。')
  }
  return data
    .subarray(0, bytesRead)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
}

async function sendFile(req, res, handle, stat, name, type, download = false) {
  res.setHeader('Content-Type', type)
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox; frame-ancestors 'none'")
  res.setHeader('Accept-Ranges', 'bytes')
  if (download) {
    const encoded = encodeURIComponent(name).replace(
      /['()*]/g,
      (char) => '%' + char.charCodeAt(0).toString(16),
    )
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encoded)
  }
  let start = 0
  let end = stat.size - 1
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if (range?.[1]) {
      start = Number(range[1])
      if (range[2]) {
        end = Math.min(end, Number(range[2]))
      }
    } else if (range?.[2]) {
      start = Math.max(0, stat.size - Number(range[2]))
    }
    if (!range || (!range[1] && !range[2]) || !Number.isSafeInteger(start) || start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size })
      return res.end()
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1,
    })
  } else {
    res.setHeader('Content-Length', stat.size)
  }
  if (req.method === 'HEAD' || !stat.size) {
    return res.end()
  }
  await pipeline(handle.createReadStream({ start, end, autoClose: false }), res)
}

export async function createFileBrowser(config, signingKey) {
  if (!config.fileRoots.length) {
    return null
  }
  if (process.platform !== 'linux' || !constants.O_NOFOLLOW) {
    throw new Error('The mounted file browser requires Linux')
  }
  const mounts = new Map()
  for (const { id, label, path } of config.fileRoots) {
    if (!isAbsolute(path) || resolve(path) === '/' || resolve(path) === resolve(homedir())) {
      throw new Error('Use an explicit data folder, not the filesystem or home directory')
    }
    mounts.set(id, { id, label, handle: await open(path, directoryFlags) })
  }

  const signature = (namespace, identity, value) =>
    createHmac('sha256', signingKey)
      .update(namespace + '\0' + identity + '\0' + value)
      .digest('base64url')
  function matches(namespace, identity, value, sig) {
    if (!sig || !/^[\w-]{43}$/.test(sig)) {
      return false
    }
    return timingSafeEqual(Buffer.from(sig), Buffer.from(signature(namespace, identity, value)))
  }

  // Pin each directory descriptor and descend with O_NOFOLLOW to close rename/symlink races.
  async function withFile(mount, parts, action) {
    if (!mounts.has(mount)) {
      throw unavailable()
    }
    let parent = mounts.get(mount).handle
    let owned = false
    try {
      const components = parts.length ? parts : ['.']
      for (const [index, part] of components.entries()) {
        const child = await open(
          '/proc/self/fd/' + parent.fd + '/' + part,
          index === components.length - 1 ? noFollow : directoryFlags,
        )
        if (owned) {
          await parent.close()
        }
        parent = child
        owned = true
      }
      const stat = await parent.stat()
      if (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1)) {
        throw unavailable()
      }
      return await action(parent, stat)
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'ELOOP', 'EACCES', 'EPERM'].includes(error.code)) {
        throw unavailable()
      }
      throw error
    } finally {
      if (owned) {
        await parent.close()
      }
    }
  }

  function capsule(identity, mount, parts) {
    const payload = Buffer.from(
      JSON.stringify({ mount, parts, expires: Date.now() + previewLifetime }),
    ).toString('base64url')
    return payload + '.' + signature('preview', identity, payload)
  }
  function previewScope(identity, cap, mount, path) {
    const [payload, sig, extra] = cap.split('.')
    if (extra || !matches('preview', identity, payload, sig)) {
      throw unavailable()
    }
    const scope = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (
      scope.expires < Date.now() ||
      scope.mount !== mount ||
      !scope.parts.slice(0, -1).every((part, index) => part === path[index])
    ) {
      throw unavailable()
    }
    return (
      scope.parts.length === path.length && scope.parts.every((part, index) => part === path[index])
    )
  }

  return {
    async route(req, res, { url, origin, identity, remote, shell, json }) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        throw new Problem(405, '文件浏览器为只读。')
      }
      if (req.headers.authorization || (remote && !config.fileBrowserOnWeb)) {
        throw new Problem(403, '请使用授权的 Workpane 浏览器会话。')
      }
      const path = url.pathname.replace(/^\/files\/?/, '').replace(/\/$/, '')
      const [route, first, second, ...rest] = path ? path.split('/') : []
      const secure = origin.protocol === 'https:'
      const name = secure ? '__Secure-workpane-files' : 'workpane-files'
      if (route === '_view') {
        const parts = segmentsOf(rest.join('/'))
        const primary = previewScope(identity, first ?? '', second, parts)
        const kind = kindOf(parts.at(-1) ?? '')
        const ext = extensionOf(parts.at(-1) ?? '')
        if (primary && kind !== 'html') {
          throw unavailable()
        }
        if (
          !primary &&
          !['css', 'woff', 'woff2'].includes(ext) &&
          !['image', 'audio', 'video'].includes(kind)
        ) {
          throw unavailable()
        }
        res.removeHeader('Cross-Origin-Resource-Policy')
        return withFile(second, parts, async (handle, stat) => {
          if (!stat.isFile()) {
            throw unavailable()
          }
          if (!primary) {
            return sendFile(req, res, handle, stat, parts.at(-1), mimeTypes[ext])
          }
          if (stat.size > textLimit) {
            throw new Problem(413, 'HTML 太大，请下载查看。')
          }
          const base = origin.origin + '/files/_view/' + first + '/' + second + '/'
          res.removeHeader('X-Frame-Options')
          res.setHeader(
            'Content-Security-Policy',
            `sandbox; default-src 'none'; style-src 'unsafe-inline' ${base}; img-src ${base} data:; media-src ${base}; font-src ${base}; base-uri 'none'; form-action 'none'; frame-ancestors ${origin.origin}`,
          )
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(
            req.method === 'HEAD' ? undefined : cleanHtml(await boundedText(handle, stat.size)),
          )
        })
      }
      if (route !== '_entry' && route !== '_raw') {
        if (
          route?.startsWith('_') ||
          (route && !mounts.has(route)) ||
          (req.headers['sec-fetch-dest'] && req.headers['sec-fetch-dest'] !== 'document')
        ) {
          throw unavailable()
        }
        const nonce = Date.now() + cookieLifetime + '.' + randomBytes(16).toString('base64url')
        const session = nonce + '.' + signature('session', identity, nonce)
        res.setHeader(
          'Set-Cookie',
          `${name}=${session}; Path=/files; HttpOnly; SameSite=Strict; Max-Age=28800${secure ? '; Secure' : ''}`,
        )
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.end(req.method === 'HEAD' ? undefined : shell)
      }
      const [expiry, nonce, sig, extra] = (cookieValue(req, name) ?? '').split('.')
      if (
        extra ||
        !/^\d{13}$/.test(expiry) ||
        Number(expiry) < Date.now() ||
        !matches('session', identity, expiry + '.' + nonce, sig) ||
        req.headers['sec-fetch-site'] === 'cross-site'
      ) {
        throw new Problem(403, '重新打开文件页面以建立浏览器会话。')
      }

      if (route === '_entry' && !first) {
        return json(res, { roots: [...mounts.values()].map(({ id, label }) => ({ id, label })) })
      }
      const parts = segmentsOf([second, ...rest].filter((part) => part !== undefined).join('/'))
      return withFile(first, parts, async (handle, stat) => {
        if (stat.isDirectory()) {
          if (route === '_raw') {
            throw unavailable()
          }
          const meta = fileMeta(parts.at(-1) ?? mounts.get(first).label, stat)
          if (url.searchParams.get('meta') === '1') {
            return json(res, meta)
          }
          const dir = await opendir('/proc/self/fd/' + handle.fd)
          let scanned = 0
          const entries = []
          for await (const item of dir) {
            if (++scanned > scanLimit) {
              break
            }
            if (!permittedName(item.name)) {
              continue
            }
            const kind = item.isDirectory() ? 'directory' : item.isFile() ? kindOf(item.name) : null
            if (kind && kind !== 'font') {
              entries.push({ name: item.name, kind })
            }
          }
          entries.sort(
            (a, b) =>
              Number(b.kind === 'directory') - Number(a.kind === 'directory') ||
              a.name.localeCompare(b.name, undefined, { numeric: true }),
          )
          const offset = url.searchParams.get('offset') ?? '0'
          if (!/^\d{1,5}$/.test(offset)) {
            throw new Problem(400, '无效的目录页码。')
          }
          const start = Number(offset)
          return json(res, {
            ...meta,
            entries: entries.slice(start, start + pageSize),
            next: entries.length > start + pageSize ? start + pageSize : null,
            limited: scanned > scanLimit,
          })
        }
        const filename = parts.at(-1)
        const meta = fileMeta(filename, stat)
        if (!meta.kind || meta.kind === 'font') {
          throw unavailable()
        }
        const ext = extensionOf(filename)
        if (route === '_raw') {
          const download =
            url.searchParams.get('download') === '1' ||
            ['html', 'code', 'markdown', 'download'].includes(meta.kind)
          const type = download ? 'application/octet-stream' : mimeTypes[ext]
          return sendFile(req, res, handle, stat, filename, type, download)
        }
        if (url.searchParams.get('meta') === '1') {
          return json(res, meta)
        }
        const result = { ...meta, raw: urlPath('/files/_raw', first, parts) }
        if (['markdown', 'html', 'code'].includes(meta.kind)) {
          result.text = await boundedText(handle, stat.size)
          result.limited = stat.size > textLimit
        }
        if (meta.kind === 'markdown') {
          result.markup = mdMarkup(result.text, first, parts)
        }
        if (meta.kind === 'html' && !result.limited) {
          result.preview = urlPath('/files/_view/' + capsule(identity, first, parts), first, parts)
        }
        return json(res, result)
      })
    },
    close: () => Promise.all([...mounts.values()].map((mount) => mount.handle.close())),
  }
}
