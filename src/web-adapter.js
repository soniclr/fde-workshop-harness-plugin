import {readAttentionLifecycle,updateAttentionLifecycle} from './attention-lifecycle.js'
/** Compatibility for the unchanged Web workbench's local API contract.
 * The original UI calls this in-process adapter through Harness RPC; no HTTP
 * listener, Python service or original writable database is involved.
 */
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import {validationResult} from './validation-state.js'
import { dirname, join, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ProjectFiles } from './project-files.js'
import { applyWorkflow, workflowTables } from './workflow-actions.js'
import { deliveryReadiness } from './delivery-package.js'
import { WorkshopError, requireValue, noLinks } from './store.js'
import { ENGAGEMENT_DEFAULTS, DELIVERY_ENDPOINTS, ENGAGEMENT_STATUSES, portfolioInsights } from './engagement.js'
import { projectMatters } from './project-matters.js'
import { readAssistantReviewQueue } from './assistant-review-queue.js'
import {workbenchGuidance,methodFocus,withReminderState} from './method-guidance.js'
import {projectEvidence} from './evidence-chain.js'
import {projectJourney} from './project-journey.js'
import {reuseLibrary} from './reuse-library.js'
import {readProfessionalRecords} from './professional-records.js'
import {readCommercial} from './commercial-records.js'
import {readPeriodReview,preparePeriodReport,savePeriodReport} from './period-review.js'

const KIND='fde-local-workbench-v1'
const clone=value=>JSON.parse(JSON.stringify(value))
const array=value=>Array.isArray(value)?value:[]
const ACTUAL=new Set(['已部署','已回滚','已交付','已完成','已提交','已签收','附条件签收','客户已确认'])
const ACTION_NAMES={
  'reuse.share':'调整复用库收录范围',
  'project.connect':'确认接入指定目录','project.archive':'移除项目，保留历史与原件','project.restore':'恢复项目',
  'trace.link':'关联专业成果来源',
  'professional.save':'保存专业成果草稿','professional.revise':'修订专业成果','professional.verify_authority':'核实关键人权限','professional.review':'本人核对报告',
  'commercial.save':'登记经营草稿或计划','commercial.revise':'修订经营记录','commercial.confirm':'登记经营实际结果','commercial.allocate_link':'关联冲减节点',
  'project.rebind':'重新定位项目目录','project.note':'记录一次推进','context.update':'更新项目总体判断','requirement.add':'新建需求版本',
  'requirement.version':'新增需求版本','iteration.add':'登记迭代范围','iteration.revise':'修订迭代范围',
  'build.add':'登记固定构建版本','validation.add':'记录独立验证批次','validation.complete':'填写本次验证结果','task.add':'创建行动','task.update':'记录行动进展',
  'decision.add':'记录客户决定','decision.progress':'记录后续决定','deployment.add':'记录部署','deployment.progress':'记录部署进展','delivery.add':'记录交付批次','delivery.progress':'记录交付进展','task.adjust':'调整行动安排','version.confirm':'记录需求确认','import.confirmed':'导入原工作台管理记录',
}
const TEMPLATE_PATH=fileURLToPath(new URL('../vendor/project-template/project-template.json',import.meta.url))
const TEMPLATE_SKILL='vendor/project-template/README.md'
const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key)
const text=(value,label,required=false)=> { requireValue(typeof value==='string',label+'必须是文字'); const result=value.trim(); requireValue(!required || result,'请填写'+label); return result }

function activityRow(entry) {
  if(entry.summary)return clone(entry)
  const data=entry.after_value||{}, name=data.name||data.title||data.version?.name||''
  let detail=typeof entry.detail==='string'?entry.detail:data.note||data.evidence||''
  let summary=ACTION_NAMES[entry.type]||entry.type||'项目记录更新'
  if(entry.type==='context.update')summary+='：'+(data.stage||'待确认')+' · '+(data.health||'待确认')
  else if(entry.type==='task.update')summary+='：'+name+' → '+(data.status||'待核对')
  else if(entry.type==='project.note'&&detail)summary+=' · '+detail.slice(0,80)+(detail.length>80?'…':'')
  else if(name)summary+='：'+name
  return {...clone(entry),summary,detail}
}
function registryProject(project,mode) {
  return {id:project.id,name:project.name,root:project.root,demo:mode==='demo',revision:project.revision,archived:!!project.archived,...(project.archived_at?{archived_at:project.archived_at}:{})}
}
function oldBuild(build) {return {...clone(build),requirementVersions:clone(build.requirement_version_ids||build.requirementVersions||[])}}
function projectState(project) {
  const guide=workbenchGuidance(project),evidence=projectEvidence(project)
  const requirements=clone(project.requirements||[])
  const iterations=array(project.iterations).map(i=>({...clone(i),requirementVersions:clone(i.requirement_version_ids||i.requirementVersions||[]),builds:array(project.builds).filter(b=>b.iteration_id===i.id).map(oldBuild)}))
  const buildRecords=items=>array(items).map(item=>({...clone(item),build:item.build_id||item.build||null,requirementVersions:clone(item.requirement_version_ids||item.requirementVersions||[])}))
  const deployments=buildRecords(project.deployments).map(d=>({...d,candidateBuild:has(d,'candidateBuild')?d.candidateBuild:d.build,actualBuild:has(d,'actualBuild')?d.actualBuild:ACTUAL.has(d.status)?d.build:null}))
  const deliveries=buildRecords(project.deliveries).map(d=>({...d,actualBuild:has(d,'actualBuild')?d.actualBuild:ACTUAL.has(d.status)?d.build:null}))
  return {kind:KIND,project_name:project.name,revision:project.revision,method_guidance:guide,evidence_chains:evidence.chains,work_journey:projectJourney(project,guide,evidence),progress_summary:clone(project.progress_summary||{}),engagement_summary:clone(project.engagement_summary||{}),context:clone(project.context),professionals:clone(project.professionals||[]),commercials:clone(project.commercials||[]),commercial_summary:clone(project.commercial_summary||{}),requirements,iterations,tasks:clone(project.tasks||[]),validations:buildRecords(project.validations).map(row=>({...row,status:validationResult(row),result:validationResult(row),result_explanation:row.result&&row.result!==validationResult(row)?row.result:row.result_explanation||''})),decisions:clone(project.decisions||[]),deployments,deliveries,activity:array(project.activity).map(activityRow)}
}
function templatePreview(preview) {
  const asset=JSON.parse(readFileSync(TEMPLATE_PATH,'utf8'))
  const template={...preview.template,skill_path:TEMPLATE_SKILL}
  return {...preview,root:preview.path,preview_token:preview.token,template,entries:array(preview.entries).map(e=>({...e,kind:e.type})),folders:array(preview.folder_purposes||asset.directories).map(d=>d.path),folder_purposes:clone(preview.folder_purposes||asset.directories),documents:array(preview.entries).filter(e=>e.type==='file'&&!e.path.startsWith('.')).map(e=>e.path),workflow_rules:clone(preview.workflow_rules||asset.workflow_rules)}
}
function sourceCandidates(candidates) {
  const grouped=new Map()
  for(const candidate of candidates) {
    const paired=/\.(md|html)$/i.test(candidate.path),key=candidate.kind+':'+(paired?candidate.path.replace(/\.(md|html)$/i,''):candidate.path)
    let value=grouped.get(key)
    if(!value){value={...candidate,files:[]};grouped.set(key,value)}
    value.files.push(candidate.path)
    value.template_document=(value.files.length===1 || value.template_document===true) && candidate.template_document===true
    if(candidate.path.toLowerCase().endsWith('.md')){value.source_path=candidate.path;value.path=candidate.path}
    else if(candidate.path.toLowerCase().endsWith('.html'))value.reading_path=candidate.path
  }
  return [...grouped.values()].map(value=>{if(value.template_document)value.template_label='项目模板文档，可完善后关联';else{delete value.template_document;delete value.template_label}return value})
}
function businessPaths(value,paths=new Set()) {
  if(Array.isArray(value)){for(const item of value)businessPaths(item,paths)}
  else if(value && typeof value==='object')for(const [key,item] of Object.entries(value)) {
    if(['path','evidence_path','original_path'].includes(key) && typeof item==='string' && item)paths.add(item)
    else if(item && typeof item==='object')businessPaths(item,paths)
  }
  return paths
}

export class WebAdapter {
  constructor(store,services={}) {
    this.store=store
    workflowTables(store)
    this.files=services.files||new ProjectFiles(store.dataDir)
    this.importer=services.importer
    this.mode=services.mode||'personal'
    requireValue(['personal','demo'].includes(this.mode),'工作模式不正确')
    this.previewResults=new Map()
    this.creationResults=new Map()
    this.initializationResults=new Map()
    this.creationFailures=new Map()
    this.store.db.exec('CREATE TABLE IF NOT EXISTS web_settings (id INTEGER PRIMARY KEY CHECK(id=1),active_project_id TEXT)')
  }
  runtime(snapshot=this.store.snapshot()) {
    return {app_version:snapshot.version,schema_version:String(snapshot.storage.schema_version),data_root:this.store.dataDir,backup_dir:snapshot.storage.backup_dir,mode:this.mode,storage:'SQLite',database_file:'workshop.sqlite',host:'DeepSeek Harness'}
  }
  selected(snapshot=this.store.snapshot()) {
    const selected=this.store.db.prepare('SELECT active_project_id FROM web_settings WHERE id=1').get()?.active_project_id
    return snapshot.projects.find(p=>!p.archived && p.id===selected)?.id || (this.mode==='demo'?snapshot.projects.find(p=>!p.archived && p.id==='demo-support')?.id:null) || snapshot.projects.find(p=>!p.archived)?.id || null
  }
  remember(id) {
    this.store.project(id)
    this.store.db.prepare('INSERT INTO web_settings(id,active_project_id) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET active_project_id=excluded.active_project_id').run(id)
  }
  portfolio() {
    const snapshot=this.store.snapshot()
    const projects=withReminderState(this.store,this.mode,snapshot.projects.filter(p=>!p.archived))
    return {method_focus:methodFocus(projects),reuse_library:reuseLibrary(this.store,null),projects:projects.map(p=>({...registryProject(p,this.mode),...projectState(p),available:p.available!==false,error:p.available===false?'项目目录不可用，请重新定位；管理记录仍保留':''})),portfolio_insights:portfolioInsights(snapshot.projects),active_project_id:this.selected(snapshot),runtime:this.runtime(snapshot),archived_projects:snapshot.projects.filter(p=>p.archived).map(p=>registryProject(p,this.mode))}
  }
  matters(projectId,{offset=0,limit=100}={}) {
    const snapshot=this.store.snapshot(),all=snapshot.projects.filter(p=>!p.archived)
    if(projectId)requireValue(all.some(p=>p.id===projectId),'项目不存在或已移除',404)
    const selected=projectId?all.filter(p=>p.id===projectId):all
    const notes=new Map(selected.map(p=>[p.id,[]]))
    for(const row of this.store.db.prepare("SELECT project_id,sequence,revision,type,after_value FROM audit WHERE type='project.note' ORDER BY sequence").all())if(notes.has(row.project_id))notes.get(row.project_id).push({...row,after_value:JSON.parse(row.after_value)})
    const models=selected.map(project=>({project,model:projectMatters({...project,activity:[...(project.activity||[]).filter(event=>event.source==='web-import').map(event=>({...event,revision:0})),...notes.get(project.id)]})}))
    const projected=models.flatMap(({project,model})=>model.items.map(item=>({...item,project_id:project.id,project_name:project.name,title:item.name||item.title,period_scope:item.period==='legacy'?'previous':'current',current:item.period!=='legacy',attention:item.requires_me,action:item.actions?.[0],evidence:item.evidence_refs})))
    const lifecycle=readAttentionLifecycle(this.store,{mode:this.mode,...projectId?{project_id:projectId}:{},items:projected}),items=lifecycle.items
    const reviews=readAssistantReviewQueue(this.store,{mode:this.mode,...projectId?{project_id:projectId}:{},offset,limit})
    return {scope:projectId?'project':'workspace',mode:this.mode,projects:all.map(p=>({id:p.id,name:p.name,revision:p.revision})),items,
      counts:{total:items.length,attention:lifecycle.summary.active,attention_total:lifecycle.summary.total,snoozed:lifecycle.summary.snoozed,reviewable:reviews.summary.reviewable_candidates,assistant_reviews:reviews.total},
      checklists:models.map(({project,model})=>({project_id:project.id,project_name:project.name,goal:project.context.engagement_goal||project.context.goal,target:project.context.delivery_endpoint,status:project.context.engagement_status,items:model.checklist})),
      attention_lifecycle:{summary:lifecycle.summary,history:lifecycle.history,history_total:lifecycle.history_total,coverage:lifecycle.coverage},
      assistant_reviews:reviews.items.map(row=>({...row,reviewable:row.can_review})),assistant_review_pagination:reviews.pagination,
      coverage:{label:'当前空间 SQLite 已保存事项；缺项按本期目标核对，不以文件存在认定完成。',project_count:selected.length,original_files_read:false,assistant_reviews:reviews.coverage},notices:reviews.notices}
  }
  state(projectId) {
    const snapshot=this.store.snapshot(), registry=snapshot.projects.filter(p=>!p.archived), id=projectId||this.selected(snapshot)
    const common={projects:registry.map(p=>({...registryProject(p,this.mode),engagement_summary:clone(p.engagement_summary)})),archived_projects:snapshot.projects.filter(p=>p.archived).map(p=>registryProject(p,this.mode)),runtime:this.runtime(snapshot),delivery_endpoints:DELIVERY_ENDPOINTS,engagement_statuses:ENGAGEMENT_STATUSES}
    if(!registry.length) {
      requireValue(!projectId,'项目不存在或已移除',404)
      return {kind:KIND,project_name:'',revision:0,context:{goal:'',stage:'待确认',health:'待确认',next_milestone:'',adoption:'',reuse:'',evidence:'',...ENGAGEMENT_DEFAULTS},engagement_summary:null,requirements:[],iterations:[],tasks:[],validations:[],decisions:[],deployments:[],deliveries:[],activity:[],...common,active_project:null,tree:[],unmapped_candidates:[],warnings:[],save_status:'ready',pending_operations:[],saved_to:this.store.path}
    }
    const project=registry.find(p=>p.id===id)
    requireValue(project,'项目不存在或已移除',404)
    const stored=projectState(withReminderState(this.store,this.mode,[project])[0])
    let tree=[], candidates=[], warnings=[]
    try {const found=this.files.tree(project.root); tree=found.tree; candidates=found.candidates; warnings=found.warnings}
    catch(error){warnings.push(error.message)}
    const notes=this.store.db.prepare("SELECT after_value FROM audit WHERE project_id=? AND type='project.note'").all(project.id).map(row=>JSON.parse(row.after_value))
    const linked=businessPaths([stored.context,...notes,project.professionals||[],...['requirements','iterations','tasks','validations','decisions','deployments','deliveries'].map(key=>stored[key])])
    const linkedSources=new Set([...linked].map(path=>path.replace(/\.(md|html)$/i,'')))
    candidates=sourceCandidates(candidates).filter(c=>!linkedSources.has(c.path.replace(/\.(md|html)$/i,'')) && ![...linked].some(path=>path.startsWith(c.path.replace(/\/$/,'')+'/')))
    const pending=project.pending_operations||[]
    if(pending.length)warnings.push('管理状态已保存，文件输出待重试。请先核对原目录、权限或冲突，再重试文件输出。')
    return {...stored,...common,active_project:registryProject(project,this.mode),tree,unmapped_candidates:candidates,warnings,saved_to:this.store.path,save_status:pending.length?'pending_files':'saved',pending_operations:clone(pending)}
  }
  existingProject(path) {
    const row=this.store.db.prepare('SELECT id,name,archived FROM projects WHERE root=?').get(path)
    return row?{id:row.id,name:row.name,archived:!!row.archived}:null
  }
  preview(path,projectId) {
    const preview=projectId?this.store.previewRebind({path,project_id:projectId}):this.store.preview({path})
    const existing=!projectId&&this.existingProject(preview.path)
    requireValue(existing||existsSync(join(preview.path,'02需求')) && lstatSync(join(preview.path,'02需求')).isDirectory() || existsSync(join(preview.path,'04开发情况')) && lstatSync(join(preview.path,'04开发情况')).isDirectory(),'项目需要包含“02需求”或“04开发情况”目录')
    const found=this.files.tree(preview.path)
    const result={...preview,root:preview.path,preview_token:preview.token,tree:found.tree,candidates:sourceCandidates(found.candidates),warnings:found.warnings,will_create:projectId?[]:['独立 SQLite 项目登记','用户数据目录中的派生导出'],will_not_overwrite:['项目原件','旧管理记录.json'],note:projectId?'仅更新项目目录，项目身份、固定关联和历史记录保持原样；请核对全部历史来源。':'接入不自动导入旧管理记录；已有管理状态请先从迁移入口预览导入。'}
    if(existing){result.existing_project=existing;result.will_create=[]}
    this.previewResults.set(preview.token,{path:preview.path,expires:Date.now()+600000,projectRevisions:new Map(this.store.snapshot().projects.map(p=>[p.id,p.revision]))})
    return result
  }
  partialCreation(result) {
    return {...result,status:'partial',root:result.path,message:'项目创建尚未完成，已创建的内容保留。核对失败项后可继续补缺并接入。',recovery:{path:result.path,name:result.name,preview_route:'/api/projects/continue-create-preview',confirm_route:'/api/projects/continue-create',preserves_existing:true,...(result.delivery_endpoint!==undefined?{delivery_endpoint:result.delivery_endpoint}:{})}}
  }
  async completeCreation(result,token) {
    if(result.errors.length){const value=this.partialCreation(result);this.creationFailures.set(token,value);return clone(value)}
    try {
      const preview=this.preview(result.path)
      let state=await this.request('/api/connect',{preview_token:preview.preview_token,name:result.name})
      if(!preview.existing_project && result.delivery_endpoint!==undefined && JSON.parse(this.store.project(state.active_project.id).context).delivery_endpoint!==result.delivery_endpoint){
        this.store.command({type:'context.update',project_id:state.active_project.id,revision:state.revision,payload:{delivery_endpoint:result.delivery_endpoint}})
        state=this.state(state.active_project.id)
      }
      this.creationResults.set(token,state.active_project.id);this.creationFailures.delete(token)
      return state
    } catch(error) {
      const value=this.partialCreation({...result,errors:[{path:'.',error:error.message}]})
      this.creationFailures.set(token,value);return clone(value)
    }
  }
  linkedPath(projectId,path,folder,within) {
    requireValue(typeof path==='string' && path.startsWith(folder+'/'),'请关联 '+folder+' 中的具体文件或目录',403)
    const target=this.store.evidencePath(projectId,path,true)
    if(within) {
      const source=this.store.evidencePath(projectId,within,true)
      const base=lstatSync(source).isDirectory()?source:dirname(source), rel=relative(base,target)
      requireValue(rel!=='..' && !rel.startsWith('..'+sep) && !isAbsolute(rel),'构建资料需要位于所选迭代目录中',403)
    }
    return path
  }
  async action(body) {
    requireValue(body && typeof body==='object' && !Array.isArray(body),'请求必须是对象')
    const {project_id,revision,type}=body, p=body.payload||{}
    requireValue(p && typeof p==='object' && !Array.isArray(p),'payload 必须是对象')
    const project=this.store.snapshot().projects.find(v=>v.id===project_id && !v.archived)
    requireValue(project,'项目不存在或已移除',404)
    let command, payload
    if(type==='record_progress_note'){command='project.note';payload={note:p.note,evidence_path:p.evidence_path??'',write_document:true}}
    else if(type==='update_context'){command='context.update';payload={...p}}
    else if(['create_requirement','link_requirement'].includes(type)) {
      const explicitParent=p.requirement_id?project.requirements.find(r=>r.id===p.requirement_id):null
      requireValue(!p.requirement_id || explicitParent,'原需求不存在或不在当前项目',409)
      const name=explicitParent?explicitParent.name:text(p.name,'需求名称',true),version=text(p.version,'独立版本名称',true)
      const parent=explicitParent || project.requirements.find(r=>r.name===name)
      command=parent?'requirement.version':'requirement.add'
      payload={...p,name,version,status:p.status||'待确认',write_document:type==='create_requirement'}
      if(parent){payload.requirement_id=parent.id;payload.name=version;delete payload.version}
      if(type==='link_requirement')payload.path=this.linkedPath(project_id,p.path,'02需求')
    } else if(type==='confirm_requirement_version') {
      command='version.confirm';payload={...p,id:p.version_id,write_document:true}
    } else if(type==='revise_iteration') {
      const prior=project.iterations.find(i=>i.id===p.iteration_id);requireValue(prior,'迭代不存在',404)
      command='iteration.revise';payload={id:prior.id,name:p.name??prior.name,scopeVersion:p.scope_version,scope:p.scope,remaining:p.remaining||'',status:p.status||prior.status,requirement_version_ids:p.requirement_versions,write_document:true}
    } else if(['create_iteration','link_iteration'].includes(type)) {
      command='iteration.add'; payload={name:p.name,scopeVersion:p.scope_version,scope:p.scope,remaining:'',status:'计划中',requirement_version_ids:p.requirement_versions,write_document:type==='create_iteration'}
      if(type==='link_iteration')payload.path=this.linkedPath(project_id,p.path,'04开发情况')
    } else if(['create_build','link_build'].includes(type)) {
      const sourceTask=p.source_task_id?project.tasks.find(t=>t.id===p.source_task_id):null
      const sourceValidationId=p.source_validation_id||sourceTask?.source_validation_id
      const sourceValidation=sourceValidationId?project.validations.find(v=>v.id===sourceValidationId):null
      const sourceBuild=sourceValidation?project.builds.find(b=>b.id===(sourceValidation.build_id||sourceValidation.build)):null
      const iteration=project.iterations.find(i=>i.id===(p.iteration_id||sourceTask?.iteration_id||sourceBuild?.iteration_id))
      requireValue(iteration,'开发迭代不存在',404)
      command='build.add';payload={name:p.name,iteration_id:iteration.id,summary:p.summary||'',status:'已登记，验证待记录',source_task_id:p.source_task_id||'',source_validation_id:p.source_validation_id||'',use_current_scope:p.use_current_scope===true||p.use_current_scope==='true',write_document:type==='create_build'}
      if(has(p,'requirement_versions'))payload.requirement_version_ids=p.requirement_versions
      if(type==='link_build')payload.path=this.linkedPath(project_id,p.path,'04开发情况',iteration.path)
    } else if(type==='create_task') {
      command='task.add';payload={...p,status:p.status||'待处理',note:p.note||'',evidence:'',iteration_id:p.iteration_id||''}
      if(!has(p,'requirement_version_ids')&&!p.source_validation_id)payload.requirement_version_ids=[]
    } else if(type==='update_task_details') {
      const prior=project.tasks.find(t=>t.id===p.task_id);requireValue(prior,'行动不存在',404)
      command='task.adjust';payload={...p,id:prior.id,write_document:false}
    } else if(type==='update_task') {
      const prior=project.tasks.find(t=>t.id===p.task_id);requireValue(prior,'行动不存在',404)
      text(p.note,'这次进展',true)
      command='task.update';payload={...prior,id:prior.id,status:p.status,note:p.note,evidence:p.evidence||'',evidence_path:p.evidence_path??prior.evidence_path??'',iteration_id:prior.iteration_id||'',requirement_version_ids:prior.requirement_version_ids||[]}
      delete payload.completed_on
      if(has(p,'completed_on'))payload.completed_on=p.completed_on
    } else if(type==='record_validation'||type==='complete_validation') {
      const defaultResult=p.purpose==='plan'?'未运行':p.purpose==='sample'?'样例':''
      const result={passed:'通过',failed:'未通过',not_run:'未运行',sample:'样例'}[p.result]||p.result||defaultResult
      requireValue(['通过','未通过','部分通过','未运行','样例'].includes(result),'验证结论不正确')
      command=type==='complete_validation'?'validation.complete':'validation.add';payload={...p,dataVersion:p.data_version??p.dataVersion??'',configVersion:p.config_version??p.configVersion??'',result,status:result,actual_run:p.actual_run===true,write_document:true}
      // The shared validation form can start from an example. Keep its provenance
      // separate from a retest of an actual result.
      if(type==='record_validation'&&p.source_validation_id){
        const source=project.validations.find(v=>v.id===p.source_validation_id)
        if(source?.purpose==='sample'||source?.status==='样例'){
          payload.source_example_id=source.id
          delete payload.source_validation_id
        }
      }
      if(type==='complete_validation'){payload.id=p.validation_id||p.record_id;payload.purpose='result'}
    } else if(['update_decision','update_deployment','update_delivery'].includes(type)) {
      const kind=type.slice(7),collection={decision:'decisions',deployment:'deployments',delivery:'deliveries'}[kind]
      const prior=project[collection].find(r=>r.id===p.record_id);requireValue(prior,'原事项不存在或不在当前项目',404)
      command=kind+'.progress';payload={...p,id:prior.id,write_document:true}
    } else if(type==='record_decision') {command='decision.add';payload={...p,write_document:true}}
    else if(type==='record_deployment') {command='deployment.add';payload={...p,write_document:true}}
    else if(type==='record_delivery') {
      requireValue(Array.isArray(p.requirement_version_ids) && p.requirement_version_ids.length,'请选择本批次固定交付范围')
      command='delivery.add';payload={...p,write_document:true}
    } else throw new WorkshopError('不支持的管理动作',400)
    this.store.command({type:command,project_id,revision,payload})
    this.remember(project_id)
    const entry=this.store.db.prepare('SELECT after_value FROM audit WHERE project_id=? ORDER BY sequence DESC LIMIT 1').get(project_id)
    const saved=entry?JSON.parse(entry.after_value):{},record=saved.version?.id?saved.version:saved
    return {...this.state(project_id),last_action:{type,record_id:record.id||null,name:record.name||record.title||'',path:record.path||'',files:record.path?[record.path,...(record.path.endsWith('.md')?[record.path.replace(/\.md$/,'.html')]:[])]:[]}}

  }
  async request(path,body) {
    requireValue(typeof path==='string' && path.startsWith('/api/'),'工作台API路径不正确')
    const url=new URL(path,'http://workshop.local'), route=url.pathname
    requireValue(url.origin==='http://workshop.local' && !url.hash,'工作台API路径不正确')
    const post=body!==undefined
    if(post)requireValue(body && typeof body==='object' && !Array.isArray(body),'请求内容必须是对象')
    if(!post) {
      if(route==='/api/state')return this.state(url.searchParams.get('project_id'))
      if(route==='/api/portfolio')return this.portfolio()
      if(route==='/api/matters')return this.matters(url.searchParams.get('project_id')||undefined,{offset:Number(url.searchParams.get('offset')||0),limit:Number(url.searchParams.get('limit')||100)})
      if(route==='/api/period-review')return readPeriodReview(this.store,Object.fromEntries(url.searchParams),{mode:this.mode})
      if(route==='/api/commercial'){const project_id=url.searchParams.get('project_id'),project=this.store.project(project_id);return {project_id,revision:project.revision,...readCommercial(this.store,project_id,url.searchParams.has('as_of')?{as_of:url.searchParams.get('as_of')}:{})}}
      if(route==='/api/professional'){
        const project_id=url.searchParams.get('project_id'),project=this.store.project(project_id),items=readProfessionalRecords(this.store,project_id,{document_body:true})
        requireValue(!project.archived,'请先恢复此项目',409)
        return {project_id,revision:project.revision,items,reuse_library:reuseLibrary(this.store,project_id),families:items.filter(item=>item.current),capabilities:['report','stakeholder','scenario','estimate'],notice:'专业成果保留草稿正文与版本；本人核对单独登记到对应版本，不代表客户批准或正式交付。'}
      }
      if(route==='/api/delivery-readiness')return deliveryReadiness(this.store,url.searchParams.get('project_id'),url.searchParams.get('delivery_id'))
      if(route==='/api/file') {
        const project=this.store.project(url.searchParams.get('project_id'))
        const result=this.files.file(project.root,url.searchParams.get('path'))
        return result.type==='directory'?{...result,content:array(result.entries).map(e=>(e.type==='directory'?'目录：':'文件：')+e.name).join('\n')}:result
      }
      throw new WorkshopError('工作台接口不存在',404)
    }
    switch(route) {
      case '/api/period-report-preview':return preparePeriodReport(this.store,body,{mode:this.mode})
      case '/api/period-report-save':{
        const saved=savePeriodReport(this.store,body,{mode:this.mode})
        return {...saved,state:this.state(body.project_id)}
      }
      case '/api/commercial/save':
      case '/api/commercial/revise':
      case '/api/commercial/confirm':{
        const {project_id,revision,...payload}=body
        this.store.command({type:'commercial.'+route.split('/').at(-1),project_id,revision,payload})
        return {...this.state(project_id),commercial:readCommercial(this.store,project_id)}
      }
      case '/api/trace/link':{
        const {project_id,revision,...payload}=body
        this.store.command({type:'trace.link',project_id,revision,payload})
        return this.state(project_id)
      }
      case '/api/professional/reuse':{
        const {project_id,revision,...payload}=body
        this.store.command({type:'reuse.share',project_id,revision,payload})
        return this.state(project_id)
      }
      case '/api/professional/review':{
        const {project_id,revision,...payload}=body
        this.store.command({type:'professional.review',project_id,revision,payload})
        return this.state(project_id)
      }
      case '/api/professional/verify-authority':{
        const {project_id,revision,...payload}=body
        this.store.command({type:'professional.verify_authority',project_id,revision,payload})
        return this.state(project_id)
      }
      case '/api/attention-lifecycle':return updateAttentionLifecycle(this.store,{...body,mode:this.mode})
      case '/api/workflow': {const last_action=applyWorkflow(this.store,body);this.remember(body.project_id);return {...this.state(body.project_id),last_action,replayed:last_action.replayed===true}}
      case '/api/delivery-package': {
        const id=body.project_id,delivery_id=body.delivery_id;this.store.record(id,delivery_id,'delivery')
        const receipt=applyWorkflow(this.store,{...body,operation:'delivery_package',payload:{delivery_id,paths:body.paths,confirmed:body.confirmed}})
        const readiness=deliveryReadiness(this.store,id,delivery_id),pack=readiness.packages.at(-1)
        this.remember(id);return {...this.state(id),last_action:{...receipt,path:pack.index_path,files:pack.files.map(f=>f.path)},package:pack,replayed:receipt.replayed===true}
      }
      case '/api/action':return this.action(body)
      case '/api/select':this.remember(body.project_id);return this.state(body.project_id)
      case '/api/preview':return this.preview(body.path,body.project_id)
      case '/api/rebind-preview':requireValue(body.project_id,'请选择要重新定位的项目');return this.preview(body.path,body.project_id)
      case '/api/connect': {
        const cached=this.creationResults.get('connect:'+body.preview_token)
        if(cached){this.remember(cached);return this.state(cached)}
        const preview=this.previewResults.get(body.preview_token)
        requireValue(preview && preview.expires>Date.now(),'预览已过期，请重新预览',409)
        requireValue(!existsSync(join(preview.path,'工作台管理','管理记录.json')),'该目录存在旧管理记录，请先通过迁移入口预览导入，避免两套主存',409)
        const previous=this.store.snapshot().projects.find(p=>p.root===preview.path)
        requireValue(!previous?.archived,'项目已移除，请从已移除列表恢复',409)
        let id=previous?.id
        if(!id) {
          const next=this.store.command({type:'project.connect',payload:{token:body.preview_token,name:body.name||preview.path.split(sep).at(-1)}})
          id=next.projects.find(p=>p.root===preview.path)?.id
        }
        this.remember(id);this.creationResults.set('connect:'+body.preview_token,id);return this.state(id)
      }
      case '/api/rebind': {
        const initial=this.store.previews.get(body.preview_token)
        const displayed=this.previewResults.get(body.preview_token)
        requireValue(initial && initial.expires>Date.now(),'预览已过期，请重新预览',409)
        noLinks(initial.path);const st=lstatSync(initial.path)
        requireValue(st.dev===initial.dev && st.ino===initial.ino,'预览后目录发生变化，请重新预览',409)
        const project=this.store.project(body.project_id)
        requireValue(displayed?.projectRevisions.get(project.id)===project.revision,'项目记录已变化，请重新预览新位置后再确认',409)
        const current=this.store.previewRebind({project_id:project.id,path:initial.path})
        this.store.rebind({project_id:project.id,revision:project.revision,token:current.token})
        this.store.previews.delete(body.preview_token);this.remember(project.id);return this.state(project.id)
      }
      case '/api/projects/create-preview':return templatePreview(this.files.previewCreate({parent:body.parent_path,name:body.name,delivery_endpoint:body.delivery_endpoint,create_parents:body.create_parents===true}))
      case '/api/projects/create': {
        const token=body.preview_token, cached=this.creationResults.get(token)
        if(cached){this.remember(cached);return this.state(cached)}
        if(this.creationFailures.has(token))return clone(this.creationFailures.get(token))
        const result=this.files.create({token})
        return this.completeCreation(result,token)
      }
      case '/api/projects/continue-create-preview':{
        const preview=this.files.previewInitialize({path:body.path,delivery_endpoint:body.delivery_endpoint})
        const existing=existsSync(preview.path)&&this.existingProject(realpathSync(preview.path))
        requireValue(!existsSync(join(preview.path,'工作台管理','管理记录.json')),'该目录存在旧管理记录，请先通过迁移入口预览导入',409)
        return {...templatePreview(preview),continuation:true,...(existing?{existing_project:existing}:{})}
      }
      case '/api/projects/continue-create': {
        const token=body.preview_token,cached=this.creationResults.get(token)
        if(cached){this.remember(cached);return this.state(cached)}
        if(this.creationFailures.has(token))return clone(this.creationFailures.get(token))
        const plan=this.files.previews.get(token)
        if(plan?.mode==='initialize'){
          requireValue(!existsSync(join(plan.path,'工作台管理','管理记录.json')),'该目录存在旧管理记录，请先通过迁移入口预览导入',409)
        }
        return this.completeCreation(this.files.initialize({token}),token)
      }
      case '/api/projects/initialize-preview':return templatePreview(this.files.previewInitialize({path:body.path,delivery_endpoint:body.delivery_endpoint}))
      case '/api/projects/initialize': {
        if(this.initializationResults.has(body.preview_token))return clone(this.initializationResults.get(body.preview_token))
        const result=this.files.initialize({token:body.preview_token}), value={...result,root:result.path}
        this.initializationResults.set(body.preview_token,value);return value
      }
      case '/api/projects/remove':this.store.command({type:'project.archive',project_id:body.project_id,revision:body.revision});return this.state()
      case '/api/projects/restore':this.store.command({type:'project.restore',project_id:body.project_id,revision:body.revision});this.remember(body.project_id);return this.state(body.project_id)
      case '/api/retry-exports':this.store.project(body.project_id);this.store.retryOutputs(body.project_id);return this.state(body.project_id)
      case '/api/backup':{const backup=this.store.backup();return {...backup,backup:backup.path}}
      case '/api/demo':requireValue(this.mode==='demo','个人模式不会载入演示数据；请切换独立演示工作区',403);return this.state()
      default:throw new WorkshopError('工作台接口不存在',404)
    }
  }
}
