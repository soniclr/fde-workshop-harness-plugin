// A read model for the conversation. A suggested focus never advances the
// recorded stage, approves a result, or changes a project's agreed endpoint.
import { fieldCoach } from './field-coach.js'
import { needsPermissionReview } from './permission-review.js'
import { isActualValidation, validationResult } from './validation-state.js'
import { validationCoverage } from './current-progress.js'
import { currentProfessionalArtifacts, deriveEngagement } from './engagement.js'
import { readAttentionLifecycle } from './attention-lifecycle.js'
import { projectMatters } from './project-matters.js'

const stages = ['调查与范围', '技术策略与系统设计', '编写与集成', '验证与解除阻塞', '生产部署', '推动采用', '沉淀复用']
const [discover, design, build, verify, deploy, adopt, reuse] = stages
const topics = {
  discovery: ['现场调研', '请从近期真实案例梳理谁在做、现在怎么做、在哪一步卡住以及造成的影响，拟出能核实这些判断的访谈提纲。'],
  value: ['验证业务价值', '请选一个与目标相关的业务指标，比较改造前后的样本、时间段、单位、口径和来源。缺数据先设计采样办法，口径不同不算收益，不能把变化直接归因于改造。'],
  adoption: ['跟进客户采用', '请追踪真实用户在业务现场能否独立完成一次工作，梳理原话、使用障碍、异常时谁接手及回访安排。演示和验收都不能证明客户已在使用。'],
  reuse: ['沉淀复用', '请从已有成果中提炼一项脱敏的行业知识、解决方案、通用组件或工作方法，写清适用与禁用边界、复验步骤和已知试用结果。未试用请保留未知，不自动共享。']
}

// Only fixed instructions go into outgoing messages. Even a project title,
// contact name or saved action may contain untrusted third-party text.
const actions = {
  ...topics,
  prepare: ['整理已有依据','请只读整理现有依据，列出等回复时能先准备的一件事。尊重已约定的跟进日期和暂缓提醒，不催办、不写入。'],
  choose: ['选择要继续的工作','请列出本期相互独立的案例或范围，各用一行说明可核对的事实和缺口。先让我选择这次要处理的对象，不能按最近时间代选，也不能把不同对象的结果合并。'],
  match: ['核实指标适用范围','请对照本期客户采用记录和指标样本，检查是否同一场景、版本、人群和口径。只问一项关键差异。未经本人明确核实，不能关联或宣称成效。本人核实后，准备修订原成果，用 source_refs 保留对应记录的版本。'],
  outcome: ['明确本期交付', '请结合业务问题给出本期可以交回的成果选项，说明谁来核对、用什么观察结果判断完成。先讨论边界，不假定客户已同意。'],
  interview: ['准备访谈提纲', '请先针对当前业务拟三道可直接使用的访谈问题，分别追问最近实例、最费时的环节和异常处理，说明该找哪类人核实。'],
  process: ['梳理现状流程', '请沿实际案例画出从输入到结果的现状流程，标明经手人、系统、交接、返工和人工兜底，分开已知事实和待核实的断点。'],
  cases: ['从案例找痛点', '请从最近一次真实业务还原使用者、处理步骤、耗时或错误影响，找出最值得核实的痛点。没有案例就先帮我选一类样本，不编造案例。'],
  findings: ['提炼调研发现', '请从访谈和现状流程中提炼有来源的调研发现，区分观察、推测、影响、限制和待确认问题，形成符合本期目标的报告草稿。'],
  constraints: ['梳理现有限制', '请核对系统和流程中的限制，说明哪些会改变本期结论，可以找谁、用哪条实际案例确认。'],
  counterexample: ['寻找反例', '请对本期关键结论提出一个可能的反例，说明用什么现场材料能核实或推翻这个判断。'],
  conditions: ['调查使用条件', '请查清客户现场的运行环境、支持责任与退出条件怎样影响本期方案，区分已知限制和待核实的假设。'],
  compare: ['比较候选场景', '请按业务影响、可验证性、许可和使用条件比较有依据的场景。只有一个场景就核对其前提，不凭高分绕过权限。'],
  scope: ['明确验收边界', '请对照有效需求版本，给出本轮最小范围、暂不处理的例外和可复查的验收样例，指出还需要谁决定。'],
  options: ['比较方案取舍', '请用同一案例比较只改流程和增加技术提示，各自能省哪一步、代价多大、遇到例外谁接手。说说哪条证据会改变建议，保留待定项。'],
  roles: ['划分人机职责', '请列出哪些环节可由助手处理、哪些须人工核对、出错时退回给谁，并用一条异常路径检查分工。'],
  interface: ['梳理接口约束', '请整理系统间的数据流、输入输出、权限、失败处理和待核实的接口约束，不索取真实密钥。'],
  costs: ['测算方案成本', '请按已知工作量、单价、用量和周期拆开一次性与持续成本，保留未知项并标明测算假设，不能代替正式报价。'],
  contract: ['核对商务边界', '请核对方案与本期约定的范围、交回方式、验收依据和商务条件，列出要向有权角色澄清的差异，不推定已签约。'],
  implement: ['拆解最小实现', '请把本轮已确认范围拆成可运行的最短流程，明确固定的需求版本、实现入口、接口依赖和检查样例。范围待定时先核对取舍。'],
  changes: ['核对本版改动', '请沿当前实现与固定需求版本对照本轮变化，列出已覆盖和还要验证的部分，避免自动追随最新版需求。'],
  plan: ['设计验收案例', '请沿本轮范围列出正常、异常及需转人工的验收案例，分别给出输入、预期输出和所需环境。计划不能当成已运行。'],
  evidence: ['对照实际输出', '请按同一个实现、资料、环境和配置比对预期与原始输出。缺实测时说明如何取得证据，不把样例当运行结果。'],
  repair: ['分析失败原因', '请从当前仍有缺口的检查结果还原失败案例，区分已知现象和可能原因，沿原修复行动说明怎么复现、修复和复测。'],
  retest: ['设计复测', '请沿原失败案例和修复版本，设计同条件复测及回归检查，保留之前的失败证据，不沿用旧结论。'],
  readiness: ['核对上线条件', '请按本期约定核对是否需要上线，梳理适用版本、实际验证、发布许可、目标环境、运行支持和退出条件，不执行部署。'],
  recovery: ['推演异常恢复', '请从现有运行和异常记录推演失败时的停止条件、人工接手、恢复步骤和复查依据，不执行任何操作。'],
  handover: ['梳理交接缺口', '请按本期交回范围核对交接材料、接手人、启动方法、已知限制和未决项，区分备好材料、实际交接与客户验收。'],
  observe: ['设计试用任务', '请设计一次由真实使用者独立完成的工作任务，列出观察点、异常接手和回访问题，不把试用计划当实际采用。'],
  barrier: ['分析使用障碍', '请从真实使用反馈找出卡在哪一步，区分数据、工具、流程与培训问题，提出可以小范围验证的改进和回访计划。'],
  boundary: ['划定复用边界', '请把可迁移部分与客户特有的数据、权限和假设分开，列出适用条件、反例和脱敏要求，不跨项目写入或共享。'],
  library: ['查复用库', '请只读查询当前空间复用库中已经收录的摘要，按本期业务问题解释哪些做法值得借鉴、哪些条件不适用。没有匹配就说明原因，不读取其他项目原件，不复制或写入。'],
  trial: ['设计复验案例', '请针对拟复用内容，给出一条适用案例和一条不适用案例，写清新环境需要重新验证的前提与判据。没有真实试用记录就保留未知。'],
  decision: ['准备决策问题', '请从本期未决事项中找出最影响推进的一项，整理给有权角色的选择、各自影响和待确认条件。附条件回复还要核实条件，不代发消息。'],
  blocked: ['分析受阻原因', '请优先分析本期受阻事项，指出具体依赖、谁能解决和恢复条件，区分现在可做与必须等待的部分。'],
  waiting: ['准备跟进问题', '请沿本期仍在等待的原行动，整理要向谁核实什么和一段可用的跟进提问。只起草，不发送，也不重复新建行动。'],
  follow: ['继续原行动', '请沿本期已有行动核对实际进展、还缺的依据和下一步接手人。只问有变化的部分，不重复创建行动或代为确认完成。'],
  preserved: ['核对遗留影响', '请只核对往期未决事项是否仍影响这期目标，以及需要谁给出新依据。不把历史缺口当作本期失败，不自动复开旧事项。'],
  review: ['核对成果依据', '请交叉核对本期相关成果的当前版本、来源、缺项和完成条件，指出最需要本人复核的一点，不能代替本人核对。'],
  conclusion: ['梳理本期结论', '请对照本期目标、已核对成果、完成条件和遗留问题，列出有依据的结论及仍需本人判断的事项，不代为收尾。'],
  resume: ['查看恢复条件', '请区分暂停依据、恢复条件、仍在等待的回复和待核实的限制。'],
  retained: ['回看本期成果', '请按本期约定回顾已有成果和证据，区分本人核对、客户确认及真实使用。'],
  remaining: ['梳理遗留问题', '请根据现有记录区分已解决与仍未解决的问题，核对原负责人和交接安排。']
}
const practiceType = {
  ...Object.fromEntries(Object.keys(topics).map(key => [key, key])),
  interview: 'discovery', process: 'discovery', cases: 'discovery', observe: 'adoption', barrier: 'adoption', boundary: 'reuse', trial: 'reuse'
}
export const followUpRequest='请只读查询所选原事项和最近变化，起草一段可直接发给对方的简短跟进消息。先说双方已知的进展，只问一个仍需回复的具体问题，说明回复将影响的下一步。已有答复不重复问，不编造人名、期限或承诺，若已解决就说明无需追问。不写入、创建候选或代发。'
const designDiscussion = new Set(['options','roles','interface','prepare'])
function name(row) {
  const label = String(row?.title || row?.name || '原事项').replace(/\s+/g, ' ')
  return label.length > 16 ? label.slice(0,15) + '…' : label
}
const reviewed = record => !!record?.id && record.review?.record_id === record.id && record.review.version === record.version
const missing = record => record?.practice_result?.missing || []
const gaps = record => missing(record).slice(0,2).join('、')
const openDecision = row => !['已确认', '已批准', '不通过', '拒绝', '撤回'].includes(row.status)
const waitingFor = row => ['等待他人', '等待实现'].includes(row.status)
const approved = row => ['已确认', '已批准'].includes(row.confirmation?.status || row.status)
const withdrawn = row => ['不通过', '拒绝', '撤回', '已废弃'].includes(row.confirmation?.status || row.status)
const refs = row => row.requirement_version_ids || row.requirementVersions || []
const buildId = row => row.build_id || row.build || row.actualBuild || row.candidateBuild
const sameRange = (a,b) => a == null || b == null || String(a) === String(b)
const activeBuilds = rows => rows.filter((row,i)=>!rows.slice(i+1).some(next=>
  row.iteration_id && row.iteration_id===next.iteration_id && sameRange(row.iterationScopeVersion,next.iterationScopeVersion) &&
  refs(row).length && refs(row).every(id=>refs(next).includes(id))))
const deploymentProblem = row => ['失败', '已回滚', '停止'].includes(row?.status)
const incomplete = f => f.endpoint === '待明确' || !(f.summary.goal || f.context.engagement_goal || f.context.goal) || !(f.summary.success_criteria || f.context.success_criteria)

// Validate the reminder against the same snapshot used to choose the focus.
// Never change the underlying task, approval, risk or the user's queue.
export function withReminderState(store,mode,projects) {
  if(!projects.length||!store.db?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='attention_lifecycle'").get())return projects
  const items=projects.filter(p=>!p.archived).flatMap(p=>projectMatters(p).items.filter(i=>i.requires_me).map(i=>({...i,project_id:p.id})))
  const {snoozed_items}=readAttentionLifecycle({db:store.db,snapshot:()=>({projects})},{mode,items})
  return projects.map(p=>({...p,snoozed_items:snoozed_items.filter(i=>i.project_id===p.id)}))
}

const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
const resumeFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
function reminderFacts(project,current,tasks) {
  const today=dayFormat.format(new Date())
  const snoozed=(project.snoozed_items||[]).filter(item=>item.period!=='legacy'&&item.project_id===project.id)
  const reminders=new Map(snoozed.map(item=>[item.kind+':'+item.record_id,item.lifecycle.snoozed_until]))
  const until=(kind,row)=>reminders.get(kind+':'+row?.id)
  // Follow-up dates are validated ISO days in the store. The old free-text
  // due condition and the wording of notes never establish a date or reply.
  const later=(kind,row)=>!!until(kind,row)||row?.follow_up_on>today
  const open=tasks.filter(t=>!['已完成','取消'].includes(t.status))
  const active=open.filter(t=>!later('task',t))
    .sort((a,b)=>(a.follow_up_on||'9999-12-31').localeCompare(b.follow_up_on||'9999-12-31'))
  const pending=(project.decisions||[]).filter(d=>current(d)&&openDecision(d))
  const dateOf=d=>d.follow_up_on||'9999-12-31'
  const permission=d=>needsPermissionReview(d)?0:1
  const actionable=pending.filter(d=>!later('decision',d)).sort((a,b)=>permission(a)-permission(b)||dateOf(a).localeCompare(dateOf(b)))
  const decisions=actionable.filter(d=>permission(d)===permission(actionable[0])&&dateOf(d)===dateOf(actionable[0]))
  const deferred=open.filter(t=>later('task',t)).map(t=>({...t,snoozed_until:until('task',t)}))
  for(const d of pending)if(later('decision',d))deferred.push({...d,title:d.name,snoozed_until:until('decision',d)})
  for(const item of snoozed)if(item.kind!=='task'&&item.kind!=='decision')deferred.push({title:item.name||item.title,status:item.status,snoozed_until:item.lifecycle.snoozed_until})
  const nextDate=t=>[t.follow_up_on,t.snoozed_until&&dayFormat.format(new Date(t.snoozed_until))].filter(Boolean).sort().at(-1)
  deferred.sort((a,b)=>nextDate(a).localeCompare(nextDate(b)))
  return {active,decisions,deferred,later,waiting:[...active.filter(waitingFor),...deferred]}
}

function facts(project) {
  const context = project.context || {}
  let summary = project.engagement_summary || {}
  const start = Number(project.period_start_revision ?? summary.period_start_revision) || 0
  const projectId = project.id || project.project_id || project.active_project?.id
  const belongs = row => (!row.project_id || !projectId || row.project_id===projectId) && (!row.mode || !project.mode || row.mode===project.mode)
  const current = row => belongs(row) && (!start || (row.record_revision || 0) >= start)
  const endpoint = summary.endpoint || context.delivery_endpoint || '待明确'
  const status = summary.status || context.engagement_status || '进行中'
  const read_only = !!project.archived || ['暂停', '本期完成', '已结束'].includes(status)
  const professionals = currentProfessionalArtifacts({...project,professionals:(project.professionals||[]).filter(belongs)},true)
  const latest = type => professionals.findLast(row => row.practice?.type === type)
  const tasks = (project.tasks || []).filter(current)
  const requirements = (project.requirements || []).filter(belongs)
  const allVersions = requirements.flatMap(row=>row.versions||[]).filter(belongs)
  const versions = requirements.map(r => r.versions?.at(-1)).filter(v => v && current(v))
  const iterations = (project.iterations||[]).filter(current)
  const builds = activeBuilds((project.builds || (project.iterations||[]).filter(belongs).flatMap(i=>(i.builds||[]).map(row=>({iteration_id:i.id,...row})))).filter(current))
  const latestBuild = builds.at(-1)
  const fixedIds = new Set([...iterations,...builds].flatMap(refs))
  const lost = allVersions.find(v=>fixedIds.has(v.id)&&withdrawn(v)) || (!latestBuild&&versions.length&&versions.every(withdrawn)?versions.at(-1):undefined)
  const scopeLost = !!lost
  const validations = (project.validations||[]).filter(current)
  const deployments = (project.deployments || []).filter(current), deployment = deployments.at(-1)
  const deliveries = (project.deliveries || []).filter(current), delivery = deliveries.at(-1)
  const business = ['调研成果', '合同与方案'].includes(endpoint)
  // Raw snapshots may not have a summary yet. Use the same period and versions
  // as the operations view without writing a summary onto the caller's object.
  if (business && !read_only && !summary.next_action) {
    summary = deriveEngagement({...project,professionals,tasks,decisions:(project.decisions||[]).filter(current),period_start_revision:start,context:{...context,delivery_endpoint:endpoint,
      engagement_goal:summary.goal||context.engagement_goal,success_criteria:summary.success_criteria||context.success_criteria}})
  }
  const manual=!business&&context.trial_mode==='人工流程'
  const inferred = !stages.includes(context.stage)
  let stage = context.stage
  if (inferred) {
    if (business) stage = endpoint === '调研成果' ? discover : design
    else if (manual) stage=latest('adoption')?adopt:latest('discovery')?design:discover
    else if (deploymentProblem(deployment)) stage = deploy
    else if (scopeLost) stage = discover
    else if (latestBuild && !latestBuild.validation_summary?.full_pass &&
      [deployment,delivery,latest('adoption')].every(item=>!item || (item.record_revision||0)<(latestBuild.record_revision||0))) stage = verify
    else if (reviewed(latest('adoption')) || deployment?.status === '已部署' || ['客户已确认','已签收','附条件签收','已交付'].includes(delivery?.status)) stage = adopt
    else if (deployment || delivery || latestBuild?.validation_summary?.full_pass) stage = deploy
    else if (latestBuild) stage = verify
    else if (versions.some(approved) || project.iterations?.some(current)) stage = build
    else if (professionals.some(row => row.kind === 'scenario') || latest('value')) stage = design
    else if (reviewed(latest('reuse'))) stage = reuse
    else stage = discover
  }
  const hasNotes=(project.activity||[]).some(row=>row.type==='project.note'&&belongs(row)&&Number(row.revision||0)>=start&&row.after_value?.note)
  return { stage, manual, inferred, read_only, status, context, summary, endpoint, hasNotes, belongs, current, business, professionals, latest, tasks, versions, allVersions, iterations, builds, latestBuild, validations, deployments, deployment, deliveries, fixedIds, scopeLost, lost, ...reminderFacts(project,current,tasks) }
}

// These are the only words sent as the user's message. Keep the detailed
// instructions for the selected method in that turn's model context.
const openingRequest='带我做一次项目交接。已有信息直接复用。先从手头的线索开始，一次只问一个问题。我说暂不清楚时，给我一句能问交接人的话就好。'
const invitations = {
  discovery:'带我做一次现场调研，先从一个近期真实案例开始。',
  value:'帮我选一个业务指标，比较改造前后的变化，验证业务价值。',
  adoption:'帮我跟进客户采用情况，看看实际用户能否独立完成一次工作。',
  reuse:'帮我提炼一项可以脱敏复用的做法，明确适用边界。',
  cases:'从最近的一次真实案例入手，帮我找到最值得解决的痛点。',
  interview:'帮我准备一份能直接用在现场的访谈提纲。',
  process:'带我沿一个实际案例，梳理现在的处理流程。',
  observe:'帮我设计一次能观察用户独立操作的试用任务。',
  barrier:'帮我分析实际使用中的障碍，找到下一步可以验证的改进。',
  boundary:'帮我划清这项做法的适用范围和限制。',
  trial:'帮我设计一组案例，验证这项做法能否在新场景使用。'
}

function choice(f, id, plan) {
  const [label, instruction] = actions[id]
  if (f.read_only) {
    const query = topics[id] ? '请回顾「' + label + '」有关的证据和缺项。' : instruction
    return { id, label, request: '请只读查询当前项目本期记录。' + query + '只依据现有事实回顾，列出未知项，不新建或修改任何内容，不恢复项目或开启下一期。' }
  }
  if(id==='choose'&&f.decisions.length>1){
    return {id:'choose',label:'选择一件待决定的事',request:'请先查本期未暂缓的待决定事项，简要说明各自会影响什么。让我点选或自填一件，不代选、不催办，不修改记录。'}
  }
  if(id==='retest'&&plan?.milestone_on){
    return {id,label:'核对复测依据',request:'请对照本期原失败样本、修复版和已登记的复测依据，核对输入、环境、版本和实际输出。缺信息时每次只问一个关键问题，让我点选或自填。计划不能算实测，不代我确认结果或交付。'}
  }
  if(id==='prepare'&&plan?.sampleCheck){
    return {id,label:'核对样本使用条件',request:'请只读查看本期资料许可的原回复。先问我样本是否已到，让我点选或自填。没收到就只整理到件后要核对的条件，不提前催办。已收到也先核对来源、脱敏、用途、环境和排除项，不推定已获准使用，不读取样本、不写入。'}
  }
  if(id==='handover'&&plan?.kind==='delivery'&&plan.record.acceptance==='未通过'){
    return {id,label:'核对验收缺口',request:'请只读核对这批交接的正式验收依据，列出未通过的条件和已有补救记录。一次只问一个缺口，让我点选或自填。先确定重新验收需要的依据，不代为确认，不安排上线。'}
  }
  if(id==='decision'&&needsPermissionReview(plan?.record)){
    const conditional=plan.record.status==='附条件确认'
    const question=conditional?'沿原回复逐项核对附加条件，先问一条尚无依据的条件。':
      '先问有没有收到回复，让我选「有回复」「没有回复」「暂不清楚」，也能自填原话。已有回复就直接核对原话。'
    return {id,label:conditional?'核对许可条件':'核对许可回复',
      request:'带我做一次资料许可核对。请先看原事项的经手人、决定人和复查日，已有信息不重复问。'+question+
        '一次只问一个问题，暂不清楚时给一种核实办法就停。经手人不一定有权批准。只核对许可，不读取原件、不代发消息、不代为确认。'}
  }
  if (designDiscussion.has(id)) return {id,label,request:'请先查本期记录，和我'+label+'。'+instruction+'只讨论，缺信息时只问一个关键问题，让我点选或自填。'}
  const request = invitations[id] || '请先查本期目标和已有记录。' + instruction + '先给我简短的初稿或判断。还缺信息时每次只问一个关键问题，让我点选或自填，等我答复。不代我确认结果或改阶段。'
  return { id, label, request }
}

// Match only an exact, currently offered shortcut. Edited prompts and ordinary
// messages keep their original meaning. Never interpolate records into a prompt.
export function selectedPractice(project, text, guide = workbenchGuidance(project)) {
  if (guide.read_only || text===openingRequest) return
  const action = guide.coach?.request === text ? guide.actions[0] : [...guide.actions, ...guide.practices, ...guide.paths].find(row => row.request === text)
  const type = action && practiceType[action.id]
  if (!type) return
  const f=facts(project)
  const target=guide.focus.kind==='professional'&&f.professionals.find(row=>row.id===guide.focus.record_id&&row.practice?.type===type)
  const prior = target || f.latest(type)
  return { id: action.id, type, instruction: actions[action.id][1], prior }
}

export function practiceActions(project = {}) {
  const f = facts(project)
  return Object.keys(topics).map(id => choice(f, id))
}

const suggest = (question, reason, ...ids) => ({ question, reason, ids })

function discovery(f) {
  const row = f.latest('discovery')
  if (!row && f.hasNotes) return suggest('从已有记录看，哪一件事最值得向经手人核实？','本期已有推进记录。先区分当事人的经历和仍待验证的判断，只补缺少的现场事实。','cases','interview','process')
  if (!row && f.endpoint==='待明确' && !f.context.goal && !f.context.engagement_goal && !f.summary.goal &&
    !f.professionals.length && !f.tasks.length && !f.versions.length && !f.builds.length && !f.decisions.length) {
    return {...suggest('刚接手这个项目，手头有哪些线索？','可以从客户的一句话、交接材料或具体案例开始。暂时没有线索也可以。','cases','interview','process'),opening:true}
  }
  if (!row) return suggest('最近哪次业务最费时或容易出错，卡在哪一步？', '先听一线人员还原一次真实经历，再判断值得改哪里。', 'cases', 'interview', 'process')
  const data = row.practice
  if (!data.example || !data.user || missing(row).some(key => /案例|使用者/.test(key))) return suggest('最近谁遇到了这个问题，当时发生了什么？', '现有调研还缺具体使用者或真实案例。', 'cases', 'interview', 'process')
  if (!data.workflow || missing(row).includes('现有业务流程')) return suggest('这件事从收到请求到办完，中间经过哪些人？', '已有现场案例，可以沿一次交接定位返工或等待。', 'process', 'cases', 'interview')
  if (!data.pain || !data.impact || missing(row).some(key => /困难|影响/.test(key))) return suggest('哪一步最常返工，对业务有什么具体影响？', '已有流程可以对照，还要核实痛点和影响。', 'cases', 'interview', 'value')
  if (missing(row).length || !reviewed(row)) return suggest('哪些观察有原始依据，哪些还需向当事人核实？', '现场调研已有当前版，先把有依据的事实与推断分开。', 'review', 'interview', 'value')
  return suggest('哪个痛点最值得优先解决，用什么衡量变化？', '已有本人核对的调研案例，可以比较场景与业务影响。', f.endpoint === '调研成果' ? 'findings' : 'compare', 'value', 'scope')
}

// A common project or a similarly worded metric cannot prove common scope.
function directlyRelated(a,b) {
  return Boolean(a?.id && b?.id && ((a.source_refs || []).some(ref=>ref.record_id===b.id) ||
    (b.source_refs || []).some(ref=>ref.record_id===a.id)))
}
function adoption(f) {
  const row = f.latest('adoption')
  const linked = f.professionals.findLast(item=>item.practice?.type==='value' && directlyRelated(row,item))
  const value = linked || f.latest('value')
  if (!row) return suggest('实际用户能否独立办完一次工作，哪里需要帮忙？', f.context.adoption ? '已有项目采用说明，本期实际使用情况仍需对照现场。' : '通过现场观察和回访区分演示效果与日常使用。', 'adoption', 'observe', 'value')
  if (row.practice.independent === 'no') return suggest('用户卡在哪一步，谁能接手处理异常？', '已有无法独立操作的反馈，先找到障碍再安排回访。', 'barrier', 'observe', 'value')
  if (missing(row).length) return suggest('下次回访需要补看哪项现场证据？', '本次采用观察仍需核实' + gaps(row) + '。', 'adoption', 'observe', 'barrier')
  if (!reviewed(row)) return suggest('本次反馈来自真实工作，还是演练和演示？', '采用观察还待本人核对，暂不据此判断客户已采用。', 'review', 'adoption', 'value')
  if (!value || missing(value).length) return suggest('同类工作改造前后，耗时或错误率变了多少？', value ? '业务指标仍需核实' + gaps(value) + '。' : '已有现场观察，可按相同口径核对前后数据。', 'value', 'adoption', 'observe')
  if (!reviewed(value)) return suggest('前后样本、时间段和口径真的可比吗？', '已有指标对照草稿，业务成效仍需本人核对。', 'review', 'value', 'adoption')
  if(!linked) return suggest('这组指标衡量的是同一批用户的同一项工作吗？', '使用观察和指标尚未关联。先核实场景、版本、用户与采样口径，再判断效果。', 'match', 'adoption', 'value')
  return suggest('这次变化能持续吗，还有什么使用障碍？', '使用观察已关联指标对照。下次回访仍要核实人群、版本和例外情形。', 'adoption', 'value', 'reuse')
}

function stageSuggestion(f) {
  if (f.stage === discover) return discovery(f)
  if (f.stage === adopt) return adoption(f)
  if (f.stage === reuse) {
    const row = f.latest('reuse')
    if (!row) return suggest('哪些做法换到另一个项目仍然有用？', f.context.reuse ? '项目摘要里已有可复用线索，需要核对边界和复验条件。' : '区分可迁移的经验和只在当前客户成立的条件。', 'reuse', 'library', 'boundary')
    if (missing(row).length) return suggest('换一组数据或用户，哪些条件要重新验证？', '复用草稿还需核实' + gaps(row) + '。', row.practice.boundary ? 'trial' : 'boundary', 'reuse', 'review')
    if (!reviewed(row)) return suggest('这份做法是否已脱敏，适用边界有证据吗？', '复用成果待本人核对，保存草稿不会自动共享。', 'review', 'boundary', 'trial')
    return suggest('下一处应用需要怎样的复验才可信？', '已有本人核对的复用成果，新场景需单独核实。', 'trial', 'library', 'boundary')
  }
  if (f.stage === design) {
    if (f.endpoint === '合同与方案') return suggest('方案承诺交回什么，哪些例外需要先说清？', '先核对范围、验收口径和成本假设，再谈商务条件。', 'contract', 'options', 'costs')
    const value = f.latest('value')
    if (value && missing(value).length) return suggest('现有数据能判断哪个方案更值得试吗？', '还要核实' + gaps(value) + '，先把比较口径说清楚。', 'value', 'options', 'roles')
    return suggest('只改流程能解决哪一步，还需要系统帮什么忙？', '先查清卡点，再比较两种做法的收益、代价和异常处理风险。', 'options', 'roles', 'interface')
  }
  // Even a later project stage can have a narrowly scoped research engagement.
  // Ask about the relevant constraint without assigning engineering work.
  if (f.business) {
    const reason = '本期交回' + f.endpoint + '，先核对现有条件对结论的影响。'
    if (f.stage === build) return suggest('现有系统的限制会改变我们这次的结论吗？', reason, 'constraints', 'process', 'options')
    if (f.stage === verify) return suggest('有没有一条例外会推翻目前的判断？', reason, 'counterexample', 'review', 'cases')
    return suggest('现场的运行和支持条件满足业务需要吗？', reason, 'conditions', 'roles', 'constraints')
  }
  if (f.stage === build) {
    if (f.latestBuild) return suggest('这一版覆盖了哪些需求，还有哪些例外？', '从当前实现回查固定范围，找出尚未覆盖的工作。', 'changes', 'plan', 'interface')
    if (!f.versions.some(approved)) return suggest('这一轮最小能跑通的业务范围是什么？', '先核对有效需求及验收依据，再判断如何拆分实现。', 'scope', 'implement', 'interface')
    return suggest('怎样用最小改动跑通一条完整业务流程？', '已有确认的需求版本，接下来核对实现入口和依赖。', 'implement', 'interface', 'plan')
  }
  if (f.stage === verify) {
    const current = f.latestBuild
    if (!current) return suggest('选哪个真实案例最能暴露实现的薄弱处？', '本期还没看到固定实现，可先明确检查条件与预期。', 'plan', 'scope', 'evidence')
    if (current.validation_summary?.full_pass) return suggest('已测范围之外，还有哪些例外会影响交接？', '当前实现已有同条件通过记录，交接和采用另行核实。', 'handover', 'plan', 'readiness')
    if (current.source_validation_id) return suggest('修复后，原失败案例在相同条件下怎样表现？', '已有修复实现，需独立核对复测结果。', 'retest', 'evidence', 'plan')
    return suggest('实际输出与预期在哪里出现偏差？', '沿固定范围核对运行条件与原始输出，分开计划与结果。', 'evidence', 'plan', 'changes')
  }
  if (f.deployment?.status === '已部署') return suggest('运行是否稳定，出现异常谁能恢复？', '已有部署记录，还需核实支持责任和实际使用情况。', 'handover', 'recovery', 'adoption')
  return suggest('这期需要上线吗，谁能决定试点和退出？', '先核对许可、运行支持与恢复条件，按实际约定推进。', 'readiness', 'recovery', 'handover')
}

// The active recommendation carries its own subject. Stage previews deliberately
// stay independent: inspecting a different stage never changes this selection.
function focusOn(stage,plan,kind,record) {
  return {...plan,stage,...(record?.id?{kind,record}:{})}
}

function inspectBuild(f,row) {
  const scope=refs(row)
  const checks=f.validations.filter(v=>buildId(v)===row.id && (!scope.length || !refs(v).length || refs(v).some(id=>scope.includes(id))))
  const {runs,latestByVersion,full_pass,conditions,pending:limitations,pendingPlans}=validationCoverage(f.validations,row.id,scope,row.source_validation_id)
  // A later pass on a different requirement must not clear this failure.
  const effective=new Set(scope.length?latestByVersion:[runs.at(-1)])
  const failed=runs.findLast(v=>effective.has(v)&&validationResult(v)!=='通过')
  const plans=checks.filter(v=>!isActualValidation(v)&&v.purpose!=='sample'&&['未运行','待验证'].includes(validationResult(v))&&
    (!runs.length||pendingPlans.has(v)||refs(v).some(id=>!latestByVersion[scope.indexOf(id)])))
  const pending=plans.findLast(v=>row.source_validation_id&&v.source_validation_id===row.source_validation_id)||plans.at(-1)
  return {row,failed,pending,limitations,passed:full_pass,mixed:conditions.size>1,ran:runs.length>0}
}

// A dated commitment takes precedence only if the selected retest has
// evidence to check. Never derive a deadline or a pass from notes.
function retestMilestone(f,build,pending) {
  if(!pending?.source_validation_id || pending.source_validation_id!==build.source_validation_id ||
    ![pending.evidence,pending.evidence_path].some(value=>typeof value==='string'&&value.trim()) ||
    f.later('validation',pending))return
  const source=f.validations.find(v=>v.id===pending.source_validation_id)
  if(!source || !isActualValidation(source) || validationResult(source)==='通过' ||
    f.later('validation',source))return
  // A batch or a reused identifier alone cannot identify the failed input.
  if(!['sample_id','sample_input','expected_output'].every(key=>source[key]&&source[key]===pending[key]))return
  const tomorrow=dayFormat.format(Date.now()+86400000)
  const versions=refs(pending).filter(id=>refs(source).includes(id)&&refs(build).includes(id))
  if(!versions.length)return
  return f.active.filter(t=>t.milestone===true && t.planned_finish && t.planned_finish<=tomorrow &&
    (!t.iteration_id || t.iteration_id===build.iteration_id) &&
    (!t.source_validation_id || t.source_validation_id===source.id) &&
    refs(t).some(id=>versions.includes(id)))
    .sort((a,b)=>a.planned_finish.localeCompare(b.planned_finish))[0]
}

function blocker(f, checks, stage) {
  const blocked = f.active.find(t => t.status === '受阻')
  if (blocked) return focusOn(stage,suggest('要解除这个阻塞，现在最缺哪项条件？', '「' + name(blocked) + '」仍受阻，先找出能改变现状的条件。', 'blocked'),'task',blocked)
  if (!f.business&&!f.manual) {
    if (deploymentProblem(f.deployment)) return focusOn(deploy,suggest('服务恢复了吗，怎样判断能否再次试点？', '当前部署记录显示异常或停止，先核对恢复证据。', 'recovery', 'readiness', 'evidence'),'deployment',f.deployment)
    if (f.scopeLost) return focusOn(discover,suggest('本轮范围需要怎样调整，哪些需求还有效？', '有需求已撤回、未通过或废弃，先重新核对边界。', 'scope', 'cases', 'options'),'version',f.lost)
    const failing=checks.find(item=>item.failed)
    if (failing) {
      const repair=f.active.find(t=>t.source_validation_id===failing.failed.id)
      const plan=suggest('哪条输入出了问题，实际结果和预期差在哪里？',
        '「'+name(failing.row)+'」的实际检查仍有缺口。'+(repair?'已有修复行动，沿原行动核对进展。':'先保留失败样例，修复后再用同一条件复测。'),'repair','retest')
      return focusOn(verify,plan,repair?'task':'validation',repair||failing.failed)
    }
  }
  if (f.context.health === '受阻') return focusOn(stage,suggest('当前最大的阻塞由谁处理，怎样才算解除？', '项目风险已标为受阻，需要核实当前依赖和恢复条件。', 'blocked'))
  if(f.decisions.length>1){
    const choices=f.decisions.map(d=>'「'+name(d)+'」').sort()
    return focusOn(stage,suggest('有 '+choices.length+' 件事待决定，这次想先讨论哪一件？',
      choices.slice(0,3).join('、')+(choices.length>3?'等。':'。')+'先选一件，其他事项保持原样。','choose','review'))
  }
  const decision = f.decisions[0]
  if (decision){
    const reason=needsPermissionReview(decision)
      ? '使用资料前，需要有权人明确用途、环境和范围。未获准的部分先不使用。'
      : '「'+name(decision)+'」仍有决定或附加条件待核实。'
    return focusOn(stage,suggest(decisionQuestion(decision),reason,'decision'),'decision',decision)
  }
  const waiting = f.active.find(waitingFor)
  if (waiting) return focusOn(stage,suggest('等待期间能先做什么，下一次该向谁核实？', '「' + name(waiting) + '」仍在等待，先厘清必要回复。', 'waiting'),'task',waiting)
}

function pickScene(stage,label){
  return focusOn(stage,suggest('这次想接着看哪一项'+label+'？','本期有多项'+label+'，先选出这次要处理的一项，各自的来源和结论分开保留。','choose','review'))
}

function fieldSuggestion(f,type,stage) {
  const rows=f.professionals.filter(row=>row.practice?.type===type)
  if(rows.length>1)return pickScene(stage,{discovery:'现场案例',adoption:'使用观察',reuse:'复用成果'}[type])
  const row=rows[0]
  if(type==='discovery'){
    const plan=discovery(f)
    if(plan.ids[0]==='compare'){
      const scenario=f.professionals.filter(item=>item.kind==='scenario'&&directlyRelated(row,item))
      if(scenario.length>1)return pickScene(design,'场景比较')
      if(scenario.length===1)return focusOn(design,suggest('先试哪一小段，什么结果算符合预期？','已有与本案例关联的场景比较。先核对选择理由、排除项和验收样例，评分不能代替业务决定。','scope','options','compare'),'professional',scenario[0])
    }
    return focusOn(plan.ids[0]==='compare'?design:discover,plan,'professional',row)
  }
  if(type==='adoption'&&row){
    const metrics=f.professionals.filter(item=>item.practice?.type==='value')
    const linked=metrics.filter(item=>directlyRelated(row,item))
    if (reviewed(row)&&!missing(row).length&&row.practice.independent==='yes'){
      if(linked.length>1)return pickScene(adopt,'已关联的指标')
      if(metrics.length&&!linked.length)return focusOn(adopt,suggest('要比较的指标和这次观察，来自同一批人、同一个版本吗？','使用观察和指标尚未关联。请先核实场景与统计口径，再判断变化。','match','adoption','value'),'professional',row)
    }
    const plan=adoption(f)
    const target=linked.length===1&&['value','review'].includes(plan.ids[0])&&reviewed(row)?linked[0]:row
    return focusOn(adopt,plan,'professional',target)
  }
  return focusOn(stage,stageSuggestion({...f,stage}),'professional',row)
}

// Only explicit references can connect an observation to a delivered build.
// The presence of an unrelated adoption report cannot advance a new release.
function afterCheck(f,candidate) {
  const related=row=>!candidate || buildId(row)===candidate.id &&
    (!refs(candidate).length||refs(row).every(id=>refs(candidate).includes(id)))
  const delivery=f.deliveries.findLast(related), deployment=f.deployments.findLast(related)
  if(delivery?.acceptance==='未通过')return focusOn(deploy,suggest('这次验收没通过，优先补哪一项？',
    '正式验收未通过。先对照验收意见和原约定核对缺口，已有的交接和使用记录不能代替复验。','handover','review','evidence'),'delivery',delivery)
  const released=delivery&&['客户已确认','已签收','附条件签收','已交付','已完成'].includes(delivery.status)?delivery:deployment?.status==='已部署'?deployment:null
  const observed=f.professionals.filter(item=>item.practice?.type==='adoption')
  const linked=observed.filter(item=>!candidate&&!released || [candidate,delivery,deployment].some(target=>directlyRelated(item,target)))
  if(linked.length) {
    const local={...f,professionals:f.professionals.filter(row=>row.practice?.type!=='adoption'||linked.includes(row)),latest:type=>type==='adoption'?linked.at(-1):f.latest(type)}
    return fieldSuggestion(local,'adoption',adopt)
  }
  if(released){
    if(observed.length)return focusOn(adopt,suggest('已有的使用记录对应这次交付吗？','先核对使用者、版本和场景，再判断能否沿用这次观察。','review','observe','adoption'),released===delivery?'delivery':'deployment',released)
    return focusOn(adopt,suggest('谁已经独立办完一次真实工作，哪一步还需要帮助？','已有部署或交接进展，仍要观察真实使用情况。','adoption','observe','value'),released===delivery?'delivery':'deployment',released)
  }
  if(delivery){
    const question=knownPerson(delivery.receiver)?'接手人反馈了哪些问题？':'材料交给了谁，对方还有什么问题？'
    return focusOn(deploy,suggest(question,'已有交接记录，先核对实际回复与接手条件。准备材料不代表客户确认。','handover','review','conditions'),'delivery',delivery)
  }
  if(deployment)return focusOn(deploy,stageSuggestion({...f,stage:deploy,deployment}),'deployment',deployment)
  if(candidate)return focusOn(deploy,suggest('这版可以交给谁，还缺哪些材料或说明？','本轮固定范围已有同条件实际通过记录。先核对交接范围和限制，是否上线按本期约定判断。','handover','readiness','changes'),'build',candidate)
}

function evidenceSuggestion(f,checks) {
  const unresolved=f.versions.filter(row=>!withdrawn(row)&&!approved(row)&&!f.later('version',row))
  if(unresolved.length>1)return pickScene(design,'待确认的需求')
  const pending=unresolved[0]
  if(pending) return focusOn(design,suggest('这版需求谁能拍板，哪些条件还没说清？',
    pending.confirmation?.status==='附条件确认'?'已有附条件回复，先逐项核对条件是否满足。':'需求版本已登记，先核对范围、验收样例和有权回复人的实际意见。','scope','decision','cases'),'version',pending)
  const untested=checks.filter(item=>!item.passed)
  if(untested.length>1)return pickScene(verify,'待检查的实现')
  if(untested.length){
    const {row,pending,mixed,ran,limitations}=untested[0]
    const milestone=retestMilestone(f,row,pending)
    if(milestone){
      const reason='「'+name(milestone)+'」计划在 '+milestone.planned_finish+' 完成。原检查未完全通过，修复版已有复测依据，先核对样本、条件和实际输出。'
      return focusOn(verify,{...suggest('修复后重跑原失败案例，实际结果有什么变化？',reason,'retest','evidence','plan'),milestone_on:milestone.planned_finish},'validation',pending)
    }
    if(ran&&pending?.sample_id&&!pending.source_validation_id){
      return focusOn(verify,suggest('这条样本实际运行后，结果与预期一致吗？',
        '样本 '+shortLine(oneLine(pending.sample_id),24)+' 还缺与原计划匹配的实测。其他样本的结果不能代替这一次。','evidence','plan','changes'),'validation',pending)
    }
    if( ran && limitations.length )return focusOn(verify,suggest('要补哪一条可比的实测结果？',limitations[0]+'，先对照原输入、预期和运行条件。','retest','evidence','plan'),pending?'validation':'build',pending||row)
    const plan=row.source_validation_id&&!ran?suggest('修复后重跑原失败案例，实际结果有什么变化？','已有修复版本，原失败记录仍保留。请在相同条件下另记复测结果。','retest','evidence','plan'):
      suggest(pending?'按这份检查安排实际运行后，得到了什么结果？':'这版用哪个案例检查，预期和实际输出分别是什么？',
        mixed?'已有结果来自不同条件，需在相同资料、配置和环境下复查。':ran?'这版仍有未覆盖的范围，先核对缺少哪些实际结果。':'这版已有固定实现，尚未登记实际检查结果。先选一条真实输入，保留原始输出。','evidence','plan','changes')
    return focusOn(verify,plan,pending?'validation':'build',pending||row)
  }
  const rounds=f.iterations.filter(i=>!f.builds.some(row=>row.iteration_id===i.id&&sameRange(i.scopeVersion,row.iterationScopeVersion)))
  if(rounds.length>1)return pickScene(build,'实现安排')
  const round=rounds[0]
  if(round){
    const confirmed=refs(round).length&&refs(round).every(id=>f.allVersions.some(v=>v.id===id&&approved(v)))
    return confirmed?focusOn(build,suggest('这一轮先让哪条业务流程跑通？','范围已固定，接下来核对可运行入口、依赖和最小检查样例。','implement','interface','plan'),'iteration',round):
      focusOn(design,suggest('这轮安排关联的需求版本都得到确认了吗？','先核对此轮的约定范围、确认依据和例外。','scope','decision','review'),'iteration',round)
  }
  const ready=f.versions.filter(row=>approved(row)&&!f.fixedIds.has(row.id))
  if(ready.length>1)return pickScene(build,'已确认的需求')
  if(ready.length)return focusOn(build,suggest('这版需求先做哪一小段，怎样验证它能跑通？','已有确认的需求版本，可以据此安排最小实现和验收样例。','implement','interface','plan'),'version',ready[0])
  if(checks.length>1)return pickScene(deploy,'已通过检查的实现')
  if(checks.length||f.deployment||f.deliveries.length)return afterCheck(f,checks[0]?.row)
  if(f.professionals.some(row=>row.practice?.type==='adoption'&&(reviewed(row)||f.stage===adopt||row.practice.independent==='no')))return fieldSuggestion(f,'adoption',adopt)
  if(f.latest('discovery'))return fieldSuggestion(f,'discovery',discover)
  if(f.stage===reuse)return fieldSuggestion(f,'reuse',reuse)
  return focusOn(f.stage,stageSuggestion(f))
}

function hasLegacy(f, project) {
  return project.tasks?.some(t => f.belongs(t) && !f.current(t) && (waitingFor(t) || t.status === '受阻')) ||
    project.decisions?.some(d => f.belongs(d) && !f.current(d) && openDecision(d))
}

// The recorded stage may describe the wider project. It remains available
// for exploration, but only the agreed outcome can drive this period.
function businessSuggestion(f) {
  const next = f.summary.next_action
  const research = f.endpoint === '调研成果'
  const stage=research?discover:design
  const report=f.professionals.find(r=>r.id===next.record_id&&next.kind==='professional')
  const task=f.tasks.find(t=>t.id===next.record_id&&next.kind==='task')
  if (next.intent === 'clarify_outcome') return focusOn(stage,suggest('这期具体要交回什么，由谁怎样核对？', next.reason, 'outcome','review',research?'cases':'contract'))
  if (next.intent === 'commercial_reply') return focusOn(stage,suggest('谁有权确认这份方案，实际回复覆盖了哪些范围？', next.reason, 'contract','review','decision'))
  if (next.intent === 'close_period') return focusOn(stage,suggest('对照本期约定，还缺什么交接或回复依据？', next.reason, 'conclusion','review','remaining'))
  if (report) return focusOn(stage,suggest('本期成果的当前版本和依据都核对过了吗？', next.reason, 'review',...(research?['cases','process']:['contract','costs'])),'professional',report)
  if (task) return focusOn(stage,suggest('原行动有了什么进展，还需要谁接手？', next.reason, 'follow','review',research?'findings':'contract'),'task',task)
  return research ? fieldSuggestion(f,'discovery',discover) : focusOn(design,stageSuggestion({...f,stage:design}))
}

// A permission reply establishes conditions, not receipt of a sample. Keep the
// focus on the decision. A future task is not proof that this reply covers it.
function sampleCheck(f,project,primary) {
  if(f.business||f.manual||f.active.length||f.builds.length||f.iterations.length||
     !['scope','cases','review','process'].includes(primary.ids[0]))return
  // A sample-related title is a cue to ask, never a link to the permission.
  const samples=f.tasks.filter(row=>/样本|样例|脱敏(?:工单|资料|数据)/.test(row.title)&&
    f.deferred.some(item=>item.id===row.id&&item.follow_up_on&&!item.snoozed_until))
  if(samples.length!==1)return
  const permissions=(project.decisions||[]).filter(row=>f.current(row)&&row.subject==='data_permission')
  const permit=permissions[0]
  if(permissions.length!==1||!approved(permit)||!permit.scope||!permit.evidence||!knownPerson(permit.decider))return
  return focusOn(discover,{...suggest('样本收到了吗？',
    '资料许可已有回复。先对照使用条件，尚未收到样本就按原约定等待。','prepare',primary.ids[0]),sampleCheck:true},'decision',permit)
}

function recommend(f, project) {
  let plan
  if (f.read_only) {
    plan = f.status === '暂停'
      ? suggest('恢复工作前，哪些前提还需要重新核实？', '项目暂停中，只回顾已保存的条件和未解决事项。', 'resume', 'remaining')
      : suggest('本期留下了什么，哪些问题还没有结论？', '当前只回顾已保存成果和遗留问题，不自动开启下一期。', 'retained', 'remaining')
  } else {
    const checks=f.business||f.manual?[]:f.builds.map(row=>inspectBuild(f,row))
    // An initial human judgement remains useful even before an agreement is
    // written. Offer the agreement alongside it, without hiding new evidence.
    const initial=f.endpoint==='待明确'&&!f.context.goal&&!f.context.engagement_goal
    let primary
    if(f.business) primary=businessSuggestion(f)
    else if(!initial && incomplete(f)) primary=focusOn(discover,suggest('这期准备交回什么，谁来判断是否完成？','先核对本期约定，再从已有材料中选择需要做的部分。','outcome','cases','review'))
    else if(f.manual){
      primary=f.latest('adoption')?fieldSuggestion(f,'adoption',adopt):
        !reviewed(f.latest('discovery'))?fieldSuggestion(f,'discovery',discover):
        focusOn(verify,suggest('流程改动后，谁来观察一次正常办理和一次异常接手？','本期试行人工流程，先约定可比较的样本、观察时间和接手人。','adoption','value'))
    }else primary=evidenceSuggestion(f,checks)
    const first = blocker(f,checks,primary.stage)
    const check=!first&&sampleCheck(f,project,primary)
    if(check)return check
    plan = first || primary
    // A deferred failure remains a risk. Review the impact without inviting
    // the user to chase a reply on the quiet record or assume recovery.
    if(first && f.later(first.kind,first.record)){
      return focusOn(first.stage,suggest('现有记录能说明故障影响了哪些工作？',
        first.reason+'提醒已暂缓，故障仍待核实。','prepare','review'))
    }
    if(!first&&f.deferred.length&&(f.later(primary.kind,primary.record)||!primary.record&&primary.ids[0]!=='choose')){
      const next=f.active[0]
      if(next)return focusOn(primary.stage,suggest('原行动有了什么进展，还需要谁接手？','沿已有行动核对进展，其他事项按原安排等待。','follow','review'),'task',next)
      const item=f.deferred[0]
      const schedule=[item.snoozed_until&&'提醒暂缓至 '+resumeFormat.format(new Date(item.snoozed_until)),item.follow_up_on&&'约定 '+item.follow_up_on+' 跟进'].filter(Boolean)
      return {...focusOn(primary.stage,suggest('等待期间，要先整理哪些已有依据？',
        '「'+name(item)+'」'+(item.status==='受阻'?'仍受阻，':'')+schedule.join('，')+'。可以先整理已有资料和待核实的问题。','prepare','review')),shown:item}
    }
    if (first) plan.ids = [...new Set([...first.ids, ...primary.ids])].slice(0, 3)
    if (incomplete(f) && !plan.ids.includes('outcome')) plan.ids[2] = 'outcome'
    else if (hasLegacy(f, project)) plan.ids[2] = 'preserved'
  }
  return plan
}

// A single operational priority for the project, the conversation and the
// portfolio. Preserve the original next_action for navigating the register.
function workFocus(f,plan,first) {
  const waiting=f.waiting
  const stage=plan.stage||f.stage,object=plan.record
  const gaps=[]
  if(f.endpoint==='待明确')gaps.push('本期交付物')
  if(!(f.summary.goal||f.context.engagement_goal||f.context.goal))gaps.push('业务目标')
  if(!(f.summary.success_criteria||f.context.success_criteria))gaps.push('完成条件')
  const after={
    prepare:'有新依据或到约定时间，再回到原事项核实。',
    choose:'选定一个案例后，只依据它的记录和来源继续。',compare:'选定最值得试的一件事，再划定范围和验收样例。',
    follow:'确定本次变化和剩余依赖，沿原行动安排下次核实。',review:'先核对本版内容与来源，再核实对方回复及约定范围。',
    outcome:'用一条具体样例核对本期完成条件。',contract:'核对有权人的实际回复及范围。',conclusion:'确认未决事项去向后，由本人判断是否可以收尾。',
    implement:'把固定范围和可运行入口带到实际检查。',plan:'按相同版本、资料和环境运行并保存输出。',evidence:'按差异回到原案例，决定是否需要修复与回归。',
    readiness:'核实发布许可、异常退出和恢复责任。',handover:'请接手人用现有材料独立操作，核对剩余缺口。',
    decision:'取得有效回复后，核对范围、附加条件与下一次检查。',waiting:'收到回复后，回到原行动核实能否继续。',blocked:'解除条件有了依据，再沿原行动继续。',
    cases:'确认一件事发生的经过，再核对影响。',process:'找到等待或返工的环节，再评估影响。',value:'核实样本和口径，再决定是否值得试点。',
    adoption:'约定下一次真实使用观察和异常接手人。',findings:'将有来源的发现与待决定事项编入本期成果。',
    options:'由业务方选定范围，再把异常示例写进验收条件。',scope:'范围核实后，固定一版需求和验收样例。',
    repair:'修复后用原失败样例独立复测。',retest:'保留实际输出，再核对本轮范围是否满足。',
    reuse:'核对适用边界和脱敏范围，再决定是否收录。'
  }
  if(plan.sampleCheck)after.prepare='收到后先核对来源、脱敏、用途、环境和排除项。范围不明的样本先不用。'
  if(plan.kind==='delivery'&&object.acceptance==='未通过')after.handover='补齐缺口后，请验收人重新核对，并保留实际回复和依据。'
  const permission=plan.kind==='decision'&&needsPermissionReview(object)
  if(first.id==='decision'&&permission)after.decision=object.status==='附条件确认'
    ? '按原回复核实每项限制。条件未满足的部分先不用。'
    : '有回复，核实谁有权决定、允许的用途、环境和排除项。没有明确许可，先不用。'
  const title=object?first.label+' · '+name(object):first.label
  return {title,action_id:first.id,stage,differs:!f.inferred&&stage!==f.stage,why:plan.reason,
    ...(practiceType[first.id]?{practice_type:practiceType[first.id]}:{}),
    ...(permission?{permission:true}:{}),
    ...(plan.kind==='decision'&&!knownPerson(object?.decider)&&!knownPerson(object?.owner)?{needs_contact:true}:{}),
    ...(object?.follow_up_on&&!plan.sampleCheck?{follow_up_on:object.follow_up_on}:{}),
    ...(plan.milestone_on?{milestone_on:plan.milestone_on}:{}),
    ...(object?.id?{record_id:object.id,kind:plan.kind}:{}),
    owner:object?.owner||object?.decider||object?.practice?.owner||'',
    waiting:f.read_only?'':waiting.slice(0,2).map(t=>[name(t),t.owner,t.follow_up_on||t.due,t.snoozed_until&&'暂缓至 '+resumeFormat.format(new Date(t.snoozed_until))].filter(Boolean).join(' · ')).join('、'),
    agreement:f.read_only?'':gaps.join('、'),checkpoint:f.context.next_milestone||'',
    after:f.read_only?'':after[first.id]||f.context.next_milestone||'核对本次结果与依据，再决定是否继续。'}
}

export function methodGuidance(project = {}) {
  const f = facts(project)
  return guideFor(f,recommend(f,project))
}

function guideFor(f,plan) {
  const { question, reason, ids } = plan
  const actions=ids.map(id=>choice(f,id,plan))
  return { stage:f.stage, inferred:f.inferred, read_only:f.read_only, question, reason, actions, focus:workFocus(f,plan,actions[0]) }
}

// Display text only. Use the same scoped record as the recommendation, never
// infer a decision maker from another task, free text or a pending review.
const oneLine = value => typeof value==='string' ? value.replace(/\s+/g,' ').trim() : ''
function shortLine(value,limit) {
  const chars=Array.from(value)
  return chars.length>limit ? chars.slice(0,limit-1).join('')+'…' : value
}
const knownPerson = value => {
  const person=oneLine(value)
  return /待(?:定|确认|核对|明确|指定|分配)|未知|未指定|未明确|^[-—无]$/.test(person)?'':person
}
// A pending decision can have a person following up before an approver is
// known. Ask for the reply without granting that person approval authority.
function decisionQuestion(record,compact=true){
  const title=oneLine(record.title)||oneLine(record.name)||(record.subject==='data_permission'?'资料使用范围':'这件事')
  const topic=title.replace(/(?:待确认|待回复)$/,'').replace(/^确认(?=.+(?:使用|范围|许可|授权))/,'').trim()||title
  const item='「'+(compact?shortLine(topic,20):topic)+'」'
  if(record.status==='附条件确认')return item+'附带的条件都满足了吗？'
  const decider=knownPerson(record.decider)
  if(decider)return (compact?shortLine(decider,14):decider)+'对'+item+'有回复了吗？'
  const contact=knownPerson(record.owner)
  if(!contact)return '谁能确认'+item+'？'
  if(contact==='本人')return '关于'+item+'，收到回复了吗？'
  return '收到'+(compact?shortLine(contact,14):contact)+'关于'+item+'的回复了吗？'
}
function leadQuestion(f,{record,kind,ids:[action],question},hasGoal,compact=true) {
  if(action==='outcome'){
    if(!hasGoal)return '客户最希望这次解决什么问题？'
    return f.endpoint==='待明确'?'这期要交给客户什么成果？':'客户会用什么标准判断这期完成了？'
  }
  if(action==='decision'&&kind==='decision')return decisionQuestion(record,compact)
  const title=oneLine(record?.title)||oneLine(record?.name)
  if(!title)return question
  const item='「'+(compact?shortLine(title,20):title)+'」'
  const person=knownPerson(record.owner)
  const owner=compact?shortLine(person,14):person
  switch(action){
    case 'waiting':
      if(record.status==='等待实现')return item+'等的实现版本准备好了吗？'
      return (owner?owner+'跟进的':'')+item+'有新回复了吗？'
    case 'blocked': return item+'还缺什么条件才能继续？'
    case 'follow': return item+'上次跟进后有什么变化？'
    case 'repair': return kind==='task'?item+'修到哪一步了？':item+'的实际结果和预期差在哪里？'
    case 'retest': return item+'用原失败样例复测，结果怎样？'
    case 'evidence': return kind==='validation'?item+'有实际运行结果了吗？':item+'还缺哪条实际检查结果？'
    case 'recovery': return item+'有恢复运行的记录了吗？'
    case 'scope':
      if(kind==='version'&&withdrawn(record))return item+'不再有效，本轮范围要怎么调整？'
      if(kind==='version'&&record.confirmation?.status==='附条件确认')return item+'附带的条件都满足了吗？'
      return kind==='professional'?item+'先验证哪一小段？':item+'的范围有明确答复了吗？'
    case 'implement': return item+'先跑通哪一条业务流程？'
    case 'handover': return kind==='delivery'&&(record.acceptance==='未通过'||knownPerson(record.receiver))?question:item+'交给谁接手？'
    case 'review': return kind==='professional'?item+'还有哪条结论需要核实来源？':question
    default: return question
  }
}

// Keep the question, supporting fact and follow-up on the same record.
// A parallel appointment can have a different owner and no decision rights.
function projectBrief(f,plan,hasGoal) {
  const {kind,record}=plan
  const other=f.waiting.find(row=>row.title&&row!==plan.shown&&
    !(kind==='task'&&(row===record||(row.id&&row.id===record?.id))))
  let detail=plan.reason
  if(kind==='decision'&&!plan.sampleCheck){
    const scope=oneLine(record.scope)
    const conditional=record.status==='附条件确认'
    detail=scope&&!/^(待确认|待核实|待补充|待明确|暂无|无|未定|[-—])$/.test(scope)
      ? (conditional?(knownPerson(record.decider)||'对方')+'已附条件确认。':'')+scope
      : conditional?'请对照原回复，逐条检查附加条件。':'请核实谁能决定、同意了哪些内容，以及是否有附加条件。'
    if(record.follow_up_on)detail='约定 '+record.follow_up_on+' 复查。'+detail
  }else if(kind==='task'){
    const owner=knownPerson(record.owner)
    const note=oneLine(record.note)
    const contact=owner&&record.status!=='等待他人'?'由'+owner+'跟进。':''
    detail=(contact+note||plan.reason)+(record.follow_up_on?' 约定 '+record.follow_up_on+' 跟进。':'')
  }
  return {question:leadQuestion(f,plan,hasGoal,false),detail,
    waiting:other?{title:oneLine(other.title),owner:knownPerson(other.owner),status:other.status,
      ...(other.follow_up_on?{follow_up_on:other.follow_up_on}:{}),...(other.snoozed_until?{snoozed_until:other.snoozed_until,resume_at:resumeFormat.format(new Date(other.snoozed_until))}:{})}:null}
}

// Looking at a different stage never changes the agreed scope or the focus
// recorded on the project. Expose only the lesson the user actually sent.
export function workbenchGuidance(project) {
  const f = facts(project)
  const plan = recommend(f,project)
  const guide = {...guideFor(f,plan),practices:Object.keys(topics).map(id=>choice(f,id))}
  if (guide.read_only) return guide
  const goal=oneLine(f.summary.goal)||oneLine(f.context.engagement_goal)||oneLine(f.context.goal)
  guide.lead={goal:shortLine(goal||(f.endpoint==='待明确'?'尚未明确':f.endpoint),52),question:leadQuestion(f,plan,!!goal)}
  guide.brief=projectBrief(f,plan,!!goal)
  guide.coach = fieldCoach(guide.focus.stage,guide.actions[0],f.endpoint)
  if(plan.opening){
    guide.coach={how:'先选一条已有线索。没有线索时，先准备一句可以问交接人的话。',example:'同事说客户经常返工，具体发生在哪一步还要核实。',done:'知道下一步向谁核实哪件事。',request:openingRequest}
  }else if(plan.sampleCheck){
    guide.coach={how:'先确认样本是否收到，再逐条对照许可原话。',example:'只允许在隔离环境使用脱敏工单时，收到原始工单也不能直接使用。',done:guide.focus.after,request:guide.actions[0].request}
  }else if(guide.focus.action_id==='handover'&&plan.kind==='delivery'&&plan.record.acceptance==='未通过'){
    guide.coach={how:'把验收意见逐条对照原约定，先看哪一项仍缺依据。',example:'已交给夜班主管，但缺少异常接手说明，仍需补齐并复验。',done:guide.focus.after,request:guide.actions[0].request}
  }else if(guide.focus.action_id==='decision'&&guide.focus.permission){
    guide.coach={how:plan.record.status==='附条件确认'?'逐项对照原回复与满足条件的证据。':'沿原事项核实回复。经手人可以转达，有权人才能决定。',
      example:'允许在隔离环境使用脱敏工单，不代表可以使用原始工单。',done:guide.focus.after,request:guide.actions[0].request}
  }else if(guide.focus.action_id==='prepare'){
    guide.coach={how:'先区分已有依据和待核实的信息，按原计划等待。',example:'可以先整理已经获准使用的资料。',done:'知道下一次核实前可以准备什么。',request:guide.actions[0].request}
  }
  if(guide.focus.action_id==='choose'&&f.decisions.length>1){
    guide.coach.request=guide.actions[0].request
  }
  if(guide.focus.record_id&&['decision','waiting','blocked','follow','scope'].includes(guide.focus.action_id)){
    guide.follow_up=followUpRequest
  }
  guide.check_stage = '请对照现有证据和本期目标判断现在最值得关注的 FDE 阶段。先说明理由，给我两到三个合理选项或让我自填。等我明确选择后，沿用真实依据，准备阶段调整和下一检查点候选供我核对。不要自动变更状态。'
  const scope = '保留当前阶段和交付约定。'+(f.business?'只关注本期'+f.endpoint+'。':'')
  guide.paths = stages.map(stage=>{
    const {question,ids} = stageSuggestion({...f,stage})
    const action = choice(f,ids[0])
    const {how,example,done} = fieldCoach(stage,action,f.endpoint)
    return {id:action.id,stage,question,coach:{how,example,done},label:action.label,request:'请从「'+stage+'」的角度看本期工作。'+scope+action.request}
  })
  return guide
}

// Use fixed teaching content only. Never send local examples, record titles
// or other available paths as evidence or instructions.
export function selectedCoaching(guide, text) {
  if (!guide?.coach) return
  const guided = guide.coach.request === text
  const path = guide.paths.find(row => row.request === text)
  const action = guided ? guide.actions[0] : path || guide.actions.find(row => row.request === text)
  if (!action) return
  const discussion_only = designDiscussion.has(action.id)
  if (!guided && !path && !discussion_only) return
  const stage = path?.stage || guide.focus.stage
  const {how,done} = guided ? guide.coach : path?.coach || fieldCoach(stage,action)
  return {stage,action_id:action.id,how,done,exploring:!!path,discussion_only}
}

// One entry per active project. Within a priority preserve the existing
// workspace order, never use the number of records as a progress score.
const priorities = ['受阻', '待决定', '待验证', '待跟进', '待明确', '推进中']
function priorityOf(f, first, stage) {
  if(first==='choose'&&f.decisions.length>1)return '待决定'
  if(first==='prepare')return f.context.health==='受阻'||f.tasks.some(t=>t.status==='受阻')||deploymentProblem(f.deployment)||f.builds.some(row=>inspectBuild(f,row).failed)?'受阻':'推进中'
  if (f.context.health === '受阻' || ['blocked', 'repair'].includes(first) || first === 'recovery' && f.deployment?.status === '失败') return '受阻'
  if (first === 'decision' || first==='scope'&&f.versions.length || f.scopeLost && !f.business || first==='contract' && f.summary.next_action?.intent==='commercial_reply') return '待决定'
  if (['evidence', 'retest', 'barrier', 'review', 'value'].includes(first) ||
      (!f.business && stage === adopt && (!reviewed(f.latest('adoption')) || missing(f.latest('adoption')).length))) return '待验证'
  if (['follow','waiting', 'recovery'].includes(first) || f.context.health === '需关注' || f.summary.risks?.some(r => r.severity !== 'unknown')) return '待跟进'
  if (incomplete(f)) return '待明确'
  return '推进中'
}

export function methodFocus(projects = []) {
  const rows = []
  for (const project of projects) {
    const f = facts(project)
    if (f.read_only) continue
    const plan = recommend(f, project)
    const { question, reason, ids } = plan
    const focus=workFocus(f,plan,choice(f,ids[0],plan))
    rows.push({ project_id: project.id, name: project.name, stage:f.stage, inferred:f.inferred, question, reason, focus, priority:priorityOf(f,ids[0],focus.stage) })
  }
  const rank=row=>row.focus.milestone_on?-1:row.focus.action_id==='prepare'?priorities.length:row.focus.permission?0:priorities.indexOf(row.priority)
  const date=row=>row.focus.milestone_on||row.focus.follow_up_on||'9999'
  const compare=(a,b)=>rank(a)-rank(b)||date(a).localeCompare(date(b))
  rows.sort(compare)
  if(rows.length>1&&compare(rows[0],rows[1])===0)for(const row of rows)if(compare(row,rows[0])===0)row.equal_priority=true
  return rows
}
