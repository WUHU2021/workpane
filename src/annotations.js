import { addInlineReview } from './inline-review.js'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { referenceInput } from './collaboration.js'

const fraction = z.number().min(0).max(1)
const position = { x: fraction, y: fraction }
const bounds = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('point'), ...position }),
    z.object({
      kind: z.literal('rectangle'),
      ...position,
      width: fraction.positive(),
      height: fraction.positive(),
    }),
  ])
  .refine(
    (region) =>
      region.kind === 'point' || (region.x + region.width <= 1 && region.y + region.height <= 1),
    'Rectangle must fit inside the image',
  )
const createInput = z.object({
  reference: referenceInput,
  region: bounds,
  note: z.string().trim().min(1).max(1600),
  requestId: z.uuid(),
})
export const readAnnotationsInput = referenceInput.extend({
  before: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
})

export function addAnnotations(db, getContent, Problem, workspace) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS image_annotation (
      sequence INTEGER PRIMARY KEY,
      id TEXT UNIQUE NOT NULL,
      workspaceId TEXT NOT NULL REFERENCES workspace(id),
      contentId TEXT NOT NULL REFERENCES content(id),
      revisionId TEXT NOT NULL REFERENCES revision(id),
      region TEXT NOT NULL,
      note TEXT NOT NULL,
      author TEXT NOT NULL,
      requestId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      UNIQUE(revisionId, requestId)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS annotation_by_revision ON image_annotation(revisionId, sequence DESC);
  `)
  function validateImage(reference) {
    const image = getContent(reference.contentId, reference.revisionId)
    if (image.workspaceId !== reference.workspaceId || image.kind !== 'image') {
      throw new Problem(404, 'Image revision not found in this workspace')
    }
  }
  function annotation(row) {
    const { id, workspaceId, contentId, revisionId, region, note, author, createdAt } = row
    return {
      id,
      reference: { workspaceId, contentId, revisionId },
      region: JSON.parse(region),
      note,
      author,
      createdAt,
    }
  }
  return {
    ...addInlineReview(db, getContent, workspace, Problem),
    listAnnotations(raw) {
      const { before, limit, ...reference } = readAnnotationsInput.parse(raw)
      validateImage(reference)
      const rows = db
        .prepare(
          `SELECT * FROM image_annotation WHERE revisionId=? AND sequence < ?
        ORDER BY sequence DESC LIMIT ?`,
        )
        .all(reference.revisionId, before ?? Number.MAX_SAFE_INTEGER, limit + 1)
      return {
        annotations: rows.slice(0, limit).map(annotation),
        next: rows.length > limit ? rows[limit - 1].sequence : null,
      }
    },
    createAnnotation(raw, author) {
      const { reference, region, note, requestId } = createInput.parse(raw)
      validateImage(reference)
      const encoded = JSON.stringify(region)
      db.prepare(
        `INSERT INTO image_annotation (id, workspaceId, contentId, revisionId, region, note, author, requestId, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(revisionId, requestId) DO NOTHING`,
      ).run(
        randomUUID(),
        reference.workspaceId,
        reference.contentId,
        reference.revisionId,
        encoded,
        note,
        author,
        requestId,
        new Date().toISOString(),
      )
      const row = db
        .prepare('SELECT * FROM image_annotation WHERE revisionId=? AND requestId=?')
        .get(reference.revisionId, requestId)
      if (row.region !== encoded || row.note !== note || row.author !== author) {
        throw new Problem(409, 'Annotation request ID has already been used with different details')
      }
      return annotation(row)
    },
  }
}
