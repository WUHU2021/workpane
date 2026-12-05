const safe = (k) =>
  typeof k === 'string' &&
  /^[A-Za-z_][\w-]*$/.test(k) &&
  !['__proto__', 'prototype', 'constructor'].includes(k)
export function validateStateValue(f, v, path = []) {
  const bad = (message) => [{ code: 'STATE_TYPE', path, message }]
  if (v === null) {
    return f.nullable ? [] : bad('This field is not nullable.')
  }
  if (f.type === 'array') {
    if (!Array.isArray(v) || v.length > (f.maxItems ?? 1000)) {
      return bad('Expected a bounded array.')
    }
    const errors = v.flatMap((item, i) => validateStateValue(f.items ?? {}, item, [...path, i]))
    if (
      f.items?.type === 'object' &&
      (v.some((x) => !safe(x?.id)) || new Set(v.map((x) => x?.id)).size !== v.length)
    ) {
      errors.push(...bad('Object rows require unique stable string ids.'))
    }
    return errors
  }
  if (f.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return bad('Expected an object.')
    }
    return [
      ...Object.keys(v)
        .filter((k) => !safe(k) || !Object.hasOwn(f.properties ?? {}, k))
        .flatMap((k) => bad('Undeclared property ' + k)),
      ...Object.entries(f.properties ?? {}).flatMap(([k, s]) =>
        validateStateValue(s, v[k], [...path, k]),
      ),
    ]
  }
  const ok =
    f.type === 'number'
      ? typeof v === 'number' && Number.isFinite(v)
      : f.type === 'boolean'
        ? typeof v === 'boolean'
        : f.type === 'enum'
          ? typeof v === 'string' && f.values?.includes(v)
          : f.type === 'date'
            ? typeof v === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(v) &&
              !Number.isNaN(Date.parse(v)) &&
              new Date(v).toISOString().slice(0, 10) === v
            : f.type === 'string'
              ? typeof v === 'string' && v.length <= 10000
              : false
  return ok ? [] : bad('Value does not match declared ' + f.type + '.')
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
  function check(f, path, root = false, depth = 0) {
    if (depth > 16) {
      errors.push({ code: 'STATE_SCHEMA', path, message: 'State schema exceeds depth 16.' })
      return
    }
    if (
      !f ||
      !['string', 'boolean', 'number', 'date', 'enum', 'object', 'array'].includes(f.type) ||
      typeof f.nullable !== 'boolean' ||
      (root && (!safe(f.id) || !['workspace', 'personal', 'view'].includes(f.scope) || !f.meaning))
    ) {
      errors.push({ code: 'STATE_SCHEMA', path, message: 'Invalid field declaration.' })
    }
    if (f?.type === 'object') {
      for (const [key, child] of Object.entries(f.properties ?? {})) {
        if (!safe(key)) {
          errors.push({ code: 'STATE_SCHEMA', path, message: 'Unsafe property.' })
        }
        check(child, [...path, key], false, depth + 1)
      }
    }
    if (f?.type === 'array') {
      if (!Number.isInteger(f.maxItems) || f.maxItems < 1 || f.maxItems > 1000) {
        errors.push({ code: 'STATE_SCHEMA', path, message: 'Array maxItems must be 1–1000.' })
      }
      check(f.items, [...path, 'items'], false, depth + 1)
    }
  }
  for (const f of schema.fields) {
    check(f, ['stateSchema', f.id], true)
    if (seen.has(f.id)) {
      errors.push({
        code: 'STATE_SCHEMA',
        path: ['stateSchema', f.id],
        message: 'Duplicate field id.',
      })
    }
    seen.add(f.id)
    errors.push(...validateStateValue(f, f.initial, ['stateSchema', f.id, 'initial']))
  }
  return errors
}
