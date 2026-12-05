// @ts-check
/** @param {unknown} left @param {unknown} right */
export function sameStateValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

/** Advance the saved baseline for returned fields while preserving edits made in flight.
 * @typedef {import('../src/domain-types.js').ExperienceState} ExperienceState
 * @param {{saved: ExperienceState, submitted: ExperienceState, draft: ExperienceState, returned: ExperienceState}} receipt
 */
export function mergeSaveResponse({ saved, submitted, draft, returned }) {
  const nextSaved = { ...saved }
  const nextDraft = { ...draft }

  for (const [field, value] of Object.entries(returned)) {
    nextSaved[field] = value
    if (sameStateValue(draft[field], submitted[field])) {
      nextDraft[field] = value
    }
  }
  return { saved: nextSaved, draft: nextDraft }
}
