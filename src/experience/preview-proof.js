import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
const proofLifetime = 7 * 86_400_000

// Only capture metadata is retained: no source, screenshots, credentials or business text.
export function previewProof(directory, Problem, build) {
  const db = new DatabaseSync(join(directory, 'experience-preview-proof.sqlite'))
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS proof(workspace TEXT,principal TEXT,hash TEXT,build TEXT,at INTEGER,PRIMARY KEY(workspace,principal,hash)) STRICT;',
  )
  return {
    record(workspace, principal, draftId, result) {
      db.prepare(
        'INSERT INTO proof VALUES(?,?,?,?,?) ON CONFLICT(workspace,principal,hash) DO UPDATE SET build=excluded.build,at=excluded.at',
      ).run(workspace, principal, draftId + ':' + result.sourceHash, result.build, Date.now())
      db.prepare('DELETE FROM proof WHERE at < ?').run(Date.now() - proofLifetime)
    },
    require(workspace, principal, draftId, hash) {
      if (
        !db
          .prepare(
            'SELECT 1 FROM proof WHERE workspace=? AND principal=? AND hash=? AND build=? AND at>=?',
          )
          .get(workspace, principal, draftId + ':' + hash, build, Date.now() - proofLifetime)
      ) {
        throw Object.assign(
          new Problem(
            409,
            'Capture this exact draft through workpane_capture_preview before final review.',
          ),
          {
            operationCode: 'PREVIEW_REQUIRED',
            retryable: false,
            operationPath: 'previewEvidence.sourceHash',
          },
        )
      }
    },
    close() {
      db.close()
    },
  }
}
