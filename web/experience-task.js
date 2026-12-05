// @ts-check
const COMPLETABLE_TASK_STATES = new Set([
  'open',
  'in_progress',
  'waiting_user',
  'waiting_external',
  'deferred',
])

/** Check the snapshot used by the UI. The server authorizes the write and checks its version.
 * @param {import('../src/domain-types.js').TaskCompletionSnapshot | null | undefined} task
 */
export function canCompleteTask(task) {
  return (
    task != null &&
    Number.isSafeInteger(task.version) &&
    task.version > 0 &&
    COMPLETABLE_TASK_STATES.has(task.state)
  )
}
