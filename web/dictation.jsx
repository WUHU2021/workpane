import { appRequest } from './browser-runtime.js'
import { localizeError, t } from './i18n.js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { LoaderCircle, Mic, Square, X } from 'lucide-react'

const DictationContext = createContext(null)
const mimeTypes = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
]
const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop())

export function DictationProvider({ children }) {
  const [config, setConfig] = useState(null)
  const active = useRef(null)
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return
    }
    const controller = new AbortController()
    appRequest('/api/dictation', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => setConfig(value?.available ? value : null))
      .catch(() => {})
    return () => controller.abort()
  }, [])
  return (
    <DictationContext.Provider value={config && { ...config, active }}>
      {children}
    </DictationContext.Provider>
  )
}

export function DictationField({
  multiline,
  inputComponent,
  label,
  inputRef,
  value,
  onValueChange,
  readOnly,
  disabled,
  maxLength,
  ...attributes
}) {
  const config = useContext(DictationContext)
  const field = useRef(null)
  const current = useRef(null)
  const restoreCaret = useRef(null)
  const gestureRange = useRef(null)
  const id = useId()
  const [phase, setPhase] = useState('idle')
  const [notice, setNotice] = useState('')
  const Input = inputComponent ?? (multiline ? 'textarea' : 'input')
  const busy = phase !== 'idle'

  const bind = useCallback(
    (element) => {
      field.current = element
      if (inputRef) {
        inputRef.current = element
      }
    },
    [inputRef],
  )

  function discard(update = true) {
    const run = current.current
    if (!run) {
      return
    }
    current.current = null
    clearTimeout(run.timer)
    run.request?.abort()
    if (run.recorder && run.recorder.state !== 'inactive') {
      run.recorder.stop()
    }
    stopTracks(run.stream)
    if (run.active.current === run.cancel) {
      run.active.current = null
    }
    if (update) {
      setPhase('idle')
      setNotice('')
    }
  }

  useEffect(() => {
    const dialog = field.current?.closest('dialog')
    const close = () => discard()
    dialog?.addEventListener('close', close)
    window.addEventListener('pagehide', close)
    return () => {
      dialog?.removeEventListener('close', close)
      window.removeEventListener('pagehide', close)
      discard(false)
    }
  }, [])
  useLayoutEffect(() => {
    if (restoreCaret.current === null || busy) {
      return
    }
    field.current.focus()
    field.current.setSelectionRange(...restoreCaret.current)
    restoreCaret.current = null
  }, [value, busy])

  async function insertRecording(run) {
    if (current.current !== run) {
      return
    }
    clearTimeout(run.timer)
    stopTracks(run.stream)
    run.stream = null
    const mediaType = run.recorder.mimeType || run.recordedType || run.chunks[0]?.type
    const clip = new Blob(run.chunks, { type: mediaType })
    run.chunks = []
    run.request = new AbortController()
    setPhase('transcribing')
    try {
      if (!clip.size) {
        throw new Error(t('dictation.no-audio-please-record-again'))
      }
      const response = await appRequest('/api/dictation', {
        method: 'POST',
        signal: run.request.signal,
        headers: { 'Content-Type': clip.type || 'application/octet-stream' },
        body: clip,
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(
          localizeError(result.error) || t('dictation.transliter-failed-please-record-again'),
        )
      }
      if (current.current !== run) {
        return
      }
      const text = field.current.value
      const before = text.slice(0, run.start)
      const after = text.slice(run.end)
      let spoken = multiline ? result.text : result.text.replace(/\s+/g, ' ')
      if (/[a-zA-Z0-9]$/.test(before) && /^[a-zA-Z0-9]/.test(spoken)) {
        spoken = ' ' + spoken
      }
      if (/^[a-zA-Z0-9]/.test(after) && /[a-zA-Z0-9]$/.test(spoken)) {
        spoken += ' '
      }
      const room =
        maxLength === undefined
          ? spoken.length
          : Math.max(0, maxLength - before.length - after.length)
      const inserted = spoken.slice(0, room).replace(/[\uD800-\uDBFF]$/, '')
      if (inserted) {
        const caret = before.length + inserted.length
        restoreCaret.current = [caret, caret]
        onValueChange(before + inserted + after)
      }
      if (inserted.length < spoken.length) {
        setNotice(t('dictation.the-input-box-has-reached-the-maximum'))
      }
    } catch (error) {
      if (current.current === run) {
        setNotice(error.message || t('dictation.transliter-failed-please-record-again'))
      }
    } finally {
      if (current.current === run) {
        run.request = null
        discard(false)
        setPhase('idle')
      }
    }
  }
  function selection() {
    const input = field.current
    return [input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length]
  }
  async function start(event) {
    if (current.current || !config || readOnly || disabled) {
      return
    }
    config.active.current?.()
    const [start, end] = (event.detail && gestureRange.current) || selection()
    gestureRange.current = null
    const run = {
      start,
      end,
      active: config.active,
      chunks: [],
      cancel: () => discard(),
    }
    current.current = run
    config.active.current = run.cancel
    setNotice('')
    setPhase('requesting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (current.current !== run) {
        stopTracks(stream)
        return
      }
      run.stream = stream
      run.recordedType = mimeTypes.find((type) => MediaRecorder.isTypeSupported?.(type))
      run.recorder = run.recordedType
        ? new MediaRecorder(stream, { mimeType: run.recordedType })
        : new MediaRecorder(stream)
      run.recorder.ondataavailable = (event) => {
        if (current.current === run && event.data.size) {
          run.chunks.push(event.data)
        }
      }
      run.recorder.onstop = () => insertRecording(run)
      run.recorder.onerror = () => {
        if (current.current !== run) {
          return
        }
        discard()
        setNotice(t('dictation.the-recording-has-been-interrupted-please-try'))
      }
      run.recorder.start()
      run.timer = setTimeout(stop, config.maxSeconds * 1000)
      setPhase('recording')
    } catch (error) {
      if (current.current !== run) {
        return
      }
      discard()
      setNotice(
        error.name === 'NotAllowedError'
          ? t('dictation.please-allow-workpane-to-use-the-microphone')
          : t('dictation.can-t-start-the-recording-please-check'),
      )
    }
  }
  function stop() {
    const run = current.current
    if (run?.recorder?.state !== 'recording') {
      return
    }
    setPhase('transcribing')
    clearTimeout(run.timer)
    run.recorder.stop()
  }

  function cancelRecording() {
    const run = current.current
    if (run) {
      restoreCaret.current = [run.start, run.end]
    }
    discard()
  }

  return (
    <div className={'dictation-field' + (multiline ? ' multiline' : '')}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="dictation-row">
        <Input
          {...attributes}
          id={id}
          ref={bind}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          readOnly={readOnly || busy}
          onChange={(event) => onValueChange(event.target.value)}
        />
        {config && (
          <div className="dictation-controls">
            {phase === 'idle' ? (
              <button
                type="button"
                className="button icon-button"
                aria-label={t('dictation.start-voice-input')}
                title={t('dictation.start-voice-input')}
                onPointerDown={() => {
                  gestureRange.current = selection()
                }}
                disabled={disabled || readOnly}
                onClick={start}
              >
                <Mic size={17} aria-hidden="true" />
              </button>
            ) : (
              <>
                {phase === 'recording' ? (
                  <button
                    type="button"
                    className="button icon-button dictation-recording"
                    aria-label={t('dictation.stop-recording-and-transcrib')}
                    title={t('dictation.stop-recording-and-transcrib')}
                    onClick={stop}
                  >
                    <Square size={16} aria-hidden="true" />
                  </button>
                ) : (
                  <span
                    role="status"
                    className="dictation-wait"
                    title={
                      phase === 'requesting'
                        ? t('dictation.turning-on-the-microphone')
                        : t('dictation.transliterating')
                    }
                  >
                    <LoaderCircle size={16} aria-hidden="true" />
                    <span className="visually-hidden">
                      {phase === 'requesting'
                        ? t('dictation.turning-on-the-microphone')
                        : t('dictation.transliterating')}
                    </span>
                  </span>
                )}
                <button
                  type="button"
                  className="button icon-button"
                  aria-label={t('dictation.cancel-speech-input')}
                  title={t('dictation.cancel-speech-input')}
                  onClick={cancelRecording}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {notice && (
        <p className="dictation-notice" role="status">
          {notice}
        </p>
      )}
    </div>
  )
}
