import { useEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { galleryMode } from './browser-runtime.js'
import { t } from './i18n.js'
import './loading-feedback.css'

export function RefreshButton() {
  const [refreshing, setRefreshing] = useState(false)
  const frame = useRef(null)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  function refresh() {
    if (frame.current !== null) {
      return
    }
    const page = location.href
    setRefreshing(true)
    // Allow the feedback to paint before the full document reload.
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => {
        if (location.href === page) {
          if (!galleryMode) {
            try {
              sessionStorage.setItem('workpane.refresh-pending', 'true')
            } catch {
              // The button has already provided feedback when storage is unavailable.
            }
          }
          location.reload()
        } else {
          frame.current = null
          setRefreshing(false)
        }
      })
    })
  }
  const idleLabel = galleryMode ? 'gallery.reset' : 'mobile-ui.refresh-page'
  const label = t(refreshing ? 'mobile-ui.refreshing' : idleLabel)
  return (
    <button
      type="button"
      className="core-nav-reload"
      aria-label={label}
      title={label}
      aria-disabled={refreshing || undefined}
      aria-busy={refreshing || undefined}
      onClick={refresh}
    >
      <RotateCw size={20} aria-hidden="true" />
    </button>
  )
}
