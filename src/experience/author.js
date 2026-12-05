import { Problem } from '../store.js'
import { describeOperationTool, experienceToolName } from './tools.js'
import { z } from 'zod'
import {
  getAuthorPackage,
  library,
  catalogGroups,
  RUNTIME,
  CATALOG,
  FORMAT,
  LIMITS,
} from './catalog.js'
import { POLICY } from './policy.js'
import { readBootstrap } from '../standards.js'
import { patterns, patternIndex } from './author-patterns.js'
import { experienceRelease } from './release.js'
import { CALC_RUNTIME, CALC_LIMITS } from './calculation-contract.js'
import { calculationExample } from './calculation-example.js'
const saveModel = {
  recalculation: 'immediate',
  persistence: 'explicit-host-save',
  persistentScopes: ['personal', 'workspace'],
  ephemeralScope: 'view',
  previewWrites: false,
}
const presentationGuidance = {
  TaskRef: {
    use: 'Show the real authorized Workspace task title, status and due date beside the current next step. Pass a declared task source ID and optionally its matching task.complete action ID. Host refresh and explicit completion remain separate from local records.',
    avoid:
      'Never copy Task state into a Checkbox, static caption or page State. Never publish the example fixture ID; read and bind the actual task. Preview records would-dispatch only; it cannot complete the task.',
  },
  FactRow: {
    use: 'Show the few facts that change the decision. In a comparison, let readers find the other candidates and their decisive differences before opening fields.',
    avoid:
      'Do not give every source field an equal-height row or fill the first screen with one candidate’s properties.',
  },
  InlineEdit: {
    use: 'Make the current fact its local editing entry. Group one natural update, not a separate row for every field or a distant duplicate edit list. Use context for the object name when titles repeat or the editor spans columns. Closing neither saves nor undoes.',
    avoid:
      'Do not hide the main exploration parameter, the decisive comparison or the next action inside the editor. Use a directly visible control when changing that value is the reader’s main task.',
  },
  ObjectPanel: {
    use: 'Keep identity, decisive differences, real constraints and next action readable across candidates. Open a relevant field locally at a useful width. Use wider space for comparison when it helps.',
    avoid:
      'Do not render every candidate’s source record before showing the next candidate, or squeeze an entire form into a comparison column. Active blockers stay visible; an outer editor is optional.',
  },
  MoneyField: {
    use: 'Enter an exact monetary amount, including a confirmed zero. Clearing a nullable amount means unknown; every dependent balance and recommendation must reflect that.',
    avoid:
      'Do not replace an exact budget with a coarse slider, or let a warning coexist with a numeric balance calculated from unknown as zero.',
  },
  NullableField: {
    use: 'Enter a precise measurement or count. Choose nullability and domain bounds deliberately; show the result beside the parameter.',
    avoid:
      'Do not silently calculate with an initial or fallback value after the displayed value becomes unknown or invalid.',
  },
  Slider: {
    use: 'Explore a bounded continuous or stepped parameter when movement itself helps understanding. Offer precise entry for values the reader needs to set exactly.',
    avoid:
      'Do not make a coarse slider the only way to enter a real budget, date, amount or count. Never claim an arbitrary requested number was accepted if the step rounded it.',
  },
}
const mechanismIndex = [
  {
    relationship: 'A real task alongside local facts and verification',
    groups: ['data', 'controls'],
    inspect: ['TaskRef', 'InlineEdit'],
    example: 'task-linked',
  },
  {
    relationship: 'Time, current stage and what blocks progress',
    groups: ['data'],
    inspect: ['DateStamp', 'StatusSteps', 'Timeline'],
    example: 'action-home',
  },
  {
    relationship: 'Decisive differences between active objects',
    groups: ['layout', 'data', 'controls'],
    inspect: ['Grid', 'ObjectPanel', 'InlineEdit'],
    example: 'object-comparison',
  },
  {
    relationship: 'Quantity, threshold or space changes under input',
    groups: ['drawing', 'controls'],
    inspect: ['Svg', 'NullableField', 'MoneyField', 'Slider'],
    example: 'parameter-calculator',
  },
  {
    relationship: 'Read a conclusion and verify its evidence',
    groups: ['text', 'layout'],
    inspect: ['Quote', 'Disclosure'],
    example: 'evidence-index',
  },
]
export const authorSchemas = {
  'design-start': z
    .object({
      intent: z.string().min(1).max(3000),
      contentId: z.uuid().optional(),
      groups: z
        .array(z.enum(Object.keys(catalogGroups)))
        .max(8)
        .optional(),
    })
    .strict(),
  'experience-catalog': z
    .object({
      groups: z
        .array(z.enum(Object.keys(catalogGroups)))
        .max(8)
        .optional(),
      component: z.string().max(80).optional(),
      example: z.enum(Object.keys(patterns)).optional(),
    })
    .strict(),
}
export function experienceAuthor(store, workspace, principal, operation, raw) {
  const input = authorSchemas[operation].parse(raw)
  if (operation === 'experience-catalog') {
    if (input.example) {
      return {
        runtime: RUNTIME,
        catalog: CATALOG,
        example: input.example,
        saveModel,
        ...patterns[input.example],
        previewRequest: {
          target: { kind: 'example', example: input.example },
          width: 390,
          theme: 'light',
        },
      }
    }
    if (input.component) {
      const c = library.toJSONSchema().$defs[input.component]
      if (!c) {
        throw Object.assign(new Problem(404, 'Component is unavailable. Use available groups.'), {
          operationCode: 'COMPONENT_NOT_FOUND',
          retryable: false,
        })
      }
      return {
        runtime: RUNTIME,
        catalog: CATALOG,
        component: input.component,
        schema: c,
        ...(presentationGuidance[input.component]
          ? { guidance: presentationGuidance[input.component] }
          : {}),
      }
    }
    return {
      ...getAuthorPackage(input.groups ?? Object.keys(catalogGroups)),
      saveModel,
      examples: patternIndex,
    }
  }
  const content = input.contentId
    ? store.experience.document(workspace, { contentId: input.contentId })
    : null
  return {
    release: experienceRelease,
    format: FORMAT,
    runtime: RUNTIME,
    catalog: CATALOG,
    policy: POLICY,
    limits: LIMITS,
    intent: input.intent,
    startHere:
      'Name the reader’s next decision, then choose a relationship below. For comparisons, sketch the current judgment first, then candidates and deciding differences before editing details; do not turn the sketch into every field in two columns. Inspect one relevant previewRequest, then request its artifact or needed schemas from workpane_experience_catalog. Reuse the mechanism, not the domain or layout. Example screenshots cannot verify your own draft.',
    mechanisms: mechanismIndex,
    examples: patternIndex,
    workspace: store.getWorkspace(workspace, 0),
    current: content,
    principles: [
      '先给当前判断、后果和直达下一步，再展开依据；不把所有未知列成同级摘要。先设计，再预览。',
      '比较只并置多个候选的决定性差异，关联条件一起看，不限定表格或卡片。手机窄列用短值和易读日期；长来源、精确时区在对应展开中，活跃阻碍始终可见。',
      '同一事实在原处阅读与编辑，不另铺重复编辑列表。一次自然更新一组，别逐字段造等高行；展开明确所属对象context。主试算与结果相邻，金额数量可精确录入。',
      '缺项只说明一次根因。未知为null，零是已知零；检查清空、0、边界及确认后撤回。数字、摘要、状态与下一步同步，不沿用已失效证据的完整结论。',
      '活跃真实Task用TaskRef在相关操作旁显示宿主状态，不抄完成文案或藏进编辑区；本地核实不等于Task完成。历史来源标日期，保存由宿主负责。',
      'Policy反驳初稿：读者能否先找到判断，再就地推进？实看首屏、展开归属、反馈和关闭重开；维护保留用户值，发布固定回读，未测项如实说明。',
    ],
    guide: readBootstrap(),
    authorPackage: getAuthorPackage(input.groups ?? Object.keys(catalogGroups)),
    presentationGuidance,
    calculation: {
      runtime: CALC_RUNTIME,
      limits: CALC_LIMITS,
      example: calculationExample,
      contract:
        'Pure JavaScript function expression (inputs object -> strict JSON). Only listed declared state inputs are available. No host I/O, network, clock, random, modules or side effects. Use explicit seeds/dates as inputs. Calculations cannot depend on one another; return related results together. Read $derived_<id> outputs in UI; never declare or edit that reserved binding. All outputs must match the recursive output schema and collection bounds. Every input generation is calculated atomically in a Worker; preview waits for the current result.',
    },
    saveModel,
    previewTargets:
      'Read each capture frame’s distinct visible targets. Open a disclosure and recapture to discover its fields. Named statements are stable source anchors; inline IDs such as more.1 are current-source preview targets only. Rediscover them after source edits. Do not infer an input target from its saved State field name.',
    workflow: [
      'experience-catalog',
      'experience-capture',
      'experience-draft',
      'experience-read',
      'experience-patch',
      'experience-capture',
      'experience-review',
      'experience-commit',
    ],
    reviewBatch:
      'For each pending visual group or calculation record a concrete risk, simpler alternative or observed changed-input chain. Check all related current summaries, status and next steps, not only the numeric result. Requested examples include short qa counterexamples; do not copy these author notes into the page. Batch reviews:[{scope,reflection},...] at one expectedVersion; final is separate with actual previewEvidence. An error label alone does not establish safe dependent results. In MCP, put these fields inside input.',
    tools: {
      draft: experienceToolName('experience-draft'),
      capture: experienceToolName('experience-capture'),
      catalog: experienceToolName('experience-catalog'),
      describe: describeOperationTool,
    },
    note: 'Only this deployed catalog is valid. Use extra capability groups on demand; render locally with no model backend. A draft can be diagnosed before final review. Never send real Task actions from preview.',
  }
}
