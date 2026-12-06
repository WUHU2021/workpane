import { artifact, choice, navigate, openAsset, taskSource } from '../artifact.js'
import { backToSeason, mast, planningBrief, q, result, scene, state, steps } from './primitives.js'

const records = [
  [
    'snow',
    'TR-2048',
    'Banff rail and shuttle',
    '班夫列车与接驳',
    'Seats booked',
    '已订车票',
    'itinerary',
  ],
  [
    'snow',
    'CM-413',
    'Canmore backup lodging',
    '坎莫尔备选住宿',
    'Hold · cancel by Dec 26',
    '保留 · 12/26 前可取消',
  ],
  [
    'snow',
    'GG-853',
    'Golden lodge and terms',
    '戈尔登旅馆与条款',
    'Cutoff pending',
    '全退截止待核',
  ],
  [
    'snow',
    'GG-906',
    'Golden rental quote',
    '戈尔登租车报价',
    'Tire policy pending',
    '雪胎条款待核',
  ],
  [
    'snow',
    'BW-510',
    'Big White flight',
    '大白山机票',
    'Issued · coverage pending',
    '已出票 · 换班待确认',
  ],
  [
    'refund',
    'FN-312',
    'Fernie lodging refund',
    '弗尼住宿退款',
    'Issued · bank pending',
    '已发放 · 银行待核',
  ],
  [
    'refund',
    'FN-126',
    'Fernie carrier credit',
    '弗尼航司抵用金',
    'Validity to verify',
    '有效期待核',
  ],
  [
    'international',
    'EU-642',
    'Schiphol outbound booking',
    '史基浦去程订单',
    'Flight booked',
    '机票已订',
  ],
  ['international', 'EU-683', 'CDG return booking', '戴高乐返程订单', 'Rail open', '待购铁路'],
  ['international', 'KR-219', 'Korea outbound ticket', '韩国去程机票', 'Return open', '返程待选'],
]

function archiveModel({ pick }) {
  const index = records.map(([kind, id, en, zh, detailEn, detailZh]) => [
    kind,
    id,
    pick(en, zh),
    pick(detailEn, detailZh),
  ])
  const keys = Object.fromEntries(records.map((_, i) => ['show' + i, 'boolean']))
  return result(
    'search',
    ['filter', 'query'],
    `({filter,query})=>{const rows=${q(index)},term=query.trim().toLowerCase(),result={count:0};rows.forEach((row,i)=>{const match=(filter==="all"||row[0]===filter)&&row.join(" ").toLowerCase().includes(term);result["show"+i]=match;if(match)result.count++});return result}`,
    { count: 'number', ...keys },
  )
}

function archiveProgram(locale) {
  const { pick, q: t } = scene(locale)
  const cards = records.map(
    ([kind, id, en, zh, detailEn, detailZh, action], index) =>
      `$derived_search.show${index}?Card([Row([Title(${t(en, zh)},"sm"),Spacer(),Caption(${q(id)})],"paired"),Badge(${t(detailEn, detailZh)},${q(kind === 'refund' ? 'warning' : 'info')})${action ? ',HostAction("itinerary",' + t('Open itinerary PDF', '打开行程单 PDF') + ')' : ''}],"outline",2,2):Spacer(0)`,
  )
  return `
root = Col([back,hero,originals,search,items],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Travel evidence', '旅行原件'), pick('EVIDENCE LIBRARY', '证据资料库'), pick('Ten synthetic records · two attachments', '十条合成记录 · 两份附件'), 'records')}
originals = Grid([Card([Title(${t('Calgary–Banff itinerary', '卡尔加里至班夫行程单')},"sm"),Caption(${t('Rail and coach timings', '列车与接驳时间')}),HostAction("itinerary",${t('View PDF', '查看 PDF')})],"outline",2,2),Card([Title(${t('Connection diagram', '接驳示意图')},"sm"),Caption(${t('Terminal sequence', '航站楼接驳顺序')}),HostAction("map",${t('View image', '查看图片')})],"outline",2,2)],2,106,"compact")
search = Col([Title(${t('Find a record', '查找记录')},"md"),Input($query,${t('Search documents', '搜索原件')},"text",${t('Trip, status or sample reference', '行程、状态或示例编号')}),SegmentedControl($filter,[{value:"all",label:${t('All', '全部')}},{value:"snow",label:${t('Ski', '滑雪')}},{value:"international",label:${t('Travel', '国际')}},{value:"refund",label:${t('Refunds', '退款')}}],true),Caption(${t('Matching records: ', '匹配记录：')}+$derived_search.count)],"compact")
items = Col([${cards.join(',')}],"compact")
`
}

export function travelArchive(ids, locale) {
  const copy = scene(locale)
  const { pick } = copy
  return artifact(pick('Travel documents and evidence', '旅行原件与证据'), archiveProgram(locale), {
    fields: [
      state('query', 'string', '', pick('Archive search', '原件搜索')),
      choice(
        'filter',
        'all',
        ['all', 'snow', 'international', 'refund'],
        pick('Record type', '记录类型'),
      ),
    ],
    calculations: [archiveModel(copy)],
    actions: [
      navigate('home', ids.pages.travel),
      openAsset('itinerary', ids.pages.railPdf),
      openAsset('map', ids.pages.routeImage),
    ],
    assets: [ids.pages.railPdf, ids.pages.routeImage],
    brief: planningBrief(
      pick('Find the record behind a decision.', '找到决定依据。'),
      pick('An outdated record can produce the wrong action.', '过时记录会误导操作。'),
      pick('Attachments and search.', '附件和搜索。'),
    ),
  })
}

export function refundPlan(ids, locale) {
  const { pick, q: t } = scene(locale)
  return artifact(
    pick('Fernie · Refund and carrier credit', '弗尼 · 退款与航司抵用金'),
    `
root = Col([back,hero,focus,money,credit,proof,old,TaskRef("refund")],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Fernie holiday refund', '弗尼假期退款'), pick('CANCELLED TRIP', '已取消行程'), pick('Dec 23–27, 2027', '2027/12/23–27'), 'records')}
focus = Col([Badge(${t('Cancelled', '已取消')},"warning"),Title(${t('The refund was issued. Check the bank next.', '平台已退款，下一步核银行到账。')},"lg"),Text(${t('The carrier credit follows different terms from the lodging refund. Track them separately.', '航司抵用金和住宿退款走不同规则，分开跟踪。')},"sm")],"paired")
money = Card([Title(${t('Lodging refund', '住宿退款')},"md"),${steps([pick('Paid', '已付款'), pick('Cancelled', '已取消'), pick('Issued', '已发放'), pick('Bank', '银行到账')], 3)},Grid([FactRow(${t('Provider issued', '平台已发放')},"C$482.60",${t('Dec 2 confirmation', '12/2 确认')},"amount"),FactRow(${t('Bank received', '银行实收')},${t('Pending', '待核')},${t('Reconcile next statement', '核对下一期账单')},"time")],2,105,"compact")],"outline",2,2)
credit = FactRow(${t('Carrier credit', '航司抵用金')},"C$156.00",${t('Verify eligible route and expiry', '核有效期和适用航线')},"amount")
proof = Disclosure(${t('Refund evidence', '退款依据')},${t('Cancellation · issue receipt · statement', '取消、发放收据、银行账单')},[Text(${t('FN-312 confirms the refund was issued. Match the date, card and amount before marking the bank deposit verified.', 'FN-312 确认平台已发放。核对日期、卡号尾号和金额后才能确认银行到账。')}),HostAction("evidence",${t('Find related records', '查找相关原件')})])
old = Disclosure(${t('Archived itinerary', '历史行程')},${t('Dec 23–27 · no bookings to act on', '12/23–27 · 无待操作订单')},[Text(${t('The old ski plan is retained for context. No packing, transport or booking action remains.', '旧滑雪安排仅作记录。行李、交通和预订都无需再操作。')})])
`,
    {
      actions: [navigate('home', ids.pages.travel), navigate('evidence', ids.pages.evidence)],
      sources: [taskSource('refund', ids.taskIds.fernieRefund)],
      brief: planningBrief(
        pick('Verify actual recovery of funds.', '确认资金实际退回。'),
        pick('Issued does not establish bank receipt.', '平台发放和银行到账是两项记录。'),
        pick('Current status and next verification.', '当前进度和下一项核对。'),
      ),
    },
  )
}

export function holdPlan(ids, locale) {
  const { pick, q: t } = scene(locale)
  return artifact(
    pick('Sun Peaks · Deferred alternative', '太阳峰 · 暂缓备选'),
    `
root = Col([back,hero,head,change,conditions,old],"section")
back = ${backToSeason({ q: t })}
hero = ${mast(pick('Sun Peaks', '太阳峰'), pick('DEFERRED ALTERNATIVE', '暂缓备选'), pick('January date was never booked', '一月日期从未预订'))}
head = Col([Badge(${t('On hold', '暂缓')},"info"),Title(${t('Focus on the Golden booking', '优先处理戈尔登订单')},"lg"),Text(${t('No Sun Peaks lodging or lift ticket was purchased. Keep it as research while the confirmed trip is active.', '太阳峰没有订住宿或买雪票。已确认行程进行期间，仅留作备选资料。')},"sm")],"paired")
change = Col([${steps([pick('Research', '研究'), pick('On hold', '暂缓'), pick('Review', '复查')], 1)},HostAction("golden",${t('Open active Golden plan', '打开正在推进的戈尔登计划')})],"compact")
conditions = Disclosure(${t('When to reconsider', '什么情况下重启')},${t('Connected terrain and refundable lodging', '雪道连通、住宿可退')},[FactRow(${t('Terrain', '雪道')},${t('Recheck', '需复查')},${t('Look for linked intermediate runs', '确认相连的中级道')},"info"),FactRow(${t('Stay', '住宿')},${t('Unbooked', '未订')},${t('Confirm the cancellation terms first', '先核可退条款')},"date")])
old = Disclosure(${t('Old notes', '旧备忘')},${t('Keep for future planning', '留给下次规划')},[Text(${t('Do not purchase a pass based on this old candidate. Recheck dates and availability if it becomes active again.', '不要依据这份旧备选买票。恢复计划时再查日期和余量。')})])
`,
    {
      actions: [navigate('home', ids.pages.travel), navigate('golden', ids.pages.golden)],
      brief: planningBrief(
        pick('Understand why the trip is deferred.', '了解暂缓原因。'),
        pick('No purchase is needed now.', '当前无需采购。'),
        pick('Deferred status and active alternative.', '暂缓状态和已推进的替代行程。'),
      ),
    },
  )
}
