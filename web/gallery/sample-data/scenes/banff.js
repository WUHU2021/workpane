import { artifact, choice, navigate, openAsset, taskSource } from '../artifact.js'
import { backToSeason, mast, planningBrief, result, route, scene, steps } from './primitives.js'

function costModel() {
  return result(
    'cost',
    ['member', 'rate', 'ride', 'bags'],
    '({member,rate,ride,bags})=>{const hotel=rate==="flex"?(member==="member"?592:624):(member==="member"?536:568),shuttle={local:36,resort:78,car:182}[ride],bagsCost=bags==="extra"?64:0,seats=348,total=seats+hotel+shuttle+bagsCost;return {hotel,shuttle,bagsCost,total,saving:764-hotel,seatsWidth:312*seats/total,hotelWidth:312*hotel/total,shuttleWidth:312*(shuttle+bagsCost)/total}}',
    {
      hotel: 'number',
      shuttle: 'number',
      bagsCost: 'number',
      total: 'number',
      saving: 'number',
      seatsWidth: 'number',
      hotelWidth: 'number',
      shuttleWidth: 'number',
    },
  )
}

function banffProgram(locale) {
  const { pick, q: t } = scene(locale)
  return `
root = Col([back,hero,callout,journal,lodging,network,budget,mountain,dates,records,task],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Banff at New Year', '班夫跨年滑雪'), pick('CANADIAN ROCKIES · FOUR NIGHTS', '加拿大落基山 · 四晚'), pick('Dec 30, 2027 – Jan 3, 2028', '2027/12/30–2028/1/3'))}
callout = Col([Badge(${t('Rail seats confirmed', '车票已订')},"success"),Title(${t('Book a refundable stay near the ski shuttle', '住宿要可退，也要赶得上滑雪接驳')},"lg"),Text(${t('Keep the Canmore hold until the property confirms an early bag drop and the holiday shuttle is available.', '先保留坎莫尔预留房。班夫住宿需确认可提前寄存行李，且假日接驳可用。')},"sm")],"compact")
journal = Col([Title(${t('Trip at a glance', '行程安排')},"md"),${steps([pick('Arrive', '抵达'), pick('Sunshine', '阳光村'), pick('Lake Louise', '路易斯湖'), pick('Return', '返程')], 1)},Grid([FactRow(${t('Outbound coach', '去程巴士')},"13:20",${t('Calgary arrival', '卡尔加里抵达')},"time"),FactRow(${t('Return coach', '返程巴士')},"17:55",${t('Banff dispatch', '班夫发车')},"time")],2,110,"compact")],"compact")
lodging = Col([Title(${t('Lodging scenarios', '住宿方案')},"md"),SegmentedControl($member,[{value:"member",label:${t('Member', '会员')}},{value:"standard",label:${t('Public rate', '公开价')}}],true),RadioGroup($rate,[{value:"advance",label:${t('Advance quote', '提前报价')}},{value:"flex",label:${t('Flexible stay', '可退房价')}}],${t('Lodging terms', '住宿条款')}),Grid([Col([Caption(${t('Banff · four nights', '班夫 · 四晚')}),Title("C$"+$derived_cost.hotel,"xl")],"paired"),Col([Caption(${t('Canmore hold', '坎莫尔预留房')}),Title("C$764","xl")],"paired")],2,100,"compact"),Caption(${t('Difference versus the backup: C$', '比备选少花：加元 ')}+$derived_cost.saving),Disclosure(${t('Terms to check before booking', '预订前核对条款')},${t('Bag drop · refundable window · shuttle pickup', '寄存行李、可退时间、接驳站点')},[Text(${t('The advance rate and flexible rate must be checked against the same taxes. The Canmore hold is cancelable until Dec 26.', '提前价和可退价需按相同税费比较。坎莫尔可保留至 12/26。')})])],"compact")
network = Col([Title(${t('Getting to the mountain', '上山交通')},"md"),${route([pick('Calgary', '卡尔加里'), pick('Banff', '班夫'), pick('Sunshine', '阳光村'), pick('Lake Louise', '路易斯湖')])},SegmentedControl($ride,[{value:"local",label:${t('Local bus', '公交')}},{value:"resort",label:${t('Resort shuttle', '雪场接驳')}},{value:"car",label:${t('Rental car', '租车')}}],true),Text($ride=="local"?${t('One transfer on both mountain days. Check the holiday service calendar.', '两个滑雪日都要换一次车，先核假日班表。')}:$ride=="resort"?${t('Direct from central Banff. Reserve the second morning together with the first.', '班夫市中心直达；两个早班都要预约。')}:${t('Check snow tires and whether both resorts allow parking without a reservation.', '核对雪胎，并确认两个雪场是否需要预约车位。')},"sm"),FactRow(${t('Local transport', '当地交通')},"C$"+$derived_cost.shuttle,${t('Two mountain days', '两天滑雪')},"amount")],"compact")
budget = Card([Title(${t('Two-person budget', '两人费用试算')},"md"),RadioGroup($bags,[{value:"base",label:${t('Carry-on only', '仅随身行李')}},{value:"extra",label:${t('Add ski-bag estimate', '加雪具托运估算')}}],${t('Baggage', '行李')}),Title("C$"+$derived_cost.total,"2xl"),Svg([Rect(12,8,$derived_cost.seatsWidth,12,"#62acbc"),Rect(12+$derived_cost.seatsWidth,8,$derived_cost.hotelWidth,12,"#a98fcf"),Rect(12+$derived_cost.seatsWidth+$derived_cost.hotelWidth,8,$derived_cost.shuttleWidth,12,"#e3b872")],"0 0 340 28",${t('Cost mix: rail seats, lodging, transport and baggage', '费用组成：车票、住宿、接驳和行李')},"100%"),Caption(${t('Rail C$348 · lodging, transfer and bag selection update the total.', '车票 348 加元 · 住宿、接驳和行李选项会更新合计。')})],"outline",2,2)
mountain = Col([Title(${t('Conditions worth checking', '值得核对的雪况')},"md"),Grid([FactRow("Sunshine",${t('28 runs', '28 条开放道')},${t('Nov 26 snapshot', '11/26 快照')},"check"),FactRow("Lake Louise",${t('36 runs', '36 条开放道')},${t('Nov 26 snapshot', '11/26 快照')},"check")],2,110,"compact"),Text(${t('Both areas are examples. Recheck connecting blue runs and last return shuttle before choosing where to ski.', '均为示例雪况。选雪场前重新核对相连蓝道和末班回程接驳。')},"sm")],"compact")
dates = Col([Title(${t('Booking checkpoints', '预订检查点')},"md"),Timeline([{id:"hold",title:${t('Canmore backup can be released', '决定是否取消坎莫尔备选')},date:"2027-12-26",status:"pending",detail:${t('Keep until Banff is confirmed.', '班夫落实前继续保留。')}},{id:"depart",title:${t('Depart Calgary', '从卡尔加里出发')},date:"2027-12-30",status:"complete",detail:${t('Seats booked in the demo.', '示例中车票已订。')}}])],"compact")
records = Disclosure(${t('Tickets and assumptions', '车票与试算依据')},${t('Synthetic itinerary and two ski-area options', '模拟行程单和两个雪场选项')},[FactRow(${t('Rail booking', '车票记录')},"TR-2048",${t('Illustrative reference', '模拟编号')},"info"),HostAction("itinerary",${t('Open rail and shuttle itinerary PDF', '打开列车与接驳行程单 PDF')})])
task = TaskRef("shuttle")
`
}

export function newYearPlan(ids, locale) {
  const { pick } = scene(locale)
  return artifact(pick('Banff · New Year plan', '班夫 · 跨年计划'), banffProgram(locale), {
    fields: [
      choice('member', 'member', ['member', 'standard'], pick('Membership price', '会员价格')),
      choice('rate', 'advance', ['advance', 'flex'], pick('Lodging rate', '住宿报价')),
      choice('ride', 'local', ['local', 'resort', 'car'], pick('Local transport', '当地交通')),
      choice('bags', 'base', ['base', 'extra'], pick('Baggage estimate', '行李估算')),
    ],
    calculations: [costModel()],
    actions: [navigate('home', ids.pages.travel), openAsset('itinerary', ids.pages.railPdf)],
    assets: [ids.pages.railPdf],
    sources: [taskSource('shuttle', ids.taskIds.transfers)],
    brief: planningBrief(
      pick('Decide on lodging and local transport.', '决定住宿和当地交通。'),
      pick('The backup has a hold expiry.', '备选有保留期限。'),
      pick('Confirmed seats and the open booking decision.', '已出票和待选住宿。'),
    ),
  })
}
