// Only the four fields the owner reviewed for reuse are projected into the
// same-space library. No file paths, customer/project names, notes or attachments.
import {requireValue, text} from './store.js'
import {readProfessionalRecords,validateProfessionalSchema} from './professional-records.js'
import {reusablePractice} from './practice-records.js'
import {isProfessionalReviewed} from './engagement.js'

function projection(row){
  const {category,asset,boundary,recheck}=row.practice
  return {id:row.id,code:row.id.slice(-12),version:row.version,category,asset,boundary,recheck}
}
// Expiration is inclusive of the stated day in the workbench's Shanghai timezone.
// Legacy grants were already explicit, version-bound grants until withdrawn.
function shanghaiDay(){
  return new Date(Date.now()+8*3600000).toISOString().slice(0,10)
}
function active(entry){
  return entry?.shared===true&&(!entry.expires_on||entry.expires_on>=shanghaiDay())
}
function grant(store,projectId,row,payload){
  const permitted_by=text(payload,'permitted_by',false,150)||'本人'
  const expires_on=text(payload,'expires_on',false,10)
  if(expires_on){
    const d=new Date(expires_on+'T00:00:00Z')
    requireValue(Number.isFinite(+d)&&d.toISOString().slice(0,10)===expires_on&&expires_on>=shanghaiDay(),'复用授权日期无效或已过期')
  }
  requireValue(!Object.hasOwn(payload,'permission')||payload.permission==='approved','未取得授权或已被拒绝，不能收录')
  requireValue(!Object.hasOwn(payload,'visibility')||payload.visibility==='workspace','仅能授权当前空间')
  const project=store.project(projectId),summary=projection(row)
  const visible=[summary.category,summary.asset,summary.boundary,summary.recheck].join('\n')
  const privateRefs=[project.root,project.name,...(row.source_refs||[]).flatMap(r=>[r.path,r.record_id,r.source_id])]
  requireValue(!privateRefs.some(value=>value?.length>1&&visible.includes(value))&&!/(?:file:\/\/|\/(?:Users|home|private|Volumes)\/|[A-Za-z]:\\)/i.test(visible),'请先移除项目名称、私有引用或文件路径，另存脱敏版本后再收录')
  return {permitted_by,expires_on,visibility:'workspace'}
}
function shares(store,projectId){
  const latest=new Map()
  for(const event of store.db.prepare("SELECT after_value FROM audit WHERE type='reuse.share' AND project_id=? ORDER BY sequence").all(projectId)){
    const item=JSON.parse(event.after_value)
    latest.set(item.id,item)
  }
  return latest
}
export function changeSharing(store,projectId,payload){
  requireValue(payload.confirmed===true&&typeof payload.shared==='boolean','请本人核对复用范围后确认')
  const id=text(payload,'id',true,100)
  const row=readProfessionalRecords(store,projectId).find(item=>item.id===id)
  requireValue(row?.current&&row.practice?.type==='reuse'&&isProfessionalReviewed(row),'请先核对本项目当前版本的复用成果',409)
  const prior=shares(store,projectId).get(id),shared=active(prior)
  requireValue(payload.shared!==shared,'收录状态已变化，请刷新后重试',409)
  if(payload.shared)requireValue(reusablePractice(row.practice),'请先补充分类、可复用内容、适用边界和复验条件')
  const entry={id,version:row.version}
  return {before:prior||{...entry,shared},after:{...entry,shared:payload.shared,...(payload.shared?grant(store,projectId,row,payload):{})}}
}

export function reuseLibrary(store,projectId){
  if(projectId!==null)store.project(projectId)
  if(!validateProfessionalSchema(store.db))return []
  const result=[]
  for(const {id} of store.db.prepare("SELECT DISTINCT a.project_id AS id FROM audit a JOIN projects p ON p.id=a.project_id WHERE a.type='reuse.share' AND p.archived=0").all()){
    const visible=shares(store,id)
    for(const row of readProfessionalRecords(store,id)){
      if(row.current&&reusablePractice(row.practice)&&active(visible.get(row.id))&&isProfessionalReviewed(row))
        result.push({...projection(row),...(projectId===null?{}:{local:id===projectId}),...(visible.get(row.id).expires_on?{expires_on:visible.get(row.id).expires_on}:{})})
    }
  }
  return result
}

// Resolve again inside the candidate's apply transaction. Publication may have
// changed since its preview without incrementing the receiving project's revision.
export function resolveReuseOrigin(store,projectId,id){
  const item=reuseLibrary(store,projectId).find(item=>!item.local&&item.id===id)
  requireValue(item,'原成果已撤下、换版、授权过期或不属于本空间的其他项目，请重新选择复用来源',409)
  return item
}
