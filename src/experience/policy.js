import { createHash, randomUUID } from 'node:crypto'
export const POLICY = 'workpane.experience-policy/10'
export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

const designPrompt =
  'What is the current judgment, consequence and direct next action? Make those readable before a dense comparison or explanation. Keep only differences that change this decision together; do not turn every source field into a two-column matrix. Which conditions need to be seen together rather than matched across separate lists? Compare a simpler expression without hiding active blockers. A real Task belongs beside its relevant action. Keep supported facts useful without inventing extra unknowns; schema acceptance is not reader understanding.'
const presentationPrompt =
  'Read this region on a phone: can the reader find its current judgment before scanning many fields? Compare only decisive differences; use one primary reading location per fact, with its occasional editor there instead of a distant duplicate list. Group a natural update, not equal-height rows for every field. Short dates and values fit narrow columns; long source records and exact zones need relevant wider detail. When an editor expands, is its object identity still clear? Keep related conditions together and the changed result nearby. Explain a concrete simpler alternative; a table or card is not mandatory.'
const interactionPrompt =
  'Trace one changed field or new evidence through every current number, summary, status, recommendation and next step. Confirm then withdraw: remove stale complete/confirmed claims whose evidence no longer applies. Test influential numbers with null, real zero, a precise value and a boundary after results settle; an error label alone is insufficient. From the reading location reach one natural update without a duplicate editor list or nested gateway. At phone width check the edited object identity, nearby result, close/reopen and retained input; closing neither saves nor undoes. Date historical quotations separately. Report observed changes, not compliance prose.'
const calculationPrompt =
  'Independently derive one normal result and meaningful boundary, then trace numbers and decision text together. State relevant units, rounding, ties, model scope and approximation. Explicitly guard nullable operands: JavaScript may coerce null to zero. Null, real zero and invalid input must not leave a recommendation or balance from an old fallback. When changed inputs exceed the evidence’s scope, withdraw complete/confirmed totals and dependent conclusions; label any remaining estimate accordingly. Do not invent mandatory costs or erase another supported option. Related outputs share one input generation; saved user facts remain inputs. Runtime checks cannot prove business formulas or update static prose.'

export function reconcilePolicy(draft, report) {
  const index = report.index ?? []
  const byId = new Map(index.map((statement) => [statement.id, statement]))
  const fields = draft.artifact.stateSchema.fields
  // A closure includes state references even without a source declaration. Both
  // a field's schema and its initial value can change what a region means.
  function closure(ids) {
    const seen = new Set()
    const pending = [...ids]
    while (pending.length) {
      const id = pending.pop()
      if (seen.has(id)) {
        continue
      }
      seen.add(id)
      pending.push(...(byId.get(id)?.dependencies ?? []))
    }
    return seen
  }
  const rootClosure = closure(['root'])
  const allIds = new Set([...index.map((s) => s.id), ...fields.map((f) => '$' + f.id)])
  const ordered = (ids) => [...ids].sort()
  const groupScope = (id) => (['design', 'final'].includes(id) ? 'statement:' + id : id)
  const groups = index.filter(
    (s) => s.id === 'root' || s.reviewGroup === 'visual' || s.kind === 'calculation',
  )
  const groupIds = new Set(groups.map((s) => s.id))
  function context(ids, document = false) {
    const assets = new Set()
    const actions = new Set()
    const sources = new Set()
    for (const id of ids) {
      const resources = byId.get(id)?.resources
      for (const key of resources?.assets ?? []) {
        assets.add(key)
      }
      for (const key of resources?.actions ?? []) {
        actions.add(key)
      }
      for (const key of resources?.sources ?? []) {
        sources.add(key)
      }
    }
    return [
      ordered(ids)
        .filter((id) => byId.has(id))
        .map((id) => [id, byId.get(id).source, byId.get(id).dependencies]),
      fields
        .filter((field) => ids.has('$' + field.id))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
      draft.artifact.sources.filter((source) => document || sources.has(source.id)),
      (draft.artifact.assets ?? []).filter(
        (asset) => document || assets.has(typeof asset === 'string' ? asset : asset.id),
      ),
      (draft.artifact.actions ?? []).filter((action) => document || actions.has(action.id)),
    ]
  }
  function scope(id, kind, ids, prompt, extra = {}) {
    const document = id === 'root'
    return {
      scope: id,
      kind,
      coveredStatements: ordered(ids).filter((key) => byId.has(key)),
      coveredState: fields
        .filter((field) => ids.has('$' + field.id))
        .map((field) => field.id)
        .sort(),
      dependsOn: ordered(ids)
        .filter((key) => groupIds.has(key) && groupScope(key) !== id)
        .map(groupScope),
      fingerprint: digest([POLICY, kind, context(ids, document)]),
      prompt,
      ...extra,
    }
  }
  const scopes = [
    {
      scope: 'design',
      kind: 'design',
      coveredStatements: [],
      coveredState: [],
      dependsOn: [],
      fingerprint: digest([POLICY, draft.artifact.designBrief, draft.artifact.metadata]),
      prompt: designPrompt,
    },
  ]
  for (const statement of groups) {
    const document = statement.id === 'root'
    const calculation = statement.kind === 'calculation'
    // The document owns declarations not reachable from the rendered root too:
    // unused state, detached source and resources never disappear from review.
    const ids = closure(document ? allIds : [statement.id])
    scopes.push(
      scope(
        groupScope(statement.id),
        calculation ? 'calculation' : 'presentation',
        ids,
        calculation ? calculationPrompt : presentationPrompt,
        {
          boundaries: statement.boundaries ?? [],
          ...(document
            ? {
                unrenderedStatements: index
                  .filter((s) => !rootClosure.has(s.id))
                  .map((s) => s.id)
                  .sort(),
              }
            : {}),
        },
      ),
    )
  }
  const controls = index.filter((s) => s.interaction)
  if (controls.length) {
    const inputs = closure(controls.map((s) => s.id))
    const stateInputs = new Set(fields.filter((f) => inputs.has('$' + f.id)).map((f) => '$' + f.id))
    // Follow data dependencies into output statements, not mere visual parent
    // references: editing a static sibling label must not reopen interaction.
    const affected = index.filter((statement) =>
      statement.dependencies.some(
        (id) =>
          stateInputs.has(id) ||
          (byId.has(id) &&
            !(byId.get(id).components ?? []).length &&
            [...closure([id])].some((ref) => stateInputs.has(ref))),
      ),
    )
    // One journey-level interaction scope covers controls plus all consumers,
    // including calculations and off-screen tab contents, without a state scope
    // for every value. The @ prefix cannot collide with a named statement.
    scopes.push(
      scope(
        '@interaction',
        'interaction',
        closure([...controls, ...affected].map((s) => s.id)),
        interactionPrompt,
      ),
    )
  }
  const old = new Map((draft.challenges ?? []).map((challenge) => [challenge.scope, challenge]))
  draft.challenges = scopes.map((next) =>
    old.get(next.scope)?.fingerprint === next.fingerprint
      ? {
          ...next,
          challengeId: old.get(next.scope).challengeId,
          reflection: old.get(next.scope).reflection,
        }
      : { ...next, challengeId: randomUUID(), reflection: null },
  )
  draft.policyVersion = POLICY
  draft.sourceHash = digest(draft.artifact)
  if (
    draft.final?.sourceHash !== draft.sourceHash ||
    draft.challenges.some((challenge) => !challenge.reflection)
  ) {
    draft.final = null
  }
}
