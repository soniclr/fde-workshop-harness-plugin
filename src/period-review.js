import {createHash} from 'node:crypto'
import {requireValue,text} from './store.js'
import {engagementAuditMetadata} from './engagement.js'
import {projectMatters} from './project-matters.js'
import {readCommercial} from './commercial-records.js'
import {readProfessionalRecords} from './professional-records.js'

const DAY=86400000,OFFSET=8*3600000,RULE='fde-period-review-v1'
const trusted=new WeakSet()
const clone=value=>JSON.parse(JSON.stringify(value))
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const parse=value=>typeof value==='string'?JSON.parse(value):value||{}
const names={'project.connect':'接入项目','project.archive':'归档项目','project.restore':'恢复项目','project.rebind':'重新定位项目','project.note':'记录推进','context.update':'更新本期约定或项目判断','requirement.add':'新建需求','requirement.version':'修订需求版本','version.confirm':'登记需求确认','iteration.add':'安排本轮范围','iteration.revise':'调整本轮范围','build.add':'登记实现','validation.add':'登记检查安排或结果','validation.complete':'登记实际检查结果','task.add':'安排行动','task.update':'登记行动进展','task.adjust':'调整行动安排','decision.add':'登记待决定事项','decision.progress':'登记决定后续','deployment.add':'登记部署安排或结果','deployment.progress':'登记部署后续','delivery.add':'登记交接安排或结果','delivery.progress':'登记交接后续','professional.save':'保存专业成果','professional.revise':'修订专业成果','professional.review':'本人核对报告','professional.verify_authority':'本人核实关键人权限','commercial.save':'安排经营事项','commercial.revise':'修订经营事项','commercial.confirm':'登记经营实际结果','commercial.allocate_link':'关联原经营节点','import.confirmed':'导入管理记录'}
const professionalNames={report:'业务报告',stakeholder:'关键人台账',scenario:'场景评估',estimate:'成本测算'}
const actualNames={signed:'登记合同签署',terminated:'登记合同终止',received:'登记实际到账',refunded:'登记实际退款',issued:'登记实际开票',credited:'登记实际红冲',delivered:'登记节点交回',accepted:'登记节点验收',void:'登记经营记录作废'}
const createdTypes=new Set(['requirement.add','iteration.add','build.add','validation.add','task.add','decision.add','deployment.add','delivery.add','professional.save','commercial.save','project.note'])
const closedTasks=new Set(['已完成','取消']),closedDecisions=new Set(['已确认','已批准','不通过','拒绝','撤回'])
const scalarFields=['stage','stage_basis','next_milestone','id','name','title','kind','status','result','actual_run','purpose','owner','decider','due','follow_up_on','planned_start','planned_finish','completed_on','milestone','completion_criteria','summary','note','evidence','recorded_at','actual_on','accepted_on','received_on','issued_on','amount','payment_amount','currency','version','family_id','requirement_id','iteration_id','build_id','contract_id','milestone_id','source_task_id','source_validation_id','delivery_due_date','due_date']
function values(value){const out={};for(const key of scalarFields)if(['string','number','boolean'].includes(typeof value?.[key])||value?.[key]===null)out[key]=value[key];return out}
export function shanghaiDate(now=new Date()){return new Date(new Date(now).getTime()+OFFSET).toISOString().slice(0,10)}
export function periodRange(preset='week',now=new Date()){
 const day=shanghaiDate(now),utc=Date.parse(day+'T00:00:00Z'),weekday=(new Date(utc).getUTCDay()+6)%7,start=utc-weekday*DAY
 if(preset==='lastweek')return {start_date:new Date(start-7*DAY).toISOString().slice(0,10),end_date:new Date(start-DAY).toISOString().slice(0,10)}
 if(preset==='month')return {start_date:day.slice(0,7)+'-01',end_date:day}
 return {start_date:new Date(start).toISOString().slice(0,10),end_date:day}
}
function validDate(value,label){requireValue(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))&&new Date(Date.parse(value+'T00:00:00Z')).toISOString().slice(0,10)===value,label+'需为有效的YYYY-MM-DD日期');return value}
function checked(args,now){
 requireValue(args&&typeof args==='object'&&!Array.isArray(args),'周期查询必须是对象')
 requireValue(Object.keys(args).every(key=>['project_id','start_date','end_date'].includes(key)),'周期查询仅接受项目与日期范围')
 const fallback=periodRange('week',now),start_date=validDate(args.start_date??fallback.start_date,'开始日期'),end_date=validDate(args.end_date??fallback.end_date,'结束日期')
 requireValue(start_date<=end_date,'结束日期不能早于开始日期')
 requireValue(Date.parse(end_date)-Date.parse(start_date)<=366*DAY,'单次回顾最多367个日期，请缩小范围')
 return {project_id:text(args,'project_id',false,100),start_date,end_date,start:Date.parse(start_date+'T00:00:00+08:00'),end:Date.parse(end_date+'T00:00:00+08:00')+DAY}
}
function eventName(type,after){
 if(type==='reuse.share')return after.shared?'收录到本空间复用库':'从复用库撤下'
 if(after.practice&&['professional.save','professional.revise'].includes(type))return (type==='professional.save'?'整理':'修订')+({discovery:'现场调研',value:'业务价值',adoption:'客户采用',reuse:'复用成果'})[after.practice.type]
 if(type.startsWith('professional.')&&['professional.save','professional.revise'].includes(type))return (type==='professional.save'?'保存':'修订')+(professionalNames[after.kind]||'专业成果')
 if(type==='commercial.confirm')return actualNames[after.status]||'登记经营实际结果'
 return names[type]||'保存管理记录'
}
function eventObject(type,after){return type==='requirement.add'?after.requirement||after:type==='requirement.version'?after.version||after:after}
function tableExists(db,name){return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name)}

/** Complete audit-range projection. Reads SQLite only; imported undated facts stay unknown. */
export function readPeriodReview(store,args={},options={}){
 const now=new Date(options.now??Date.now());requireValue(!Number.isNaN(now.getTime()),'回顾截止时间无效')
 const range=checked(args,now),all=store.db.prepare('SELECT id,name,revision,archived,context FROM projects ORDER BY created_at,id').all(),active=all.filter(p=>!p.archived),selected=active.filter(p=>!range.project_id||p.id===range.project_id)
 requireValue(!range.project_id||selected.length,'项目不存在或已归档',404)
 const projects=selected.map(row=>({...row,context:parse(row.context)})),byId=new Map(projects.map(p=>[p.id,p])),events=[],unknown_time=[],current_open=[],created=new Map(),completed=new Map(),allEvents=new Map(projects.map(p=>[p.id,[]])),knownCreated=new Set(),recordsByProject=new Map(projects.map(p=>[p.id,[]]))
 const audit=store.db.prepare('SELECT sequence,project_id,revision,type,before_value,after_value,created_at FROM audit ORDER BY sequence').all()
 for(const row of audit){
  const project=byId.get(row.project_id);if(!project)continue
  const after=parse(row.after_value),before=parse(row.before_value),object=eventObject(row.type,after),object_id=object.id||project.id,identity=project.id+':'+object_id,at=Date.parse(row.created_at)
  allEvents.get(project.id).push(row)
  if(createdTypes.has(row.type))knownCreated.add(identity)
  const event={id:'audit:'+row.sequence,sequence:row.sequence,project_id:project.id,project_name:project.name,revision:row.revision,type:row.type,label:eventName(row.type,after),record_id:object_id,title:object.title||object.name||after.version?.name||project.name,status:object.status||object.result||'',registered_at:Number.isNaN(at)?null:row.created_at,registration_date:Number.isNaN(at)?null:shanghaiDate(at),source:'audit',before:values(before),after:values(object)}
  if(row.type==='context.update'&&(before.stage!==after.stage||before.stage_basis!==after.stage_basis)&&after.stage){
   event.label='调整关注阶段'
   event.stage_change={stage:after.stage,basis:after.stage_basis||after.evidence||'',next:after.next_milestone||''}
   event.title=[after.stage,event.stage_change.basis,event.stage_change.next].filter(Boolean).join(' · ')
  }
  if(after.practice_result&&['professional.save','professional.revise'].includes(row.type)){
   event.observation={type:after.practice.type,version:after.version,summary:after.practice_result.summary,evidence:after.practice.evidence,missing:after.practice_result.missing,next_action:after.practice.next_action,owner:after.practice.owner,follow_up:after.practice.follow_up}
  }
  if(Number.isNaN(at)){unknown_time.push(event);continue}
  if(at<range.start||at>=range.end||at>now.getTime())continue
  events.push(event)
  if(createdTypes.has(row.type)&&!created.has(identity))created.set(identity,event)
  if(row.type==='task.update'&&after.status==='已完成'&&before.status!=='已完成')completed.set(identity,event)
 }
 for(const row of store.db.prepare('SELECT project_id,id,kind,data FROM records ORDER BY rowid').all()){
  const project=byId.get(row.project_id);if(!project)continue
  const value=parse(row.data),item={project_id:project.id,project_name:project.name,record_id:row.id,kind:row.kind,...values({...value,id:row.id}),project_status:project.context.engagement_status||'进行中'}
  recordsByProject.get(project.id).push({...value,id:row.id,kind:row.kind})
  if(row.kind==='task'&&!closedTasks.has(value.status)||row.kind==='decision'&&!closedDecisions.has(value.status))current_open.push(item)
  if(!knownCreated.has(project.id+':'+row.id)&&row.kind!=='version')unknown_time.push({...item,label:'历史记录，创建时间待核',registered_at:null,source:'undated_record'})
 }
 for(const project of projects){
  const history=allEvents.get(project.id),period=engagementAuditMetadata(history)
  project.period_start_revision=period.period_start_revision
  const records=recordsByProject.get(project.id).map(record=>({...record,record_revision:period.created.get(record.id)||0,...record.kind==='validation'?{result_sequence:history.filter(event=>['validation.add','validation.complete'].includes(event.type)&&parse(event.after_value).id===record.id).at(-1)?.sequence||0}:{}})),rows=kind=>records.filter(row=>row.kind===kind),commercial=readCommercial(store,project.id,{as_of:shanghaiDate(now)}),model=projectMatters({id:project.id,name:project.name,context:project.context,period_start_revision:period.period_start_revision,requirements:rows('requirement').map(row=>({...row,versions:rows('version').filter(version=>version.requirement_id===row.id)})),iterations:rows('iteration'),builds:rows('build'),validations:rows('validation'),tasks:rows('task'),decisions:rows('decision'),deployments:rows('deployment'),deliveries:rows('delivery'),professionals:readProfessionalRecords(store,project.id),commercials:commercial.items,commercial_summary:commercial.summary,pending_operations:store.db.prepare("SELECT id,status,error FROM operations WHERE project_id=? AND status!='done'").all(project.id)})
  const add=(kind,id,title,status,summary)=>{if(current_open.some(item=>item.project_id===project.id&&item.kind===kind&&item.record_id===id))return;current_open.push({project_id:project.id,project_name:project.name,record_id:id,kind,title,status,summary,project_status:project.context.engagement_status||'进行中'})}
  for(const item of model.items)if(item.requires_me&&!item.superseded&&!item.cancelled&&!['task','decision'].includes(item.kind))add(item.kind,item.record_id,item.name,item.current_status||item.status,item.handling_reason||item.summary)
  for(const risk of model.summary.risks||[])if(risk.severity!=='unknown'&&risk.record_id)add(risk.kind,risk.record_id,risk.title||risk.summary,risk.status||risk.severity,risk.summary)
 }
 // Imported source activity is not dated by its import operation. Never use import time as original event time.
 if(tableExists(store.db,'import_history'))for(const row of store.db.prepare('SELECT rowid,project_id,state FROM import_history ORDER BY rowid').all()){
  const project=byId.get(row.project_id);if(!project)continue
  for(const [index,event]of (parse(row.state).activity||[]).entries())unknown_time.push({id:'import:'+row.rowid+':'+index,project_id:project.id,project_name:project.name,label:eventName(event.type||'',event),title:event.name||event.title||event.summary||'导入历史动作',status:event.status||'',source:'imported_activity',registered_at:null})
 }
 events.sort((a,b)=>Date.parse(b.registered_at)-Date.parse(a.registered_at)||b.sequence-a.sequence)
 const scopeProjects=projects.map(p=>({id:p.id,name:p.name,revision:p.revision,period_start_revision:p.period_start_revision,context:{goal:p.context.engagement_goal||p.context.goal||'',endpoint:p.context.delivery_endpoint||'待明确',status:p.context.engagement_status||'进行中',cycle_name:p.context.cycle_name||'',success_criteria:p.context.success_criteria||'',health:p.context.health||'待确认'}}))
 const coverage={mode:options.mode||'personal',scope:range.project_id?'project':'workspace',project_count:projects.length,registered_projects:all.length,archived_excluded:all.length-active.length,timezone:'Asia/Shanghai',start_date:range.start_date,end_date:range.end_date,as_of:now.toISOString(),original_files_read:false,rule_version:RULE,label:'当前空间未归档项目的完整审计区间；日期含首尾，按上海时区登记时间计算。未决沿有效事项与登记风险派生；不检查外部原件可用性。'}
 const counts={events:events.length,new_objects:created.size,registered_completed_tasks:completed.size,current_open:current_open.length,unknown_time:unknown_time.length}
 return {coverage,projects:scopeProjects,counts,events,new_objects:[...created.values()],completed_tasks:[...completed.values()],current_open,unknown_time,notices:['完成数表示区间内登记完成的行动，按原对象去重；重开后再完成不重复计数，不等于实际发生日期。','当前未决是读取时的状态，包含遗留与已收尾项目留存事项，不冒充周期末历史余额或提醒队列。','没有期初承诺集合，不计算计划达成率；新增不累计修订、专业成果新版本或重试。','导入历史和缺登记时间的旧记录单列，不用导入时间替代原发生时间。']}
}
function fingerprint(data){return hash({rule:RULE,range:[data.coverage.start_date,data.coverage.end_date],projects:data.projects,events:data.events,current_open:data.current_open,unknown_time:data.unknown_time})}
function escapeCell(value){return String(value??'').replace(/\|/g,'\\|').replace(/[\r\n]+/g,' ')}
function sourceReferences(store,projectId,data){
 const eligible=new Set(store.db.prepare('SELECT id FROM records WHERE project_id=?').all(projectId).map(row=>row.id))
 if(tableExists(store.db,'professional_artifacts'))for(const row of store.db.prepare('SELECT id FROM professional_artifacts WHERE project_id=?').all(projectId))eligible.add(row.id)
 for(const row of store.db.prepare("SELECT after_value FROM audit WHERE project_id=? AND type='project.note'").all(projectId)){const id=parse(row.after_value).id;if(id)eligible.add(id)}
 return [...new Set([...data.events,...data.current_open].map(row=>row.record_id).filter(id=>eligible.has(id)))].slice(0,100).map(record_id=>({record_id}))
}
function bullets(rows,empty){return rows.length?rows.map(row=>'- '+row).join('\n'):'- '+empty}
function reportBody(data,sections={}){
 const p=data.projects[0],date=data.coverage
 const observations=data.events.filter(e=>e.observation).map(e=>[e.registration_date,e.title+' v'+e.observation.version,e.observation.summary,e.observation.evidence?'依据 '+e.observation.evidence:'',e.observation.missing.length?'待核实 '+e.observation.missing.join('、'):'',e.observation.next_action,e.observation.owner,e.observation.follow_up].filter(Boolean).join(' · '))
 const changes=data.events.filter(e=>e.stage_change).map(e=>e.registration_date+' · '+e.title)
 const observed=(changes.length?'## 关注阶段与依据\n\n'+bullets(changes,'')+'\n\n':'')+(observations.length?'## 现场与成效复盘\n\n以下为区间内各版工作草稿，按登记时间排列。请对照证据判断变化，客户采用和收益仍须核实。\n\n'+bullets(observations,'')+'\n\n':'')
 const body=`## 周期与范围\n\n${date.start_date} 至 ${date.end_date}（Asia/Shanghai，按登记时间）；项目：${p.name}；项目版本批次：${p.revision}。\n\n本期：${p.context.cycle_name||'未另命名'}；交付终点：${p.context.endpoint}。\n\n本次完整查询 ${data.counts.events} 条审计事件，新建 ${data.counts.new_objects} 个业务对象，登记完成 ${data.counts.registered_completed_tasks} 项行动。当前未决 ${data.counts.current_open} 项，时间未知 ${data.counts.unknown_time} 项。未提供计划达成率；当前未决不是周期末历史快照。\n\n## 本周成果与登记变化\n\n${bullets(data.completed_tasks.map(e=>e.title+'（登记日 '+e.registration_date+'；原事项 '+e.record_id+'）'),'本区间没有登记完成的行动；不据此推断没有实际成果。')}\n\n${sections.reflection||'补充成果判断尚待本人填写。'}\n\n${observed}## 当前问题与等待\n\n${bullets(data.current_open.map(e=>(e.title||e.name||e.project_name)+' · '+e.status+'（原事项 '+e.record_id+'）'),'当前记录未显示未决行动、决定或已登记项目风险；仍以实际依据为准。')}\n\n${sections.problems||'未决项的影响与处理结论尚待本人核对。'}\n\n## 改进措施\n\n${sections.improvements||'尚待本人明确；本报告不自动创建或完成行动。'}\n\n## 下周计划\n\n${sections.next_plan||'尚待本人明确；沿原事项继续，不自动改写计划。'}\n\n## 登记事件与来源\n\n| 上海登记日 | 动作 | 对象 / 状态 | 原记录 |\n| --- | --- | --- | --- |\n${data.events.map(e=>'| '+[e.registration_date,e.label,e.title+(e.status?' · '+e.status:''),e.record_id+' / r'+e.revision].map(escapeCell).join(' | ')+' |').join('\n')||'| — | 本区间无登记事件 | 待核对 | — |'}\n\n## 口径与未知项\n\n${data.notices.map(n=>'- '+n).join('\n')}\n\n本报告保存当时的查询字段快照，不读取外部原件；报告核对、客户批准、实际运行与本期收尾分别办理。\n`
 requireValue(body.length<=110000,'此周期记录过多，报告正文超出保存范围，请缩短周期后重新预览')
 return body
}
export function preparePeriodReport(store,args={},options={}){
 const data=readPeriodReview(store,args,options);requireValue(data.projects.length===1&&data.coverage.scope==='project','请先选择一个具体项目；全局回顾只读，不创建虚构项目')
 const p=data.projects[0],snapshot={...clone(data),fingerprint:fingerprint(data),source_digest:hash({events:data.events,current_open:data.current_open,projects:data.projects})}
 return {project_id:p.id,revision:p.revision,start_date:data.coverage.start_date,end_date:data.coverage.end_date,fingerprint:snapshot.fingerprint,title:p.name+' · '+data.coverage.start_date+'—'+data.coverage.end_date+' 周期回顾',body:reportBody(data),source_refs:sourceReferences(store,p.id,data),period_snapshot:snapshot,notice:'请核对周期事实并填写复盘；保存只生成报告草稿及MD/HTML，不改变事项或确认结果。原事项定位引用最多100项，完整统计源字段保留在快照中。'}
}
/** Only this service can attach an official deterministic snapshot. Plain JSON is rejected by the writer. */
export function assertTrustedPeriodSnapshot(snapshot,projectId,revision){requireValue(trusted.has(snapshot)&&snapshot.projects?.[0]?.id===projectId&&snapshot.projects[0].revision===revision-1,'周期快照只能由周期回顾服务重新查询并生成',403)}
export function savePeriodReport(store,args={},options={}){
 requireValue(args&&typeof args==='object'&&!Array.isArray(args),'报告保存参数必须是对象')
 requireValue(Object.keys(args).every(key=>['project_id','revision','start_date','end_date','fingerprint','title','reflection','problems','improvements','next_plan'].includes(key)),'报告保存包含不支持的字段')
 const input={project_id:text(args,'project_id',true,100),start_date:args.start_date,end_date:args.end_date},sections=Object.fromEntries(['reflection','problems','improvements','next_plan'].map(key=>[key,text(args,key,false,10000)])),requested=text(args,'fingerprint',true,64),customTitle=text(args,'title',false,200)
 requireValue(/^[0-9a-f]{64}$/.test(requested),'报告预览指纹无效，请重新预览')
 requireValue(!/[\r\n]/.test(customTitle),'报告标题必须为单行文字')
 requireValue(Number.isSafeInteger(args.revision)&&args.revision>=0,'报告需要预览时的项目版本')
 const request_key=hash({input,revision:args.revision,fingerprint:requested,title:customTitle,sections})
 if(tableExists(store.db,'professional_artifacts'))for(const row of store.db.prepare('SELECT data FROM professional_artifacts WHERE project_id=?').all(input.project_id)){
  const saved=parse(row.data);if(saved.period_snapshot?.request_key===request_key)return {state:store.snapshot(),report_id:saved.id,report:saved,replayed:true}
 }
 const preview=preparePeriodReport(store,input,options)
 requireValue(preview.revision===args.revision&&preview.fingerprint===requested,'预览后项目记录已变化，请重新预览并核对报告',409)
 const period_snapshot={...preview.period_snapshot,request_key};trusted.add(period_snapshot)
 const body=reportBody(period_snapshot,sections),payload={kind:'report',title:customTitle||preview.title,report_type:'周期周报与复盘',summary:preview.start_date+'至'+preview.end_date+'登记事实快照；尚待本人核对。',body,source_refs:preview.source_refs,period_snapshot}
 const state=store.command({project_id:input.project_id,revision:args.revision,type:'professional.save',payload})
 const saved=state.projects.find(p=>p.id===input.project_id)?.professionals.find(p=>p.period_snapshot?.request_key===request_key)
 requireValue(saved,'报告已保存但回执未找到，请重新读取项目',409)
 return {state,report_id:saved.id,report:saved,replayed:false}
}
