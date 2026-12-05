import { FORMAT, RUNTIME, CATALOG } from './catalog.js'
import { taskLinkedPattern } from './author-task-pattern.js'
const artifact = (title, program, fields, goal, calculations = []) => ({
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title, summary: '合成示例：围绕当前判断阅读、核实和更新。' },
  program,
  stateSchema: { version: 1, fields },
  calculations,
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: goal,
    consequence: '错过当前约束会影响安排；只有实际证据才能升级确认状态。',
    firstScreen: '先说明当前判断，决定性事实与对象操作相邻；低频依据按需展开。',
  },
})
const field = (id, type, initial, extra = {}) => ({
  id,
  type,
  initial,
  nullable: initial === null,
  scope: 'workspace',
  meaning: id,
  ...extra,
})
const num = { type: 'number', nullable: false }
const maybeNum = { type: 'number', nullable: true }
const txt = { type: 'string', nullable: false }
const bool = { type: 'boolean', nullable: false }
const output = (properties) => ({ type: 'object', nullable: false, properties })
export function quoteComparisonArtifact(locale = 'zh-CN') {
  // The browser sample and MCP capture share the same program and calculation.
  const copy = (zh, en) => JSON.stringify(locale === 'en-US' ? en : zh)
  const example = artifact(
    '周六读书会 · 印20张海报',
    `root = Col([Caption(${copy('12月19日10:00使用 · 20张A3彩印 · 含税', 'Needed Dec 19, 10 AM · 20 color A3 prints · tax included')}), focus, budget, comparison, evidence], 3)
$budget = 200
$onlineTotal = 140
$onlineOnTime = false
focus = Col([Title($derived_print.headline, "2xl"), next], 1)
budget = MoneyField($budget, ${copy('本次预算', 'Budget')}, ${copy('元', 'CNY')})
comparison = Card([identities, quotes, delivery], "outline", 2, 3)
identities = Grid([local, online], 2, 0, 3)
local = Title(${copy('街角店', 'Corner Print')}, "lg")
online = Title(${copy('云印店', 'Cloud Print')}, "lg")
quotes = Grid([localQuote, onlineQuote], 2, 0, 3)
localQuote = FactRow(${copy('自取报价', 'Pickup quote')}, "¥180", $derived_print.localMargin)
onlineQuote = InlineEdit(${copy('配送报价', 'Delivered quote')}, $derived_print.totalLabel, [onlinePrice, Caption(${copy('更新含税、配送的20张A3总价；未知请清空。', 'Enter the total for 20 A3 prints, including tax and delivery.')})], $derived_print.onlineMargin, ${copy('云印店', 'Cloud Print')})
onlinePrice = MoneyField($onlineTotal, ${copy('云印 · 全包报价', 'Cloud Print total')}, ${copy('元', 'CNY')})
delivery = Grid([localDelivery, onlineDelivery], 2, 0, 3)
localDelivery = FactRow(${copy('交期', 'Timing')}, ${copy('周五18:00', 'Friday, 6 PM')}, ${copy('书面确认', 'In writing')})
onlineDelivery = InlineEdit(${copy('交期', 'Timing')}, $onlineOnTime ? ${copy('已定', 'Confirmed')} : ${copy('待核', 'Check')}, [onlineTiming], $onlineOnTime ? ${copy('周五前送达', 'By Friday')} : ${copy('要求周五前', 'Need by Friday')}, ${copy('云印店', 'Cloud Print')})
onlineTiming = Checkbox($onlineOnTime, ${copy('云印已书面承诺周五前到货', 'Cloud Print confirmed Friday delivery in writing')})
next = Text($derived_print.next)
evidence = Disclosure(${copy('原始书面报价', 'Written quotes')}, ${copy('12月8日存档 · 同样20张A3', 'Dec 8 · 20 A3 prints')}, [Text(${copy('街角店180元，周五18:00前可取；组织者接受自取。云印140元含配送，尚未承诺周五前到货。两家都含税。金额按分四舍五入；本页不会替你下单。', 'Corner Print: ¥180, pickup by 6 PM Friday. Cloud Print: ¥140 delivered, with Friday delivery still unconfirmed. Prices include tax. This example places no orders.')})])`,
    [
      field('budget', 'number', 200, { nullable: true }),
      field('onlineTotal', 'number', 140, { nullable: true }),
      field('onlineOnTime', 'boolean', false),
    ],
    '判断哪个现有印刷方案可满足当前预算与时间，补交期证据后即时重选。',
    [
      {
        id: 'print',
        inputs: ['budget', 'onlineTotal', 'onlineOnTime'],
        source: `({budget,onlineTotal,onlineOnTime})=>{const valid=budget!==null&&Number.isFinite(budget)&&budget>=0,priceKnown=onlineTotal!==null&&Number.isFinite(onlineTotal)&&onlineTotal>=0&&onlineTotal<=1000000,cents=n=>Math.round(n*100)/100,price=priceKnown?cents(onlineTotal):null,localBalance=valid?cents(budget-180):null,onlineBalance=valid&&priceKnown?cents(budget-price):null,local=localBalance!==null&&localBalance>=0,remote=onlineBalance!==null&&onlineBalance>=0&&onlineOnTime,choose=remote&&(!local||price<180)?'online':local?'local':'none';return {localMargin:localBalance===null?'':localBalance<0?${copy('超', 'Over by ¥')}+Math.abs(localBalance)+${copy('元', '')}:${copy('余', 'Left: ¥')}+localBalance+${copy('元', '')},onlineMargin:onlineBalance===null?'':onlineBalance<0?${copy('超', 'Over by ¥')}+Math.abs(onlineBalance)+${copy('元', '')}:${copy('余', 'Left: ¥')}+onlineBalance+${copy('元', '')},totalLabel:priceKnown?'¥'+price:${copy('报价待核对', 'Quote unconfirmed')},localBalance,onlineBalance,status:!valid?${copy('预算待补', 'Budget needed')}:choose==='none'?${copy('暂无满足条件的方案', 'No quote meets both requirements')}:${copy('已有可满足约束的方案', 'A quote meets both requirements')},tone:choose==='none'?'warning':'success',headline:!valid?${copy('先补预算，再决定', 'Enter a budget to decide')}:choose==='local'?${copy('选街角店，周五自取', 'Choose Corner Print for Friday pickup')}:choose==='online'?${copy('云印店已满足条件，更省预算', 'Cloud Print meets the deadline for less')}:${copy('当前预算内，还没有可按时交付的方案', 'No on-time quote fits the budget')},next:!valid?${copy('预算留空时无法判断余量；已核实的报价和交期仍保留。', 'Enter a budget to compare it with the existing quotes.')}:choose==='local'?(!priceKnown?${copy('可安排街角店取件；若考虑云印，先补全包报价。', 'Arrange pickup or enter Cloud Print’s full quote.')}:!onlineOnTime?${copy('可安排街角店取件；若考虑云印，先索取到货承诺。', 'Arrange pickup, or ask Cloud Print to confirm when it can deliver.')}:${copy('按书面确认安排街角店取件。', 'Arrange pickup with Corner Print.')}):choose==='online'?${copy('可按已核实报价安排云印下单；本页不会代下单。', 'Use the confirmed Cloud Print quote to place your order separately.')}:!priceKnown?${copy('街角店超预算；先补云印的全包报价。', 'Corner Print is over budget. Enter Cloud Print’s full quote.')}:!onlineOnTime&&onlineBalance>=0?${copy('云印在预算内，先索取周五前到货的书面承诺。', 'Cloud Print fits the budget. Ask for written confirmation of Friday delivery.')}:${copy('已知报价超出预算；调整预算或另找方案。', 'The quotes exceed your budget. Adjust it or find another shop.')},localStatus:!valid?${copy('预算待补', 'Budget needed')}:local?${copy('满足预算与时间', 'Within budget and on time')}:${copy('超出当前预算', 'Over budget')},localTone:local?'success':'warning',onlineStatus:!priceKnown?${copy('报价待核对', 'Quote unconfirmed')}:!valid?${copy('预算待补', 'Budget needed')}:onlineBalance<0?${copy('超出当前预算', 'Over budget')}:onlineOnTime?${copy('满足预算与时间', 'Within budget and on time')}:${copy('交期待核实', 'Timing unconfirmed')},onlineTone:remote?'success':'warning',onlineNext:!valid?${copy('先补预算；报价与交期按实际记录保留。', 'Enter a budget to compare the quotes.')}:!priceKnown?(onlineOnTime?${copy('补全包报价；到货已承诺。', 'Enter the full quote. Timing is confirmed.')}:${copy('补全包报价与到货承诺。', 'Enter the full quote and confirm timing.')}):onlineBalance<0?${copy('当前超出预算，先调整预算或报价。', 'Adjust the budget or quote.')}:!onlineOnTime?${copy('报价已明确，只差到货承诺。', 'Ask Cloud Print to confirm delivery.')}:${copy('信息已齐，可按已核实条件安排下单。', 'Use the verified quote to arrange your order.')}};}`,
        output: output({
          localMargin: txt,
          onlineMargin: txt,
          totalLabel: txt,
          localBalance: maybeNum,
          onlineBalance: maybeNum,
          status: txt,
          tone: txt,
          headline: txt,
          next: txt,
          localStatus: txt,
          localTone: txt,
          onlineStatus: txt,
          onlineTone: txt,
          onlineNext: txt,
        }),
      },
    ],
  )
  if (locale === 'en-US') {
    example.metadata.title = 'Saturday book club · 20 posters'
    example.metadata.summary = 'Synthetic quotes to compare, verify and update.'
    example.designBrief = {
      readerGoal:
        'Compare print quotes against the budget and deadline, then update the recommendation with new evidence.',
      consequence: 'An unconfirmed deadline could leave the event without posters.',
      firstScreen: 'Show the recommendation and put the decision-making inputs beside it.',
    }
  }
  return example
}
export const patterns = {
  'action-home': {
    qa: {
      counterexample: '交接确认后仍说“只差交接”，或撤回后仍叫用户直接入场。',
      trace: 'keyConfirmed变化要同时改变标题、步骤、对象状态和下一步；原始邮件不随勾选改写。',
    },
    mechanism: '当前阻碍 → 流程位置 → 一个对象内推进',
    use: '先指出当前阻碍与下一步；把谁、何时、在哪里、是否已确认留在同一交接事实。交接核实与现场完成是两个自然更新组，不拆成远处的人员与时间列表。',
    avoid: '姓名、意向与安排确认不是同一事实。页面记录不自动完成真实任务，也不发送预约。',
    checks: [
      '交接确认后，流程与标题转到入场；姓名清空则回到明确负责人。',
      '布展已完成却缺交接证据时显示冲突，不替用户补齐事实。',
    ],
    artifact: artifact(
      '周五布展 · 先交接钥匙',
      `root = Col([Caption("社区摄影展 · 12月11日17:30–19:00 · 合成记录"), focus, steps, handoff, installation, evidence], 3)
$holder = "小林"
$keyConfirmed = false
$installed = false
focus = Col([Title($derived_setup.headline, "2xl"), Text($derived_setup.next)], 1)
steps = StatusSteps([{id:"access",label:"入场已确认",status:"complete"},{id:"key",label:"钥匙交接",status:$derived_setup.ready ? "complete" : "current"},{id:"install",label:"布展",status:$installed && $derived_setup.ready ? "complete" : $derived_setup.ready ? "current" : "pending"}], "flow")
handoff = InlineEdit("钥匙交接", $derived_setup.handoff, [keyEdit, holderEdit], "周五17:30 · 东门值班室", "周五入场")
installation = InlineEdit("现场布展", $installed ? "已记录完成" : "尚未完成", [installedEdit, Text($derived_setup.local)], "", "社区摄影展")
holderEdit = Input($holder, "接钥匙的人")
keyEdit = Checkbox($keyConfirmed, "已与值班员确认交接")
installedEdit = Checkbox($installed, "现场布展已完成")
evidence = Disclosure("查看场地邮件", "12月8日来信", [Quote("周五17:30可从东门入场，19:00前结束。钥匙请另与值班员交接。"), Caption("本页仅记录核实结果，不会联系值班员。")])`,
      [
        field('holder', 'string', '小林'),
        field('keyConfirmed', 'boolean', false),
        field('installed', 'boolean', false),
      ],
      '确认布展前还缺哪项协调，直接在入场对象上更新并看到下一步。',
      [
        {
          id: 'setup',
          inputs: ['holder', 'keyConfirmed', 'installed'],
          source: `({holder,keyConfirmed,installed})=>{const named=holder.trim().length>0,ready=named&&keyConfirmed,conflict=installed&&!ready;return {ready,status:conflict?'记录有冲突':ready?(installed?'现场已记录完成':'可按时入场'):'还差钥匙交接',tone:conflict?'danger':ready?'success':'warning',headline:conflict?'先核对入场记录':ready?(installed?'布展完成，保留现场记录':'周五17:30，带展品入场'):named?'请'+holder.trim()+'确认钥匙交接':'先明确接钥匙的人',next:conflict?'已记布展完成，但接钥匙人或交接确认缺失；先核实，不自动补齐。':ready?(installed?'核对现场照片与物品清单。':holder.trim()+'到东门值班室取钥匙，再开始布展。'):named?'请'+holder.trim()+'与值班员确认周五17:30交接。':'先明确接钥匙的人，再确认交接。',handoff:ready?holder.trim()+' · 已确认':named?holder.trim()+' · 待确认':'接钥匙人待定',local:conflict?'完成记录与交接证据不一致；先核实记录。':installed&&ready?'现场完成是人工记录；需保留可核对的依据。':ready?'入场条件已齐备；尚未布展不能记为完成。':'入场时间已定，不必重新预约；只补齐交接这一项。'};}`,
          output: output({
            ready: bool,
            status: txt,
            tone: txt,
            headline: txt,
            next: txt,
            handoff: txt,
            local: txt,
          }),
        },
      ],
    ),
  },
  'object-comparison': {
    qa: {
      counterexample: '报价从null补为0后，数值已更新但局部仍说“报价待核对”。',
      trace:
        '修改报价/撤回交期后，看金额、两个余额、交期状态、推荐和编辑附近的下一步；历史报价只留在存档。',
      layout:
        '候选身份共享列位置，报价及其预算后果、交期按短行就近比较；不把每个候选排成手机全屏长卡。展开报价或交期时编辑行跨全宽，context持续标明对象。缺预算不复制未知余量。',
    },
    mechanism: '一个共同约束 → 同屏对象差异 → 就地补证据',
    use: '当前决定和下一步先于比较；只把决定性短事实并排，报价旁直接显示预算后果。原处展开自然更新组并标明对象，较长依据在相关编辑或存档中读取，不另列重复摘要和维护清单。',
    avoid:
      '报价未知不等于免费，预算未知时余额也未知。已有完整可行报价不因另一个候选缺资料而一概降成待定。',
    checks: [
      '清空预算：两个余额都不显示数值，不重复未知派生行；保留补预算入口，不出现负报价式余额或旧推荐。',
      '预算为0是已知零：正价方案不满足；预算200、云印140且交期已核实，则余60并可选云印。',
      '报价为0且交期已核实可得到真实零报价；清空报价后不会推荐它。',
    ],
    artifact: quoteComparisonArtifact(),
  },
  'parameter-calculator': {
    qa: {
      counterexample: '净宽已降到80cm，图变了但标题或下一步仍说够宽。',
      trace: '尺寸变化要同时改变图、净宽、状态与需调整多少；清空与越界是不同问题。',
    },
    mechanism: '精确参数 → 同比例空间关系 → 阈值与下一步',
    checks: [
      '工作台150cm时净宽90cm，149.5cm时净宽90.5cm。',
      '清空尺寸后净宽未知且不绘制猜测家具；0是真实零，越界尺寸不能呈现为可用布局。',
    ],
    use: '空间约束适合直接画出净宽，输入与图和下一步在同一区域即时响应。先用简单可核对模型，不用动画装饰静态关系。',
    avoid:
      '本例只检查直线净宽，不证明转弯、门扇或无障碍合规。改变尺寸是试算，不代表现场已测量或已保存。',
    artifact: artifact(
      '工作室布置 · 留出推车通道',
      `root = Col([Caption("直线通道试算 · 合成尺寸"), focus, diagram, depth, facts, evidence], 2)
$depth = 140
focus = Col([Badge($derived_space.status, $derived_space.tone), Title($derived_space.headline, "2xl"), Text($derived_space.next)], 1)
diagram = $derived_space.valid ? Svg([Rect(10, 10, 280, 190, "none", "currentColor", 1), Rect(10, 10, 56, 190, "#64748b"), Rect($derived_space.tableX, 10, $derived_space.tableW, 190, "#a78bfa"), Line(68, 108, $derived_space.tableX - 2, 108, "currentColor", 2), SvgText("固定架", 16, 35, 12, "#ffffff"), SvgText("60cm", 16, 54, 12, "#ffffff"), SvgText("工作台", $derived_space.tableX + 7, 35, 12, "#18181b"), SvgText($depth + "cm", $derived_space.tableX + 7, 54, 12, "#18181b"), SvgText($derived_space.aisle + "cm", 72, 96, 13), SvgText("墙到墙 300cm", 90, 225, 13)], "0 0 300 240", "俯视图：固定架、净通道和工作台共享300厘米总宽", "100%", 240) : $depth == null ? null : Text("本图可表示的工作台深度为0至240cm。")
depth = NullableField($depth, "工作台深度", "cm")
facts = FactRow("本次目标", "至少90cm直线净宽", "推车宽70cm，另留20cm余量", "info")
evidence = Disclosure("尺寸依据与模型边界", "300 − 60 − 工作台深度", [Text("假设两侧家具平行贴墙，不计踢脚线突出。90cm是本次使用目标，不是法规值。门扇、转弯和人体通行需另做现场检查；这里只说明这段直线是否够宽。")])`,
      [field('depth', 'number', 140, { scope: 'view', nullable: true })],
      '调节工作台深度，在同一空间图上看见通道是否满足90厘米目标。',
      [
        {
          id: 'space',
          inputs: ['depth'],
          source: `({depth})=>{const valid=depth!==null&&Number.isFinite(depth)&&depth>=0&&depth<=240;if(!valid)return {valid:false,headline:depth===null?'先补尺寸':'请核对尺寸',aisle:null,tableW:0,tableX:290,status:depth===null?'尺寸待补':'尺寸超出本图范围',tone:'warning',next:depth===null?'填入实际深度后，再判断通道是否够宽。':'本图只表示300cm房间内扣除60cm固定架的剩余空间，请核对尺寸。'};const aisle=Math.round((300-60-depth)*100)/100,ok=aisle>=90;return {valid:true,headline:aisle+' cm 净通道',aisle,tableW:depth/300*280,tableX:290-depth/300*280,status:ok?'满足本次净宽目标':'通道不足90cm',tone:ok?'success':'warning',next:ok?'比目标多'+Math.round((aisle-90)*100)/100+'cm；下一步核对门扇与转弯空间。':'少'+Math.round((90-aisle)*100)/100+'cm；工作台深度需减到150cm或更小。'};}`,
          output: output({
            valid: bool,
            headline: txt,
            aisle: maybeNum,
            tableW: num,
            tableX: num,
            status: txt,
            tone: txt,
            next: txt,
          }),
        },
      ],
    ),
  },
  'evidence-index': {
    qa: {
      maintenance:
        '这是无输入的阅读例。收到新确认函时更新当前结论、条件和下一步；旧引文保留日期，不用添加控件伪造动态性。',
    },
    mechanism: '结论 → 已确认条件 → 一项未答复 → 原文',
    checks: ['原文只承诺场地；阅读结果不得暗示投影仪已被预留。'],
    use: '简单阅读任务以短结论、来源日期和未被证实的事项即可完成；低频原文按需查看。',
    avoid: '不为材料索引强加图表、播放或伪进度。收到邮件不等于对方承诺全部请求。',
    artifact: artifact(
      '场地确认函 · 哪些已经答复',
      `root = Col([Caption("合成邮件摘录 · 12月8日"), Title("场地已确认，设备未承诺", "2xl"), Text("可以发邀请；投影仪先按自带准备。"), confirmed, unresolved, original], 3)
confirmed = Col([Title("邮件已明确", "lg"), FactRow("时间与空间", "12月19日 14:00–16:00", "二楼活动室；允许最多24人", "date"), FactRow("费用", "本次免费", "邮件明确免收场租", "amount")], 1)
unresolved = Col([Title("仍需另问", "lg"), Text("回复管理员，确认能否借用投影仪。")], 1)
original = Disclosure("查看确认邮件摘录", "场地管理员 · 12月8日16:20", [Quote("12月19日14:00至16:00可使用二楼活动室，人数不超过24人，本次免收场租。")])`,
      [],
      '读完即分清邮件已确认的条件和仍需追问的设备，不额外操作。',
    ),
  },
  'task-linked': taskLinkedPattern,
}
export const patternIndex = Object.entries(patterns).map(([id, p]) => ({
  id,
  title: p.artifact.metadata.title,
  mechanism: p.mechanism,
  use: p.use,
  avoid: p.avoid,
  previewRequest: { target: { kind: 'example', example: id }, width: 390, theme: 'light' },
}))
