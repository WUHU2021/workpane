// Presentation-only bridge. Authored state and authored source remain authoritative.
export function calculationDerivedFields(artifact) {
  return (artifact.calculations ?? []).map((c) => ({
    ...c.output,
    id: 'derived_' + c.id,
    scope: 'view',
    meaning: 'Read-only result of ' + c.id,
    readOnly: true,
  }))
}
export function materializeArtifact(artifact, values = {}) {
  const derivedFields = calculationDerivedFields(artifact)
  const declarations = derivedFields
    .map((f) => {
      if (!Object.hasOwn(values, f.id)) {
        throw new Error('Missing calculation result ' + f.id)
      }
      return '$' + f.id + ' = ' + JSON.stringify(values[f.id])
    })
    .join('\n')
  return {
    ...artifact,
    program: artifact.program + (declarations ? '\n' + declarations : ''),
    authoredProgram: artifact.program,
    derivedFields,
    derivedValues: values,
  }
}
