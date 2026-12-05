import { useEffect, useState } from 'react'

export function usePaneWorkspace(id, refresh, api) {
  const [state, setState] = useState({})
  useEffect(() => {
    if (!id) {
      return
    }
    const controller = new AbortController()
    let snapshot
    let busy = false
    async function load() {
      if (busy || document.hidden) {
        return
      }
      busy = true
      try {
        const data = await api(
          '/api/workspaces/' + encodeURIComponent(id) + '?metadata=true',
          null,
          controller.signal,
        )
        if (controller.signal.aborted) {
          return
        }
        if (snapshot === data.updatedAt) {
          setState((old) => (old.error ? { ...old, error: undefined } : old))
          return
        }
        let offset = 0
        const content = []
        while (offset !== null) {
          const params = new URLSearchParams({
            workspaceId: id,
            includeArchived: true,
            includeTrash: true,
            limit: 200,
            offset,
          })
          const page = await api('/api/library?' + params, null, controller.signal)
          content.push(...page.content)
          offset = page.nextOffset
        }
        if (controller.signal.aborted) {
          return
        }
        snapshot = data.updatedAt
        setState({ id, data: { ...data, content } })
      } catch (error) {
        if (error.name !== 'AbortError' && !controller.signal.aborted) {
          setState((old) => ({ id, data: old.id === id ? old.data : null, error: error.message }))
        }
      } finally {
        busy = false
      }
    }
    load()
    const timer = setInterval(load, 7000)
    document.addEventListener('visibilitychange', load)
    window.addEventListener('online', load)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('online', load)
      controller.abort()
    }
  }, [id, refresh, api])
  return state.id === id ? state : {}
}
