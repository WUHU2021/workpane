/** Resolve the persisted lifecycle fields before the task write and its audit transaction. */
export function resolveTaskLifecycle(candidate, { previous, updatesDeferred, now }) {
  const isDeferred = candidate.state === 'deferred'

  // An unchanged historical postponement may already have expired. Validate a newly
  // supplied or newly entered postponement against the current time.
  const keepsHistoricalPostponement =
    isDeferred && previous?.state === 'deferred' && !updatesDeferred
  return {
    deferred: isDeferred ? candidate.deferred : null,
    stateForValidation: keepsHistoricalPostponement ? 'open' : candidate.state,
    completedAt: candidate.state === 'completed' ? (previous?.completedAt ?? now) : null,
  }
}
