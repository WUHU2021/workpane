// Platform capability fixtures, not mandatory author layouts. All facts are synthetic.
import { FORMAT, RUNTIME, CATALOG } from '../../src/experience/catalog.js'
const t = (type, extra = {}) => ({ type, nullable: false, ...extra })
const n = t('number')
const s = t('string')
const b = t('boolean')
const obj = (properties) => t('object', { properties })
const arr = (items, maxItems = 100) => t('array', { items, maxItems })
const field = (id, type, initial, extra = {}) => ({
  id,
  type,
  initial,
  scope: 'workspace',
  nullable: initial === null,
  meaning: id,
  ...extra,
})
const calc = (id, fn, inputs, output) => ({ id, source: fn.toString(), inputs, output })
const make = (id, title, fields, calculations, program, actions, checks) => ({
  id,
  artifact: {
    format: FORMAT,
    runtime: RUNTIME,
    catalog: CATALOG,
    metadata: { title, summary: 'Synthetic reference capability fixture' },
    stateSchema: { version: 1, fields },
    calculations,
    program:
      program + '\n' + fields.map((f) => '$' + f.id + ' = ' + JSON.stringify(f.initial)).join('\n'),
    sources: [],
    assets: [],
    actions: [],
    designBrief: {
      readerGoal: title,
      consequence:
        'Changing an assumption changes the visible result; synthetic data creates no real booking or task.',
      firstScreen: 'The working object, its current result and the control that changes it.',
    },
  },
  actions,
  checks,
})

export const household = make(
  'household',
  '厨房漏水 · 安排检查',
  [
    field('host', 'string', ''),
    field('leave', 'boolean', false),
    field('appointment', 'boolean', false),
    field('access', 'boolean', true),
    field('evidence', 'string', '楼上确认12月9日上午可进入'),
  ],
  [
    calc(
      'visit',
      ({ host, leave, appointment, access }) => {
        const ready = !!host.trim() && leave && appointment && access
        return {
          ready,
          count: [!!host.trim(), leave, appointment, access].filter(Boolean).length,
          next: ready
            ? '按预约完成上门检查'
            : !host.trim()
              ? '确定12月9日的接待人'
              : !leave
                ? '落实请假或在家安排'
                : !appointment
                  ? '核实 Avery 最终预约'
                  : '核实楼上进入条件',
          steps: [
            { id: 'inspect', label: '检查', status: 'current' },
            { id: 'repair', label: '维修漏点', status: 'pending' },
            { id: 'dry', label: '干燥', status: 'pending' },
            { id: 'wall', label: '修墙', status: 'pending' },
          ],
        }
      },
      ['host', 'leave', 'appointment', 'access'],
      obj({ ready: b, count: n, next: s, steps: arr(obj({ id: s, label: s, status: s }), 4) }),
    ),
  ],
  `
root = Col([Caption("厨房漏水 · 家庭事务"), focus, stages, conditions], 3)
focus = Card([Badge($derived_visit.ready ? "安排已核实" : "预约意向", $derived_visit.ready ? "success" : "warning"), Title($derived_visit.next, "3xl"), DateStamp("2026-12-09", $derived_visit.ready ? "Avery · 09:30 · " + $host : "Avery · 上午时刻待核实", $derived_visit.ready ? "预约已核实 · 检查尚未进行" : "预约意向"), Text("检查费 $120 · 检查尚未进行 · 维修报价未知"), Progress($derived_visit.count, 4, "预约条件")], "soft", 2, 4)
conditions = Col([host, leave, appointment, access, Disclosure("核实依据", $evidence, [evidence])], 2)
host = Input($host, "接待人")
leave = Checkbox($leave, "请假或在家安排已核实")
appointment = Checkbox($appointment, "Avery 已确认 09:30 到访")
access = Checkbox($access, "楼上进入条件已核实")
evidence = TextArea($evidence, "核实依据（记录不代替真实确认）")
stages = StatusSteps($derived_visit.steps, "flow")
`,
  [
    { type: 'fill', target: 'host', value: 'Mia' },
    { type: 'check', target: 'leave', value: true },
    { type: 'check', target: 'appointment', value: true },
  ],
  [
    {
      name: 'confirmed',
      state: { host: 'Mia', leave: true, appointment: true },
      derived: 'visit',
      expected: { ready: true, count: 4, next: '按预约完成上门检查' },
    },
    {
      name: 'reopened',
      state: { host: 'Mia', leave: true, appointment: true, access: false },
      derived: 'visit',
      expected: { ready: false, count: 3, next: '核实楼上进入条件' },
    },
  ],
)

export const probability = make(
  'probability',
  '检测标记之后，分母变了',
  [
    field('prevalence', 'number', 2),
    field('sensitivity', 'number', 90),
    field('falsePositive', 'number', 5),
    field('guess', 'string', ''),
    field('reveal', 'boolean', false),
  ],
  [
    calc(
      'probability',
      ({ prevalence, sensitivity, falsePositive }) => {
        const bad = (1000 * prevalence) / 100
        const good = 1000 - bad
        const tp = (bad * sensitivity) / 100
        const fp = (good * falsePositive) / 100
        const total = tp + fp
        const share = total === 0 ? null : (tp / total) * 100
        return {
          bad,
          good,
          tp,
          fp,
          total,
          share,
          label: share === null ? '没有被标记的产品' : share.toFixed(2) + '%',
          matrix: [
            {
              id: 'tp',
              name: '缺陷 → 标记',
              value: tp,
              x: 12,
              y: 35,
              labelY: 60,
              valueY: 85,
              color: '#c85d62',
            },
            {
              id: 'fn',
              name: '缺陷 → 未标记',
              value: bad - tp,
              x: 162,
              y: 35,
              labelY: 60,
              valueY: 85,
              color: '#9a6970',
            },
            {
              id: 'fp',
              name: '合格 → 误标记',
              value: fp,
              x: 12,
              y: 125,
              labelY: 150,
              valueY: 175,
              color: '#648bc4',
            },
            {
              id: 'tn',
              name: '合格 → 未标记',
              value: good - fp,
              x: 162,
              y: 125,
              labelY: 150,
              valueY: 175,
              color: '#517c81',
            },
          ].map((cell) => ({ ...cell, valueLabel: Number(cell.value.toFixed(2)).toString() })),
          distribution: [{ name: '被标记的产品', trueDefects: tp, falseAlarms: fp }],
        }
      },
      ['prevalence', 'sensitivity', 'falsePositive'],
      obj({
        bad: n,
        good: n,
        tp: n,
        fp: n,
        total: n,
        share: t('number', { nullable: true }),
        label: s,
        matrix: arr(
          obj({
            id: s,
            name: s,
            value: n,
            valueLabel: s,
            x: n,
            y: n,
            labelY: n,
            valueY: n,
            color: s,
          }),
          4,
        ),
        distribution: arr(obj({ name: s, trueDefects: n, falseAlarms: n }), 1),
      }),
    ),
  ],
  `
root = Col([Title("标记后，真的有缺陷吗？", "xl"), guess, reveal, result, controls, $reveal ? matrix : Text("查看结果后展开四格矩阵"), Caption("1000件的理论期望；允许小数，不是随机样本。红色：真实缺陷；蓝色：合格。")], 3)
guess = RadioGroup($guess, ["约90%", "约50%", "约27%", "约5%"], "先猜一猜", "pills")
reveal = Checkbox($reveal, "查看并探索结果")
result = Card([Title($reveal ? $derived_probability.label : "先选择你的直觉", "2xl"), Text($reveal ? "在所有被标记的产品中，真实缺陷所占比例" : "检出率90%，分母是真正有缺陷的产品"), $reveal ? Chart("bar", [{name:"被标记", "真实缺陷":$derived_probability.tp, "误标合格":$derived_probability.fp}], "name", ["真实缺陷", "误标合格"], "number", true, 130) : Text("先提交你的直觉，再比较两个分母")], "soft", 2, 3)
controls = Col([prevalence, sensitivity, falsePositive], 2)
prevalence = Slider($prevalence, 0, 20, 0.2, "真实缺陷率", "%")
sensitivity = Slider($sensitivity, 0, 100, 1, "缺陷检出率", "%")
falsePositive = Slider($falsePositive, 0, 20, 1, "合格误标率", "%")
matrix = Svg([@Each($derived_probability.matrix, "cell", [Rect(cell.x, cell.y, 138, 76, cell.color, "none", 0, 0.2, 8), SvgText(cell.name, cell.x, cell.labelY, 12), SvgText("期望 " + cell.valueLabel + " 件", cell.x, cell.valueY, 11)])], "0 0 312 225", "真实情况与检测结果的四格矩阵", "100%", 225)
`,
  [
    { type: 'check', target: 'reveal', value: true },
    { type: 'slide', target: 'prevalence', value: 0.2 },
  ],
  [
    {
      name: 'base-rate-drop',
      state: { prevalence: 0.2 },
      derived: 'probability',
      expected: { bad: 2, tp: 1.8, fp: 49.9, label: '3.48%' },
    },
    {
      name: 'no-flags',
      state: { prevalence: 0, falsePositive: 0 },
      derived: 'probability',
      expected: { share: null, total: 0 },
    },
  ],
)

export const travel = make(
  'travel',
  '三天旅行 · 费用与取消条件',
  [
    field('budget', 'number', 1100, { nullable: true }),
    field('pineActivity', 'number', null),
    field('bayTax', 'number', null),
    field('update', 'boolean', false),
    field('choice', 'string', 'Pine Lake'),
    field('reason', 'string', '先保留可取消的方案'),
  ],
  [
    calc(
      'travel',
      ({ budget, pineActivity, bayTax, update }) => {
        const options = [
          {
            id: 'pine',
            name: 'Pine Lake',
            base: 750,
            extra: pineActivity,
            hours: 1.5,
            cancel: '3/9 18:00 前全退',
            ready: true,
          },
          {
            id: 'bay',
            name: 'Bayhaven',
            base: 770,
            extra: bayTax,
            hours: 2,
            cancel: update ? '已过全退截止' : '口头可退 · 条件未核实',
            ready: false,
          },
        ]
        if (update) {
          options.push({
            id: 'meadow',
            name: 'Meadow Coast',
            base: 865,
            extra: 0,
            hours: 2.5,
            cancel: '3/10 18:00 前全退',
            ready: true,
          })
        }
        const cards = options.map((o) => {
          const known = o.base + (o.extra ?? 0)
          const total = o.extra === null ? null : known
          return {
            id: o.id,
            name: o.name,
            known,
            total,
            price: '$' + known + (total === null ? '+' : ''),
            remaining:
              budget === null
                ? '预算未填'
                : total === null
                  ? '仍有未知费用'
                  : '预算余 $' + (budget - total),
            hours: o.hours,
            cancel: o.cancel,
            status:
              total !== null && budget !== null && total > budget
                ? '超预算'
                : !o.ready
                  ? '取消风险'
                  : total === null
                    ? '待补报价'
                    : '条件满足',
            bar:
              budget !== null && budget > 0
                ? Math.min(100, Math.round((known / budget) * 1000) / 10)
                : 0,
          }
        })
        return {
          cards,
          recommendation:
            update && budget !== null && budget >= 865
              ? 'Meadow Coast'
              : pineActivity !== null && budget !== null && 750 + pineActivity > budget
                ? '调整预算或寻找新方案'
                : 'Pine Lake · 先补活动报价',
        }
      },
      ['budget', 'pineActivity', 'bayTax', 'update'],
      obj({
        cards: arr(
          obj({
            id: s,
            name: s,
            known: n,
            total: t('number', { nullable: true }),
            price: s,
            remaining: s,
            hours: n,
            cancel: s,
            status: s,
            bar: n,
          }),
          3,
        ),
        recommendation: s,
      }),
    ),
  ],
  `
root = Col([Title("3月12—14日 · 两人旅行", "xl"), Badge("合成报价 · 尚未预订", "info"), Title($derived_travel.recommendation, "lg"), comparisons, budget, pineActivity, bayTax, update, choice, reason, Caption("取消时刻均为 America/Los_Angeles；评估日 2027-03-06。Ridge Town 单程3.5小时，超过3小时上限。")], 3)
comparisons = Grid(@Each($derived_travel.cards, "option", Card([Title(option.name, "lg"), Title(option.price, "xl"), Badge(option.status, "warning"), Progress(option.bar, 100, "已知费用 / 预算"), Text(option.remaining), Text("单程 " + option.hours + " 小时"), Text(option.cancel)], "outline", 2, 3)), 2, 135, 2)
budget = MoneyField($budget, "总预算", "USD")
pineActivity = MoneyField($pineActivity, "Pine Lake 活动费", "USD")
bayTax = MoneyField($bayTax, "Bayhaven 税费", "USD")
update = Checkbox($update, "加入 Meadow Coast，并纳入 Bayhaven 取消截止证据")
choice = Select($choice, $update ? ["Pine Lake", "Bayhaven", "Meadow Coast"] : ["Pine Lake", "Bayhaven"], "当前倾向（不是预订）")
reason = TextArea($reason, "选择理由")
`,
  [
    { type: 'fill', target: 'bayTax', value: '46' },
    { type: 'check', target: 'update', value: true },
  ],
  [
    {
      name: 'new-evidence',
      state: { bayTax: 46, update: true },
      derived: 'travel',
      expected: { recommendation: 'Meadow Coast' },
    },
    {
      name: 'over-budget',
      state: { budget: 700, pineActivity: 50 },
      derived: 'travel',
      expected: { recommendation: '调整预算或寻找新方案' },
    },
  ],
)

export const procurement = make(
  'procurement',
  '采购组合 · 数量、预算和交期',
  [
    field('quantity', 'number', 4),
    field('budget', 'number', 3600, { nullable: true }),
    field('deadline', 'number', 12),
    field('mix', 'boolean', true),
    field('shipping', 'number', null),
    field('expedite', 'boolean', false),
  ],
  [
    calc(
      'procurement',
      ({ quantity, budget, deadline, mix, shipping, expedite }) => {
        const q = Math.round(quantity)
        const rows = []
        let pending = 0
        let rejected = 0
        for (let a = 0; a <= Math.min(q, 4); a++) {
          for (let c = 0; c <= q - a; c++) {
            const l = q - a - c
            if (l > 3 || (!mix && [a, c, l].filter((x) => x > 0).length > 1)) {
              continue
            }
            const known =
              a * 780 +
              c * 690 +
              l * 920 +
              (a ? 60 : 0) +
              (c ? (shipping ?? 0) + (expedite ? 120 : 0) : 0)
            const total = c && shipping === null ? null : known
            const arrival = Math.max(a ? 10 : 0, c ? (expedite ? 11 : 14) : 0, l ? 8 : 0)
            if (arrival > deadline || (budget !== null && known > budget)) {
              rejected++
              continue
            }
            if (total === null || budget === null) {
              pending++
              continue
            }
            rows.push({
              id: [a, c, l].join('-'),
              label: [a ? 'North × ' + a : '', c ? 'Cedar × ' + c : '', l ? 'Local × ' + l : '']
                .filter(Boolean)
                .join(' + '),
              total,
              remaining: budget - total,
              arrival,
              warranty: a + l,
              bar: budget > 0 ? Math.min(100, Math.round((total / budget) * 1000) / 10) : 0,
            })
          }
        }
        rows.sort((a, b) => a.total - b.total)
        return {
          feasible: rows.length,
          pending,
          rejected,
          headline: rows.length
            ? '$' + rows[0].total + ' · 最低确认成本'
            : pending
              ? '等待核实运费或预算'
              : '当前约束无可行方案',
          rows: rows.slice(0, 3),
        }
      },
      ['quantity', 'budget', 'deadline', 'mix', 'shipping', 'expedite'],
      obj({
        feasible: n,
        pending: n,
        rejected: n,
        headline: s,
        rows: arr(
          obj({ id: s, label: s, total: n, remaining: n, arrival: n, warranty: n, bar: n }),
          3,
        ),
      }),
    ),
  ],
  `
root = Col([Caption("设备采购 · 2027年1月"), Title($derived_procurement.headline, "2xl"), Text("可行 " + $derived_procurement.feasible + " · 待核实 " + $derived_procurement.pending + " · 不可行 " + $derived_procurement.rejected), quantity, budget, deadline, results, shipping, mix, expedite], 3)
quantity = Slider($quantity, 1, 8, 1, "需要数量", "台")
budget = MoneyField($budget, "预算", "USD")
deadline = Slider($deadline, 8, 16, 1, "1月到齐截止", "日")
results = Col(@Each($derived_procurement.rows, "option", Card([Title(option.label, "lg"), Title("$" + option.total, "xl"), Progress(option.bar, 100, "预算占用"), Text("余 $" + option.remaining + " · 1月" + option.arrival + "日到齐"), Text("两年保修 " + option.warranty + " 台")], "outline", 2, 3)), 2)
shipping = MoneyField($shipping, "Cedar 整单运费", "USD")
mix = Checkbox($mix, "允许混合供应商")
expedite = Checkbox($expedite, "Cedar 加急 $120，已确认1月11日到货")
`,
  [
    { type: 'slide', target: 'quantity', value: 5 },
    { type: 'fill', target: 'budget', value: '4200' },
    { type: 'fill', target: 'shipping', value: '80' },
    { type: 'check', target: 'expedite', value: true },
  ],
  [
    {
      name: 'five-expedited',
      state: { quantity: 5, budget: 4200, shipping: 80, expedite: true },
      derived: 'procurement',
      expected: { headline: '$3650 · 最低确认成本', feasible: 10 },
    },
    {
      name: 'unknown-freight',
      state: { deadline: 14 },
      derived: 'procurement',
      expected: { pending: 10 },
    },
  ],
)

export const launch = make(
  'launch',
  '上线排程 · 找到影响发布的前置',
  [
    field('apiDays', 'number', 4),
    field('miaAbsent', 'boolean', false),
    field('includeGuide', 'boolean', true),
  ],
  [
    calc(
      'launch',
      ({ apiDays, miaAbsent, includeGuide }) => {
        const tasks = [
          { id: 'A', name: '定义接口', owner: 'Lin', days: 2, deps: [] },
          { id: 'B', name: '实现API', owner: 'Lin', days: Math.round(apiDays), deps: ['A'] },
          { id: 'C', name: '页面设计', owner: 'Mia', days: 3, deps: [] },
          { id: 'D', name: '页面实现', owner: 'Noah', days: 4, deps: ['A', 'C'] },
          { id: 'E', name: '集成测试', owner: 'Mia', days: 2, deps: ['B', 'D'] },
          { id: 'F', name: '发布准备', owner: 'Lin', days: 1, deps: ['E'] },
          { id: 'G', name: '新手引导', owner: 'Noah', days: 2, deps: ['D'] },
        ]
        const done = {}
        const available = {}
        const dates = [5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 26, 27, 28, 29, 30]
        for (const task of tasks) {
          let start = Math.max(
            0,
            available[task.owner] ?? 0,
            ...task.deps.map((id) => done[id].end + 1),
          )
          let end = start + task.days - 1
          if (miaAbsent && task.owner === 'Mia' && start <= 6 && end >= 6) {
            start = 7
            end = start + task.days - 1
          }
          done[task.id] = { ...task, start, end }
          available[task.owner] = end + 1
        }
        let current = 'F'
        const chain = []
        while (current) {
          chain.unshift(current)
          const deps = done[current].deps
          current = deps.length
            ? deps.reduce((best, id) => (done[id].end > done[best].end ? id : best), deps[0])
            : null
        }
        const release = done.F.end
        const rows = tasks
          .filter((x) => x.id !== 'G' || includeGuide)
          .map((task, i) => {
            const x = done[task.id]
            return {
              id: x.id,
              label: x.id + ' ' + x.name,
              owner: x.owner,
              start: dates[x.start],
              end: dates[x.end],
              x: 84 + x.start * 14,
              y: 28 + i * 32,
              labelY: 49 + i * 32,
              width: x.days * 14,
              dateX: x.days >= 3 ? 88 + x.start * 14 : 88 + (x.start + x.days) * 14,
              dateLabel: x.days >= 3 ? dates[x.start] + '–' + dates[x.end] : String(dates[x.end]),
              dateColor: x.days >= 3 ? '#ffffff' : 'currentColor',
              color: chain.includes(x.id) ? '#c66e67' : '#648bc4',
            }
          })
        return {
          release: '4月' + dates[release] + '日',
          slack: 9 - release,
          chain: chain.join(' → '),
          rows,
        }
      },
      ['apiDays', 'miaAbsent', 'includeGuide'],
      obj({
        release: s,
        slack: n,
        chain: s,
        rows: arr(
          obj({
            id: s,
            label: s,
            owner: s,
            start: n,
            end: n,
            x: n,
            y: n,
            labelY: n,
            width: n,
            dateX: n,
            dateLabel: s,
            dateColor: s,
            color: s,
          }),
          7,
        ),
      }),
    ),
  ],
  `
root = Col([Caption("上线控制台 · 目标4月16日"), summary, gantt, apiDays, miaAbsent, includeGuide, Caption("工作日排程；人员同一时间只做一项任务。请假日不拆分任务，任务需连续可用工作日。实际完成状态未改变。")], 3)
summary = Card([Title($derived_launch.release, "3xl"), Badge("目标余量 " + $derived_launch.slack + " 工作日", $derived_launch.slack < 0 ? "danger" : "success"), Text("关键依赖 " + $derived_launch.chain)], "soft", 2, 3)
gantt = Svg([SvgText("4/5", 84, 16, 11), SvgText("4/12", 154, 16, 11), SvgText("4/19", 224, 16, 11), @Each($derived_launch.rows, "task", [SvgText(task.label, 0, task.labelY, 12), Rect(task.x, task.y, task.width, 23, task.color, "none", 0, 1, 4), SvgText(task.dateLabel, task.dateX, task.labelY, 12, task.dateColor)])], "0 0 300 265", "工作日甘特图，红色为影响发布的依赖链", "100%", 265)
apiDays = Slider($apiDays, 3, 8, 1, "B 实现API工期", "工作日")
miaAbsent = Checkbox($miaAbsent, "Mia 4月13日不可工作")
includeGuide = Checkbox($includeGuide, "保留可选G（发布不必等它）")
`,
  [
    { type: 'slide', target: 'apiDays', value: 6 },
    { type: 'check', target: 'miaAbsent', value: true },
  ],
  [
    {
      name: 'api-delay',
      state: { apiDays: 6, miaAbsent: true },
      derived: 'launch',
      expected: { release: '4月19日', slack: -1, chain: 'A → B → E → F' },
    },
    {
      name: 'remove-optional',
      state: { apiDays: 6, miaAbsent: true, includeGuide: false },
      derived: 'launch',
      expected: { release: '4月19日' },
    },
  ],
)

export const queue = make(
  'queue',
  '排队实验 · 看见每个人的等待',
  [
    field('clock', 'number', 0, { scope: 'view' }),
    field('counters', 'number', 1),
    field('speed', 'number', 1),
    field('surge', 'boolean', false),
    field('person', 'number', 1, { scope: 'view' }),
  ],
  [
    calc(
      'queue',
      ({ clock, counters, speed, surge, person }) => {
        const arrivals = [0, 0, 1, 2, 2, 3, 4, 4, 6, 7, 8, 8, 10, 11, 12]
        const services = [3, 2, 4, 3, 2, 4, 3, 2, 4, 3, 2, 3, 4, 2, 3]
        const people = arrivals.map((arrival, i) => ({ id: i + 1, arrival, service: services[i] }))
        if (surge) {
          for (let i = 16; i <= 20; i++) {
            people.push({ id: i, arrival: 6, service: 3 })
          }
        }
        people.sort((a, b) => a.arrival - b.arrival || a.id - b.id)
        function run(count) {
          const free = Array(count).fill(0)
          const rows = people.map((p) => {
            let counter = 0
            for (let i = 1; i < count; i++) {
              if (free[i] < free[counter]) {
                counter = i
              }
            }
            const start = Math.max(p.arrival, free[counter])
            const end = start + p.service / speed
            free[counter] = end
            return { ...p, start, end, counter: counter + 1, wait: start - p.arrival }
          })
          return {
            rows,
            mean: rows.reduce((a, p) => a + p.wait, 0) / rows.length,
            max: Math.max(...rows.map((p) => p.wait)),
            end: Math.max(...free),
          }
        }
        const a = run(1)
        const b = run(2)
        const current = run(Math.round(counters))
        const waiting = current.rows.filter((p) => p.arrival <= clock && p.start > clock)
        const serving = current.rows.filter((p) => p.start <= clock && p.end > clock)
        const left = current.rows.filter((p) => p.end <= clock)
        const selected = current.rows.find((p) => p.id === Math.round(person)) ?? current.rows[0]
        return {
          mean: Number(current.mean.toFixed(2)),
          max: Number(current.max.toFixed(2)),
          end: Number(current.end.toFixed(2)),
          waiting: waiting.map((p) => '#' + p.id).join(' · ') || '无人等待',
          waitingCount: waiting.length,
          left: left.length,
          future: current.rows.filter((p) => p.arrival > clock).length,
          slots: Array.from({ length: Math.round(counters) }, (_, i) => {
            const p = serving.find((p) => p.counter === i + 1)
            return {
              id: 'counter' + i,
              label: '柜台 ' + (i + 1),
              person: p ? '#' + p.id : '空闲',
              x: 10 + i * 145,
              labelX: 25 + i * 145,
              color: p ? '#4f9b91' : '#718096',
            }
          }),
          comparison: [
            { name: '1个柜台', average: Number(a.mean.toFixed(2)) },
            { name: '2个柜台', average: Number(b.mean.toFixed(2)) },
          ],
          selected:
            '#' +
            selected.id +
            ' · 到达 ' +
            selected.arrival +
            ' → 开始 ' +
            Number(selected.start.toFixed(2)) +
            ' → 离开 ' +
            Number(selected.end.toFixed(2)),
          wait: Number(selected.wait.toFixed(2)),
          waitWidth: selected.wait * 4,
          serviceX: 20 + selected.wait * 4,
          serviceWidth: (selected.service / speed) * 4,
        }
      },
      ['clock', 'counters', 'speed', 'surge', 'person'],
      obj({
        mean: n,
        max: n,
        end: n,
        waiting: s,
        waitingCount: n,
        left: n,
        future: n,
        slots: arr(obj({ id: s, label: s, person: s, x: n, labelX: n, color: s }), 2),
        comparison: arr(obj({ name: s, average: n }), 2),
        selected: s,
        wait: n,
        waitWidth: n,
        serviceX: n,
        serviceWidth: n,
      }),
    ),
  ],
  `
root = Col([Title("服务大厅 · 第 " + $clock + " 分钟", "xl"), clock, hall, Badge("等待 " + $derived_queue.waitingCount + " 人 · 已离开 " + $derived_queue.left + " · 未到达 " + $derived_queue.future, "info"), Text($derived_queue.waiting), counters, speed, surge, summary, person, journey, Caption("FCFS，同刻到达按编号；全程指标与当前时刻状态分别计算。新增16—20号排在第6分钟原有9号之后。")], 3)
clock = Playback($clock, 0, 90, 1, "模拟时钟", 800)
hall = Svg([@Each($derived_queue.slots, "slot", [Rect(slot.x, 8, 132, 76, slot.color, "none", 0, 0.25, 8), SvgText(slot.label, slot.labelX, 33, 14), SvgText(slot.person, slot.labelX, 63, 22)])], "0 0 300 94", "当前柜台与服务中的顾客", "100%", 94)
counters = Slider($counters, 1, 2, 1, "柜台数量", "个")
speed = Slider($speed, 1, 2, 0.25, "服务速度", "倍")
surge = Checkbox($surge, "第6分钟再加入5人，每人服务3分钟")
summary = Card([Title("全程平均等待 " + $derived_queue.mean + " 分钟", "lg"), Text("最长 " + $derived_queue.max + " · 最后离开 " + $derived_queue.end), Chart("bar", @Each($derived_queue.comparison, "c", {name:c.name,"平均等待":c.average}), "name", ["平均等待"], "number", false, 140)], "soft", 2, 3)
person = Slider($person, 1, 15, 1, "查看原顾客", "号")
journey = Col([Text($derived_queue.selected), Text("等待 " + $derived_queue.wait + " 分钟"), Svg([Rect(20, 8, $derived_queue.waitWidth, 22, "#d9ae57"), Rect($derived_queue.serviceX, 8, $derived_queue.serviceWidth, 22, "#4f9b91")], "0 0 300 40", "个人等待（黄色）与服务（绿色）时长", "100%", 40)], 1)
`,
  [
    ...Array.from({ length: 6 }, () => ({ type: 'click', target: 'clock:next' })),
    { type: 'slide', target: 'counters', value: 2 },
    { type: 'check', target: 'surge', value: true },
  ],
  [
    {
      name: 'surge-at-six',
      state: { clock: 6, surge: true },
      derived: 'queue',
      expected: { mean: 22.8, max: 44, waitingCount: 11, left: 2 },
    },
    {
      name: 'two-counters-surge',
      state: { clock: 6, surge: true, counters: 2 },
      derived: 'queue',
      expected: { mean: 7.95, max: 16, waitingCount: 8 },
    },
  ],
)

const roomRecords = [
  { id: 'desk', label: '书桌', x: 0.2, y: 2.1, w: 1.4, h: 0.7, rotated: false },
  { id: 'sofa', label: '大沙发', x: 0.2, y: 0.3, w: 2.2, h: 0.9, rotated: false },
  { id: 'shelf', label: '书架', x: 3.5, y: 1.2, w: 0.3, h: 0.8, rotated: false },
]
const roomChanged = (id, patch) =>
  roomRecords.map((row) => (row.id === id ? { ...row, ...patch } : { ...row }))
export const room = make(
  'room',
  '空间实验 · 保留A，调整大沙发B',
  [
    field('plan', 'string', 'A'),
    field('selected', 'string', 'sofa', { scope: 'view' }),
    field('furnitureB', 'array', roomRecords, {
      maxItems: 3,
      items: obj({ id: s, label: s, x: n, y: n, w: n, h: n, rotated: b }),
    }),
  ],
  [
    calc(
      'room',
      ({ plan, furnitureB, selected }) => {
        const isB = plan === 'B'
        const baseline = [
          { id: 'desk', label: '书桌', x: 0.2, y: 2.1, w: 1.4, h: 0.7, rotated: false },
          { id: 'sofa', label: '沙发 A', x: 0.2, y: 0.3, w: 1.8, h: 0.8, rotated: false },
          { id: 'shelf', label: '书架', x: 3.5, y: 1.2, w: 0.3, h: 0.8, rotated: false },
        ]
        const furniture = (isB ? furnitureB : baseline).map((f) => ({
          ...f,
          w: f.rotated ? f.h : f.w,
          h: f.rotated ? f.w : f.h,
        }))
        const door = { x: 3.1, y: 0, w: 0.9, h: 0.9 }
        const heat = { x: 1, y: 2.8, w: 2, h: 0.2 }
        const overlaps = (a, b) =>
          a.x < b.x + b.w - 1e-8 &&
          a.x + a.w > b.x + 1e-8 &&
          a.y < b.y + b.h - 1e-8 &&
          a.y + a.h > b.y + 1e-8
        const faults = []
        for (const f of furniture) {
          if (f.x < 0 || f.y < 0 || f.x + f.w > 4 + 1e-8 || f.y + f.h > 3 + 1e-8) {
            faults.push(f.label + '越界')
          }
          if (overlaps(f, door)) {
            faults.push(f.label + '占开门区')
          }
          if (overlaps(f, heat)) {
            faults.push(f.label + '占散热区')
          }
        }
        for (let i = 0; i < furniture.length; i++) {
          for (let j = i + 1; j < furniture.length; j++) {
            if (overlaps(furniture[i], furniture[j])) {
              faults.push(furniture[i].label + '与' + furniture[j].label + '重叠')
            }
          }
        }
        let mat = null
        for (const [mw, mh] of [
          [1.8, 0.65],
          [0.65, 1.8],
        ]) {
          for (let x = 0; x <= 4 - mw + 1e-8 && !mat; x += 0.1) {
            for (let y = 0; y <= 3 - mh + 1e-8 && !mat; y += 0.1) {
              const candidate = { x, y, w: mw, h: mh }
              if (![...furniture, door, heat].some((f) => overlaps(candidate, f))) {
                mat = candidate
              }
            }
          }
          if (mat) {
            break
          }
        }
        // Configuration-space BFS for a translating, axis-aligned 0.6m square.
        // Every edge tests the entire swept square, not just the endpoint pixels.
        const obstacles = [...furniture, heat]
        const desk = furniture.find((f) => f.id === 'desk')
        const grid = 0.1
        const radius = 0.3
        const clear = (x, y, nx = x, ny = y) => {
          const box = {
            x: Math.min(x, nx) - radius,
            y: Math.min(y, ny) - radius,
            w: 0.6 + Math.abs(x - nx),
            h: 0.6 + Math.abs(y - ny),
          }
          return (
            box.x >= -1e-8 &&
            box.y >= -1e-8 &&
            box.x + box.w <= 4 + 1e-8 &&
            box.y + box.h <= 3 + 1e-8 &&
            !obstacles.some((o) => overlaps(box, o))
          )
        }
        const start = [35, 3]
        const key = (x, y) => x + ',' + y
        const parents = {}
        const frontier = []
        if (clear(start[0] * grid, start[1] * grid)) {
          frontier.push(start)
          parents[key(...start)] = null
        }
        let found = null
        for (let head = 0; head < frontier.length; head++) {
          const [gx, gy] = frontier[head]
          const x = gx * grid
          const y = gy * grid
          if (
            desk &&
            x >= desk.x + radius - 1e-8 &&
            x <= desk.x + desk.w - radius + 1e-8 &&
            y >= desk.y - 0.4 - 1e-8 &&
            y <= desk.y - radius + 1e-8
          ) {
            found = [gx, gy]
            break
          }
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = gx + dx
            const ny = gy + dy
            const k = key(nx, ny)
            if (
              nx < 3 ||
              nx > 37 ||
              ny < 3 ||
              ny > 27 ||
              Object.hasOwn(parents, k) ||
              !clear(x, y, nx * grid, ny * grid)
            ) {
              continue
            }
            parents[k] = [gx, gy]
            frontier.push([nx, ny])
          }
        }
        const points = []
        for (let p = found; p; p = parents[key(...p)]) {
          points.unshift(p)
        }
        const bends = points.filter(
          (p, i) =>
            i === 0 ||
            i === points.length - 1 ||
            p[0] - points[i - 1][0] !== points[i + 1][0] - p[0] ||
            p[1] - points[i - 1][1] !== points[i + 1][1] - p[1],
        )
        const route = faults.length === 0 && !!found
        return {
          area: Number(furniture.reduce((sum, f) => sum + f.w * f.h, 0).toFixed(2)),
          status: faults.length ? faults.join('；') : '无家具碰撞',
          valid: faults.length === 0,
          route,
          routeLabel: route ? '60cm通路 · 网格模型通过' : '60cm通路 · 未找到',
          routePath: route
            ? bends
                .map((p, i) => (i ? 'L' : 'M') + (10 + p[0] * 7) + ',' + (220 - p[1] * 7))
                .join(' ')
            : 'M0,0',
          routeLength: route ? Number(((points.length - 1) * grid).toFixed(2)) : 0,
          mat: mat ? '可放1.8 × 0.65m瑜伽垫' : '10cm网格未找到垫位',
          shapes: furniture.map((f) => ({
            id: f.id,
            label: f.label,
            x: 10 + f.x * 70,
            y: 10 + (3 - f.y - f.h) * 70,
            width: f.w * 70,
            height: f.h * 70,
            labelX: 14 + f.x * 70,
            labelY: 26 + (3 - f.y - f.h) * 70,
            color: f.id === 'sofa' ? '#a384b8' : '#729db7',
            stroke: isB && f.id === selected ? '#c56126' : '#48576b',
            strokeWidth: isB && f.id === selected ? 3 : 1,
          })),
          matShape: mat
            ? {
                x: 10 + mat.x * 70,
                y: 10 + (3 - mat.y - mat.h) * 70,
                width: mat.w * 70,
                height: mat.h * 70,
              }
            : { x: 0, y: 0, width: 0, height: 0 },
        }
      },
      ['plan', 'furnitureB', 'selected'],
      obj({
        area: n,
        status: s,
        valid: b,
        route: b,
        routeLabel: s,
        routePath: s,
        routeLength: n,
        mat: s,
        shapes: arr(
          obj({
            id: s,
            label: s,
            x: n,
            y: n,
            width: n,
            height: n,
            labelX: n,
            labelY: n,
            color: s,
            stroke: s,
            strokeWidth: n,
          }),
          3,
        ),
        matShape: obj({ x: n, y: n, width: n, height: n }),
      }),
    ),
  ],
  `
root = Col([Title("4 × 3m 空间实验", "xl"), plan, layout, Badge($derived_room.routeLabel, $derived_room.route ? "success" : "warning"), Badge($derived_room.status, $derived_room.valid ? "success" : "danger"), Text("家具占地 " + $derived_room.area + " m² · " + $derived_room.mat), $plan == "B" ? controls : Text("A 保留初始位置；切到B调整2.2×0.9m大沙发。"), Caption("近似模型：10cm网格，60cm方形身体连续扫掠，从门内(3.5,0.3)到书桌南侧30–40cm接近带。绿色为收起瑜伽垫时的路线；垫位另算。")], 3)
plan = RadioGroup($plan, ["A", "B"], "布局方案", "pills")
layout = Svg([Rect(10, 10, 280, 210, "#f5f3eb", "#54677b", 2), Rect(227, 157, 63, 63, "#e1c87b", "none", 0, 0.5), Rect(80, 10, 140, 14, "#a2cad9"), Rect($derived_room.matShape.x, $derived_room.matShape.y, $derived_room.matShape.width, $derived_room.matShape.height, "#90bba0", "#48745c", 1, 0.3), @Each($derived_room.shapes, "item", [Rect(item.x, item.y, item.width, item.height, item.color, item.stroke, item.strokeWidth, 0.85, 2), SvgText(item.label, item.labelX, item.labelY, 12, "#172a3d")]), Path($derived_room.routePath, "none", "#20835c", 5), SvgText("北 ↑ · 4m", 110, 8, 9), SvgText("原点(0,0) · 西南", 10, 239, 10), SvgText("门", 266, 208, 12)], "0 0 300 245", "等比例房间，橙框为选中家具，绿线为60cm网格通路", "100%", 245)
controls = Col([selected, roomX, roomY, roomRotate], 2)
selected = Select($selected, [{value:"sofa",label:"大沙发"},{value:"desk",label:"书桌"},{value:"shelf",label:"书架"}], "编辑B中的家具")
roomX = RecordField($furnitureB, $selected, "x", "西南角 x", "m")
roomY = RecordField($furnitureB, $selected, "y", "西南角 y", "m")
roomRotate = RecordField($furnitureB, $selected, "rotated", "旋转90°")
`,
  [
    { type: 'select', target: 'plan', value: 'B' },
    { type: 'fill', target: 'roomY', value: '1.15' },
  ],
  [
    {
      name: 'larger-sofa',
      state: { plan: 'B' },
      derived: 'room',
      expected: { area: 3.2, valid: true, route: true },
    },
    {
      name: 'blocked-door',
      state: { plan: 'B', furnitureB: roomChanged('sofa', { x: 2.5 }) },
      derived: 'room',
      expected: { valid: false, route: false },
    },
    {
      name: 'blocked-route-without-collision',
      state: { plan: 'B', furnitureB: roomChanged('sofa', { y: 1.15 }) },
      derived: 'room',
      expected: { valid: true, route: false },
    },
    {
      name: 'baseline-preserved',
      state: { plan: 'A', furnitureB: roomChanged('sofa', { x: 2.5 }) },
      derived: 'room',
      expected: { area: 2.66, valid: true, route: true },
    },
  ],
)

export const referenceFixtures = [household, travel, procurement, launch, probability, queue, room]
export default referenceFixtures
