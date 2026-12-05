const isSafePropertyKey = (key) =>
  typeof key === 'string' &&
  /^[A-Za-z_][\w-]*$/.test(key) &&
  !['__proto__', 'prototype', 'constructor'].includes(key)
/** Validate one value without coercing null, zero, or values from other types. */
export function validateStateValue(fieldSchema, value, path = []) {
  const createValidationError = (message) => [{ code: 'STATE_TYPE', path, message }]
  if (value === null) {
    return fieldSchema.nullable ? [] : createValidationError('This field is not nullable.')
  }

  if (fieldSchema.type === 'array') {
    if (!Array.isArray(value) || value.length > (fieldSchema.maxItems ?? 1000)) {
      return createValidationError('Expected a bounded array.')
    }
    const errors = value.flatMap((item, index) =>
      validateStateValue(fieldSchema.items ?? {}, item, [...path, index]),
    )
    if (fieldSchema.items?.type === 'object') {
      const recordIds = value.map((item) => item?.id)
      if (
        recordIds.some((id) => !isSafePropertyKey(id)) ||
        new Set(recordIds).size !== value.length
      ) {
        errors.push(...createValidationError('Object rows require unique stable string ids.'))
      }
    }
    return errors
  }

  if (fieldSchema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return createValidationError('Expected an object.')
    }
    const properties = fieldSchema.properties ?? {}
    return [
      ...Object.keys(value)
        .filter((key) => !isSafePropertyKey(key) || !Object.hasOwn(properties, key))
        .flatMap((key) => createValidationError('Undeclared property ' + key)),
      ...Object.entries(properties).flatMap(([key, propertySchema]) =>
        validateStateValue(propertySchema, value[key], [...path, key]),
      ),
    ]
  }

  return matchesScalarState(fieldSchema, value)
    ? []
    : createValidationError('Value does not match declared ' + fieldSchema.type + '.')
}

function matchesScalarState(fieldSchema, value) {
  switch (fieldSchema.type) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'enum':
      return typeof value === 'string' && Boolean(fieldSchema.values?.includes(value))
    case 'date':
      return isCalendarDate(value)
    case 'string':
      return typeof value === 'string' && value.length <= 10000
    default:
      return false
  }
}

function isCalendarDate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}

function isFieldDeclaration(fieldSchema, isRoot) {
  if (
    !fieldSchema ||
    !['string', 'boolean', 'number', 'date', 'enum', 'object', 'array'].includes(
      fieldSchema.type,
    ) ||
    typeof fieldSchema.nullable !== 'boolean'
  ) {
    return false
  }
  return (
    !isRoot ||
    (isSafePropertyKey(fieldSchema.id) &&
      ['workspace', 'personal', 'view'].includes(fieldSchema.scope) &&
      Boolean(fieldSchema.meaning))
  )
}

function isArrayBound(maxItems) {
  return Number.isInteger(maxItems) && maxItems >= 1 && maxItems <= 1000
}

export function validateStateSchema(schema) {
  if (
    !schema ||
    !Number.isInteger(schema.version) ||
    schema.version < 1 ||
    !Array.isArray(schema.fields) ||
    schema.fields.length > 512
  ) {
    return [
      {
        code: 'STATE_SCHEMA',
        path: ['stateSchema'],
        message: 'Expected version and at most 512 fields.',
      },
    ]
  }
  const seen = new Set()
  const errors = []
  function checkDeclaration(fieldSchema, path, root = false, depth = 0) {
    if (depth > 16) {
      errors.push({ code: 'STATE_SCHEMA', path, message: 'State schema exceeds depth 16.' })
      return
    }
    if (!isFieldDeclaration(fieldSchema, root)) {
      errors.push({ code: 'STATE_SCHEMA', path, message: 'Invalid field declaration.' })
    }
    if (!fieldSchema) {
      return
    }
    if (fieldSchema.type === 'object') {
      for (const [key, child] of Object.entries(fieldSchema.properties ?? {})) {
        if (!isSafePropertyKey(key)) {
          errors.push({ code: 'STATE_SCHEMA', path, message: 'Unsafe property.' })
        }
        checkDeclaration(child, [...path, key], false, depth + 1)
      }
    }
    if (fieldSchema.type === 'array') {
      if (!isArrayBound(fieldSchema.maxItems)) {
        errors.push({ code: 'STATE_SCHEMA', path, message: 'Array maxItems must be 1–1000.' })
      }
      checkDeclaration(fieldSchema.items, [...path, 'items'], false, depth + 1)
    }
  }
  for (const fieldSchema of schema.fields) {
    checkDeclaration(fieldSchema, ['stateSchema', fieldSchema.id], true)
    if (seen.has(fieldSchema.id)) {
      errors.push({
        code: 'STATE_SCHEMA',
        path: ['stateSchema', fieldSchema.id],
        message: 'Duplicate field id.',
      })
    }
    seen.add(fieldSchema.id)
    errors.push(
      ...validateStateValue(fieldSchema, fieldSchema.initial, [
        'stateSchema',
        fieldSchema.id,
        'initial',
      ]),
    )
  }
  return errors
}
