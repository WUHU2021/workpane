import { artifact, choice, navigate, taskSource } from '../artifact.js'
import { backToSeason, mast, planningBrief, route, scene, steps } from './primitives.js'

function goldenProgram(locale) {
  const { pick, q: t } = scene(locale)
  return `
root = Col([back,hero,refund,operations,arrival,hotels,budget,checklist,receipts],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Golden ski weekend', '戈尔登滑雪'), pick('KICKING HORSE · FOUR NIGHTS', '踢马雪场 · 四晚'), pick('Jan 20–24, 2028', '2028/1/20–24'))}
refund = Card([Title(${t('Verify the lodge’s refund cutoff', '核实雪场住宿全退截止')},"lg"),Svg([Rect(0,0,340,82,"#24333d"),Line(43,33,296,33,"#a3b8c5",1),Circle(43,33,6,"#8ccbbf"),Circle(164,33,6,"#efb772"),Circle(296,33,6,"#a3b8c5"),SvgText("12/12",43,23,12,"#fff","middle"),SvgText("12/14",164,23,12,"#fff","middle"),SvgText("12/18",296,23,12,"#fff","middle"),SvgText(${t('Check terms', '核对条款')},43,61,10,"#eaf2f6","middle"),SvgText(${t('Refund estimate', '推算全退期')},164,61,10,"#eaf2f6","middle"),SvgText(${t('Charge due', '计划扣款')},296,61,10,"#eaf2f6","middle")],"0 0 340 82",${t('Verification, estimated refund cutoff, and balance charge are separate events.', '核对日、推算的全退截止与尾款扣款是三项独立事件。')},"100%"),Grid([FactRow(${t('Deposit paid', '已付订金')},"C$210",${t('Demo receipt', '示例付款记录')},"amount"),FactRow(${t('Remaining balance', '尾款')},"C$728.40",${t('Scheduled for Dec 18', '计划 12/18 扣款')},"amount")],2,105,"compact"),Disclosure(${t('Why the cutoff is still estimated', '为什么截止仍是推算')},${t('Calendar date is available, exact local time is missing', '有日期，缺当地具体时间')},[Text(${t('Use the provider booking terms and confirm the time against the local cancellation preview. Keep the balance as a scheduled charge until it appears.', '用供应商条款和当地时区核对取消预览。尾款实际扣除之前仍记为计划扣款。')})]),TaskRef("terms")],"outline",2,2)
operations = Col([Title(${t('Airport to mountain', '从机场到雪场')},"md"),${route([pick('Calgary', '卡尔加里'), pick('Airport hotel', '机场住宿'), pick('Golden', '戈尔登'), pick('Lodge', '雪场旅馆')])},Timeline([{id:"land",title:${t('Arrive in Calgary at 21:05', '21:05 抵达卡尔加里')},date:"2028-01-20",status:"complete",detail:${t('Hold a refundable airport room for the late arrival.', '晚到，先留一间可退的机场房。')}},{id:"drive",title:${t('Collect the car after breakfast', '早餐后取车')},date:"2028-01-21",status:"pending",detail:${t('Confirm tires and the trans-Canada road status.', '确认雪胎与跨加拿大公路路况。')}},{id:"ski",title:${t('Two days on the mountain', '两个滑雪日')},date:"2028-01-22",status:"pending",detail:${t('Verify connecting blues and weather holds.', '核对蓝道连通性及天气暂停。')}}])],"compact")
arrival = Col([Title(${t('Saturday key pickup', '周六拿钥匙')},"md"),SegmentedControl($pickup,[{value:"early",label:${t('Arrive early', '提前抵达')}},{value:"late",label:${t('Arrive late', '较晚抵达')}}],true),Svg([Line(24,36,319,36,"#7b95a2",2),Circle($pickup=="early"?123:284,36,9,"#da9d60"),SvgText("09:30",24,61,10,null,"middle"),SvgText("13:30",123,61,10,null,"middle"),SvgText("17:30",221,61,10,null,"middle"),SvgText("20:00",317,61,10,null,"middle")],"0 0 340 70",${t('Selected key collection time', '所选钥匙领取时间')},"100%"),FactRow(${t('Next action', '下一步')},$pickup=="early"?${t('Drop bags first', '先寄存行李')}:${t('Request lockbox code', '索取钥匙盒密码')},$pickup=="early"?${t('Room access starts at 16:00', '16:00 后可进房')}:${t('Desk closes before arrival', '抵达前前台关门')},"time")],"compact")
hotels = Col([Title(${t('Airport hotel choice', '机场首晚住宿')},"md"),RadioGroup($hotel,[{value:"terminal",label:${t('Terminal Inn · C$184', '航站旅馆 · 184 加元')}},{value:"airport",label:${t('Runway Hotel · C$146', '跑道酒店 · 146 加元')}}],${t('Compare first night', '比较首晚酒店')}),Grid([FactRow(${t('Terminal Inn', '航站旅馆')},"C$184",${t('Walk after landing', '落地步行可达')},"amount"),FactRow(${t('Runway Hotel', '跑道酒店')},"C$146",${t('Shuttle runs until 22:30', '接驳到 22:30')},"amount")],2,108,"compact"),Text($hotel=="terminal"?${t('The walk costs more but removes the shuttle pickup risk.', '房费更高，但不用赶酒店接驳。')}:${t('Check the last shuttle before locking in the lower quote.', '选低价前先核酒店末班车。')},"sm")],"compact")
budget = Col([Title(${t('Costs and reservations', '费用与预约')},"md"),Grid([FactRow(${t('Rental car', '租车')},"C$236",${t('Compare winter-tire terms', '核对雪胎条款')},"amount"),FactRow(${t('Airport parking', '机场停车')},"C$64",${t('Keep until airport transfer is set', '机场接驳落实前保留')},"amount")],2,108,"compact")],"compact")
checklist = Col([Title(${t('Departure readiness', '出发准备')},"md"),${steps([pick('Seats', '机票'), pick('Refund', '核退款'), pick('Transport', '交通'), pick('Keys', '钥匙')], 1)},TaskRef("logistics")],"compact")
receipts = Disclosure(${t('Booking records and constraints', '订单依据与限制')},${t('Lodge terms, road conditions, and airport options', '住宿条款、路况与机场住宿')},[Text(${t('Do not treat an estimate as a confirmed refund. Keep the winter road check with the car booking, and confirm the lodge’s after-hours key instructions in writing.', '推算期限不等于已确认可退。将冬季路况和租车订单放在一起核对，并书面确认晚到取钥匙方式。')})])
`
}

export function goldenPlan(ids, locale) {
  const { pick } = scene(locale)
  return artifact(
    pick('Golden · Refund window and logistics', '戈尔登 · 退款窗口与接驳'),
    goldenProgram(locale),
    {
      fields: [
        choice('pickup', 'early', ['early', 'late'], pick('Key pickup plan', '取钥匙方案')),
        choice('hotel', 'terminal', ['terminal', 'airport'], pick('First night hotel', '首晚酒店')),
      ],
      actions: [navigate('home', ids.pages.travel)],
      sources: [
        taskSource('terms', ids.taskIds.goldenTerms),
        taskSource('logistics', ids.taskIds.goldenDrive),
      ],
      brief: planningBrief(
        pick('Verify the lodge terms and plan arrival.', '核对住宿条款并安排抵达。'),
        pick('Refund and charge deadlines differ.', '全退与扣款时间不同。'),
        pick('The three booking checkpoints.', '三项预订检查点。'),
      ),
    },
  )
}
