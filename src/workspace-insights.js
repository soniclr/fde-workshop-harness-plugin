import {existsSync,lstatSync} from 'node:fs'
import {readAttentionLifecycle} from './attention-lifecycle.js'
import {validationResult,isActualValidation} from './validation-state.js'
import {requireValue,text} from './store.js'
import {deriveProjectProgress} from './current-progress.js'
import {methodFocus,methodGuidance} from './method-guidance.js'
import {portfolioInsights,engagementAuditMetadata,currentProfessionalArtifacts,isProfessionalReviewed} from './engagement.js'
import {projectMatters} from './project-matters.js'
import {readAssistantReviewQueue} from './assistant-review-queue.js'
import {readProfessionalRecords} from './professional-records.js'
import {readCommercial,portfolioCommercial} from './commercial-records.js'
import {readPeriodReview} from './period-review.js'

const VIEWS=new Set(['overview','projects','actions','attention','review','period_review','inbox','matters','assistant_review','commercial'])
const FIELDS=new Set(['view','query','project_id','status','owner','stage','offset','limit','attention_scope','start_date','end_date'])
const CLOSED_TASKS=new Set(['已完成','取消'])
const WAITING_TASKS=new Set(['等待他人','等待实现','受阻'])
// Same predicate as the plugin's effective Web adapter, including its terminal-status patch.
const CLOSED_DECISIONS=new Set(['已确认','不通过','已批准','拒绝','撤回'])
const KINDS={requirement:'requirements',version:'requirement_versions',iteration:'iterations',build:'builds',validation:'validations',task:'tasks',decision:'decisions',deployment:'deployments',delivery:'deliveries'}
const CATEGORY_WORDS=new Set(['项目','各项目','全部','所有','清单','列表','总览','工作总览','全部项目','进度','进展','项目名称','负责人','统计','状态','阶段','健康度','下一步','数量','当前空间','需求','需求版本','行动','待办','决定','等待与决定','工作回顾','项目事项','待我处理','助手待核对','本期目标','缺项','all','project','projects','overview','status','stage','health','next_steps','count','counts','workspace','requirement','requirements','version','versions','task','tasks','action','actions','decision','decisions','attention','review','inbox','matters','assistant_review'])
const ACTIVITY_NAMES={'trace.link':'关联专业成果来源','project.connect':'确认接入项目','project.note':'记录一次推进','context.update':'更新项目判断','requirement.add':'新增需求','requirement.version':'新增需求版本','version.confirm':'记录需求确认','iteration.add':'安排本轮实现','iteration.revise':'调整本轮范围','build.add':'登记固定实现','validation.add':'记录验证','validation.complete':'填写验证结果','task.add':'安排行动','task.update':'记录行动进展','task.adjust':'调整行动安排','decision.add':'登记客户决定','decision.progress':'记录决定进展','deployment.add':'登记部署','deployment.progress':'记录部署进展','delivery.add':'登记交付','delivery.progress':'记录交付进展','import.confirmed':'导入工作台记录'}
Object.assign(ACTIVITY_NAMES,{'professional.save':'保存专业成果草稿','professional.revise':'新增专业成果版本','professional.verify_authority':'本人核实关键人权限','professional.review':'本人核对报告正文与来源','commercial.save':'登记经营草稿或计划','commercial.revise':'修订经营记录','commercial.confirm':'本人登记经营实际结果','commercial.allocate_link':'同步关联原实际记录的冲减节点'})
for(const word of ['合同','履约','收款','回款','开票','发票','经营','commercial','contracts','receipts','invoices','专业成果','业务报告','报告','关键人','场景评估','成本','报价','professional','professionals'])CATEGORY_WORDS.add(word)
const freshCounts=()=>({requirements:0,requirement_versions:0,iterations:0,builds:0,validations:0,actual_validations:0,planned_validations:0,sample_validations:0,unrun_result_validations:0,passed_actual_validations:0,partial_actual_validations:0,failed_actual_validations:0,tasks:0,open_tasks:0,waiting_tasks:0,completed_tasks:0,cancelled_tasks:0,decisions:0,pending_decisions:0,deployments:0,planned_deployments:0,actual_deployments:0,currently_deployed:0,rolled_back_deployments:0,unclassified_deployments:0,deliveries:0,planned_deliveries:0,actual_deliveries:0,completed_deliveries:0,unclassified_deliveries:0,professionals:0,professional_versions:0,current_period_professionals:0,professional_reports:0,professional_reports_reviewed:0,professional_stakeholders:0,professional_scenarios:0,professional_estimates:0})
const statuses=()=>({requirement_versions:{},iterations:{},builds:{},tasks:{},decisions:{},validations:{},deployments:{},deliveries:{},professionals:{},stages:{},health:{}})
const bump=(counts,key)=>{const name=typeof key==='string'&&key?key:'待确认';counts[name]=(counts[name]||0)+1}
function recordText(record){
  return ['name','title','summary','scope','remaining','status','result','owner','due','follow_up_on','planned_start','planned_finish','completed_on','completion_criteria','decider','note','evidence','environment','dataVersion','configVersion'].map(key=>typeof record[key]==='string'?record[key]:'').join('\n').toLowerCase()
}
function projectText(project){return [project.name,...Object.values(project.context),...project.records.map(recordText),...(project.professionals||[]).map(recordText),...(project.commercials||[]).map(recordText)].filter(value=>typeof value==='string').join('\n').toLowerCase()}
const matches=(value,words)=>!words.length||words.some(word=>value.includes(word))
const tags=project=>({project_id:project.id,project_name:project.name})
const cleanRecord=record=>Object.fromEntries(Object.entries(record).filter(([key])=>!['history','scope_history','confirmation_history','arrangement_history','progress'].includes(key)))
function projectCounts(project){
  const counts=freshCounts(),status_counts=statuses()
  const professional=currentProfessionalArtifacts(project)
  counts.professionals=professional.length;counts.professional_versions=(project.professionals||[]).length;counts.current_period_professionals=currentProfessionalArtifacts(project.current_facts||project,true).length
  const professionalKeys={report:'professional_reports',stakeholder:'professional_stakeholders',scenario:'professional_scenarios',estimate:'professional_estimates'}
  for(const row of professional){if(professionalKeys[row.kind])counts[professionalKeys[row.kind]]++;if(isProfessionalReviewed(row))counts.professional_reports_reviewed++;bump(status_counts.professionals,isProfessionalReviewed(row)?'本人已核对报告':'草稿，待核对')}
  bump(status_counts.stages,project.context.stage);bump(status_counts.health,project.context.health)
  for(const record of project.records){
    counts[KINDS[record.kind]]++
    if(status_counts[KINDS[record.kind]])bump(status_counts[KINDS[record.kind]],record.kind==='validation'?validationResult(record):record.status)
    if(record.kind==='task'){
      if(!CLOSED_TASKS.has(record.status))counts.open_tasks++
      if(!CLOSED_TASKS.has(record.status)&&WAITING_TASKS.has(record.status))counts.waiting_tasks++
      if(record.status==='已完成')counts.completed_tasks++
      if(record.status==='取消')counts.cancelled_tasks++
    }
    if(record.kind==='decision'&&!CLOSED_DECISIONS.has(record.status))counts.pending_decisions++
    if(record.kind==='deployment'){
      const status=typeof record.status==='string'?record.status.replace(/\s*[,，]\s*/g,'，'):record.status
      if(['计划','未部署','计划，未部署'].includes(status))counts.planned_deployments++
      else if(['已部署','已回滚'].includes(status))counts.actual_deployments++
      else counts.unclassified_deployments++
      if(record.status==='已部署')counts.currently_deployed++
      if(record.status==='已回滚')counts.rolled_back_deployments++
    }
    if(record.kind==='delivery'){
      if(record.status==='待组包')counts.planned_deliveries++
      else if(['已提交','客户已确认','已签收','附条件签收','已交付','已完成'].includes(record.status))counts.actual_deliveries++
      else counts.unclassified_deliveries++
      if(['已交付','已完成'].includes(record.status))counts.completed_deliveries++
    }
    if(record.kind==='validation'){
      const outcome=validationResult(record)
      if(record.purpose==='sample'||outcome==='样例')counts.sample_validations++
      else if(record.purpose==='plan'||['未运行','待验证'].includes(outcome))counts.planned_validations++
      else if(isActualValidation(record)){
        counts.actual_validations++
        if(outcome==='通过')counts.passed_actual_validations++
        if(outcome==='部分通过')counts.partial_actual_validations++
        if(outcome==='未通过')counts.failed_actual_validations++
      }else counts.unrun_result_validations++
    }
  }
  return {counts,status_counts}
}
function summarize(projects){
  const counts=freshCounts(),status_counts=statuses()
  for(const project of projects){
    const local=projectCounts(project)
    for(const [key,value] of Object.entries(local.counts))counts[key]+=value
    for(const [kind,values] of Object.entries(local.status_counts))for(const [key,value] of Object.entries(values))status_counts[kind][key]=(status_counts[kind][key]||0)+value
  }
  return {...counts,status_counts}
}
function projectRow(project){
  const {counts,status_counts}=projectCounts(project)
  const facts=project.current_facts,current_status_counts={builds:{},iterations:{}};
  for(const kind of ['builds','iterations'])for(const record of facts?.[kind]||[])bump(current_status_counts[kind],record.current_status)
  const {stage,inferred,reason,question,actions,focus}=methodGuidance(facts)
  return {id:project.id,name:project.name,...tags(project),revision:project.revision,context:project.context,method_guidance:{stage,inferred,reason,question,focus,choices:actions.map(a=>a.label)},delivery_agreement:{endpoint:project.context.delivery_endpoint||'待明确',endpoint_recorded:!!project.context.delivery_endpoint&&project.context.delivery_endpoint!=='待明确',goal:project.context.engagement_goal||project.context.goal||'',notice:'业务目标说明不代表本期交付终点已明确；终点待明确时必须单独说明，不把目标句改写成已约定终点。'},counts,status_counts,current_status_counts,progress_summary:facts?.progress_summary,engagement_summary:facts?.engagement_summary,matters_counts:project.current_matters?.counts,goal_checklist:project.current_matters?.checklist,
    ...(project.commercials?.length?{commercials:project.commercials.filter(row=>row.current),commercial_summary:project.commercial_summary}:{}),
    ...(counts.professionals?{professionals:currentProfessionalArtifacts(project).map(row=>({id:row.id,family_id:row.family_id,kind:row.kind,version:row.version,title:row.title,summary:row.summary,status:'draft',...(isProfessionalReviewed(row)?{review:row.review}:{}),record_revision:row.record_revision,path:row.path,reading_path:row.reading_path,source_refs:row.source_refs})),professional_coverage:{current:counts.professionals,versions:counts.professional_versions,current_period:counts.current_period_professionals,reports_reviewed:counts.professional_reports_reviewed,original_files_read:false,notice:'已保存草稿可在项目专业成果页及完整事项中查阅；数量不证明正式确认、签署、通过或交付。'}}:{}),
    next_steps:[...project.records.filter(record=>record.kind==='task'&&!CLOSED_TASKS.has(record.status)).map(record=>({...tags(project),kind:'task',id:record.id,title:record.title,owner:record.owner,status:record.status,due:record.due,follow_up_on:record.follow_up_on||'',planned_start:record.planned_start||'',planned_finish:record.planned_finish||'',completed_on:record.completed_on||'',milestone:record.milestone===true,completion_criteria:record.completion_criteria||''})),...project.records.filter(record=>record.kind==='decision'&&!CLOSED_DECISIONS.has(record.status)).map(record=>({...tags(project),kind:'decision',id:record.id,name:record.name,status:record.status,decider:record.decider,scope:record.scope}))].slice(0,5)}
}
function activityRecord(project,entry,source='audit'){
  const after=entry.after_value&&typeof entry.after_value==='object'?entry.after_value:{},name=after.name||after.title||after.version?.name||''
  return {...tags(project),kind:'activity',id:source+':'+String(entry.sequence??entry.revision??''),source,revision:entry.revision??null,type:entry.type||'历史操作',summary:entry.summary||ACTIVITY_NAMES[entry.type]||'项目记录更新',name,detail:entry.detail||after.note||after.evidence||'',status:after.status||'',owner:after.owner||after.decider||''}
}

/** Read current-library management records only; never scan roots or accept SQL or file paths. */
export function readWorkspace(store,args={},options={}){
  requireValue(args&&typeof args==='object'&&!Array.isArray(args),'统计查询必须是对象')
  requireValue(Object.keys(args).every(key=>FIELDS.has(key)),'统计查询只接受视图、业务筛选与分页，不接受SQL或文件路径')
  const view=args.view??'overview';requireValue(VIEWS.has(view),'统计视图不正确')
  const query=text(args,'query',false,500),project_id=text(args,'project_id',false,100),status=text(args,'status',false,100),owner=text(args,'owner',false,200),stage=text(args,'stage',false,100)
  const attention_scope=args.attention_scope||'active';requireValue(['active','snoozed','all'].includes(attention_scope),'待处理范围仅支持active、snoozed或all')
  const offset=args.offset??0,limit=args.limit??30
  requireValue(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=100,'分页必须使用非负offset和1–100的limit')
  const words=query.toLowerCase().split(/[\s,，、;；|/]+/).filter(word=>word&&!CATEGORY_WORDS.has(word))
  if(view==='period_review'){
    requireValue(!query&&!status&&!owner&&!stage&&!args.attention_scope,'周期回顾仅按项目与日期筛选，不接受其他视图条件')
    const data=readPeriodReview(store,{project_id,...args.start_date!==undefined?{start_date:args.start_date}:{},...args.end_date!==undefined?{end_date:args.end_date}:{}},options),records=data.events.slice(offset,offset+limit)
    return {...data,view,summary:data.counts,total:data.events.length,events:records,records,new_objects:data.new_objects.slice(0,limit),completed_tasks:data.completed_tasks.slice(0,limit),current_open:data.current_open.slice(0,limit),unknown_time:data.unknown_time.slice(0,limit),pagination:{offset,limit,total:data.events.length,next_offset:offset+limit<data.events.length?offset+limit:null},coverage:{...data.coverage,detail_limit:limit,notice:'指标按完整区间计算；登记事件分页，其他分类明细仅列前limit项。'}}
  }
  requireValue(args.start_date===undefined&&args.end_date===undefined,'日期范围仅用于period_review周期回顾视图')
  if(view==='assistant_review')return assistantReviewView(store,{query,project_id,status,owner,stage,offset,limit,words},options)
  const rows=store.db.prepare('SELECT id,name,root,archived,revision,context FROM projects ORDER BY created_at,id').all()
  const active=rows.filter(row=>!row.archived).map(row=>({...row,context:JSON.parse(row.context),records:[]})),byId=new Map(active.map(project=>[project.id,project]))
  requireValue(!project_id||byId.has(project_id),'指定项目不在当前空间的未归档项目中',404)
  for(const row of store.db.prepare('SELECT project_id,id,kind,data FROM records ORDER BY rowid').all())if(byId.has(row.project_id))byId.get(row.project_id).records.push({...JSON.parse(row.data),id:row.id,kind:row.kind})
  const validationOrder=new Map(),formalByProject=new Map(active.map(p=>[p.id,[]])),pendingByProject=new Map(active.map(p=>[p.id,[]]))
  for(const event of store.db.prepare('SELECT project_id,revision,sequence,type,before_value,after_value FROM audit ORDER BY sequence').all())if(byId.has(event.project_id)){formalByProject.get(event.project_id).push(event);if(['validation.add','validation.complete'].includes(event.type)){const saved=JSON.parse(event.after_value);if(saved.id)validationOrder.set(event.project_id+':'+saved.id,event.sequence)}}
  for(const operation of store.db.prepare("SELECT project_id,id,revision,status,error FROM operations WHERE status!='done' ORDER BY rowid").all())if(byId.has(operation.project_id))pendingByProject.get(operation.project_id).push(operation)
  const importedNotes=new Map(active.map(p=>[p.id,[]]))
  if(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='import_history'").get())for(const row of store.db.prepare('SELECT project_id,state FROM import_history ORDER BY rowid').all())if(byId.has(row.project_id))importedNotes.get(row.project_id).push(...(JSON.parse(row.state).activity||[]).filter(event=>event.type==='project.note').map(event=>({...event,source:'web-import',revision:0})))
  for(const project of active){
    project.professionals=readProfessionalRecords(store,project.id)
    const commercial=readCommercial(store,project.id);project.commercials=commercial.items;project.commercial_summary={...commercial.summary,alerts:commercial.summary.alerts.map(alert=>({...alert,...tags(project)}))}
    const period=engagementAuditMetadata(formalByProject.get(project.id))
    project.records=project.records.map(record=>({...record,record_revision:period.created.get(record.id)||0,...record.kind==='validation'?{result_sequence:validationOrder.get(project.id+':'+record.id)||0}:{}}))
    const rows=kind=>project.records.filter(record=>record.kind===kind);
    project.current_facts=deriveProjectProgress({id:project.id,name:project.name,context:project.context,available:existsSync(project.root)&&lstatSync(project.root).isDirectory()&&!lstatSync(project.root).isSymbolicLink(),period_start_revision:period.period_start_revision,professionals:project.professionals,commercials:project.commercials,commercial_summary:project.commercial_summary,activity:[...importedNotes.get(project.id),...formalByProject.get(project.id).filter(a=>a.type==='project.note')],pending_operations:pendingByProject.get(project.id),requirements:rows('requirement').map(r=>({...r,versions:rows('version').filter(v=>v.requirement_id===r.id)})),iterations:rows('iteration'),builds:rows('build'),validations:rows('validation'),tasks:rows('task'),decisions:rows('decision'),deployments:rows('deployment'),deliveries:rows('delivery')});
    project.current_matters=projectMatters(project.current_facts)
  }
  // Read-only consumers may supply just the already-open library connection.
  // Reuse the facts derived above instead of opening or initializing a store.
  const lifecycleStore=typeof store.snapshot==='function'?store:{db:store.db,snapshot:()=>({projects:active.map(project=>project.current_facts)})}
  const lifecycle=readAttentionLifecycle(lifecycleStore,{mode:options.mode||'personal',items:active.flatMap(project=>project.current_matters.items.map(item=>({...item,...tags(project)})))})
  for(const project of active){project.current_matters.items=lifecycle.items.filter(item=>item.project_id===project.id);project.current_matters.counts.active_requires_me=project.current_matters.items.filter(item=>item.requires_me&&!item.lifecycle.snoozed).length;project.current_matters.counts.snoozed=project.current_matters.items.filter(item=>item.requires_me&&item.lifecycle.snoozed).length}
  for(const project of active)project.current_facts.snoozed_items=project.current_matters.items.filter(item=>item.lifecycle.snoozed)
  let selected=active.filter(project=>(!project_id||project.id===project_id)&&(!stage||project.context.stage===stage))
  const projectView=view==='overview'||view==='projects'
  if(projectView)selected=selected.filter(project=>matches(projectText(project),words)&&(!status||project.context.health===status||project.context.stage===status)&&(!owner||project.records.some(record=>(record.owner||record.decider||'')===owner)))
  const selectedIds=new Set(selected.map(project=>project.id)),summary={commercial:portfolioCommercial(selected.map(project=>project.commercial_summary)),registered_projects:rows.length,active_projects:active.length,archived_projects:rows.length-active.length,matched_projects:selected.length,...summarize(selected)}
  summary.matters_total=selected.reduce((sum,project)=>sum+project.current_matters.counts.total,0)
  summary.requires_me=selected.reduce((sum,project)=>sum+project.current_matters.counts.active_requires_me,0)
  summary.requires_me_total=selected.reduce((sum,project)=>sum+project.current_matters.counts.requires_me,0)
  summary.snoozed=selected.reduce((sum,project)=>sum+project.current_matters.counts.snoozed,0)
  summary.goal_checklist_gaps=selected.reduce((sum,project)=>sum+project.current_matters.checklist.filter(item=>item.status!=='已登记').length,0)
  let records=[]
  if(!projectView){
    if(view==='commercial')for(const project of selected)for(const item of project.current_matters.items)if(item.kind==='commercial')records.push({...item,...tags(project)});
    if(view==='inbox'||view==='matters')for(const project of selected)for(const item of project.current_matters.items)if(view==='matters'||item.requires_me&&(attention_scope==='all'||attention_scope==='snoozed'&&item.lifecycle.snoozed||attention_scope==='active'&&!item.lifecycle.snoozed))records.push({...item,...tags(project)})
    for(const project of selected)for(const record of project.records){
      if(view==='actions'&&record.kind==='task'||view==='attention'&&(record.kind==='task'&&WAITING_TASKS.has(record.status)||record.kind==='decision'&&!CLOSED_DECISIONS.has(record.status))||view==='review'&&record.kind==='task'&&record.status==='已完成')records.push({...cleanRecord(record),...tags(project)})
    }
    if(view==='review'){
      const auditByProject=new Map(selected.map(project=>[project.id,[]]))
      if(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='import_history'").get())for(const row of store.db.prepare('SELECT rowid AS batch,project_id,state FROM import_history ORDER BY rowid').all())if(selectedIds.has(row.project_id)){
        for(const [index,entry] of (JSON.parse(row.state).activity||[]).entries())auditByProject.get(row.project_id).push(activityRecord(byId.get(row.project_id),{...entry,sequence:row.batch+':'+(entry.sequence??index)},'import'))
      }
      for(const row of store.db.prepare('SELECT sequence,project_id,revision,type,after_value FROM audit ORDER BY sequence').all())if(selectedIds.has(row.project_id))auditByProject.get(row.project_id).push(activityRecord(byId.get(row.project_id),{...row,after_value:row.after_value?JSON.parse(row.after_value):null}))
      // Keep each project's own saved order; this is not a cross-project event timeline.
      for(const project of selected)records.push(...auditByProject.get(project.id).reverse())
    }
    records=records.filter(record=>(!status||record.status===status)&&(!owner||(record.owner||record.decider||'')===owner)&&matches(recordText(record)+'\n'+record.project_name.toLowerCase(),words))
  }
  const items=projectView?selected.map(projectRow):records,total=items.length,page=items.slice(offset,offset+limit),next=offset+page.length
  const pagination={total,offset,limit,returned:page.length,truncated:next<total,...next<total?{next_offset:next}:{}}
  const mattersView=view==='inbox'||view==='matters'||view==='commercial'
  const visibleProjects=projectView?page:mattersView?(page.length?selected.filter(project=>page.some(record=>record.project_id===project.id)):selected.slice(0,limit)).map(projectRow):selected.filter(project=>page.some(record=>record.project_id===project.id)).map(project=>({id:project.id,name:project.name,...tags(project)}))
  const notices=['未归档项目数表示当前空间已接入且未归档的项目，不等同于所有项目都在开发或已实际运行。','统计来自SQLite管理登记；没有读取项目原件正文，也不根据记录数量推断实际通过、批准、部署或采用。','status_counts保留登记时标签；当前成果请看current_status_counts与progress_summary。当前验证现状不会自动修改人工项目阶段。','failed_actual_validations统计历史已登记失败，不能当作当前待修复数量；当前未解决风险请看portfolio_insights.risks与各项目engagement_summary.risks。新构建复测通过后，旧失败仍保留在历史计数中。']
  if(summary.professional_versions)notices.push('professionals统计每份专业成果的当前版本，professional_versions含全部历史版本；current_period_professionals仅计本期当前成果。完整事项可查历史，草稿不自动进入待我处理，也不据此认定客户确认、签约或完成。')
  if(!total&&active.length&&(query||project_id||status||owner||stage))notices.push('当前空间有未归档项目，本次筛选没有匹配明细；不代表空间只有当前项目或没有其他项目。')
  if(pagination.truncated)notices.push('明细尚有后续页；项目总数和汇总计数不受当前页条数限制。')
  if(view==='review')notices.push('回顾保留各项目自己的登记顺序，项目revision只在该项目内有意义，不推断跨项目先后。')
  if(mattersView)notices.push('事项与待我处理沿用项目运营界面的同一派生规则；goal_checklist按本期交付目标提示登记缺项，不把计划、样例或材料包当作实际完成。projects附本页事项所属项目的缺项说明；无匹配事项时最多返回limit个项目，完整项目清单可用projects视图分页查询。')
  return {scope:'workspace',view,summary,...projectView?{method_focus:methodFocus(selected.map(p=>p.current_facts)).slice(0,5)}:{},portfolio_insights:portfolioInsights(selected.map(project=>project.current_facts)),projects:visibleProjects,records:projectView?[]:page,pagination,coverage:{source:'SQLite',includes_archived_records:false,registered_projects:rows.length,active_projects:active.length,archived_projects:rows.length-active.length,matched_projects:selected.length,matched_records:projectView?null:total,summary_scope:'已匹配未归档项目的全部登记记录；status、owner、query在明细视图仅筛选明细，不改变汇总口径',original_files_read:false,filters:{query,project_id,status,owner,stage,attention_scope},definitions:{open_tasks:'状态不是已完成或取消',waiting_tasks:'未完成且状态为等待他人、等待实现或受阻',pending_decisions:'状态不是已确认、不通过、已批准、拒绝或撤回',actual_validations:'actual_run为true且不是计划或样例；通过还单独核对status',planned_deployments:'登记状态为计划、未部署，或明确旧拼写计划，未部署（中英文逗号均可）',actual_deployments:'登记状态为已部署或已回滚；当前仍部署看currently_deployed',actual_deliveries:'登记状态为已提交、客户已确认、已交付或已完成；完成交付另看completed_deliveries',unclassified_deployments:'既非明确部署计划也非已部署/已回滚；按原状态保留，不推断实际部署',unclassified_deliveries:'既非待组包也非明确已提交/确认/交付/完成；按原状态保留，不推断交付',project_status_filter:'项目视图按已登记阶段或健康度；其他视图按记录状态'}},notices}
}

function assistantReviewView(store,{query,project_id,status,owner,stage,offset,limit,words,attention_scope='active'},options){
  const mode=options?.mode
  requireValue(['personal','demo'].includes(mode),'助手待核对必须由绑定空间注入mode，不能推测个人或演示库',403)
  requireValue(!owner,'助手候选没有登记负责人，请省略owner并按项目筛选')
  // The public queue caps pages at 100. Read every page before applying the
  // shared business filters so totals never mean only the visible candidates.
  const first=readAssistantReviewQueue(store,{mode,project_id,limit:100}),all=[...first.items]
  let next=first.pagination.next_offset
  while(next!==undefined){
    const result=readAssistantReviewQueue(store,{mode,project_id,offset:next,limit:100})
    all.push(...result.items);next=result.pagination.next_offset
  }
  const projects=store.db.prepare('SELECT id,name,archived,revision,context FROM projects ORDER BY created_at,id').all(),active=projects.filter(project=>!project.archived),byId=new Map(active.map(project=>[project.id,{...project,context:JSON.parse(project.context)}]))
  const selected=all.filter(item=>(!status||item.status===status)&&(!stage||byId.get(item.project_id)?.context.stage===stage)&&matches([item.title,item.summary,item.project_name,item.profile_name].join('\n').toLowerCase(),words))
  const total=selected.length,page=selected.slice(offset,offset+limit),end=offset+page.length,matchedIds=new Set(selected.map(item=>item.project_id))
  return {
    ...first,scope:'workspace',view:'assistant_review',items:page,records:page,total,
    projects:active.filter(project=>page.some(item=>item.project_id===project.id)).map(project=>({id:project.id,name:project.name,...tags(project),revision:project.revision})),
    summary:{pending_candidates:total,reviewable_candidates:selected.filter(item=>item.can_review).length,stale_candidates:selected.filter(item=>item.stale).length,unavailable_candidates:selected.filter(item=>!item.can_review).length,projects_with_candidates:matchedIds.size,registered_projects:projects.length,active_projects:active.length,archived_projects:projects.length-active.length,matched_projects:matchedIds.size},
    pagination:{total,offset,limit,returned:page.length,truncated:end<total,...end<total?{next_offset:end}:{}},
    coverage:{...first.coverage,matched_records:total,summary_scope:'当前空间全部匹配的未归档项目待核对候选；统计不受分页限制',filters:{query,project_id,status,owner,stage,attention_scope}},
  }
}
