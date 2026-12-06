import { quoteComparisonArtifact } from '../../src/experience/author-patterns.js'
const now = () => new Date().toISOString()

function fileEntry({ fileRoot, fileEntries }, path) {
  if (!path.length) {
    return { roots: [{ id: 'demo', label: fileRoot }] }
  }
  if (path[0] !== 'demo' || path.length > 2) {
    return null
  }
  if (path[1]) {
    return Object.hasOwn(fileEntries, path[1]) ? fileEntries[path[1]] : null
  }
  return {
    kind: 'directory',
    name: fileRoot,
    next: null,
    limited: false,
    stamp: 'sample',
    entries: Object.values(fileEntries)
      .map(({ name, kind }) => ({ name, kind }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}

const byId = (rows, id) => rows.find((row) => row.id === id)

function contentRead({ contents }, id, subroute) {
  const content = byId(contents, id)
  if (!content) {
    return null
  }
  if (subroute === 'revisions') {
    return [{ id: content.revisionId, title: content.title, createdAt: content.createdAt }]
  }
  if (subroute === 'source' || subroute === 'copy') {
    return {
      text: content.experience?.program ?? content.text ?? content.markup ?? '',
      kind: content.kind,
    }
  }
  return content
}

function workspaceList({ workspaces }, query) {
  const term = (query.get('q') ?? '').toLowerCase()
  const status = query.get('status') ?? 'active'
  return workspaces.filter(
    (workspace) => workspace.status === status && workspace.title.toLowerCase().includes(term),
  )
}

function library({ contents }, query) {
  const term = (query.get('search') ?? '').toLowerCase()
  const visible = contents.filter(
    (item) =>
      item.workspaceId === query.get('workspaceId') && item.title.toLowerCase().includes(term),
  )
  return { content: visible.map(({ experience, markup, ...row }) => row), nextOffset: null }
}

function experienceContext({ contents, tasks }, input) {
  const page = byId(contents, input.contentId)
  if (!page?.experience) {
    return { historical: false, resources: [], tasks: {} }
  }
  const resources = page.experience.assets
    .map((id) => byId(contents, id))
    .filter(Boolean)
    .map(({ id, preview }) => ({ id, url: preview }))
  const taskRecords = page.experience.sources
    .filter((source) => source.type === 'task')
    .map(({ taskId }) => [taskId, byId(tasks, taskId)])
    .filter(([, task]) => task)
  return {
    historical: false,
    revisionId: page.revisionId,
    resources,
    tasks: Object.fromEntries(taskRecords),
  }
}

function experienceAction({ contents }, input) {
  const action = byId(contents, input.contentId)?.experience?.actions.find(
    ({ id }) => id === input.actionId,
  )
  const target = byId(contents, action?.contentId ?? action?.assetId)
  return target ? { link: target.link } : null
}

function createWorkspace({ workspaces }, input) {
  if (!input.title?.trim()) {
    return null
  }
  const createdAt = now()
  const workspace = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    summary: '',
    icon: null,
    folders: [],
    tags: [],
    homeContentId: null,
    status: 'active',
    createdAt,
    updatedAt: createdAt,
  }
  workspaces.unshift(workspace)
  return workspace
}

function workspaceLifecycle({ workspaces }, input) {
  const workspace = byId(workspaces, input.workspaceId)
  if (!workspace) {
    return null
  }
  workspace.status = input.action === 'archive' ? 'archived' : 'active'
  workspace.updatedAt = now()
  return workspace
}

function updateWorkspace(workspace, input) {
  for (const field of ['title', 'icon', 'summary', 'homeContentId']) {
    if (Object.hasOwn(input, field)) {
      workspace[field] = input[field]
    }
  }
  return workspace
}

function folderChange(workspace, input, contents) {
  const folder = byId(workspace.folders, input.folderId)
  if (input.action === 'create') {
    const created = {
      id: crypto.randomUUID(),
      name: input.name,
      parentId: input.parentId ?? null,
      createdAt: now(),
    }
    workspace.folders.push(created)
    return created
  }
  if (!folder) {
    return null
  }
  if (input.action === 'rename') {
    folder.name = input.name
  }
  if (input.action === 'move') {
    folder.parentId = input.parentId ?? null
  }
  if (input.action === 'delete') {
    const used =
      contents.some(({ folderId }) => folderId === folder.id) ||
      workspace.folders.some(({ parentId }) => parentId === folder.id)
    if (used) {
      return null
    }
    workspace.folders = workspace.folders.filter(({ id }) => id !== folder.id)
  }
  return folder
}

function changeContent(item, input) {
  for (const field of ['title', 'folderId']) {
    if (Object.hasOwn(input, field)) {
      item[field] = input[field]
    }
  }
  return item
}

function contentLifecycle(item, input, workspace) {
  item.status =
    { archive: 'archived', trash: 'trashed', restore: 'active' }[input.action] ?? item.status
  if (input.clearHome && workspace.homeContentId === item.id) {
    workspace.homeContentId = null
  }
  return item
}

function organize({ workspaces, contents }, operation, input) {
  const workspace = byId(workspaces, input.workspaceId)
  if (!workspace) {
    return null
  }
  workspace.updatedAt = now()
  if (operation === 'workspace') {
    return updateWorkspace(workspace, input)
  }
  if (operation === 'folder') {
    return folderChange(workspace, input, contents)
  }
  const item = byId(contents, input.contentId)
  if (!item || item.workspaceId !== workspace.id) {
    return null
  }
  if (operation === 'content') {
    return changeContent(item, input)
  }
  if (operation === 'lifecycle') {
    return contentLifecycle(item, input, workspace)
  }
  return null
}

function recordAnnotation(annotations, input) {
  const annotation = { ...input, id: crypto.randomUUID(), createdAt: now(), actor: 'Demo' }
  annotations.push(annotation)
  return annotation
}

export function createWorkspaceRoutes(data) {
  const annotations = []
  return {
    reads: {
      workspaces: (query) => workspaceList(data, query),
      library: (query) => library(data, query),
      annotations: (query) => ({
        annotations: annotations.filter((row) => row.contentId === query.get('contentId')),
        next: null,
      }),
      context: () => ({ selections: [], clients: [], context: null }),
      messages: () => ({ messages: [], next: null }),
    },
    writes: {
      workspaces: (input) => createWorkspace(data, input),
      'workspaces/lifecycle': (input) => workspaceLifecycle(data, input),
      'experience/context': (input) => experienceContext(data, input),
      'experience/action': (input) => experienceAction(data, input),
      'experience/state-read': () => ({ values: {}, version: 0 }),
      'stage2/browser/activity': () => ({ events: [], nextOffset: null }),
      annotations: (input) => recordAnnotation(annotations, input),
    },
    fileEntry: (path) => fileEntry(data, path),
    contentRead: (id, route) => contentRead(data, id, route),
    findWorkspace: (id) => byId(data.workspaces, id),
    organize: (operation, input) => organize(data, operation, input),
    example: (query) => ({
      artifact: quoteComparisonArtifact(query.get('locale')),
      resources: [],
      tasks: {},
    }),
  }
}
