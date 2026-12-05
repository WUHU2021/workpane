import { randomUUID, createHash } from 'node:crypto'
import { transaction } from '../organization.js'
import { validateRuntimeState } from './engine.js'
import { validateArtifactIsolated } from './engine-worker.js'
import { RUNTIME } from './catalog.js'
import { experienceSchemas, experienceMutation } from './contracts.js'
import { experienceState } from './state.js'
import { POLICY, digest, reconcilePolicy } from './policy.js'
export function experienceStore(db, { Problem, getContent, organize }) {
  db.exec(`CREATE TABLE IF NOT EXISTS experience_revision(id TEXT PRIMARY KEY REFERENCES revision(id),artifact TEXT NOT NULL,review TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS experience_draft(id TEXT PRIMARY KEY,workspace TEXT NOT NULL REFERENCES workspace(id),principal TEXT NOT NULL,state TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS experience_receipt(workspace TEXT NOT NULL,principal TEXT NOT NULL,request TEXT NOT NULL,fingerprint TEXT NOT NULL,response TEXT NOT NULL,PRIMARY KEY(workspace,principal,request)) STRICT;`)
  const fail = (status, code, message, details = {}) => {
    throw Object.assign(new Problem(status, message), {
      code,
      operationCode: code,
      path: details.path ?? [],
      retryable: false,
      ...details,
      operationIssues: details.relatedIssues,
    })
  }
  function readRevision(id) {
    const r = db.prepare('SELECT artifact,review FROM experience_revision WHERE id=?').get(id)
    if (!r) {
      fail(404, 'EXPERIENCE_NOT_FOUND', 'Experience revision not found.')
    }
    return { artifact: JSON.parse(r.artifact), review: JSON.parse(r.review) }
  }
  function document(workspace, input) {
    let content
    try {
      content = getContent(input.contentId, input.revisionId)
    } catch {
      fail(404, 'EXPERIENCE_NOT_FOUND', 'Experience revision not found.')
    }
    if (
      content.workspaceId !== workspace ||
      content.kind !== 'experience' ||
      content.status === 'trashed'
    ) {
      fail(404, 'EXPERIENCE_NOT_FOUND', 'Experience revision not found.')
    }
    return {
      content,
      ...readRevision(content.revisionId),
      link: '/w/' + workspace + '?content=' + content.id + '&revision=' + content.revisionId,
    }
  }
  let taskResolver = null
  function references(workspace, artifact) {
    const errors = []
    if (
      ['sources', 'assets', 'actions'].reduce((sum, key) => sum + (artifact[key]?.length ?? 0), 0) >
      512
    ) {
      return [
        {
          code: 'REFERENCE_LIMIT',
          path: ['sources'],
          message: 'An artifact may declare at most 512 total resources and actions.',
        },
      ]
    }
    const bad = (path) =>
      errors.push({
        code: 'REFERENCE_NOT_FOUND',
        path,
        message: 'Reference is not available in this Workspace.',
      })
    const check = (type, id, revisionId, path) => {
      if (type === 'task') {
        try {
          if (
            !taskResolver ||
            !taskResolver(
              workspace,
              id,
              db.prepare('SELECT owner FROM workspace WHERE id=?').get(workspace)?.owner,
            )
          ) {
            bad(path)
          }
        } catch {
          bad(path)
        }
        return
      }
      let c
      try {
        c = getContent(id, revisionId)
      } catch {
        bad(path)
        return
      }
      if (
        c.workspaceId !== workspace ||
        c.status !== 'active' ||
        (type === 'asset' &&
          !db.prepare('SELECT 1 FROM file_asset WHERE revisionId=?').get(c.revisionId))
      ) {
        bad(path)
      }
    }
    for (const [i, s] of (artifact.sources ?? []).entries()) {
      check(s.type, s.taskId ?? s.contentId ?? s.assetId, s.revisionId, ['sources', i])
    }
    for (const [i, a] of (artifact.assets ?? []).entries()) {
      check(
        'asset',
        typeof a === 'string' ? a : a.id,
        typeof a === 'string' ? undefined : a.revisionId,
        ['assets', i],
      )
    }
    for (const [i, a] of (artifact.actions ?? []).entries()) {
      check(
        a.type.startsWith('task.') ? 'task' : a.type === 'asset.open' ? 'asset' : 'content',
        a.taskId ?? a.assetId ?? a.contentId,
        a.revisionId,
        ['actions', i],
      )
    }
    return errors
  }
  const preparations = new WeakMap()
  // Worker validation proves expression cost for declared bounds. Continuity and
  // writes check composed saved values against those bounds without reparsing source.
  const state = experienceState(db, {
    fail,
    document,
    validateRuntime(artifact, values) {
      const result = validateRuntimeState({ stateSchema: artifact.stateSchema }, values)
      if (!result.ok) {
        fail(422, 'STATE_RUNTIME', 'State exceeds runtime constraints.', {
          relatedIssues: result.diagnostics,
        })
      }
    },
  })
  function compactReport(artifact, report) {
    return {
      artifactHash: digest(artifact),
      validatedBuild: RUNTIME,
      index: report.index ?? [],
      diagnostics: report.diagnostics ?? [],
      capabilityManifest: report.capabilityManifest,
      limitsProfile: report.limitsProfile,
    }
  }
  function checked(artifact, workspace, validation) {
    if (
      !validation ||
      validation.artifactHash !== digest(artifact) ||
      validation.validatedBuild !== RUNTIME
    ) {
      fail(
        409,
        'VALIDATION_REQUIRED',
        'Validate this draft in the isolated worker before continuing.',
      )
    }
    const report = structuredClone(validation)
    if (workspace) {
      report.diagnostics.push(...references(workspace, artifact))
    }
    return report
  }
  function valid(report) {
    if (report.diagnostics.length) {
      fail(422, 'TECHNICAL_VALIDATION', 'Experience has validation errors.', {
        relatedIssues: report.diagnostics,
      })
    }
    return report
  }
  function load(workspace, principal, id) {
    const row = db
      .prepare('SELECT state FROM experience_draft WHERE id=? AND workspace=? AND principal=?')
      .get(id, workspace, principal)
    if (!row) {
      fail(404, 'DRAFT_NOT_FOUND', 'Draft not found for this principal.')
    }
    return JSON.parse(row.state)
  }
  function save(workspace, principal, draft) {
    db.prepare(
      'INSERT INTO experience_draft VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state',
    ).run(draft.draftId, workspace, principal, JSON.stringify(draft))
    return draft
  }
  function base(workspace, pin) {
    if (!pin) {
      return
    }
    const current = document(workspace, pin)
    if (current.content.currentRevision !== pin.revisionId || current.content.status !== 'active') {
      fail(409, 'REVISION_CONFLICT', 'Read the current active revision before editing.')
    }
    return current
  }
  function run(workspace, principal, op, input, context) {
    if (op.startsWith('experience-state-')) {
      return state.run(
        workspace,
        context.stateOwner ?? principal,
        input,
        op === 'experience-state-patch',
      )
    }
    if (op === 'experience-read') {
      return input.draftId ? load(workspace, principal, input.draftId) : document(workspace, input)
    }
    if (op === 'experience-draft') {
      const current = base(workspace, input.baseRevision)
      const report = checked(input.artifact, workspace, context.validation)
      if (current) {
        state.continuity(workspace, current.content.id, input.artifact)
      }
      const d = {
        draftId: randomUUID(),
        draftVersion: 1,
        version: 1,
        status: 'open',
        base: input.baseRevision ?? null,
        artifact: input.artifact,
        validation: context.validation,
        diagnostics: report.diagnostics,
        policyVersion: POLICY,
        challenges: current?.review.challenges ?? [],
        final: null,
      }
      reconcilePolicy(d, report)
      return save(workspace, principal, d)
    }
    const d = load(workspace, principal, input.draftId)
    if (d.status !== 'open' || d.draftVersion !== input.expectedVersion) {
      fail(409, 'DRAFT_CONFLICT', 'Read the current open draft and version.', {
        expected: d.draftVersion,
        received: input.expectedVersion,
      })
    }
    if (['experience-review', 'experience-commit'].includes(op) && d.policyVersion !== POLICY) {
      fail(
        409,
        'POLICY_CHANGED',
        'The draft policy changed. Call experience-patch to revalidate and obtain the current review scopes before reviewing or committing.',
        {
          expected: POLICY,
          received: d.policyVersion,
          operationRemedy:
            'Call experience-patch with this draftId, its current expectedVersion and a new requestId. Source edits are optional; review the returned current scopes.',
        },
      )
    }
    if (op === 'experience-abort') {
      d.status = 'aborted'
    } else if (op === 'experience-patch') {
      d.artifact = context.candidate
      d.validation = context.validation
      const report = checked(d.artifact, workspace, d.validation)
      if (d.base) {
        state.continuity(workspace, d.base.contentId, d.artifact)
      }
      if (d.policyVersion !== POLICY) {
        d.challenges = []
        d.final = null
      }
      d.diagnostics = report.diagnostics
      reconcilePolicy(d, report)
    } else if (op === 'experience-review') {
      valid(checked(d.artifact, workspace, d.validation))
      if (input.sourceHash !== d.sourceHash) {
        fail(409, 'REVIEW_STALE', 'Review must match the current source hash.')
      }
      if (input.scope === 'final') {
        if (d.challenges.some((c) => !c.reflection)) {
          fail(409, 'CLOSURE_REQUIRED', 'Resolve every scoped challenge before final review.')
        }
        if (!input.previewEvidence || input.previewEvidence.sourceHash !== d.sourceHash) {
          fail(409, 'PREVIEW_REQUIRED', 'Final review requires matching rendered preview evidence.')
        }
        d.final = {
          sourceHash: d.sourceHash,
          reflection: input.reflection,
          previewEvidence: input.previewEvidence,
        }
      } else {
        const reviews = input.reviews ?? [{ scope: input.scope, reflection: input.reflection }]
        const seen = new Set()
        for (const review of reviews) {
          if (review.scope === 'final' || seen.has(review.scope)) {
            fail(
              400,
              'REVIEW_BATCH',
              'Each batch scope must be unique and non-final; final review is a separate request.',
            )
          }
          seen.add(review.scope)
          const c = d.challenges.find((c) => c.scope === review.scope)
          if (!c) {
            fail(409, 'REVIEW_SCOPE', 'Review scope is no longer applicable.', {
              path: ['reviews', reviews.indexOf(review), 'scope'],
            })
          }
          c.reflection = review.reflection
        }
        d.final = null
      }
    } else if (op === 'experience-commit') {
      const report = valid(checked(d.artifact, workspace, d.validation))
      if (
        !d.final ||
        d.final.sourceHash !== d.sourceHash ||
        d.challenges.some((c) => !c.reflection)
      ) {
        fail(
          409,
          'CLOSURE_REQUIRED',
          'Resolve scoped policies and final rendered review before committing.',
        )
      }
      base(workspace, d.base)
      const contentId = d.base?.contentId ?? randomUUID()
      const revisionId = randomUUID()
      const now = new Date().toISOString()
      const title = d.artifact.metadata?.title
      if (!title) {
        fail(422, 'TITLE_REQUIRED', 'Experience metadata.title is required.', {
          path: ['metadata', 'title'],
        })
      }
      const folderId = d.base ? getContent(contentId).folderId : null
      organize.requireFolder(workspace, folderId)
      organize.requireName(workspace, folderId, title, contentId)
      if (d.base) {
        state.continuity(workspace, contentId, d.artifact)
        state.freeze(workspace, contentId, d.base.revisionId)
        db.prepare('UPDATE content SET title=?,currentRevision=?,updatedAt=? WHERE id=?').run(
          title,
          revisionId,
          now,
          contentId,
        )
      } else {
        db.prepare(
          "INSERT INTO content(id,workspaceId,title,kind,source,currentRevision,updatedAt,createdAt,folderId) VALUES (?,?,?,'experience','experience',?,?,?,NULL)",
        ).run(contentId, workspace, title, revisionId, now, now)
      }
      db.prepare(
        "INSERT INTO revision(id,contentId,entry,createdAt,title,source) VALUES (?,?,'experience.json',?,?,'experience')",
      ).run(revisionId, contentId, now, title)
      const bytes = Buffer.from(JSON.stringify(d.artifact))
      db.prepare("INSERT INTO asset VALUES (?,'experience.json','application/json',?,?)").run(
        revisionId,
        createHash('sha256').update(bytes).digest('hex'),
        bytes,
      )
      const review = {
        policyVersion: POLICY,
        challenges: d.challenges,
        final: d.final,
        principal,
        sourceHash: d.sourceHash,
        capabilityManifest: report.capabilityManifest,
        limitsProfile: report.limitsProfile,
      }
      db.prepare('INSERT INTO experience_revision VALUES (?,?,?)').run(
        revisionId,
        JSON.stringify(d.artifact),
        JSON.stringify(review),
      )
      state.freeze(workspace, contentId, revisionId)
      db.prepare(
        "UPDATE workspace_event SET actor=?,verified=1,requestId=? WHERE workspaceId=? AND type='content' AND objectId=? AND revision=?",
      ).run(principal, input.requestId, workspace, contentId, revisionId)
      d.status = 'committed'
      d.draftVersion++
      d.version = d.draftVersion
      save(workspace, principal, d)
      return {
        status: 'published',
        contentId,
        revisionId,
        sourceHash: d.sourceHash,
        link: '/w/' + workspace + '?content=' + contentId + '&revision=' + revisionId,
      }
    }
    d.draftVersion++
    d.version = d.draftVersion
    return save(workspace, principal, d)
  }
  function parseCommand(workspace, op, raw) {
    const ws = db.prepare('SELECT status FROM workspace WHERE id=?').get(workspace)
    if (!ws) {
      fail(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.')
    }
    if (experienceMutation(op) && ws.status !== 'active') {
      fail(409, 'WORKSPACE_READ_ONLY', 'Workspace is not active.')
    }
    if (!experienceSchemas[op]) {
      fail(400, 'UNKNOWN_OPERATION', 'Unknown Experience operation.')
    }
    const stack = [[raw, 0]]
    let count = 0
    while (stack.length) {
      const [v, depth] = stack.pop()
      if (++count > 80000 || depth > 30) {
        fail(413, 'BUDGET', 'Command is too deep or large.')
      }
      if (v && typeof v === 'object') {
        for (const child of Object.values(v)) {
          stack.push([child, depth + 1])
        }
      }
    }
    if (Buffer.byteLength(JSON.stringify(raw) ?? '') > 1048576) {
      fail(413, 'BUDGET', 'Command exceeds 1 MiB.')
    }
    const parsed = experienceSchemas[op].safeParse(raw)
    if (!parsed.success) {
      fail(400, 'INVALID_INPUT', 'Operation input is invalid.', {
        relatedIssues: parsed.error.issues,
      })
    }
    const input = parsed.data
    return input
  }
  function route(workspace, principal, op, raw, context = {}) {
    const input = parseCommand(workspace, op, raw)
    if (!experienceMutation(op)) {
      return run(workspace, principal, op, input, context)
    }
    return transaction(db, () => {
      const fingerprint = digest([op, input, context.stateOwner ?? null])
      // Another request may have committed while worker validation was running.
      const old = db
        .prepare(
          'SELECT fingerprint,response FROM experience_receipt WHERE workspace=? AND principal=? AND request=?',
        )
        .get(workspace, principal, input.requestId)
      if (old) {
        if (old.fingerprint !== fingerprint) {
          fail(409, 'REQUEST_CONFLICT', 'Request ID already used for different inputs.')
        }
        return JSON.parse(old.response)
      }
      let internal = context
      if (['experience-draft', 'experience-patch'].includes(op)) {
        const prepared = preparations.get(context.preparation)
        if (
          !prepared ||
          prepared.workspace !== workspace ||
          prepared.principal !== principal ||
          prepared.fingerprint !== fingerprint
        ) {
          fail(
            409,
            'PREPARATION_REQUIRED',
            'Prepare this exact author operation in the isolated worker first.',
          )
        }
        preparations.delete(context.preparation)
        internal = { ...context, validation: prepared.validation, candidate: prepared.candidate }
      }
      const result = run(workspace, principal, op, input, internal)
      db.prepare('INSERT INTO experience_receipt VALUES (?,?,?,?,?)').run(
        workspace,
        principal,
        input.requestId,
        fingerprint,
        JSON.stringify(result),
      )
      return result
    })
  }
  async function prepare(workspace, principal, op, raw, context = {}) {
    if (!['experience-draft', 'experience-patch'].includes(op)) {
      return undefined
    }
    const input = parseCommand(workspace, op, raw)
    const fingerprint = digest([op, input, context.stateOwner ?? null])
    // An unchanged replay can skip the worker. The write transaction confirms it again.
    const receipt = db
      .prepare(
        'SELECT fingerprint FROM experience_receipt WHERE workspace=? AND principal=? AND request=?',
      )
      .get(workspace, principal, input.requestId)
    if (receipt) {
      if (receipt.fingerprint !== fingerprint) {
        fail(409, 'REQUEST_CONFLICT', 'Request ID already used for different inputs.')
      }
      return Object.freeze({})
    }
    let artifact = input.artifact
    let patch
    if (op === 'experience-patch') {
      const draft = load(workspace, principal, input.draftId)
      if (draft.status !== 'open' || draft.draftVersion !== input.expectedVersion) {
        fail(409, 'DRAFT_CONFLICT', 'Read the current open draft and version.', {
          expected: draft.draftVersion,
          received: input.expectedVersion,
        })
      }
      artifact = draft.artifact
      patch = input
    } else {
      base(workspace, input.baseRevision)
    }
    let report
    try {
      report = await validateArtifactIsolated(artifact, { patch })
    } catch (error) {
      fail(error.retryable ? 503 : 422, error.code ?? 'VALIDATION_FAILED', error.message, {
        path: error.path ?? ['program'],
        retryable: Boolean(error.retryable),
      })
    }
    const token = Object.freeze({})
    const candidate = report.artifact
    preparations.set(token, {
      workspace,
      principal,
      fingerprint,
      candidate,
      validation: compactReport(candidate, report),
    })
    return token
  }
  async function execute(workspace, principal, op, raw, context = {}) {
    const preparation = await prepare(workspace, principal, op, raw, context)
    await context.revalidate?.()
    return route(workspace, principal, op, raw, { ...context, preparation })
  }
  function preview(workspace, principal, id, version) {
    const d = load(workspace, principal, id)
    if (d.status !== 'open' || d.draftVersion !== version) {
      fail(404, 'DRAFT_NOT_FOUND', 'Draft preview expired.')
    }
    const report = valid(checked(d.artifact, workspace, d.validation))
    return {
      artifact: d.artifact,
      sourceHash: d.sourceHash,
      draftVersion: d.draftVersion,
      capabilityManifest: report.capabilityManifest,
      limitsProfile: report.limitsProfile,
    }
  }
  return {
    setTaskResolver(resolver) {
      taskResolver = resolver
    },
    route,
    prepare,
    execute,
    isEnabled: () => true,
    readRevision,
    document,
    preview,
    visualPreview: preview,
    state,
  }
}
