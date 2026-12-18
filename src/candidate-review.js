import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {intakeMaterial} from './quick-intake.cjs'
import { checkMeetingDate, checkMeetingTargets, matchIntakeQuotes } from './meeting-notes.js'
import { practiceSchema } from './practice-records.js'
import { requireValue } from './store.js'

// The review UI can correct text and dates, never an identity, scope link,
// lifecycle state, authority or an execution result.
const taskFields = {title:'行动',owner:'负责人',due:'约定节点',follow_up_on:'跟进日期',planned_start:'计划开始',planned_finish:'计划结束',note:'说明'}
const editable = {
  task:taskFields, task_arrangement:taskFields,
  decision_pending:{name:'待确认事项',scope:'待确认范围',owner:'经手人',follow_up_on:'复查日期'},
  professional_report:{title:'报告名称',body:'报告正文'},
  requirement:{name:'需求名称',summary:'业务范围'},requirement_version:{name:'版本名称',summary:'业务范围'},
  engagement:{engagement_goal:'本期目标',success_criteria:'完成条件',cycle_name:'本期名称'},
  stage_focus:{stage_basis:'判断依据',next_milestone:'下一检查点'},
  iteration:{name:'本轮安排',scope:'本轮范围',remaining:'排除与剩余'},
  iteration_revision:{scope:'本轮范围',remaining:'排除与剩余'},
  build:{summary:'实现说明'},validation_plan:{sample_id:'样本编号',sample_input:'样本输入（脱敏）',expected_output:'预期结果',environment:'环境',dataVersion:'资料版本',configVersion:'配置版本',note:'检查说明'},
  deployment_plan:{environment:'环境'},delivery_preparation:{name:'交接名称',receiver:'拟接收人',support_owner:'异常接手人',rollback:'退出与回退办法'},
}
const dates = new Set(['planned_start','planned_finish','follow_up_on'])
export function reviewFields({kind,data}) {
  const controls=Object.entries(editable[kind]||{}).filter(([key])=>{
    if (key==='body' && data.practice) return false
    if (kind==='validation_plan' && data.source_validation_id && ['sample_id','sample_input','expected_output'].includes(key)) return false
    return typeof data[key]==='string' || (data[key]===undefined && ['task','decision_pending'].includes(kind))
  }).map(([field,label])=>({field,label,input:dates.has(field)?'date':'text'}))
  if(kind==='professional_report'&&data.practice){
    for(const [name,value] of Object.entries(data.practice)){
      const spec=practiceSchema.properties[name]
      if(name==='origin'||spec?.type!=='string'||spec.enum||typeof value!=='string')continue
      controls.push({field:'practice.'+name,label:spec.description,input:'text'})
    }
  }
  return controls
}

export function editChange(changes,edit) {
  requireValue(edit && Number.isSafeInteger(edit.index) && changes[edit.index] && typeof edit.value==='string','请选定本稿中的一项文字或日期')
  const change=changes[edit.index],field=reviewFields(change).find(f=>f.field===edit.field)
  requireValue(field,'此项不能在核对页直接修改，请回原会话重新核实',403)
  const value=edit.value.trim()
  const nested=field.field.startsWith('practice.'),target=nested?change.data.practice:change.data
  const key=nested?field.field.slice(9):field.field
  requireValue(value!==(target[key]??''),'这一项没有变化，原稿仍在')
  target[key]=value
  return '已调整「'+field.label+'」，其余内容沿用原稿，请重新核对整组。'
}

// An optional quotation is plain text only. Never read a path in the quote,
// and never allow model/tool output to be presented as a customer's words.
export function checkUserQuotes(agent,changes,scope) {
  const messages=agent?.session?.deriveMessages?.()||[]
  const blocks=messages.filter(m=>m.role==='user'&&(!m.source||m.source.kind==='user')).flatMap(m=>
    typeof m.content==='string'?[m.content]:Array.isArray(m.content)?m.content.filter(b=>b.type==='text'&&typeof b.text==='string').map(b=>b.text):[])
  const last=blocks.at(-1)==='整理本次对话到项目'?blocks.at(-2):blocks.at(-1)
  matchIntakeQuotes(last,changes)
  const materials=blocks.map(intakeMaterial)
  for(const {source_quote:quote,data} of changes){
    if(!quote)continue
    const block=materials.findLast(block=>block.includes(quote))
    requireValue(block,'来源原句必须逐字取自本对话的本人消息。资料依据请使用原有来源引用，无法核实请省略 source_quote。')
    if(data.follow_up_on)checkMeetingDate(block,quote,data.follow_up_on)
  }
  checkMeetingTargets(materials,changes,scope)
}

// Correcting a date in review must not make the original meeting a new action.
// Separate homonyms by owner and fixed references. Matching names never give
// permission to update an object, even if there is only one possible match.
function sameSubject(kind,left,right) {
  const clean=value=>typeof value==='string'?value.normalize('NFKC').replace(/\s+/g,'').toLowerCase():''
  if(kind==='task'){
    if(!clean(left.title)||clean(left.title)!==clean(right.title)||clean(left.owner||'本人')!==clean(right.owner||'本人'))return false
    return ['iteration_id','source_validation_id'].every(key=>(left[key]||'')===(right[key]||''))&&
      ['requirement_version_ids','source_professional_ids'].every(key=>isDeepStrictEqual(left[key]||[],right[key]||[]))
  }
  return kind==='decision_pending'&&!!clean(left.name)&&clean(left.name)===clean(right.name)&&
    clean(left.scope)===clean(right.scope)&&clean(left.owner)===clean(right.owner)&&left.subject===right.subject
}

export function priorQuotedChange(scope,binding,changes) {
  const quoted=changes.filter(c=>c.source_quote)
  if(!quoted.length)return
  const rows=scope.store.db.prepare("SELECT status,changes FROM assistant_candidates WHERE mode=? AND project_id=? AND profile=? AND session_id=? AND status IN ('pending','applied') ORDER BY rowid DESC")
  for(const row of rows.iterate(scope.mode,scope.project_id,binding.profile.id,binding.session_id)){
    if(JSON.parse(row.changes).some(saved=>quoted.some(change=>change.kind===saved.kind&&change.source_quote===saved.source_quote&&
      (isDeepStrictEqual(saved.data,change.data)||sameSubject(change.kind,change.data,saved.data)))))
      return row.status==='applied'
        ?{status:'already_saved',notice:'这段原话对应的内容已登记。请沿原记录核对，只提出新增变化。'}
        :{status:'pending_review',notice:'这段原话已有相同的待核修改。原稿仍在，其他新增内容请另行核对。'}
  }
  // Outside the bound session consult only approved project records. Neither
  // candidate text nor user messages from another session are looked up.
  const read=scope.store.db.prepare("SELECT id,data FROM records WHERE project_id=? AND kind=?")
  for(const kind of ['task','decision_pending']){
    const items=quoted.filter(change=>change.kind===kind)
    if(!items.length)continue
    const matches=[]
    for(const row of read.iterate(scope.project_id,kind==='task'?'task':'decision')){
      const record=JSON.parse(row.data)
      if(items.some(item=>sameSubject(kind,item.data,record)))matches.push(row.id)
    }
    if(matches.length)return {status:'already_saved',record_ids:matches,notice:'本项目已有相同事项，请先读取原记录核实，保留本人更正的安排。多条同名时请本人选择，只提出新增变化。'}
  }
}

// Only a known task ID can be reconciled. A matching title cannot establish
// identity. Keep the first observed value and the final value across events.
export function taskDifferences(change,index,events) {
  const task=change.data
  const touched=events.filter(e=>e.before.id===task.id||e.after.id===task.id)
  if(!touched.length)return []
  if(touched.some(e=>e.type!=='task.adjust'||e.before.id!==task.id||e.after.id!==task.id))return null
  const before=touched[0].before,current=touched.at(-1).after
  if(['requirement_version_ids','iteration_id','milestone','completion_criteria'].some(k=>!isDeepStrictEqual(before[k],current[k])))return null
  return Object.entries(taskFields).filter(([key])=>key!=='note'&&Object.hasOwn(task,key)&&
    String(before[key]??'')!==String(current[key]??'')&&String(task[key])!==String(current[key]??''))
    .map(([field,label])=>({index,field,label,title:current.title,before:before[field]??'',current:current[field]??'',proposed:task[field]}))
}

export function reconcile(changes,conflicts,resolution) {
  requireValue(['latest','draft'].includes(resolution)&&conflicts?.length,'冲突内容已经变化，请重新对照',409)
  if(resolution==='latest')for(const {index,field,current} of conflicts)changes[index].data[field]=current
  return '已选择'+(resolution==='latest'?'沿用项目最新值':'沿用原稿中的拟改值')+'，请核对整组修改。'
}

export function pendingAdjustments(scope,changes){
  return changes.filter(({kind,data})=>{
    if(kind!=='task_arrangement')return true
    const current=scope.store.record(scope.project_id,data.id,'task')
    return Object.entries(data).some(([key,value])=>{
      if(key==='id'||key==='note')return false // note is the reason, not a change
      if(key==='requirement_version_ids')return !isDeepStrictEqual(value,current[key]||[])
      return (typeof value==='string'?value.trim():value)!==(current[key]??'')
    })
  })
}

// An edited draft gets a new identity. In-flight apply calls against the old
// candidate must fail even if neither the project nor its revision changed.
export function replaceDraft(scope,row,revision,changes,summary) {
  const db=scope.store.db,id=changes.length?randomUUID():null
  db.exec('BEGIN IMMEDIATE')
  try{
    const result=db.prepare("UPDATE assistant_candidates SET status='superseded' WHERE id=? AND mode=? AND project_id=? AND profile=? AND session_id=? AND status='pending' AND revision=? AND EXISTS (SELECT 1 FROM projects WHERE id=? AND revision=? AND archived=0) AND EXISTS (SELECT 1 FROM assistant_bindings WHERE mode=? AND project_id=? AND profile=? AND session_id=?)")
      .run(row.id,row.mode,row.project_id,row.profile,row.session_id,row.revision,row.project_id,revision,row.mode,row.project_id,row.profile,row.session_id)
    requireValue(result.changes===1,'候选或项目已变化，请刷新再核对',409)
    if(id)db.prepare('INSERT INTO assistant_candidates VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL)').run(id,row.mode,row.project_id,row.session_id,row.profile,revision,'pending',row.title,summary,JSON.stringify(changes),new Date().toISOString())
    db.exec('COMMIT')
    return id
  }catch(error){db.exec('ROLLBACK');throw error}
}

export function untouched(changes){
  const set=new Set(changes.map(c=>c.kind)),notes=[]
  if(set.has('professional_report'))notes.push('成果仍为草稿')
  if(set.has('stage_focus')&&!set.has('engagement'))notes.push('本期交付约定保持原样')
  if(set.has('task')||set.has('task_arrangement'))notes.push('行动完成情况未变')
  if(set.has('decision_pending'))notes.push('决定仍待确认')
  if(set.has('validation_plan')||set.has('build'))notes.push('未登记实测结论')
  if(set.has('deployment_plan')||set.has('delivery_preparation'))notes.push('未登记部署或交付结果')
  return notes.length?notes:['正式确认与验收结论未变']
}

// Reconstruct from the original transaction. Never describe the newest revision
// of a similarly named object as the outcome of this save.
export function savedReceipt(scope,row,events) {
  const changes=JSON.parse(row.changes)
  const records=events.map(({revision,type,after},index)=>{
    const change=changes[index],record=after.requirement||after
    return {revision,type,id:record.id,kind:change?.kind,
      title:record.title||record.name||change?.data.title||change?.data.name||row.title,
      version:after.version?.name||record.version||record.scopeVersion,
      owner:after.owner,follow_up_on:after.follow_up_on,due:after.due}
  })
  const remaining=scope.store.db.prepare("SELECT count(*) AS project,count(CASE WHEN session_id=? THEN 1 END) AS conversation FROM assistant_candidates WHERE mode=? AND project_id=? AND status='pending'").get(row.session_id,scope.mode,scope.project_id)
  const next=records.filter(r=>r.follow_up_on).sort((a,b)=>a.follow_up_on.localeCompare(b.follow_up_on))[0]
  return {candidate_id:row.id,revision:row.applied_revision,title:row.title,records,unchanged:untouched(changes),remaining,next}
}
