import { closeSync, constants, fsyncSync, linkSync, openSync } from 'node:fs'
import { mkdir, open, readdir, realpath, stat, statfs, unlink } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { Problem } from './store.js'
import { folderId } from './organization-input.js'

export const localAssetImportAvailable =
  process.platform === 'linux' && Boolean(constants.O_NOFOLLOW)
export const maxUploadBytes = 50 * 1024 * 1024
const uuid = z.uuid()
const sha = z.string().regex(/^[0-9a-f]{64}$/)
export const assetUploadInput = z
  .object({
    workspaceId: uuid,
    folderId: folderId.optional(),
    filename: z.string().trim().min(1).max(180),
    sizeBytes: z.number().int().positive().optional(),
    sha256: sha.optional(),
    requestId: uuid,
  })
  .strict()
export const assetImportInput = z
  .object({
    workspaceId: uuid,
    folderId: folderId.optional(),
    root: z.string().min(1).max(40),
    path: z.string().min(1).max(4096),
    sha256: sha.optional(),
    requestId: uuid.optional(),
  })
  .strict()
export const assetListInput = z
  .object({
    workspaceId: uuid,
    offset: z.number().int().min(0).max(99_999_999).default(0),
    limit: z.number().int().min(1).max(40).default(20),
    includeTrash: z.boolean().default(false),
  })
  .strict()
export const assetGetInput = z.object({ workspaceId: uuid, assetId: uuid }).strict()

function imageDimensions(head, ext) {
  if (
    ext === '.png' &&
    head.length >= 24 &&
    head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
    head.toString('ascii', 12, 16) === 'IHDR'
  ) {
    return [head.readUInt32BE(16), head.readUInt32BE(20)]
  }
  if (['.jpg', '.jpeg'].includes(ext) && head[0] === 255 && head[1] === 216) {
    for (let i = 2; i + 8 < head.length;) {
      if (head[i++] !== 255) {
        break
      }
      while (head[i] === 255) {
        i++
      }
      const marker = head[i++]
      if (marker === 218 || i + 7 >= head.length) {
        break
      }
      const length = head.readUInt16BE(i)
      if (length < 2) {
        break
      }
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) {
        return [head.readUInt16BE(i + 5), head.readUInt16BE(i + 3)]
      }
      i += length
    }
  }
  if (
    ext === '.webp' &&
    head.length >= 30 &&
    head.toString('ascii', 0, 4) === 'RIFF' &&
    head.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const type = head.toString('ascii', 12, 16)
    if (type === 'VP8X' && !(head[20] & 2)) {
      return [1 + head.readUIntLE(24, 3), 1 + head.readUIntLE(27, 3)]
    }
    if (type === 'VP8 ' && head.readUIntLE(23, 3) === 0x2a019d) {
      return [head.readUInt16LE(26) & 0x3fff, head.readUInt16LE(28) & 0x3fff]
    }
    if (type === 'VP8L' && head[20] === 0x2f) {
      return [1 + (head.readUInt16LE(21) & 0x3fff), 1 + ((head.readUIntLE(22, 3) >>> 6) & 0x3fff)]
    }
  }
  return null
}
const imageTypes = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}
function classify(filename, head, tail) {
  const ext = extname(filename).toLowerCase()
  if (ext === '.pdf') {
    if (
      !/^%PDF-[12]\.\d/.test(head.toString('ascii', 0, 9)) ||
      !/%%EOF\s*$/.test(tail.toString('latin1'))
    ) {
      throw new Problem(
        415,
        'Invalid or incomplete PDF. Obtain a complete copy from the original source and retry.',
      )
    }
    return { kind: 'pdf', mimeType: 'application/pdf' }
  }
  if (Object.hasOwn(imageTypes, ext)) {
    const dimensions = imageDimensions(head, ext)
    if (
      dimensions?.every((value) => value > 0 && value <= 8192) &&
      dimensions[0] * dimensions[1] <= 25_000_000
    ) {
      return { kind: 'image', mimeType: imageTypes[ext] }
    }
  }
  if (['.txt', '.csv'].includes(ext) && !head.includes(0)) {
    return { kind: 'file', mimeType: 'application/octet-stream' }
  }
  throw new Problem(
    415,
    'Unsupported file or invalid PDF/image signature. Supported: PDF, PNG, JPEG, non-animated WebP, TXT, CSV.',
  )
}
export function uploadMetadata(req) {
  if (req.headers['content-type'] !== 'application/octet-stream') {
    throw new Problem(415, 'Expected application/octet-stream')
  }
  const encoded = req.headers['x-workpane-upload']
  if (typeof encoded !== 'string' || encoded.length > 4096 || !/^[\w-]+$/.test(encoded)) {
    throw new Problem(400, 'Missing or invalid upload metadata.')
  }
  try {
    return assetUploadInput.parse(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')))
  } catch {
    throw new Problem(400, 'Invalid upload metadata.')
  }
}

export async function fileAssets(store, stateDir, roots, quotaBytes) {
  const directory = join(stateDir, 'file-assets')
  const blobs = join(directory, 'blobs')
  const staging = join(directory, 'staging')
  await mkdir(blobs, { recursive: true, mode: 0o700 })
  await mkdir(staging, { recursive: true, mode: 0o700 })
  for (const name of await readdir(staging)) {
    if (!/^[0-9a-f-]{36}\.part$/.test(name)) {
      continue
    }
    const path = join(staging, name)
    if ((await stat(path).catch(() => null))?.mtimeMs < Date.now() - 24 * 60 * 60_000) {
      await unlink(path).catch(() => {})
    }
  }

  function describe(item, meta) {
    return {
      ...item,
      ...meta,
      assetId: item.id,
      link: '/w/' + item.workspaceId + '?content=' + item.id + '&revision=' + item.revisionId,
      workspaceId: item.workspaceId,
      previewAvailable: item.status !== 'trashed' && item.kind !== 'file',
    }
  }
  function lookup(workspaceId, id, revisionId) {
    const item = store.getContent(id, revisionId)
    if (item.workspaceId !== workspaceId) {
      throw new Problem(404, 'Asset not found in this workspace.')
    }
    const meta = store.assetMeta(item.revisionId)
    if (!meta) {
      throw new Problem(404, 'Asset not found.')
    }
    return describe(item, meta)
  }
  async function ingest(raw, stream, sourceReference, beforeCommit) {
    const input = assetUploadInput.parse(raw)
    const filename = input.filename.normalize('NFC')
    if (
      !filename.isWellFormed() ||
      /[\\/\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(filename) ||
      filename === '.' ||
      filename === '..'
    ) {
      throw new Problem(400, 'Unsafe filename.')
    }
    if (input.sizeBytes > maxUploadBytes || input.sizeBytes === 0) {
      throw new Problem(413, 'File exceeds the 50 MiB upload limit.')
    }
    store.getWorkspace(input.workspaceId, 0)
    const { bavail, bsize } = await statfs(staging)
    if (bavail * bsize < maxUploadBytes + 16 * 1024 * 1024) {
      throw new Problem(507, 'Insufficient local storage.')
    }
    const temp = join(staging, randomUUID() + '.part')
    const file = await open(temp, 'wx+', 0o600)
    let sizeBytes = 0
    try {
      const hasher = createHash('sha256')
      for await (const chunk of stream) {
        sizeBytes += chunk.length
        if (sizeBytes > maxUploadBytes) {
          throw new Problem(413, 'File exceeds the 50 MiB upload limit.')
        }
        hasher.update(chunk)
        for (let offset = 0; offset < chunk.length;) {
          offset += (await file.write(chunk, offset, chunk.length - offset)).bytesWritten
        }
      }
      if (!sizeBytes || (input.sizeBytes !== undefined && sizeBytes !== input.sizeBytes)) {
        throw new Problem(400, 'Uploaded byte count does not match.')
      }
      const digest = hasher.digest('hex')
      if (input.sha256 && input.sha256 !== digest) {
        throw new Problem(409, 'Uploaded SHA-256 does not match.')
      }
      const head = Buffer.alloc(Math.min(sizeBytes, 256 * 1024))
      const tail = Buffer.alloc(Math.min(sizeBytes, 4096))
      await file.read(head, 0, head.length, 0)
      await file.read(tail, 0, tail.length, sizeBytes - tail.length)
      const format = classify(filename, head, tail)
      await file.sync()
      beforeCommit?.()
      const saved = store.publishFile(
        input,
        {
          ...format,
          filename,
          sizeBytes,
          sha256: digest,
          requestKey: input.requestId,
          sourceReference,
        },
        quotaBytes,
        () => {
          try {
            linkSync(temp, join(blobs, digest))
            const parent = openSync(blobs, 'r')
            try {
              fsyncSync(parent)
            } finally {
              closeSync(parent)
            }
          } catch (error) {
            if (error.code !== 'EEXIST') {
              throw error
            }
          }
        },
      )
      return describe(saved, store.assetMeta(saved.revisionId))
    } finally {
      await file.close()
      await unlink(temp).catch(() => {})
    }
  }
  return {
    lookup,
    async readChunk(workspaceId, raw) {
      const { assetId, offset, limit } = z
        .object({
          assetId: uuid,
          offset: z.number().int().min(0).default(0),
          limit: z
            .number()
            .int()
            .min(1)
            .max(48 * 1024)
            .default(48 * 1024),
        })
        .strict()
        .parse(raw)
      const asset = lookup(workspaceId, assetId)
      if (asset.status === 'trashed') {
        throw new Problem(410, 'Asset is in Trash.')
      }
      if (offset >= asset.sizeBytes) {
        throw new Problem(400, 'Offset is outside the asset.')
      }
      const fd = await open(
        join(blobs, asset.sha256),
        constants.O_RDONLY | constants.O_NOFOLLOW,
      ).catch(() => null)
      if (!fd) {
        throw new Problem(503, 'Stored file is unavailable.')
      }
      try {
        const length = Math.min(limit, asset.sizeBytes - offset)
        const { buffer, bytesRead } = await fd.read(Buffer.alloc(length), 0, length, offset)
        if (bytesRead !== length) {
          throw new Problem(503, 'Stored file size does not match metadata.')
        }
        return {
          data: buffer.toString('base64'),
          offset,
          nextOffset: offset + length < asset.sizeBytes ? offset + length : null,
          sha256: asset.sha256,
          sizeBytes: asset.sizeBytes,
        }
      } finally {
        await fd.close()
      }
    },
    list(raw) {
      const { workspaceId, limit, offset, includeTrash } = assetListInput.parse(raw)
      const rows = store.listFileAssets(workspaceId, limit + 1, offset, includeTrash)
      return {
        assets: rows
          .slice(0, limit)
          .map((item) => describe(item, store.assetMeta(item.revisionId))),
        nextOffset: rows.length > limit ? offset + limit : null,
      }
    },
    upload(raw, req, sourceReference, beforeCommit) {
      const length = Number(req.headers['content-length'])
      if (length > maxUploadBytes) {
        throw new Problem(413, 'File exceeds the 50 MiB upload limit.')
      }
      return ingest(raw, req.iterator({ destroyOnReturn: false }), sourceReference, beforeCommit)
    },
    async importLocal(raw) {
      if (!localAssetImportAvailable) {
        throw new Problem(
          501,
          'Local asset import requires a Linux host. Upload the file in the browser instead.',
        )
      }
      const input = assetImportInput.parse(raw)
      const mount = roots.find((root) => root.id === input.root)
      const parts = input.path.split('/')
      if (
        !mount ||
        isAbsolute(input.path) ||
        parts.some((part) => !part || part === '..' || part === '.' || /[\\\u0000]/.test(part))
      ) {
        throw new Problem(404, 'File is outside a configured asset import root.')
      }
      const base = await realpath(mount.path).catch(() => null)
      if (!base) {
        throw new Problem(404, 'Asset import root is unavailable.')
      }
      const source = resolve(base, ...parts)
      if ((await realpath(source).catch(() => null)) !== source) {
        throw new Problem(404, 'File missing or symlink not allowed.')
      }
      const fd = await open(
        source,
        constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
      ).catch(() => null)
      if (!fd) {
        throw new Problem(404, 'File missing or symlink not allowed.')
      }
      try {
        const info = await fd.stat()
        const actual = await realpath('/proc/self/fd/' + fd.fd).catch(() => null)
        if (!info.isFile() || actual !== source || !source.startsWith(base + sep)) {
          throw new Problem(404, 'File is outside the asset import root.')
        }
        const { workspaceId, folderId, sha256, requestId } = input
        return await ingest(
          {
            workspaceId,
            folderId,
            sha256,
            requestId: requestId ?? randomUUID(),
            filename: basename(source),
            sizeBytes: info.size,
          },
          fd.createReadStream({ autoClose: false }),
          { type: 'local-import', root: mount.id, name: basename(source) },
        )
      } finally {
        await fd.close()
      }
    },
    async send(req, res, asset, download) {
      if (asset.status === 'trashed') {
        throw new Problem(410, 'Asset is in Trash.')
      }
      const size = asset.sizeBytes
      let start = 0
      let end = size - 1
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
        if (match?.[1]) {
          start = Number(match[1])
          if (match[2]) {
            end = Math.min(end, Number(match[2]))
          }
        } else if (match?.[2] && Number(match[2]) > 0) {
          start = Math.max(0, size - Number(match[2]))
        } else {
          start = size
        }
        if (!Number.isSafeInteger(start) || start > end) {
          res.writeHead(416, { 'Content-Range': 'bytes */' + size })
          return res.end()
        }
      }
      const path = join(blobs, asset.sha256)
      const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null)
      if (!fd) {
        throw new Problem(503, 'Stored file is unavailable.')
      }
      try {
        if ((await fd.stat()).size !== size) {
          throw new Problem(503, 'Stored file size does not match metadata.')
        }
        if (req.headers.range) {
          res.statusCode = 206
          res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
        }
        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('ETag', '"' + asset.sha256 + '"')
        res.setHeader('Content-Type', asset.mimeType)
        res.setHeader('Content-Length', end - start + 1)
        const name = encodeURIComponent(asset.filename).replace(
          /['()*]/g,
          (char) => '%' + char.charCodeAt(0).toString(16),
        )
        res.setHeader(
          'Content-Disposition',
          (download || asset.kind !== 'image' ? 'attachment' : 'inline') +
            "; filename*=UTF-8''" +
            name,
        )
        if (req.method === 'HEAD') {
          return res.end()
        }
        await pipeline(fd.createReadStream({ start, end, autoClose: false }), res)
      } finally {
        await fd.close()
      }
    },
  }
}
