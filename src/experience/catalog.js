import { SPACING_COMPONENTS, SPACING_PRESETS } from './layout-spacing.js'
import { calculationsSchema } from './calculation-contract.js'
import { z } from 'zod/v4'
import {
  createLibrary,
  defineComponent,
  defineFunction,
  defineAction,
  markReactive,
} from '@openuidev/lang-core'
import { library as upstream } from '@openuidev/intelligent-ui-library'
import {
  presentationWrapperSchemas,
  presentationCatalogGroups,
  presentationDescriptions,
} from './presentation-catalog.js'
export const FORMAT = 'workpane.experience/1'
export const RUNTIME = 'workpane-openui/1.2.1-wp7'
export const CATALOG = 'workpane.experience-catalog/4'
export const LIMITS = Object.freeze({
  programBytes: 262144,
  statements: 512,
  depth: 32,
  collection: 1000,
  nodes: 2000,
  work: 100000,
  stateBytes: 262144,
  eventsPerSecond: 30,
})
const field = z.looseObject({
  id: z.string().regex(/^[A-Za-z_][\w]*$/),
  scope: z.enum(['view', 'personal', 'workspace']),
  type: z.enum(['string', 'boolean', 'number', 'date', 'enum', 'object', 'array']),
  nullable: z.boolean(),
  initial: z.unknown(),
  meaning: z.string(),
})
const sourceSchema = z.discriminatedUnion('type', [
  z.strictObject({
    id: z.string(),
    type: z.literal('task'),
    taskId: z.string(),
    version: z.number().optional(),
    updatedAt: z.string().optional(),
  }),
  z.strictObject({
    id: z.string(),
    type: z.literal('content'),
    contentId: z.string(),
    revisionId: z.string(),
    updatedAt: z.string().optional(),
  }),
  z.strictObject({
    id: z.string(),
    type: z.literal('asset'),
    assetId: z.string(),
    revisionId: z.string().optional(),
    updatedAt: z.string().optional(),
  }),
])
const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ id: z.string(), type: z.literal('task.complete'), taskId: z.string() }),
  z.strictObject({
    id: z.string(),
    type: z.literal('content.navigate'),
    contentId: z.string(),
    revisionId: z.string().optional(),
  }),
  z.strictObject({
    id: z.string(),
    type: z.literal('asset.open'),
    assetId: z.string(),
    revisionId: z.string().optional(),
  }),
])
export const artifactSchema = z.strictObject({
  format: z.literal(FORMAT),
  runtime: z.literal(RUNTIME).default(RUNTIME),
  catalog: z.literal(CATALOG).default(CATALOG),
  program: z.string().min(1).max(LIMITS.programBytes),
  metadata: z
    .object({ title: z.string().min(1).max(180), summary: z.string().max(3000).optional() })
    .optional(),
  stateSchema: z.object({ version: z.literal(1), fields: z.array(field).max(512) }),
  calculations: calculationsSchema.default([]),
  sources: z.array(sourceSchema).default([]),
  assets: z
    .array(
      z.union([
        z.string(),
        z.strictObject({
          id: z.string(),
          revisionId: z.string().optional(),
          attribution: z.string().optional(),
        }),
      ]),
    )
    .default([]),
  actions: z.array(actionSchema).default([]),
  designBrief: z.object({
    readerGoal: z.string().min(1),
    consequence: z.string().min(1),
    firstScreen: z.string().min(1),
  }),
})

const reactive = (s) => {
  markReactive(s)
  return s
}
const nullable = z.number().finite().nullable()
const nums = z.array(nullable).max(1000)
const finite = (v) => (Number.isFinite(v) ? v : null)
export const safeFunctions = {
  KnownSubtotal: ({ values }) => ({
    amount: finite(values.reduce((s, v) => s + (v ?? 0), 0)),
    known: values.filter((v) => v !== null).length,
    total: values.length,
  }),
  CompleteTotal: ({ values }) =>
    values.some((v) => v === null) ? null : finite(values.reduce((s, v) => s + v, 0)),
  SafeDivide: ({ numerator, denominator }) =>
    numerator === null || denominator === null || denominator === 0
      ? null
      : finite(numerator / denominator),
  MoneyDelta: ({ left, right }) => (left === null || right === null ? null : finite(left - right)),
  SafeMultiply: ({ left, right }) =>
    left === null || right === null ? null : finite(left * right),
}
export const upstreamFunctionNames = [
  'Append',
  'Prepend',
  'Concat',
  'Remove',
  'RemoveAt',
  'Update',
  'Toggle',
  'Includes',
  'Find',
  'IndexOf',
  'Take',
  'Slice',
  'Reverse',
  'Format',
  'Plural',
  'Pad',
  'Upper',
  'Lower',
  'Trim',
  'Capitalize',
  'Duration',
  'FormatDate',
  'AddDays',
  'AddMonths',
  'DaysBetween',
  'MonthsBetween',
  'StartOf',
]
const functions = Object.entries(safeFunctions).map(([name, fn]) =>
  defineFunction({
    name,
    description:
      name === 'KnownSubtotal'
        ? 'Known values subtotal; amount, known and total counts. Values must use one declared currency/unit.'
        : name === 'SafeMultiply'
          ? 'Nullable product; explicit count and rate units multiply and cancel. Unknown or overflow returns null.'
          : name === 'SafeDivide'
            ? 'Nullable ratio; units divide and cancel. Unknown, zero denominator or overflow returns null.'
            : 'Nullable arithmetic. Unknown remains null. Totals and MoneyDelta require one currency/unit.',
    params:
      name.includes('Total') || name === 'KnownSubtotal'
        ? z.object({ values: nums })
        : name === 'SafeDivide'
          ? z.object({ numerator: nullable, denominator: nullable })
          : z.object({ left: nullable, right: nullable }),
    fn,
  }),
)
const row = z.object({ id: z.string(), label: z.string(), amount: nullable })
export const wrapperSchemas = {
  ...presentationWrapperSchemas,
  WorkspaceTabs: z.object({
    value: reactive(z.string()),
    tabs: z.array(z.object({ id: z.string(), label: z.string() })),
    children: z.array(z.any()),
  }),
  NullableField: z.object({
    value: reactive(nullable),
    label: z.string(),
    unit: z.string().optional(),
  }),
  MoneyField: z.object({
    value: reactive(nullable),
    label: z.string(),
    currency: z.string().default('USD'),
  }),
  KeyedRows: z.object({
    value: reactive(z.array(row).max(1000)),
    currency: z.string().default('USD'),
    reorderable: z.boolean().default(false),
  }),
  AssetImage: z.object({
    assetId: z.string(),
    alt: z.string(),
    aspectRatio: z.number().positive().optional(),
  }),
  Disclosure: z.object({ title: z.string(), summary: z.string(), children: z.array(z.any()) }),
  Timeline: z.object({
    items: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        date: z.string(),
        status: z.string(),
        detail: z.string(),
      }),
    ),
  }),
  TaskRef: z.object({ sourceId: z.string().min(1), actionId: z.string().min(1).optional() }),
  HostAction: z.object({ actionId: z.string(), label: z.string() }),
}
export const catalogGroups = {
  layout: [
    'Col',
    'Row',
    'Box',
    'Grid',
    'Card',
    'Divider',
    'Spacer',
    'Disclosure',
    'WorkspaceTabs',
    ...presentationCatalogGroups.layout,
  ],
  text: ['Title', 'Text', 'Caption', 'Label', 'Badge', 'List', 'ListItem', 'Quote'],
  controls: [
    'Button',
    'IconButton',
    'Pressable',
    'Input',
    'TextArea',
    'Select',
    'SegmentedControl',
    'Slider',
    'Checkbox',
    'RadioGroup',
    'NullableField',
    'MoneyField',
    'KeyedRows',
    'HostAction',
    ...presentationCatalogGroups.controls,
  ],
  data: [
    'TaskRef',
    'Table',
    'Chart',
    'Icon',
    'AssetImage',
    'Timeline',
    ...presentationCatalogGroups.data,
  ],
  drawing: [
    'Svg',
    'G',
    'Circle',
    'Ellipse',
    'Rect',
    'Line',
    'Path',
    'Polyline',
    'Polygon',
    'SvgText',
  ],
}
export function createExperienceLibrary({ components = {}, decorate = (c) => c } = {}) {
  const names = new Set(Object.values(catalogGroups).flat())
  const gap = z.union([z.enum(Object.keys(SPACING_PRESETS)), z.number()]).optional()
  const spacingOptions = Object.entries(SPACING_PRESETS)
    .map(([name, units]) => `${name} (${units * 4} px)`)
    .join(', ')
  const upstreamComponents = Object.values(upstream.components)
    .filter((component) => names.has(component.name))
    .map((component) => {
      const decorated = { ...component, component: decorate(component.component, component.name) }
      if (!SPACING_COMPONENTS.has(component.name)) {
        return decorated
      }
      return {
        ...decorated,
        props: component.props.extend({ gap }),
        description:
          component.description +
          ` Gap presets are ${spacingOptions}. Numeric gaps are 4 px units.`,
      }
    })
  return createLibrary({
    id: CATALOG,
    root: 'Col',
    components: [
      ...upstreamComponents,
      ...Object.entries(wrapperSchemas).map(([name, props]) =>
        defineComponent({
          name,
          props,
          description:
            (name === 'TaskRef'
              ? 'Read a real Task through a declared task source ID. Shows its authoritative title, status and available dates, with explicit refresh; never copy task status into page State. Keep an active task visible beside its related object, not hidden in editing/history. Optional actionId must declare task.complete for that same task; completion is a separate explicit user action, never a side effect of editing. Preview cannot complete real tasks.'
              : presentationDescriptions[name]) ||
            `Workpane ${name}; stable declared state and authorized resources only.`,
          component: decorate(components[name] || (() => null), name),
        }),
      ),
    ],
    functions: [
      ...functions,
      ...upstreamFunctionNames.map((n) => {
        const fn = upstream.functions[n]
        if (
          ![
            'FormatDate',
            'AddDays',
            'AddMonths',
            'DaysBetween',
            'MonthsBetween',
            'StartOf',
          ].includes(n)
        ) {
          return fn
        }
        const shape = { ...fn.params.shape }
        for (const key of ['date', 'from', 'to']) {
          if (shape[key]) {
            shape[key] = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
          }
        }
        return {
          ...fn,
          params: z.object(shape),
          description:
            fn.description + ' Workpane accepts date-only YYYY-MM-DD; no implicit viewer timezone.',
        }
      }),
    ],
    actions: [
      defineAction({
        name: 'Dispatch',
        description: 'Dispatch a declared authorized host action only after user click',
        params: z.object({ actionId: z.string() }),
      }),
    ],
    componentGroups: Object.entries(catalogGroups).map(([name, components]) => ({
      name,
      components,
    })),
  })
}
export const library = createExperienceLibrary()
export function getAuthorPackage(groups = Object.keys(catalogGroups)) {
  const selected = new Set(groups.flatMap((g) => catalogGroups[g] || []))
  const selectedLibrary = createLibrary({
    components: Object.values(library.components).filter((c) => selected.has(c.name)),
    functions: Object.values(library.functions),
    actions: Object.values(library.actions),
    componentGroups: [],
  })
  const spec = selectedLibrary.toJSONSchema()
  return {
    format: FORMAT,
    runtime: RUNTIME,
    catalog: CATALOG,
    limits: LIMITS,
    groups: catalogGroups,
    artifactSchema: z.toJSONSchema(artifactSchema),
    schema: spec,
    prompt: selectedLibrary
      .prompt({
        preamble:
          'Persistent Workpane UI. Design the reader decision before components. State the current judgment, consequence and next action before a dense comparison. Show multiple candidates and only their deciding differences, not an all-field matrix. Keep a fact and its occasional editor at the same reading location. Use short human-readable dates in narrow columns; exact zones and sources belong to the related wide detail. Preserve the edited object identity when an editor expands. Choose one primary representation; charts, SVG, dates and status can reveal relationships. Keep protocol terms outside the page. Use stable newline-separated named statements. Unknown is null. Declare state/resources; no mock evidence or external requests.',
        additionalRules: [
          'Guard nullable arithmetic; test clearing, real zero and boundaries. Keep current totals, summaries, status and next steps aligned, including withdrawal of evidence. A remaining estimate cannot retain a complete/confirmed label; date historical quotations.',
          'For algorithms, simulation, scheduling or geometry, declare bounded pure JavaScript calculations. Read their typed outputs through $derived_<id>; outputs cannot be written or saved as user input. No network, clock, random or host side effects.',
          'Use paired for labels and values, compact for headings and figures or related controls, group for nearby reading blocks and section for distinct sections. Check large vertical gaps in phone previews. Keep touch targets at least 44 CSS px.',
          'Exact budgets, counts and constraints need precise entry. Place the relevant field one edit layer from its reading location, with the changed result nearby; keep the main exploration parameter visible.',
          '@Each is read-only; RecordField edits one scalar property of a stable-id record, KeyedRows handles simple amount rows.',
          'Use Playback only with view-scoped state; play is a local exploration, not scheduled or persisted work.',
          '@Dispatch only declares a user-initiated host action. State writes must remain within declared bounds.',
        ],
      })
      .split('\n')
      .filter((line) => !/@(?:ToAssistant|OpenUrl|Run)\b|automatically send their label/.test(line))
      .join('\n'),
  }
}
