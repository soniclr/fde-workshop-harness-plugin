import { isActualValidation, validationResult, compareRetest } from './validation-state.js'

const list=value=>Array.isArray(value)?value:[]
const scope=row=>list(row.requirement_version_ids??row.requirementVersions)

// Edges point from the cited record towards its use. A common title, a newer
// family member or simply being in the same project never establishes a link.
function indexEvidence(project) {
  const nodes=new Map(),outgoing=new Map(),roots=[],citations=new Map(),taskScopes=new Map(),history=new Map()
  function node(kind,row,title,status,extra={}) {
    if(!row.id||row.project_id&&project.id&&row.project_id!==project.id)return
    nodes.set(row.id,{kind,id:row.id,title:title||row.title||row.name,status:status||row.status||'已登记',record_revision:row.record_revision||0,...extra})
  }
  function edge(from,to,relation,versions,scopeVersion) {
    if(!from||!to||from===to)return
    if(!outgoing.has(from))outgoing.set(from,[])
    outgoing.get(from).push({from,to,relation,versions,scopeVersion})
  }
  function sources(row) {
    for(const id of list(row.source_professional_ids))if(nodes.get(id)?.kind==='professional')edge(id,row.id,'成果来源')
  }
  for(const row of list(project.professionals)){
    const reviewed=row.review?.record_id===row.id&&row.review?.version===row.version
    node('professional',row,row.title,reviewed?'本人已核对':'已存草稿',{
      version:row.version,current:row.current!==false,practice_type:row.practice?.type||'',professional_kind:row.kind
    })
    if(nodes.has(row.id))roots.push(row.id)
    const cited=list(row.source_refs).filter(source=>source?.record_id)
    citations.set(row.id,cited)
    for(const source of cited)edge(source.record_id,row.id,'引用记录')
  }
  for(const req of list(project.requirements)){
    node('requirement',req)
    for(const row of list(req.versions)){
      node('version',row,req.name+' · '+row.name,row.confirmation?.status||row.status||'待确认',{requirement_id:req.id})
      sources(row)
    }
  }
  for(const row of list(project.tasks)){
    node('task',row)
    taskScopes.set(row.id,scope(row))
    sources(row)
    for(const version of scope(row))edge(version,row.id,'行动范围')
    edge(row.source_validation_id,row.id,'修复行动',scope(row))
  }
  for(const row of list(project.iterations)){
    node('iteration',row)
    history.set(row.id,new Map(list(row.scope_history).map(range=>[range.scopeVersion,range.name])))
    for(const range of [...list(row.scope_history),row]){
      for(const version of scope(range))edge(version,row.id,'迭代范围',[version],range.scopeVersion)
    }
  }
  const builds=project.builds??list(project.iterations).flatMap(row=>list(row.builds).map(build=>({iteration_id:row.id,...build})))
  for(const row of list(builds)){
    node('build',row,row.name,row.recorded_status||row.status||'已登记',{iteration_scope_version:row.iterationScopeVersion})
    edge(row.iteration_id,row.id,'固定构建',scope(row),row.iterationScopeVersion)
    edge(row.source_task_id,row.id,'来源行动',scope(row))
    edge(row.source_validation_id,row.id,'修复构建',scope(row))
  }
  const checks=new Map(list(project.validations).map(v=>[v.id,v]))
  for(const row of list(project.validations)){
    const actual_run=isActualValidation(row)
    node('validation',row,row.name,validationResult(row),{actual_run,result_sequence:row.result_sequence||0,
      ...(row.sample_id?{sample_id:row.sample_id,sample_input:row.sample_input,expected_output:row.expected_output,actual_output:actual_run?row.actual_output:''}:{}),
      ...(row.source_validation_id?{comparison:compareRetest(checks.get(row.source_validation_id),row)}:{})})
    edge(row.build_id||row.build,row.id,actual_run?'实际验证':'验证记录',scope(row))
    edge(row.source_validation_id,row.id,'复测关联',scope(row))
  }
  for(const [kind,rows,label] of [['deployment',project.deployments,'部署批次'],['delivery',project.deliveries,'交付批次']]){
    for(const row of list(rows)){
      node(kind,row,row.name,row.status,kind==='delivery'?{
        acceptance:row.acceptance||'未验收',package_count:list(row.packages).length,
        receipt_conditions:row.receipt_conditions||''
      }:{})
      edge(row.build_id||row.build||row.actualBuild||row.candidateBuild,row.id,label,scope(row))
    }
  }
  for(const row of list(project.decisions))node('decision',row)
  return {nodes,outgoing,roots,citations,taskScopes,history}
}

// Follow each fixed demand version separately. If A and B share a build, a
// validation for B alone is not evidence for A. Revision history preserves the
// original iteration range even after the live iteration moves to another one.
function trace({nodes,outgoing,taskScopes,history},rootId) {
  const root=nodes.get(rootId),found=new Map(),links=new Map(),visited=new Set()
  const queue=[{id:rootId,version:root?.kind==='version'?rootId:null}]
  for(const {id,version,range} of queue){
    const key=JSON.stringify([id,version,range])
    if(visited.has(key))continue
    visited.add(key)
    const source=nodes.get(id)
    if(!source)continue
    const oldName=history.get(id)?.get(range)
    if(!oldName)found.set(id,source)
    else if(!found.has(id))found.set(id,{...source,title:oldName+' · '+range,status:'历史范围'})
    for(const {from,to,relation,versions,scopeVersion} of outgoing.get(id)||[]){
      const target=nodes.get(to)
      if(!target||to===rootId)continue
      if(version&&versions&&!versions.includes(version))continue
      if(source.kind==='iteration'&&range!=null&&scopeVersion!=null&&String(range)!==String(scopeVersion))continue
      const link={from,to,relation,...scopeVersion!=null?{scope_version:scopeVersion}:{}}
      links.set(JSON.stringify(link),link)
      if(!version&&taskScopes.get(to)?.length){
        for(const key of taskScopes.get(to))queue.push({id:to,version:key})
      }else queue.push({id:to,version:target.kind==='version'?to:target.kind==='professional'?null:version,
        range:target.kind==='iteration'?scopeVersion:null})
    }
  }
  return {root,nodes:[...found.values()],links:[...links.values()]}
}

export function projectEvidence(project) {
  const index=indexEvidence(project)
  const chains=index.roots.map(id=>{
    // A report can cite a validation directly. Show its input, but don't
    // follow sibling links backwards through that validation's build.
    const sources=index.citations.get(id).flatMap(ref=>{
      const node=index.nodes.get(ref.record_id)
      return node?[{...node,cited_revision:ref.record_revision}]:[]
    })
    return {...trace(index,id),sources}
  })
  return {chains,records:[...index.nodes.values()]}
}

export function evidenceChains(project) {
  return project?.professionals?.length?projectEvidence(project).chains:[]
}

export function wouldCycle(project,target,origins) {
  return trace(indexEvidence(project),target).nodes.some(row=>origins.includes(row.id))
}
