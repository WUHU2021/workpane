import { describeOperationTool, experienceToolName } from './experience/tools.js'
import { z } from 'zod'
import { experienceSchemas } from './experience/contracts.js'
import { authorSchemas } from './experience/author.js'
import { experienceCaptureInput } from './experience/capture-contract.js'
import {
  centerList,
  noteInput,
  reminderCancel,
  reminderRead,
  taskCreate,
  taskList,
  taskUpdate,
} from './tasks/inputs.js'
import { reminderContract } from './tasks/reminder-contract.js'

export const operationContractVersion = 'workpane.operations/1'
export const nativeExperienceOperations = new Set([
  ...Object.keys(experienceSchemas),
  ...Object.keys(authorSchemas),
  'experience-capture',
])
const groups = {
  workflow: 'snapshot changes checkpoint-get checkpoint-advance',
  task: 'task-list task-get task-create task-update task-comment',
  reminder:
    'reminder-list reminder-get reminder-save reminder-cancel notification-list notification-schedule notification-receipt',
  state: 'state-get state-write experience-state-read experience-state-patch',
  review: 'review-list review-get review-update review-create review-changes',
  content:
    'content-get content-publish content-update content-package content-revisions content-file',
  asset: 'asset-list asset-get asset-read',
  annotation: 'annotation-list annotation-create',
  collaboration: 'message-list message-send context-get display-show',
  experience: [...nativeExperienceOperations]
    .filter((operation) => !operation.startsWith('experience-state-'))
    .join(' '),
}
const writes = new Set(
  'checkpoint-advance task-create task-update task-comment reminder-save reminder-cancel notification-schedule notification-receipt state-write experience-state-patch review-update review-create content-publish content-update content-package annotation-create message-send display-show experience-draft experience-patch experience-review experience-commit experience-abort'.split(
    ' ',
  ),
)
const schemas = {
  ...experienceSchemas,
  ...authorSchemas,
  'experience-capture': experienceCaptureInput,
  'task-list': taskList.omit({ workspace: true }),
  'task-get': reminderRead,
  'task-create': taskCreate.omit({ workspaceId: true }),
  'task-update': taskUpdate,
  'task-comment': noteInput,
  'reminder-list': centerList.omit({ workspace: true }),
  'notification-list': centerList.omit({ workspace: true }),
  'reminder-get': reminderRead,
  'reminder-cancel': reminderCancel,
}
const reminderSchemas = new Set(['reminder-save', 'notification-schedule'])
const notes = {
  'design-start':
    'Start here for new persistent interactive content or redesign. Returns the deployed author package, policies and current context.',
  'experience-catalog':
    'Read exact component/function capability groups and positional schemas from the deployed library.',
  'experience-draft':
    'Save a new or revised Experience draft. Invalid designs return actionable diagnostics before publishing.',
  'experience-read':
    'Read current/fixed source or a draft. Read saved State separately before maintaining an existing page.',
  'experience-patch':
    'Edit complete named statements, preserving stable field identities and saved values.',
  'experience-review':
    'Challenge a scoped design decision. Final scope requires all challenges and matching rendered-preview evidence.',
  'experience-commit': 'Commit the exact reviewed draft version; requestId makes retry idempotent.',
  'experience-capture':
    'Return actual mobile/desktop screenshots of catalog examples or exact authored drafts/revisions, including before/after interaction frames. Read frame.targets for distinct visible targets; open and recapture to discover fields. Inline IDs are current-source targets, not persistent annotation anchors. No business writes. Library examples teach available visual mechanisms and never satisfy an authored draft final review.',
  'experience-state-patch':
    'Save only changed field/record paths with expectedVersion; overlapping edits return conflicts.',
  'task-create':
    'Create a task in the selected workspace. Create a linked reminder separately with the returned task ID.',
  'reminder-get':
    'Read the reminder plan and current version before editing or changing recurrence.',
  'notification-list':
    'List scheduled plans and notification history with delivery outcome counts.',
}
const rows = Object.entries(groups).flatMap(([domain, ids]) =>
  ids.split(' ').map((operation) => ({
    operation,
    domain,
    mode: writes.has(operation) ? 'write' : 'read',
    schemaAvailable: Object.hasOwn(schemas, operation) || reminderSchemas.has(operation),
    ...(nativeExperienceOperations.has(operation)
      ? {
          typedFacade: experienceToolName(operation),
          httpRoute:
            '/api/experience/' + (operation === 'experience-capture' ? 'capture' : operation),
        }
      : { typedFacade: 'workspace_' + operation.replaceAll('-', '_') }),
    ...(notes[operation] ? { purpose: notes[operation] } : {}),
  })),
)
export const governanceOperations = new Set(rows.map((row) => row.operation))
const query = z
  .object({ workspaceId: z.uuid(), domain: z.enum(Object.keys(groups)).optional() })
  .strict()
const detail = query
  .omit({ domain: true })
  .extend({ operation: z.string().min(1).max(64) })
  .strict()

export function operationContract(raw, { describe, available, Problem }) {
  const { workspaceId, domain, operation } = (describe ? detail : query).parse(raw)
  const operations = rows.filter(
    (item) =>
      (!domain || item.domain === domain) && available(workspaceId, item.operation, item.mode),
  )
  if (!describe) {
    return {
      contractVersion: operationContractVersion,
      describeTool: describeOperationTool,
      transport: {
        native: describeOperationTool,
        http: 'POST /api/v1/workspace/operation-describe',
      },
      operations,
    }
  }
  const item = operations.find((item) => item.operation === operation)
  if (!item) {
    throw new Problem(404, 'Operation is unavailable for this Workspace and grant.')
  }
  if (!item.schemaAvailable) {
    return {
      contractVersion: operationContractVersion,
      ...item,
      guideTopic: 'operation-governance',
    }
  }
  const contract = reminderSchemas.has(operation)
    ? reminderContract({ operation })
    : {
        inputSchema: z.toJSONSchema(schemas[operation], { io: 'input' }),
      }
  if (operation === 'task-update') {
    contract.notes = ['Omit workspaceId when editing through a scoped grant.']
  }
  return {
    contractVersion: operationContractVersion,
    ...item,
    ...contract,
    errorFields: [
      'status',
      'error',
      'code',
      'path',
      'remedy',
      'retryable',
      'issues',
      'expected',
      'received',
      'conflictPaths',
    ],
  }
}

const problems = {
  400: ['INVALID_INPUT', 'Correct the request using the operation schema.'],
  401: ['UNAUTHENTICATED', 'Check the connector authentication.'],
  403: ['FORBIDDEN', 'Check the Workspace and operation grant.'],
  404: ['NOT_FOUND', 'Use an accessible current object or operation.'],
  409: ['CONFLICT', 'Read the current revision or version before issuing a new command.'],
  410: ['GONE', 'Read the current object lifecycle.'],
  413: ['PAYLOAD_TOO_LARGE', 'Reduce the request size.'],
  422: ['INVALID_OPERATION', 'Use the diagnostics to correct the candidate or command.'],
  429: ['RATE_LIMITED', 'Wait before retrying the same request.'],
  500: ['INTERNAL', 'Retry the same request ID where supported.'],
  503: ['UNAVAILABLE', 'Retry the same request ID where supported.'],
}

function fieldIssues(entries, prefix = []) {
  return entries.flatMap(({ path = [], code, message, keys, errors }) => {
    const at = [...prefix, ...path]
    if (code === 'unrecognized_keys') {
      return keys.map((key) => ({
        path: [...at, key].join('.'),
        code,
        message: 'Unrecognized field',
      }))
    }
    if (code === 'invalid_union' && errors?.length) {
      return [
        { path: at.join('.') || '$', code, message: 'Expected an allowed input variant' },
        ...errors.flatMap((branch) => fieldIssues(branch, at)),
      ]
    }
    return [{ path: at.join('.') || '$', code, message }]
  })
}
export function operationError(error, status) {
  const [fallback, remedy] = problems[status] ?? [
    'REQUEST_REJECTED',
    'Review the operation contract.',
  ]
  const code = error.operationCode ?? fallback
  const validation = error instanceof z.ZodError
  const issues = validation ? fieldIssues(error.issues).slice(0, 24) : error.operationIssues
  const path =
    error.operationPath ??
    issues?.find((issue) => issue.path !== '$' && issue.code !== 'invalid_union')?.path ??
    issues?.[0]?.path ??
    '$'
  // Only validated version numbers and path coordinates are exposed on conflicts.
  const stateConflict =
    code === 'STATE_CONFLICT'
      ? {
          ...(Number.isSafeInteger(error.expected) && { expected: error.expected }),
          ...(Number.isSafeInteger(error.received) && { received: error.received }),
          ...(Array.isArray(error.conflictPaths) && { conflictPaths: error.conflictPaths }),
        }
      : {}
  return {
    error: validation
      ? issues.map((issue) => issue.path + ': ' + issue.message).join('; ')
      : status === 500
        ? 'Workpane request failed'
        : error.message,
    status,
    code,
    path,
    remedy: error.operationRemedy ?? remedy,
    retryable: error.retryable ?? [429, 500, 503].includes(status),
    ...(issues ? { issues } : {}),
    ...stateConflict,
  }
}
