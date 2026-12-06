import { LoadingPlaceholder } from '../loading-feedback.jsx'
import { appHref, appRequest } from '../browser-runtime.js'
import { t } from '../i18n.js'
import { PropertyPopover } from './property-popover.jsx'
import { DueFields, QuickChoices } from './fields.jsx'
import { Toast, useToast } from './toast.jsx'
import { SwipeRow } from './swipe-row.jsx'
import { deviceZone, localStamp, timeLabel, wallAt, wallTime } from './time-ui.jsx'
import {
  AddAction,
  PageHeading,
  ViewTabs,
  TaskSignals,
  Property,
  EmptyState,
  dueLabel,
  taskViewIcons,
  taskGroup,
  taskGroupOrder,
} from './design.jsx'
import { DictationField } from '../dictation.jsx'
import { IconAction, MobilePanel, Sections } from '../mobile-ui.jsx'
import { useEffect, useId, useRef, useState } from 'react'
import {
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  Clock3,
  Flag,
  Layers3,
  ListFilter,
  MessageSquare,
  Plus,
  X,
} from 'lucide-react'
import {
  closed,
  DetailPanel,
  ErrorLine,
  LocalTime,
  Options,
  Pager,
  priorities,
  query,
  stamp,
  states,
  useResource,
  useSubmit,
  WorkspaceOptions,
} from './common.jsx'

function referenceHref(ref) {
  if (ref.kind === 'external') {
    return ref.url
  }
  if (ref.kind === 'agent_request') {
    return null
  }
  return query('/w/' + ref.workspaceId, { content: ref.contentId, revision: ref.revisionId })
}

function ReferenceFields({ refs, setRefs, workspaces, initialWorkspace }) {
  const [kind, setKind] = useState('external')
  const [value, setValue] = useState('')
  const [workspaceId, setWorkspace] = useState(initialWorkspace || '')
  const [candidates, setCandidates] = useState([])
  const [search, setSearch] = useState('')
  const [sourceError, setSourceError] = useState('')
  const [revisionId, setRevision] = useState('')
  const internal = ['content', 'asset'].includes(kind)
  useEffect(() => {
    if (!internal || !workspaceId) {
      return
    }
    const controller = new AbortController()
    setCandidates([])
    setSourceError('')
    const path = '/api/library?' + new URLSearchParams({ workspaceId, search, limit: '40' })
    const timer = setTimeout(async () => {
      try {
        const response = await appRequest(path, { signal: controller.signal })
        if (!response.ok) {
          throw Error(t('tasks.couldn-t-load-the-available-options'))
        }
        const result = await response.json()
        setCandidates(result.content || [])
      } catch (error) {
        if (!controller.signal.aborted) {
          setSourceError(error.message)
        }
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [internal, workspaceId, search])
  function add() {
    const link = value.trim()
    if (!link || refs.length >= 20 || (internal && !workspaceId)) {
      return
    }
    const reference =
      kind === 'external'
        ? { kind, url: link }
        : kind === 'agent_request'
          ? { kind, requestId: link }
          : { kind, workspaceId, contentId: link, revisionId: revisionId.trim() || undefined }
    setRefs([...refs, reference])
    setValue('')
    setRevision('')
  }
  return (
    <div className="task-form">
      <ul className="task-refs">
        {refs.map((ref, index) => (
          <li key={index}>
            <span>{ref.label || ref.url || ref.contentId || ref.requestId}</span>
            <button type="button" onClick={() => setRefs(refs.filter((_, i) => i !== index))}>
              {t('tasks.remove')}
            </button>
          </li>
        ))}
      </ul>
      <div className="task-form">
        <label>
          {t('tasks.reference-type')}
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <Options
              items={{
                external: t('tasks.external-links'),
                content: t('main.content'),
                asset: t('tasks.assets'),
                agent_request: 'Agent Request',
              }}
            />
          </select>
        </label>
        {internal && (
          <label>
            {t('tasks.quoted-workspace')}
            <select value={workspaceId} onChange={(event) => setWorkspace(event.target.value)}>
              <option value="">{t('tasks.please-choose')}</option>
              <WorkspaceOptions items={workspaces} includeArchived />
            </select>
          </label>
        )}
        {internal && workspaceId && (
          <div className="task-form">
            <label>
              {t('tasks.search-existing-content')}
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            {candidates.length > 0 && (
              <label>
                {t('tasks.select-contents')}
                <select
                  value={candidates.some((item) => item.id === value) ? value : ''}
                  onChange={(event) => {
                    const selected = candidates.find((item) => item.id === event.target.value)
                    setValue(selected?.id || '')
                    setRevision(selected?.revisionId || '')
                  }}
                >
                  <option value="">{t('tasks.please-choose')}</option>
                  {candidates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <ErrorLine error={sourceError} />
          </div>
        )}
        <label>
          {kind === 'external'
            ? t('tasks.https-link')
            : kind === 'agent_request'
              ? 'Request ID'
              : 'Content ID'}
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={2000}
          />
        </label>
        {internal && (
          <label>
            {t('tasks.review-id-optional')}
            <input value={revisionId} onChange={(event) => setRevision(event.target.value)} />
          </label>
        )}
        <button
          className="task-plain"
          type="button"
          disabled={!value.trim() || refs.length >= 20 || (internal && !workspaceId)}
          onClick={add}
        >
          {t('tasks.add-reference')}
        </button>
      </div>
    </div>
  )
}

const editLabels = {
  title: t('tasks.title'),
  description: t('tasks.description'),
  due: t('experience-components.deadline'),
  workspaceId: t('tasks.workspace'),
  priority: t('tasks.priority'),
  state: t('tasks.status'),
  assignee: t('tasks.assignee'),
  references: t('tasks.references'),
}
function TaskPropertyEditor({ task, field, workspaces, onSave, onClose, reload }) {
  const [version, setVersion] = useState(task.version)
  const [value, setValue] = useState(task[field])
  const submit = useSubmit()
  const label = editLabels[field]
  const immediate = field === 'priority' || field === 'state'
  function save(next) {
    if (JSON.stringify(next) !== JSON.stringify(task[field])) {
      submit.send('tasks/update', { id: task.id, expectedVersion: version, [field]: next }, onSave)
    }
  }
  function choose(next) {
    setValue(next)
    save(next)
  }
  let control
  if (field === 'title' || field === 'description') {
    control = (
      <DictationField
        multiline
        rows={field === 'title' ? 2 : 4}
        label={label}
        required={field === 'title'}
        maxLength={field === 'title' ? 240 : 8000}
        value={value}
        onValueChange={setValue}
      />
    )
  }
  if (field === 'due') {
    control = <DueFields value={value} onChange={setValue} onPreset={save} />
  }
  if (field === 'priority' || field === 'state') {
    control = (
      <QuickChoices
        label={label}
        value={value}
        onChange={choose}
        options={Object.entries(field === 'priority' ? priorities : states).filter(
          ([choice]) => field !== 'state' || !['deferred', 'completed'].includes(choice),
        )}
      />
    )
  }
  if (field === 'assignee') {
    control = (
      <label>
        {t('tasks.assignee-optional')}
        <input
          maxLength={160}
          value={value || ''}
          onChange={(e) => setValue(e.target.value || null)}
        />
      </label>
    )
  }
  if (field === 'references') {
    control = (
      <ReferenceFields
        refs={value}
        setRefs={setValue}
        workspaces={workspaces}
        initialWorkspace={task.workspaceId}
      />
    )
  }
  const same = JSON.stringify(value) === JSON.stringify(task[field])
  return (
    <form
      className="task-form property-editor"
      onSubmit={(event) => {
        event.preventDefault()
        if (!same) {
          save(value)
        }
      }}
    >
      {control}
      <ErrorLine
        error={submit.error}
        retry={
          submit.conflict
            ? async () => {
                const latest = await reload()
                if (latest?.selected?.task) {
                  setVersion(latest.selected.task.version)
                  submit.clear()
                }
              }
            : null
        }
      />
      <div className="property-actions">
        <button type="button" aria-label={t('tasks.close-properties-edit')} onClick={onClose}>
          {t('assets.close')}
        </button>
        {(!immediate || submit.error) && (
          <button
            type="submit"
            className="task-primary"
            disabled={same || submit.busy || (field === 'title' && !value.trim())}
          >
            {t('explorer.save')}
            {label}
          </button>
        )}
      </div>
    </form>
  )
}

function TaskDetail({ selected, workspaces, refresh, changed, initial, openLinked }) {
  const { task, comments } = selected
  const [edit, setEdit] = useState(initial === 'defer' ? 'defer' : null)
  const [resumeAt, setResumeAt] = useState(() =>
    task.deferUntil ? wallAt(task.deferUntil) : wallTime(0, deviceZone(), true),
  )
  const [resumePreset, setResumePreset] = useState(task.deferred ? null : 'morning')
  const [note, setNote] = useState('')
  const [noteOpen, setNoteOpen] = useState(initial === 'note')
  const submit = useSubmit()
  function write(event) {
    event.preventDefault()
    const complete = event.nativeEvent.submitter?.value === 'complete'
    submit.send(
      complete ? 'tasks/update' : 'tasks/comment',
      {
        id: task.id,
        expectedVersion: task.version,
        ...(complete ? { state: 'completed' } : {}),
        ...(note.trim() ? { note } : {}),
      },
      (result) => {
        setNote('')
        changed(result, task)
      },
    )
  }
  const dismiss = () => setEdit(null)
  const propsFor = (field) => ({
    label:
      field === 'defer'
        ? t('tasks.snooze')
        : t('experience-visual-components.edit') + editLabels[field],
    open: edit === field,
    onOpen: () => setEdit(field),
    onClose: dismiss,
  })
  function editField(field, trigger) {
    return (
      <PropertyPopover key={field} {...propsFor(field)} trigger={trigger}>
        <TaskPropertyEditor
          field={field}
          task={task}
          workspaces={workspaces}
          onClose={dismiss}
          reload={refresh}
          onSave={(result) => {
            dismiss()
            changed(result, task)
          }}
        />
      </PropertyPopover>
    )
  }
  function postpone(trigger) {
    return (
      <PropertyPopover {...propsFor('defer')} trigger={trigger}>
        <form
          className="task-form"
          onSubmit={(event) => {
            event.preventDefault()
            submit.send(
              'tasks/update',
              { id: task.id, expectedVersion: task.version, state: 'deferred', deferred: resumeAt },
              (result) => {
                dismiss()
                changed(result, task)
              },
            )
          }}
        >
          <QuickChoices
            label={t('tasks.postponed-shortcut-options')}
            options={[
              ['morning', t('tasks.tomorrow-morning')],
              ['week', t('tasks.a-week-later')],
            ]}
            value={resumePreset}
            onChange={(key) => {
              setResumePreset(key)
              setResumeAt(
                key === 'morning' ? wallTime(0, deviceZone(), true) : wallTime(7 * 24 * 60),
              )
            }}
          />
          <LocalTime
            label={t('tasks.remind-me-again-at')}
            value={resumeAt}
            onChange={(value) => {
              setResumePreset(null)
              setResumeAt(value)
            }}
            required
          />
          <ErrorLine error={submit.error} retry={submit.conflict ? refresh : null} />
          <div className="property-actions">
            <button type="button" aria-label={t('tasks.close-extension-options')} onClick={dismiss}>
              {t('assets.close')}
            </button>
            <button className="task-primary" disabled={submit.busy}>
              {t('tasks.save-extensions')}
            </button>
          </div>
        </form>
      </PropertyPopover>
    )
  }
  function property(field, Icon, label, value) {
    return editField(field, (props) => (
      <Property icon={Icon} label={label} value={value} {...props} />
    ))
  }
  return (
    <div className="task-selected">
      <div className="ux-detail-title">
        <button
          className={'ux-complete ' + (closed(task) ? 'is-done' : '')}
          disabled={submit.busy}
          aria-label={closed(task) ? t('inline-review.reopen') : t('tasks.complete-task')}
          onClick={() =>
            submit.send(
              'tasks/update',
              {
                id: task.id,
                expectedVersion: task.version,
                state: closed(task) ? 'open' : 'completed',
              },
              (result) => changed(result, task),
            )
          }
        >
          <Check size={20} />
        </button>
        {editField('title', (props) => (
          <h3>
            <button
              type="button"
              className="object-text"
              aria-label={t('tasks.edit-title')}
              {...props}
            >
              {task.title}
            </button>
          </h3>
        ))}
      </div>
      {editField('description', (props) => (
        <button
          type="button"
          className="object-text ux-description task-pre"
          aria-label={t('tasks.edit-description')}
          {...props}
        >
          {task.description || t('tasks.add-description')}
        </button>
      ))}
      <div className="ux-detail-properties">
        {property(
          'due',
          CalendarDays,
          t('experience-components.deadline'),
          dueLabel(task) || t('tasks.not-scheduled'),
        )}
        {task.deferUntil &&
          (closed(task) ? (
            <Property
              icon={Clock3}
              label={t('experience-components.snoozed-until')}
              value={stamp(task.deferUntil)}
            />
          ) : (
            postpone((props) => (
              <Property
                icon={Clock3}
                label={t('experience-components.snoozed-until')}
                value={stamp(task.deferUntil)}
                {...props}
              />
            ))
          ))}
        <div className="inline-workspace">
          <Layers3 size={19} />
          <span>{t('tasks.workspace')}</span>
          <select
            aria-label={t('tasks.workspace')}
            value={task.workspaceId || ''}
            disabled={submit.busy}
            onChange={(event) =>
              submit.send(
                'tasks/update',
                {
                  id: task.id,
                  expectedVersion: task.version,
                  workspaceId: event.target.value || null,
                },
                (result) => changed(result, task),
              )
            }
          >
            <option value="">{t('tasks.individual-tasks')}</option>
            <WorkspaceOptions
              items={workspaces.filter(
                (item) => item.status !== 'archived' || item.id === task.workspaceId,
              )}
              includeArchived
            />
          </select>
        </div>
        {property('priority', Flag, t('tasks.priority'), priorities[task.priority])}
        {!closed(task) && property('state', Check, t('tasks.status'), states[task.state])}
      </div>
      <div className="ux-detail-actions">
        {!closed(task) &&
          !task.deferUntil &&
          postpone((props) => (
            <button type="button" {...props}>
              <Clock3 size={18} />
              {t('tasks.snooze')}
            </button>
          ))}
        <a
          href={appHref(query('/notifications', { task: task.id }))}
          onClick={(event) => openLinked(event, task.id)}
        >
          <Bell size={18} />
          {t('notifications.linked-reminders')}
        </a>
        <button onClick={() => setNoteOpen((v) => !v)}>
          <MessageSquare size={18} />
          {t('tasks.add-remarks')}
        </button>
      </div>
      {!!task.references.length && (
        <ul className="task-refs">
          {task.references.map((ref, i) => (
            <li key={i}>
              {referenceHref(ref) ? (
                <a href={referenceHref(ref)} target="_blank" rel="noopener noreferrer">
                  {ref.label || ref.url || ref.contentId}
                </a>
              ) : (
                <span>Agent Request · {ref.requestId}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="property-disclosure">
        <summary>{t('tasks.more-properties')}</summary>
        <div className="task-form">
          {property(
            'assignee',
            Layers3,
            t('tasks.assignee'),
            task.assignee || t('tasks.not-specified'),
          )}
          {closed(task) && property('state', Check, t('tasks.status'), states[task.state])}
          {property(
            'references',
            Plus,
            t('tasks.add-or-manage-references'),
            task.references.length || '',
          )}
        </div>
      </details>
      {noteOpen && (
        <form onSubmit={write} className="task-form ux-note-composer">
          <DictationField
            multiline
            autoFocus
            label={t('tasks.additional-remarks')}
            rows="3"
            maxLength={4000}
            value={note}
            onValueChange={setNote}
            placeholder={t('tasks.add-a-note')}
          />
          <div className="task-row">
            <button value="comment" disabled={!note.trim() || submit.busy}>
              {t('tasks.save-remarks')}
            </button>
            {!closed(task) && (
              <button className="task-primary" value="complete" disabled={submit.busy}>
                {note.trim() ? t('tasks.complete-and-save-note') : t('tasks.complete-task')}
              </button>
            )}
          </div>
        </form>
      )}
      <ErrorLine error={submit.error} retry={submit.conflict ? refresh : null} />
      {!!comments.length && (
        <section className="ux-comments">
          <h3>
            <MessageSquare size={15} />
            {t('image-annotations.remarks')} <small>{comments.length}</small>
          </h3>
          <ul className="task-comments">
            {comments.map((comment) => (
              <li key={comment.id}>
                <p className="task-pre">{comment.note}</p>
                <small>{localStamp(comment.at)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const filters = {
  state: [t('tasks.status'), states],
  priority: [t('tasks.priority'), priorities],
  time: [
    t('experience-components.deadline'),
    {
      today: t('design.today'),
      overdue: t('tasks.overdue'),
      week: t('tasks.the-next-seven-days'),
      none: t('tasks.no-due-date'),
    },
  ],
}
const blankFilters = { state: '', priority: '', time: '' }
function TaskRow({ task, locationName, busy, open, complete, previous }) {
  const retained = Boolean(previous) && task.state === 'completed'
  return (
    <SwipeRow
      className={'task-list-row unified-task-row' + (closed(task) ? ' task-is-closed' : '')}
      disabled={busy}
      left={!closed(task) ? { label: t('tasks.complete'), icon: Check, run: complete } : null}
      right={
        !closed(task)
          ? { label: t('tasks.snooze'), icon: CalendarDays, run: () => open('defer') }
          : null
      }
    >
      <div className="task-row-main">
        {closed(task) && !retained ? (
          <span className="task-check-inactive" aria-label={states[task.state]}>
            <Check size={14} />
          </span>
        ) : (
          <button
            className="task-check"
            aria-label={(retained ? t('tasks.completed') : t('tasks.completed-2')) + task.title}
            aria-disabled={busy || retained || undefined}
            onClick={busy || retained ? undefined : complete}
          >
            <Check size={15} />
          </button>
        )}
        <div className="task-row-text">
          <button
            className="task-title-link"
            onClick={(event) => open('detail', event.currentTarget)}
          >
            {task.title}
          </button>
          <TaskSignals
            task={retained ? previous : task}
            locationName={locationName}
            retained={retained}
          />
        </div>
      </div>
    </SwipeRow>
  )
}

export default function Tasks({
  workspaces,
  params,
  setParams,
  onScope,
  timeZone,
  active,
  openLinked,
}) {
  const scope = params.get('workspace') || ''
  const selectedId = params.get('task') || ''
  const view = ['focus', 'all', 'completed'].includes(params.get('view'))
    ? params.get('view')
    : 'focus'
  const setView = (value) => setParams({ view: value })
  const [filter, setFilter] = useState(blankFilters)
  const [draftFilter, setDraftFilter] = useState(null)
  const [offset, setOffset] = useState(0)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [createScope, setCreateScope] = useState(scope === 'personal' ? '' : scope)
  const [priority, setPriority] = useState('normal')
  const [createDue, setCreateDue] = useState(null)
  const [dateOpen, setDateOpen] = useState(false)
  const captureForm = useId()
  const taskTrigger = useRef(null)
  const captureTrigger = useRef(null)
  const [detailMode, setDetailMode] = useState('detail')
  const [undo, setUndo] = useState(null)
  const [created, setCreated] = useState(null)
  const [retained, setRetained] = useState([])
  const listKey = JSON.stringify([scope, view, offset, filter])
  useEffect(() => setRetained([]), [listKey])
  const [feedback, setFeedback, dismissFeedback] = useToast()
  const create = useSubmit()
  const action = useSubmit()
  const data = useResource(
    query('tasks', {
      view: view === 'focus' ? 'focus' : 'all',
      zone: timeZone,
      offset,
      ...filter,
      state: view === 'completed' ? 'completed' : filter.state,
      workspace: scope,
    }),
    0,
    scope,
  )
  const detail = useResource(selectedId ? query('tasks', { selected: selectedId }) : null)
  const selected = detail.data?.selected
  useEffect(() => {
    setOffset(0)
    setCreateScope(scope === 'personal' ? '' : scope)
  }, [scope])
  useEffect(() => {
    setOffset(0)
  }, [view, filter])
  const nextPlan = useResource(
    active && view === 'focus'
      ? query('notifications', { view: 'upcoming', workspace: scope })
      : null,
    15000,
  ).data?.plans.find((plan) => plan.runState === 'scheduled')
  function closeDetail() {
    const trigger = taskTrigger.current
    setParams({ task: null, notice: null })
    requestAnimationFrame(() => {
      ;(trigger?.isConnected ? trigger : captureTrigger.current)?.focus({ preventScroll: true })
    })
  }
  const currentWorkspace = workspaces.find((row) => row.id === scope)
  const rows = data.data?.items || []
  const groups = new Map()
  const kept = retained.filter((item) => item.listKey === listKey)
  const keptIds = new Set(kept.map((item) => item.task.id))
  for (const task of rows) {
    if (keptIds.has(task.id)) {
      continue
    }
    const label = taskGroup(task)
    if (!groups.has(label)) {
      groups.set(label, [])
    }
    groups.get(label).push(task)
  }
  const latest = new Map(rows.map((task) => [task.id, task]))
  for (const entry of [...kept].sort((a, b) => a.index - b.index)) {
    if (!groups.has(entry.label)) {
      groups.set(entry.label, [])
    }
    const fresh = latest.get(entry.task.id)
    groups
      .get(entry.label)
      .splice(entry.index, 0, fresh?.version > entry.task.version ? fresh : entry.task)
  }
  function changed(result, previous) {
    if (result.state === 'completed' && previous.state !== 'completed') {
      setUndo({
        id: result.id,
        state: previous.state,
        deferred: previous.deferred,
        deferUntil: previous.deferUntil,
        version: result.version,
      })
      const label = taskGroup(previous)
      const index = groups.get(label)?.findIndex((task) => task.id === previous.id) ?? -1
      if (index >= 0 && view !== 'completed') {
        setRetained((old) => [
          ...old.filter((item) => item.task.id !== result.id),
          {
            listKey,
            label,
            index,
            previous: groups.get(label)[index],
            task: { ...previous, ...result, reminderCount: 0 },
          },
        ])
      }
      setCreated(null)
      setFeedback(t('tasks.completed-3') + result.title)
    } else {
      setUndo(null)
      setCreated(null)
      setFeedback(t('tasks.task-updated'))
    }
    data.load()
    detail.load()
  }
  return (
    <>
      <PageHeading
        title={t('mobile-ui.tasks')}
        scope={
          currentWorkspace?.title ||
          (scope === 'personal' ? t('notifications.personal') : t('notifications.all-workspaces'))
        }
        onScope={onScope}
        actions={
          <IconAction
            icon={ListFilter}
            label={t('tasks.filter-tasks')}
            onClick={() => setDraftFilter(filter)}
          />
        }
      />
      <ViewTabs
        items={[
          ['focus', t('tasks.focus'), taskViewIcons.focus],
          ['all', t('tasks.all-tasks'), taskViewIcons.all],
          ['completed', t('experience-components.completed'), taskViewIcons.completed],
        ]}
        value={view}
        onChange={setView}
        label={t('tasks.task-view')}
      />
      {currentWorkspace?.status !== 'archived' && (
        <AddAction
          buttonRef={captureTrigger}
          label={t('tasks.quick-add-task')}
          onClick={() => setAdding(true)}
        />
      )}
      {active && view === 'focus' && nextPlan && (
        <a
          className="ux-next-reminder"
          href={appHref(
            '/' + query('notifications', { workspace: scope, view: 'upcoming', plan: nextPlan.id }),
          )}
        >
          <Bell size={20} aria-hidden="true" />
          <span>
            <small>{t('global-home.next-reminder')}</small>
            <strong>{nextPlan.schedule.title}</strong>
          </span>
          <time dateTime={new Date(nextPlan.scheduledAt).toISOString()}>
            {timeLabel(nextPlan.scheduledAt, timeZone)}
          </time>
        </a>
      )}
      {Object.values(filter).some(Boolean) && (
        <div className="task-filter-chips" aria-label={t('tasks.application-of-filter')}>
          {Object.entries(filter)
            .filter(([key, value]) => value && (view !== 'completed' || key !== 'state'))
            .map(([key, value]) => (
              <button
                key={key}
                onClick={() => setFilter({ ...filter, [key]: '' })}
                aria-label={t('tasks.clear') + filters[key][0] + t('tasks.filter')}
              >
                {filters[key][1][value]} <X size={13} />
              </button>
            ))}
        </div>
      )}
      {adding && (
        <MobilePanel
          title={t('tasks.quick-add')}
          onClose={() => setAdding(false)}
          variant="mobile-modal task-panel"
          overlay
          footer={
            <>
              <button type="button" onClick={() => setAdding(false)}>
                {t('explorer.cancel')}
              </button>
              <button
                form={captureForm}
                className="task-primary"
                disabled={!title.trim() || create.busy}
              >
                {t('tasks.add-task')}
              </button>
            </>
          }
        >
          <form
            id={captureForm}
            className="task-form ux-capture"
            onSubmit={(e) => {
              e.preventDefault()
              const workspaceId = createScope || null
              create.send(
                'tasks/create',
                { title, workspaceId, priority, due: createDue },
                (result) => {
                  setUndo(null)
                  setAdding(false)
                  setTitle('')
                  setPriority('normal')
                  setCreateDue(null)
                  setDateOpen(false)
                  setFeedback(t('tasks.task-added'))
                  setCreated(result.id)
                  data.load()
                },
              )
            }}
          >
            <DictationField
              label={t('tasks.task-title')}
              autoFocus
              value={title}
              onValueChange={setTitle}
              required
              maxLength={240}
              placeholder={t('tasks.what-do-you-want-to-do')}
            />
            <div className="ux-capture-tools">
              <button
                type="button"
                aria-label={t('tasks.set-deadline')}
                aria-pressed={!!createDue}
                onClick={() => setDateOpen(!dateOpen)}
              >
                <CalendarDays size={18} />
                {createDue ? dueLabel({ due: createDue }) : t('tasks.date')}
              </button>
              <button
                type="button"
                aria-label={t('tasks.set-high-priority')}
                aria-pressed={priority === 'high'}
                onClick={() => setPriority(priority === 'high' ? 'normal' : 'high')}
              >
                <Flag size={18} />
              </button>
            </div>
            {dateOpen && (
              <DueFields
                value={createDue}
                onChange={setCreateDue}
                onPreset={() => setDateOpen(false)}
              />
            )}
            <div className="inline-workspace">
              <Layers3 size={16} />
              <span>{t('tasks.workspace')}</span>
              <select
                aria-label={t('tasks.workspace')}
                value={createScope}
                onChange={(event) => setCreateScope(event.target.value)}
              >
                <option value="">{t('tasks.individual-tasks')}</option>
                <WorkspaceOptions items={workspaces} />
              </select>
            </div>
            <ErrorLine error={create.error} />
          </form>
        </MobilePanel>
      )}
      {draftFilter && (
        <MobilePanel
          title={t('tasks.filter-tasks')}
          onClose={() => setDraftFilter(null)}
          overlay
          variant="mobile-modal task-panel"
        >
          <div className="task-form task-filter-choices">
            {Object.entries(filters)
              .filter(([key]) => view !== 'completed' || key !== 'state')
              .map(([key, [label, items]]) => (
                <fieldset key={key} className={'task-filter-' + key}>
                  <legend>{label}</legend>
                  {key === 'priority' ? (
                    <Sections
                      label={t('tasks.priority-options')}
                      items={[['', t('inline-review.all')], ...Object.entries(items)]}
                      value={draftFilter[key]}
                      onChange={(value) => setDraftFilter({ ...draftFilter, [key]: value })}
                    />
                  ) : (
                    <QuickChoices
                      label={label + t('tasks.options')}
                      options={[['', t('inline-review.all')], ...Object.entries(items)]}
                      value={draftFilter[key]}
                      onChange={(value) => setDraftFilter({ ...draftFilter, [key]: value })}
                    />
                  )}
                </fieldset>
              ))}
            <div className="task-row">
              <button onClick={() => setDraftFilter(blankFilters)}>{t('tasks.clear')}</button>
              <button
                className="task-primary"
                onClick={() => {
                  setFilter(draftFilter)
                  setDraftFilter(null)
                  if (draftFilter.state && view === 'focus') {
                    setView('all')
                  }
                }}
              >
                {t('tasks.apply-filter')}
              </button>
            </div>
          </div>
        </MobilePanel>
      )}
      <Toast
        toast={active ? feedback : null}
        onDismiss={() => {
          dismissFeedback()
          setUndo(null)
          setCreated(null)
        }}
        busy={action.busy}
      >
        {created && (
          <button
            onClick={() => {
              setDetailMode('detail')
              setParams({ task: created, notice: null })
              dismissFeedback()
              setCreated(null)
            }}
          >
            {t('global-home.view-tasks')}
          </button>
        )}
        {undo && (
          <button
            onClick={() => {
              const preserve = undo.state === 'deferred' && undo.deferUntil > Date.now()
              action.send(
                'tasks/update',
                {
                  id: undo.id,
                  expectedVersion: undo.version,
                  state: undo.state === 'deferred' && !preserve ? 'open' : undo.state,
                  ...(preserve ? { deferred: undo.deferred } : {}),
                },
                (result) => {
                  setRetained((old) =>
                    old.map((item) =>
                      item.task.id === result.id
                        ? { ...item, task: { ...item.task, ...result } }
                        : item,
                    ),
                  )
                  setUndo(null)
                  setFeedback(t('tasks.resumes-the-task-you-can-reschedule-to'))
                  data.load()
                },
              )
            }}
            disabled={action.busy}
          >
            {t('tasks.undo-completion')}
          </button>
        )}
      </Toast>
      <ErrorLine error={action.error} retry={action.conflict ? data.load : null} />
      <ErrorLine error={data.error} retry={data.load} />
      {active && selectedId && (
        <DetailPanel
          key={selectedId}
          title={t('tasks.task-details')}
          loadingLabel={t('tasks.loading-detail')}
          onClose={closeDetail}
          variant="task-panel ux-task-detail"
          error={detail.error}
          retry={detail.load}
        >
          {selected?.task.id === selectedId && (
            <TaskDetail
              openLinked={openLinked}
              selected={selected}
              workspaces={workspaces}
              initial={detailMode}
              refresh={detail.load}
              changed={changed}
            />
          )}
        </DetailPanel>
      )}
      {(!data.data || (data.pending && !groups.size)) && !data.error && (
        <LoadingPlaceholder label={t('experience-components.reading-tasks')} shape="list" />
      )}
      {data.data && !data.pending && !groups.size && (
        <EmptyState icon={CheckCheck} title={t('tasks.it-s-empty')}>
          {t('tasks.change-the-view-or-add-something')}
        </EmptyState>
      )}
      <div className="task-results" aria-busy={data.pending} inert={data.pending || undefined}>
        {taskGroupOrder.map((label) => {
          const items = groups.get(label)
          return (
            items?.length > 0 && (
              <section key={label} className="task-group">
                <h2>
                  <span>{label}</span>
                  <small>{items.length}</small>
                </h2>
                <ul className="task-list">
                  {items.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      previous={kept.find((item) => item.task.id === task.id)?.previous}
                      locationName={
                        !scope && task.workspaceId
                          ? workspaces.find((row) => row.id === task.workspaceId)?.title
                          : ''
                      }
                      busy={action.busy}
                      complete={() =>
                        action.send(
                          'tasks/update',
                          { id: task.id, expectedVersion: task.version, state: 'completed' },
                          (result) => changed(result, task),
                        )
                      }
                      open={(mode, trigger) => {
                        taskTrigger.current = trigger
                        setDetailMode(mode)
                        setParams({ task: task.id, notice: null })
                      }}
                    />
                  ))}
                </ul>
              </section>
            )
          )
        })}
      </div>
      <Pager offset={offset} setOffset={setOffset} hasMore={data.data?.hasMore} />
    </>
  )
}
