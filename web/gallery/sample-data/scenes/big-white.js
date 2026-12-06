import { artifact, choice, navigate, taskSource } from '../artifact.js'
import { backToSeason, mast, planningBrief, result, route, scene } from './primitives.js'

function shiftModel({ q: t }) {
  return result(
    'gate',
    ['shift'],
    `({shift})=>shift==="yes"?{title:${t('Compare refundable rooms and transport', '比较可退住宿和交通')},next:${t('Confirm late desk hours.', '先核夜间取车时间。')},tone:"info"}:shift==="no"?{title:${t('Check the flight change terms', '先核机票退改')},next:${t('Do not reserve a room yet.', '暂不订房。')},tone:"warning"}:{title:${t('First confirm shift coverage', '先落实换班')},next:${t('Keep the ticket unchanged while coverage is pending.', '换班未定前先保留机票。')},tone:"warning"}`,
    { title: 'string', next: 'string', tone: 'string' },
  )
}

function bigWhiteProgram(locale) {
  const { pick, q: t } = scene(locale)
  return `
root = Col([back,hero,gate,transport,wait,parking,records],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Big White ski trip', '大白山滑雪'), pick('KELOWNA · FEBRUARY', '基洛纳 · 二月'), pick('Feb 9–13, 2028', '2028/2/9–13'))}
gate = Card([Badge(${t('Scenario only', '仅情景试算')},$derived_gate.tone),Title($derived_gate.title,"lg"),Text($derived_gate.next,"sm"),SegmentedControl($shift,[{value:"pending",label:${t('Pending', '待确认')}},{value:"yes",label:${t('Covered', '能换班')}},{value:"no",label:${t('Unavailable', '不能换班')}}],true),Svg([Line(71,37,174,37,"#7d98a6",2),Line(174,37,269,20,"#7d98a6",2),Line(174,37,269,60,"#7d98a6",2),Rect(12,25,90,24,$shift=="pending"?"#a96930":"#26404d"),Rect(230,7,98,24,$shift=="yes"?"#347d70":"#26404d"),Rect(230,48,98,24,$shift=="no"?"#9a5e39":"#26404d"),SvgText(${t('Coverage', '换班')},57,41,11,"#fff","middle"),SvgText(${t('Book next', '再订房')},279,23,11,"#fff","middle"),SvgText(${t('Review ticket', '核机票')},279,64,11,"#fff","middle")],"0 0 340 82",${t('Coverage branches to booking or ticket review', '换班结果决定订房或核对机票')},"100%"),TaskRef("coverage")],"outline",2,2)
transport = Col([Title(${t('From the airport to the mountain', '从机场到雪场')},"md"),${route([pick('Kelowna airport', '基洛纳机场'), pick('Pickup', '取车／上车'), pick('Village', '雪场村')])},RadioGroup($ride,[{value:"rental",label:${t('Rental car', '租车')}},{value:"shuttle",label:${t('Shared shuttle', '拼车接驳')}}],${t('Transport option', '交通方案')}),FactRow(${t('Time after landing', '落地后用时')},$ride=="rental"?${t('55 min', '55 分钟')}:${t('105 min', '105 分钟')},$ride=="rental"?${t('If the counter is open', '需柜台营业')}:${t('Includes the scheduled wait', '含等候时间')},"time")],"compact")
wait = Col([Title(${t('Compare the connection windows', '比较接驳时间窗口')},"sm"),Svg([Rect(56,19,128,14,$ride=="rental"?"#398f7c":"#527587"),Rect(56,51,244,14,$ride=="shuttle"?"#398f7c":"#527587"),SvgText(${t('Car', '租车')},8,30,11,null),SvgText(${t('Bus', '巴士')},8,62,11,null),SvgText("55",189,30,10,null),SvgText("105",307,62,10,null)],"0 0 340 80",${t('Rental 55 minutes, shuttle 105 minutes', '租车 55 分钟，接驳 105 分钟')},"100%")],"paired")
parking = Col([Title(${t('Parking and pickup limits', '停车及取车限制')},"sm"),Grid([FactRow(${t('Village lot', '村内停车区')},"C$44",${t('Overnight allocation required', '需登记过夜车位')},"amount"),FactRow(${t('Shuttle seats', '接驳座位')},"C$72",${t('Round trip per person', '每人往返')},"amount")],2,100,"compact"),Disclosure(${t('Arrival timetable', '抵达班表')},${t('Late arrival · compare counter and last shuttle', '晚到，比较末班车和柜台')},[FactRow(${t('Flight arrival', '飞机抵达')},"20:38",${t('Kelowna local time', '基洛纳当地时间')},"time"),FactRow(${t('Last shuttle', '末班接驳')},"21:55",${t('Booking required', '需预约')},"time")])],"compact")
records = Disclosure(${t('Ticket terms and work coverage', '机票条款与换班')},${t('Ticket issued · room stays unbooked', '已出票，未订房')},[Text(${t('Confirm the colleague’s coverage and travel day before any paid reservation. If the swap fails, open the change preview to check credit and fees.', '付费预订前先和同事确认换班与出发日。如果换班失败，打开退改预览核对费用与抵用金。')})])
`
}

export function bigWhitePlan(ids, locale) {
  const copy = scene(locale)
  const { pick } = copy
  return artifact(
    pick('Big White · Work coverage and transfer', '大白山 · 换班与接驳'),
    bigWhiteProgram(locale),
    {
      fields: [
        choice('shift', 'pending', ['pending', 'yes', 'no'], pick('Coverage scenario', '换班情景')),
        choice('ride', 'rental', ['rental', 'shuttle'], pick('Transport option', '接驳方案')),
      ],
      calculations: [shiftModel(copy)],
      actions: [navigate('home', ids.pages.travel)],
      sources: [taskSource('coverage', ids.taskIds.snowCoverage)],
      brief: planningBrief(
        pick('Decide whether to reserve lodging.', '决定是否订房。'),
        pick('Coverage is a blocker.', '换班是前置条件。'),
        pick('Coverage decision and next action.', '换班状态与下一步。'),
      ),
    },
  )
}
