import { z } from 'zod/v4'
import { markReactive } from '@openuidev/lang-core'
const reactive = (s) => {
  markReactive(s)
  return s
}
const tone = z.enum(['neutral', 'accent', 'success', 'warning', 'danger']).default('neutral')
const factValue = z.union([z.string(), z.number().finite()]).nullable().default(null)
const factIcon = z.enum(['info', 'date', 'amount', 'time', 'check', 'warning']).optional()
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const d = new Date(`${value}T00:00:00Z`)
    return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value
  }, 'Expected a real YYYY-MM-DD date')
// OpenUI 1.2.1 drops required literal-null props; the null default preserves unknown progress.
export const presentationWrapperSchemas = {
  FactRow: z.object({
    label: z.string(),
    value: factValue,
    detail: z.string().optional(),
    icon: factIcon,
    tone,
  }),
  InlineEdit: z.object({
    title: z.string(),
    value: factValue,
    children: z.array(z.any()).max(100),
    detail: z.string().optional(),
    context: z.string().optional(),
  }),
  ObjectPanel: z.object({
    title: z.string(),
    meta: z.string(),
    status: z.string(),
    facts: z.array(z.any()).max(24),
    nextStep: z.string(),
    children: z.array(z.any()).max(100).default([]),
    tone,
  }),
  Progress: z.object({
    value: z.number().finite().nonnegative().nullable().default(null),
    max: z.number().finite().positive(),
    label: z.string(),
  }),
  StatusSteps: z.object({
    items: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.string(),
          status: z.enum(['complete', 'current', 'pending', 'blocked', 'skipped']),
          detail: z.string().optional(),
        }),
      )
      .max(1000)
      .refine(
        (items) => new Set(items.map((item) => item.id)).size === items.length,
        'Step IDs must be unique',
      ),
    layout: z.enum(['list', 'flow']).default('list'),
  }),
  DateStamp: z.object({
    date: dateOnly,
    label: z.string().optional(),
    status: z.string().optional(),
  }),
  RecordField: z.object({
    value: reactive(z.array(z.record(z.string(), z.unknown())).max(1000)),
    recordId: z.string().min(1),
    field: z.string().min(1),
    label: z.string(),
    unit: z.string().optional(),
  }),
  Playback: z.object({
    value: reactive(z.number().finite()),
    min: z.number().finite(),
    max: z.number().finite(),
    step: z.number().finite().positive(),
    label: z.string(),
    intervalMs: z.number().finite().min(200).max(60000).default(500),
  }),
}
export const presentationCatalogGroups = {
  data: ['Progress', 'StatusSteps', 'DateStamp', 'FactRow'],
  controls: ['Playback', 'RecordField', 'InlineEdit'],
  layout: ['ObjectPanel'],
}

export const presentationDescriptions = {
  FactRow:
    'Compact read-only label/value pair with optional context and decorative icon. Null displays unknown; zero and empty text stay distinct. Show a decisive fact, not a duplicate raw-data table.',
  InlineEdit:
    'Read-first scalar summary with in-place editor children. Optional context names the object in accessible actions and the expanded heading, without repeating it in the closed summary; defaults to the nearest ObjectPanel title. Children stay mounted while collapsed: unsaved values and invalid drafts persist. Opening focuses a control; Escape/close returns focus. Closing never saves or reverts. Keep main model parameters directly visible when editing is the primary task.',
  ObjectPanel:
    'Identified object with metadata, explicit status, always-visible decisive facts and next step. Use FactRow nodes for comparable differences. Optional editing children expand in place without hiding the facts, saving or discarding input. Avoid a second duplicate summary elsewhere.',
  Progress:
    'Accessible progress with an explicit maximum. Null is unknown, never zero; do not infer fact verification from progress.',
  StatusSteps:
    'Stable-id process states with icons and words, responsive list or flow. Declared completion is not verification of external facts.',
  DateStamp:
    'Compact YYYY-MM-DD identity, label and status; date-only values never shift with the viewer timezone.',
  RecordField:
    'Edit one top-level scalar field of one stable-id record. Host schema determines type/nullability/options. Missing records disable editing; IDs are immutable. Raw invalid input remains visible and blocks saving.',
  Playback:
    'Paused-by-default local process control, bound only to a view-scoped numeric field. Supports previous/next/reset/range; pauses when hidden. Not a timer for real business events.',
}
