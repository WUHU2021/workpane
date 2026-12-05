import { validateStateValue } from './state-schema.js'

// Validate only declared dependencies. Nullable is an explicit author contract:
// null is legal there; never infer requiredness from field names or formulas.
export function calculationInputError(artifact, state, invalidInputs = []) {
  const fields = artifact.stateSchema?.fields
  const invalid = new Set(invalidInputs)
  for (const calculation of artifact.calculations || []) {
    for (const id of calculation.inputs) {
      let issues = []
      if (invalid.has(id)) {
        issues = [{ path: ['state', id], message: 'Input has an invalid local draft.' }]
      } else if (!Object.hasOwn(state, id)) {
        issues = [{ path: ['state', id], message: 'Missing calculation input.' }]
      } else if (fields) {
        const field = fields.find((field) => field.id === id)
        issues = field
          ? validateStateValue(field, state[id], ['state', id])
          : [{ path: ['state', id], message: 'Undeclared calculation input.' }]
      }
      if (issues.length) {
        return {
          code: 'CALCULATION_INPUT',
          calculationId: calculation.id,
          inputId: id,
          path: issues[0].path,
          message: '有输入尚未填写或无效，请先修正标出的字段',
          reason: issues[0].message,
        }
      }
    }
  }
  return null
}

export function calculationModelKey(request) {
  return JSON.stringify([request.calculations, request.stateSchema ?? null])
}
