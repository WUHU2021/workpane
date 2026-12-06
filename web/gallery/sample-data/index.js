import { quoteComparisonArtifact } from '../../../src/experience/author-patterns.js'
import { demoIds } from './ids.js'
import { createDemoActivity } from './activity.js'
import { demoCopy } from './localize.js'
import { connectionNotes, demoMedia } from './media.js'
import { newYearPlan } from './scenes/banff.js'
import { bigWhitePlan } from './scenes/big-white.js'
import { goldenPlan } from './scenes/golden.js'
import { koreaPlan } from './scenes/korea.js'
import { propertyDesk } from './scenes/property-desk.js'
import { europeanRailPlan } from './scenes/rail.js'
import { travelOverview } from './scenes/travel-home.js'
import { holdPlan, refundPlan, travelArchive } from './scenes/travel-records.js'
import { transformerExample } from './transformer.js'

const createdAt = '2026-10-14T16:00:00.000Z'
function demoFolders({ id }, copy) {
  const folder = (number, name) => ({ id: id(number), name: copy(name), parentId: null, createdAt })
  return {
    travel: folder(61, 'Tickets and documents'),
    rentals: folder(62, 'Estimates and handoff'),
    tutorial: folder(63, 'Learning materials'),
  }
}

const workspaceRows = ({ spaces, pages }, folders) => [
  [
    spaces.tutorial,
    'Tutorial',
    'Learn how a Transformer works and explore Workpane with files and split view.',
    'book',
    pages.transformer,
    folders.tutorial,
  ],
  [
    spaces.travel,
    'Travel planning',
    'A five-trip season with booking decisions, route simulations, refunds and source documents.',
    'plane',
    pages.travel,
    folders.travel,
  ],
  [
    spaces.rentals,
    'Rental management',
    'Run two properties in one desk, from bank reconciliation and repairs to lease handoff.',
    'home',
    pages.rentals,
    folders.rentals,
  ],
]
const fileRows = [
  ['railPdf', 'travel', 'Calgary–Banff itinerary.pdf', 'pdf', 'itinerary'],
  ['routeImage', 'travel', 'Rockies transfer diagram.png', 'image', 'route'],
  ['estimate', 'rentals', 'Harbour View repair estimate.pdf', 'pdf', 'estimate'],
  ['moveIn', 'rentals', 'Maple Court handoff checklist.pdf', 'pdf', 'handoff'],
  ['tourClip', 'tutorial', 'Interactive comparisons.mp4', 'video', 'clip'],
]
const travelPages = [
  ['travel', travelOverview],
  ['banff', newYearPlan],
  ['golden', goldenPlan],
  ['bigWhite', bigWhitePlan],
  ['rail', europeanRailPlan],
  ['korea', koreaPlan],
  ['refund', refundPlan],
  ['hold', holdPlan],
  ['evidence', travelArchive],
]

function comparison(locale) {
  const example = quoteComparisonArtifact(locale)
  for (const field of example.stateSchema.fields) {
    field.scope = 'view'
  }
  return example
}

function experienceRows(ids, folders, locale) {
  const { spaces, pages } = ids
  return [
    experience([pages.transformer, spaces.tutorial, transformerExample(locale)]),
    experience([pages.comparison, spaces.tutorial, comparison(locale)]),
    ...travelPages.map(([key, createPage]) =>
      experience([
        pages[key],
        spaces.travel,
        createPage(ids, locale),
        key === 'evidence' ? folders.travel : null,
      ]),
    ),
    experience([pages.rentals, spaces.rentals, propertyDesk(ids, locale)]),
  ]
}

const readingNotes = {
  'en-US':
    '<h1>Transformer reading notes</h1><p>Put this note beside the model in split view.</p><h2>Trace the path</h2><ol><li>Source tokens enter the encoder.</li><li>Cross-attention connects the decoder to the encoder output.</li><li>Each new token uses the sequence already generated.</li></ol><h2>Try a change</h2><p>Increase the number of encoder layers and compare the total layer count and parameter estimate.</p>',
  'zh-CN':
    '<h1>Transformer 阅读笔记</h1><p>在分屏中把笔记放到模型图解旁边。</p><h2>沿着信息流读图</h2><ol><li>输入词元进入编码器。</li><li>解码器通过交叉注意力读取编码器输出。</li><li>生成下一个词元时，模型使用已经生成的序列。</li></ol><h2>动手改一项</h2><p>增加编码器层数，观察总层数和预估参数量的变化。</p>',
}

function workspaceRecord([id, title, summary, icon, homeContentId, directory], copy) {
  return {
    id,
    title: copy(title),
    summary: copy(summary),
    icon: { kind: 'preset', value: icon },
    homeContentId,
    folders: [{ ...directory }],
    tags: [],
    createdAt,
    updatedAt: createdAt,
    status: 'active',
  }
}

function content({ id, workspaceId, title, directory, ...fields }) {
  return {
    id,
    workspaceId,
    title,
    revisionId: id,
    currentRevision: id,
    link: '/w/' + workspaceId + '?content=' + id,
    createdAt,
    updatedAt: createdAt,
    publishedAt: createdAt,
    folderId: directory?.id ?? null,
    status: 'active',
    ...fields,
  }
}

function experience([id, workspaceId, source, directory]) {
  return content({
    id,
    workspaceId,
    title: source.metadata.title,
    directory,
    kind: 'experience',
    source: 'experience',
    experience: source,
    entry: 'experience.json',
  })
}

function asset({ id, workspaceId, filename, kind, url, size, directory }) {
  return content({
    id,
    workspaceId,
    title: filename,
    directory,
    kind,
    source: 'asset',
    preview: url,
    download: url,
    entry: filename,
    file: { filename, size },
  })
}

function demoAssets({ pages, spaces }, folders, media, copy) {
  return fileRows.map(([page, workspace, title, kind, file]) =>
    asset({
      id: pages[page],
      workspaceId: spaces[workspace],
      filename: copy(title),
      kind,
      directory: folders[workspace],
      ...media[file],
    }),
  )
}

export function createDemoData(locale, now = Date.now()) {
  const ids = demoIds(locale)
  const { spaces, pages } = ids
  const copy = demoCopy(locale)
  const folders = demoFolders(ids, copy)
  const workspaces = workspaceRows(ids, folders).map((row) => workspaceRecord(row, copy))
  const files = demoAssets(ids, folders, demoMedia(locale), copy)
  const tutorial = content({
    id: pages.tutorial,
    workspaceId: spaces.tutorial,
    title: copy('Transformer reading notes'),
    kind: 'markdown',
    source: 'markdown',
    entry: `${copy('Transformer reading notes')}.md`,
    markup: readingNotes[locale] ?? readingNotes['en-US'],
    directory: folders.tutorial,
  })
  const contents = [...experienceRows(ids, folders, locale), tutorial, ...files]
  return {
    workspaces,
    contents,
    fileRoot: copy('Demo files'),
    fileEntries: demoFiles(files, connectionNotes(locale)),
    ...createDemoActivity(ids, now, copy),
  }
}

function demoFiles(files, notes) {
  const entries = Object.fromEntries(
    files.map((file) => [
      file.title,
      {
        name: file.title,
        kind: file.kind,
        raw: file.preview,
        stamp: 'sample',
        size: file.file.size,
        modifiedAt: createdAt,
      },
    ]),
  )
  entries[notes.name] = {
    ...notes,
    kind: 'markdown',
    stamp: 'sample',
    size: new TextEncoder().encode(notes.text).length,
    modifiedAt: createdAt,
  }
  return entries
}
