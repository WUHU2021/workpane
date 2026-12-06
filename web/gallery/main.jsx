import { appHref, setDemoRequest } from '../browser-runtime.js'
import { locale, t } from '../i18n.js'
import { createDemoRequest } from './demo-api.js'
import { demoIds } from './sample-data/ids.js'
import './gallery.css'

const example = new URLSearchParams(location.search).get('example')
const { pages, spaces } = demoIds(locale)
const links = { transformer: pages.transformer, 'quote-comparison': pages.comparison }
if (!location.hash && Object.hasOwn(links, example)) {
  history.replaceState(null, '', appHref('/w/' + spaces.tutorial + '?content=' + links[example]))
}

setDemoRequest(createDemoRequest(locale))
document.title = t('gallery.title')

await import('../main.jsx')
