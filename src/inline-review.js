import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { referenceInput } from './collaboration.js'
import { compileProgram } from './experience/engine.js'
import { transaction } from './organization.js'

const uuid = z.uuid()
const text = (max) => z.string().trim().min(1).max(max)
const annotationState = z.enum(['open', 'resolved'])
export const reviewAnchor = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('page') }).strict(),
  z
    .object({
      kind: z.literal('text'),
      quote: text(1200),
      prefix: z.string().max(120),
      suffix: z.string().max(120),
    })
    .strict(),
  z
    .object({
      kind: z.literal('object'),
      anchorId: z.string().regex(/^[A-Za-z_][\w.-]{0,127}$/),
      label: text(160),
    })
    .strict(),
])
const create = z
  .object({ reference: referenceInput, anchor: reviewAnchor, note: text(1600), requestId: uuid })
  .strict()
export const reviewList = z
  .object({
    workspaceId: uuid,
    contentId: uuid.optional(),
    revisionId: uuid.optional(),
    status: annotationState.optional(),
    before: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine(
    (value) => !value.revisionId || Boolean(value.contentId),
    'Supply contentId with revisionId.',
  )
export const reviewGet = z.object({ workspaceId: uuid, id: uuid }).strict()
export const reviewFeed = z
  .object({
    workspaceId: uuid,
    after: z.coerce.number().int().nonnegative().default(0),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
export const reviewUpdate = reviewGet
  .extend({
    requestId: uuid,
    expectedVersion: z.number().int().positive(),
    action: z.enum(['edit', 'reply', 'resolve', 'reopen']),
    note: text(1600).optional(),
    processedRevisionId: uuid.optional(),
  })
  .refine(
    (input) =>
      (input.action === 'edit' || input.action === 'reply') === Boolean(input.note) &&
      (!input.processedRevisionId || input.action === 'reply'),
    'Supply a note for edit or reply, and a processed revision only for reply.',
  )

export function addInlineReview(db, getContent, workspace, Problem) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS inline_review (
      sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, workspaceId TEXT NOT NULL REFERENCES workspace(id),
      contentId TEXT NOT NULL REFERENCES content(id), revisionId TEXT NOT NULL REFERENCES revision(id),
      anchor TEXT NOT NULL, note TEXT NOT NULL, author TEXT NOT NULL, verified INTEGER NOT NULL,
      version INTEGER NOT NULL, status TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS inline_review_content ON inline_review(workspaceId,contentId,sequence DESC);
    CREATE TABLE IF NOT EXISTS inline_review_change (
      sequence INTEGER PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspace(id),
      reviewId TEXT NOT NULL REFERENCES inline_review(id), kind TEXT NOT NULL, actor TEXT NOT NULL,
      verified INTEGER NOT NULL, note TEXT, processedRevisionId TEXT REFERENCES revision(id), at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS inline_review_feed ON inline_review_change(workspaceId,sequence);
    CREATE INDEX IF NOT EXISTS inline_review_changes ON inline_review_change(reviewId,sequence);
    CREATE TABLE IF NOT EXISTS inline_review_request (
      actor TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY(actor,id)
    ) STRICT;
  `)
  const exact = (workspaceId, contentId, revisionId) => {
    const result = getContent(contentId, revisionId)
    if (
      result.workspaceId !== workspaceId ||
      result.status === 'trashed' ||
      !['markdown', 'experience'].includes(result.kind)
    ) {
      throw new Problem(404, 'Review content is unavailable in this workspace.')
    }
    return result
  }
  const authorName = (actor) =>
    actor.startsWith('tailnet:')
      ? actor.slice(8)
      : actor === 'local-token'
        ? 'Native MCP'
        : '本机浏览器'
  const summary = (row, actor) => ({
    id: row.id,
    reference: {
      workspaceId: row.workspaceId,
      contentId: row.contentId,
      revisionId: row.revisionId,
    },
    anchor: JSON.parse(row.anchor),
    note: row.note,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    author: authorName(row.author),
    verified: Boolean(row.verified),
    canEdit: actor.id === row.author,
  })
  const change = (row) => ({
    sequence: row.sequence,
    id: row.reviewId,
    kind: row.kind,
    actor: authorName(row.actor),
    verified: Boolean(row.verified),
    note: row.note,
    processedRevisionId: row.processedRevisionId,
    at: row.at,
  })
  function load(workspaceId, id) {
    const row = db
      .prepare('SELECT * FROM inline_review WHERE workspaceId=? AND id=?')
      .get(workspaceId, id)
    if (!row) {
      throw new Problem(404, 'Review not found.')
    }
    exact(workspaceId, row.contentId, row.revisionId)
    return row
  }
  function save(actor, input, kind, fn) {
    return transaction(db, () => {
      const data = JSON.stringify([kind, input])
      const previous = db
        .prepare('SELECT * FROM inline_review_request WHERE actor=? AND id=?')
        .get(actor.id, input.requestId)
      if (previous) {
        if (previous.data !== data) {
          throw new Problem(409, 'Review request ID already used.')
        }
        return JSON.parse(previous.result)
      }
      const result = fn(new Date().toISOString())
      db.prepare('INSERT INTO inline_review_request VALUES (?,?,?,?)').run(
        actor.id,
        input.requestId,
        data,
        JSON.stringify(result),
      )
      return result
    })
  }
  function history(workspaceId, id, actor, kind, note, ref, at) {
    db.prepare(
      `INSERT INTO inline_review_change (workspaceId,reviewId,kind,actor,verified,note,processedRevisionId,at)
      VALUES (?,?,?,?,?,?,?,?)`,
    ).run(workspaceId, id, kind, actor.id, Number(actor.verified), note, ref, at)
  }
  return {
    createReview(raw, actor) {
      const input = create.parse(raw)
      const { workspaceId, contentId, revisionId } = input.reference
      const content = exact(workspaceId, contentId, revisionId)
      if (content.kind === 'experience') {
        const row = db
          .prepare('SELECT artifact FROM experience_revision WHERE id=?')
          .get(revisionId)
        const artifact = JSON.parse(row.artifact)
        const object =
          input.anchor.kind === 'object' &&
          compileProgram(artifact.program, { stateSchema: artifact.stateSchema }).index.find(
            (s) => s.id === input.anchor.anchorId,
          )
        if (input.anchor.kind === 'text' || (input.anchor.kind === 'object' && !object)) {
          throw new Problem(400, 'Choose a stable object or page in this Experience revision.')
        }
      }
      return save(actor, input, 'create', (at) => {
        const id = randomUUID()
        db.prepare(
          `INSERT INTO inline_review
          (id,workspaceId,contentId,revisionId,anchor,note,author,verified,version,status,createdAt,updatedAt)
          VALUES (?,?,?,?,?,?,?,?,1,'open',?,?)`,
        ).run(
          id,
          workspaceId,
          contentId,
          revisionId,
          JSON.stringify(input.anchor),
          input.note,
          actor.id,
          Number(actor.verified),
          at,
          at,
        )
        history(workspaceId, id, actor, 'create', input.note, null, at)
        return summary(load(workspaceId, id), actor)
      })
    },
    listReviews(raw, actor) {
      const { workspaceId, contentId, revisionId, status, before, limit } = reviewList.parse(raw)
      workspace(workspaceId)
      if (contentId) {
        exact(workspaceId, contentId, revisionId)
      }
      const rows = db
        .prepare(
          `SELECT a.* FROM inline_review a JOIN content c ON c.id=a.contentId
        WHERE a.workspaceId=? AND c.status!='trashed' AND a.sequence<? AND (? IS NULL OR a.contentId=?)
          AND (? IS NULL OR a.revisionId=?) AND (? IS NULL OR a.status=?) ORDER BY a.sequence DESC LIMIT ?`,
        )
        .all(
          workspaceId,
          before ?? Number.MAX_SAFE_INTEGER,
          contentId ?? null,
          contentId ?? null,
          revisionId ?? null,
          revisionId ?? null,
          status ?? null,
          status ?? null,
          limit + 1,
        )
      const openCount = contentId
        ? db
            .prepare(
              `SELECT count(*) AS n FROM inline_review WHERE workspaceId=? AND contentId=?
        AND (? IS NULL OR revisionId=?) AND status='open'`,
            )
            .get(workspaceId, contentId, revisionId ?? null, revisionId ?? null).n
        : null
      return {
        items: rows.slice(0, limit).map((row) => summary(row, actor)),
        next: rows.length > limit ? rows[limit - 1].sequence : null,
        openCount,
      }
    },
    getReview(raw, actor) {
      const { workspaceId, id } = reviewGet.parse(raw)
      const row = load(workspaceId, id)
      return {
        ...summary(row, actor),
        history: db
          .prepare(
            `SELECT * FROM inline_review_change WHERE reviewId=?
        ORDER BY sequence DESC LIMIT 100`,
          )
          .all(id)
          .reverse()
          .map(change),
      }
    },
    readReviewChanges(raw) {
      const { workspaceId, after, limit } = reviewFeed.parse(raw)
      workspace(workspaceId)
      const rows = db
        .prepare(
          `SELECT ch.* FROM inline_review_change ch JOIN inline_review a ON a.id=ch.reviewId
        JOIN content c ON c.id=a.contentId WHERE ch.workspaceId=? AND ch.sequence>? AND c.status!='trashed'
        ORDER BY ch.sequence LIMIT ?`,
        )
        .all(workspaceId, after, limit + 1)
      const items = rows.slice(0, limit)
      return {
        items: items.map(change),
        next: items.at(-1)?.sequence ?? after,
        hasMore: rows.length > limit,
      }
    },
    updateReview(raw, actor) {
      const input = reviewUpdate.parse(raw)
      const { workspaceId, id, action, note, processedRevisionId, expectedVersion } = input
      return save(actor, input, 'update', (at) => {
        const row = load(workspaceId, id)
        if (row.version !== expectedVersion) {
          throw new Problem(409, 'Review changed. Reload the latest version.')
        }
        if (action === 'edit' && row.author !== actor.id) {
          throw new Problem(403, 'Only the original author can edit this note.')
        }
        if (processedRevisionId) {
          exact(workspaceId, row.contentId, processedRevisionId)
        }
        const status = action === 'resolve' ? 'resolved' : action === 'reopen' ? 'open' : row.status
        db.prepare(
          'UPDATE inline_review SET note=?,status=?,version=version+1,updatedAt=? WHERE id=?',
        ).run(action === 'edit' ? note : row.note, status, at, id)
        history(workspaceId, id, actor, action, note ?? null, processedRevisionId ?? null, at)
        return summary(load(workspaceId, id), actor)
      })
    },
  }
}
