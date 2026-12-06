import { LoadingPlaceholder } from './loading-feedback.jsx'
import { t } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl
function loadPdf(url) {
  return getDocument({
    url,
    withCredentials: true,
    isEvalSupported: false,
    disableFontFace: true,
    maxImageSize: 25_000_000,
    canvasMaxAreaInBytes: 40_000_000,
    cMapUrl: import.meta.env.BASE_URL + 'static/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: import.meta.env.BASE_URL + 'static/pdfjs/standard_fonts/',
    wasmUrl: import.meta.env.BASE_URL + 'static/pdfjs/wasm/',
    iccUrl: import.meta.env.BASE_URL + 'static/pdfjs/iccs/',
  })
}

export async function pdfThumbnail(url, signal) {
  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
  const loading = loadPdf(url)
  const stop = () => loading.destroy().catch(() => {})
  signal.addEventListener('abort', stop, { once: true })
  try {
    const pdf = await loading.promise
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const canvas = document.createElement('canvas')
    const scale = Math.min(1.5, 850 / base.width, 1050 / base.height)
    const viewport = page.getViewport({ scale })
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    await page.render({ canvas, viewport }).promise
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  } finally {
    signal.removeEventListener('abort', stop)
    await stop()
  }
}

export default function FilePdf({ url }) {
  const [pdf, setPdf] = useState(null)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [width, setWidth] = useState(0)
  const [error, setError] = useState('')
  const [drawing, setDrawing] = useState(true)
  const viewport = useRef(null)
  const canvas = useRef(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    let open = true
    setError('')
    setDrawing(true)
    const loading = loadPdf(url)
    loading.promise
      .then((result) => {
        if (open) {
          setPdf(result)
          setPage((previous) => Math.min(previous, result.numPages))
        }
      })
      .catch(() => {
        if (open) {
          setError(t('file-pdf.this-pdf-can-t-be-previewed-download'))
          setDrawing(false)
        }
      })
    return () => {
      open = false
      setPdf(null)
      loading.destroy().catch(() => {})
    }
  }, [url])
  useEffect(() => {
    if (!pdf || !width) {
      return
    }
    let open = true
    let task
    setDrawing(true)
    setError('')
    pdf
      .getPage(page)
      .then((value) => {
        if (!open) {
          return
        }
        const base = value.getViewport({ scale: 1 })
        const scale = Math.min(1.35, Math.max(0.1, (width - 24) / base.width)) * zoom
        const view = value.getViewport({ scale })
        const pixelRatio = Math.min(
          devicePixelRatio || 1,
          2,
          Math.sqrt(10_000_000 / (view.width * view.height)),
        )
        const element = canvas.current
        element.width = Math.floor(view.width * pixelRatio)
        element.height = Math.floor(view.height * pixelRatio)
        element.style.width = view.width + 'px'
        element.style.height = view.height + 'px'
        task = value.render({
          canvas: element,
          viewport: view,
          transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
        })
        return task.promise
      })
      .then(() => {
        if (open) {
          setDrawing(false)
          viewport.current.scrollTo(0, 0)
        }
      })
      .catch(() => {
        if (open) {
          setError(t('file-pdf.can-t-display-this-page'))
          setDrawing(false)
        }
      })
    return () => {
      open = false
      task?.cancel()
    }
  }, [pdf, page, width, zoom])
  return (
    <section className="file-pdf" aria-label={t('file-pdf.pdf-preview')}>
      <div className="pdf-toolbar">
        <button
          type="button"
          className="button icon-button"
          aria-label={t('file-pdf.previous-page')}
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={17} />
        </button>
        <span>{pdf ? page + ' / ' + pdf.numPages : '—'}</span>
        <button
          type="button"
          className="button icon-button"
          aria-label={t('file-pdf.next-page')}
          disabled={!pdf || page >= pdf.numPages}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={17} />
        </button>
        <button
          type="button"
          className="button icon-button"
          aria-label={t('file-pdf.zoom-out-pdf')}
          disabled={zoom <= 0.75}
          onClick={() => setZoom(zoom - 0.25)}
        >
          <Minus size={17} />
        </button>
        <button
          type="button"
          className="button icon-button"
          aria-label={t('file-pdf.zoom-in-on-pdf')}
          disabled={zoom >= 2.5}
          onClick={() => setZoom(zoom + 0.25)}
        >
          <Plus size={17} />
        </button>
      </div>
      <div className="pdf-scroll" ref={viewport}>
        {error && <p role="alert">{error}</p>}
        {drawing && !error && <LoadingPlaceholder label={t('assets.reading-pdf')} shape="pdf" />}
        <canvas
          ref={canvas}
          aria-label={t('file-pdf.pdf-article') + page + t('file-pdf.page')}
          hidden={drawing || Boolean(error)}
        />
      </div>
    </section>
  )
}
