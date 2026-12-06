import { LoadingPlaceholder } from '../loading-feedback.jsx'
import { appHref, appLocation } from '../browser-runtime.js'
import { t } from '../i18n.js'
import { RepeatFields, repeatLabel } from './repeat.jsx'
import { PropertyPopover } from './property-popover.jsx'
import { QuickChoices } from './fields.jsx'
import { Property } from './design.jsx'
import { Toast, useToast } from './toast.jsx'
import { AddAction, PageHeading, ViewTabs, EmptyState, Symbol, levelVisuals } from './design.jsx'
import { NoticeFeed, noticeHandled } from './notice-feed.jsx'
import { IconAction, MobilePanel, Sections } from '../mobile-ui.jsx'
import { DictationField } from '../dictation.jsx'
import { useEffect, useId, useState } from 'react'
import {
  Bell,
  CalendarDays,
  CheckCheck,
  Clock3,
  History,
  Inbox,
  Link2,
  Settings,
  ListFilter,
} from 'lucide-react'
import {
  DetailPanel,
  ErrorLine,
  levels,
  Pager,
  query,
  stamp,
  taskUrl,
  useResource,
  useSubmit,
  WorkspaceOptions,
} from './common.jsx'
import {
  FriendlyTime,
  ZoneField,
  wallTime,
  validZone,
  timeProblem,
  timeLabel,
  wallAt,
} from './time-ui.jsx'
const attemptLabels = {
  pending: t('notifications.pending-submission'),
  sending: t('notifications.submitting'),
  accepted: t('notifications.delivery-service-received'),
  failed: t('notifications.failed-to-submit'),
  uncertain: t('notifications.submission-results-are-uncertain'),
  expired: t('notifications.expired'),
  cancelled: t('notice-feed.stopped'),
  retry: t('notifications.waiting-to-retry'),
}
const description = {
  information: t('notifications.default-only-enters-the-notification-centre-and'),
  normal: t('notifications.sends-normal-equipment-push-following-the-system'),
  time_sensitive: t('notifications.prefers-the-transfer-and-the-delivery-service'),
  alarm: t('notifications.priority-transfer-with-a-maximum-of-5'),
}
function ReminderForm({
  form,
  plan,
  field,
  taskId,
  after,
  reload,
  timeZone,
  scope,
  onReady,
  workspaces,
}) {
  const [expectedVersion, setExpected] = useState(plan?.version)
  const [timeOpen, setTimeOpen] = useState(field === 'time')
  const [preset, setPreset] = useState(null)
  const originalWhen = plan?.schedule.when
  const [timeChanged, setTimeChanged] = useState(Boolean(plan && !field))
  const [schedule, setSchedule] = useState(() =>
    plan
      ? {
          ...plan.schedule,
          when: !field
            ? wallTime(15, timeZone)
            : field === 'time'
              ? wallAt(plan.scheduledAt, timeZone)
              : originalWhen,
          confirmAlarm: plan.schedule.confirmAlarm,
        }
      : {
          title: '',
          when: wallTime(15, timeZone),
          level: 'normal',
          pushInformation: false,
          overrideQuiet: false,
          confirmAlarm: false,
        },
  )
  const [repeatOpen, setRepeatOpen] = useState(field === 'repeat')
  const [reminderScope, setReminderScope] = useState('')
  const [linkedTask, setLinkedTask] = useState(taskId ? { id: taskId } : null)
  const [taskOffset, setTaskOffset] = useState(0)
  const choices = useResource(
    !plan && !taskId ? query('tasks', { view: 'all', offset: taskOffset }) : null,
  )
  const submit = useSubmit()
  const set = (field, value) => setSchedule((old) => ({ ...old, [field]: value }))
  const time = timeProblem(schedule.when)
  const titleVisible = !field || field === 'title'
  const timingVisible = !field || field === 'time'
  const levelVisible = !field || field === 'level'
  const propertiesVisible = !field || field === 'delivery'
  const bodyField = (
    <DictationField
      label={t('notifications.notification-body-optional')}
      multiline
      rows={2}
      maxLength={320}
      value={schedule.body ?? ''}
      onValueChange={(value) => set('body', value)}
    />
  )
  const invalid =
    submit.busy || !schedule.title.trim() || !!time.error || (time.ambiguous && !schedule.when.fold)
  useEffect(() => onReady(!invalid), [invalid, onReady])
  const changeTime = (when) => {
    setTimeChanged(true)
    setPreset(null)
    set('when', when)
  }
  const actualScope = linkedTask
    ? linkedTask.workspaceId
      ? t('notifications.workspace-tasks')
      : t('experience-components.linked-task')
    : reminderScope
      ? t('notifications.workspace-independent-reminder')
      : t('notifications.personal-independent-reminder')
  return (
    <form
      id={form}
      className="task-form reminder-compose"
      onSubmit={(e) => {
        e.preventDefault()
        if (invalid) {
          return
        }
        const submitted = { ...schedule, when: plan && !timeChanged ? originalWhen : schedule.when }
        submit.send(
          'reminders/save',
          {
            taskId: linkedTask?.id || null,
            schedule: submitted,
            ...(plan
              ? { id: plan.id, expectedVersion }
              : !linkedTask
                ? { workspaceId: reminderScope || null }
                : {}),
          },
          (result) =>
            after(result, {
              linkedTask: linkedTask?.id,
              workspaceId: linkedTask?.workspaceId || reminderScope || plan?.workspaceId,
              schedule: submitted,
            }),
        )
      }}
    >
      {titleVisible && (
        <DictationField
          label={t('notifications.reminder')}
          required
          maxLength={240}
          value={schedule.title}
          onValueChange={(value) => set('title', value)}
          placeholder={t('notifications.remind-me')}
        />
      )}
      {field === 'title' && bodyField}
      {!plan && !field && (
        <p className="task-meta">
          {actualScope}
          {scope && scope !== 'personal' && !linkedTask && !reminderScope
            ? t('notifications.view-it-on-a-personal-basis-after')
            : ''}
        </p>
      )}
      {timingVisible && (
        <div className="task-form">
          {validZone(schedule.when.zone) && (
            <QuickChoices
              label={t('notifications.shortcut-time')}
              options={[
                ['15', t('notifications.fifteen-minutes-later')],
                ['60', t('notifications.1-hour-later')],
                ['morning', t('notifications.tomorrow-morning-0900')],
              ]}
              value={preset}
              onChange={(choice) => {
                setPreset(choice)
                setTimeChanged(true)
                set(
                  'when',
                  wallTime(
                    choice === 'morning' ? 0 : Number(choice),
                    schedule.when.zone,
                    choice === 'morning',
                  ),
                )
                setTimeOpen(false)
              }}
            />
          )}
          {timeOpen ? (
            <>
              <button type="button" className="field-toggle" onClick={() => setTimeOpen(false)}>
                {t('notifications.wrap-time-settings')}
              </button>
              <FriendlyTime value={schedule.when} onChange={changeTime} />
            </>
          ) : (
            <button
              type="button"
              className="ux-time-choice"
              aria-expanded={false}
              onClick={() => setTimeOpen(true)}
            >
              <CalendarDays size={20} />
              <span>
                {time.instant !== undefined
                  ? timeLabel(time.instant, schedule.when.zone)
                  : t('notifications.select-time')}
              </span>
              <Clock3 size={18} />
            </button>
          )}
          {field === 'time' && (
            <details className="property-disclosure">
              <summary>{t('fields.time-zone')}</summary>
              <ZoneField
                value={schedule.when.zone}
                onChange={(value) => {
                  setTimeOpen(true)
                  changeTime({ ...schedule.when, zone: value, fold: undefined })
                }}
              />
            </details>
          )}
        </div>
      )}
      {(!field || field === 'repeat') && (
        <>
          {field !== 'repeat' && (
            <button
              type="button"
              className="field-toggle"
              aria-expanded={repeatOpen}
              onClick={() => setRepeatOpen(!repeatOpen)}
            >
              {t('notifications.repeat')} {repeatLabel(schedule.recurrence)}
            </button>
          )}
          {repeatOpen && (
            <RepeatFields
              value={schedule.recurrence}
              linked={Boolean(linkedTask)}
              when={schedule.when}
              onChange={(value) => set('recurrence', value)}
            />
          )}
        </>
      )}
      {levelVisible && (
        <>
          <fieldset className="notice-levels">
            <legend>{t('notifications.alarm-level')}</legend>
            {Object.entries(levels).map(([value, name]) => {
              const Icon = levelVisuals[value].icon
              return (
                <label key={value} className={levelVisuals[value].tone}>
                  <input
                    type="radio"
                    name="level"
                    checked={schedule.level === value}
                    onChange={() =>
                      setSchedule((old) => ({
                        ...old,
                        level: value,
                        confirmAlarm: false,
                        pushInformation: false,
                      }))
                    }
                  />
                  <Icon size={21} aria-hidden="true" />
                  <span>{name}</span>
                </label>
              )
            })}
          </fieldset>
          <p className="task-meta">{description[schedule.level]}</p>
        </>
      )}
      {propertiesVisible && (
        <details className="property-disclosure" open={field === 'delivery' || undefined}>
          <summary>{t('notifications.more-options')}</summary>
          <div className="task-form">
            {!field && bodyField}
            {!plan && !taskId && (
              <div>
                <label>
                  {t('notifications.linked-task-optional')}
                  <select
                    value={linkedTask?.id || ''}
                    onChange={(e) =>
                      setLinkedTask(
                        choices.data?.items.find((item) => item.id === e.target.value) || null,
                      )
                    }
                  >
                    <option value="">{t('notifications.standalone-reminder')}</option>
                    {linkedTask &&
                      !choices.data?.items.some((item) => item.id === linkedTask.id) && (
                        <option value={linkedTask.id}>{linkedTask.title}</option>
                      )}
                    {(choices.data?.items || [])
                      .filter((t) => !['completed', 'cancelled'].includes(t.state))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                  </select>
                </label>
                <Pager
                  offset={taskOffset}
                  setOffset={setTaskOffset}
                  hasMore={choices.data?.hasMore}
                />
                <ErrorLine error={choices.error} retry={choices.load} />
              </div>
            )}
            {!plan && !linkedTask && (
              <label>
                {t('notifications.workspace')}
                <select
                  value={reminderScope}
                  onChange={(event) => setReminderScope(event.target.value)}
                >
                  <option value="">{t('notifications.personal-reminder')}</option>
                  <WorkspaceOptions items={workspaces || []} />
                </select>
              </label>
            )}
            <ZoneField
              value={schedule.when.zone}
              onChange={(value) => {
                setTimeOpen(true)
                changeTime({ ...schedule.when, zone: value, fold: undefined })
              }}
            />
            {schedule.level === 'information' && (
              <label className="task-checkbox">
                <input
                  type="checkbox"
                  checked={schedule.pushInformation}
                  onChange={(e) => set('pushInformation', e.target.checked)}
                />
                {t('notifications.sending-device-also')}
              </label>
            )}
            <label className="task-checkbox">
              <input
                type="checkbox"
                checked={schedule.overrideQuiet}
                onChange={(e) => set('overrideQuiet', e.target.checked)}
              />
              {t('notifications.ignore-workpane-undiscussed-sessions')}
            </label>
          </div>
        </details>
      )}
      <ErrorLine
        error={submit.error}
        retry={
          submit.conflict
            ? async () => {
                const latest = (await reload())?.plans.find((item) => item.id === plan?.id)
                if (latest) {
                  setExpected(latest.version)
                  submit.clear()
                }
              }
            : null
        }
      />
    </form>
  )
}
function ReminderSheet({ plan, taskId, timeZone, scope, onClose, after, reload, workspaces }) {
  const form = useId()
  const [ready, setReady] = useState(false)
  return (
    <MobilePanel
      title={plan ? t('notifications.rearrange') : t('notifications.new-reminder')}
      onClose={onClose}
      variant="mobile-modal task-panel"
      overlay
      footer={
        <>
          <button type="button" onClick={onClose}>
            {t('explorer.cancel')}
          </button>
          <button type="submit" form={form} className="task-primary" disabled={!ready}>
            {t('notifications.save-reminder')}
          </button>
        </>
      }
    >
      <ReminderForm
        form={form}
        plan={plan}
        taskId={taskId}
        timeZone={timeZone}
        scope={scope}
        workspaces={workspaces}
        after={after}
        reload={reload}
        onReady={setReady}
      />
    </MobilePanel>
  )
}

function InlineReminderEditor({ plan, field, timeZone, onClose, after, reload }) {
  const form = useId()
  const [ready, setReady] = useState(false)
  return (
    <>
      <ReminderForm
        form={form}
        plan={plan}
        field={field}
        taskId={plan.taskId}
        timeZone={timeZone}
        after={after}
        reload={reload}
        onReady={setReady}
      />
      <div className="property-actions">
        <button
          type="button"
          aria-label={t('notifications.close-reminder-properties-edit')}
          onClick={onClose}
        >
          {t('assets.close')}
        </button>
        <button type="submit" form={form} className="task-primary" disabled={!ready}>
          {t('notifications.save-reminder')}
        </button>
      </div>
    </>
  )
}
function ReminderTime({ value, timeZone }) {
  return <time dateTime={new Date(value).toISOString()}>{timeLabel(value, timeZone)}</time>
}
function NoticeDetail({ item, refresh, onClose, notify, timeZone }) {
  const submit = useSubmit()
  return (
    <div className="task-form ux-notice-detail">
      <div className={'ux-detail-emblem ' + levelVisuals[item.level].tone}>
        <Symbol icon={levelVisuals[item.level].icon} label={levels[item.level]} />
      </div>
      <h3>{item.title}</h3>
      <p className="task-meta">
        {levels[item.level]} · <ReminderTime value={item.scheduledAt} timeZone={timeZone} />
      </p>
      {item.body && <p className="task-pre">{item.body}</p>}
      <p className="ux-detail-status">
        {noticeHandled(item) ? t('notice-feed.read') : t('notifications.unread')}
      </p>
      <div className="task-row">
        {item.taskId && (
          <a className="task-action" href={taskUrl(item.taskId)}>
            {t('notifications.open-task')}
          </a>
        )}
        {!noticeHandled(item) && (
          <button
            disabled={submit.busy}
            onClick={() =>
              submit.send(
                'notifications/receipt',
                { id: item.id, event: 'opened' },
                () => {
                  refresh()
                  onClose()
                  notify(t('notice-feed.read'))
                },
                false,
              )
            }
          >
            {t('notice-feed.mark-as-read-2')}
          </button>
        )}
      </div>
      <ErrorLine error={submit.error} />
      <details className="task-detail ux-audit">
        <summary>{t('notifications.scheduling-and-device-delivery')}</summary>
        <p className="task-meta">
          {t('notifications.planned')} {stamp(item.scheduledAt)} {t('notifications.start')}{' '}
          {stamp(item.startedAt)} {t('notifications.disparities')}{' '}
          {(item.startedAt - item.scheduledAt) / 1000} {t('notifications.sec')}
        </p>
        <p className="task-meta">UTC {new Date(item.scheduledAt).toISOString()}</p>
        <p className="task-meta">
          {item.openedAt
            ? t('notifications.opened-read') + stamp(item.openedAt)
            : t('notifications.no-records-opened-or-read')}{' '}
          ·{' '}
          {item.acknowledgedAt
            ? t('notifications.old-confirmation-record') + stamp(item.acknowledgedAt)
            : ''}
        </p>
        {!item.attempts.length && (
          <p className="task-meta">{t('notifications.only-the-centre-has-been-notified-that')}</p>
        )}
        {item.attempts.map((a) => (
          <p key={a.deviceId} className="task-meta">
            {t('notifications.equipment')} {a.deviceId.slice(0, 6)} · {attemptLabels[a.state]} ·{' '}
            {a.count} {t('notifications.times')}
            {a.status ? ' · HTTP ' + a.status : ''}
          </p>
        ))}
        {item.deliveryLog.map((line, i) => (
          <p key={i} className="task-meta">
            {stamp(line.at)} · {attemptLabels[line.state]} {t('notifications.paragraph')}{' '}
            {line.attemptNumber} {t('notifications.times')}
          </p>
        ))}
        <p className="task-meta">{t('notifications.the-delivery-of-the-service-is-not')}</p>
      </details>
    </div>
  )
}
export default function Notifications({
  params,
  setParams,
  workspace,
  onScope,
  timeZone,
  returnToTask,
  workspaces,
}) {
  const taskId = params.get('task') || ''
  const selected = params.get('notice') || ''
  const planId = params.get('plan') || ''
  const scope = taskId ? '' : params.get('workspace') || ''
  const [source, setSource] = useState('')
  const [level, setLevel] = useState('')
  const [offset, setOffset] = useState(0)
  const view = ['inbox', 'upcoming', 'history'].includes(params.get('view'))
    ? params.get('view')
    : 'inbox'
  function setView(value) {
    setParams({ view: value, plan: null })
  }
  const [editor, setEditor] = useState(null)
  const [detail, setDetail] = useState(selected)
  const [planPreview, setPlanPreview] = useState(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [filter, setFilter] = useState(false)
  const [feedback, setFeedback, dismissFeedback] = useToast()
  const data = useResource(
    query('notifications', {
      task: taskId,
      offset,
      workspace: scope,
      level,
      view,
      source,
    }),
    2500,
    scope + ':' + taskId,
  )
  const noticeRead = useResource(
    detail ? query('notifications', { view: 'upcoming', selected: detail }) : null,
    2500,
  )
  const notice = noticeRead.data?.selected
  const noticeMissing = noticeRead.data && !notice
  const task = useResource(taskId ? query('tasks', { selected: taskId }) : null)
  const planRead = useResource(planId ? query('reminders/item', { id: planId }) : null)
  const readPlan = planRead.data?.id === planId ? planRead.data : null
  const planDetail =
    planPreview?.id === planId && (!readPlan || planPreview.version > readPlan.version)
      ? planPreview
      : readPlan
  const [savedPlan, setSavedPlan] = useState(null)
  const receipt = useSubmit()
  const cancel = useSubmit()
  const center = data.data
  const current = taskId && task.data?.selected?.task
  const blocked = current && ['completed', 'cancelled'].includes(current.state)
  useEffect(() => {
    setOffset(0)
  }, [taskId, scope, level, view, source])
  useEffect(() => setDetail(selected), [selected])
  const closeDetail = () => {
    setDetail('')
    if (selected) {
      const url = appLocation()
      url.searchParams.delete('notice')
      history.replaceState(null, '', appHref(url.pathname + url.search))
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }
  const plans = center?.plans || []
  const items = center?.history || []
  const closeProperty = () => setEditor(null)
  const closePlan = () => {
    closeProperty()
    setPlanPreview(null)
    setParams({ plan: null })
  }
  const openPlan = (plan) => {
    setDeleteConfirm(false)
    setPlanPreview(plan)
    setParams({ plan: plan.id })
  }
  const closeFeedback = () => {
    dismissFeedback()
    setSavedPlan(null)
  }
  function notify(message) {
    setSavedPlan(null)
    setFeedback(message)
  }
  function editPlanProperty(field, label, render) {
    if (blocked || planDetail.runState !== 'scheduled') {
      return render({})
    }
    return (
      <PropertyPopover
        label={label}
        open={editor?.field === field}
        onOpen={() => setEditor({ plan: planDetail, field })}
        onClose={closeProperty}
        trigger={render}
      >
        <InlineReminderEditor
          plan={editor?.plan || planDetail}
          field={field}
          timeZone={timeZone}
          onClose={closeProperty}
          reload={async () => ({ plans: [await planRead.load()].filter(Boolean) })}
          after={(result, saved) => {
            closeProperty()
            setPlanPreview({
              ...planDetail,
              ...result,
              runState: 'scheduled',
              schedule: saved.schedule,
              scheduledAt: result.nextOccurrence?.scheduledAt ?? planDetail.scheduledAt,
            })
            notify(t('notifications.reminder-saved'))
            data.load()
          }}
        />
      </PropertyPopover>
    )
  }
  return (
    <>
      <PageHeading
        title={taskId ? t('notifications.linked-reminders') : t('mobile-ui.notifications')}
        scope={
          workspace?.title ||
          (scope === 'personal' ? t('notifications.personal') : t('notifications.all-workspaces'))
        }
        onScope={onScope}
        actions={
          <IconAction
            icon={ListFilter}
            label={t('notifications.filter-notifications')}
            onClick={() => setFilter(true)}
          />
        }
      />
      {taskId && (
        <a
          className="ux-linked-task"
          href={taskUrl(taskId)}
          onClick={(event) => {
            if (
              returnToTask &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey
            ) {
              event.preventDefault()
              returnToTask()
            }
          }}
        >
          <Link2 size={14} />
          {returnToTask
            ? t('notifications.return-task')
            : current?.title || t('notifications.return-task')}
        </a>
      )}
      <ViewTabs
        label={t('notifications.notification-view')}
        items={[
          ['inbox', t('notifications.inbox'), Inbox, undefined],
          ['upcoming', t('notifications.upcoming'), CalendarDays],
          ['history', t('design.history'), History],
        ]}
        value={view}
        onChange={(v) => {
          setOffset(0)
          setView(v)
        }}
      />
      <AddAction
        label={
          taskId
            ? t('notifications.new-linked-reminder')
            : t('notifications.new-standalone-reminder')
        }
        disabled={Boolean(blocked) || Boolean(taskId && !current)}
        onClick={() => setEditor({})}
      />
      {source && (
        <button onClick={() => setSource('')}>
          {source === 'task'
            ? t('notifications.task-reminders')
            : t('notifications.standalone-reminder')}{' '}
          {t('notifications.x-clear-filter')}
        </button>
      )}
      {level && (
        <button onClick={() => setLevel('')}>
          {levels[level]} {t('notifications.x-clear-filter')}
        </button>
      )}
      <Toast toast={feedback} onDismiss={closeFeedback} busy={receipt.busy || cancel.busy}>
        {savedPlan && (
          <button
            onClick={() => {
              if (!savedPlan.taskId && scope !== (savedPlan.workspaceId || 'personal')) {
                setDeleteConfirm(false)
                setPlanPreview(savedPlan)
                setParams({
                  workspace: savedPlan.workspaceId || 'personal',
                  task: null,
                  view: 'upcoming',
                  plan: savedPlan.id,
                })
              } else {
                openPlan(savedPlan)
              }
              closeFeedback()
            }}
          >
            {savedPlan.taskId || savedPlan.workspaceId
              ? t('notifications.view-reminder')
              : t('notifications.view-personal-alarms')}
          </button>
        )}
      </Toast>
      {!!center?.scheduler.errorAt && (
        <p role="alert" className="task-error">
          {t('notifications.there-s-been-a-temporary-error-in')}{' '}
          {stamp(center.scheduler.lastTickAt)}
        </p>
      )}
      {blocked && (
        <p className="task-muted">{t('notifications.the-task-is-closed-once-the-task')}</p>
      )}
      <ErrorLine error={receipt.error} />
      <ErrorLine error={data.error} retry={data.load} />
      <ErrorLine error={cancel.error} retry={cancel.conflict ? data.load : null} />
      {(!center || (data.pending && !items.length && !plans.length)) && !data.error && (
        <LoadingPlaceholder label={t('notifications.loading-notifications')} shape="list" />
      )}
      <section
        aria-busy={data.pending}
        inert={data.pending || undefined}
        aria-label={
          view === 'upcoming'
            ? t('notifications.reminder-plans')
            : view === 'inbox'
              ? t('notifications.inbox-for-notification')
              : t('notifications.notification-history')
        }
      >
        {center && !items.length && !plans.length && (
          <EmptyState
            icon={view === 'upcoming' ? CalendarDays : CheckCheck}
            title={
              view === 'inbox'
                ? t('notifications.no-new-notifications')
                : view === 'upcoming'
                  ? t('notifications.no-new-plans-yet')
                  : t('notifications.there-s-no-history')
            }
          >
            {view === 'upcoming'
              ? t('notifications.point-write-down-one-thing-that-needs')
              : view === 'inbox'
                ? t('notifications.new-reminders-will-appear-here')
                : null}
          </EmptyState>
        )}
        <NoticeFeed
          items={items}
          plans={plans}
          view={view}
          timeZone={timeZone}
          open={setDetail}
          openPlan={openPlan}
          busy={receipt.busy || cancel.busy}
          removePlan={(plan) =>
            cancel.send('reminders/cancel', { id: plan.id, expectedVersion: plan.version }, () => {
              data.load()
              notify(t('notifications.reminder-deleted'))
            })
          }
          ack={(item) =>
            receipt.send(
              'notifications/receipt',
              { id: item.id, event: 'opened' },
              () => {
                notify(t('notice-feed.read'))
                data.load()
              },
              false,
            )
          }
        />
      </section>
      <Pager offset={offset} setOffset={setOffset} hasMore={center?.hasMore} />
      {editor && !editor.field && (
        <ReminderSheet
          key={editor.plan?.id || 'new'}
          plan={editor.plan}
          taskId={editor.plan?.taskId || taskId}
          timeZone={timeZone}
          scope={scope}
          workspaces={workspaces}
          onClose={() => setEditor(null)}
          reload={data.load}
          after={(result, saved) => {
            setEditor(null)
            const plan = {
              ...result,
              taskId: saved.linkedTask || null,
              runState: 'scheduled',
              schedule: saved.schedule,
              scheduledAt:
                result.nextOccurrence?.scheduledAt ?? timeProblem(saved.schedule.when).instant,
              workspaceId: saved.workspaceId || null,
            }
            if (editor.plan) {
              setPlanPreview(plan)
            } else {
              setSavedPlan(plan)
            }
            setFeedback(t('notifications.reminder-saved'))
            data.load()
          }}
        />
      )}
      {detail && (
        <DetailPanel
          key={detail}
          title={t('notifications.notification-details')}
          loadingLabel={t('notifications.loading-detail')}
          onClose={closeDetail}
          variant="mobile-modal task-panel"
          error={
            noticeRead.error ||
            (noticeMissing ? t('notifications.this-notification-does-not-exist-or-the') : '')
          }
          retry={noticeRead.error ? noticeRead.load : null}
        >
          {notice?.id === detail && (
            <NoticeDetail
              timeZone={timeZone}
              notify={notify}
              item={notice}
              refresh={data.load}
              onClose={closeDetail}
            />
          )}
        </DetailPanel>
      )}
      {planId && (!editor || editor.field) && (
        <DetailPanel
          key={planId}
          title={t('notifications.reminder-details')}
          loadingLabel={t('notifications.loading-reminder-detail')}
          onClose={closePlan}
          variant="mobile-modal task-panel"
          error={planRead.error}
          retry={planRead.load}
        >
          {planDetail && (
            <div className="task-form">
              {editPlanProperty('title', t('notifications.edit-reminder-contents'), (props) => (
                <h3>
                  <button
                    className="object-text"
                    type="button"
                    disabled={Boolean(blocked) || planDetail.runState !== 'scheduled'}
                    {...props}
                  >
                    {planDetail.schedule.title}
                  </button>
                </h3>
              ))}
              {planDetail.schedule.body && <p className="task-pre">{planDetail.schedule.body}</p>}
              <div className="ux-detail-properties">
                {editPlanProperty('time', t('notifications.edit-reminder-time'), (props) => (
                  <Property
                    icon={CalendarDays}
                    label={t('notifications.reminder-time')}
                    value={
                      planDetail.state === 'paused' ? (
                        t('notice-feed.paused')
                      ) : (
                        <ReminderTime value={planDetail.scheduledAt} timeZone={timeZone} />
                      )
                    }
                    {...props}
                  />
                ))}
                {editPlanProperty('repeat', t('notifications.edit-repeat-frequency'), (props) => (
                  <Property
                    icon={Clock3}
                    label={t('notifications.repeat-2')}
                    value={repeatLabel(planDetail.schedule.recurrence)}
                    {...props}
                  />
                ))}
                {editPlanProperty('level', t('notifications.edit-alarm-level'), (props) => (
                  <Property
                    icon={Bell}
                    label={t('notifications.alarm-level')}
                    value={levels[planDetail.schedule.level]}
                    {...props}
                  />
                ))}
                {editPlanProperty('delivery', t('notifications.edit-delivery-options'), (props) => (
                  <Property
                    icon={Settings}
                    label={t('notifications.delivery-options')}
                    value={
                      planDetail.schedule.overrideQuiet
                        ? t('notifications.cover-free-of-disturbance')
                        : ''
                    }
                    {...props}
                  />
                ))}
              </div>
              {planDetail.schedule.when.zone !== timeZone && (
                <details className="property-disclosure">
                  <summary>{t('notifications.original-schedule-time-zone')}</summary>
                  <p className="task-meta">
                    <ReminderTime
                      value={planDetail.scheduledAt}
                      timeZone={planDetail.schedule.when.zone}
                    />{' '}
                    · {planDetail.schedule.when.zone}
                  </p>
                </details>
              )}
              {planDetail.taskId ? (
                <a href={taskUrl(planDetail.taskId)}>{t('notifications.open-linked-task')}</a>
              ) : (
                <span className="task-meta">{t('notifications.standalone-reminder')}</span>
              )}
              {planDetail.schedule.recurrence && planDetail.state !== 'cancelled' && (
                <div className="task-row ux-repeat-actions">
                  {(planDetail.state === 'paused'
                    ? ['resume']
                    : planDetail.runState === 'scheduled'
                      ? ['pause', 'skip']
                      : []
                  ).map((action) => (
                    <button
                      key={action}
                      type="button"
                      disabled={cancel.busy}
                      onClick={() =>
                        cancel.send(
                          'reminders/save',
                          { id: planDetail.id, expectedVersion: planDetail.version, action },
                          async (result) => {
                            setPlanPreview({
                              ...planDetail,
                              ...result,
                              runState: result.nextOccurrence
                                ? 'scheduled'
                                : action === 'skip'
                                  ? 'skipped'
                                  : 'cancelled',
                              scheduledAt:
                                result.nextOccurrence?.scheduledAt ?? planDetail.scheduledAt,
                            })
                            notify(
                              {
                                pause: t('notice-feed.paused'),
                                resume: t('notifications.restored'),
                                skip: t('notifications.skipped-next'),
                              }[action],
                            )
                            data.load()
                            planRead.load()
                          },
                        )
                      }
                    >
                      {
                        {
                          pause: t('experience-visual-components.pause'),
                          resume: t('notifications.recovery-plan'),
                          skip: t('notifications.skip-next-time'),
                        }[action]
                      }
                    </button>
                  ))}
                </div>
              )}
              {!blocked && planDetail.state !== 'paused' && planDetail.runState !== 'scheduled' && (
                <button onClick={() => setEditor({ plan: planDetail })}>
                  {t('notifications.rearrange')}
                </button>
              )}
              {planDetail.state !== 'cancelled' &&
                (planDetail.state === 'paused' ||
                  ['scheduled', 'materialized'].includes(planDetail.runState)) &&
                (deleteConfirm ? (
                  <div className="task-form">
                    <p>{t('notifications.a-follow-up-reminder-to-discontinue-the')}</p>
                    <div className="task-row">
                      <button onClick={() => setDeleteConfirm(false)}>
                        {t('notifications.keep-reminder')}
                      </button>
                      <button
                        disabled={cancel.busy}
                        onClick={() =>
                          cancel.send(
                            'reminders/cancel',
                            { id: planDetail.id, expectedVersion: planDetail.version },
                            () => {
                              closePlan()
                              data.load()
                              notify(t('notifications.reminder-deleted'))
                            },
                          )
                        }
                      >
                        {t('notifications.confirm-delete')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button disabled={cancel.busy} onClick={() => setDeleteConfirm(true)}>
                    {t('notifications.delete-reminder')}
                  </button>
                ))}
              <ErrorLine error={cancel.error} />
            </div>
          )}
        </DetailPanel>
      )}
      {filter && (
        <MobilePanel
          title={t('notifications.filter-notifications')}
          onClose={() => setFilter(false)}
          variant="mobile-modal task-panel"
          overlay
        >
          <div className="task-form">
            <Sections
              label={t('notifications.reminder-source')}
              value={source}
              items={[
                ['', t('notifications.all-sources')],
                ['task', t('notifications.task-reminders')],
                ['standalone', t('notifications.standalone-reminder')],
              ]}
              onChange={setSource}
            />
            <Sections
              label={t('notifications.filter-alarm-level')}
              value={level}
              items={[['', t('inline-review.all')], ...Object.entries(levels)]}
              onChange={setLevel}
            />
            <button onClick={() => setFilter(false)}>{t('notifications.finish-filtering')}</button>
          </div>
        </MobilePanel>
      )}
    </>
  )
}
