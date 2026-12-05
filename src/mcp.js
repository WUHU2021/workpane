import { describeOperationTool, experienceToolName } from './experience/tools.js'
import { workspaceOperations } from './agent-workspace.js'
import { experienceSchemas } from './experience/contracts.js'
import { authorSchemas } from './experience/author.js'
import { experienceCaptureInput } from './experience/capture-contract.js'
import { reminderCommand, notificationSchedule } from './tasks/inputs.js'
import { reviewList, reviewGet, reviewFeed, reviewUpdate } from './inline-review.js'
import { localUrl } from './config.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { publishInput, workspaceInput } from './store.js'
import {
  listContentsInput,
  listWorkspacesInput,
  manageFolderInput,
  updateContentInput,
  updateWorkspaceInput,
  contentLifecycleInput,
  workspaceLifecycleInput,
} from './organization-input.js'
import {
  contextInput,
  messageInput,
  readMessagesInput,
  showInput,
  stateInput,
} from './collaboration.js'
import { version } from './about.js'
import { guideInput, readBootstrap } from './standards.js'
import { readAnnotationsInput } from './annotations.js'
import { assetGetInput, assetImportInput, assetListInput } from './file-assets.js'

const origin = localUrl(process.env).origin
const token = process.env.WORKPANE_TOKEN
const scopedToken = process.env.WORKPANE_WORKSPACE_TOKEN
const collaborationToken = scopedToken || token
const workspaceScope = process.env.WORKPANE_MCP_WORKSPACE
  ? z.uuid().parse(process.env.WORKPANE_MCP_WORKSPACE)
  : null
if (!token && !collaborationToken) {
  throw new Error('Set WORKPANE_TOKEN before starting the local MCP adapter')
}
const server = new McpServer(
  { name: 'workpane', version },
  {
    instructions: readBootstrap(),
  },
)

const text = (value) => ({ content: [{ type: 'text', text: value }] })
const request = (route, body) =>
  fetch(new URL(route, origin), {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
const register = (name, description, inputSchema, action) => {
  server.registerTool(name, { description, inputSchema }, async (input) => {
    try {
      const target = input.workspaceId ?? input.reference?.workspaceId
      if (
        workspaceScope &&
        ((target && target !== workspaceScope) ||
          input.refs?.some((ref) => ref.workspaceId !== workspaceScope) ||
          name === 'create_workspace')
      ) {
        return { ...text('Workspace is outside this MCP adapter’s scope'), isError: true }
      }
      const response = await action(input)
      const data = await response.json()
      if (!response.ok) {
        return {
          ...text(data.code ? JSON.stringify(data) : (data.error ?? 'Workpane request failed')),
          isError: true,
        }
      }
      if (workspaceScope && name === 'list_workspaces') {
        const { content, folders, ...workspace } = data
        const search = [workspace.title, workspace.summary, ...workspace.tags]
          .join(' ')
          .toLowerCase()
        const matchingStatus = input.status === 'all' || input.status === workspace.status
        return text(
          JSON.stringify(
            !input.offset && matchingStatus && search.includes(input.query.toLowerCase())
              ? [workspace]
              : [],
          ),
        )
      }
      if (name === 'workpane_capture_preview' && Array.isArray(data.captures)) {
        const images = data.captures.map(({ data: bytes, mimeType }) => ({
          type: 'image',
          data: bytes,
          mimeType,
        }))
        const metadata = { ...data, captures: data.captures.map(({ data, ...frame }) => frame) }
        return { content: [{ type: 'text', text: JSON.stringify(metadata) }, ...images] }
      }
      return text(JSON.stringify(data))
    } catch {
      return { ...text('Could not reach the local Workpane service'), isError: true }
    }
  })
}
if (token) {
  const authorDescriptions = {
    'design-start':
      'Start persistent visual or interactive work with the deployed author contract, Workspace context and design principles.',
    'experience-catalog':
      'Read current component/function schemas and author grammar by capability group or component.',
    'experience-draft':
      'Create a diagnosed Experience draft. Pin baseRevision when updating existing content. Set artifact.metadata.title.',
    'experience-read':
      'Read complete Experience source and review, by draftId or contentId and optional fixed revisionId.',
    'experience-patch':
      'Patch complete stable named statements at expectedVersion; retain saved fields and recheck affected Policy scopes.',
    'experience-review':
      'Record each scoped reflection at sourceHash; batch non-final scopes with reviews:[{scope,reflection}] in one atomic version. Final scope requires matching rendered preview evidence.',
    'experience-commit':
      'Publish a valid, reviewed draft at expectedVersion. Retry identical input with the same requestId.',
    'experience-abort': 'Discard an open draft at expectedVersion.',
    'experience-state-read':
      'Read persisted declared fields and path versions. View fields remain ephemeral.',
    'experience-state-patch':
      'Patch declared fields using stable record IDs. Overlapping concurrent changes return conflicts; never retry a stale whole snapshot.',
    'experience-capture':
      'Inspect a current catalog example using its previewRequest, then capture your own exact draft/revision and isolated click/fill/select/check/slide actions. Returns actual MCP image blocks. Library example captures do not qualify as final review evidence for authored content.',
  }
  for (const [operation, schema] of Object.entries({
    ...authorSchemas,
    ...experienceSchemas,
    ...(token ? { 'experience-capture': experienceCaptureInput } : {}),
  })) {
    const name = experienceToolName(operation)
    register(
      name,
      authorDescriptions[operation],
      z.object({ workspaceId: z.uuid(), input: schema }).strict(),
      (body) =>
        request(
          '/api/experience/' + (operation === 'experience-capture' ? 'capture' : operation),
          body,
        ),
    )
  }
}
if (collaborationToken) {
  const workspace = z.object({ workspaceId: z.uuid() }).strict()
  const contracts = (route, input) =>
    fetch(new URL('/api/v1/workspace/' + route, origin), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${collaborationToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(input),
    })
  register(
    'list_operations',
    'Discover authorized Workspace operations before using Workspace collaboration tools.',
    workspace.extend({
      domain: z
        .enum([
          'workflow',
          'task',
          'reminder',
          'state',
          'review',
          'content',
          'asset',
          'annotation',
          'collaboration',
          'experience',
        ])
        .optional(),
    }),
    (input) => contracts('operation-index', input),
  )
  register(
    describeOperationTool,
    'Read the exact input contract for an authorized Workspace operation.',
    workspace.extend({ operation: z.string().min(1).max(64) }),
    (input) => contracts('operation-describe', input),
  )
}
if (token) {
  register(
    'list_workspaces',
    'Find workspaces by title, summary or tag. Defaults to active; use status to find archived workspaces.',
    listWorkspacesInput,
    ({ query, offset, status }) =>
      workspaceScope
        ? request(`/api/workspaces/${workspaceScope}?metadata=true`)
        : request('/api/workspaces?' + new URLSearchParams({ q: query, offset, status })),
  )
  register('create_workspace', 'Create a persistent workspace.', workspaceInput, (input) =>
    request('/api/workspaces', input),
  )
  register(
    'set_workspace_lifecycle',
    'Archive a workspace or restore it to the active list. Keeps its content and links.',
    workspaceLifecycleInput,
    (input) => request('/api/workspaces/lifecycle', input),
  )
  register(
    'list_asset_import_roots',
    'List configured local asset import root IDs.',
    z.object({}),
    () => request('/api/assets/roots'),
  )
  register(
    'import_asset',
    'Import a local file by configured root ID and relative path. Optional SHA-256 and request ID.',
    assetImportInput,
    (input) => request('/api/assets/import-local', input),
  )
  register(
    'list_assets',
    'List uploaded file assets and their metadata.',
    assetListInput,
    (input) => request('/api/assets/list', input),
  )
  register(
    'get_asset',
    'Read archived or active file asset metadata and its Workpane link.',
    assetGetInput,
    (input) => request('/api/assets/get', input),
  )
  register(
    'get_workspace',
    'Read workspace metadata and current content references.',
    z.object({
      workspaceId: z.uuid(),
      offset: z.number().int().min(0).default(0),
    }),
    ({ workspaceId, offset }) => request(`/api/workspaces/${workspaceId}?offset=${offset}`),
  )
  register(
    'publish_content',
    'Publish reading documents or a bounded file package. For persistent interactive work start with workpane_design_start. Updating requires the current revision ID.',
    publishInput,
    (input) => request('/api/content', input),
  )
  register(
    'get_content',
    'Read a content revision, optionally with an 8,000-character text excerpt and next offset.',
    z.object({
      contentId: z.uuid(),
      revisionId: z.uuid().optional(),
      excerpt: z.boolean().default(false),
      offset: z.number().int().min(0).default(0),
    }),
    ({ contentId, revisionId, excerpt, offset }) => {
      const query = new URLSearchParams({ excerpt, offset })
      if (revisionId) {
        query.set('revision', revisionId)
      }
      if (workspaceScope) {
        query.set('workspaceId', workspaceScope)
      }
      return request(`/api/content/${contentId}?${query}`)
    },
  )
  const query = (input) =>
    new URLSearchParams(Object.entries(input).filter(([, value]) => value !== undefined))
  register(
    'list_contents',
    'List content with title search, folder paths, sorting, pagination and optional archive or trash. Use folderId null for root.',
    listContentsInput,
    (input) =>
      request(
        '/api/library?' +
          query({ ...input, folderId: input.folderId === null ? 'root' : input.folderId }),
      ),
  )
  register(
    'manage_folder',
    'Create, rename, move or delete an empty folder in a workspace. Use parentId null for root.',
    manageFolderInput,
    (input) => request('/api/organization/folder', input),
  )
  register(
    'update_content',
    'Rename or move active content without creating a revision. Use folderId null for root.',
    updateContentInput,
    (input) => request('/api/organization/content', input),
  )
  register(
    'set_content_lifecycle',
    'Archive, trash or restore content. Confirm clearHome when archiving or trashing the current homepage.',
    contentLifecycleInput,
    (input) => request('/api/organization/lifecycle', input),
  )
  register(
    'update_workspace',
    'Update Workspace icon or Home. Omit a field to preserve it, or use null to clear it. Use a single Emoji or a built-in preset for icon.',
    updateWorkspaceInput,
    (input) => request('/api/organization/workspace', input),
  )
  register(
    'get_guide',
    'Discover the Workpane Standards version and topics before a persistent task. Read only the needed topic. Reuse a known version or pin a revision across pages.',
    guideInput,
    (input) => request('/api/guide', input),
  )
  register(
    'get_context',
    'Get live display targets, saved selections, and state key metadata. Use stateKey to read one value.',
    contextInput,
    (input) => request('/api/context?' + query(input)),
  )
  register(
    'update_state',
    'Save one versioned JSON state value. expectedVersion 0 creates an absent key.',
    stateInput,
    (input) => request('/api/state', input),
  )
  register(
    'show_content',
    'Offer a revision to one explicitly chosen client and pane, or return a stable link.',
    showInput,
    (input) => request('/api/show', input),
  )
  register(
    'send_message',
    'Record a message to one workspace. Reuse dedupeId for a retry only.',
    messageInput,
    (input) => request('/api/messages', input),
  )
  register(
    'get_messages',
    'Read one bounded page of workspace messages, newest first. Use next as before for older messages.',
    readMessagesInput,
    (input) => request('/api/messages?' + query(input)),
  )
  register(
    'list_reviews',
    'List Markdown and Experience reviews in an explicitly granted workspace. Reads pinned quotes and revisions.',
    reviewList,
    (input) => request('/api/reviews?' + query(input)),
  )
  register('get_review', 'Read one exact review and its reply history.', reviewGet, (input) =>
    request('/api/reviews/item?' + query(input)),
  )
  register(
    'read_review_changes',
    'Read one explicitly granted workspace review feed after its last processed sequence.',
    reviewFeed,
    (input) => request('/api/reviews/changes?' + query(input)),
  )
  register(
    'update_review',
    'Reply, resolve or reopen a review with expectedVersion. Link a reply to a processed content revision; original user notes are protected.',
    reviewUpdate,
    (input) => request('/api/reviews/update', input),
  )
  register(
    'get_annotations',
    'Read saved point and rectangle notes for one exact image revision. Coordinates are fractions of the image from the top-left corner. Use next as before for older notes.',
    readAnnotationsInput,
    (input) => request('/api/annotations?' + query(input)),
  )
}
if (collaborationToken) {
  if (!token) {
    register('get_guide', 'Read the current versioned Workpane Standards.', guideInput, (input) =>
      fetch(new URL('/api/v1/guide', origin), {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + collaborationToken,
          'content-type': 'application/json',
        },
        body: JSON.stringify(input),
      }),
    )
  }
  const input = z
    .object({ workspaceId: z.uuid(), input: z.record(z.string(), z.unknown()).default({}) })
    .strict()
  for (const operation of workspaceOperations) {
    const schema =
      operation === 'reminder-save'
        ? input.extend({ input: reminderCommand })
        : operation === 'notification-schedule'
          ? input.extend({ input: notificationSchedule })
          : input
    register(
      'workspace_' + operation.replaceAll('-', '_'),
      'Workspace collaboration v1: ' + operation,
      schema,
      (body) =>
        fetch(new URL('/api/v1/workspace/' + operation, origin), {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + collaborationToken,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
    )
  }
}
await server.connect(new StdioServerTransport())
