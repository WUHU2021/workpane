import { artifact, choice, openAsset, taskSource } from '../artifact.js'
import { halifaxProgram, reconciliation } from './halifax.js'
import { moveModel, ottawaProgram, visitModel } from './ottawa.js'
import { numberState, planningBrief, q, scene, state, steps } from './primitives.js'

const dates = [
  [
    '1/10',
    'Halifax · Water statement',
    '哈利法克斯 · 水费账单',
    'Verify current meter period',
    '核当前抄表周期',
  ],
  [
    '1/12',
    'Halifax · Bank deposit',
    '哈利法克斯 · 银行到账',
    'Expected receipt date',
    '预计到账核对日',
  ],
  [
    '1/15',
    'Ottawa · Utility list',
    '渥太华 · 开户清单',
    'Send verified instructions',
    '发送已核实说明',
  ],
  [
    '1/18',
    'Ottawa · Site visit candidate',
    '渥太华 · 候选返场日',
    'Confirm the blind and building access',
    '确认百叶窗及入楼安排',
  ],
  [
    '1/23',
    'Halifax · Unit 1 renewal',
    '哈利法克斯 · 1 号单元续约',
    'Verify the signed version',
    '核签署版本',
  ],
  [
    '2/2',
    'Ottawa · Lease starts',
    '渥太华 · 合同起租',
    'Actual move-in date pending',
    '实际入住日待核',
  ],
]

const propertyTasks = [
  'windows',
  'rent',
  'water',
  'power',
  'smallRepair',
  'lease',
  'clean',
  'utilities',
  'move',
  'firstRent',
]

function propertyOverview({ pick, q: t }) {
  const timeline = dates.map(
    ([date, en, zh, detailEn, detailZh]) =>
      `Row([Box([Title(${q(date)},"md")],"col",0,0,null,null,false,"50px"),Col([Text(${t(en, zh)},"sm",null,"semibold"),Caption(${t(detailEn, detailZh)})],"paired")],"compact","center")`,
  )
  return `
root = Col([nav,$page=="home"?overview:$page=="halifax"?halifax:ottawa,Caption(${t('Synthetic snapshot · Jan 8, 2028. Trials never post to the ledger.', '合成业务快照 · 2028/1/8。试算不写入账务。')})],"section")
nav = SegmentedControl($page,[{value:"home",label:${t('Overview', '概览')}},{value:"halifax",label:${t('Halifax', '哈利法克斯')}},{value:"ottawa",label:${t('Ottawa', '渥太华')}}],true)
overview = Col([hero,priority,timeline,activity],"section")
hero = Svg([Rect(0,0,340,143,"#16372f",null,0,1,6),SvgText(${t('PROPERTY OPERATIONS · JAN 8', '物业运营 · 1/8')},12,21,9,"#a9d1c7"),SvgText(${t('Two properties, one handoff', '两处物业，一次交接')},12,47,20,"#fff","start","semibold"),Rect(12,63,151,68,"#295146",null,0,1,4),Rect(177,63,151,68,"#295146",null,0,1,4),SvgText(${t('Harbour View', '海景公寓')},25,89,13,"#fff"),SvgText(${t('Maple Court', '枫庭公寓')},190,89,13,"#fff"),SvgText(${t('Two units occupied', '两户在租')},25,109,10,"#c3e2db"),SvgText(${t('Feb 2 lease start', '2/2 合同起租')},190,109,10,"#c3e2db")],"0 0 340 143",${t('Halifax rental operations and Ottawa move-in', '哈利法克斯出租运营和渥太华入住准备')},"100%")
priority = Card([Badge(${t('Ottawa · First priority', '渥太华 · 优先处理')},"warning"),Title(${t('Finish the last fitting before handoff', '交接前补齐最后一扇百叶窗')},"lg"),Text(${t('The other fittings are installed. Combine the last blind, the safety check and building access in one visit.', '其余窗饰已装。把最后一扇百叶窗、安全检查和入楼安排放到同次返场。')},"sm"),${steps([pick('Installed', '主安装'), pick('Buy blind', '补百叶窗'), pick('Inspect', '返场'), pick('Handoff', '交接')], 1)},TaskRef("windows")],"outline",2,2)
timeline = Col([Title(${t('Upcoming checkpoints', '近期检查点')},"lg"),${timeline.join(',Divider(),')}],"paired")
activity = Col([Title(${t('Property activity', '物业动态')},"lg"),Grid([Col([Caption(${t('Halifax · Unit 2 January', '哈利法克斯 · 2 号单元 1 月')}),Title("C$1,840","xl"),Badge(${t('Bank pending', '银行待核')},"warning")],"paired"),Col([Caption(${t('Ottawa · First rent', '渥太华 · 首期租金')}),Title("C$2,165.40","xl"),Badge(${t('Bank pending', '银行待核')},"warning")],"paired")],2,120,"compact")],"compact")
`
}

function fields({ pick }) {
  return [
    choice('page', 'home', ['home', 'halifax', 'ottawa'], pick('Property view', '物业视图')),
    choice(
      'shoreView',
      'rent',
      ['rent', 'water', 'repair', 'lease'],
      pick('Halifax workflow', '哈利法克斯流程'),
    ),
    choice(
      'redView',
      'visit',
      ['visit', 'handoff', 'money', 'utilities'],
      pick('Ottawa workflow', '渥太华流程'),
    ),
    numberState('bank', null, pick('Bank deposit estimate', '银行入账试填'), 'CAD'),
    numberState('firstRent', null, pick('First rent estimate', '首期租金试填'), 'CAD'),
    state('sizeKnown', 'boolean', false, pick('Frame measurements confirmed', '窗框尺寸已核')),
    state('bought', 'boolean', false, pick('Matching blind purchased', '百叶窗已采购')),
    state('visitDate', 'string', '', pick('Candidate site visit', '候选返场日')),
    state('moveDate', 'string', '2028-02-02', pick('Candidate move-in', '候选入住日')),
  ]
}

export function propertyDesk(ids, locale) {
  const copy = scene(locale)
  const { pick } = copy
  return artifact(
    pick('Property operations · Rental desk', '物业运营 · 房租管理台'),
    propertyOverview(copy) + halifaxProgram(copy) + ottawaProgram(copy),
    {
      fields: fields(copy),
      calculations: [
        reconciliation('rentMatch', 'bank', 184000, copy),
        reconciliation('firstMatch', 'firstRent', 216540, copy),
        visitModel(copy),
        moveModel(copy),
      ],
      sources: propertyTasks.map((key) => taskSource(key, ids.taskIds[key])),
      assets: [ids.pages.estimate, ids.pages.moveIn],
      actions: [
        openAsset('repairPdf', ids.pages.estimate),
        openAsset('handoffPdf', ids.pages.moveIn),
      ],
      brief: planningBrief(
        pick(
          'Decide what needs attention across two properties, then work inside the relevant tab.',
          '判断两处物业先处理哪一项，并切到对应标签处理。',
        ),
        pick(
          'Unverified receipts and early move-in dates affect different tasks.',
          '待核收款和提前入住会影响不同任务。',
        ),
        pick(
          'Property switcher, first priority and upcoming dates.',
          '物业切换、优先事项和近期日期。',
        ),
      ),
    },
  )
}
