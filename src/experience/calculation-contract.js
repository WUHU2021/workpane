import { z } from 'zod/v4'
export const CALC_RUNTIME = 'workpane-quickjs/0.32.0-2'
export const CALC_LIMITS = Object.freeze({
  calculations: 16,
  sourceBytes: 32768,
  inputBytes: 262144,
  outputBytes: 262144,
  depth: 16,
  collection: 1000,
  nodes: 10000,
  memoryBytes: 8 * 1024 * 1024,
  stackBytes: 256 * 1024,
  interrupts: 1000,
  deadlineMs: 100,
  totalMs: 350,
})
const key = z
  .string()
  .regex(/^[A-Za-z_][\w-]*$/)
  .refine((k) => !['__proto__', 'prototype', 'constructor'].includes(k))
export const calculationOutputSchema = z.lazy(() =>
  z
    .strictObject({
      type: z.enum(['string', 'number', 'boolean', 'date', 'enum', 'object', 'array']),
      nullable: z.boolean(),
      unit: z.string().max(100).optional(),
      values: z.array(z.string()).max(1000).optional(),
      properties: z.record(key, calculationOutputSchema).optional(),
      items: calculationOutputSchema.optional(),
      maxItems: z.number().int().min(1).max(1000).optional(),
    })
    .superRefine((s, c) => {
      if (s.type === 'array' && (!s.items || !s.maxItems)) {
        c.addIssue({ code: 'custom', message: 'Array requires items and maxItems' })
      }
      if (s.type === 'object' && !s.properties) {
        c.addIssue({ code: 'custom', message: 'Object requires properties' })
      }
      if (s.type === 'enum' && !s.values?.length) {
        c.addIssue({ code: 'custom', message: 'Enum requires values' })
      }
    }),
)
export const calculationSchema = z.strictObject({
  id: z
    .string()
    .regex(/^[A-Za-z_][\w]*$/)
    .refine((k) => !['__proto__', 'prototype', 'constructor'].includes(k)),
  source: z.string().min(1).max(CALC_LIMITS.sourceBytes),
  inputs: z
    .array(key.refine((k) => !k.startsWith('derived_')))
    .max(512)
    .refine((a) => new Set(a).size === a.length),
  output: calculationOutputSchema,
})
export const calculationsSchema = z
  .array(calculationSchema)
  .max(CALC_LIMITS.calculations)
  .refine((a) => new Set(a.map((c) => c.id)).size === a.length, {
    message: 'Calculation IDs must be unique',
  })
