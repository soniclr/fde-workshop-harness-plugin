import {createHash} from 'node:crypto'
import {periodRange,readPeriodReview} from './period-review.js'
import {projectMatters} from './project-matters.js'
import {needsPermissionReview} from './permission-review.js'
/** User-operated next steps, derived from the same effective matters as the UI. */
export function projectHandoffs(store,project_id,focus,snapshotProject){
 store.project(project_id)
 const project=snapshotProject?.id===project_id?snapshotProject:store.snapshot().projects.find(p=>p.id===project_id),model=projectMatters(project)
 if(!model.summary.active)return model.items.filter(item=>item.kind==='commercial'&&item.requires_me).flatMap(item=>item.actions).slice(0,12)
 const positions=new Map(store.db.prepare('SELECT id FROM records WHERE project_id=? ORDER BY rowid DESC').all(project_id).map((row,index)=>[row.id,index]))
 const items=model.items.slice().sort((a,b)=>(positions.get(a.record_id)??Infinity)-(positions.get(b.record_id)??Infinity)),result=[],seen=new Set()
 const labels={'task-progress':'记录行动进展','task-details':'修改行动安排','complete-validation':'填写本次结果',retest:'安排复测','deliver-build':'准备此实现交付'}
 const add=item=>{
  for(const action of item?.actions||[]){
   const key=action.action+':'+action.id+':'+(action.commercial_action||'');if(seen.has(key))continue;seen.add(key)
   const target=model.items.find(row=>row.record_id===action.id)||item,name=(target.period==='legacy'?'遗留待核对：':'')+target.name
   result.push({...action,label:(labels[action.action]||action.label)+'：'+name})
  }
 }
 let selected=items.find(row=>row.record_id===focus?.record_id&&row.kind===focus?.kind)
 if(focus?.kind==='requirement')selected=items.find(row=>row.kind==='version'&&row.relations.requirement_id===focus.record_id&&!row.superseded)
 // Continue an existing repair, including its completion, instead of creating a
 // second repair for a failed check. Historical superseded checks stay readable.
 if(selected?.kind==='validation'&&!selected.superseded){
  const repairs=items.filter(row=>row.kind==='task'&&row.relations.source_validation_id===selected.record_id&&!row.cancelled)
  add(repairs.find(row=>!row.closed)||repairs.find(row=>row.status==='已完成'))
 }
 add(selected)
 for(const item of items)add(item)
 return result.slice(0,12)
}

// The cursor stores a revision and an opaque turn ID, never a conversation.
// The in-memory fallback is for contexts without a persistent Host binding.
const cursors=new WeakMap()
const line=(value,size=105)=>typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,size):''
const labelledDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
function marker(store,agent,project,message){
  if(!message?.id||!agent)return
  const {db}=store||{},period=project.period_start_revision||0
  const key=createHash('sha256').update(String(message.id)).digest('hex')
  const bound=agent.id&&agent.session?.id===agent.id&&db?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='assistant_resume_cursors'").get()&&
    db.prepare('SELECT 1 FROM assistant_bindings WHERE project_id=? AND session_id=?').get(project.id,agent.id)
  const prior=bound?db.prepare('SELECT * FROM assistant_resume_cursors WHERE project_id=? AND session_id=?').get(project.id,agent.id):cursors.get(agent)
  const current=prior?.project_id===project.id&&prior.period===period&&prior.revision<=project.revision
  const same=current&&prior.message_hash===key
  // A repeated projection (e.g. after reloading the plugin) should not
  // consume updates that arrived before the next actual user turn.
  if(same)return prior.since_revision??(prior.revision<project.revision?prior.revision:undefined)
  const since=current?prior.revision:undefined
  if(bound){
    db.prepare(`INSERT INTO assistant_resume_cursors(project_id,session_id,period,revision,message_hash,since_revision)
      VALUES(?,?,?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET period=excluded.period,revision=excluded.revision,
      message_hash=excluded.message_hash,since_revision=excluded.since_revision
      WHERE project_id=excluded.project_id AND revision<=excluded.revision`).run(project.id,agent.id,period,project.revision,key,since??null)
  }else cursors.set(agent,{project_id:project.id,period,message_hash:key,since_revision:since,revision:project.revision})
  return since
}

function changedRecords(project,since,scope){
  if(since===undefined)return
  const history=(project.activity||[]).filter(event=>event.source!=='web-import')
  const changed=history.filter(row=>row.revision>since)
  const changes=[]
  for(const event of changed){
    const before=event.before_value||{},value=event.after_value||{},after=value.version?.id?value.version:value
    if(scope&&!scope.has(after.id)&&event.type!=='context.update')continue
    const fields={}
    for(const key of ['stage','delivery_endpoint','engagement_goal','next_milestone','status','name','title','owner','decider','follow_up_on','due','result','version']){
      if(!['string','number'].includes(typeof after[key])||before[key]===after[key])continue
      fields[key]=[before[key],after[key]].map(item=>line(String(item??''),50))
    }
    if(!Object.keys(fields).length&&!['project.note','professional.review'].includes(event.type)&&!after.id)continue
    changes.push({type:event.type,id:after.id,revision:event.revision,fields})
  }
  const clipped=history.length===100&&history[0].revision>since
  return {since,latest:changes.slice(-3),truncated:clipped||changes.length>3,unchanged:project.revision===since}
}

function audienceFor(text){
  if(/(?:给客户|客户版|客户说明|对外说明|发给对方|面向客户)/.test(text))return 'client'
  if(/(?:交班|换人接手|接班|准备(?:明天的|次日)?交接|交接摘要|交接说明|交接稿|交接材料|交接给)/.test(text))return 'handoff'
  if(/(?:周报|本周回顾|本周进展|上周回顾|上周进展)/.test(text))return 'weekly'
}

// The audience changes the outline, never which records are authoritative.
// Do not copy free-form internal notes, file paths or assessments to a client.
export function reportOutline(audience,project,resume,now=new Date(),{store,text='',scope}={}){
  if(!audience)return
  const base={audience,as_of:labelledDate.format(now),project_revision:project.revision,source_id:resume.id,source_version:resume.version,source_revision:resume.record_revision,as_of_time:now.toISOString()}
  const date=resume.follow_up_on||resume.due||'尚未约定'
  const owner=resume.owner||'待核实'
  const pendingPermission=(resume.subject==='data_permission'||resume.permission_review)&&resume.status==='待确认'
  if(audience==='client')return {...base,
    draft:pendingPermission?'您好，想请您确认本次资料可以用于哪些工作、允许在哪个环境使用，以及需要排除哪些情况。收到明确回复后，我们再按约定范围核对样本。':undefined,
    sections:['只列对方可见且已经核实的共同约定','说明本次可交回的内容与限制','请对方确认一件仍未决定的事'],
    notice:'不能确定可见范围时保留待核。隐藏内部评价、责任推测、内部标识、私有路径和其他项目。消息只起草，不发送。'}
  if(audience==='weekly'){
    const report={...base,sections:['按登记时间列出区间新增与变更','仍受阻的事项及影响','下次复查 '+date],
      notice:'查询绑定项目的 period_review 并核对实际区间，保留来源版本。区分登记日和发生日，不能把待核写成已确认。'}
    // Custom intervals and case-specific or portfolio requests must go via
    // the explicit read tool, never answer them from project-wide defaults.
    if(!store||scope||project.archived||/\d|全部|所有|跨项目|各项目|上个月|本月|这月|上上周|最近|过去|上周.*本周/.test(text))return report
    const range=periodRange(text.includes('上周')?'lastweek':'week',now)
    const review=readPeriodReview(store,{project_id:project.id,...range},{now})
    if(review.projects[0]?.revision!==project.revision)return report
    const totals=review.counts
    report.range=range
    report.draft=range.start_date+' 至 '+range.end_date+'，本项目新登记 '+totals.new_objects+' 个事项或成果，登记完成 '+totals.registered_completed_tasks+' 项行动。目前仍有 '+totals.current_open+' 项未决。'
    report.sources=review.events.slice(-3).map(event=>({id:event.record_id,revision:event.revision,registered:event.registration_date,label:event.label,title:line(event.title,40)}))
    report.truncated=review.events.length>3
    return report
  }
  if(audience==='handoff')return {...base,
    draft:[resume.goal&&'本期目标是'+resume.goal,resume.fact&&'已登记内容为「'+resume.fact+'」',resume.status&&'当前状态为'+resume.status,
      '经手人 '+owner+'，复查日 '+date,pendingPermission?'收到有权人明确说明的用途、环境和排除项后，再核实样本是否可用。':resume.recheck].filter(Boolean).join('。'),
    sections:['这期目标和最后一处已保存变化','经手人 '+(resume.owner||'待核实')+'，复查 '+date,'改判条件 '+resume.recheck],
    notice:'列清原依据和仍未决的内容。只交接项目记录，不引用私聊或本人尚未核对的草稿。'}
}

// Explicit selections win. Never borrow the global recommendation's owner,
// deadline or rationale for another case with a similar title.
export function projectResume(project,{store,agent,message,text='',selected,focus={},scope}={}){
  const target=selected?.record?.id||focus.record_id
  const matched=target&&[project.decisions,project.tasks,project.professionals,project.validations,project.builds,
    project.iterations,project.deployments,project.deliveries,project.requirements,project.requirements?.flatMap(v=>v.versions||[])]
    .flat().find(row=>row?.id===target)
  const same=!selected?.record?.id||selected.record.id===focus.record_id
  const item=matched||selected?.record
  const practice=item?.practice
  const source=practice?.example||practice?.pain||item?.scope||item?.summary||item?.name||item?.title
  const owner=item?.owner||item?.decider||practice?.owner||(same?focus.owner:'')
  const answered=item?.subject==='data_permission'&&['已确认','已批准'].includes(item.status)
  const subject=project.engagement_summary?.goal||project.context?.engagement_goal||project.context?.goal
  const resume={
    revision:project.revision,goal:line(subject)||undefined,id:item?.id,version:item?.version,record_revision:item?.record_revision,subject:item?.subject,
    ...(item&&!item.subject&&project.decisions?.includes(item)&&needsPermissionReview(item)?{permission_review:true}:{}),
    fact:line(source)||undefined,status:line(item?.status||item?.result)||undefined,
    owner:line(owner,55)||undefined,follow_up_on:answered?undefined:item?.follow_up_on||undefined,due:line(item?.due,60)||undefined,
    recheck:line(same&&(focus.after||focus.checkpoint))||'取得同一事项的可核实新依据后再判断。',
    changes:changedRecords(project,marker(store,agent,project,message),scope)
  }
  return {resume,report:reportOutline(audienceFor(text),project,resume,new Date(),{store,text,scope})}
}
