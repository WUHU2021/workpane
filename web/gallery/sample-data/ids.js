export function demoIds(locale) {
  const prefix = locale === 'zh-CN' ? 'f8912500-97b1-4bc2-b145-' : 'f8912500-97b1-4bc2-b144-'
  const id = (number) => prefix + number.toString(16).padStart(12, '0')
  return {
    id,
    spaces: { tutorial: id(1) },
    pages: { transformer: id(11), tutorial: id(12), comparison: id(14), railPdf: id(26) },
    taskIds: { reading: id(44) },
  }
}
