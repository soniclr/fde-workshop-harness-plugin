import {requireValue,WorkshopError} from './store.js'

/** Register approved project roots, then attach only this space's bound chats. */
export async function ensureProjectWorkspaces({registry,store,mode,project_id,session_id}) {
  requireValue(typeof registry?.create==='function','Harness 工作区服务尚未就绪，请稍后重新打开项目对话',503)
  const current=store.project(project_id)
  const bindings=store.db.prepare(`SELECT b.project_id,b.session_id,p.name,p.root,p.archived
    FROM assistant_bindings b JOIN projects p ON p.id=b.project_id WHERE b.mode=? ORDER BY b.rowid`).all(mode)
  const projects=new Map([[project_id,{...current,session_ids:new Set()}]])
  for(const row of bindings){
    if(row.archived&&row.project_id!==project_id)continue
    if(!projects.has(row.project_id))projects.set(row.project_id,{id:row.project_id,name:row.name,root:row.root,session_ids:new Set()})
    projects.get(row.project_id).session_ids.add(row.session_id)
  }
  if(session_id)projects.get(project_id).session_ids.add(session_id)
  const warnings=[];let workspace
  for(const project of projects.values()){
    try{
      // Host create(path,title?) canonicalizes and reuses an existing directory registration.
      // It preserves the existing title; names alone never establish project identity.
      const group=await registry.create(project.root,project.name)
      requireValue(group&&typeof group.attachSession==='function','Harness 工作区暂不能接纳项目对话',503)
      for(const id of project.session_ids)await group.attachSession(id)
      if(project.id===project_id)workspace={id:group.id,title:group.title,path:group.path}
    }catch(error){
      if(project.id===project_id)throw new WorkshopError('项目对话暂未归入工作区，请核对项目目录后重新打开；已有对话会保留。',503)
      warnings.push('“'+project.name+'”的历史对话尚未全部归组，打开该项目后可重试。')
    }
  }
  return {workspace,warnings}
}
