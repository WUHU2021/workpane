import { calculationDerivedFields } from './calculation-materialize.js'
import {
  tokenize,
  split,
  parseExpression,
  createParser,
  autoClose,
  evaluate,
  mergeStatements,
} from '@openuidev/lang-core'
import { validateStateSchema, validateStateValue } from './state-schema.js'
import {
  artifactSchema,
  library,
  LIMITS,
  RUNTIME,
  CATALOG,
  safeFunctions,
  catalogGroups,
} from './catalog.js'
const bytes = (v) => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v)).length
const diag = (code, message, statementId, path = ['program']) => ({
  code,
  message,
  path,
  statementId,
  retryable: false,
})
const allowedBuiltins = new Set([
  'Each',
  'Count',
  'First',
  'Last',
  'Filter',
  'Sort',
  'Sum',
  'Avg',
  'Min',
  'Max',
  'Round',
  'Abs',
  'Floor',
  'Ceil',
  'Set',
  'Reset',
  'Action',
])
const children = (n) =>
  n?.k === 'Obj'
    ? n.entries.map((e) => e[1])
    : n?.k === 'Arr'
      ? n.els
      : n?.k === 'Comp'
        ? n.args
        : n && typeof n === 'object'
          ? Object.values(n).filter((v) => v && typeof v === 'object' && v.k)
          : []
// Review boundaries are explicit components, not inferred business meanings.
// Plain Col/Row/Box and their text leaves belong to the enclosing boundary.
const reviewBoundaries = new Set([
  'TaskRef',
  'Card',
  'Disclosure',
  'WorkspaceTabs',
  'Grid',
  'Svg',
  'Chart',
  'Table',
  'Timeline',
  'StatusSteps',
  'InlineEdit',
  'ObjectPanel',
])
const reviewControls = new Set([...catalogGroups.controls, 'WorkspaceTabs', 'InlineEdit'])
function reviewMetadata(statement, lib) {
  const components = new Set()
  const boundaries = new Set()
  const resources = { assets: new Set(), actions: new Set(), sources: new Set() }
  let interaction = false
  function visit(node) {
    if (node.k === 'Comp') {
      if (lib.components[node.name]) {
        components.add(node.name)
      }
      if (reviewBoundaries.has(node.name)) {
        boundaries.add(node.name)
      }
      if (
        reviewControls.has(node.name) ||
        ['Set', 'Reset', 'Action', 'Dispatch'].includes(node.name)
      ) {
        interaction = true
      }
      if (node.name === 'TaskRef') {
        interaction = true
      }
      if (
        node.name === 'ObjectPanel' &&
        node.args[5] &&
        !(node.args[5].k === 'Arr' && !node.args[5].els.length)
      ) {
        interaction = true
      }
      if (node.args[0]?.k === 'Str') {
        if (node.name === 'AssetImage') {
          resources.assets.add(node.args[0].v)
        }
        if (['HostAction', 'Dispatch'].includes(node.name)) {
          resources.actions.add(node.args[0].v)
        }
        if (node.name === 'TaskRef') {
          resources.sources.add(node.args[0].v)
          if (node.args[1]?.k === 'Str') {
            resources.actions.add(node.args[1].v)
          }
        }
      }
    }
    children(node).forEach(visit)
  }
  visit(statement.ast)
  return {
    components: [...components].sort(),
    reviewGroup: statement.id === 'root' ? 'root' : boundaries.size ? 'visual' : null,
    boundaries: [...boundaries].sort(),
    interaction,
    resources: {
      assets: [...resources.assets].sort(),
      actions: [...resources.actions].sort(),
      sources: [...resources.sources].sort(),
    },
  }
}
// A small dimensional check, not a conversion engine. USD decimal and USD are
// one unit; minor units stay distinct. Products/ratios cancel explicit counts.
function dimensions(unit) {
  const out = {}
  if (!unit) {
    return out
  }
  const aliases = { items: 'item', units: 'unit', people: 'person', days: 'day', nights: 'night' }
  const halves = String(unit)
    .replace(/\b([A-Z]{3}) decimal\b/g, '$1')
    .split(/\s+per\s+|\s*\/\s*/)
  halves.forEach((half, index) => {
    for (const part of half.split('*')) {
      const match = part.trim().match(/^(.+?)(?:\^(-?\d+))?$/)
      if (!match) {
        continue
      }
      let key = match[1].trim().replace(/\s+/g, '_')
      key = aliases[key] || key
      out[key] = (out[key] || 0) + (index ? -1 : 1) * Number(match[2] || 1)
    }
  })
  return out
}
function dimensionName(value) {
  return Object.entries(value)
    .filter(([, power]) => power !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, power]) => (power === 1 ? name : `${name}^${power}`))
    .join('*')
}
function canonicalUnit(unit) {
  return dimensionName(dimensions(unit))
}
function combineUnits(left, right, divide = false) {
  const out = dimensions(left)
  for (const [key, power] of Object.entries(dimensions(right))) {
    out[key] = (out[key] || 0) + (divide ? -power : power)
  }
  return dimensionName(out)
}
export function compileProgram(
  program,
  {
    stateSchema = { fields: [] },
    library: lib = library,
    derivedFields = [],
    derivedValues = {},
    authoredProgram,
  } = {},
) {
  if (authoredProgram !== undefined) {
    program = authoredProgram
  }
  const diagnostics = []
  const fail = (code, msg, id) => diagnostics.push(diag(code, msg, id))
  if (typeof program !== 'string' || bytes(program) > LIMITS.programBytes) {
    return { diagnostics: [diag('PROGRAM_LIMIT', 'Program exceeds byte budget')], index: [] }
  }
  // Check depth before recursive parser; strings do not contribute delimiters.
  let depth = 0
  for (const c of program.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""')) {
    if ('([{'.includes(c) && ++depth > LIMITS.depth) {
      fail('DEPTH_LIMIT', 'Expression nesting exceeds budget')
      break
    }
    if (')]}'.includes(c)) {
      depth--
    }
  }
  if (diagnostics.length) {
    return { diagnostics, index: [] }
  }
  if (autoClose(program).wasIncomplete) {
    fail('INCOMPLETE', 'Complete all statements before validation')
  }
  let statements = []
  try {
    statements = split(tokenize(program)).map((s) => ({
      ...s,
      ast: parseExpression(s.tokens),
      source: program.slice(s.start, s.end).trim(),
    }))
  } catch (e) {
    fail('SYNTAX', e.message)
  }
  const pendingDepth = statements.map((s) => ({ node: s.ast, depth: 1, id: s.id }))
  while (pendingDepth.length) {
    const current = pendingDepth.pop()
    if (current.depth > LIMITS.depth) {
      fail('DEPTH_LIMIT', 'Expression nesting exceeds budget', current.id)
      break
    }
    for (const child of children(current.node)) {
      pendingDepth.push({ node: child, depth: current.depth + 1, id: current.id })
    }
  }
  if (diagnostics.length) {
    return { diagnostics, index: [], statements: [], stateSchema }
  }
  if (statements.length > LIMITS.statements) {
    fail('STATEMENT_LIMIT', 'Too many named statements')
  }
  const byId = new Map(statements.map((s) => [s.id, s]))
  if (byId.size !== statements.length) {
    fail('DUPLICATE_STATEMENT', 'Statement IDs must be unique')
  }
  if (!byId.has('root')) {
    fail('ROOT_REQUIRED', 'Define root = Col([...])')
  }
  const fields = new Map([...stateSchema.fields, ...derivedFields].map((f) => ['$' + f.id, f]))
  const readonly = new Set(derivedFields.map((f) => '$' + f.id))
  const schemaNullable = (f) =>
    Boolean(
      f?.nullable ||
      (f?.items && schemaNullable(f.items)) ||
      Object.values(f?.properties || {}).some(schemaNullable),
    )
  const schemaUnits = (f) => [
    ...(f?.unit ? [f.unit] : []),
    ...(f?.items ? schemaUnits(f.items) : []),
    ...Object.values(f?.properties || {}).flatMap(schemaUnits),
  ]
  const info = (f) => ({
    schema: f,
    work: 1,
    nodes: 0,
    bound: f?.type === 'array' ? f.maxItems || LIMITS.collection : 1,
    nullable: schemaNullable(f),
    numeric: f?.type === 'number',
    string: ['string', 'enum', 'date'].includes(f?.type),
    unit: f?.unit,
    units: schemaUnits(f),
  })
  const index = statements.map((s) => ({
    id: s.id,
    source: s.source,
    dependencies: [],
    ...reviewMetadata(s, lib),
  }))
  const result = { diagnostics, index, statements, stateSchema, limitsProfile: LIMITS }
  const safeNames = new Set(Object.keys(safeFunctions))
  let visits = 0
  function analyze(n, stack = [], locals = new Map(), id) {
    if (++visits > LIMITS.work) {
      return { work: Infinity, nodes: Infinity, bound: 1, nullable: true }
    }
    if (!n) {
      return { work: 1, nodes: 0, bound: 1, nullable: true, unit: null }
    }
    if (stack.length > LIMITS.depth) {
      fail('DEPENDENCY_DEPTH', 'Dependency nesting exceeds budget', id)
      return { work: Infinity, nodes: Infinity, bound: 1 }
    }
    if (n.k === 'Ref') {
      if (locals.has(n.n)) {
        const f = locals.get(n.n)
        return f ? info(f) : { work: 1, nodes: 0, bound: LIMITS.collection, nullable: true }
      }
      const target = byId.get(n.n)
      if (!target) {
        fail('UNRESOLVED_REFERENCE', `Unknown statement ${n.n}`, id)
        return { work: 1, nodes: 0, bound: 1, nullable: true }
      }
      if (stack.includes(n.n)) {
        fail('CYCLE', `Cyclic declaration ${n.n}`, id)
        return { work: Infinity, nodes: Infinity, bound: 1 }
      }
      return analyze(target.ast, [...stack, n.n], locals, id)
    }
    if (n.k === 'StateRef') {
      const f = fields.get(n.n)
      if (!f && n.n !== '$value') {
        fail('UNDECLARED_STATE', `Declare ${n.n} in stateSchema`, id)
      }
      return f ? info(f) : { work: 1, nodes: 0, bound: 1, nullable: true }
    }
    if (
      n.k === 'Comp' &&
      ['Button', 'IconButton', 'Pressable'].includes(n.name) &&
      (!n.args[1] || n.args[1].k === 'Null')
    ) {
      fail(
        'ACTION_REQUIRED',
        'Buttons require an explicit allowed action; assistant fallback is unavailable',
        id,
      )
    }
    const boundControls = [
      'RecordField',
      'Playback',
      'WorkspaceTabs',
      'NullableField',
      'MoneyField',
      'KeyedRows',
      'Input',
      'TextArea',
      'Select',
      'SegmentedControl',
      'Slider',
      'Checkbox',
      'RadioGroup',
    ]
    if (n.k === 'Comp' && boundControls.includes(n.name)) {
      if (n.args[0]?.k !== 'StateRef') {
        fail(
          'DIRECT_BINDING_REQUIRED',
          'Persistent controls require direct declared $state bindings',
          id,
        )
      } else {
        if (readonly.has(n.args[0].n)) {
          fail('DERIVED_READ_ONLY', 'Calculation results cannot bind writable controls', id)
        }
        const field = fields.get(n.args[0].n)
        if (field) {
          if (n.name === 'RecordField' && field.items?.type !== 'object') {
            fail('BINDING_TYPE', 'RecordField requires object records', id)
          }
          if (n.name === 'Playback' && field.nullable) {
            fail('BINDING_NULLABILITY', 'Playback requires a nonnullable number', id)
          }
          if (n.name === 'Playback' && field.scope !== 'view') {
            fail('BINDING_SCOPE', 'Playback requires view scope', id)
          }
          const numeric =
            ['Playback', 'NullableField', 'MoneyField', 'Slider'].includes(n.name) ||
            (n.name === 'Input' && n.args[2]?.v === 'number')
          const expected = ['RecordField', 'KeyedRows'].includes(n.name)
            ? ['array']
            : n.name === 'Checkbox'
              ? ['boolean']
              : numeric
                ? ['number']
                : ['string', 'enum']
          if (!expected.includes(field.type)) {
            fail('BINDING_TYPE', `${n.name} cannot write to ${field.type} state`, id)
          }
          if (n.name === 'NullableField' || (n.name === 'Input' && numeric)) {
            if (!field.nullable) {
              fail(
                'BINDING_NULLABILITY',
                'A clearable numeric field must declare nullable:true',
                id,
              )
            }
          }
        }
      }
    }
    if (n.k === 'Member' && ['__proto__', 'constructor', 'prototype'].includes(n.field)) {
      fail('UNSAFE_PROPERTY', 'Unsafe property access', id)
    }
    if (
      n.k === 'Index' &&
      n.index.k === 'Str' &&
      ['__proto__', 'constructor', 'prototype'].includes(n.index.v)
    ) {
      fail('UNSAFE_PROPERTY', 'Unsafe property access', id)
    }
    if (n.k === 'RuntimeRef' || n.k === 'Ph') {
      fail('UNSUPPORTED_REFERENCE', 'Runtime queries and unresolved references are unavailable', id)
    }
    if (
      n.k === 'Comp' &&
      !lib.components[n.name] &&
      !lib.functions[n.name] &&
      !lib.actions[n.name] &&
      !allowedBuiltins.has(n.name)
    ) {
      fail('CAPABILITY_DENIED', `Unavailable function/component ${n.name}`, id)
    }
    if (n.k === 'Comp' && n.name === 'Each') {
      const list = analyze(n.args[0], stack, locals, id)
      const scope = new Map(locals)
      if (n.args[1]?.k === 'Str') {
        scope.set(n.args[1].v, list.schema?.items)
      }
      const body = analyze(n.args[2], stack, scope, id)
      const itemSchema =
        body.schema ??
        (body.numeric
          ? { type: 'number', nullable: body.nullable, unit: body.unit }
          : body.string
            ? { type: 'string', nullable: body.nullable }
            : undefined)
      if (
        JSON.stringify(n.args[2]).match(
          /"name":"(?:Input|MoneyField|NullableField|KeyedRows|RecordField|Playback|Select|TextArea|Checkbox)"/,
        )
      ) {
        fail('UNKEYED_EDIT', 'Use KeyedRows for editable repeated records', id)
      }
      return {
        schema: itemSchema
          ? { type: 'array', nullable: false, maxItems: list.bound, items: itemSchema }
          : undefined,
        work: list.work + list.bound * body.work,
        nodes: list.nodes + list.bound * body.nodes,
        bound: list.bound,
        nullable: body.nullable,
        unit: list.unit,
        units: list.units,
      }
    }
    const cs = children(n).map((c) => analyze(c, stack, locals, id))
    // Declared output/state shapes retain bounds and nullability through field access.
    let selected
    if (n.k === 'Member') {
      const base = cs[0]?.schema
      if (base?.type === 'object' && base.properties?.[n.field]) {
        selected = {
          ...base.properties[n.field],
          nullable: Boolean(base.nullable || base.properties[n.field].nullable),
        }
      } else if (
        base?.type === 'array' &&
        base.items?.type === 'object' &&
        base.items.properties?.[n.field]
      ) {
        selected = {
          type: 'array',
          nullable: base.nullable,
          maxItems: base.maxItems,
          items: {
            ...base.items.properties[n.field],
            nullable: Boolean(base.items.nullable || base.items.properties[n.field].nullable),
          },
        }
      }
    }
    if (n.k === 'Index' && cs[0]?.schema?.type === 'array') {
      selected = { ...cs[0].schema.items, nullable: true }
    }
    if (n.k === 'Comp' && ['First', 'Last', 'Find'].includes(n.name) && cs[0]?.schema?.items) {
      selected = { ...cs[0].schema.items, nullable: true }
    }
    if (selected) {
      return {
        ...info(selected),
        work: 1 + cs.reduce((a, c) => a + c.work, 0),
        nodes: cs.reduce((a, c) => a + c.nodes, 0),
      }
    }

    const nullable = ['Null', 'Member', 'Index'].includes(n.k) || cs.some((c) => c.nullable)
    let units = [
      ...new Set(
        cs
          .flatMap((c) => c.units || [c.unit])
          .filter(Boolean)
          .map(canonicalUnit),
      ),
    ]
    if (n.k === 'BinOp' && ['+', '-', '*', '/', '%'].includes(n.op)) {
      const stringJoin = n.op === '+' && cs.some((c) => c.string)
      if (!stringJoin && (nullable || units.length || cs.some((c) => !c.numeric))) {
        fail(
          'UNSAFE_ARITHMETIC',
          'Nullable/unit-bearing values require safe registered arithmetic',
          id,
        )
      }
      if (['/', '%'].includes(n.op) && !(n.right.k === 'Num' && n.right.v !== 0)) {
        fail('UNSAFE_DIVISION', 'Use SafeDivide for nonconstant denominators', id)
      }
    }
    if (n.k === 'UnaryOp' && n.op !== '!' && (nullable || !cs[0]?.numeric)) {
      fail('UNSAFE_ARITHMETIC', 'Nullable unary arithmetic is forbidden', id)
    }
    if (
      n.k === 'Comp' &&
      ['Sum', 'Avg', 'Min', 'Max', 'Round', 'Abs', 'Floor', 'Ceil'].includes(n.name) &&
      nullable
    ) {
      fail('UNSAFE_COERCION', 'Nullable values require safe registered functions', id)
    }
    if (
      n.k === 'Comp' &&
      safeNames.has(n.name) &&
      !['SafeMultiply', 'SafeDivide'].includes(n.name) &&
      units.length > 1
    ) {
      fail('UNIT_MISMATCH', 'Cannot combine different declared units/currencies', id)
    }
    if (n.k === 'Comp' && ['SafeMultiply', 'SafeDivide'].includes(n.name)) {
      const operandUnits = cs.map((c) => [
        ...new Set((c.units || [c.unit]).filter(Boolean).map(canonicalUnit)),
      ])
      if (operandUnits.some((values) => values.length > 1)) {
        fail('UNIT_MISMATCH', 'Each product/ratio operand must have one declared unit', id)
      }
      const product = combineUnits(
        operandUnits[0]?.[0],
        operandUnits[1]?.[0],
        n.name === 'SafeDivide',
      )
      units = product ? [product] : []
    }
    const bound =
      n.k === 'BinOp' && ['&&', '||'].includes(n.op)
        ? Math.max(...cs.map((c) => c.bound))
        : n.k === 'Comp' && ['First', 'Last', 'Find'].includes(n.name)
          ? LIMITS.collection
          : n.k === 'Ternary'
            ? Math.max(...cs.slice(1).map((c) => c.bound))
            : ['Member', 'Index'].includes(n.k)
              ? LIMITS.collection
              : n.k === 'Arr'
                ? n.els.length
                : n.k === 'Comp' &&
                    [
                      'Filter',
                      'Sort',
                      'Remove',
                      'RemoveAt',
                      'Update',
                      'Take',
                      'Slice',
                      'Reverse',
                    ].includes(n.name)
                  ? cs[0]?.bound || 1
                  : n.k === 'Comp' && ['Append', 'Prepend', 'Toggle'].includes(n.name)
                    ? (cs[0]?.bound || 0) + 1
                    : n.k === 'Comp' && n.name === 'Concat'
                      ? (cs[0]?.bound || 0) + (cs[1]?.bound || 0)
                      : 1
    if (bound > LIMITS.collection) {
      fail('COLLECTION_LIMIT', 'Collection exceeds row limit', id)
    }
    if (n.k === 'Comp' && n.name === 'Set') {
      const target = n.args[0]
      const next = n.args[1]
      const f = fields.get(target?.k === 'StateRef' ? target.n : target?.v)
      const literal = (node) =>
        node &&
        (['Num', 'Str', 'Bool', 'Null'].includes(node.k) ||
          (['Arr', 'Obj'].includes(node.k) && children(node).every(literal)))
      if (readonly.has(target?.k === 'StateRef' ? target.n : target?.v)) {
        fail('DERIVED_READ_ONLY', 'Calculation results cannot be assigned', id)
      }
      if (!f) {
        fail('UNDECLARED_STATE', 'Set target must be a declared state field', id)
      } else if (literal(next)) {
        const value = evaluate(next, { getState: () => undefined, resolveRef: () => undefined })
        if (validateStateValue(f, value).length) {
          fail('STATE_WRITE_TYPE', 'Set literal does not match its declared field type/bounds', id)
        }
      } else if (next?.k === 'StateRef') {
        const other = fields.get(next.n)
        if (
          !other ||
          JSON.stringify({ ...f, id: null, scope: null, initial: null, meaning: null }) !==
            JSON.stringify({ ...other, id: null, scope: null, initial: null, meaning: null })
        ) {
          fail(
            'STATE_WRITE_TYPE',
            'Direct state assignment must have identical type and bounds',
            id,
          )
        }
      } else if (
        f.type === 'number' &&
        next?.k === 'BinOp' &&
        ['+', '-', '*', '/', '%'].includes(next.op) &&
        !cs[1]?.string &&
        !cs[1]?.nullable
      ) {
      } else if (
        f.type === 'boolean' &&
        ((next?.k === 'UnaryOp' && next.op === '!') ||
          (next?.k === 'BinOp' && ['==', '!=', '<', '>', '<=', '>='].includes(next.op)))
      ) {
      } else {
        fail(
          'STATE_WRITE_LIMIT',
          'Computed collection/object/string writes require a guarded host control',
          id,
        )
      }
    }
    if (
      n.k === 'Comp' &&
      n.name === 'Reset' &&
      n.args.some((a) => readonly.has(a?.n) || readonly.has(a?.v))
    ) {
      fail('DERIVED_READ_ONLY', 'Calculation results cannot be reset', id)
    }
    if (n.k === 'Assign') {
      fail('ASSIGNMENT_UNSUPPORTED', 'Use a direct state binding or bounded @Set', id)
    }
    const functionWork =
      n.k === 'Comp' && !lib.components[n.name]
        ? Math.max(1, ...cs.map((c) => c.bound || 1)) * 10
        : 0
    // Conditional string proof uses both result branches; all children still count toward work and safety.
    return {
      schema:
        n.k === 'Comp' &&
        ['Filter', 'Sort', 'Take', 'Slice', 'Reverse', 'Remove', 'RemoveAt', 'Update'].includes(
          n.name,
        )
          ? cs[0]?.schema
          : undefined,
      numeric:
        n.k === 'Num' ||
        (n.k === 'BinOp' &&
          ['+', '-', '*', '/', '%'].includes(n.op) &&
          cs.every((c) => c.numeric)) ||
        (n.k === 'UnaryOp' && n.op !== '!' && cs[0]?.numeric) ||
        (n.k === 'Comp' &&
          [
            'Count',
            'Sum',
            'Avg',
            'Min',
            'Max',
            'Round',
            'Abs',
            'Floor',
            'Ceil',
            'IndexOf',
            'DaysBetween',
            'MonthsBetween',
            'CompleteTotal',
            'SafeDivide',
            'MoneyDelta',
            'SafeMultiply',
          ].includes(n.name)),
      string:
        n.k === 'Str' ||
        (n.k === 'BinOp' && n.op === '+' && cs.some((c) => c.string)) ||
        (n.k === 'Ternary' && cs.slice(1).every((c) => c.string && !c.nullable)),
      work: 1 + cs.reduce((a, c) => a + c.work, 0) + functionWork,
      nodes:
        (n.k === 'Comp' && lib.components[n.name] ? 1 : 0) + cs.reduce((a, c) => a + c.nodes, 0),
      bound,
      nullable:
        n.k === 'Comp' && ['Count', 'IndexOf'].includes(n.name)
          ? false
          : safeNames.has(n.name)
            ? n.name !== 'KnownSubtotal'
            : nullable,
      unit: units[0],
      units,
    }
  }
  let work = 0
  let nodes = 0
  for (const s of statements) {
    if (s.id.startsWith('$derived_')) {
      fail('DERIVED_READ_ONLY', 'Derived declarations are host-owned', s.id)
    }
    if (s.id.startsWith('$') && !fields.has(s.id)) {
      fail('UNDECLARED_STATE', `Declare ${s.id} in stateSchema`, s.id)
    }
    const visit = (n) => {
      if (n.k === 'Ref' || n.k === 'StateRef') {
        index.find((i) => i.id === s.id).dependencies.push(n.n)
      }
      children(n).forEach(visit)
    }
    visit(s.ast)
    const a = analyze(s.ast, [s.id], new Map(), s.id)
    work += a.work
    nodes += a.nodes
  }
  if (work > LIMITS.work) {
    fail('WORK_LIMIT', `Conservative evaluation work ${work} exceeds ${LIMITS.work}`)
  }
  if (nodes > LIMITS.nodes) {
    fail('NODE_LIMIT', `Expanded node bound ${nodes} exceeds ${LIMITS.nodes}`)
  }
  result.cost = { work, nodes }
  if (!diagnostics.length) {
    try {
      result.parsed = createParser(lib.toJSONSchema()).parse(
        program +
          derivedFields
            .map((f) => '\n$' + f.id + ' = ' + JSON.stringify(derivedValues[f.id] ?? null))
            .join(''),
      )
      for (const e of result.parsed.meta.errors) {
        diagnostics.push({
          ...diag('COMPONENT_SCHEMA', e.message, e.componentId),
          ...e,
          code: 'COMPONENT_SCHEMA',
        })
      }
      for (const [name, value] of Object.entries(result.parsed.stateDeclarations)) {
        const field = fields.get(name)
        if (
          field &&
          !readonly.has(name) &&
          JSON.stringify(value) !== JSON.stringify(field.initial)
        ) {
          fail('STATE_INITIAL_MISMATCH', `Declaration ${name} must equal stateSchema initial`, name)
        }
      }
      if (result.parsed.meta.incomplete) {
        fail('INCOMPLETE', 'Program is incomplete')
      }
      if (!result.parsed.root) {
        fail('ROOT_REQUIRED', 'Program must produce a root component')
      }
    } catch (e) {
      fail('PARSE_ERROR', e.message)
    }
  }
  return result
}
export function validateArtifact(artifact, { derivedValues, calculationDiagnostics = [] } = {}) {
  const parsed = artifactSchema.safeParse(artifact)
  if (!parsed.success) {
    return {
      value: null,
      diagnostics: parsed.error.issues.map((e) => ({
        ...diag(e.code, e.message, undefined, e.path),
        relatedIssues: e.errors,
      })),
    }
  }
  const stateErrors = validateStateSchema(parsed.data.stateSchema)
  for (const field of parsed.data.stateSchema.fields) {
    if (field.id.startsWith('derived_')) {
      stateErrors.push(diag('DERIVED_READ_ONLY', 'Derived state names are reserved'))
    }
  }
  const ids = new Set(parsed.data.stateSchema.fields.map((f) => f.id))
  for (const calc of parsed.data.calculations) {
    for (const input of calc.inputs) {
      if (!ids.has(input)) {
        stateErrors.push(
          diag('CALCULATION_INPUT', 'Unknown calculation input ' + input, calc.id, [
            'calculations',
            calc.id,
            'inputs',
          ]),
        )
      }
    }
  }
  if (stateErrors.length) {
    return { value: null, diagnostics: stateErrors }
  }
  const derivedFields = calculationDerivedFields(parsed.data)
  if (derivedFields.length && derivedValues === undefined && !calculationDiagnostics.length) {
    calculationDiagnostics = [
      diag('CALCULATION_REQUIRED', 'Validate calculations in the isolated worker'),
    ]
  }
  const compiled = compileProgram(parsed.data.program, {
    stateSchema: parsed.data.stateSchema,
    derivedFields,
    derivedValues: derivedValues ?? {},
  })
  compiled.diagnostics.push(...calculationDiagnostics)
  const calcIndex = parsed.data.calculations.map((c) => ({
    id: '$derived_' + c.id,
    source: JSON.stringify(c),
    dependencies: c.inputs.map((id) => '$' + id),
    kind: 'calculation',
  }))
  compiled.index.push(...calcIndex)
  const initialState = Object.fromEntries(
    parsed.data.stateSchema.fields.map((field) => [field.id, field.initial]),
  )
  compiled.diagnostics.push(...validateRuntimeState(compiled, initialState).diagnostics)
  for (const key of ['sources', 'assets', 'actions']) {
    const ids = parsed.data[key].map((item) => (typeof item === 'string' ? item : item.id))
    if (new Set(ids).size !== ids.length) {
      compiled.diagnostics.push(
        diag('DUPLICATE_RESOURCE', `${key} IDs must be unique`, undefined, [key]),
      )
    }
  }
  const assetIds = new Set(parsed.data.assets.map((a) => (typeof a === 'string' ? a : a.id)))
  const actionIds = new Set(parsed.data.actions.map((a) => a.id))
  for (const stmt of compiled.statements || []) {
    const inspect = (n) => {
      if (n.k === 'Comp' && ['AssetImage', 'HostAction', 'Dispatch'].includes(n.name)) {
        const ids = n.name === 'AssetImage' ? assetIds : actionIds
        if (n.args[0]?.k !== 'Str' || !ids.has(n.args[0].v)) {
          compiled.diagnostics.push(
            diag(
              'UNDECLARED_RESOURCE',
              `${n.name} requires a literal declared resource ID`,
              stmt.id,
            ),
          )
        }
      }
      children(n).forEach(inspect)
    }
    inspect(stmt.ast)
  }
  for (const stmt of compiled.statements || []) {
    const inspect = (n) => {
      if (n.k === 'Comp' && n.name === 'TaskRef') {
        const source =
          n.args[0]?.k === 'Str'
            ? parsed.data.sources.find((s) => s.id === n.args[0].v && s.type === 'task')
            : null
        if (!source) {
          compiled.diagnostics.push(
            diag(
              'TASK_SOURCE_REQUIRED',
              'TaskRef requires a literal declared task source ID',
              stmt.id,
            ),
          )
        }
        if (n.args[1]) {
          const action =
            n.args[1].k === 'Str' ? parsed.data.actions.find((a) => a.id === n.args[1].v) : null
          if (
            !source ||
            !action ||
            action.type !== 'task.complete' ||
            action.taskId !== source.taskId
          ) {
            compiled.diagnostics.push(
              diag(
                'TASK_ACTION_MISMATCH',
                'TaskRef optional action must be task.complete for the same task source',
                stmt.id,
              ),
            )
          }
        }
      }
      children(n).forEach(inspect)
    }
    inspect(stmt.ast)
  }
  return {
    value: compiled.diagnostics.length ? null : parsed.data,
    diagnostics: compiled.diagnostics,
    index: compiled.index,
    compiled,
    validatedBuild: RUNTIME,
    capabilityManifest: {
      catalog: CATALOG,
      assets: parsed.data.assets,
      actions: parsed.data.actions,
    },
    limitsProfile: LIMITS,
  }
}
export function validateRuntimeState(compiled, state) {
  const diagnostics = []
  if (bytes(state) > LIMITS.stateBytes) {
    diagnostics.push(diag('STATE_LIMIT', 'State exceeds byte budget'))
  }
  const walk = (v, d = 0) => {
    if (d > LIMITS.depth) {
      throw Error('State nesting exceeds limit')
    }
    if (Array.isArray(v) && v.length > LIMITS.collection) {
      throw Error('Collection exceeds limit')
    }
    if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) {
      throw Error('State must contain finite JSON values, including explicit null')
    }
    if (v && typeof v === 'object') {
      Object.values(v).forEach((x) => walk(x, d + 1))
    }
  }
  try {
    walk(state)
    for (const f of compiled.stateSchema.fields) {
      const value = Object.hasOwn(state, '$' + f.id)
        ? state['$' + f.id]
        : Object.hasOwn(state, f.id)
          ? state[f.id]
          : f.initial
      diagnostics.push(...validateStateValue(f, value, ['state', f.id]))
      if (Array.isArray(value) && value.length > (f.maxItems || LIMITS.collection)) {
        throw Error(`Field ${f.id} exceeds declared maxItems`)
      }
    }
  } catch (e) {
    diagnostics.push(diag('STATE_LIMIT', e.message))
  }
  return { ok: !diagnostics.length, diagnostics }
}
export function createRuntimeGuard(compiled, { now = () => Date.now() } = {}) {
  let times = []
  return {
    check: (state) => validateRuntimeState(compiled, state),
    event(state) {
      const t = now()
      times = times.filter((x) => t - x < 1000)
      if (times.length >= LIMITS.eventsPerSecond) {
        return { ok: false, diagnostics: [diag('EVENT_RATE', 'Too many events; retry shortly')] }
      }
      times.push(t)
      return validateRuntimeState(compiled, state)
    },
  }
}
export function mergeStatementEdits(program, edits) {
  const entries = split(tokenize(program)).map((s) => [s.id, program.slice(s.start, s.end).trim()])
  const map = new Map(entries)
  for (const edit of edits) {
    if (edit.source === null) {
      map.delete(edit.statementId)
      continue
    }
    const parsed = split(tokenize(edit.source))
    if (parsed.length !== 1 || parsed[0].id !== edit.statementId) {
      throw Error(`Edit must contain exactly statement ${edit.statementId}`)
    }
    map.set(edit.statementId, edit.source.trim())
  }
  return mergeStatements([...map.values()].join('\n'), '')
}
