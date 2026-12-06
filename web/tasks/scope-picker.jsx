import { LoadingPlaceholder } from '../loading-feedback.jsx'
import { useState } from 'react'
import { t } from '../i18n.js'
import { Archive, Check, Layers3, Search, UserRound } from 'lucide-react'
import { WorkspaceIcon } from '../workspace-icon.jsx'
import { ErrorLine } from './common.jsx'

function ScopeRow({ label, icon, selected, count, archived, onChoose }) {
  return (
    <button type="button" className="scope-row" aria-pressed={selected} onClick={onChoose}>
      <span className="scope-row-icon">{icon}</span>
      <span className="scope-row-title">
        {label}
        {archived && <small>{t('portal.archived')}</small>}
      </span>
      {count > 0 && <small className="scope-count">{count}</small>}
      <span className="scope-check" aria-hidden="true">
        {selected && <Check size={18} />}
      </span>
    </button>
  )
}

function ScopeStatus({ pending, error, hasMatches, searching }) {
  if (pending) {
    return <LoadingPlaceholder label={t('main.loading-workspace')} shape="compact" />
  }
  if (error) {
    return <ErrorLine error={error} />
  }
  return hasMatches ? null : (
    <p className="scope-empty">{t(searching ? 'scope-picker.no-matches' : 'scope-picker.empty')}</p>
  )
}

export function WorkspaceScopePicker({
  workspaces,
  scope,
  onChoose,
  allLabel,
  counts,
  pending,
  error,
}) {
  const [search, setSearch] = useState('')
  const needle = search.trim().toLocaleLowerCase()
  const matches = workspaces.filter((workspace) =>
    workspace.title.toLocaleLowerCase().includes(needle),
  )
  const active = matches.filter((workspace) => workspace.status !== 'archived')
  const archived = matches.filter((workspace) => workspace.status === 'archived')
  const renderRow = (workspace) => (
    <ScopeRow
      key={workspace.id}
      label={workspace.title}
      icon={<WorkspaceIcon icon={workspace.icon} />}
      selected={scope === workspace.id}
      count={counts?.[workspace.id]}
      archived={workspace.status === 'archived'}
      onChoose={() => onChoose(workspace.id)}
    />
  )

  return (
    <div className="task-scope-content">
      <div className="scope-search">
        <Search size={17} aria-hidden="true" />
        <input
          type="search"
          aria-label={t('main.search-workspace')}
          placeholder={t('main.search-workspace')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {!needle && (
        <div className="scope-shortcuts">
          <ScopeRow
            label={allLabel}
            icon={<Layers3 size={19} aria-hidden="true" />}
            selected={!scope}
            onChoose={() => onChoose('')}
          />
          <ScopeRow
            label={t('notifications.personal')}
            icon={<UserRound size={19} aria-hidden="true" />}
            selected={scope === 'personal'}
            count={counts?.personal}
            onChoose={() => onChoose('personal')}
          />
        </div>
      )}
      <ScopeStatus
        pending={pending}
        error={error}
        hasMatches={matches.length > 0}
        searching={Boolean(needle)}
      />
      <div className="scope-workspaces">
        {active.map(renderRow)}
        {needle
          ? archived.map(renderRow)
          : archived.length > 0 && (
              <details open={archived.some((workspace) => workspace.id === scope) || undefined}>
                <summary>
                  <Archive size={16} aria-hidden="true" />
                  {t('scope-picker.archived')}
                </summary>
                {archived.map(renderRow)}
              </details>
            )}
      </div>
    </div>
  )
}
