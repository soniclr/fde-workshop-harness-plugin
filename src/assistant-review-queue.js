import {requireValue,text} from './store.js'
import {PROJECT_ASSISTANT_PROFILES} from './project-assistant.js'

// Resolve only during a read. Workspace insights and project assistants also use
// this queue, so imported roles must not be accessed while that graph initializes.
let profiles
const knownProfiles=()=>profiles??=new Map(PROJECT_ASSISTANT_PROFILES.map(profile=>[profile.id,profile]))
const FIELDS=new Set(['mode','project_id','candidate_id','offset','limit'])
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)

function candidateChanges(value){
  try{
    const changes=JSON.parse(value)
    if(!Array.isArray(changes)||!changes.length||changes.length>30||!changes.every(change=>object(change)&&typeof change.kind==='string'&&object(change.data)))return null
    return changes
  }catch{return null}
}

function queueItem(row,mode){
  const profile=knownProfiles().get(row.profile),changes=candidateChanges(row.changes)
  const stale=row.revision!==row.current_revision,reasons=[]
  if(!profile?.write)reasons.push({code:'role_unavailable',message:'原助手角色不可用于审核修改，请回项目重新起草。'})
  if(!row.bound_session_id)reasons.push({code:'binding_missing',message:'原项目助手会话绑定不存在，不能改用新会话审核；请回项目重新起草。'})
  else if(row.bound_session_id!==row.session_id)reasons.push({code:'session_mismatch',message:'当前绑定已不是原候选会话，不能改用其他会话审核；请回项目核对原会话或重新起草。'})
  if(stale)reasons.push({code:'stale_revision',message:'项目已更新，原稿仍在。请回原对话对照变化并重新校验，有冲突时再重新起草。'})
  if(!changes)reasons.push({code:'invalid_candidate',message:'原候选内容格式异常，请回原项目会话重新起草。'})
  else if(profile?.kinds&&changes.some(change=>!profile.kinds.includes(change.kind)))reasons.push({code:'role_incompatible',message:'原候选包含此助手角色不支持的修改，请回项目重新起草。'})
  const can_resume=!!profile?.write&&row.bound_session_id===row.session_id
  return {
    kind:'assistant_candidate',candidate_id:row.id,mode,project_id:row.project_id,project_name:row.project_name,
    profile:row.profile,profile_name:profile?.name||row.profile,session_id:row.session_id,
    revision:row.revision,current_revision:row.current_revision,status:row.status,title:row.title,summary:row.summary,
    change_count:changes?.length??null,change_kinds:changes?[...new Set(changes.map(change=>change.kind))]:[],created_at:row.created_at,
    practice_types:[...new Set((changes||[]).filter(c=>c.kind==='professional_report').map(c=>c.data.practice?.type).filter(type=>['discovery','value','adoption','reuse'].includes(type)))],
    stale,can_review:reasons.length===0,can_resume,
    unavailable_reason:reasons.map(reason=>reason.message).join(' '),unavailable_reasons:reasons,
    // This is an exact navigation target, never an approval or apply instruction.
    resume:can_resume?{action:'review-assistant-candidate',mode,project_id:row.project_id,agent_id:row.profile,profile:row.profile,session_id:row.session_id,candidate_id:row.id,revision:row.revision}:null,
  }
}

/** Read persisted candidates from the supplied library only; never initialize assistant tables. */
export function readAssistantReviewQueue(store,args={}){
  requireValue(object(args),'助手待核对查询必须是对象')
  requireValue(Object.keys(args).every(key=>FIELDS.has(key)),'助手待核对只接受空间、项目筛选与分页，不接受SQL或文件路径')
  const mode=args.mode??'personal',project_id=text(args,'project_id',false,100),candidate_id=text(args,'candidate_id',false,200),offset=args.offset??0,limit=args.limit??30
  requireValue(['personal','demo'].includes(mode),'工作空间模式无效')
  requireValue(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=100,'分页必须使用非负offset和1–100的limit')
  const projects=store.db.prepare('SELECT id,archived FROM projects').all(),active=projects.filter(project=>!project.archived)
  requireValue(!project_id||active.some(project=>project.id===project_id),'指定项目不在当前空间的未归档项目中',404)
  const tables=new Set(store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('assistant_candidates','assistant_bindings','assistant_session_history')").all().map(row=>row.name))
  const has_candidates=tables.has('assistant_candidates'),has_bindings=tables.has('assistant_bindings')
  let items=[]
  if(has_candidates){
    // A historical chat is only reachable through its own current project/role binding.
    // A restored library without that binding must never regain a native session here.
    const withHistory=has_bindings&&tables.has('assistant_session_history')
    const binding=has_bindings?'LEFT JOIN assistant_bindings b ON b.mode=c.mode AND b.project_id=c.project_id AND b.profile=c.profile':''
    const history=withHistory?'LEFT JOIN assistant_session_history h ON h.mode=b.mode AND h.project_id=b.project_id AND h.profile=b.profile AND h.session_id=c.session_id':''
    const boundSession=withHistory?'COALESCE(h.session_id,b.session_id)':has_bindings?'b.session_id':'NULL'
    const rows=store.db.prepare(`SELECT c.*,p.name AS project_name,p.revision AS current_revision,${boundSession} AS bound_session_id
      FROM assistant_candidates c JOIN projects p ON p.id=c.project_id ${binding} ${history}
      WHERE c.mode=? AND c.status='pending' AND p.archived=0 ${project_id?'AND c.project_id=?':''} ${candidate_id?'AND c.id=?':''}
      ORDER BY c.created_at DESC,c.rowid DESC`).all(mode,...project_id?[project_id]:[],...candidate_id?[candidate_id]:[])
    // The durable candidate ID is the identity even when its native message is retried.
    const seen=new Set()
    items=rows.filter(row=>!seen.has(row.id)&&seen.add(row.id)).map(row=>queueItem(row,mode))
  }
  const total=items.length,page=items.slice(offset,offset+limit),next=offset+page.length
  return {
    scope:project_id?'project':'workspace',view:'assistant_review',mode,project_id:project_id||null,items:page,total,
    summary:{pending_candidates:total,reviewable_candidates:items.filter(item=>item.can_review).length,stale_candidates:items.filter(item=>item.stale).length,unavailable_candidates:items.filter(item=>!item.can_review).length,projects_with_candidates:new Set(items.map(item=>item.project_id)).size},
    pagination:{total,offset,limit,returned:page.length,truncated:next<total,...next<total?{next_offset:next}:{}},
    coverage:{source:'SQLite',library_scope:'selected_store',mode,includes_archived_projects:false,statuses:['pending'],candidate_table_available:has_candidates,binding_table_available:has_bindings,includes_formal_confirmation_cards:false,formal_confirmation_storage:'live_session_only',original_files_read:false},
    notices:[
      '仅列当前空间未归档项目中已持久保存、尚未采用或撤回的助手修改候选；条数按完整范围计算。',
      '人工确认卡仅保存在当前活动项目会话内，不属于此持久队列；需要核对的原事项从项目事项继续办理。',
      '进入原项目、原角色和原会话后核对候选；保存仍使用原候选的本人确认与版本校验，不在总览直接批准。',
      ...!has_candidates?['当前库尚无助手候选表；本次只读查询未创建任何表。']:[],
    ],
  }
}
