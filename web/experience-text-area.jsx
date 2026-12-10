import { useContext, useId } from 'react'
import { useStateField } from '@openuidev/react-lang'
import { TextArea } from '@openuidev/react-components'
import { DictationField } from './dictation.jsx'
import { ExperienceHost } from './experience-components.jsx'

export function ExperienceTextArea({ props, statementId, fallback: Fallback, ...rest }) {
  const host = useContext(ExperienceHost)
  const target = props.value?.target
  const fieldId = typeof target === 'string' ? target.replace(/^\$/, '') : null
  const isBoundString = host.stateSchema?.fields.some(
    (field) => field.id === fieldId && field.type === 'string',
  )
  if (!isBoundString || props.rules) {
    return <Fallback {...rest} props={props} statementId={statementId} />
  }
  return (
    <BoundTextArea
      key={target}
      props={props}
      statementId={statementId}
      checkChange={host.checkChange}
    />
  )
}

function BoundTextArea({ props, statementId, checkChange }) {
  const id = useId()
  const field = useStateField(statementId || props.label || id, props.value)
  function change(value) {
    if (checkChange(props.value.target, value)) {
      field.setValue(value)
    }
  }
  return (
    <div className="experience-dictation">
      <DictationField
        multiline
        inputComponent={TextArea}
        label={props.label}
        aria-label={props.label || props.placeholder}
        placeholder={props.placeholder}
        rows={Math.min(20, Math.max(2, Math.round(props.rows ?? 3)))}
        maxLength={10000}
        value={String(field.value ?? '')}
        onValueChange={change}
      />
    </div>
  )
}
