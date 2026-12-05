const COMPLETABLE_TASK_STATES = new Set([
  'open',
  'in_progress',
  'waiting_user',
  'waiting_external',
  'deferred',
])

/** Check the snapshot used by the UI. The server still authorizes the write and checks its version. */
export function canCompleteTask(task) {
  return (
    task != null &&
    Number.isSafeInteger(task.version) &&
    task.version > 0 &&
    COMPLETABLE_TASK_STATES.has(task.state)
  )
}
