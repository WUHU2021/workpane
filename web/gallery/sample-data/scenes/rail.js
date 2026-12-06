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

function railModel({ q: t }) {
  return result(
    'margin',
    ['leg', 'outMinutes', 'returnMinutes'],
    `({leg,outMinutes,returnMinutes})=>{const out=leg==="out",n=out?outMinutes:returnMinutes,a=out?94:148,b=out?162:88,known=Number.isInteger(n)&&n>=0&&n<=240;return {a:known?(a-n):0,b:known?(b-n):0,availableA:1.45*a,availableB:1.45*b,usedA:known?1.45*Math.min(a,n):0,usedB:known?1.45*Math.min(b,n):0,known,headline:!known?${t('Time assumption missing', '未填用时')}:Math.max(a-n,b-n)<=0?${t('Neither train has enough margin', '两班都没有余量')}:out?${t('The later departure offers more margin', '较晚出发的车余量更大')}:${t('The earlier airport train offers more margin', '较早到机场的车余量更大')},next:out?${t('Verify baggage collection, platform access and boarding cutoff.', '核对取行李、进站路线和停止检票的时间。')}:${t('Confirm arrival terminal, airport screening and airline cutoff.', '核对抵达航站楼、安检和航司值机截止。')}}}`,
    {
      a: 'number',
      b: 'number',
      availableA: 'number',
      availableB: 'number',
      usedA: 'number',
      usedB: 'number',
      known: 'boolean',
      headline: 'string',
      next: 'string',
    },
  )
}

function railProgram(locale) {
  const { pick, q: t } = scene(locale)
  return `
root = Col([back,hero,leg,focus,chain,calculator,range,buffers,details,task,docs],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Europe by air and rail', '欧洲飞机与铁路接驳'), pick('AMSTERDAM · BRUSSELS · PARIS', '阿姆斯特丹 · 布鲁塞尔 · 巴黎'), pick('Feb 21 – Mar 3, 2028', '2028/2/21–3/3'), 'rail')}
leg = SegmentedControl($leg,[{value:"out",label:${t('Outbound', '去程')}},{value:"return",label:${t('Return', '返程')}}],true)
focus = $leg=="out"?outbound:returning
outbound = Card([Badge(${t('Flight booked · rail open', '机票已订 · 火车待选')},"warning"),Title(${t('Make the train after Schiphol arrival', '史基浦落地后赶火车')},"lg"),Text(${t('Touchdown 09:15. Compare the 10:49 and 11:57 trains to Brussels.', '09:15 落地，比较 10:49 和 11:57 去布鲁塞尔的列车。')})],"outline",2,2)
returning = Card([Badge(${t('Flight booked · rail open', '机票已订 · 火车待选')},"warning"),Title(${t('Reach CDG before the airline cutoff', '在航司截止前抵达戴高乐机场')},"lg"),Text(${t('The 14:55 flight has a 13:55 check-in cutoff. Compare arriving by rail at 11:27 or 12:27.', '14:55 航班的值机截止是 13:55，比较 11:27 和 12:27 到机场的列车。')})],"outline",2,2)
chain = $leg=="out"?${route(['YVR', 'AMS', pick('Airport rail', '机场铁路'), pick('Brussels', '布鲁塞尔')])}:${route([pick('Paris', '巴黎'), pick('Airport rail', '机场铁路'), 'CDG', 'YVR'])}
calculator = Col([Title(${t('Transfer margin simulator', '接驳余量模拟')},"md"),Caption(${t('Enter an assumption or use the slider. A negative margin means the connection misses the cutoff.', '用滑块或输入预计用时。负余量表示赶不上截止。')}),$leg=="out"?outField:returnField],"compact")
outField = Col([Slider($outMinutes,0,240,5,${t('Outbound time needed', '去程预计用时')},${t('min', '分钟')}),NullableField($outMinutes,${t('Exact outbound assumption', '精确去程用时')},${t('min', '分钟')})],"compact")
returnField = Col([Slider($returnMinutes,0,240,5,${t('Return time needed', '返程预计用时')},${t('min', '分钟')}),NullableField($returnMinutes,${t('Exact return assumption', '精确返程用时')},${t('min', '分钟')})],"compact")
range = Svg([Rect(0,0,340,87,"#213645"),Rect(64,22,$derived_margin.availableA,11,"#476171"),Rect(64,22,$derived_margin.usedA,11,$derived_margin.a<0?"#ea9279":"#81c6bb"),Rect(64,57,$derived_margin.availableB,11,"#476171"),Rect(64,57,$derived_margin.usedB,11,$derived_margin.b<0?"#ea9279":"#81c6bb"),SvgText($leg=="out"?"10:49":"11:27",10,31,10,"#fff"),SvgText($leg=="out"?"11:57":"12:27",10,66,10,"#fff")],"0 0 340 87",${t('Capacity versus estimated time for each connection', '每个方案的可用时长和预计用时')},"100%")
buffers = Card([Grid([Col([Caption(${t('First option', '第一方案')}),Title($derived_margin.known?($derived_margin.a>0?"+":"")+$derived_margin.a+" "+${t('min', '分钟')}:"—","lg")],"paired"),Col([Caption(${t('Second option', '第二方案')}),Title($derived_margin.known?($derived_margin.b>0?"+":"")+$derived_margin.b+" "+${t('min', '分钟')}:"—","lg")],"paired")],2,100,"compact"),Title($derived_margin.headline,"md"),Text($derived_margin.next,"sm")],"outline",2,2)
details = Disclosure(${t('Flight and station details', '航班和车站详情')},${t('Times shown in local time · sample schedule', '按当地时间显示 · 示例班表')},[$leg=="out"?Timeline([{id:"out",title:${t('Vancouver → Amsterdam', '温哥华 → 阿姆斯特丹')},date:"2028-02-21",status:"complete",detail:${t('Arrive the following morning at 09:15.', '次日 09:15 抵达。')}}]):Timeline([{id:"back",title:${t('Paris → Vancouver', '巴黎 → 温哥华')},date:"2028-03-03",status:"complete",detail:${t('Flight leaves 14:55. Confirm the airline counter cutoff.', '14:55 起飞，需核对航司值机截止。')}}])])
task = TaskRef("rail")
docs = HostAction("evidence",${t('Open supporting documents', '打开支持原件')})
`
}

export function europeanRailPlan(ids, locale) {
  const copy = scene(locale)
  const { pick } = copy
  return artifact(
    pick('Europe · Airport rail connections', '欧洲 · 机场铁路接驳'),
    railProgram(locale),
    {
      fields: [
        choice('leg', 'out', ['out', 'return'], pick('Direction', '往返方向')),
        numberState('outMinutes', 100, pick('Outbound assumption', '去程预计用时'), 'minutes'),
        numberState('returnMinutes', 110, pick('Return assumption', '返程预计用时'), 'minutes'),
      ],
      calculations: [railModel(copy)],
      actions: [navigate('home', ids.pages.travel), navigate('evidence', ids.pages.evidence)],
      sources: [taskSource('rail', ids.taskIds.europeRail)],
      brief: planningBrief(
        pick('Select a train using realistic airport transfer time.', '按实际机场转乘耗时选火车。'),
        pick('A short margin can miss rail or airline boarding.', '余量不足会误车或错过值机。'),
        pick('Direction and the first branch of the itinerary.', '往返方向和第一条路线。'),
      ),
    },
  )
}
