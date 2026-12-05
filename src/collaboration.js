import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const uuid = z.uuid()
const pane = z.union([z.literal(1), z.literal(2)])
const label = z.string().trim().min(1).max(80)
const key = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/)
export const referenceInput = z.object({ workspaceId: uuid, contentId: uuid, revisionId: uuid })
export const contextInput = z.object({
  workspaceId: uuid,
  contentId: uuid.optional(),
  stateKey: key.optional(),
})
export const stateInput = z.object({
  workspaceId: uuid,
  contentId: uuid.optional(),
  key,
  value: z.json(),
  expectedVersion: z.number().int().min(0),
})
const selectionValue = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), quote: z.string().trim().min(1).max(1500) }),
  z.object({ kind: z.literal('item'), id: z.string().trim().min(1).max(120), label }),
])
export const selectionInput = z.object({
  clientId: uuid,
  secret: uuid,
  pane,
  reference: referenceInput,
  selection: selectionValue.nullable(),
})
export const sessionInput = z.object({
  clientId: uuid,
  secret: uuid,
  workspaceId: uuid,
  views: z
    .array(z.object({ pane, reference: referenceInput.nullable() }))
    .min(1)
    .max(2),
  acknowledged: uuid.optional(),
})
export const showInput = z
  .object({
    reference: referenceInput,
    clientId: uuid.optional(),
    pane: pane.optional(),
  })
  .refine(
    (input) => Boolean(input.clientId) === Boolean(input.pane),
    'Specify both the client and pane or neither',
  )
export const messageInput = z.object({
  workspaceId: uuid,
  sender: label,
  summary: z.string().trim().min(1).max(1600),
  refs: z.array(referenceInput).max(8).default([]),
  replyTo: uuid.optional(),
  dedupeId: uuid,
})
export const readMessagesInput = z.object({
  workspaceId: uuid,
  before: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(15),
})

export function addCollaboration(db, workspace, getContent, Problem) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shared_state (
      workspaceId TEXT NOT NULL REFERENCES workspace(id), scopeId TEXT NOT NULL,
      key TEXT NOT NULL, value TEXT NOT NULL, version INTEGER NOT NULL, updatedAt TEXT NOT NULL,
      PRIMARY KEY(workspaceId, scopeId, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS workspace_message (
      sequence INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, workspaceId TEXT NOT NULL REFERENCES workspace(id),
      sender TEXT NOT NULL, summary TEXT NOT NULL, refs TEXT NOT NULL,
      replyTo TEXT REFERENCES workspace_message(id), dedupeId TEXT NOT NULL, createdAt TEXT NOT NULL,
      UNIQUE(workspaceId, dedupeId)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS message_by_workspace ON workspace_message(workspaceId, sequence DESC);
    CREATE TABLE IF NOT EXISTS view_selection (
      clientId TEXT NOT NULL, pane INTEGER NOT NULL, workspaceId TEXT NOT NULL REFERENCES workspace(id),
      contentId TEXT NOT NULL REFERENCES content(id), revisionId TEXT NOT NULL REFERENCES revision(id),
      value TEXT NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY(clientId, pane)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS selection_by_workspace ON view_selection(workspaceId, updatedAt DESC);
  `)
  const checkReference = (reference) => {
    const content = getContent(reference.contentId, reference.revisionId)
    if (content.workspaceId !== reference.workspaceId) {
      throw new Problem(404, 'Content revision does not belong to this workspace')
    }
    return content
  }
  const scope = (workspaceId, contentId) => {
    workspace(workspaceId)
    if (contentId && getContent(contentId).workspaceId !== workspaceId) {
      throw new Problem(404, 'State content does not belong to this workspace')
    }
    return contentId ?? workspaceId
  }
  const stateMetadata = (workspaceId, scopeId) =>
    db
      .prepare(
        `SELECT key, version, updatedAt FROM shared_state
    WHERE workspaceId=? AND scopeId=? ORDER BY updatedAt DESC, key LIMIT 50`,
      )
      .all(workspaceId, scopeId)
  const getState = (workspaceId, scopeId, key) => {
    const row = db
      .prepare(
        'SELECT key, value, version, updatedAt FROM shared_state WHERE workspaceId=? AND scopeId=? AND key=?',
      )
      .get(workspaceId, scopeId, key)
    return row
      ? { ...row, value: JSON.parse(row.value) }
      : { key, value: null, version: 0, updatedAt: null }
  }
  const message = ({ refs, ...row }) => ({ ...row, refs: JSON.parse(refs) })
  return {
    checkReference,
    readContext(raw) {
      const { workspaceId, contentId, stateKey } = contextInput.parse(raw)
      const scopeId = scope(workspaceId, contentId)
      const selections = db
        .prepare(
          `SELECT * FROM view_selection WHERE workspaceId=?
        AND (? IS NULL OR contentId=?) ORDER BY updatedAt DESC, clientId LIMIT 20`,
        )
        .all(workspaceId, contentId ?? null, contentId ?? null)
        .map(({ value, contentId, workspaceId, revisionId, ...row }) => ({
          ...row,
          selection: JSON.parse(value),
          reference: { workspaceId, contentId, revisionId },
        }))
      return {
        keys: stateMetadata(workspaceId, scopeId),
        state: stateKey ? getState(workspaceId, scopeId, stateKey) : undefined,
        selections,
      }
    },
    readState(raw) {
      const { workspaceId, contentId, stateKey } = contextInput
        .required({ stateKey: true })
        .parse(raw)
      return getState(workspaceId, scope(workspaceId, contentId), stateKey)
    },
    writeState(raw, composition = false) {
      const nested = [[raw?.value, 0]]
      while (nested.length) {
        const [part, depth] = nested.pop()
        if (depth > 24) {
          throw new Problem(400, 'State JSON exceeds 24 levels of nesting')
        }
        if (part && typeof part === 'object') {
          for (const child of Object.values(part)) {
            nested.push([child, depth + 1])
          }
        }
      }
      const { workspaceId, contentId, key, value, expectedVersion } = stateInput.parse(raw)
      if ((key === 'composition.saved' || key === 'experience.saved') && !composition) {
        throw new Problem(403, 'Use the typed content state command.')
      }
      const scopeId = scope(workspaceId, contentId)
      const encoded = JSON.stringify(value)
      if (Buffer.byteLength(encoded) > 16_384) {
        throw new Problem(413, 'State value exceeds 16 KiB')
      }
      const now = new Date().toISOString()
      let changes
      if (expectedVersion === 0) {
        const count = db
          .prepare('SELECT count(*) AS count FROM shared_state WHERE workspaceId=? AND scopeId=?')
          .get(workspaceId, scopeId).count
        if (count >= 200 && getState(workspaceId, scopeId, key).version === 0) {
          throw new Problem(409, 'State scope has reached the key limit')
        }
        changes = db
          .prepare(
            `INSERT INTO shared_state VALUES (?, ?, ?, ?, 1, ?)
          ON CONFLICT(workspaceId, scopeId, key) DO NOTHING`,
          )
          .run(workspaceId, scopeId, key, encoded, now).changes
      } else {
        changes = db
          .prepare(
            `UPDATE shared_state SET value=?, version=version+1, updatedAt=?
          WHERE workspaceId=? AND scopeId=? AND key=? AND version=?`,
          )
          .run(encoded, now, workspaceId, scopeId, key, expectedVersion).changes
      }
      if (!changes) {
        throw new Problem(409, 'State changed. Read its current version before saving again.')
      }
      return getState(workspaceId, scopeId, key)
    },
    saveSelection({ clientId, pane, reference, selection }) {
      const { workspaceId, contentId, revisionId } = reference
      if (selection === null) {
        db.prepare('DELETE FROM view_selection WHERE clientId=? AND pane=?').run(clientId, pane)
        return { selection: null }
      }
      const updatedAt = new Date().toISOString()
      db.prepare(
        `INSERT INTO view_selection VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(clientId, pane) DO UPDATE SET workspaceId=excluded.workspaceId,
          contentId=excluded.contentId, revisionId=excluded.revisionId, value=excluded.value, updatedAt=excluded.updatedAt`,
      ).run(
        clientId,
        pane,
        workspaceId,
        contentId,
        revisionId,
        JSON.stringify(selection),
        updatedAt,
      )
      return { clientId, pane, reference, selection, updatedAt }
    },
    sendMessage(raw) {
      const { workspaceId, sender, summary, refs, replyTo, dedupeId } = messageInput.parse(raw)
      workspace(workspaceId)
      for (const reference of refs) {
        checkReference(reference)
      }
      if (
        replyTo &&
        !db
          .prepare('SELECT id FROM workspace_message WHERE workspaceId=? AND id=?')
          .get(workspaceId, replyTo)
      ) {
        throw new Problem(404, 'Reply target does not belong to this workspace')
      }
      const encoded = JSON.stringify(refs)
      db.prepare(
        `INSERT INTO workspace_message (id, workspaceId, sender, summary, refs, replyTo, dedupeId, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(workspaceId, dedupeId) DO NOTHING`,
      ).run(
        randomUUID(),
        workspaceId,
        sender,
        summary,
        encoded,
        replyTo ?? null,
        dedupeId,
        new Date().toISOString(),
      )
      const result = db
        .prepare('SELECT * FROM workspace_message WHERE workspaceId=? AND dedupeId=?')
        .get(workspaceId, dedupeId)
      if (
        result.sender !== sender ||
        result.summary !== summary ||
        result.refs !== encoded ||
        result.replyTo !== (replyTo ?? null)
      ) {
        throw new Problem(409, 'Message dedupe ID has already been used with different content')
      }
      return message(result)
    },
    getMessages(raw) {
      const { workspaceId, before, limit } = readMessagesInput.parse(raw)
      workspace(workspaceId)
      const rows = db
        .prepare(
          `SELECT * FROM workspace_message WHERE workspaceId=? AND sequence < ?
        ORDER BY sequence DESC LIMIT ?`,
        )
        .all(workspaceId, before ?? Number.MAX_SAFE_INTEGER, limit + 1)
      return {
        messages: rows.slice(0, limit).map(message),
        next: rows.length > limit ? rows[limit - 1].sequence : null,
      }
    },
  }
}

const sessionTTL = 30_000
const sameReference = (a, b) =>
  a?.workspaceId === b.workspaceId && a.contentId === b.contentId && a.revisionId === b.revisionId
export function createSessions(store, Problem) {
  const clients = new Map()
  function get(clientId) {
    const client = clients.get(clientId)
    if (client && client.lastSeen + sessionTTL > Date.now()) {
      return client
    }
    clients.delete(clientId)
    return null
  }
  function liveClients(workspaceId) {
    return [...clients.keys()].map(get).filter((client) => client?.workspaceId === workspaceId)
  }
  function verify(input, principal) {
    const client = get(input.clientId)
    if (!client || client.secret !== input.secret || client.principal !== principal) {
      throw new Problem(404, 'Display session expired or unavailable')
    }
    return client
  }
  return {
    start(principal) {
      for (const id of clients.keys()) {
        get(id)
      }
      if (clients.size >= 200) {
        throw new Problem(429, 'Too many live display sessions')
      }
      const clientId = randomUUID()
      const secret = randomUUID()
      clients.set(clientId, { clientId, secret, principal, lastSeen: Date.now(), views: [] })
      return { clientId, secret }
    },
    poll(raw, principal) {
      const input = sessionInput.parse(raw)
      const client = verify(input, principal)
      store.getWorkspace(input.workspaceId, 0)
      if (new Set(input.views.map((view) => view.pane)).size !== input.views.length) {
        throw new Problem(400, 'Duplicate display pane')
      }
      for (const { reference } of input.views) {
        if (!reference) {
          continue
        }
        if (reference.workspaceId !== input.workspaceId) {
          throw new Problem(400, 'View is in another workspace')
        }
        store.checkReference(reference)
      }
      if (
        client.workspaceId !== input.workspaceId ||
        client.command?.id === input.acknowledged ||
        !input.views.some((view) => view.pane === client.command?.pane) ||
        client.command?.expiresAt < Date.now()
      ) {
        delete client.command
      }
      Object.assign(client, {
        workspaceId: input.workspaceId,
        lastSeen: Date.now(),
        views: input.views,
      })
      return { command: client.command ?? null }
    },
    setSelection(raw, principal) {
      const input = selectionInput.parse(raw)
      const client = verify(input, principal)
      const view = client.views.find((view) => view.pane === input.pane)
      if (!sameReference(view?.reference, input.reference)) {
        throw new Problem(409, 'Selection does not match the displayed revision')
      }
      return store.saveSelection(input)
    },
    context(workspaceId, principal) {
      return liveClients(workspaceId)
        .filter((client) => principal === undefined || client.principal === principal)
        .map(({ clientId, lastSeen, views }) => ({ clientId, lastSeen, views }))
    },
    show(raw, link, principal) {
      const input = showInput.parse(raw)
      const content = store.checkReference(input.reference)
      const client = input.clientId && get(input.clientId)
      if (
        !client ||
        (principal !== undefined && client.principal !== principal) ||
        client.workspaceId !== input.reference.workspaceId ||
        !client.views.some((view) => view.pane === input.pane)
      ) {
        return { status: 'link', link: link(content) }
      }
      if (client.command?.expiresAt > Date.now()) {
        throw new Problem(409, 'The target browser has a pending display request')
      }
      client.command = {
        id: randomUUID(),
        reference: input.reference,
        pane: input.pane,
        expiresAt: Date.now() + 15_000,
      }
      return { status: 'queued', clientId: client.clientId, pane: input.pane, link: link(content) }
    },
  }
}
