import { z } from 'zod'

const id = z.uuid()
const target = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('draft'), draftId: id, draftVersion: z.number().int().positive() })
    .strict(),
  z.object({ kind: z.literal('published'), contentId: id, revisionId: id }).strict(),
  z
    .object({
      kind: z.literal('example'),
      example: z.enum([
        'action-home',
        'object-comparison',
        'parameter-calculator',
        'evidence-index',
        'task-linked',
      ]),
    })
    .strict(),
])
const node = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_:$.-]+$/)
export const experienceCaptureAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), target: node }).strict(),
  z.object({ type: z.literal('fill'), target: node, value: z.string().max(1000) }).strict(),
  z.object({ type: z.literal('select'), target: node, value: z.string().max(160) }).strict(),
  z.object({ type: z.literal('check'), target: node, value: z.boolean() }).strict(),
  z.object({ type: z.literal('slide'), target: node, value: z.number().finite() }).strict(),
])
export const experienceCaptureInput = z
  .object({
    target,
    width: z.number().int().min(320).max(1440).default(390),
    height: z.number().int().min(480).max(1080).default(844),
    theme: z.enum(['light', 'dark']).default('light'),
    palette: z.enum(['plum', 'ocean', 'forest', 'amber']).default('plum'),
    locale: z.enum(['zh-CN', 'en-US']).default('zh-CN'),
    sectionId: node.optional(),
    scrollY: z.number().int().min(0).max(40000).default(0),
    actions: z.array(experienceCaptureAction).max(12).default([]),
  })
  .strict()
