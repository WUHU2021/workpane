import chineseCopy from './zh-CN.js'

export function demoCopy(locale) {
  const messages = locale === 'zh-CN' ? chineseCopy : {}
  return (text) => (Object.hasOwn(messages, text) ? messages[text] : text)
}

// These authored fixtures use JSON string literals in their programs and calculation sources.
function translateLiterals(source, copy) {
  return source.replace(/"(?:[^"\\]|\\.)*"/g, (literal) =>
    JSON.stringify(copy(JSON.parse(literal))),
  )
}

export function localizeArtifact(source, copy) {
  return {
    ...source,
    program: translateLiterals(source.program, copy),
    metadata: Object.fromEntries(
      Object.entries(source.metadata).map(([key, value]) => [key, copy(value)]),
    ),
    stateSchema: {
      ...source.stateSchema,
      fields: source.stateSchema.fields.map((field) => ({
        ...field,
        meaning: copy(field.meaning),
      })),
    },
    calculations: source.calculations.map((calculation) => ({
      ...calculation,
      source: translateLiterals(calculation.source, copy),
    })),
    designBrief: Object.fromEntries(
      Object.entries(source.designBrief).map(([key, value]) => [key, copy(value)]),
    ),
  }
}
