import { LoadingPlaceholder } from './loading-feedback.jsx'
import {
  appHref,
  appLocation,
  appRequest,
  readPreference,
  writePreference,
} from './browser-runtime.js'
import { localizeError, t, locale } from './i18n.js'
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Braces,
  ChevronRight,
  Clipboard,
  Download,
  FileCode2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image,
  Layers3,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  WrapText,
} from 'lucide-react'
import './file-browser.css'

const FilePdf = lazy(() => import('./file-pdf.jsx'))
const FileCode = lazy(() =>
  import('./file-code.jsx').then((module) => ({ default: module.FileCode })),
)
const FileMarkdown = lazy(() =>
  import('./file-code.jsx').then((module) => ({ default: module.FileMarkdown })),
)
const icons = {
  directory: Folder,
  code: Braces,
  html: FileCode2,
  markdown: FileText,
  pdf: FileText,
  image: Image,
  video: Film,
  audio: AudioLines,
  download: Download,
}
const labels = {
  directory: t('explorer.folder'),
  code: t('file-browser.text-code'),
  html: 'HTML',
  markdown: 'Markdown',
  pdf: 'PDF',
  image: t('file-browser.picture'),
  video: t('file-browser.video'),
  audio: t('file-browser.audio'),
  download: t('file-browser.file'),
}
const routePath = (parts, base = '/files') =>
  base + (parts.length ? '/' + parts.map(encodeURIComponent).join('/') : '')
function pathParts(path) {
  try {
    return path
      .replace(/^\/files\/?/, '')
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent)
  } catch {
    return []
  }
}
const fileSize = (size) =>
  size < 1024
    ? size + ' B'
    : size < 1024 ** 2
      ? Math.round(size / 1024) + ' KiB'
      : (size / 1024 ** 2).toFixed(1) + ' MiB'
const wrapPreference = 'workpane.file-browser.wrap'
const pending = <LoadingPlaceholder label={t('file-browser.opening')} />
async function fetchEntry(parts, signal, params = {}) {
  const response = await appRequest(
    routePath(parts, '/files/_entry') + '?' + new URLSearchParams(params),
    { signal },
  )
  const data = await response.json()
  if (!response.ok) {
    throw new Error(localizeError(data.error) ?? t('file-browser.could-not-open-file'))
  }
  return data
}

export default function FileBrowser() {
  const [pathname, setPathname] = useState(appLocation().pathname)
  const [roots, setRoots] = useState(null)
  const [entry, setEntry] = useState(null)
  const [siblings, setSiblings] = useState([])
  const [error, setError] = useState('')
  const [source, setSource] = useState(false)
  const [wrap, setWrap] = useState(() => {
    try {
      return readPreference(wrapPreference) !== 'off'
    } catch {
      return true
    }
  })
  const [sidebar, setSidebar] = useState(() => matchMedia('(min-width: 761px)').matches)
  const [reload, setReload] = useState(0)
  const [offset, setOffset] = useState(0)
  const [copied, setCopied] = useState(false)
  const [changed, setChanged] = useState(false)
  const copyDialog = useRef(null)
  const main = useRef(null)
  const parts = pathParts(pathname)
  const rootName = roots?.find((root) => root.id === parts[0])?.label ?? parts[0]
  const live = entry && !['video', 'audio'].includes(entry.kind)

  useEffect(() => {
    const update = () => {
      setPathname(appLocation().pathname)
      setEntry(null)
      setSiblings([])
      setOffset(0)
      setSource(false)
      setCopied(false)
    }
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    fetchEntry([], controller.signal)
      .then((data) => setRoots(data.roots))
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setError(error.message)
        }
      })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setChanged(false)
    if (parts.length) {
      fetchEntry(parts, controller.signal, { offset })
        .then((result) => {
          setEntry(result)
          if (result.kind !== 'directory') {
            fetchEntry(parts.slice(0, -1), controller.signal)
              .then((folder) => setSiblings(folder.entries))
              .catch(() => {})
          }
        })
        .catch((error) => {
          if (error.name !== 'AbortError') {
            setError(error.message)
            setEntry(null)
          }
        })
    } else {
      setEntry(null)
    }
    return () => controller.abort()
  }, [pathname, reload, offset])
  useEffect(() => {
    if (!parts.length || !entry) {
      return
    }
    let pending = false
    const controller = new AbortController()
    async function check() {
      if (pending || document.hidden) {
        return
      }
      pending = true
      try {
        const current = await fetchEntry(parts, controller.signal, { meta: 1 })
        if (!controller.signal.aborted && current.stamp !== entry.stamp) {
          if (live) {
            setReload((value) => value + 1)
          } else {
            setChanged(true)
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error.message)
        }
      } finally {
        pending = false
      }
    }
    const timer = setInterval(check, 3000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      controller.abort()
      document.removeEventListener('visibilitychange', check)
    }
  }, [pathname, entry?.stamp, live])

  function navigate(event, target) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    if (target === pathname) {
      return
    }
    history.pushState(null, '', appHref(target))
    setEntry(null)
    setSource(false)
    setCopied(false)
    setSiblings([])
    setOffset(0)
    setPathname(target)
    main.current?.scrollTo(0, 0)
    if (!matchMedia('(min-width: 761px)').matches) {
      setSidebar(false)
    }
  }
  const link = (target, content, attributes = {}) => (
    <a href={appHref(target)} onClick={(event) => navigate(event, target)} {...attributes}>
      {content}
    </a>
  )
  function row(item, target, active = false) {
    const Icon = icons[item.kind] || FileText
    return (
      <li key={item.name}>
        {link(
          target,
          <>
            <span className={'file-kind ' + item.kind}>
              <Icon size={17} />
            </span>
            <span className="file-list-name">{item.name}</span>
            <span className="file-type">{labels[item.kind]}</span>
            {item.kind === 'directory' && <ChevronRight className="file-chevron" size={15} />}
          </>,
          { className: 'file-list-row' + (active ? ' current' : ''), title: item.name },
        )}
      </li>
    )
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true)
    } catch {
      copyDialog.current.showModal()
    }
  }
  const parent = entry && entry.kind !== 'directory' ? parts.slice(0, -1) : parts
  const versionedRaw = entry?.raw ? entry.raw + '?v=' + encodeURIComponent(entry.stamp) : null
  const hasSource = entry && ['markdown', 'html'].includes(entry.kind)
  const showsCode =
    entry && (source || entry.kind === 'code' || (entry.kind === 'html' && !entry.preview))

  function toggleWrap() {
    const next = !wrap
    setWrap(next)
    try {
      writePreference(wrapPreference, next ? 'on' : 'off')
    } catch {
      /* Storage can be disabled. */
    }
  }

  return (
    <div className="file-browser">
      <header className="topbar file-topbar">
        <a href={appHref('/')} className="wordmark">
          <span className="logo">
            <Layers3 size={21} />
          </span>
          <strong>Workpane</strong>
        </a>
        <span className="separator" />
        {link(
          '/files',
          <>
            <FolderOpen size={17} />
            {t('file-browser.file-browser')}
          </>,
          { className: 'file-section-title' },
        )}
        <button
          type="button"
          className="button icon-button file-sidebar-toggle"
          aria-label={
            sidebar
              ? t('file-browser.hide-folder-navigator')
              : t('file-browser.show-folder-navigator')
          }
          onClick={() => setSidebar(!sidebar)}
        >
          {sidebar ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
      </header>
      <div className="file-structure">
        {sidebar && (
          <>
            <button
              type="button"
              className="file-backdrop"
              aria-label={t('file-browser.close-folder-navigation')}
              onClick={() => setSidebar(false)}
            />
            <aside className="file-sidebar">
              <h2>{t('file-browser.location')}</h2>
              {!roots && !error && (
                <LoadingPlaceholder label={t('file-browser.opening')} shape="list" />
              )}
              <ul>
                {roots?.map((root) =>
                  row(
                    { name: root.label, kind: 'directory' },
                    routePath([root.id]),
                    parts[0] === root.id,
                  ),
                )}
              </ul>
              {siblings.length > 0 && (
                <>
                  <h2>{t('file-browser.same-folder')}</h2>
                  <ul>
                    {siblings.map((item) =>
                      row(item, routePath([...parent, item.name]), item.name === parts.at(-1)),
                    )}
                  </ul>
                </>
              )}
            </aside>
          </>
        )}
        <main className="file-main" ref={main}>
          <nav className="file-breadcrumb" aria-label={t('file-browser.file-path')}>
            {link('/files', t('file-browser.file'))}
            {parts.map((part, index) => (
              <React.Fragment key={index}>
                <ChevronRight size={13} />
                {index < parts.length - 1 ? (
                  link(routePath(parts.slice(0, index + 1)), index === 0 ? rootName : part)
                ) : (
                  <span aria-current="page">{index === 0 ? rootName : part}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
          <div className="file-header">
            <div className="file-heading">
              <h1>
                {parts.length
                  ? parts.length === 1
                    ? rootName
                    : parts.at(-1)
                  : t('file-browser.file-browser')}
              </h1>
              {entry && (
                <p>
                  {labels[entry.kind]}
                  {entry.kind !== 'directory' && ' · ' + fileSize(entry.size)}
                  {entry.modified && ' · ' + new Date(entry.modified).toLocaleString(locale)}
                </p>
              )}
            </div>
            {parts.length > 0 && (
              <div className="file-actions">
                {hasSource && (
                  <button
                    type="button"
                    className="button file-action"
                    aria-pressed={source}
                    onClick={() => setSource(!source)}
                  >
                    <FileCode2 size={16} />
                    <span>{source ? t('file-browser.preview') : t('content-source.source')}</span>
                  </button>
                )}
                {(showsCode || entry?.kind === 'markdown') && (
                  <button
                    type="button"
                    className="button file-action"
                    aria-pressed={wrap}
                    onClick={toggleWrap}
                  >
                    <WrapText size={16} aria-hidden="true" />
                    <span>{t('content-source.automatic-line-break')}</span>
                  </button>
                )}
                <button
                  type="button"
                  className={'button file-action' + (changed ? ' file-changed' : '')}
                  onClick={() => setReload((value) => value + 1)}
                >
                  <RefreshCw size={16} />
                  <span>
                    {changed
                      ? t('file-browser.document-updated')
                      : t('experience-components.refresh')}
                  </span>
                </button>
                <button type="button" className="button file-action" onClick={copy}>
                  <Clipboard size={16} />
                  <span>{copied ? t('file-browser.copyed') : t('file-browser.copy-link')}</span>
                </button>
                {entry?.raw && (
                  <a className="button file-action" href={versionedRaw + '&download=1'} download>
                    <Download size={16} />
                    <span>{t('file-browser.download')}</span>
                  </a>
                )}
              </div>
            )}
          </div>
          {error ? (
            <div className="file-blank" role="alert">
              {error}
            </div>
          ) : !parts.length && !roots ? (
            pending
          ) : !parts.length ? (
            <section className="file-directory">
              <ul>
                {roots?.map((root) =>
                  row({ name: root.label, kind: 'directory' }, routePath([root.id])),
                )}
              </ul>
            </section>
          ) : !entry ? (
            pending
          ) : entry.kind === 'directory' ? (
            <section className="file-directory">
              {entry.entries.length ? (
                <ul>{entry.entries.map((item) => row(item, routePath([...parts, item.name])))}</ul>
              ) : (
                <div className="file-blank">
                  {t('file-browser.this-folder-does-not-have-a-browsing')}
                </div>
              )}
              {(offset > 0 || entry.next !== null) && (
                <div className="file-pagination">
                  <button
                    className="button"
                    type="button"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - 200))}
                  >
                    {t('file-browser.previous')}
                  </button>
                  <button
                    className="button"
                    type="button"
                    disabled={entry.next === null}
                    onClick={() => setOffset(entry.next)}
                  >
                    {t('file-browser.next-batch')}
                  </button>
                </div>
              )}
              {entry.limited && (
                <p className="file-limit">
                  {t('file-browser.this-directory-is-larger-and-the-list')}
                </p>
              )}
            </section>
          ) : (
            <section className="file-preview">
              {entry.limited && (
                <p className="file-limit">
                  {t('file-browser.this-file-is-larger-and-text-preview')}
                </p>
              )}
              <Suspense fallback={pending}>
                {showsCode ? (
                  <FileCode name={entry.name} text={entry.text} wrap={wrap} />
                ) : entry.kind === 'markdown' ? (
                  <FileMarkdown markup={entry.markup} wrap={wrap} />
                ) : entry.kind === 'html' ? (
                  <iframe
                    title={entry.name}
                    className="file-sandbox"
                    sandbox=""
                    src={entry.preview}
                  />
                ) : entry.kind === 'pdf' ? (
                  <FilePdf url={versionedRaw} />
                ) : entry.kind === 'image' ? (
                  <div className="file-media">
                    <img src={versionedRaw} alt={entry.name} />
                  </div>
                ) : entry.kind === 'video' ? (
                  <div className="file-media">
                    <video
                      src={versionedRaw}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={entry.name}
                    />
                  </div>
                ) : entry.kind === 'audio' ? (
                  <div className="file-media">
                    <audio src={versionedRaw} controls preload="metadata" aria-label={entry.name} />
                  </div>
                ) : (
                  <div className="file-blank">
                    {t('file-browser.this-format-allows-you-to-download-and')}
                  </div>
                )}
              </Suspense>
            </section>
          )}
        </main>
      </div>
      <dialog ref={copyDialog}>
        <h2>{t('file-browser.copy-file-link')}</h2>
        <input
          readOnly
          value={location.href}
          aria-label={t('file-browser.file-link')}
          onFocus={(event) => event.target.select()}
        />
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => copyDialog.current.close()}>
            {t('assets.close')}
          </button>
        </div>
      </dialog>
    </div>
  )
}
