import { randomUUID } from 'node:crypto'
import {
  listContentsInput,
  manageFolderInput,
  updateContentInput,
  updateWorkspaceInput,
  contentLifecycleInput,
} from './organization-input.js'

const folded = (value) => value.normalize('NFC').toLowerCase()
export const currentContents = `SELECT c.id, c.workspaceId, c.title, c.kind, c.source, c.currentRevision, c.folderId, r.renderMode,
  c.createdAt, c.updatedAt, c.status, r.id AS revisionId, r.entry, r.createdAt AS publishedAt
  FROM content c JOIN revision r ON r.contentId=c.id`

export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = operation()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function initOrganization(db) {
  db.function('folded', { deterministic: true }, folded)
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS folder (
      id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspace(id),
      parentId TEXT REFERENCES folder(id), name TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    ) STRICT;`)
    if (
      !db.prepare("SELECT 1 FROM pragma_table_info('workspace') WHERE name='homeContentId'").get()
    ) {
      db.exec('ALTER TABLE workspace ADD COLUMN homeContentId TEXT REFERENCES content(id)')
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('workspace') WHERE name='owner'").get()) {
      db.exec('ALTER TABLE workspace ADD COLUMN owner TEXT')
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('workspace') WHERE name='icon'").get()) {
      db.exec('ALTER TABLE workspace ADD COLUMN icon TEXT')
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('workspace') WHERE name='status'").get()) {
      db.exec(
        "ALTER TABLE workspace ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived'))",
      )
    }
    db.exec(
      'CREATE INDEX IF NOT EXISTS workspace_owner_status ON workspace(owner,status,updatedAt)',
    )
    db.exec('CREATE INDEX IF NOT EXISTS revision_content_created ON revision(contentId,createdAt)')
    if (!db.prepare("SELECT 1 FROM pragma_table_info('revision') WHERE name='renderMode'").get()) {
      db.exec("ALTER TABLE revision ADD COLUMN renderMode TEXT CHECK (renderMode IN ('rich'))")
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('content') WHERE name='createdAt'").get()) {
      db.exec(`ALTER TABLE content ADD COLUMN createdAt TEXT;
        ALTER TABLE content ADD COLUMN folderId TEXT;
        ALTER TABLE content ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','trashed'));
        UPDATE content SET createdAt=coalesce((SELECT min(createdAt) FROM revision WHERE revision.contentId=content.id),updatedAt);`)
    }
    db.exec(`CREATE INDEX IF NOT EXISTS folder_workspace_parent ON folder(workspaceId,parentId);
      CREATE INDEX IF NOT EXISTS content_workspace_status_folder ON content(workspaceId,status,folderId);`)
  })
}

export function organization(db, workspace, getContent, Problem) {
  const touch = (id, now) => db.prepare('UPDATE workspace SET updatedAt=? WHERE id=?').run(now, id)
  const folders = (workspaceId) =>
    db.prepare('SELECT * FROM folder WHERE workspaceId=? ORDER BY id').all(workspaceId)
  const findFolder = (workspaceId, id) =>
    db.prepare('SELECT * FROM folder WHERE workspaceId=? AND id=?').get(workspaceId, id)
  const requireFolder = (workspaceId, id) => {
    if (id === null) {
      return null
    }
    const target = findFolder(workspaceId, id)
    if (!target) {
      throw new Problem(404, '目标文件夹不在此工作空间。')
    }
    return target
  }
  const requireContent = (workspaceId, id) => {
    const row = getContent(id)
    if (row.workspaceId !== workspaceId) {
      throw new Problem(404, '此工作空间没有该内容。')
    }
    return row
  }
  function requireName(workspaceId, parentId, name, id) {
    const otherFolder = db
      .prepare(
        `SELECT 1 FROM folder WHERE workspaceId=? AND parentId IS ?
      AND folded(name)=? AND id IS NOT ?`,
      )
      .get(workspaceId, parentId, folded(name), id)
    const otherContent = db
      .prepare(
        `SELECT 1 FROM content WHERE workspaceId=? AND folderId IS ? AND status='active'
      AND folded(title)=? AND id IS NOT ?`,
      )
      .get(workspaceId, parentId, folded(name), id)
    if (otherFolder || otherContent) {
      throw new Problem(409, '此位置已有同名项目。')
    }
  }
  function listContents(raw) {
    const input = listContentsInput.parse(raw)
    workspace(input.workspaceId)
    const clauses = ['c.workspaceId=?', 'r.id=c.currentRevision']
    const args = [input.workspaceId]
    const states = [
      'active',
      ...(input.includeArchived ? ['archived'] : []),
      ...(input.includeTrash ? ['trashed'] : []),
    ]
    clauses.push('c.status IN (' + states.map(() => '?').join(',') + ')')
    args.push(...states)
    if (input.folderId !== undefined) {
      requireFolder(input.workspaceId, input.folderId)
      clauses.push('c.folderId IS ?')
      args.push(input.folderId)
    }
    if (input.search) {
      clauses.push('instr(folded(c.title),?)>0')
      args.push(folded(input.search))
    }
    const column = { name: 'folded(c.title)', createdAt: 'c.createdAt', updatedAt: 'c.updatedAt' }[
      input.sortBy
    ]
    const rows = db
      .prepare(
        `${currentContents} WHERE ${clauses.join(' AND ')}
      ORDER BY ${column} ${input.sortDirection === 'asc' ? 'ASC' : 'DESC'}, folded(c.title) ASC, c.id ASC
      LIMIT ? OFFSET ?`,
      )
      .all(...args, input.limit + 1, input.offset)
    const nextOffset = rows.length > input.limit ? input.offset + input.limit : null
    const index = new Map(folders(input.workspaceId).map((folder) => [folder.id, folder]))
    const content = rows.slice(0, input.limit).map((item) => {
      const path = []
      for (let parent = index.get(item.folderId); parent; parent = index.get(parent.parentId)) {
        path.unshift(parent.name)
      }
      return { ...item, path }
    })
    return { content, nextOffset }
  }
  function manageFolder(raw) {
    const input = manageFolderInput.parse(raw)
    const { workspaceId, action, folderId } = input
    return transaction(db, () => {
      workspace(workspaceId)
      const now = new Date().toISOString()
      if (action === 'create') {
        requireFolder(workspaceId, input.parentId)
        const id = randomUUID()
        requireName(workspaceId, input.parentId, input.name, id)
        db.prepare('INSERT INTO folder VALUES (?,?,?,?,?,?)').run(
          id,
          workspaceId,
          input.parentId,
          input.name,
          now,
          now,
        )
        touch(workspaceId, now)
        return findFolder(workspaceId, id)
      }
      const folder = requireFolder(workspaceId, folderId)
      if (action === 'delete') {
        const child = db.prepare('SELECT 1 FROM folder WHERE parentId=?').get(folderId)
        const item = db
          .prepare("SELECT 1 FROM content WHERE folderId=? AND status='active'")
          .get(folderId)
        if (child || item) {
          throw new Problem(409, '文件夹非空。请先移出内容或归档其中的文档，并处理子文件夹。')
        }
        db.prepare('DELETE FROM folder WHERE id=?').run(folderId)
        touch(workspaceId, now)
        return { id: folderId, deleted: true }
      }
      const parentId = action === 'move' ? input.parentId : folder.parentId
      const name = action === 'rename' ? input.name : folder.name
      if (parentId === folder.parentId && name === folder.name) {
        return folder
      }
      for (
        let parent = requireFolder(workspaceId, parentId);
        parent;
        parent = findFolder(workspaceId, parent.parentId)
      ) {
        if (parent.id === folderId) {
          throw new Problem(409, '不能将文件夹移入自己或下级文件夹。')
        }
      }
      requireName(workspaceId, parentId, name, folderId)
      db.prepare('UPDATE folder SET name=?,parentId=?,updatedAt=? WHERE id=?').run(
        name,
        parentId,
        now,
        folderId,
      )
      touch(workspaceId, now)
      return findFolder(workspaceId, folderId)
    })
  }
  function updateContent(raw) {
    const input = updateContentInput.parse(raw)
    return transaction(db, () => {
      const row = requireContent(input.workspaceId, input.contentId)
      if (row.status !== 'active') {
        throw new Problem(409, '先恢复内容，再重命名或移动。')
      }
      const folderId = input.folderId === undefined ? row.folderId : input.folderId
      const title = input.title ?? row.title
      if (folderId === row.folderId && title === row.title) {
        return row
      }
      requireFolder(row.workspaceId, folderId)
      requireName(row.workspaceId, folderId, title, row.id)
      const now = new Date().toISOString()
      db.prepare('UPDATE content SET title=?,folderId=?,updatedAt=? WHERE id=?').run(
        title,
        folderId,
        now,
        row.id,
      )
      touch(row.workspaceId, now)
      return getContent(row.id)
    })
  }
  function updateWorkspace(raw) {
    const input = updateWorkspaceInput.parse(raw)
    return transaction(db, () => {
      const current = workspace(input.workspaceId)
      const homeContentId =
        input.homeContentId === undefined ? current.homeContentId : input.homeContentId
      const icon = input.icon === undefined ? current.icon : input.icon
      const sameHome = current.homeContentId === homeContentId
      if (sameHome && JSON.stringify(icon) === JSON.stringify(current.icon)) {
        return current
      }
      if (!sameHome && homeContentId) {
        const row = requireContent(input.workspaceId, homeContentId)
        if (row.status !== 'active') {
          throw new Problem(409, '请选择可用的内容作为主页。')
        }
      }
      db.prepare('UPDATE workspace SET homeContentId=?,icon=?,updatedAt=? WHERE id=?').run(
        homeContentId,
        icon === null ? null : JSON.stringify(icon),
        new Date().toISOString(),
        input.workspaceId,
      )
      return workspace(input.workspaceId)
    })
  }
  function changeContentStatus(raw) {
    const input = contentLifecycleInput.parse(raw)
    return transaction(db, () => {
      const row = requireContent(input.workspaceId, input.contentId)
      const status = { archive: 'archived', trash: 'trashed', restore: 'active' }[input.action]
      if (row.status === status) {
        return { ...row, restoredToRoot: false }
      }
      if (row.status === 'trashed' && status === 'archived') {
        throw new Problem(409, '先从废纸篓恢复内容，再归档。')
      }
      const now = new Date().toISOString()
      const home = workspace(row.workspaceId).homeContentId === row.id
      if (home && status !== 'active') {
        if (!input.clearHome) {
          throw new Problem(409, '这是当前工作空间主页。请确认清除主页后再继续。')
        }
        db.prepare('UPDATE workspace SET homeContentId=NULL WHERE id=?').run(row.workspaceId)
      }
      const restoredToRoot =
        status === 'active' && Boolean(row.folderId && !findFolder(row.workspaceId, row.folderId))
      const destination = restoredToRoot ? null : row.folderId
      if (status === 'active') {
        try {
          requireName(row.workspaceId, destination, row.title, row.id)
        } catch (error) {
          if (error.status !== 409) {
            throw error
          }
          throw new Problem(409, '恢复位置已有同名项目。请先重命名或移走当前项目。')
        }
      }
      db.prepare('UPDATE content SET status=?,folderId=?,updatedAt=? WHERE id=?').run(
        status,
        destination,
        now,
        row.id,
      )
      touch(row.workspaceId, now)
      return { ...getContent(row.id), restoredToRoot }
    })
  }
  return {
    touch,
    folders,
    requireFolder,
    requireName,
    listContents,
    manageFolder,
    updateContent,
    updateWorkspace,
    changeContentStatus,
  }
}
