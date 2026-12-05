import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { workspacePublishing } from './workspace-publishing.js'
import { notificationSchedule, parseReminderCommand } from './tasks/inputs.js'
import { Problem } from './store.js'

const id = z.uuid()
const name = z.string().regex(/^[a-z][a-z0-9_.-]{0,63}$/)
export const workspaceOperations = Object.freeze([
  'snapshot',
  'changes',
  'checkpoint-get',
  'checkpoint-advance',
  'content-get',
  'content-publish',
  'content-update',
  'asset-list',
  'asset-get',
  'review-list',
  'review-get',
  'review-update',
  'task-list',
  'task-get',
  'task-create',
  'task-update',
  'task-comment',
  'reminder-list',
  'reminder-get',
  'reminder-save',
  'reminder-cancel',
  'notification-list',
  'notification-schedule',
  'state-get',
  'state-write',
])
const scopedOperations = new Set(workspaceOperations)
const grantsInput = z
  .array(
    z
      .object({
        principal: name,
        digest: z.string().regex(/^[a-f0-9]{64}$/),
        workspaceIds: z.array(id).min(1).max(40),
        taskOwner: z.string().min(1).max(240).optional(),
        write: z.boolean().default(false),
        operations: z.array(z.enum(workspaceOperations)).min(1).max(30).optional(),
        push: z.boolean().default(false),
        generation: z.number().int().positive().default(1),
      })
      .strict(),
  )
  .max(40)

export function workspaceAgentApi(store, tasks, assets, configured) {
  const grants = grantsInput.parse(configured ? JSON.parse(configured) : [])
  if (
    new Set(grants.map((g) => g.principal)).size !== grants.length ||
    new Set(grants.filter((g) => g.digest).map((g) => g.digest)).size !==
      grants.filter((g) => g.digest).length
  ) {
    throw Error('Duplicate workspace agent grant')
  }
  const budget = new Map()
  function grant(authorization) {
    if (!authorization?.startsWith('Bearer ') || authorization.length > 512) {
      return null
    }
    const digest = createHash('sha256').update(authorization.slice(7)).digest()
    return grants.find((g) => g.digest && timingSafeEqual(Buffer.from(g.digest, 'hex'), digest))
  }
  function throttle(principal) {
    const now = Date.now()
    const current = budget.get(principal)
    if (!current || now - current.at >= 60000) {
      budget.set(principal, { at: now, count: 1 })
      return
    }
    if (++current.count > 180) {
      throw new Problem(429, 'Workspace agent request budget exceeded')
    }
  }
  function workspaceAccess(workspaceId, access) {
    if (access?.owner) {
      return store.requireWorkspaceOwner(workspaceId, access.owner)
    }
    if (!access || (!access.browser && !access.workspaceIds.includes(workspaceId))) {
      throw new Problem(403, 'Workspace collaboration grant required')
    }
  }
  function discovery(workspaceId, access) {
    workspaceAccess(workspaceId, access)
    const workspace = store.getWorkspace(workspaceId, 0)
    return (operation, mode) => {
      if (access.operations && !access.operations.includes(operation)) {
        return false
      }
      if (mode === 'write' && (!access.write || workspace.status !== 'active')) {
        return false
      }
      if (!scopedOperations.has(operation)) {
        return false
      }
      if (/^(task|reminder|notification)-/.test(operation) && (!tasks || !access.taskOwner)) {
        return false
      }
      return true
    }
  }
  function route(operation, raw, access) {
    const { workspaceId, input } = z
      .object({ workspaceId: id, input: z.record(z.string(), z.unknown()).default({}) })
      .strict()
      .parse(raw)
    workspaceAccess(workspaceId, access)
    if (!scopedOperations.has(operation) && !(access.browser && operation === 'activity')) {
      throw new Problem(404, 'Unknown workspace operation')
    }
    if (access.operations && !access.operations.includes(operation)) {
      throw new Problem(403, 'Operation is outside this grant')
    }
    const principal = access.principal + ':' + (access.generation ?? 1)
    if (!access.browser) {
      throttle(principal)
    }
    const workspace = store.getWorkspace(workspaceId, operation === 'snapshot' ? 100 : 0)
    const actor = access.taskOwner && {
      id: access.taskOwner,
      verified: true,
      auditId: access.principal,
      workspace: workspaceId,
    }
    const feed = store.feed
    if (access.browser && !['changes', 'snapshot', 'activity'].includes(operation)) {
      throw new Problem(403, 'Browser operation is not exposed')
    }
    const publisher = () => workspacePublishing(store, workspaceId)
    const write = () => {
      if (!access.write || workspace.status === 'archived') {
        throw new Problem(403, 'Workspace write grant required')
      }
    }
    function taskAccess() {
      if (!tasks || !actor) {
        throw new Problem(403, 'Workspace Task grant required')
      }
    }
    switch (operation) {
      case 'activity':
        feed.ingest(tasks?.pullChanges)
        return feed.timeline({ ...input, workspaceId })
      case 'changes':
        feed.ingest(tasks?.pullChanges)
        return feed.changes({ ...input, workspaceId })
      case 'snapshot': {
        feed.ingest(tasks?.pullChanges)
        const watermark = feed.watermark(workspaceId)
        const { offset, previous } = z
          .object({
            previous: z.string().max(512).optional(),
            offset: z.number().int().min(0).max(100000).default(0),
          })
          .strict()
          .parse(input)
        if (offset && previous !== watermark) {
          throw new Problem(409, 'Workspace changed during baseline. Restart the snapshot.')
        }
        const list =
          tasks && actor
            ? tasks.listTasks(actor, { workspace: workspaceId, view: 'all', offset })
            : null
        const center =
          tasks && actor ? tasks.listCenter(actor, { workspace: workspaceId, offset }) : null
        return {
          workspace: offset ? store.getWorkspace(workspaceId, 100, offset) : workspace,
          tasks: list && {
            hasMore: list.hasMore,
            items: list.items.map(({ id, title, state, version, due, updatedAt }) => ({
              id,
              title,
              state,
              version,
              due,
              updatedAt,
            })),
          },
          reminders: center && {
            hasMore: center.hasMore,
            plans: center.plans.map(({ id, taskId, state, version, scheduledAt }) => ({
              id,
              taskId,
              state,
              version,
              scheduledAt,
            })),
          },
          reviews: store.listReviews(
            { workspaceId, limit: 20 },
            { id: access.principal, verified: true },
          ),
          watermark,
          proof: feed.snapshotProof(workspaceId, watermark),
        }
      }
      case 'checkpoint-get':
        return feed.checkpoint(principal, { ...input, workspaceId })
      case 'checkpoint-advance':
        feed.ingest(tasks?.pullChanges)
        return feed.advance(principal, { ...input, workspaceId })
      case 'content-get': {
        return publisher().read(input)
      }
      case 'content-publish':
        write()
        return publisher().publish(input)
      case 'content-update':
        write()
        return publisher().update(input)
      case 'asset-list':
        return assets.list({ ...input, workspaceId })
      case 'asset-get':
        return assets.lookup(workspaceId, id.parse(input.assetId))
      case 'review-update':
        write()
        return store.updateReview(
          { ...input, workspaceId },
          { id: access.principal, verified: true },
        )
      case 'state-get':
        return store.readState({ ...input, workspaceId })
      case 'state-write':
        write()
        return store.writeState({ ...input, workspaceId })
      case 'review-get':
        return store.getReview({ ...input, workspaceId }, { id: access.principal, verified: true })
      case 'review-list':
        return store.listReviews(
          { ...input, workspaceId },
          { id: access.principal, verified: true },
        )
      case 'task-list':
        taskAccess()
        return tasks.listTasks(actor, { ...input, workspace: workspaceId })
      case 'task-get':
        taskAccess()
        return tasks.taskDetails(actor, id.parse(input.id))
      case 'task-create':
      case 'task-update':
      case 'task-comment': {
        taskAccess()
        write()
        if (input.workspaceId !== undefined && input.workspaceId !== workspaceId) {
          throw new Problem(403, 'Cannot move a scoped task')
        }
        if (
          Array.isArray(input.references) &&
          input.references.some((ref) => ref?.workspaceId && ref.workspaceId !== workspaceId)
        ) {
          throw new Problem(403, 'Reference is outside this workspace')
        }
        const action = operation.slice(5)
        return tasks.writeTask(
          actor,
          action === 'create' ? { ...input, workspaceId } : input,
          action,
        )
      }
      case 'reminder-list':
      case 'notification-list': {
        taskAccess()
        const result = tasks.listCenter(actor, {
          ...input,
          view: input.view === 'inbox' ? 'history' : input.view,
          workspace: workspaceId,
        })
        function projection(notice) {
          if (!notice) {
            return null
          }
          const { attempts, deliveryLog, openedAt, acknowledgedAt, ...record } = notice
          const delivery = {}
          for (const { state } of attempts) {
            delivery[state] = (delivery[state] ?? 0) + 1
          }
          return { ...record, delivery }
        }
        // Agents see delivery summaries, independent of the user's read state.
        return {
          plans: result.plans,
          history: result.history.map(projection),
          selected: projection(result.selected),
          hasMore: result.hasMore,
        }
      }
      case 'reminder-get':
        taskAccess()
        return tasks.reminderDetails(actor, id.parse(input.id))
      case 'reminder-save':
      case 'notification-schedule': {
        taskAccess()
        write()
        const command =
          operation === 'notification-schedule'
            ? { ...notificationSchedule.parse(input), taskId: null }
            : parseReminderCommand(input)
        const schedule =
          command.schedule ??
          (command.action !== 'pause' && tasks.reminderDetails(actor, command.id).schedule)
        if (
          !access.push &&
          schedule &&
          (schedule.level !== 'information' || schedule.pushInformation || schedule.overrideQuiet)
        ) {
          throw new Problem(403, 'This grant permits information-only notifications')
        }
        return tasks.writeReminder(actor, command)
      }
      case 'reminder-cancel':
        taskAccess()
        write()
        return tasks.writeReminder(actor, input, true)
      default:
        throw new Problem(404, 'Unknown workspace collaboration operation')
    }
  }
  return { grant, route, discovery }
}
