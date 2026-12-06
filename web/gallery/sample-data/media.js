const media = {
  'en-US': {
    itinerary: { url: new URL('../media/rail-itinerary.pdf', import.meta.url).href, size: 34928 },
    estimate: { url: new URL('../media/repair-estimate.pdf', import.meta.url).href, size: 34202 },
    handoff: { url: new URL('../media/move-in-checklist.pdf', import.meta.url).href, size: 38879 },
    route: { url: new URL('../media/rockies-route.png', import.meta.url).href, size: 36897 },
    clip: {
      url: new URL('../../../docs/showcase/media/g04-en.mp4', import.meta.url).href,
      size: 57713,
    },
  },
  'zh-CN': {
    itinerary: {
      url: new URL('../media/rail-itinerary-zh.pdf', import.meta.url).href,
      size: 135198,
    },
    estimate: {
      url: new URL('../media/repair-estimate-zh.pdf', import.meta.url).href,
      size: 156554,
    },
    handoff: {
      url: new URL('../media/move-in-checklist-zh.pdf', import.meta.url).href,
      size: 163664,
    },
    route: { url: new URL('../media/rockies-route-zh.png', import.meta.url).href, size: 35187 },
    clip: {
      url: new URL('../../../docs/showcase/media/g04-zh.mp4', import.meta.url).href,
      size: 58118,
    },
  },
}

export const demoMedia = (locale) => media[locale] ?? media['en-US']

const terminalNotes = {
  'en-US': {
    title: 'Terminal connection notes',
    note: 'Allow 15 minutes of spare time before departure.',
    steps: [
      'Collect bags beside the concourse.',
      'Follow signs to the north coach bay.',
      'Compare both coach windows in the itinerary.',
    ],
    raw: new URL('../media/terminal-notes.md', import.meta.url).href,
  },
  'zh-CN': {
    title: '航站楼接驳笔记',
    note: '在发车前至少留出 15 分钟余量。',
    steps: ['在航站楼大厅旁取行李。', '沿指示牌前往北侧巴士站。', '用行程单比较两个巴士班次。'],
    raw: new URL('../media/terminal-notes-zh.md', import.meta.url).href,
  },
}

export function connectionNotes(locale) {
  const { title, note, steps, raw } = terminalNotes[locale] ?? terminalNotes['en-US']
  const text = `# ${title}\n\n${note}\n\n${steps.map((step) => '- ' + step).join('\n')}\n`
  const markup = `<h1>${title}</h1><p>${note}</p><ul>${steps.map((step) => `<li>${step}</li>`).join('')}</ul>`
  return { name: `${title}.md`, raw, text, markup }
}
