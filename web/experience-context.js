import { t } from './i18n.js'
import { useCallback, useEffect, useRef, useState } from 'react'

// Host records have a separate lifetime from editable page State. A refresh must
// never reread/reset the latter, including while a page has unsaved drafts.
export function useExperienceContext({ api, reference, isolated, tasks, artifact }) {
  const key = JSON.stringify([
    reference.workspaceId,
    reference.contentId,
    reference.revisionId,
    artifact.sources,
    artifact.actions.filter((a) => a.type === 'task.complete'),
  ])
  const latest = useRef()
  latest.current = { api, reference, isolated, tasks, key }
  const sequence = useRef(0)
  const flight = useRef(null)
  const lastRead = useRef(0)
  const trailing = useRef(null)
  const [snapshot, setSnapshot] = useState(() => ({
    key,
    resources: [],
    tasks: isolated ? tasks : {},
    status: isolated ? 'ready' : 'loading',
    error: '',
  }))
  const refresh = useCallback(async (force = false) => {
    const request = latest.current
    if (request.isolated) {
      return { tasks: request.tasks, resources: [] }
    }
    if (!force && flight.current) {
      return flight.current
    }
    const delay = 3000 - (Date.now() - lastRead.current)
    if (!force && delay > 0) {
      if (!trailing.current) {
        trailing.current = setTimeout(() => {
          trailing.current = null
          void refresh()
        }, delay)
      }
      return null
    }
    clearTimeout(trailing.current)
    trailing.current = null
    const generation = ++sequence.current
    lastRead.current = Date.now()
    setSnapshot((previous) => ({ ...previous, key: request.key, status: 'loading', error: '' }))
    const pending = (async () => {
      try {
        const result = await request.api('/api/experience/context', request.reference)
        if (sequence.current === generation && latest.current.key === request.key) {
          setSnapshot({ ...result, key: request.key, status: 'ready', error: '' })
        }
        return result
      } catch (error) {
        if (sequence.current === generation && latest.current.key === request.key) {
          setSnapshot((previous) => ({
            ...previous,
            key: request.key,
            status: 'error',
            error: error.message || t('experience-components.job-reading-failed'),
          }))
        }
        return null
      } finally {
        if (sequence.current === generation) {
          flight.current = null
        }
      }
    })()
    flight.current = pending
    return pending
  }, [])
  const acceptTask = useCallback(
    (task) => {
      // Discard an older context response that began before this successful action.
      if (latest.current.key !== key) {
        return
      }
      sequence.current++
      flight.current = null
      setSnapshot((previous) => ({
        ...previous,
        tasks: { ...previous.tasks, [task.id]: task },
        status: 'ready',
        error: '',
      }))
    },
    [key],
  )
  useEffect(() => {
    sequence.current++
    flight.current = null
    lastRead.current = 0
    if (isolated) {
      setSnapshot({ key, resources: [], tasks, status: 'ready', error: '' })
    } else {
      setSnapshot({ key, resources: [], tasks: {}, status: 'loading', error: '' })
      void refresh(true)
    }
    return () => {
      sequence.current++
      flight.current = null
      clearTimeout(trailing.current)
      trailing.current = null
    }
  }, [key, isolated, isolated ? tasks : null, refresh])
  useEffect(() => {
    if (isolated) {
      return
    }
    const resume = () => {
      if (document.visibilityState === 'visible') {
        void refresh()
      }
    }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [isolated, refresh])
  const context =
    snapshot.key === key ? snapshot : { resources: [], tasks: {}, status: 'loading', error: '' }
  return { context, refresh, acceptTask }
}
