import { artifact, choice, navigate } from '../artifact.js'
import { mast, planningBrief, q, scene, steps } from './primitives.js'
import { journeys, travelDeadlines } from './travel-data.js'

const cycleStart = Date.UTC(2027, 11, 1)
const cycleEnd = Date.UTC(2028, 3, 10)
const position = (date) => 96 + (225 * (Date.parse(date) - cycleStart)) / (cycleEnd - cycleStart)
const groups = ['all', 'snow', 'international']

function timeline(trips, selected, { pick }) {
  const bottom = 33 + trips.length * 41
  const months = ['DEC', 'JAN', 'FEB', 'MAR', 'APR'].map((label, index) => {
    const x = position(new Date(Date.UTC(2027, 11 + index, 1)).toISOString())
    const month = pick(label, ['12 月', '1 月', '2 月', '3 月', '4 月'][index])
    return `SvgText(${q(month)},${x},19,8,"#b8cbd5"),Line(${x},24,${x},${bottom},"#405769",0.6)`
  })
  const rows = trips.map(({ key, group, name, start, end }, index) => {
    const y = index * 41 + 41
    const x = position(start)
    const width = position(end) - x
    const color = group === 'snow' ? '#8bcedd' : '#dfbd83'
    return `Rect(6,${y - 13},328,29,${selected}==${q(key)}?"#334f63":"#192f41"),SvgText(${q(pick(...name))},12,${y + 4},10,"#f0f7fb"),Rect(${x},${y - 4},${width},10,${q(color)},null,0,1,3)`
  })
  return `Svg([Rect(0,0,340,${bottom + 6},"#192f41"),${[...months, ...rows].join(',')}],"0 0 340 ${bottom + 6}",${q(pick('Selected trips across the travel season', '按时间显示当前筛选的行程'))},"100%")`
}

function tripControls(copy) {
  const entries = groups.map((group) =>
    journeys.filter((trip) => group === 'all' || trip.group === group),
  )
  const choices = entries.map((trips) =>
    trips.map(({ key, name }) => ({ value: key, label: copy.pick(...name) })),
  )
  const selected = ['$tripAll', '$tripSnow', '$tripInternational']
  return `
filter = SegmentedControl($group,${q(groups.map((value, index) => ({ value, label: [copy.pick('All trips', '全部行程'), copy.pick('Ski trips', '滑雪'), copy.pick('International', '国际行程')][index] })))},true)
chart = $group=="snow"?${timeline(entries[1], selected[1], copy)}:$group=="international"?${timeline(entries[2], selected[2], copy)}:${timeline(entries[0], selected[0], copy)}
picker = $group=="snow"?SegmentedControl($tripSnow,${q(choices[1])},true):$group=="international"?SegmentedControl($tripInternational,${q(choices[2])},true):Select($tripAll,${q(choices[0])},${copy.q('Choose trip', '选择行程')})
selected = $group=="snow"?$tripSnow:$group=="international"?$tripInternational:$tripAll
detail = ${journeys
    .slice(0, -1)
    .map(({ key }) => `selected==${q(key)}?detail_${key}:`)
    .join('')}detail_korea
`
}

function tripRows({ pick }) {
  return journeys
    .map(
      ({ key, name, dates, status, next, note }) => `
detail_${key} = Card([Row([Title(${q(pick(...name))},"md"),Spacer(),Caption(${q(pick(...dates))})],"paired"),Badge(${q(pick(...status))},"info"),Divider(),Title(${q(pick(...next))},"sm"),Text(${q(pick(...note))},"sm"),HostAction(${q(key)},${q(pick('Open full plan', '查看完整行程'))})],"outline",2,2)
ready_${key} = Pressable([Col([Row([Title(${q(pick(...name))},"sm"),Spacer(),Caption(${q(pick(...dates))}),Icon("chevron-right","sm")],"paired"),Caption(${q(pick(...status))}),Text(${q(pick(...next))},"sm")],"paired")],Action([@Dispatch(${q(key)})]),false,2)`,
    )
    .join('\n')
}

function overviewProgram(locale) {
  const copy = scene(locale)
  const { pick, q: t } = copy
  const deadlines = travelDeadlines.map(
    ([date, en, zh, detailEn, detailZh, tone]) =>
      `Row([Box([Title(${q(date)},"md")],"col",0,0,null,null,false,"56px"),Col([Text(${t(en, zh)},"sm",null,"semibold"),Badge(${t(detailEn, detailZh)},${q(tone)})],"paired")],"compact","center")`,
  )
  return `
root = Col([hero,focus,season,dates,readiness,history,archive], "section")
hero = Col([${mast(pick('Winter and spring trips', '冬春旅行总览'), pick('TRAVEL SEASON · 2027–28', '旅行季 · 2027–28'), pick('Calgary and Vancouver departures', '从卡尔加里和温哥华出发'))},Grid([Col([Caption(${t('Scheduled trips', '已规划行程')}),Title("5","xl")],"paired"),Col([Caption(${t('Ski trips', '滑雪行程')}),Title("3","xl")],"paired"),Col([Caption(${t('Pending return', '返程待定')}),Title("1","xl")],"paired")],3,75,"compact")],"compact")
focus = Card([Badge(${t('Next decision', '下一项决定')},"warning"),Title(${t('Settle the Banff stay and shuttle', '落实班夫住宿和滑雪接驳')},"lg"),Caption(${t('Dec 30 – Jan 3 · rail seats booked', '12/30–1/3 · 车票已订')}),${steps([pick('Seats', '出票'), pick('Stay', '住宿'), pick('Shuttle', '接驳'), pick('Depart', '出发')], 1)},Grid([Col([Caption(${t('Banff lodge quote', '班夫旅馆报价')}),Title("C$536","lg"),Caption(${t('Four nights · unbooked', '四晚 · 尚未预订')})],"paired"),Col([Caption(${t('Canmore backup', '坎莫尔备选')}),Title("C$764","lg"),Caption(${t('Hold until Dec 26', '保留至 12/26')})],"paired")],2,100,"compact"),HostAction("banff",${t('Open New Year plan', '打开跨年计划')})],"outline",2,2)
season = Col([Title(${t('Season timeline', '行程时间轴')},"lg"),Caption(${t('Filter the season, then select a trip to see what is next.', '先按类型筛选，再选一个行程查看下一步。')}),filter,chart,picker,detail],"compact")
dates = Col([Title(${t('Upcoming deadlines', '近期截止')},"lg"),Caption(${t('A planned charge and a confirmed cutoff mean different things.', '计划扣款和已确认的退订截止分别标记。')}),${deadlines.join(',Divider(),')}],"compact")
readiness = Col([Title(${t('Travel readiness', '行程准备进度')},"lg"),${journeys.map(({ key }) => 'ready_' + key).join(',Divider(),')}],"compact")
history = Col([Title(${t('Cancelled or on hold', '已取消或暂缓')},"md"),FactRow(${t('Fernie holiday', '弗尼假期')},${t('Refund issued', '房费退款已发放')},${t('Bank deposit pending', '银行到账待核')},"time"),HostAction("refund",${t('Open refund tracker', '查看退款进度')}),FactRow(${t('Sun Peaks', '太阳峰')},${t('On hold', '暂缓')},${t('No booking or pass purchase', '未预订、未买票')},"time"),HostAction("hold",${t('Open archived alternative', '查看暂缓方案')})],"compact")
archive = Col([Title(${t('Documents and evidence', '原件与证据')},"md"),HostAction("evidence",${t('Search the trip archive', '搜索旅行原件')})],"paired")
${tripControls(copy)}${tripRows(copy)}
`
}

export function travelOverview(ids, locale) {
  const { pick } = scene(locale)
  return artifact(pick('Winter and spring trips', '冬春旅行总览'), overviewProgram(locale), {
    fields: [
      choice('group', 'all', groups, pick('Trip filter', '行程筛选')),
      choice(
        'tripAll',
        'banff',
        journeys.map(({ key }) => key),
        pick('Selected trip', '选中的行程'),
      ),
      choice(
        'tripSnow',
        'banff',
        ['banff', 'golden', 'bigWhite'],
        pick('Selected ski trip', '选中的滑雪行程'),
      ),
      choice(
        'tripInternational',
        'rail',
        ['rail', 'korea'],
        pick('Selected international trip', '选中的国际行程'),
      ),
    ],
    actions: [...journeys.map(({ key }) => key), 'refund', 'hold', 'evidence'].map((key) =>
      navigate(key, ids.pages[key]),
    ),
    brief: planningBrief(
      pick('Orient to the season and the first decision.', '了解整个旅行季和最先要做的决定。'),
      pick(
        'Lodging and shuttle availability can make or break the first trip.',
        '住宿和接驳是否可用会影响首趟行程。',
      ),
      pick('Season overview and the next booking decision.', '旅行季概览与下一项预订决定。'),
    ),
  })
}
