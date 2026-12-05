import { experienceStore } from './experience/store.js'
import { workspaceChanges } from './workspace-changes.js'
import { mkdirSync } from 'node:fs'
import { join, posix } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { addCollaboration } from './collaboration.js'
import { addAnnotations } from './annotations.js'
import { title, folderId, workspaceLifecycleInput } from './organization-input.js'
import { currentContents, initOrganization, organization, transaction } from './organization.js'

export const MAX_PACKAGE = 24 * 1024 * 1024
export const workspaceInput = z.object({
  title,
  summary: z.string().max(3000).default(''),
  tags: z.array(z.string().trim().min(1).max(50)).max(12).default([]),
})
export const publishInput = z.object({
  workspaceId: z.uuid(),
  title,
  source: z.string().max(600).default(''),
  kind: z.enum(['markdown', 'text', 'image', 'video']),
  folderId: folderId.optional(),
  contentId: z.uuid().optional(),
  expectedRevision: z.uuid().optional(),
  entry: z.string().max(256),
  files: z
    .array(
      z.object({
        path: z.string().max(256),
        data: z.string().min(1),
        encoding: z.enum(['utf8', 'base64']).default('utf8'),
      }),
    )
    .min(1)
    .max(150),
})
export const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
}
export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function preparePackage(input) {
  const seen = new Set()
  let size = 0
  const assets = input.files.map(({ path, data, encoding }) => {
    const segments = path.split('/')
    const type = mime[posix.extname(path).toLowerCase()]
    if (
      segments.at(-1).toLowerCase() === '_workpane-runtime.mjs' ||
      !type ||
      segments.some((segment) => !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(segment)) ||
      seen.has(path.toLowerCase())
    ) {
      throw new Problem(400, 'Invalid, unsupported or duplicate package path')
    }
    seen.add(path.toLowerCase())
    const bytes = Buffer.from(data, encoding)
    if (encoding === 'base64' && bytes.toString('base64') !== data) {
      throw new Problem(400, 'Invalid base64 data')
    }
    size += bytes.length
    if (size > MAX_PACKAGE) {
      throw new Problem(413, 'Package exceeds 24 MiB')
    }
    return { path, bytes, type, hash: createHash('sha256').update(bytes).digest('hex') }
  })
  const entry = assets.find((asset) => asset.path === input.entry)
  const allowed = {
    markdown: 'text/markdown',
    text: 'text/plain',
    image: 'image/',
    video: 'video/',
  }
  if (!entry?.type.startsWith(allowed[input.kind])) {
    throw new Problem(400, 'Entry does not match content kind')
  }
  return assets
}

const workspaceDetails = ({ owner, ...row }) => ({
  ...row,
  tags: JSON.parse(row.tags),
  icon: row.icon === null ? null : JSON.parse(row.icon),
})

export function openStore(directory, { legacyOwner } = {}) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'workpane.sqlite'))
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS workspace (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, tags TEXT NOT NULL,
      createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS content (
      id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspace(id), title TEXT NOT NULL,
      kind TEXT NOT NULL, source TEXT NOT NULL, currentRevision TEXT NOT NULL, updatedAt TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS revision (
      id TEXT PRIMARY KEY, contentId TEXT NOT NULL REFERENCES content(id),
      entry TEXT NOT NULL, createdAt TEXT NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS asset (
      revisionId TEXT NOT NULL REFERENCES revision(id),
      path TEXT NOT NULL, type TEXT NOT NULL, hash TEXT NOT NULL, bytes BLOB NOT NULL,
      PRIMARY KEY(revisionId,path)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS file_asset (
      revisionId TEXT PRIMARY KEY REFERENCES revision(id),
      workspaceId TEXT NOT NULL REFERENCES workspace(id), requestKey TEXT NOT NULL,
      filename TEXT NOT NULL, mimeType TEXT NOT NULL, sizeBytes INTEGER NOT NULL, sha256 TEXT NOT NULL,
      sourceReference TEXT NOT NULL,
      UNIQUE(workspaceId, requestKey)
    ) STRICT;
  `)
  initOrganization(db)
  if (legacyOwner) {
    db.prepare('UPDATE workspace SET owner=? WHERE owner IS NULL').run(legacyOwner)
  }
  const workspace = (id) => {
    const row = db.prepare('SELECT * FROM workspace WHERE id=?').get(id)
    if (!row) {
      throw new Problem(404, 'Workspace not found')
    }
    return workspaceDetails(row)
  }
  const getContent = (id, revisionId = null) => {
    const row = db
      .prepare(
        `${currentContents}
      WHERE c.id=? AND r.id=coalesce(?, c.currentRevision)`,
      )
      .get(id, revisionId)
    if (!row) {
      throw new Problem(404, 'Content revision not found')
    }
    if (row.revisionId === row.currentRevision) {
      return row
    }
    const metadata = db.prepare('SELECT title, source FROM revision WHERE id=?').get(row.revisionId)
    return { ...row, ...metadata }
  }
  const organize = organization(db, workspace, getContent, Problem)
  const collaboration = addCollaboration(db, workspace, getContent, Problem)
  const annotations = addAnnotations(db, getContent, Problem, workspace)
  const feed = workspaceChanges(db, Problem)
  const experience = experienceStore(db, { Problem, getContent, organize })
  return {
    feed,
    experience,
    listContents: organize.listContents,
    manageFolder: organize.manageFolder,
    updateContent(raw) {
      if (
        raw?.title !== undefined &&
        getContent(z.uuid().parse(raw.contentId)).kind === 'experience'
      ) {
        throw new Problem(409, 'Content metadata is revision-bound.')
      }
      return organize.updateContent(raw)
    },
    updateWorkspace: organize.updateWorkspace,
    changeContentStatus: organize.changeContentStatus,
    ...collaboration,
    ...annotations,
    close: () => db.close(),
    requireWorkspaceOwner(id, owner) {
      if (!db.prepare('SELECT 1 FROM workspace WHERE id=? AND owner=?').get(id, owner)) {
        throw new Problem(404, 'Workspace not found for this owner')
      }
    },
    listWorkspaces(
      query = '',
      limit = 20,
      offset = 0,
      status = 'active',
      owner = null,
      excluded = [],
    ) {
      return db
        .prepare(
          `SELECT * FROM workspace WHERE (?='all' OR status=?)
        AND (? IS NULL OR owner=?)
        AND id NOT IN (SELECT value FROM json_each(?))
        AND instr(folded(title || ' ' || summary || ' ' || tags), folded(?))>0
        ORDER BY updatedAt DESC, id LIMIT ? OFFSET ?`,
        )
        .all(status, status, owner, owner, JSON.stringify([...excluded]), query, limit, offset)
        .map(workspaceDetails)
    },
    createWorkspace(raw, owner = legacyOwner ?? 'loopback') {
      const { title, summary, tags } = workspaceInput.parse(raw)
      const id = randomUUID()
      const now = new Date().toISOString()
      db.prepare(
        'INSERT INTO workspace (id,title,summary,tags,createdAt,updatedAt,owner) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(id, title, summary, JSON.stringify(tags), now, now, owner)
      return workspace(id)
    },
    changeWorkspaceStatus(raw) {
      const { workspaceId, action } = workspaceLifecycleInput.parse(raw)
      const status = action === 'archive' ? 'archived' : 'active'
      return transaction(db, () => {
        const current = workspace(workspaceId)
        if (current.status === status) {
          return current
        }
        db.prepare('UPDATE workspace SET status=?, updatedAt=? WHERE id=?').run(
          status,
          new Date().toISOString(),
          workspaceId,
        )
        return workspace(workspaceId)
      })
    },
    getWorkspace(id, limit = 100, offset = 0) {
      return {
        ...workspace(id),
        folders: organize.folders(id),
        content: db
          .prepare(
            `${currentContents}
        WHERE c.workspaceId=? AND r.id=c.currentRevision AND c.status='active'
        ORDER BY c.rowid LIMIT ? OFFSET ?`,
          )
          .all(id, limit, offset),
      }
    },
    getContent,
    assetMeta(revisionId) {
      const row = db.prepare('SELECT * FROM file_asset WHERE revisionId=?').get(revisionId)
      if (!row) {
        return null
      }
      const { requestKey, sourceReference, ...meta } = row
      return { ...meta, sourceReference: JSON.parse(sourceReference) }
    },
    listFileAssets(workspaceId, limit, offset, includeTrash) {
      workspace(workspaceId)
      return db
        .prepare(
          `${currentContents} JOIN file_asset f ON f.revisionId=r.id
        WHERE c.workspaceId=? AND r.id=c.currentRevision AND (? OR c.status!='trashed')
        ORDER BY c.updatedAt DESC,c.id LIMIT ? OFFSET ?`,
        )
        .all(workspaceId, Number(includeTrash), limit, offset)
    },
    publishFile(input, meta, quotaBytes, persistBlob) {
      return transaction(db, () => {
        workspace(input.workspaceId)
        const prior = db
          .prepare(
            `SELECT r.contentId, f.sha256 FROM file_asset f JOIN revision r ON r.id=f.revisionId
          WHERE f.workspaceId=? AND f.requestKey=?`,
          )
          .get(input.workspaceId, meta.requestKey)
        if (prior) {
          if (prior.sha256 !== meta.sha256) {
            throw new Problem(409, 'Upload request key already used for different bytes.')
          }
          return getContent(prior.contentId)
        }
        const total = db
          .prepare('SELECT coalesce(sum(sizeBytes),0) total FROM file_asset')
          .get().total
        if (total + meta.sizeBytes > quotaBytes) {
          throw new Problem(507, 'Workpane file storage quota exceeded.')
        }
        const id = randomUUID()
        const revisionId = randomUUID()
        const now = new Date().toISOString()
        const source = meta.sourceReference.type
        const folder = input.folderId ?? null
        organize.requireFolder(input.workspaceId, folder)
        organize.requireName(input.workspaceId, folder, meta.filename, null)
        db.prepare(
          `INSERT INTO content (id,workspaceId,title,kind,source,currentRevision,updatedAt,createdAt,folderId)
          VALUES (?,?,?,?,?,?,?,?,?)`,
        ).run(id, input.workspaceId, meta.filename, meta.kind, source, revisionId, now, now, folder)
        db.prepare(
          'INSERT INTO revision (id,contentId,entry,createdAt,title,source) VALUES (?,?,?,?,?,?)',
        ).run(revisionId, id, 'original', now, meta.filename, source)
        db.prepare('INSERT INTO file_asset VALUES (?,?,?,?,?,?,?,?)').run(
          revisionId,
          input.workspaceId,
          meta.requestKey,
          meta.filename,
          meta.mimeType,
          meta.sizeBytes,
          meta.sha256,
          JSON.stringify(meta.sourceReference),
        )
        organize.touch(input.workspaceId, now)
        persistBlob()
        return getContent(id)
      })
    },
    revisions(id) {
      getContent(id)
      return db
        .prepare(
          'SELECT id, title, createdAt FROM revision WHERE contentId=? ORDER BY createdAt DESC, rowid DESC LIMIT 100',
        )
        .all(id)
    },
    listPackageFiles(revisionId) {
      return db
        .prepare(
          'SELECT path,type,hash,length(bytes) AS sizeBytes FROM asset WHERE revisionId=? ORDER BY path',
        )
        .all(revisionId)
    },
    assetCount(revisionId) {
      return db.prepare('SELECT count(*) AS total FROM asset WHERE revisionId=?').get(revisionId)
        .total
    },
    listTextAssets(revisionId) {
      return db
        .prepare(
          `SELECT path, type FROM asset WHERE revisionId=?
        AND (type LIKE 'text/%' OR type='application/json') ORDER BY path`,
        )
        .all(revisionId)
    },
    asset(revisionId, path) {
      const row = db
        .prepare('SELECT type, hash, bytes FROM asset WHERE revisionId=? AND path=?')
        .get(revisionId, path)
      if (!row) {
        throw new Problem(404, 'Asset not found')
      }
      return { ...row, bytes: Buffer.from(row.bytes) }
    },
    publish(raw) {
      const input = publishInput.parse(raw)
      const assets = preparePackage(input)
      if (Boolean(input.contentId) !== Boolean(input.expectedRevision)) {
        throw new Problem(400, 'Updates require a content ID and its expected revision')
      }
      const id = input.contentId ?? randomUUID()
      const revisionId = randomUUID()
      const now = new Date().toISOString()
      transaction(db, () => {
        workspace(input.workspaceId)
        if (input.contentId) {
          const current = getContent(id)
          if (current.workspaceId !== input.workspaceId) {
            throw new Problem(404, 'Content not found in workspace')
          }
          if (current.currentRevision !== input.expectedRevision) {
            throw new Problem(
              409,
              'Revision changed. Read the current revision before publishing again.',
            )
          }
          if (current.kind !== input.kind) {
            throw new Problem(400, 'Content kind cannot change between revisions')
          }
          if (current.status !== 'active') {
            throw new Problem(409, '先恢复内容，再发布修订。')
          }
          const folder = input.folderId === undefined ? current.folderId : input.folderId
          if (folder !== current.folderId || input.title !== current.title) {
            organize.requireFolder(input.workspaceId, folder)
            organize.requireName(input.workspaceId, folder, input.title, id)
          }
          db.prepare(
            'UPDATE content SET title=?, source=?, currentRevision=?, updatedAt=?, folderId=? WHERE id=?',
          ).run(input.title, input.source, revisionId, now, folder, id)
        } else {
          const folder = input.folderId ?? null
          organize.requireFolder(input.workspaceId, folder)
          organize.requireName(input.workspaceId, folder, input.title, id)
          db.prepare(
            `INSERT INTO content (id,workspaceId,title,kind,source,currentRevision,updatedAt,createdAt,folderId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            id,
            input.workspaceId,
            input.title,
            input.kind,
            input.source,
            revisionId,
            now,
            now,
            folder,
          )
        }
        db.prepare(
          'INSERT INTO revision (id,contentId,entry,createdAt,title,source,renderMode) VALUES (?,?,?,?,?,?,?)',
        ).run(revisionId, id, input.entry, now, input.title, input.source, null)
        const addAsset = db.prepare('INSERT INTO asset VALUES (?, ?, ?, ?, ?)')
        for (const asset of assets) {
          addAsset.run(revisionId, asset.path, asset.type, asset.hash, asset.bytes)
        }
        organize.touch(input.workspaceId, now)
      })
      return getContent(id)
    },
  }
}
