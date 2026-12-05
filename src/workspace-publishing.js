import { z } from 'zod'
import { Problem } from './store.js'
import { folderId, title } from './organization-input.js'

const body = z
  .string()
  .refine(
    (value) => value.trim().length > 0 && Buffer.byteLength(value) <= 24_000,
    'Expected 1–24,000 bytes of document text',
  )
const identity = z.object({ contentId: z.uuid() })
const readInput = identity.extend({ revisionId: z.uuid().optional() }).strict()
const publishInput = z
  .object({ title, kind: z.enum(['markdown', 'text']), text: body, folderId: folderId.optional() })
  .strict()
const updateInput = identity
  .extend({
    title: title.optional(),
    folderId: folderId.optional(),
    text: body.optional(),
    expectedRevision: z.uuid().optional(),
  })
  .strict()
  .refine(
    (input) => (input.text === undefined) === (input.expectedRevision === undefined),
    'Provide text and expectedRevision together.',
  )

export function workspacePublishing(store, workspaceId) {
  const withLink = (record) => ({
    ...record,
    link: '/w/' + workspaceId + '?content=' + record.id + '&revision=' + record.revisionId,
  })
  function document(contentId, revisionId) {
    const record = store.getContent(contentId, revisionId)
    if (record.workspaceId !== workspaceId) {
      throw new Problem(404, 'Content not found in workspace')
    }
    return record
  }
  return {
    publish(raw) {
      const { title, kind, text, folderId } = publishInput.parse(raw)
      const entry = kind === 'markdown' ? 'document.md' : 'document.txt'
      return withLink(
        store.publish({
          workspaceId,
          title,
          kind,
          folderId,
          entry,
          files: [{ path: entry, data: text }],
        }),
      )
    },
    update(raw) {
      const { contentId, text, expectedRevision, ...changes } = updateInput.parse(raw)
      const current = document(contentId)
      if (text === undefined) {
        return withLink(store.updateContent({ workspaceId, contentId, ...changes }))
      }
      if (
        !['markdown', 'text'].includes(current.kind) ||
        store.assetCount(expectedRevision) !== 1
      ) {
        throw new Problem(409, 'Only single-file reading documents can be edited here')
      }
      if (current.currentRevision !== expectedRevision) {
        throw new Problem(409, 'Read the current revision before updating')
      }
      const { kind, entry, source, title } = current
      return withLink(
        store.publish({
          workspaceId,
          contentId,
          ...changes,
          title: changes.title ?? title,
          kind,
          source,
          entry,
          expectedRevision,
          files: [{ path: entry, data: text }],
        }),
      )
    },
    read(raw) {
      const { contentId, revisionId } = readInput.parse(raw)
      const record = document(contentId, revisionId)
      if (!['markdown', 'text'].includes(record.kind) || record.status === 'trashed') {
        return withLink(record)
      }
      const { bytes } = store.asset(record.revisionId, record.entry)
      if (bytes.length > 24_000) {
        throw new Problem(413, 'Document exceeds the scoped read limit')
      }
      return { ...withLink(record), text: bytes.toString('utf8') }
    },
  }
}
