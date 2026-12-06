import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, Layers3, RotateCcw } from 'lucide-react'
import { ExperienceDocument } from '../experience.jsx'
import { languages, locale, t } from '../i18n.js'
import { galleryExamples } from './examples.js'
import '../style.css'
import '../craft.css'
import './gallery.css'

const repository = 'https://github.com/ltxom/workpane'

function galleryLink(example, language) {
  return '?' + new URLSearchParams({ example, lang: language })
}

function selectExampleUrl(id) {
  const url = new URL(location.href)
  url.searchParams.set('example', id)
  history.replaceState(history.state, '', url)
}

function Gallery() {
  const requestedId = new URLSearchParams(location.search).get('example')
  const [example, setExample] = useState(
    () => galleryExamples.find((entry) => entry.id === requestedId) ?? galleryExamples[0],
  )
  const [resetCount, setResetCount] = useState(0)
  const nextLanguage = locale === 'zh-CN' ? 'en-US' : 'zh-CN'
  const install = locale === 'zh-CN' ? '/blob/main/README.zh-CN.md#本机运行' : '#start-locally'

  return (
    <>
      <header className="gallery-bar">
        <div className="gallery-bar-content">
          <span className="gallery-brand">
            <span className="gallery-logo">
              <Layers3 size={19} aria-hidden="true" />
            </span>
            Workpane
          </span>
          <div className="gallery-links">
            <a
              href={galleryLink(example.id, nextLanguage)}
              hrefLang={nextLanguage}
              lang={nextLanguage}
            >
              {languages[nextLanguage]}
            </a>
            <a href={repository + install}>
              {t('gallery.install')} <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>
      <main className="gallery-main">
        <header className="gallery-intro">
          <h1>{t('gallery.title')}</h1>
          <p>{t('gallery.reset-explanation')}</p>
        </header>
        <div className="gallery-toolbar">
          <nav aria-label={t('gallery.examples')}>
            {galleryExamples.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-pressed={example.id === entry.id}
                onClick={() => {
                  selectExampleUrl(entry.id)
                  setExample(entry)
                }}
              >
                {t(entry.title)}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="gallery-reset"
            onClick={() => setResetCount((previous) => previous + 1)}
          >
            <RotateCcw size={16} aria-hidden="true" />
            {t('gallery.reset')}
          </button>
        </div>
        <section className="gallery-example" aria-label={t(example.title)}>
          <p className="gallery-instruction">{t(example.instruction)}</p>
          <ExperienceDocument
            key={example.id + ':' + resetCount}
            artifact={example.artifact(locale)}
            preview
            showSave={false}
          />
        </section>
        <footer className="gallery-footer">
          <a href={repository}>GitHub</a>
          {import.meta.env.PROD && <a href="./licenses/NOTICES.txt">{t('gallery.licenses')}</a>}
        </footer>
      </main>
    </>
  )
}

document.title = t('gallery.title')
createRoot(document.getElementById('root')).render(<Gallery />)
