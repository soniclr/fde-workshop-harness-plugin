import {createHash,randomUUID} from 'node:crypto'
import {requireValue,text} from './store.js'
import {projectMatters} from './project-matters.js'

const DAY=24*60*60*1000
const MODES=new Set(['personal','demo'])
const KINDS=new Set(['task','decision','version','iteration','build','validation','deployment','delivery'])
const READ_FIELDS=new Set(['mode','project_id','items'])
const UPDATE_FIELDS=new Set(['mode','project_id','kind','record_id','revision','action','fact_signature'])
const TABLE='attention_lifecycle',EVENTS='attention_lifecycle_events'
const key=row=>JSON.stringify([row.project_id,row.kind,row.record_id])
const contextOf=project=>typeof project.context==='string'?JSON.parse(project.context):project.context||{}
const supported=item=>KINDS.has(item.kind)
const attention=item=>item.requires_me===true
function originalRecord(project,item){
 if(item.kind==='version')return (project.requirements||[]).flatMap(row=>row.versions||[]).find(row=>row.id===item.record_id)
 const collection={task:'tasks',decision:'decisions',iteration:'iterations',build:'builds',validation:'validations',deployment:'deployments',delivery:'deliveries'}[item.kind]
 return collection?(project[collection]||[]).find(row=>row.id===item.record_id):undefined
}
const stamp=now=>{const value=now??Date.now();requireValue(Number.isFinite(value)&&value>=0&&Number.isFinite(new Date(value).getTime()),'提醒时间基准无效');return value}
function input(args,fields){requireValue(args&&typeof args==='object'&&!Array.isArray(args),'提醒操作必须是对象');requireValue(Object.keys(args).every(name=>fields.has(name)),'提醒只接受当前事项与明确操作，不接受任意到期日、SQL或路径');requireValue(MODES.has(args.mode),'请明确指定个人或演示空间')}

/** The signature describes facts, not the project revision or the clock. */
export function attentionFactSignature(item,project){
 const context=contextOf(project)
 const fact={project_id:project.id,project_name:project.name,kind:item.kind,record_id:item.record_id,
  name:item.name||item.title||'',status:item.status,current_status:item.current_status,period:item.period,
  closed:item.closed,cancelled:item.cancelled,superseded:item.superseded,requires_me:item.requires_me,
  // Fixed artifact IDs are already in record_snapshot. Adding their display
  // names to the archive must not wake reminders snoozed before this update.
  handling_reason:item.handling_reason,owner:item.owner,due:item.due,relations:item.relations,
  evidence_refs:item.evidence_refs?.filter(ref=>ref.type!=='professional'),
  summary:item.summary,history_count:item.history_count,actual_run:item.actual_run,purpose:item.purpose,
  record_snapshot:originalRecord(project,item),
  period_start_revision:project.period_start_revision??project.engagement_summary?.period_start_revision??0,
  agreement:Object.fromEntries(['delivery_endpoint','trial_mode','engagement_goal','goal','success_criteria','cycle_name','engagement_status','health','stage','evidence'].map(name=>[name,context[name]||'']))}
 return createHash('sha256').update(JSON.stringify(fact)).digest('hex')
}

function tables(store){
 const existing=new Set(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?)").all(TABLE,EVENTS).map(row=>row.name))
 requireValue(existing.size===0||existing.size===2,'提醒记录结构不完整，请先核对当前数据库',409)
 if(!existing.size)return false
 const fields={
  [TABLE]:['mode','project_id','kind','record_id','fact_signature','state','snoozed_until','updated_at'],
  [EVENTS]:['id','mode','project_id','kind','record_id','fact_signature','action','snoozed_until','created_at'],
 }
 for(const name of [TABLE,EVENTS]){
  const columns=store.db.prepare('PRAGMA table_info('+name+')').all().map(row=>row.name)
  requireValue(columns.length===fields[name].length&&fields[name].every(column=>columns.includes(column)),'提醒记录结构暂不支持，请先核对插件版本',409)
 }
 return true
}
function initialize(store){
 if(tables(store))return
 store.db.exec(`CREATE TABLE attention_lifecycle(
  mode TEXT NOT NULL CHECK(mode IN('personal','demo')),project_id TEXT NOT NULL,kind TEXT NOT NULL,record_id TEXT NOT NULL,
  fact_signature TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN('snoozed','resumed')),snoozed_until INTEGER NOT NULL,updated_at TEXT NOT NULL,
  PRIMARY KEY(mode,project_id,kind,record_id),FOREIGN KEY(project_id) REFERENCES projects(id));
 CREATE TABLE attention_lifecycle_events(
  id TEXT PRIMARY KEY,mode TEXT NOT NULL,project_id TEXT NOT NULL,kind TEXT NOT NULL,record_id TEXT NOT NULL,
  fact_signature TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN('snooze','resume')),snoozed_until INTEGER NOT NULL,created_at TEXT NOT NULL,
  FOREIGN KEY(project_id) REFERENCES projects(id));`)
}
function stateFor(row,item,signature,now){
 const needed=attention(item),canSnooze=needed&&supported(item)
 let state='active',reason='当前事项仍待处理'
 if(!needed){state='not_required';reason='原事项当前不在待我处理范围；不会因提醒操作重开'}
 else if(!supported(item)){state='unsupported';reason='此类信息保留展示，不作为可稍后处理的业务事项'}
 else if(row?.state==='snoozed'){
  if(row.fact_signature!==signature){state='changed';reason='原事项或本期约定已有变化，请重新核对'}
  else if(row.snoozed_until<=now){state='expired';reason='稍后处理时间已到，事项重新出现'}
  else{state='snoozed';reason='已暂放到稍后处理；风险及原记录仍保留'}
 }else if(row?.state==='resumed'){state='resumed';reason='已恢复到待我处理'}
 const snoozed=state==='snoozed'
 return {state,snoozed,reason,can_snooze:canSnooze&&!snoozed,can_resume:snoozed,
  snoozed_until:snoozed?new Date(row.snoozed_until).toISOString():null,
  last_operation_at:row?.updated_at||null,requires_me:needed,duration_hours:24}
}

/** Pure read of supplied derived matters plus optional metadata; never creates tables. */
export function readAttentionLifecycle(store,args={},options={}){
 input(args,READ_FIELDS)
 const mode=args.mode,project_id=text(args,'project_id',false,100),now=stamp(options.now)
 requireValue(Array.isArray(args.items),'请提供当前空间刚读取的项目事项')
 const projects=store.snapshot().projects.filter(project=>!project.archived),byId=new Map(projects.map(project=>[project.id,project]))
 requireValue(!project_id||byId.has(project_id),'项目不存在或已移除',404)
 const exists=tables(store),rows=exists?store.db.prepare('SELECT * FROM attention_lifecycle WHERE mode=?'+(project_id?' AND project_id=?':'')).all(mode,...project_id?[project_id]:[]):[]
 const byKey=new Map(rows.map(row=>[key(row),row]))
 const items=args.items.map(item=>{
  requireValue(item&&typeof item==='object'&&!Array.isArray(item)&&typeof item.project_id==='string'&&byId.has(item.project_id)&&(!project_id||item.project_id===project_id),'事项不在当前选择的项目范围',403)
  const signature=attentionFactSignature(item,byId.get(item.project_id)),lifecycle=stateFor(byKey.get(key(item)),item,signature,now)
  return {...item,fact_signature:signature,lifecycle}
 })
 const required=items.filter(attention),active_items=required.filter(item=>!item.lifecycle.snoozed),snoozed_items=required.filter(item=>item.lifecycle.snoozed)
 const where=' WHERE mode=?'+(project_id?' AND project_id=?':'')+' AND project_id IN (SELECT id FROM projects WHERE archived=0)',params=[mode,...project_id?[project_id]:[]]
 const history_total=exists?store.db.prepare('SELECT COUNT(*) AS count FROM attention_lifecycle_events'+where).get(...params).count:0
 const history=exists?store.db.prepare('SELECT * FROM attention_lifecycle_events'+where+' ORDER BY rowid DESC LIMIT 100').all(...params):[]
 return {mode,scope:project_id?'project':'workspace',project_id:project_id||null,items,active_items,snoozed_items,
  summary:{total:required.length,active:active_items.length,snoozed:snoozed_items.length,returned_changed:required.filter(item=>item.lifecycle.state==='changed').length,returned_expired:required.filter(item=>item.lifecycle.state==='expired').length},
  history,history_total,coverage:{source:'SQLite',metadata_table_available:exists,read_only:true,history_limit:100,history_truncated:history_total>history.length,original_files_read:false,clock_applies_to:'本人明确选择的24小时稍后；不从业务期限文字推断逾期',risk_status_unchanged:true}}
}

/** Explicit owner operation. This changes queue preferences, never business facts. */
export function updateAttentionLifecycle(store,args={},options={}){
 input(args,UPDATE_FIELDS)
 const project_id=text(args,'project_id',true,100),kind=text(args,'kind',true,50),record_id=text(args,'record_id',true,100),signature=text(args,'fact_signature',true,100),now=stamp(options.now)
 requireValue(KINDS.has(kind),'只能对已保存的业务事项稍后处理，不能隐藏助手候选或工作记录')
 requireValue(['snooze','resume'].includes(args.action),'只支持稍后24小时或恢复处理，不支持永久隐藏')
 requireValue(Number.isSafeInteger(args.revision)&&args.revision>=0,'请先重新读取当前项目版本')
 requireValue(/^[a-f0-9]{64}$/.test(signature),'请先重新读取当前事项依据')
 store.db.exec('BEGIN IMMEDIATE')
 try{
  const project=store.snapshot().projects.find(project=>project.id===project_id&&!project.archived)
  requireValue(project,'项目不存在或已移除',404)
  requireValue(project.revision===args.revision,'项目已有更新，请重新读取事项后再处理',409)
  const item=projectMatters(project).items.find(item=>item.kind===kind&&item.record_id===record_id)
  requireValue(item,'这项记录不在当前项目，请重新读取',409)
  const actual=attentionFactSignature({...item,project_id},project)
  requireValue(actual===signature,'原事项或本期约定已有变化，请重新核对',409)
  const exists=tables(store),previous=exists?store.db.prepare('SELECT * FROM attention_lifecycle WHERE mode=? AND project_id=? AND kind=? AND record_id=?').get(args.mode,project_id,kind,record_id):null
  if(args.action==='snooze')requireValue(attention(item),'原事项已不需催办，不必再放到稍后处理',409)
  else requireValue(previous,'这项记录没有稍后处理安排，无需恢复',409)
  const replayed=args.action==='snooze'?previous?.state==='snoozed'&&previous.fact_signature===actual&&previous.snoozed_until>now:previous?.state==='resumed'&&previous.fact_signature===actual
  const until=replayed?previous.snoozed_until:args.action==='snooze'?now+DAY:0,at=new Date(now).toISOString()
  if(!replayed){
   initialize(store)
   store.db.prepare('INSERT INTO attention_lifecycle VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(mode,project_id,kind,record_id) DO UPDATE SET fact_signature=excluded.fact_signature,state=excluded.state,snoozed_until=excluded.snoozed_until,updated_at=excluded.updated_at').run(args.mode,project_id,kind,record_id,actual,args.action==='snooze'?'snoozed':'resumed',until,at)
   store.db.prepare('INSERT INTO attention_lifecycle_events VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(),args.mode,project_id,kind,record_id,actual,args.action,until,at)
  }
  store.db.exec('COMMIT')
  return {saved:true,replayed,mode:args.mode,project_id,kind,record_id,revision:project.revision,action:args.action,fact_signature:actual,
   snoozed_until:args.action==='snooze'?new Date(until).toISOString():null,business_records_changed:false,notice:args.action==='snooze'?'已放到稍后处理，24小时后或事项变化时重新出现；原风险与记录保留。':'已恢复处理；原事项状态未改变。'}
 }catch(error){store.db.exec('ROLLBACK');throw error}
}
