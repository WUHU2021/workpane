import { artifact, choice, navigate, taskSource } from '../artifact.js'
import {
  backToSeason,
  mast,
  planningBrief,
  numberState,
  result,
  route,
  scene,
} from './primitives.js'

function fareModel({ q: t }) {
  return result(
    'fare',
    ['firstFare', 'secondFare', 'extraNight'],
    `({firstFare,secondFare,extraNight})=>{const ready=[firstFare,secondFare,extraNight].every(v=>v!==null&&Number.isFinite(v)&&v>=0&&v<=10000),first=ready?firstFare:0,second=ready?secondFare+extraNight:0,diff=Math.round(second*100)-Math.round(first*100),max=Math.max(1,first,second);return {ready,first:first.toFixed(2),second:second.toFixed(2),firstWidth:244*first/max,secondWidth:244*second/max,headline:!ready?${t('Fill all three amounts', '补齐三项金额')}:diff===0?${t('Same total cost', '总费用相同')}:(diff>0?${t('Saturday costs C$', '周六多花 ')}:${t('Saturday saves C$', '周六省下 ')})+(Math.abs(diff)/100).toFixed(2)}}`,
    {
      ready: 'boolean',
      first: 'string',
      second: 'string',
      firstWidth: 'number',
      secondWidth: 'number',
      headline: 'string',
    },
  )
}

function koreaProgram(locale) {
  const { pick, q: t } = scene(locale)
  return `
root = Col([back,hero,decision,calendar,compare,routeOptions,outbound,prep,task,archive],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Spring in Korea', '韩国春日赏花'), pick('SEOUL · JEONJU · BUSAN', '首尔 · 全州 · 釜山'), pick('Mar 28 – Apr 7 or 8, 2028', '2028/3/28–4/7 或 4/8'), 'blossoms')}
decision = Col([Row([Badge(${t('Outbound confirmed', '去程已确认')},"success"),Badge(${t('Return open', '返程待定')},"warning")],"paired"),Title(${t('Should we leave Busan on Friday or Saturday?', '周五还是周六从釜山返程？')},"lg"),Text(${t('The extra night buys a full afternoon. Compare total cost and connection time before choosing.', '多住一晚能换来一整个下午。决定前一起看总费用和转机时间。')},"sm")],"compact")
calendar = Grid([Col([Caption(${t('Friday · Apr 7', '周五 · 4/7')}),Title(${t('Come home earlier', '提前返程')},"sm"),Text(${t('Use the morning for the waterfront. No extra night.', '上午逛海边，不用多订一晚。')},"sm")],"paired"),Col([Caption(${t('Saturday · Apr 8', '周六 · 4/8')}),Title(${t('One more afternoon', '多一个下午')},"sm"),Text(${t('Add one night and compare the later airport bus.', '多住一晚，同时比较晚班机场巴士。')},"sm")],"paired")],2,117,"compact")
compare = Card([Title(${t('Compare the quotes side by side', '并排比较报价')},"md"),Grid([MoneyField($firstFare,${t('Friday airfare', '周五票价')},"CAD"),MoneyField($secondFare,${t('Saturday airfare', '周六票价')},"CAD"),MoneyField($extraNight,${t('Extra night', '多一晚费用')},"CAD")],2,116,"compact"),Title($derived_fare.headline,"md"),Svg([Rect(0,0,340,83,"#213645"),Rect(74,20,$derived_fare.firstWidth,13,"#80bdcf"),Rect(74,52,$derived_fare.secondWidth,13,"#bd9fcf"),SvgText(${t('Friday', '周五')},10,30,11,"#fff"),SvgText(${t('Saturday', '周六')},10,62,11,"#fff")],"0 0 340 83",${t('Friday and Saturday total cost', '周五与周六总费用')},"100%"),Caption($derived_fare.ready?("C$"+$derived_fare.first+"  /  C$"+$derived_fare.second):${t('Use zero only when the extra cost is confirmed to be zero.', '确认无额外费用时才填零。')})],"outline",2,2)
routeOptions = Col([Title(${t('Explore the connection airports', '查看可选转机机场')},"md"),SegmentedControl($route,[{value:"tokyo",label:${t('Tokyo', '东京')}},{value:"taipei",label:${t('Taipei', '台北')}},{value:"seoul",label:${t('Seoul', '首尔')}}],true),$route=="tokyo"?${route(['PUS', 'NRT', 'YVR'])}:$route=="taipei"?${route(['PUS', 'TPE', 'YVR'])}:${route(['PUS', 'ICN', 'YVR'])},FactRow(${t('Connection to verify', '需核转机条件')},$route=="tokyo"?${t('2h 20m', '2 小时 20 分')}:$route=="taipei"?${t('3h 05m', '3 小时 05 分')}:${t('2h 55m', '2 小时 55 分')},${t('Illustrative schedules only', '仅为示例班表')},"time"),Disclosure(${t('What changes by routing', '路线之间的差别')},${t('Baggage · overnight risk · terminal', '行李、过夜风险和航站楼')},[Text(${t('Tokyo requires a terminal check. Taipei has a longer layover. Seoul needs a through-ticket check.', '东京先核对航站楼，台北等候更长，首尔先查能否联程出票。')})])],"compact")
outbound = Col([Title(${t('Booked outbound and planned ground legs', '去程和已规划的地面交通')},"md"),${route([pick('Vancouver', '温哥华'), pick('Seoul', '首尔'), pick('Jeonju', '全州'), pick('Busan', '釜山')])},FactRow(${t('Outbound flight', '去程机票')},"03/28",${t('Booked · cancel terms in archive', '已订 · 退订条款见原件')},"date")],"compact")
prep = Disclosure(${t('Blossoms and baggage', '赏花与行李')},${t('Weather-dependent stops and station transfers', '赏花点受天气影响，另需核车站转乘')},[FactRow(${t('Busan waterfront', '釜山海边')},${t('Saturday option', '周六方案')},${t('Keep if returning Apr 8', '4/8 返程才保留')},"date"),FactRow(${t('Extra baggage', '额外行李')},${t('Quote pending', '待报价')},${t('Confirm allowance before choosing route', '选路线前核行李额')},"info")])
task = TaskRef("return")
archive = HostAction("evidence",${t('Review ticket references', '查阅机票记录')})
`
}

export function koreaPlan(ids, locale) {
  const copy = scene(locale)
  const { pick } = copy
  return artifact(
    pick('Korea · Busan return decision', '韩国 · 釜山返程决定'),
    koreaProgram(locale),
    {
      fields: [
        numberState('firstFare', 680, pick('Friday ticket quote', '周五票价'), 'CAD'),
        numberState('secondFare', 604, pick('Saturday ticket quote', '周六票价'), 'CAD'),
        numberState('extraNight', 108, pick('Extra night cost', '多一晚费用'), 'CAD'),
        choice(
          'route',
          'tokyo',
          ['tokyo', 'taipei', 'seoul'],
          pick('Connection airport', '转机机场'),
        ),
      ],
      calculations: [fareModel(copy)],
      actions: [navigate('home', ids.pages.travel), navigate('evidence', ids.pages.evidence)],
      sources: [taskSource('return', ids.taskIds.koreaReturn)],
      brief: planningBrief(
        pick('Compare a return date and route.', '比较返程日期和转机路线。'),
        pick('The extra night can erase the airfare difference.', '多住一晚可能抵消较低票价。'),
        pick('Return decision and the two dates.', '返程决定和两个日期。'),
      ),
    },
  )
}
