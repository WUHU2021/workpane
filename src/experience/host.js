import { z } from 'zod'
const reference = z
  .object({ workspaceId: z.uuid(), contentId: z.uuid(), revisionId: z.uuid() })
  .strict()
const actionInput = reference
  .extend({
    actionId: z.string().min(1).max(80),
    requestId: z.string().min(1).max(128),
    expectedVersion: z.number().int().positive().optional(),
  })
  .strict()
export function experienceHost(store, tasks, assets, Problem) {
  function document(raw, owner) {
    const input = reference.parse(raw)
    store.requireWorkspaceOwner(input.workspaceId, owner)
    return { ...input, ...store.experience.document(input.workspaceId, input) }
  }
  function resolved(artifact, workspaceId, owner) {
    const resources = artifact.assets.map((value) => {
      const ref = typeof value === 'string' ? { id: value } : value
      const asset = assets.lookup(workspaceId, ref.id, ref.revisionId)
      if (asset.status !== 'active') {
        throw new Problem(404, 'Referenced asset is not active.')
      }
      return {
        id: ref.id,
        url: '/api/assets/' + workspaceId + '/' + ref.id + '/' + asset.revisionId,
        attribution: ref.attribution,
        mimeType: asset.mimeType,
        sha256: asset.sha256,
        sizeBytes: asset.sizeBytes,
      }
    })
    const taskIds = new Set([
      ...artifact.sources.filter((s) => s.type === 'task').map((s) => s.taskId),
      ...artifact.actions.filter((a) => a.type.startsWith('task.')).map((a) => a.taskId),
    ])
    const records = {}
    for (const id of taskIds) {
      if (!tasks) {
        throw new Problem(503, 'Tasks are unavailable.')
      }
      records[id] = tasks.taskDetails(
        { id: owner, workspace: workspaceId, verified: true },
        id,
      ).task
    }
    return { resources, tasks: records }
  }
  return {
    resolved,
    context(raw, owner) {
      const d = document(raw, owner)
      return {
        ...resolved(d.artifact, d.workspaceId, owner),
        historical: d.content.revisionId !== d.content.currentRevision,
        revisionId: d.revisionId,
      }
    },
    action(raw, owner) {
      const input = actionInput.parse(raw)
      const d = document(
        {
          workspaceId: input.workspaceId,
          contentId: input.contentId,
          revisionId: input.revisionId,
        },
        owner,
      )
      if (
        d.content.status !== 'active' ||
        d.content.revisionId !== d.content.currentRevision ||
        store.getWorkspace(input.workspaceId, 0).status !== 'active'
      ) {
        throw Object.assign(new Problem(409, 'Only the current active page can perform actions.'), {
          operationCode: 'HISTORICAL_ACTION',
        })
      }
      const action = d.artifact.actions.find((a) => a.id === input.actionId)
      if (!action) {
        throw new Problem(403, 'This action is not declared by the page.')
      }
      if (action.type.startsWith('task.')) {
        if (!tasks) {
          throw new Problem(503, 'Tasks are unavailable.')
        }
        if (!input.expectedVersion) {
          throw new Problem(400, 'Read the current task version before updating it.')
        }
        const actor = { id: owner, workspace: input.workspaceId, verified: true, auditId: owner }
        tasks.taskDetails(actor, action.taskId)
        const changes = action.type === 'task.complete' ? { state: 'completed' } : action.changes
        const result = tasks.writeTask(
          actor,
          {
            ...changes,
            id: action.taskId,
            expectedVersion: input.expectedVersion,
            requestId: input.requestId,
          },
          'update',
        )
        return { result, task: tasks.taskDetails(actor, action.taskId).task }
      }
      const id = action.type === 'asset.open' ? action.assetId : action.contentId
      const content = store.getContent(id, action.revisionId)
      if (content.workspaceId !== input.workspaceId || content.status === 'trashed') {
        throw new Problem(404, 'Action target is unavailable.')
      }
      if (action.type === 'asset.open') {
        assets.lookup(input.workspaceId, id, action.revisionId)
      }
      return {
        link:
          '/w/' +
          input.workspaceId +
          '?content=' +
          id +
          (action.revisionId ? '&revision=' + action.revisionId : ''),
      }
    },
  }
}
