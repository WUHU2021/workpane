// @ts-check
/** @typedef {import('../domain-types.js').ExperienceField} ExperienceField */
/** @typedef {{type?: ExperienceField['type'], nullable?: boolean, maxItems?: number, items?: FieldShape, properties?: Record<string, FieldShape>, values?: string[], id?: string, scope?: ExperienceField['scope'], meaning?: string, initial?: unknown}} FieldShape */
/** @typedef {(string | number)[]} StatePath */
/** @param {unknown} key */
const isSafePropertyKey = (key) =>
  typeof key === 'string' &&
  /^[A-Za-z_][\w-]*$/.test(key) &&
  !['__proto__', 'prototype', 'constructor'].includes(key)
/** Validate one value without coercing null, zero, or values from other types.
 * @param {FieldShape} fieldSchema
 * @param {unknown} value
 * @param {StatePath} path
 * @returns {{code: string, path: StatePath, message: string}[]}
 */
export function validateStateValue(fieldSchema, value, path = []) {
  /** @param {string} message */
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
        validateStateValue(propertySchema, /** @type {Record<string, unknown>} */ (value)[key], [
          ...path,
          key,
        ]),
      ),
    ]
  }

  return matchesScalarState(fieldSchema, value)
    ? []
    : createValidationError('Value does not match declared ' + fieldSchema.type + '.')
}

/** @param {FieldShape} fieldSchema @param {unknown} value */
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

/** @param {unknown} value */
function isCalendarDate(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}

/** @param {FieldShape | undefined} fieldSchema @param {boolean} isRoot */
function isFieldDeclaration(fieldSchema, isRoot) {
  if (
    !fieldSchema ||
    !['string', 'boolean', 'number', 'date', 'enum', 'object', 'array'].includes(
      fieldSchema.type ?? '',
    ) ||
    typeof fieldSchema.nullable !== 'boolean'
  ) {
    return false
  }
  return (
    !isRoot ||
    (isSafePropertyKey(fieldSchema.id) &&
      fieldSchema.scope !== undefined &&
      ['workspace', 'personal', 'view'].includes(fieldSchema.scope) &&
      Boolean(fieldSchema.meaning))
  )
}

/** @param {number | undefined} maxItems */
function isArrayBound(maxItems) {
  return (
    typeof maxItems === 'number' && Number.isInteger(maxItems) && maxItems >= 1 && maxItems <= 1000
  )
}

/** @param {{version: number, fields: (FieldShape & {id: string})[]}} schema */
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
  /** @type {{code: string, path: StatePath, message: string}[]} */
  const errors = []
  /** @param {FieldShape | undefined} fieldSchema @param {StatePath} path */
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
