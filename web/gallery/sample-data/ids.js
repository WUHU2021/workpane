const taskNumbers = {
  transfers: 41,
  rent: 42,
  keys: 43,
  reading: 44,
  goldenTerms: 45,
  goldenDrive: 46,
  snowCoverage: 47,
  europeRail: 48,
  koreaReturn: 49,
  fernieRefund: 65,
  windows: 66,
  water: 67,
  power: 68,
  smallRepair: 69,
  lease: 70,
  clean: 71,
  utilities: 72,
  move: 73,
  firstRent: 74,
}

export function demoIds(locale) {
  const prefix = locale === 'zh-CN' ? 'f8912500-97b1-4bc2-b145-' : 'f8912500-97b1-4bc2-b144-'
  const id = (number) => prefix + number.toString(16).padStart(12, '0')
  return {
    id,
    spaces: { tutorial: id(1), travel: id(2), rentals: id(3) },
    pages: {
      transformer: id(11),
      tutorial: id(12),
      tourClip: id(13),
      comparison: id(14),
      travel: id(21),
      banff: id(22),
      golden: id(23),
      bigWhite: id(24),
      evidence: id(25),
      railPdf: id(26),
      routeImage: id(27),
      rail: id(28),
      korea: id(29),
      refund: id(30),
      rentals: id(31),
      estimate: id(32),
      moveIn: id(33),
      hold: id(34),
    },
    taskIds: Object.fromEntries(
      Object.entries(taskNumbers).map(([key, number]) => [key, id(number)]),
    ),
  }
}
