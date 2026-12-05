// @ts-check
import { z } from 'zod'
import { artifactSchema } from './catalog.js'
const requestId = z.string().min(1).max(128)
const version = z.number().int().positive()
const uuid = z.uuid()
const draft = { draftId: uuid, expectedVersion: version, requestId }
const reference = { contentId: uuid, revisionId: uuid.optional() }
const state = { contentId: uuid, revisionId: uuid, scope: z.enum(['workspace', 'personal']) }
const reflection = z.string().trim().min(20).max(5000)
const reviewBase = { ...draft, sourceHash: z.string().regex(/^[a-f0-9]{64}$/) }
const scopedReview = z.object({ scope: z.string().min(1), reflection }).strict()
export const experienceSchemas = {
  'experience-draft': z
    .object({
      artifact: artifactSchema,
      baseRevision: z.object({ contentId: uuid, revisionId: uuid }).strict().optional(),
      requestId,
    })
    .strict(),
  'experience-read': z.union([z.object(reference).strict(), z.object({ draftId: uuid }).strict()]),
  'experience-patch': z
    .object({
      ...draft,
      edits: z
        .array(z.object({ statementId: z.string().min(1), source: z.string().nullable() }).strict())
        .max(512)
        .optional(),
      metadata: z
        .object({ title: z.string().min(1).max(180), summary: z.string().max(3000).optional() })
        .strict()
        .optional(),
      stateSchema: artifactSchema.shape.stateSchema.optional(),
      designBrief: artifactSchema.shape.designBrief.optional(),
      calculations: artifactSchema.shape.calculations.removeDefault().optional(),
      sources: artifactSchema.shape.sources.removeDefault().optional(),
      assets: artifactSchema.shape.assets.removeDefault().optional(),
      actions: artifactSchema.shape.actions.removeDefault().optional(),
    })
    .strict(),
  'experience-review': z.union([
    z
      .object({
        ...reviewBase,
        ...scopedReview.shape,
        previewEvidence: z
          .object({
            sourceHash: z.string(),
            viewport: z.number().int().min(320).max(1920),
            observed: z.string().min(20),
          })
          .strict()
          .optional(),
      })
      .strict(),
    z.object({ ...reviewBase, reviews: z.array(scopedReview).min(1).max(529) }).strict(),
  ]),
  'experience-commit': z.object(draft).strict(),
  'experience-abort': z.object(draft).strict(),
  'experience-state-read': z.object(state).strict(),
  'experience-state-patch': z
    .object({
      ...state,
      expectedVersion: z.number().int().nonnegative(),
      requestId,
      changes: z
        .array(
          z
            .object({
              path: z
                .array(
                  z.union([z.string().min(1), z.object({ recordId: z.string().min(1) }).strict()]),
                )
                .min(1)
                .max(20),
              value: z.json(),
            })
            .strict(),
        )
        .min(1)
        .max(512),
    })
    .strict(),
}
/** @param {string} op */
export const experienceOperation = (op) => Object.hasOwn(experienceSchemas, op)
/** @param {string} op */
export const experienceMutation = (op) =>
  experienceOperation(op) && !['experience-read', 'experience-state-read'].includes(op)
