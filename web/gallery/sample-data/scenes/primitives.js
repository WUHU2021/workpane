export function scene(locale) {
  const pick = (en, zh) => (locale === 'zh-CN' ? zh : en)
  return { pick, q: (en, zh) => JSON.stringify(pick(en, zh)) }
}

export const q = JSON.stringify

export function state(id, type, initial, meaning) {
  return {
    id,
    type,
    initial,
    scope: 'view',
    nullable: initial === null,
    meaning,
  }
}

export function numberState(id, initial, meaning, unit) {
  return { ...state(id, 'number', initial, meaning), nullable: true, unit }
}

export function result(id, inputs, source, properties) {
  return {
    id,
    inputs,
    source,
    output: {
      type: 'object',
      nullable: false,
      properties: Object.fromEntries(
        Object.entries(properties).map(([key, type]) => [key, { type, nullable: false }]),
      ),
    },
  }
}

const mastArt = {
  mountains:
    'Circle(283,27,11,"#c79860"),Path("M0 103 72 75 106 95 193 48 240 83 277 62 340 98 340 112 0 112Z","#244757"),Path("M180 61 193 48 207 62 196 57 190 63Z","#658b9b")',
  rail: 'Path("M164 104 Q203 84 257 82 H318 M208 105 Q248 93 281 97 H340","none","#507280",1.5),Circle(196,94,3,"#a8c7cb"),Circle(267,82,4,"#d0ac7c"),Circle(318,82,4,"#86bab7")',
  blossoms:
    'Path("M210 111 Q265 98 329 49 M262 93 Q293 88 326 91","none","#746677",1.5),Circle(309,63,5,"#bc879c"),Circle(326,56,4,"#dda2ab"),Circle(327,91,6,"#a86f8e"),Circle(290,86,4,"#bf91a8")',
  records:
    'Rect(250,69,62,32,"#305566",null,0,1,4),Rect(259,76,64,30,"#456b78",null,0,1,4),Line(270,86,303,86,"#a7c7cd",1),Line(270,94,315,94,"#a7c7cd",1)',
}

export function mast(title, label, date, visual = 'mountains') {
  return `Svg([Rect(0,0,340,112,"#142735",null,0,1,6),${mastArt[visual]},SvgText(${q(label)},12,22,9,"#9ed3da"),SvgText(${q(title)},12,54,23,"#fff","start","semibold"),SvgText(${q(date)},12,77,11,"#c6e2e8")],"0 0 340 112",${q(title)},"100%")`
}

export const backToSeason = ({ q: t }) =>
  `Button(${t('Back to season', '返回行程总览')},Action([@Dispatch("home")]),"ghost","primary","sm","arrow-left")`

export function steps(labels, current = 0) {
  const nodes = labels.map((label, index) => {
    const x = 35 + (270 * index) / (labels.length - 1)
    const futureTone = index === current ? '#ad712c' : '#526579'
    const tone = index < current ? '#368f79' : futureTone
    return `Circle(${x},26,13,${q(tone)}),SvgText(${q(index < current ? '✓' : String(index + 1))},${x},30,11,"#fff","middle"),SvgText(${q(label)},${x},56,10,null,"middle")`
  })
  return `Svg([Line(35,26,305,26,"#78929e",1),${nodes.join(',')}],"0 0 340 65",${q(labels.join(' → '))},"100%")`
}

export function route(stops, accent = '#87d1cf') {
  const nodes = stops.map((label, index) => {
    const x = 38 + (264 * index) / (stops.length - 1)
    return `Circle(${x},32,7,${q(accent)}),SvgText(${q(label)},${x},57,9,"#f4f8fa","middle")`
  })
  return `Svg([Rect(0,0,340,72,"#17303c"),Line(38,32,302,32,"#a1b7c3",1),${nodes.join(',')}],"0 0 340 72",${q(stops.join(' → '))},"100%")`
}

export function planningBrief(goal, consequence, firstScreen) {
  return { readerGoal: goal, consequence, firstScreen }
}
