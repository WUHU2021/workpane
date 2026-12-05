import { t, locale } from './i18n.js'
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import {
  Info,
  CalendarDays,
  Banknote,
  Clock,
  Check,
  AlertTriangle,
  Pencil,
  Minus,
} from 'lucide-react'
import { useStateField } from '@openuidev/react-lang'
import './experience-visual-components.css'
import { validateStateValue } from '../src/experience/state-schema.js'

export function Progress({ props, statementId }) {
  const { value, max, label } = props
  const id = useId()
  const known =
    Number.isFinite(value) && value >= 0 && Number.isFinite(max) && max > 0 && value <= max
  return (
    <div className="experience-progress" data-experience-id={statementId}>
      <div className="experience-progress-heading">
        <span id={id}>{label}</span>
        <span>
          {known ? `${value} / ${max}` : t('experience-visual-components.progress-unknown')}
        </span>
      </div>
      <progress
        aria-labelledby={id}
        aria-valuetext={
          known ? `${value} / ${max}` : t('experience-visual-components.progress-unknown')
        }
        max={max > 0 ? max : 1}
        {...(known ? { value } : {})}
      />
    </div>
  )
}
const stepStates = {
  complete: ['✓', t('experience-components.completed')],
  current: ['●', t('experience-visual-components.current')],
  pending: ['○', t('experience-visual-components.to-be-undertaken')],
  blocked: ['!', t('experience-visual-components.blocked')],
  skipped: ['−', t('experience-visual-components.skipped')],
}
export function StatusSteps({ props, statementId }) {
  const items = Array.isArray(props.items) ? props.items : []
  return (
    <ol
      className={`experience-status-steps experience-status-steps-${props.layout || 'list'}`}
      style={
        props.layout === 'flow'
          ? { '--experience-flow-columns': Math.min(4, Math.max(1, items.length)) }
          : undefined
      }
      data-experience-id={statementId}
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-status={item.status}
          aria-current={item.status === 'current' ? 'step' : undefined}
        >
          <span className="experience-step-icon" aria-hidden="true">
            {stepStates[item.status]?.[0]}
          </span>
          <div>
            <strong>{item.label}</strong>
            <span className="experience-step-status">{stepStates[item.status]?.[1]}</span>
            {item.detail && <p>{item.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}
export function DateStamp({ props, statementId }) {
  const [year, month, day] = props.date.split('-')
  const monthLabel =
    locale === 'zh-CN'
      ? month + t('experience-visual-components.month')
      : new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(
          new Date(props.date + 'T00:00:00Z'),
        )
  return (
    <div className="experience-date-stamp" data-experience-id={statementId}>
      <time dateTime={props.date} aria-label={props.date}>
        <span>
          {year} · {monthLabel}
        </span>
        <strong>{day}</strong>
      </time>
      {(props.label || props.status) && (
        <div>
          {props.label && <strong>{props.label}</strong>}
          {props.status && <span>{props.status}</span>}
        </div>
      )}
    </div>
  )
}
export function Playback({ props, statementId, host = {} }) {
  const field = useStateField(statementId, props.value)
  const id = useId()
  const [playing, setPlaying] = useState(false)
  const latest = useRef(null)
  const { min, max, step, label } = props
  const value = field.value
  const intervalMs = props.intervalMs ?? 500
  const valid =
    [min, max, step, value, intervalMs].every(Number.isFinite) &&
    max > min &&
    step > 0 &&
    Number.isFinite(max - min) &&
    (max - min) / step <= 1000000 &&
    value >= min &&
    value <= max &&
    intervalMs >= 200 &&
    intervalMs <= 60000 &&
    min + step > min
  function change(next) {
    if (!valid || !Number.isFinite(next)) {
      return false
    }
    const bounded = Math.max(min, Math.min(max, next))
    if (host.checkChange?.(props.value?.target, bounded) === false) {
      return false
    }
    field.setValue(bounded)
    return true
  }
  function advance(direction) {
    const raw = value + direction * step
    const rounded = Number.parseFloat(raw.toPrecision(15))
    const next = rounded === value ? raw : rounded
    if (next === value) {
      return false
    }
    return change(direction > 0 ? Math.min(max, next) : Math.max(min, next))
  }
  latest.current = { value, max, valid, advance }
  useEffect(() => {
    const pause = () => {
      if (document.hidden) {
        setPlaying(false)
      }
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])
  useEffect(() => {
    if (!valid || value >= max) {
      setPlaying(false)
    }
  }, [valid, value, max])
  useEffect(() => {
    if (!playing) {
      return
    }
    const timer = setInterval(() => {
      const current = latest.current
      if (
        document.hidden ||
        !current.valid ||
        current.value >= current.max ||
        !current.advance(1)
      ) {
        setPlaying(false)
      }
    }, intervalMs)
    return () => clearInterval(timer)
  }, [playing, intervalMs])
  const stopAnd = (fn) => () => {
    setPlaying(false)
    fn()
  }
  return (
    <div className="experience-playback" data-experience-id={statementId}>
      <div className="experience-playback-heading">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>
          {valid ? `${value} / ${max}` : t('experience-visual-components.range-or-value-invalid')}
        </output>
      </div>
      <input
        id={id}
        data-experience-id={`${statementId}:position`}
        aria-label={label}
        type="range"
        min={valid ? min : 0}
        max={valid ? max : 1}
        step={valid ? step : 1}
        value={valid ? value : 0}
        disabled={!valid}
        onChange={(event) => {
          setPlaying(false)
          change(Number(event.target.value))
        }}
      />
      <div className="experience-playback-actions">
        <button
          type="button"
          data-experience-id={`${statementId}:previous`}
          disabled={!valid || value <= min}
          onClick={stopAnd(() => advance(-1))}
        >
          {t('experience-visual-components.previous')}
        </button>
        <button
          type="button"
          data-experience-id={`${statementId}:play`}
          aria-pressed={playing}
          disabled={!valid || value >= max}
          onClick={() => setPlaying((current) => !current)}
        >
          {playing
            ? t('experience-visual-components.pause')
            : t('experience-visual-components.go-on')}
        </button>
        <button
          type="button"
          data-experience-id={`${statementId}:next`}
          disabled={!valid || value >= max}
          onClick={stopAnd(() => advance(1))}
        >
          {t('experience-visual-components.next')}
        </button>
        <button
          type="button"
          data-experience-id={`${statementId}:reset`}
          disabled={!valid}
          onClick={stopAnd(() => change(min))}
        >
          {t('experience-visual-components.reset')}
        </button>
      </div>
    </div>
  )
}
function RecordScalarEditor({ spec, value, onChange, label, unit, identity, host, NumericInput }) {
  const id = useId()
  const checkbox = useRef(null)
  const [draft, setDraft] = useState(null)
  const [invalid, setInvalid] = useState(false)
  const reportInvalid = host.setInvalid
  useEffect(() => {
    if (checkbox.current) {
      checkbox.current.indeterminate = value === null
    }
  }, [value])
  useEffect(() => {
    if (spec.type === 'number') {
      return
    }
    reportInvalid?.(identity, invalid)
    return () => reportInvalid?.(identity, false)
  }, [identity, invalid, reportInvalid, spec.type])
  const commit = (next) => {
    const accepted = onChange(next)
    setInvalid(!accepted)
    return accepted
  }
  const clear = () => {
    if (commit(null)) {
      setDraft(null)
    }
  }
  const hint = invalid
    ? t('experience-visual-components.enter-does-not-match-field-constraints-has')
    : value === null
      ? t('experience-visual-components.unknown')
      : null
  const nullOption = [
    '__unknown__',
    ...Array.from({ length: (spec.values?.length || 0) + 1 }, (_, i) => `__unknown_${i}__`),
  ].find((v) => !spec.values?.includes(v))
  if (spec.type === 'number') {
    return (
      <NumericInput
        value={value}
        onChange={onChange}
        label={label}
        unit={unit || spec.unit}
        identity={identity}
      />
    )
  }
  return (
    <div className="experience-field experience-record-field" data-experience-id={identity}>
      <label htmlFor={id}>
        {label}
        {unit && <span className="experience-unit">{unit}</span>}
      </label>
      {spec.type === 'boolean' ? (
        <input
          ref={checkbox}
          id={id}
          type="checkbox"
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          checked={value === true}
          aria-checked={value === null ? 'mixed' : value}
          onChange={(event) => commit(event.target.checked)}
        />
      ) : spec.type === 'enum' ? (
        <select
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value === null ? nullOption : value}
          onChange={(event) =>
            commit(event.target.value === nullOption ? null : event.target.value)
          }
        >
          {spec.nullable && (
            <option value={nullOption}>{t('experience-visual-components.unknown')}</option>
          )}
          {spec.values.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={spec.type === 'date' ? 'date' : 'text'}
          value={draft ?? value ?? ''}
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => {
            const raw = event.target.value
            setDraft(raw)
            commit(spec.type === 'date' && raw === '' ? null : raw)
          }}
          onBlur={() => {
            if (!invalid) {
              setDraft(null)
            }
          }}
        />
      )}
      {hint && (
        <small id={`${id}-hint`} className={invalid ? 'experience-error' : 'experience-field-hint'}>
          {hint}
        </small>
      )}
      {spec.nullable && spec.type !== 'enum' && (value !== null || invalid) && (
        <button
          type="button"
          className="experience-record-clear"
          data-experience-id={`${identity}:clear`}
          disabled={value === null && !invalid}
          onClick={clear}
        >
          {t('experience-visual-components.set-unknown')}
        </button>
      )}
    </div>
  )
}
export function RecordField({ props, statementId, host = {}, NumericInput }) {
  const binding = useStateField(statementId, props.value)
  const target = props.value?.target?.replace(/^\$/, '')
  const root = host.stateSchema?.fields?.find((item) => item.id === target)
  const rows = Array.isArray(binding.value) ? binding.value : []
  const matches = rows.filter((row) => row?.id === props.recordId)
  const spec =
    root?.type === 'array' &&
    root.items?.type === 'object' &&
    Object.hasOwn(root.items.properties || {}, props.field)
      ? root.items.properties[props.field]
      : null
  const enabled =
    matches.length === 1 &&
    props.field !== 'id' &&
    spec &&
    ['number', 'string', 'date', 'enum', 'boolean'].includes(spec.type) &&
    NumericInput
  const record = matches[0]
  function change(next) {
    if (!enabled || validateStateValue(spec, next).length) {
      return false
    }
    const updated = rows.map((row) =>
      row.id === props.recordId ? { ...row, [props.field]: next } : row,
    )
    if (host.checkChange?.(props.value?.target, updated) === false) {
      return false
    }
    binding.setValue(updated)
    return true
  }
  if (!enabled) {
    return (
      <div className="experience-field experience-record-field" data-experience-id={statementId}>
        <span>{props.label}</span>
        <input disabled value="" readOnly aria-label={props.label} />
        <small className="experience-field-hint">
          {matches.length !== 1
            ? t('experience-visual-components.this-item-can-t-be-edited-because')
            : t('experience-visual-components.field-is-not-declared-or-can-not')}
        </small>
      </div>
    )
  }
  return (
    <RecordScalarEditor
      key={`${target}:${props.recordId}:${props.field}`}
      spec={spec}
      value={record[props.field]}
      onChange={change}
      label={props.label}
      unit={props.unit}
      identity={statementId}
      host={host}
      NumericInput={NumericInput}
    />
  )
}
const factIcons = {
  info: Info,
  date: CalendarDays,
  amount: Banknote,
  time: Clock,
  check: Check,
  warning: AlertTriangle,
}
const displayFact = (value) =>
  value === null || value === undefined
    ? t('experience-visual-components.unknown')
    : value === ''
      ? '—'
      : String(value)
// Only unambiguous unit tokens join a scalar value. Short evidence such as
// “已付款” is still evidence, not a unit; longer explanations retain their own line.
const factUnitToken =
  /^(?:USD|EUR|GBP|CNY|JPY|CAD|AUD|HKD|CHF|NZD|SGD|%|‰|kg|mg|g|lb|oz|km|cm|mm|m|m²|m³|㎡|L|ml|kWh|W|h|min|s|元|美元|人民币|张|个|件|台|套|人|场|场次|次|晚|天|小时|分钟|厘米|米|公斤|千克|升)(?:\s*[／/]\s*(?:kg|g|m²|㎡|h|人|张|台|场|场次|次|晚|天|小时))?$/u
const scalarFact = (value) =>
  value == null ||
  typeof value === 'number' ||
  /^[¥￥$€£]?\s*[+-]?[\d,]+(?:\.\d+)?$/.test(String(value))
export function FactRow({ props, statementId }) {
  const Icon = factIcons[props.icon]
  const scalar = scalarFact(props.value)
  const unit =
    scalar &&
    typeof props.detail === 'string' &&
    props.detail.trim().length <= 16 &&
    factUnitToken.test(props.detail.trim())
      ? props.detail
      : null
  return (
    <div
      className={`experience-fact-row experience-tone-${props.tone || 'neutral'}`}
      data-experience-id={statementId}
    >
      {Icon && (
        <span className="experience-fact-icon" aria-hidden="true">
          <Icon size={16} strokeWidth={1.8} aria-hidden="true" focusable="false" />
        </span>
      )}
      <dl>
        <dt>{props.label}</dt>
        <dd className={unit ? 'experience-fact-measure' : undefined}>
          {unit ? (
            <>
              <span>{displayFact(props.value)}</span>
              <span className="experience-fact-unit">{unit}</span>
            </>
          ) : props.value === '' ? (
            <span aria-label={t('experience-visual-components.empty-text')}>—</span>
          ) : (
            displayFact(props.value)
          )}
        </dd>
        {props.detail && !unit && <dd className="experience-fact-detail">{props.detail}</dd>}
      </dl>
    </div>
  )
}
const ObjectIdentity = createContext(null)
// Visibility only: never conditionally unmount editor children or reset their field state.
function ReadFirstEditor({ title, context, identity, children, renderNode, summary }) {
  const [open, setOpen] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const trigger = useRef(null)
  const body = useRef(null)
  const id = useId()
  useEffect(() => {
    const el = body.current
    if (!el) {
      return
    }
    const check = () => setInvalid(Boolean(el.querySelector('[aria-invalid="true"]')))
    check()
    const observer = new MutationObserver(check)
    observer.observe(el, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-invalid'],
    })
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!open) {
      return
    }
    const invalidControl = body.current.querySelector('[aria-invalid="true"]')
    if (invalidControl && !invalidControl.getClientRects().length) {
      const hiddenGroup = [
        ...body.current.querySelectorAll('.experience-editor-body[hidden]'),
      ].find((el) => el.contains(invalidControl))
      if (hiddenGroup) {
        hiddenGroup
          .closest('.experience-read-editor')
          ?.querySelector('.experience-edit-trigger')
          ?.click()
        return
      }
    }
    const control =
      invalidControl ||
      [
        ...body.current.querySelectorAll(
          'input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled]),[tabindex="0"]',
        ),
      ].find((el) => el.getClientRects().length)
    ;(control || body.current).focus()
  }, [open])
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  const editorTitle = context ? `${context} · ${title}` : title
  const editButton = (
    <button
      ref={trigger}
      type="button"
      className="experience-edit-trigger"
      data-experience-id={`${identity}:edit`}
      aria-expanded={open}
      aria-controls={id}
      aria-label={`${open ? t('experience-visual-components.collapse-edit') : invalid ? t('experience-visual-components.modify-input') : t('experience-visual-components.edit')}：${editorTitle}`}
      onClick={() => (open ? close() : setOpen(true))}
    >
      {open ? (
        <Minus size={16} aria-hidden="true" focusable="false" />
      ) : (
        <Pencil size={16} aria-hidden="true" focusable="false" />
      )}
    </button>
  )
  return (
    <div className="experience-read-editor">
      {summary(editButton)}
      {invalid && !open && (
        <span className="experience-error experience-editor-invalid" role="status">
          {t('experience-visual-components.invalid-input-expand-correction')}
        </span>
      )}
      <div
        ref={body}
        id={id}
        className="experience-editor-body"
        role="group"
        aria-label={t('experience-visual-components.edit-0', editorTitle)}
        tabIndex={-1}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault()
            event.stopPropagation()
            close()
          }
        }}
      >
        {context && <div className="experience-editor-context">{editorTitle}</div>}
        <div className="experience-editor-fields">{renderNode(children)}</div>
        <div className="experience-editor-footer">
          <small>{t('experience-visual-components.collapse-does-not-save-or-undo-changes')}</small>
          <button type="button" data-experience-id={`${identity}:close`} onClick={close}>
            {t('experience-visual-components.collapse-edit')}
          </button>
        </div>
      </div>
    </div>
  )
}
export function InlineEdit({ props, statementId, renderNode }) {
  const inheritedContext = useContext(ObjectIdentity)
  const context = props.context ?? inheritedContext
  return (
    <section className="experience-inline-edit" data-experience-id={statementId}>
      <ReadFirstEditor
        title={props.title}
        context={context}
        identity={statementId}
        renderNode={renderNode}
        children={props.children}
        summary={(editButton) => (
          <div className="experience-inline-summary">
            {editButton}
            <span>{props.title}</span>
            <strong className={scalarFact(props.value) ? 'experience-inline-number' : undefined}>
              {props.value === '' ? (
                <span aria-label={t('experience-visual-components.empty-text')}>—</span>
              ) : (
                displayFact(props.value)
              )}
            </strong>
            {props.detail && <p>{props.detail}</p>}
          </div>
        )}
      />
    </section>
  )
}
export function ObjectPanel({ props, statementId, renderNode }) {
  const summary = (editButton) => (
    <>
      <header className="experience-object-heading">
        {editButton}
        <div>
          <h3>{props.title}</h3>
          {props.meta && <p>{props.meta}</p>}
        </div>
        {props.status && (
          <span className={`experience-object-status experience-tone-${props.tone || 'neutral'}`}>
            {props.status}
          </span>
        )}
      </header>
      <div className="experience-object-facts">{renderNode(props.facts)}</div>
      {props.nextStep && (
        <div className="experience-object-next">
          <span>{t('experience-visual-components.next')}</span>
          <p>{props.nextStep}</p>
        </div>
      )}
    </>
  )
  return (
    <ObjectIdentity.Provider value={props.title}>
      <section
        className={`experience-object-panel experience-tone-${props.tone || 'neutral'}`}
        data-experience-id={statementId}
      >
        {props.children?.length > 0 ? (
          <ReadFirstEditor
            title={props.title}
            identity={statementId}
            renderNode={renderNode}
            children={props.children}
            summary={summary}
          />
        ) : (
          summary(null)
        )}
      </section>
    </ObjectIdentity.Provider>
  )
}
export const experienceVisualComponents = {
  Progress,
  StatusSteps,
  DateStamp,
  Playback,
  RecordField,
  FactRow,
  InlineEdit,
  ObjectPanel,
}
