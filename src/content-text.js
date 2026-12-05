import sanitizeHtml from 'sanitize-html'
import Turndown from 'turndown'
import gfm from 'turndown-plugin-gfm'
import { Problem } from './store.js'

const maxCopyBytes = 2 * 1024 * 1024
const sourceChunkLength = 64_000
const readableKinds = new Set(['html', 'markdown', 'text', 'experience'])
const nonTextTags = [
  'head',
  'title',
  'style',
  'script',
  'template',
  'noscript',
  'iframe',
  'svg',
  'canvas',
  'textarea',
  'select',
  'button',
]
const converter = new Turndown({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
})
converter.use([gfm.tables, gfm.strikethrough, gfm.taskListItems])
// Markdown tables require a header. Preserve data in tables written with only td cells.
converter.addRule('plainTableHeader', {
  filter: (node) =>
    node.nodeName === 'TABLE' &&
    node.rows.length > 0 &&
    !Array.from(node.rows[0].cells).some((cell) => cell.nodeName === 'TH'),
  replacement(_content, node) {
    for (const cell of Array.from(node.rows[0].cells)) {
      const header = node.ownerDocument.createElement('th')
      while (cell.firstChild) {
        header.appendChild(cell.firstChild)
      }
      cell.parentNode.replaceChild(header, cell)
    }
    return '\n\n' + converter.turndown(node.outerHTML) + '\n\n'
  },
})

function htmlToMarkdown(source) {
  const safe = sanitizeHtml(source, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'del', 's', 'strike', 'img', 'input'],
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title'],
      ol: ['start'],
      code: ['class'],
      input: ['type', 'checked'],
    },
    nonTextTags,
    allowProtocolRelative: false,
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      img: (_tag, attribs) =>
        /^https?:\/\//i.test(attribs.src ?? '')
          ? { tagName: 'img', attribs }
          : { tagName: 'span', text: attribs.alt ?? '' },
    },
  })
  return converter.turndown(safe)
}

export function copyBody(store, content) {
  if (!readableKinds.has(content.kind)) {
    throw new Problem(415, '此内容没有可复制的正文')
  }
  const { bytes } = store.asset(content.revisionId, content.entry)
  if (bytes.length > maxCopyBytes) {
    throw new Problem(413, '正文超过 2 MiB，可在源码模式分段查看。')
  }
  const source = bytes.toString('utf8')
  const text = content.kind === 'html' ? htmlToMarkdown(source) : source
  if (!text.trim()) {
    throw new Problem(422, '此版本没有可复制的正文。动态生成内容可在预览中选择复制。')
  }
  return { text, format: ['text', 'experience'].includes(content.kind) ? 'text' : 'markdown' }
}

export function readSource(store, content, path, offset) {
  if (!readableKinds.has(content.kind)) {
    throw new Problem(415, '此内容没有文本源码')
  }
  const files = store.listTextAssets(content.revisionId)
  const file = files.find((item) => item.path === (path ?? content.entry))
  if (!file) {
    throw new Problem(404, '此版本不存在该源文件')
  }
  const { bytes } = store.asset(content.revisionId, file.path)
  const text = bytes.toString('utf8')
  let end = Math.min(offset + sourceChunkLength, text.length)
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) {
    end--
  }
  return {
    files,
    path: file.path,
    text: text.slice(offset, end),
    nextOffset: end < text.length ? end : null,
  }
}
