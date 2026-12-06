import { useEffect, useState } from 'react'
import './loading-feedback.css'

export function LoadingPlaceholder({ label, shape = 'document', immediate = false }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (immediate) {
      return
    }
    const timer = setTimeout(() => setVisible(true), 200)
    return () => clearTimeout(timer)
  }, [immediate])
  const showing = immediate || visible
  return (
    <div className={'loading-placeholder loading-' + shape} data-visible={showing || undefined}>
      {showing && (
        <span role="status" className="loading-announcement">
          {label}
        </span>
      )}
      <div className="loading-shapes" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  )
}
