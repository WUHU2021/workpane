import { validateStateValue } from './state-schema.js'
export { validateStateSchema, validateStateValue } from './state-schema.js'
import { createHash } from 'node:crypto'
const clone = (v) => structuredClone(v)
const safe = (k) =>
  typeof k === 'string' &&
  /^[A-Za-z_][\w-]*$/.test(k) &&
  !['__proto__', 'prototype', 'constructor'].includes(k)
export const fieldSignature = (f) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        f.scope,
        f.type,
        f.nullable,
        f.meaning,
        f.unit,
        f.values,
        f.properties,
        f.items,
      ]),
    )
    .digest('hex')
const pathKey = (p) => JSON.stringify(p)
const overlap = (a, b) =>
  a.every((x, i) => i >= b.length || JSON.stringify(x) === JSON.stringify(b[i]))
export function experienceState(db, { fail, document, validateRuntime }) {
  db.exec(`CREATE TABLE IF NOT EXISTS experience_personal(owner TEXT NOT NULL,content TEXT NOT NULL REFERENCES content(id),value TEXT NOT NULL,version INTEGER NOT NULL,PRIMARY KEY(owner,content)) STRICT;
    CREATE TABLE IF NOT EXISTS experience_state_snapshot(revision TEXT NOT NULL REFERENCES revision(id),owner TEXT NOT NULL,value TEXT NOT NULL,version INTEGER NOT NULL,PRIMARY KEY(revision,owner)) STRICT;`)
  function row(workspace, content, owner) {
    return owner === 'workspace'
      ? db
          .prepare(
            "SELECT value,version FROM shared_state WHERE workspaceId=? AND scopeId=? AND key='experience.saved'",
          )
          .get(workspace, content)
      : db
          .prepare('SELECT value,version FROM experience_personal WHERE owner=? AND content=?')
          .get(owner, content)
  }
  function decode(r) {
    return r ? JSON.parse(r.value) : { values: {}, versions: {}, signatures: {} }
  }
  function freeze(workspace, content, revision) {
    const rows = db
      .prepare('SELECT owner,value,version FROM experience_personal WHERE content=?')
      .all(content)
    const shared = row(workspace, content, 'workspace')
    if (shared) {
      rows.push({ owner: 'workspace', ...shared })
    }
    for (const r of rows) {
      db.prepare('INSERT OR REPLACE INTO experience_state_snapshot VALUES (?,?,?,?)').run(
        revision,
        r.owner,
        r.value,
        r.version,
      )
    }
  }
  function validateComposed(workspace, content, artifact, override) {
    const shared =
      override?.scope === 'workspace'
        ? override.values
        : decode(row(workspace, content, 'workspace')).values
    const personal = db
      .prepare('SELECT owner,value FROM experience_personal WHERE content=?')
      .all(content)
      .map((r) => ({ owner: r.owner, values: decode(r).values }))
    if (override?.scope === 'personal') {
      const existing = personal.find((r) => r.owner === override.owner)
      if (existing) {
        existing.values = override.values
      } else {
        personal.push({ owner: override.owner, values: override.values })
      }
    }
    const compose = (privateValues) =>
      Object.fromEntries(
        artifact.stateSchema.fields.map((f) => {
          const saved =
            f.scope === 'workspace' ? shared : f.scope === 'personal' ? privateValues : {}
          return [f.id, Object.hasOwn(saved ?? {}, f.id) ? saved[f.id] : f.initial]
        }),
      )
    // The default-personal case also covers readers who have never saved state.
    validateRuntime?.(artifact, compose({}))
    for (const saved of personal) {
      validateRuntime?.(artifact, compose(saved.values))
    }
  }
  function continuity(workspace, content, artifact) {
    const schema = artifact.stateSchema
    const rows = db
      .prepare('SELECT value FROM experience_personal WHERE content=?')
      .all(content)
      .map((r) => ({ ...r, scope: 'personal' }))
    const shared = row(workspace, content, 'workspace')
    if (shared) {
      rows.push({ ...shared, scope: 'workspace' })
    }
    const fields = new Map(schema.fields.map((f) => [f.id, f]))
    for (const r of rows) {
      const saved = decode(r)
      for (const [id, sig] of Object.entries(saved.signatures)) {
        const f = fields.get(id)
        if (!f || f.scope !== r.scope || fieldSignature(f) !== sig) {
          fail(
            409,
            'STATE_SCHEMA_CHANGE',
            'A saved field cannot be removed or change meaning/type. Preserve its ID and declaration, or explicitly migrate its values.',
            { path: ['stateSchema', id] },
          )
        }
      }
      for (const [id, value] of Object.entries(saved.values)) {
        const field = fields.get(id)
        if (!field || field.scope !== r.scope) {
          fail(409, 'STATE_SCHEMA_CHANGE', 'A saved field cannot be removed or change scope.', {
            path: ['stateSchema', id],
          })
        }
        const issues = validateStateValue(field, value, ['stateSchema', id])
        if (issues.length) {
          fail(
            409,
            'STATE_SCHEMA_CHANGE',
            'Candidate bounds or types do not accept an existing saved value.',
            { path: ['stateSchema', id], relatedIssues: issues },
          )
        }
      }
    }
    validateComposed(workspace, content, artifact)
  }
  function run(workspace, owner, input, write = false) {
    const { content, artifact } = document(workspace, input)
    const historical = content.revisionId !== content.currentRevision || content.status !== 'active'
    const key = input.scope === 'workspace' ? 'workspace' : 'personal:' + owner
    const old = historical
      ? db
          .prepare(
            'SELECT value,version FROM experience_state_snapshot WHERE revision=? AND owner=?',
          )
          .get(content.revisionId, key)
      : row(workspace, content.id, key)
    const data = decode(old)
    const version = old?.version ?? 0
    const fields = artifact.stateSchema.fields.filter((f) => f.scope === input.scope)
    const values = Object.fromEntries(
      fields.map((f) => [
        f.id,
        Object.hasOwn(data.values, f.id) ? clone(data.values[f.id]) : clone(f.initial),
      ]),
    )
    const result = () => ({
      scope: input.scope,
      values,
      version: write ? version + 1 : version,
      pathVersions: data.versions,
      historical,
      revisionId: content.revisionId,
    })
    if (!write) {
      return result()
    }
    if (historical) {
      fail(409, 'HISTORICAL_STATE', 'Only the current active revision can save state.')
    }
    if (input.expectedVersion > version) {
      fail(409, 'STATE_CONFLICT', 'State version is ahead of the server.', {
        expected: version,
        received: input.expectedVersion,
      })
    }
    const conflicts = input.changes
      .filter((c) =>
        Object.entries(data.versions).some(
          ([p, v]) => v > input.expectedVersion && overlap(c.path, JSON.parse(p)),
        ),
      )
      .map((c) => c.path)
    if (conflicts.length) {
      fail(
        409,
        'STATE_CONFLICT',
        'Concurrent edits overlap. Keep local input and resolve these paths.',
        {
          expected: version,
          received: input.expectedVersion,
          conflictPaths: conflicts,
          retryable: false,
        },
      )
    }
    for (const change of input.changes) {
      const f = fields.find((f) => f.id === change.path[0])
      if (!f) {
        fail(422, 'STATE_FIELD', 'Undeclared field or wrong scope.', { path: change.path })
      }
      let target = values
      let spec = { type: 'object', properties: Object.fromEntries(fields.map((f) => [f.id, f])) }
      for (let i = 0; i < change.path.length; i++) {
        const part = change.path[i]
        let key
        if (typeof part === 'object') {
          if (spec.type !== 'array' || !Array.isArray(target)) {
            fail(422, 'STATE_PATH', 'Record selector requires an array.', { path: change.path })
          }
          key = target.findIndex((r) => r.id === part.recordId)
          if (key < 0) {
            fail(409, 'RECORD_NOT_FOUND', 'Record no longer exists.', { path: change.path })
          }
          spec = spec.items
        } else {
          if (
            !safe(part) ||
            spec.type !== 'object' ||
            !Object.hasOwn(spec.properties ?? {}, part)
          ) {
            fail(422, 'STATE_PATH', 'Unknown field path.', { path: change.path })
          }
          key = part
          spec = spec.properties[part]
        }
        if (i === change.path.length - 1) {
          if (part === 'id' && change.path.length > 1) {
            fail(422, 'RECORD_IDENTITY', 'Record identity cannot change.', { path: change.path })
          }
          const issues = validateStateValue(spec, change.value, change.path)
          if (issues.length) {
            fail(422, 'STATE_TYPE', issues[0].message, { path: change.path, relatedIssues: issues })
          }
          target[key] = clone(change.value)
        } else {
          target = target[key]
          if (target === null || target === undefined) {
            fail(422, 'STATE_PATH', 'Cannot edit a child of null.', { path: change.path })
          }
        }
      }
      data.values[f.id] = values[f.id]
      data.signatures[f.id] = fieldSignature(f)
      data.versions[pathKey(change.path)] = version + 1
    }
    validateComposed(workspace, content.id, artifact, { scope: input.scope, owner: key, values })
    const encoded = JSON.stringify(data)
    if (Buffer.byteLength(encoded) > 262144) {
      fail(413, 'STATE_BUDGET', 'Saved state exceeds 256 KiB.')
    }
    if (key === 'workspace') {
      db.prepare(
        `INSERT INTO shared_state VALUES (?,?, 'experience.saved',?,?,?) ON CONFLICT(workspaceId,scopeId,key) DO UPDATE SET value=excluded.value,version=excluded.version,updatedAt=excluded.updatedAt`,
      ).run(workspace, content.id, encoded, version + 1, new Date().toISOString())
    } else {
      db.prepare(
        'INSERT INTO experience_personal VALUES (?,?,?,?) ON CONFLICT(owner,content) DO UPDATE SET value=excluded.value,version=excluded.version',
      ).run(key, content.id, encoded, version + 1)
    }
    return result()
  }
  return { run, freeze, continuity }
}
