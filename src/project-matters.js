import { deriveProjectProgress, validationCoverage } from './current-progress.js'
import { validationResult, isActualValidation } from './validation-state.js'
import { currentProfessionalArtifacts, isProfessionalReviewed, hasBusinessDecision } from './engagement.js'
import {summarizeCommercial,commercialActions,commercialHandoff,COMMERCIAL_STATUS_LABELS} from './commercial-records.js'

const list = value => Array.isArray(value) ? value : []
const clean = value => typeof value === 'string' ? value.trim() : ''
const refs = row => list(row.requirement_version_ids || row.requirementVersions)
const buildId = row => row.build_id || row.build || row.actualBuild || row.candidateBuild || ''
const outcome = validationResult
const actual = isActualValidation
const closedTasks = new Set(['已完成', '取消'])
const closedDecisions = new Set(['已确认', '已批准', '不通过', '拒绝', '撤回'])
const closedVersions = new Set([...closedDecisions, '已废弃'])
const cancelled = new Set(['取消', '已取消', '撤回', '已废弃'])
const terminal = new Set(['本期完成', '暂停', '已结束'])
const kindNames = { task: '行动', decision: '客户决定', version: '需求版本', iteration: '本轮安排', build: '固定实现', validation: '验证', deployment: '部署', delivery: '交接', note: '工作记录', project: '项目判断', files: '原件位置', output: '文件输出' }
const unique = rows => [...new Map(rows.filter(row => row?.id).map(row => [row.id, row])).values()]
const readObject = value => {
  if (value && typeof value === 'object') return value
  if (typeof value === 'string') { try { return JSON.parse(value) || {} } catch {} }
  return {}
}

function evidenceRefs(row, professionalById) {
  const result = [], seen = new Set()
  const add = (type, value, label) => {
    value = clean(value)
    if (!value || seen.has(type + ':' + value)) return
    seen.add(type + ':' + value); result.push({ type, value, label })
  }
  for (const source of [row, row.confirmation || {}]) {
    add('statement', source.evidence, '登记依据')
    add('path', source.evidence_path, '依据文件')
  }
  add('path', row.path, '业务记录')
  add('path', row.original_path, '保留原件')
  add('path', row.reading_path, '成果阅读稿')
  // An explicit link pins one artifact version. Do not follow its family to a
  // newer version or turn a linked artifact into permission to open files.
  const linked = new Set(list(row.source_professional_ids).map(clean).filter(Boolean))
  for (const id of linked) {
    const source=professionalById.get(id)
    result.push({type:'professional',value:id,label:'来源成果',
      display:source?(clean(source.title)||'专业成果')+' · v'+(source.version||1):'原版本暂不可用，请核对来源'})
  }
  for(const source of list(row.source_refs)) {
    if(source.record_id&&!linked.has(source.record_id))add('record',source.record_id,'来源记录：'+(clean(source.name)||source.record_id))
    if(source.source_id)add('source',source.source_id,'所选资料：'+(clean(source.name)||source.source_id))
    const path=clean(source.path)
    // An external selected receipt remains provenance, never a clickable
    // project-relative file grant. Nothing is opened by this read model.
    if(path)add(path.startsWith('/')||/^[a-z]:[/\\]/i.test(path)?'statement':'path',path,'来源资料：'+(clean(source.name)||path))
  }
  if(row.stakeholder?.authority_evidence)add('statement',row.stakeholder.authority_evidence,'本人权限核实依据')
  return result
}
const hasEvidence = row => !!(clean(row.evidence) || clean(row.evidence_path) || clean(row.confirmation?.evidence) || clean(row.confirmation?.evidence_path))

/** A complete, read-only index of registered matters. No directory or document reads. */
export function projectMatters(project = {}) {
  // Derivation writes summaries on its argument; own a copy so callers keep their snapshot.
  const input = structuredClone(project), context = readObject(input.context)
  const iterations = unique(list(input.iterations))
  const builds = unique([...iterations.flatMap(round => list(round.builds)), ...list(input.builds)])
  const requirements = unique(list(input.requirements))
  const versions = unique([...requirements.flatMap(requirement => list(requirement.versions).map(version => ({ ...version, requirement_id: version.requirement_id || requirement.id }))), ...list(input.versions)])
  const start = Number(input.period_start_revision ?? input.engagement_summary?.period_start_revision) || 0
  const p = deriveProjectProgress({ ...input, id: input.id || input.project_id || input.active_project?.id || '', name: input.name || input.project_name || input.active_project?.name || '', context,
    period_start_revision: start, requirements: requirements.map(requirement => ({ ...requirement, versions: versions.filter(version => version.requirement_id === requirement.id) })), iterations, builds,
    tasks: unique(list(input.tasks)), decisions: unique(list(input.decisions)), validations: unique(list(input.validations)).map(row => ({ ...row, actual_run: actual(row) })), deployments: unique(list(input.deployments)), deliveries: unique(list(input.deliveries)), activity: list(input.activity) })
  const summary = { ...p.engagement_summary, active: !terminal.has(p.engagement_summary.status) && !input.archived }
  const inPeriod = row => !start || (Number(row.record_revision) || 0) >= start
  const businessOnly = ['调研成果', '合同与方案'].includes(summary.endpoint)||p.context?.trial_mode==='人工流程'
  const requirementNames = new Map(requirements.map(row => [row.id, row.name]))
  const latestVersions = new Set(requirements.map(row => versions.filter(version => version.requirement_id === row.id).at(-1)?.id).filter(Boolean))
  // Version-only inputs can still represent a fixed requirement without its parent row.
  for (const row of versions) if (!requirementNames.has(row.requirement_id)) {
    const latest = versions.filter(version => version.requirement_id === row.requirement_id).at(-1)
    if (latest) latestVersions.add(latest.id)
  }
  const currentBuilds = p.builds.filter((build, index) => !p.builds.slice(index + 1).some(later => build.iteration_id && later.iteration_id === build.iteration_id && refs(build).length && refs(build).every(id => refs(later).includes(id))))
  const currentBuildIds = new Set(currentBuilds.map(row => row.id)), effectiveValidations = new Set(), conditionReviews = new Set(), pendingPlans = new Set()
  for (const build of currentBuilds) {
    const coverage = validationCoverage(p.validations, build.id, refs(build),build.source_validation_id)
    for (const row of coverage.effective) effectiveValidations.add(row.id)
    if(coverage.runs.length){
      for(const plan of coverage.pendingPlans)pendingPlans.add(plan.id)
      if(coverage.pending.length&&!coverage.pendingPlans.size)conditionReviews.add(coverage.runs.at(-1).id)
    }
    if (coverage.covered === refs(build).length && coverage.statuses.every(status => status === '通过') && coverage.conditions.size > 1) {
      const last = coverage.runs.at(-1); if (last) conditionReviews.add(last.id)
    }
  }
  const items = [], records = new Map()
  const professionals=unique(list(input.professionals).filter(row=>row&&(!row.project_id||row.project_id===p.id)))
  const professionalById=new Map(professionals.map(row=>[row.id,row]))
  function add(kind, row, extra = {}) {
    const status = kind === 'version' ? row.confirmation?.status || row.status || '待核对' : kind === 'validation' ? outcome(row) : row.status || (kind === 'note' ? '已记录' : '待核对')
    const period = inPeriod(row) ? 'current' : 'legacy'
    const closed = kind === 'task' ? closedTasks.has(status) : kind === 'decision' ? closedDecisions.has(status) : kind === 'version' ? closedVersions.has(status) : kind === 'validation' ? actual(row) && status === '通过' : kind === 'deployment' ? ['已部署', '已回滚', '停止', '取消', '已取消'].includes(status) : kind === 'delivery' ? ['已交付', '已完成', '拒绝', '撤回', '取消', '已取消'].includes(status) : kind === 'note' || ['已完成', '已结束', '取消', '已取消'].includes(status)
    const item = { id: kind + ':' + row.id, kind, kind_label: kind==='task'&&row.milestone?'关键节点':kindNames[kind], record_id: row.id, name: row.title || row.name || kindNames[kind], status, current_status: row.current_status || status,
      period, closed, cancelled: cancelled.has(status), superseded: false, requires_me: false, handling_reason: '', owner: clean(row.owner || row.decider || row.confirmation?.decider), due: clean(row.due),
      ...(kind==='decision'&&row.follow_up_on?{follow_up_on:row.follow_up_on}:{}),
      ...(kind==='task'?{follow_up_on:clean(row.follow_up_on),planned_start:clean(row.planned_start),planned_finish:clean(row.planned_finish),completed_on:clean(row.completed_on),milestone:row.milestone===true,completion_criteria:clean(row.completion_criteria)}:{}),
      relations: { requirement_id: row.requirement_id || '', requirement_version_ids: refs(row), iteration_id: row.iteration_id || '', iteration_scope_version: row.iterationScopeVersion ?? row.scopeVersion ?? '', build_id: buildId(row), source_task_id: row.source_task_id || '', source_validation_id: row.source_validation_id || '' },
      evidence_refs: evidenceRefs(row,professionalById), history_count: ['history', 'scope_history', 'confirmation_history', 'arrangement_history', 'progress'].reduce((sum, key) => sum + list(row[key]).length, 0),
      summary: clean(row.summary || row.note || row.scope), actions: [], ...extra }
    items.push(item); records.set(item.id, row); return item
  }
  for (const row of p.tasks) add('task', row)
  for (const row of p.decisions) add('decision', row)
  for (const row of versions) add('version', row, { name: [requirementNames.get(row.requirement_id) || '需求', row.name].filter(Boolean).join(' · '), superseded: !latestVersions.has(row.id) })
  for (const row of p.iterations) add('iteration', row)
  for (const row of p.builds) add('build', row, { superseded: !currentBuildIds.has(row.id) })
  for (const row of p.validations) {
    const built = p.builds.find(build => build.id === buildId(row))
    const coveredByResult = built && !pendingPlans.has(row.id) && refs(row).length && refs(row).every(id => validationCoverage(p.validations.filter(actual), built.id, [id]).covered)
    add('validation', row, { actual_run: actual(row), purpose: row.purpose || (actual(row) ? 'result' : ['未运行', '待验证'].includes(outcome(row)) ? 'plan' : outcome(row) === '样例' ? 'sample' : 'result'), superseded: !!built && (!currentBuildIds.has(built.id) || (actual(row) ? !effectiveValidations.has(row.id) : !!coveredByResult)) })
  }
  for (const row of p.deployments) add('deployment', row)
  for (const row of p.deliveries) add('delivery', row, row.acceptance==='未通过'
    ? {closed:false,current_status:row.status+'，验收未通过'} : {})
  const currentProfessionalIds=new Set(currentProfessionalArtifacts({...input,professionals}).map(row=>row.id))
  for(const row of professionals) {
    const current=currentProfessionalIds.has(row.id)
    add('professional',row,{kind_label:'专业成果',status:current?'草稿':'历史版本',current_status:isProfessionalReviewed(row)?'本人已核对 v'+row.version+(current?'':' · 历史版本'):current?'已登记待核对':'历史版本保留',review:isProfessionalReviewed(row)?row.review:null,professional_kind:row.kind,family_id:row.family_id||row.id,version:row.version||1,current,superseded:!current,path:row.path||'',reading_path:row.reading_path||'',authority_status:row.stakeholder?.authority_status||'',history_count:professionals.filter(prior=>prior.family_id&&prior.family_id===row.family_id&&prior.id!==row.id).length})
  }
  const commercials=unique(list(input.commercials)),commercialSummary=input.commercial_summary||summarizeCommercial(commercials)
  for(const row of commercials){
    const current=row.current!==false,alerts=commercialSummary.alerts.filter(alert=>alert.record_id===row.id),actions=current?commercialActions(row).map(action=>commercialHandoff(row,action)):[]
    add('commercial',row,{kind_label:'合同与收款',commercial_kind:row.kind,project_period_status:summary.status,project_closed:!summary.active,family_id:row.family_id,version:row.version,current,superseded:!current,status:current?COMMERCIAL_STATUS_LABELS[row.status]:'历史版本',recorded_status:row.status,current_status:COMMERCIAL_STATUS_LABELS[row.status],closed:['terminated','accepted','cancelled','received','refunded','issued','credited','void'].includes(row.status),cancelled:['cancelled','void'].includes(row.status),requires_me:current&&alerts.length>0&&!input.archived,handling_reason:alerts.map(alert=>alert.summary).join('；'),summary:alerts.map(alert=>alert.summary).join('；')||row.summary||row.note||'',actions:[...actions,{action:'commercial',id:row.id,label:'查看经营记录'}],due:row.due_date||row.delivery_due_date||'',relations:{contract_id:row.contract_id||'',milestone_id:row.milestone_id||'',source_id:row.source_id||'',requirement_version_ids:[]},currency:row.currency,amount:row.amount??row.payment_amount??null,path:row.path,reading_path:row.reading_path})
  }
  const notes = unique(p.activity.filter(event => event.type === 'project.note').map(event => {
    const data = readObject(event.after_value)
    return { ...data, id: data.id || String(event.sequence ?? event.revision ?? ''), name: clean(data.note || event.detail) || '推进记录', note: clean(data.note || event.detail), record_revision: event.revision, evidence_path: data.evidence_path || '' }
  }))
  for (const row of notes) add('note', row)

  const action = (item, key, id, label) => { if (id) item.actions.push({ action: key, id, label }) }
  for (const item of items) {
    const row = records.get(item.id), available = summary.active && !item.cancelled && !item.superseded
    if(item.kind==='commercial')continue
    if(item.kind==='professional')action(item,'professional',row.id,item.current?'查看专业成果':'查看历史版本')
    const activeResult = item.kind === 'validation' && actual(row) && effectiveValidations.has(row.id)
    if (available) {
      if (item.kind === 'task' && !item.closed && ['待处理', '进行中'].includes(item.status)) item.handling_reason = item.period === 'legacy' ? '遗留行动尚未完成，可核对本期是否继续' : '已有行动待继续，可记录本次进展或调整安排'
      if (item.kind === 'task' && !item.closed && item.status === '受阻') item.handling_reason = item.period === 'legacy' ? '遗留行动受阻，核对是否影响本期及解除条件' : '行动已登记受阻，需要明确解除条件'
      if (item.kind === 'decision' && !item.closed) item.handling_reason = item.period === 'legacy' ? '遗留决定尚未取得有效回复，核对本期是否仍需办理' : '需要有权角色判断或确认，尚未取得有效结论'
      if (item.kind === 'version' && !item.closed && item.period === 'current') item.handling_reason = '当前需求版本的范围与确认依据待核对'
      if (!businessOnly && activeResult && ['未通过', '部分通过', '受阻'].includes(item.status)) item.handling_reason = item.period === 'legacy' ? '遗留实际检查有缺口，核对是否影响本期' : '当前固定范围的实际检查有缺口，需要判断修复或调整范围'
      if (!businessOnly && conditionReviews.has(row.id) && item.kind === 'validation') item.handling_reason = p.builds.find(b=>b.id===buildId(row))?.validation_summary?.pending?.[0]||'各范围在不同条件下分别通过，整体结果需要核对'
      if (!businessOnly && item.kind==='validation' && pendingPlans.has(row.id)) item.handling_reason = '样本 '+row.sample_id+' 还没有与原计划匹配的实测记录'
      if (!businessOnly && item.kind === 'validation' && item.purpose === 'result' && !item.actual_run) item.handling_reason = '登记了结果但未登记实际运行，不能作为通过依据'
      if (!businessOnly && item.kind === 'deployment' && item.status === '失败') item.handling_reason = item.period === 'legacy' ? '遗留部署登记失败，核对是否影响本期及恢复安排' : '部署登记失败，需要核对本次影响与恢复安排'
      if(item.kind==='delivery'&&['已签收','附条件签收'].includes(item.status)&&!['已验收','通过'].includes(row.acceptance))item.handling_reason='已收件，仍需核对附加条件和实际验收结果'
      if(item.kind==='delivery'&&row.acceptance==='未通过')item.handling_reason='正式验收未通过，核对缺口和重新验收的依据'
      item.requires_me = !!item.handling_reason
    }
    if (!available) continue
    const normalPeriod = item.period === 'current'
    if (item.kind === 'task' && !item.closed) {
      action(item, 'task-progress', row.id, '记录进展'); action(item, 'task-details', row.id, '修改安排')
    }
    if (item.kind === 'decision' && !item.closed) action(item, 'progress-decision', row.id, '记录后续结果')
    if (businessOnly || !normalPeriod) continue
    if (item.kind === 'version') {
      if (!item.closed) {
        action(item, 'confirm-version', row.id, '核对需求确认')
        // Planning may retain an unconfirmed scope; it never confirms it.
        if (!p.iterations.some(round => refs(round).includes(row.id) && inPeriod(round))) action(item, 'iteration-for', row.id, '安排本轮实现')
      }
      if (['已确认', '已批准'].includes(item.status)) {
        const round = p.iterations.find(round => refs(round).includes(row.id) && inPeriod(round))
        action(item, round ? 'journey-implementation' : 'iteration-for', round?.id || row.id, round ? '登记本轮成果' : '安排本轮实现')
      }
    }
    if (item.kind === 'iteration' && !item.closed) {
      action(item, 'journey-implementation', row.id, '登记本轮成果'); action(item, 'revise-iteration', row.id, '调整本轮范围')
    }
    if (item.kind === 'build') {
      action(item, 'validate-build', row.id, '验证此实现')
      if (row.validation_summary?.full_pass) action(item, 'deliver-build', row.id, '准备此实现交接')
    }
    if (item.kind === 'validation') {
      if (item.purpose === 'plan') action(item, 'complete-validation', row.id, '填写本次结果')
      else if (item.purpose !== 'sample') {
        const repair = p.tasks.find(task => task.source_validation_id === row.id && !closedTasks.has(task.status)) || p.tasks.find(task => task.source_validation_id === row.id && task.status === '已完成')
        // An unrun reported gap can be investigated or prepared for repair;
        // it still cannot become actual acceptance or a passing handover.
        if ((activeResult || !item.actual_run && item.purpose === 'result') && ['未通过', '部分通过', '受阻'].includes(item.status)) {
          if (repair?.status === '已完成') {
            const built = p.builds.find(build => build.source_task_id === repair.id)
            action(item, built ? 'validate-build' : 'build-from-task', built?.id || repair.id, built ? '检查修复后的实现' : '登记修复后的实现')
          } else action(item, repair ? 'task-progress' : 'task-from-validation', repair?.id || row.id, repair ? '继续原修复行动' : '安排修复')
        }
        action(item, 'retest', row.id, '基于本次复测')
        if (activeResult && item.status === '通过' && p.builds.find(build => build.id === buildId(row))?.validation_summary?.full_pass) action(item, 'deliver-build', buildId(row), '准备此实现交接')
      }
    }
    if (item.kind === 'task' && row.source_validation_id && item.status === '已完成') {
      const built = p.builds.find(build => build.source_task_id === row.id)
      action(item, built ? 'validate-build' : 'build-from-task', built?.id || row.id, built ? '检查修复后的实现' : '登记修复后的实现')
    }
    if (item.kind === 'deployment' && !item.closed) action(item, 'progress-deployment', row.id, '记录后续结果')
    if (item.kind === 'delivery' && !item.closed) {
      if (item.status === '待组包') action(item, 'journey-delivery_package', row.id, '核对并生成交接材料')
      action(item, 'progress-delivery', row.id, '记录后续结果')
    }
  }
  // Project-level judgements and recoverable storage issues may have no task.
  // Index the original project/operation rather than inventing a business row.
  for (const risk of summary.risks.filter(risk => ['project', 'files', 'output'].includes(risk.kind) && risk.severity !== 'unknown')) {
    if (items.some(item => item.kind === risk.kind && item.record_id === risk.record_id)) continue
    add(risk.kind, { id: risk.record_id || p.id, name: risk.title, status: risk.status, evidence: risk.evidence_ref }, {
      virtual: true, period: 'current', requires_me: summary.active, handling_reason: risk.summary,
    })
  }
  const counts = { total: items.length, current: 0, legacy: 0, open: 0, completed: 0, cancelled: 0, requires_me: 0, by_kind: Object.fromEntries(Object.keys(kindNames).map(kind => [kind, 0])) }
  if(professionals.length){counts.by_kind.professional=0;counts.professional_versions=professionals.length;counts.professionals_current=currentProfessionalIds.size}
  if(commercials.length){counts.by_kind.commercial=0;counts.commercial_versions=commercials.length;counts.commercial_current=commercials.filter(row=>row.current!==false).length}
  for (const item of items) {
    counts[item.period]++; counts.by_kind[item.kind]++
    if(item.kind==='professional')continue
    if (item.cancelled) counts.cancelled++; else if (item.closed) counts.completed++; else counts.open++
    if (item.requires_me) counts.requires_me++
  }
  const checklist = buildChecklist(p, summary, items, records)
  return { project_id: p.id, summary, counts, items, checklist, coverage: { source: 'SQLite', original_files_read: false, period_start_revision: start, note_limit: '仅覆盖传入的已保存记录；不读取资料正文，不以文件名、记录数量或完成率认定成果合格。' } }
}

function buildChecklist(project, summary, items, records) {
  const current = kind => items.filter(item => item.kind === kind && item.period === 'current' && !item.cancelled && !item.superseded)
  const rows = [], add = (id, title, registered, detail, selected = [], needsMe = false) => rows.push({ id, title, status: registered ? '已登记' : '待核对', detail, item_ids: selected.map(item => item.id), evidence_refs: uniqueEvidence(selected.flatMap(item => item.evidence_refs)), requires_me: summary.active && needsMe })
  const described = summary.endpoint !== '待明确' && !!summary.goal && !!summary.success_criteria
  add('agreed-outcome', '本期交回什么，怎样算完成', described, described ? '已登记“' + summary.endpoint + '”及完成条件；是否达成仍需核对本期实际成果。' : '可以直接和助手说明本期要交回什么、谁核对、满足什么条件；无需先补整套流程。', [], !described)
  const notes = current('note'), decided = current('decision').filter(item=>hasBusinessDecision(records.get(item.id)))
  const outcome=new Map(summary.outcome_reports.map(row=>[row.id,row]))
  const reports=current('professional').filter(item=>outcome.has(item.record_id))
  const sourcedReports=reports.filter(item=>outcome.get(item.record_id).sourced)
  const reviewedReports=sourcedReports.filter(item=>outcome.get(item.record_id).reviewed)
  const reviewedVersions=reviewedReports.map(item=>'「'+item.name+'」v'+item.version).join('、')
  if (summary.endpoint === '调研成果') {
    const sources=notes.filter(item=>hasEvidence(records.get(item.id)))
    const findings=reviewedReports.length?reviewedVersions+'已有来源与本人核对回执，交付另行核实。':
      sourcedReports.length?'本期调研材料已登记待核对，请核对发现、来源、适用范围和限制，不自动认定调研结论已确认或交付完成。':
      reports.length?'沿本期调研报告补充原始来源，再核对修订版。':'请从已有访谈和现场记录整理本期调研报告，注明来源与限制。'
    add('research-findings','调研发现与来源',sourcedReports.length>0,findings,[...reports,...sources])
    add('research-conclusion','调研结论与仍待确认的问题',reviewedReports.length>0,
      reviewedReports.length?reviewedVersions+'已有本人核对回执。客户确认和本期收尾仍分别办理。':
        sourcedReports.length?'请核对本版正文、来源与待确认问题，保留未决项和跟进人。':'请先明确本期调研报告及依据，工作记录和客户决定可作参考。',
      [...sourcedReports,...decided])
  } else if (summary.endpoint === '合同与方案') {
    const materials=reviewedReports.length?reviewedVersions+'已有本人核对回执。':
      sourcedReports.length?'方案材料已登记待核对，请核实范围与来源。':
      reports.length?'沿本期方案补齐来源，核对修订版。':'请整理一份有来源的交付方案，写明约定范围和限制。'
    add('commercial-materials','本期方案与范围材料',sourcedReports.length>0,materials+'登记不证明客户选定、合同签署或生效。',reports)
    add('commercial-outcome', '方案范围与商务结论', decided.length > 0, decided.length ? '已有附依据的本期决定；请核对约定范围、签署或本期终止结论，记录本身不证明合同已生效。' : '方案范围及签署、未签署或本期终止的真实结论待核对；无需登记实现、验证或部署。', decided.length ? decided : notes)
  } else if (project.context?.trial_mode==='人工流程'&&summary.endpoint!=='待明确') {
    const observations=current('professional').filter(item=>records.get(item.id)?.practice?.type==='adoption')
    const observed=observations.filter(item=>['independent','assisted','abandoned','exception'].includes(records.get(item.id)?.practice?.observed))
    add('manual-trial','现场试行与异常交接',observed.length>0,observed.length?'已有现场观察，仍需按相同口径核对效果。':'请在现场观察正常和例外样本，核实遇到问题由谁接手。',observations)
  } else if (summary.endpoint !== '待明确') {
    const rounds = current('iteration'), builds = current('build'), fixed = [...rounds, ...builds]
    const fixedIds = new Set(fixed.flatMap(item => item.relations.requirement_version_ids))
    const confirmed = items.filter(item => item.kind === 'version' && ['已确认', '已批准'].includes(item.status) && (item.period === 'current' || fixedIds.has(item.record_id)))
    const knownIds = new Set(confirmed.map(item => item.record_id))
    const scopeKnown = fixedIds.size > 0 && [...fixedIds].every(id => knownIds.has(id))
    add('fixed-scope', '本轮范围与有效确认', scopeKnown, scopeKnown ? '本期安排或实现已关联固定需求版本，关联版本有确认状态；请核对本次取舍及确认依据。' : '本期范围及有效确认待核对；旧版本只有明确关联本期安排后才作为本期范围依据。', fixed.length ? [...fixed, ...confirmed] : current('version'))
    add('implementation', '本期实际实现', builds.length > 0, builds.length ? '已有本期固定实现记录；登记说明不证明实现已运行或通过检查。' : '尚无本期固定实现登记；旧实现保留供查阅，不自动算作本期成果。', builds)
    const passed = builds.filter(item => project.builds.find(build => build.id === item.record_id)?.validation_summary?.full_pass)
    const actualChecks = current('validation').filter(item => item.actual_run)
    const checksComplete = builds.length > 0 && passed.length === builds.length && actualChecks.length > 0
    add('actual-checks', '固定范围的实际检查结果', checksComplete, checksComplete ? '当前本期实现的固定范围已有同条件实际通过记录；仍需本人核对原始输出与约定完成条件。' : '本期固定范围的实际结果尚未齐备或仍需核对；计划、样例和未运行记录均不能代替实际通过。', actualChecks.length ? actualChecks : current('validation'), actualChecks.some(item => item.requires_me))
    const delivery = current('delivery'), handed = delivery.filter(item => ['已提交', '客户已确认', '已签收', '附条件签收', '已交付', '已完成'].includes(item.status) && hasEvidence(records.get(item.id)))
    add('handoff', '约定的本期交回与接手', handed.length > 0, handed.length ? '已有附依据的本期交接进展；已提交、客户确认与交付完成仍按各自真实状态区分，不自动认定验收。' : '本期实际交回及接手情况待核对；生成材料包只代表备好了材料。部署仅在本期约定需要时办理。', delivery)
  }
  // Stage prompts are advisory. A field observation or adoption review cannot
  // stand in for a contracted report, client decision, acceptance or sign-off.
  const practices=current('professional').filter(item=>records.get(item.id)?.practice)
  const related={'调查与范围':['discovery'],'技术策略与系统设计':['value'],'验证与解除阻塞':['value'],'推动采用':['adoption','value'],'沉淀复用':['reuse']}
  const titles={discovery:'现场案例与现状流程',value:'业务指标前后对比',adoption:'独立使用与采用障碍',reuse:'可复用内容与复验条件'}
  const examples={discovery:'近期是谁遇到了什么问题？请从一次实际经历开始。',value:'用什么指标判断改善？前后数据的来源和口径是否一致？',adoption:'谁能独立完成真实工作？出错时由谁接手？',reuse:'哪些做法值得带到下个项目？到新环境必须重测什么？'}
  const focus=summary.endpoint==='待明确'?[]:related[project.context.stage]||[]
  for(const [type,title] of Object.entries(titles)){
    const selected=practices.filter(item=>records.get(item.id).practice.type===type)
    if(!selected.length&&(!focus.includes(type)||(['调研成果','合同与方案'].includes(summary.endpoint)&&['adoption','reuse'].includes(type))))continue
    const detail=selected.map(item=>{
      const row=records.get(item.id),result=row.practice_result
      return ['「'+item.name+'」v'+item.version,result?.summary,result?.missing?.length?'待核实 '+result.missing.join('、'):'',isProfessionalReviewed(row)?'本人已核对本版':'本版待本人核对'].filter(Boolean).join('。')
    }).join('；')||examples[type]
    add('practice-'+type,title,!!selected.length,detail+'（按需参考，不影响本期收尾）',selected)
  }
  if (summary.endpoint === '待明确') return rows
  const conclusion = clean(summary.evidence)
  add('period-conclusion', summary.endpoint === '持续迭代' ? '本期结论与下一期边界' : '本期结论与遗留安排', terminal.has(summary.status) && !!conclusion,
    terminal.has(summary.status) ? '本人已登记“' + summary.status + '”' + (conclusion ? '及状态依据；该登记不替代成果核验，也不会自动新建下一期。' : '，状态依据仍待核对；不会自动重开本期。') : '当前仍为进行中；按约定成果核对是否收尾或继续，不要求为了填齐页面而进入后续阶段。')
  return rows
}

function uniqueEvidence(rows) {
  return [...new Map(rows.map(row => [row.type + ':' + row.value, row])).values()]
}
