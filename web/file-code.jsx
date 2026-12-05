import { t } from './i18n.js'
import React, { useEffect, useRef } from 'react'
import hljs from 'highlight.js/lib/common'
import 'highlight.js/styles/github.css'

const languages = {
  js: 'javascript',
  cjs: 'javascript',
  mjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  html: 'xml',
  htm: 'xml',
  xhtml: 'xml',
  svg: 'xml',
  xml: 'xml',
  py: 'python',
  md: 'markdown',
  markdown: 'markdown',
  mdown: 'markdown',
  mdx: 'markdown',
  sh: 'bash',
  yml: 'yaml',
  rs: 'rust',
  rb: 'ruby',
  kt: 'kotlin',
  cs: 'csharp',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  conf: 'ini',
  env: 'ini',
  example: 'ini',
}
export function FileCode({ name, text, wrap }) {
  const ext = name.split('.').at(-1).toLowerCase()
  const language = languages[ext] ?? ext
  let value = null
  if (text.length <= 200_000 && hljs.getLanguage(language)) {
    value = hljs.highlight(text, { language, ignoreIllegals: true }).value
  }
  return (
    <pre
      className={wrap ? 'file-code wrapped' : 'file-code'}
      tabIndex={0}
      aria-label={t('file-code.file-source')}
    >
      {value === null ? (
        <code>{text}</code>
      ) : (
        <code className="hljs" dangerouslySetInnerHTML={{ __html: value }} />
      )}
    </pre>
  )
}

export function FileMarkdown({ markup, wrap }) {
  const content = useRef(null)
  useEffect(() => {
    for (const code of content.current.querySelectorAll('pre code[class]')) {
      const language = [...code.classList].find((name) => name.startsWith('language-'))?.slice(9)
      if (language && hljs.getLanguage(language) && code.textContent.length <= 200_000) {
        hljs.highlightElement(code)
      }
    }
  }, [markup])
  return (
    <article
      className={wrap ? 'document live-markdown wrapped' : 'document live-markdown'}
      ref={content}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  )
}
