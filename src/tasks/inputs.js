// @ts-check
import { z } from 'zod'
import { recurrenceInput } from './recurrence.js'
import { dateInput, whenInput, zoneInput } from './time.js'

const id = z.uuid()
/** @param {number} limit */
const text = (limit) => z.string().trim().min(1).max(limit)
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
export const taskState = z.enum([
  'open',
  'in_progress',
  'waiting_user',
  'waiting_external',
  'deferred',
  'completed',
  'cancelled',
])
export const priority = z.enum(['low', 'normal', 'high'])
export const level = z.enum(['information', 'normal', 'time_sensitive', 'alarm'])
const reference = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('content'),
      workspaceId: id,
      contentId: id,
      revisionId: id.optional(),
    })
    .strict(),
  z
    .object({ kind: z.literal('asset'), workspaceId: id, contentId: id, revisionId: id.optional() })
    .strict(),
  z.object({ kind: z.literal('agent_request'), requestId: id }).strict(),
  z
    .object({
      kind: z.literal('external'),
      url: z.url({ protocol: /^https?:$/ }).max(2000),
      label: text(140).optional(),
    })
    .strict(),
])
const due = z.discriminatedUnion('type', [
  z.object({ type: z.literal('date'), date: dateInput, zone: zoneInput }).strict(),
  z.object({ type: z.literal('time'), when: whenInput }).strict(),
])
const taskFields = z
  .object({
    workspaceId: id.nullable(),
    title: text(240),
    description: z.string().trim().max(8000),
    state: taskState,
    priority,
    due: due.nullable(),
    deferred: whenInput.nullable(),
    assignee: text(160).nullable(),
    references: z.array(reference).max(20),
  })
  .strict()
export const taskCreate = taskFields.partial().required({ title: true }).extend({ requestId: id })
export const taskUpdate = taskFields.partial().extend({
  id,
  requestId: id,
  expectedVersion: z.number().int().positive(),
  note: text(4000).optional(),
})
export const noteInput = z
  .object({ id, requestId: id, expectedVersion: z.number().int().positive(), note: text(4000) })
  .strict()
export const schedule = z
  .object({
    title: text(240),
    body: z.string().trim().max(320).optional(),
    when: whenInput,
    level,
    pushInformation: z.boolean().default(false),
    overrideQuiet: z.boolean().default(false),
    confirmAlarm: z.boolean().default(false),
    recurrence: recurrenceInput.nullable().optional(),
  })
  .strict()
const reminderFields = z
  .object({
    requestId: id,
    id: id.optional(),
    expectedVersion: z.number().int().positive().optional(),
    schedule,
    workspaceId: id.nullable().optional(),
  })
  .strict()
/**
 * @param {Pick<z.output<typeof reminderFields>, 'id' | 'expectedVersion'>} input
 * @param {z.RefinementCtx} context
 */
function requireVersionPair(input, context) {
  if (Boolean(input.id) === Boolean(input.expectedVersion)) {
    return
  }
  const field = input.id ? 'expectedVersion' : 'id'
  context.addIssue({
    code: 'custom',
    path: [field],
    message: 'id and expectedVersion are required together for reminder updates',
  })
}
export const reminderWrite = reminderFields
  .extend({ taskId: id.nullable() })
  .superRefine(requireVersionPair)
export const notificationSchedule = reminderFields.superRefine(requireVersionPair)
export const reminderControl = z
  .object({
    requestId: id,
    id,
    expectedVersion: z.number().int().positive(),
    action: z.enum(['pause', 'resume', 'skip']),
  })
  .strict()
export const reminderCommand = z.union([reminderWrite, reminderControl])
/** @param {unknown} raw */
export function parseReminderCommand(raw) {
  return (raw && Object.hasOwn(raw, 'action') ? reminderControl : reminderWrite).parse(raw)
}
export const reminderRead = z.object({ id }).strict()
export const reminderCancel = z
  .object({ requestId: id, id, expectedVersion: z.number().int().positive() })
  .strict()
export const receiptInput = z.object({ id, event: z.enum(['opened', 'acknowledged']) }).strict()
export const preferences = z
  .object({
    zone: zoneInput,
    quietStart: clock.nullable(),
    quietEnd: clock.nullable(),
  })
  .strict()
  .refine(
    (input) =>
      (!input.quietStart && !input.quietEnd) ||
      (input.quietStart && input.quietEnd && input.quietStart !== input.quietEnd),
    '请设置不同的免打扰开始和结束时间',
  )
export const deviceInput = z
  .object({
    endpoint: z.url().max(2000),
    keys: z
      .object({ p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/) })
      .strict(),
  })
  .strict()
export const deviceRevoke = z.object({ id }).strict()
export const taskList = z
  .object({
    workspace: z.union([id, z.literal('personal')]).optional(),
    view: z.enum(['focus', 'all']).default('focus'),
    state: taskState.optional(),
    priority: priority.optional(),
    time: z.enum(['today', 'week', 'overdue', 'none']).optional(),
    zone: zoneInput.default('UTC'),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    selected: id.optional(),
  })
  .strict()
export const centerList = z
  .object({
    view: z.enum(['all', 'inbox', 'upcoming', 'history']).default('all'),
    source: z.enum(['task', 'standalone']).optional(),
    task: id.optional(),
    workspace: z.union([id, z.literal('personal')]).optional(),
    level: level.optional(),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    selected: id.optional(),
  })
  .strict()
