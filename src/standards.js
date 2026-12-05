import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { version } from './about.js'
import { Problem } from './store.js'

const sourcePath = new URL('../docs/STANDARDS.md', import.meta.url)
const revisionId = z.string().regex(/^[a-f0-9]{64}$/)
export const guideInput = z
  .object({
    topic: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,39}$/)
      .optional(),
    revision: revisionId.optional(),
    knownVersion: revisionId.optional(),
    offset: z.number().int().min(0).max(200000).default(0),
    limit: z.number().int().min(1).max(8000).default(5000),
  })
  .strict()
const digest = (text) => createHash('sha256').update(text).digest('hex')
function catalog(text) {
  const markers = [...text.matchAll(/^<!-- topic: ([a-z][a-z0-9-]{0,39}) -->\r?\n## (.+)\r?$/gm)]
  const topics = new Map()
  for (const [index, entry] of markers.entries()) {
    const section = text.slice(entry.index + entry[0].length, markers[index + 1]?.index).trim()
    if (topics.has(entry[1]) || !section) {
      throw new Error('Invalid Standards topic')
    }
    topics.set(entry[1], { title: entry[2].trim(), text: section })
  }
  if (!topics.has('overview')) {
    throw new Error('Missing Standards bootstrap')
  }
  return { topics, revision: digest(text) }
}
export const readBootstrap = () =>
  catalog(readFileSync(sourcePath, 'utf8')).topics.get('overview').text

export function standardsService(directory, path = sourcePath) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const snapshot = (id) => join(directory, id + '.md')
  function archived(id) {
    try {
      const data = catalog(readFileSync(snapshot(id), 'utf8'))
      if (data.revision !== id) {
        throw new Error('Standards snapshot integrity mismatch')
      }
      return data
    } catch (error) {
      if (error.code === 'ENOENT') {
        return null
      }
      throw error
    }
  }
  return (raw) => {
    const { topic, revision, knownVersion, offset, limit } = guideInput.parse(raw)
    const source = readFileSync(path, 'utf8')
    const latest = catalog(source)
    if (!archived(latest.revision)) {
      const staged = join(directory, randomUUID() + '.tmp')
      writeFileSync(staged, source, { mode: 0o600, flag: 'wx' })
      renameSync(staged, snapshot(latest.revision))
    }
    const selected = revision && revision !== latest.revision ? archived(revision) : latest
    if (!selected) {
      throw new Problem(404, 'Standards revision not found.')
    }
    const metadata = {
      version,
      standardsVersion: selected.revision,
      revision: selected.revision,
      latestRevision: latest.revision,
    }
    if (topic && !selected.topics.has(topic)) {
      throw new Problem(404, 'Standards topic not found.')
    }
    if (knownVersion === selected.revision && !topic) {
      return { ...metadata, unchanged: true, changedTopics: [] }
    }
    if (topic) {
      const { title, text } = selected.topics.get(topic)
      if (offset < text.length && /[\udc00-\udfff]/u.test(text[offset])) {
        throw new Problem(400, 'Use the returned nextOffset.')
      }
      let end = Math.min(text.length, offset + limit)
      if (end < text.length && /[\udc00-\udfff]/u.test(text[end])) {
        end += end - 1 === offset ? 1 : -1
      }
      return {
        ...metadata,
        topic,
        title,
        guide: text.slice(offset, end),
        nextOffset: end < text.length ? end : null,
      }
    }
    const old = knownVersion && archived(knownVersion)
    const changedTopics = old
      ? [...new Set([...selected.topics.keys(), ...old.topics.keys()])].filter(
          (key) => JSON.stringify(selected.topics.get(key)) !== JSON.stringify(old.topics.get(key)),
        )
      : null
    return {
      ...metadata,
      topics: [...selected.topics.keys()],
      changedTopics,
      guide: selected.topics.get('overview').text,
    }
  }
}
