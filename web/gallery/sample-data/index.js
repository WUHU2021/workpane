import { quoteComparisonArtifact } from '../../../src/experience/author-patterns.js'
import { demoIds } from './ids.js'
import { demoCopy } from './localize.js'
import { transformerExample } from './transformer.js'

const timestamp = '2026-10-14T16:00:00.000Z'
const itinerary = {
  'en-US': new URL('../media/rail-itinerary.pdf', import.meta.url).href,
  'zh-CN': new URL('../media/rail-itinerary-zh.pdf', import.meta.url).href,
}

const readingNotes = {
  'en-US':
    '<h1>Transformer reading notes</h1><p>Put this note beside the model in split view.</p><h2>Trace the path</h2><ol><li>Source tokens enter the encoder.</li><li>Cross-attention connects the decoder to the encoder output.</li><li>Each new token uses the sequence already generated.</li></ol><h2>Try a change</h2><p>Increase the number of encoder layers and compare the total layer count and parameter estimate.</p>',
  'zh-CN':
    '<h1>Transformer 阅读笔记</h1><p>在分屏中把笔记放到模型图解旁边。</p><h2>沿着信息流读图</h2><ol><li>输入词元进入编码器。</li><li>解码器通过交叉注意力读取编码器输出。</li><li>生成下一个词元时，模型使用已经生成的序列。</li></ol><h2>动手改一项</h2><p>增加编码器层数，观察总层数和预估参数量的变化。</p>',
}

function content(workspaceId, id, fields) {
  return {
    id,
    workspaceId,
    revisionId: id,
    currentRevision: id,
    link: '/w/' + workspaceId + '?content=' + id,
    createdAt: timestamp,
    updatedAt: timestamp,
    publishedAt: timestamp,
    status: 'active',
    folderId: null,
    ...fields,
  }
}

function comparison(locale) {
  const example = quoteComparisonArtifact(locale)
  for (const field of example.stateSchema.fields) {
    field.scope = 'view'
  }
  return example
}

function documents(ids, locale, copy) {
  const { id, pages, spaces } = ids
  const experience = (pageId, source) =>
    content(spaces.tutorial, pageId, {
      title: source.metadata.title,
      kind: 'experience',
      source: 'experience',
      experience: source,
      entry: 'experience.json',
    })
  return [
    experience(pages.transformer, transformerExample(locale)),
    experience(pages.comparison, comparison(locale)),
    content(spaces.tutorial, pages.tutorial, {
      title: copy('Transformer reading notes'),
      kind: 'markdown',
      source: 'markdown',
      entry: 'notes.md',
      folderId: id(63),
      markup: readingNotes[locale] ?? readingNotes['en-US'],
    }),
  ]
}

function tutorialNotice(id, workspaceId, now, copy) {
  return {
    id,
    workspaceId,
    level: 'information',
    title: copy('Tutorial materials added'),
    body: copy('The reading notes and two interactive examples are ready.'),
    scheduledAt: now,
    createdAt: now,
    attempts: [],
    deliveryLog: [],
  }
}

function activity({ id, spaces, taskIds }, now, copy) {
  const upcoming = now + 2 * 3600000
  return {
    tasks: [
      {
        id: taskIds.reading,
        workspaceId: spaces.tutorial,
        version: 1,
        priority: 'normal',
        state: 'open',
        references: [],
        commentCount: 0,
        reminderCount: 1,
        createdAt: now,
        updatedAt: now,
        title: copy('Trace the cross-attention connection'),
        description: copy('In split view, compare the reading notes with the interaction.'),
      },
    ],
    plans: [
      {
        id: id(51),
        workspaceId: spaces.tutorial,
        taskId: taskIds.reading,
        version: 1,
        state: 'active',
        runState: 'scheduled',
        scheduledAt: upcoming,
        expiresAt: upcoming + 3600000,
        schedule: {
          title: copy('Review the Transformer notes'),
          level: 'normal',
          when: { local: new Date(upcoming).toISOString().slice(0, 16), zone: 'UTC' },
        },
      },
    ],
    notices: [tutorialNotice(id(55), spaces.tutorial, now, copy)],
  }
}

export function createDemoData(locale, now = Date.now()) {
  const ids = demoIds(locale)
  const copy = demoCopy(locale)
  const { id, spaces, pages } = ids
  const filename = copy('Calgary–Banff itinerary.pdf')
  return {
    workspaces: [
      {
        id: spaces.tutorial,
        title: copy('Tutorial'),
        icon: { kind: 'preset', value: 'book' },
        summary: copy(
          'Learn how a Transformer works and explore Workpane with files and split view.',
        ),
        homeContentId: pages.transformer,
        tags: [],
        status: 'active',
        folders: [
          { id: id(63), parentId: null, name: copy('Learning materials'), createdAt: timestamp },
        ],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    contents: documents(ids, locale, copy),
    fileRoot: copy('Demo files'),
    fileEntries: {
      [filename]: {
        kind: 'pdf',
        name: filename,
        raw: itinerary[locale] ?? itinerary['en-US'],
        stamp: 'sample',
        size: locale === 'zh-CN' ? 135198 : 34928,
        modifiedAt: timestamp,
      },
    },
    ...activity(ids, now, copy),
  }
}
