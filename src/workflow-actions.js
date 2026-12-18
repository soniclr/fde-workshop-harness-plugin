import { randomUUID, createHash } from 'node:crypto'
import {isActualValidation} from './validation-state.js'
import { requireValue, text, TASK_SCHEDULE_FIELDS } from './store.js'
const refs=r=>r.requirement_version_ids||r.requirementVersions||[]
const bid=r=>r.build_id||r.build
const actual=isActualValidation
const clone=x=>JSON.parse(JSON.stringify(x))
export function workflowTables(store){store.db.exec('CREATE TABLE IF NOT EXISTS workflow_receipts(project_id TEXT NOT NULL,request_id TEXT NOT NULL,digest TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(project_id,request_id),FOREIGN KEY(project_id) REFERENCES projects(id))')}
function projectOf(store,id){store.project(id);return store.snapshot().projects.find(p=>p.id===id)}
function unique(rows,base){let value=base,index=2;while(rows.some(r=>(r.name||r.title)===value))value=base+' '+index++;return value}
function truth(value,label){requireValue(value===true,label+'需要本人明确核对')}
function find(rows,id,label){const row=rows.find(r=>r.id===id);requireValue(row,label+'不存在或不属于当前项目',409);return row}
export function workflowCommands(store,args){
 const project_id=text(args,'project_id',true,100),project=projectOf(store,project_id),p=args.payload||{},operation=text(args,'operation',true,80),commands=[]
 requireValue(p&&typeof p==='object'&&!Array.isArray(p),'办理内容必须是对象')
 const add=(type,payload,key)=>commands.push({type,payload,...key?{key}:{}})
 const records=(kind)=>project[kind]||[]
 const chooseScope=ids=>{requireValue(Array.isArray(ids)&&ids.length,'请选择本轮需求范围');store.versions(project_id,{requirement_version_ids:ids});return clone(ids)}
 const checkFields=(source={})=>({sample_id:p.sample_id??source?.sample_id,sample_input:p.sample_input??source?.sample_input,expected_output:p.expected_output??source?.expected_output,actual_output:p.actual_output,environment:p.environment??source?.environment??'',dataVersion:p.data_version??p.dataVersion??source?.dataVersion??source?.data_version??'',configVersion:p.config_version??p.configVersion??source?.configVersion??source?.config_version??'',note:p.note||'',evidence:p.evidence||'',evidence_path:p.evidence_path||'',actual_run:p.actual_run===true})
 const checkedResult=(source={})=>{truth(p.confirmed,'本次结果');truth(p.actual_run,'本次实际运行');const result=text(p,'result',true,50);requireValue(['未通过','部分通过','通过','受阻'].includes(result),'请选择实际检查结论');const data=checkFields(source);requireValue(data.environment&&data.dataVersion&&data.configVersion,'实际结果需要核对环境、资料版本与配置');requireValue(data.evidence,'实际结果需要本次核对依据');return {...data,status:result,result,purpose:'result'}}
 const addFollowup=(validationRef,buildRef,scope,result)=>{
  const followup=p.followup||'none';requireValue(['none','repair','delivery'].includes(followup),'后续安排不正确')
  if(followup==='repair'){requireValue(['未通过','部分通过','受阻'].includes(result),'通过结果不应安排失败修复');const existing=project.tasks.find(t=>t.source_validation_id===validationRef&&!['已完成','取消'].includes(t.status));if(!existing)add('task.add',{title:p.title||unique(project.tasks,'修复本次检查发现的问题'),owner:p.owner||'本人',due:p.due||'',note:p.followup_note||p.note||'',status:'待处理',source_validation_id:validationRef,requirement_version_ids:scope,...Object.fromEntries(TASK_SCHEDULE_FIELDS.filter(key=>Object.hasOwn(p,key)).map(key=>[key,p[key]]))},'repair')}
  if(followup==='delivery'){requireValue(result==='通过','请先核对实际通过结果，再准备交接');add('delivery.add',{name:p.delivery_name||unique(project.deliveries,'本轮实现交接'),build_id:buildRef,requirement_version_ids:scope,status:'待组包',evidence:'按本次实际通过结果准备材料；尚未提交或客户验收。',write_document:true},'delivery')}
 }
 if(operation==='confirm_scope'){
  const version=store.record(project_id,text(p,'version_id',true),'version'),requirement=store.record(project_id,version.requirement_id,'requirement'),scope=p.scope||version.summary||''
  requireValue(scope,'请说明本轮范围')
  if(p.confirm_requirement===true){truth(p.confirmed,'需求确认');add('version.confirm',{id:version.id,status:p.status||'已确认',decider:p.decider||'',scope,evidence:p.evidence||'',evidence_path:p.evidence_path||'',note:p.note||'',write_document:true},'confirmation')}
  if(p.prepare_iteration===true)add('iteration.add',{name:p.iteration_name||unique(project.iterations,requirement.name+' · 本轮'),scopeVersion:p.scope_version||'v1',scope,remaining:p.remaining||'',status:'计划中',requirement_version_ids:[version.id],write_document:true},'round')
  requireValue(commands.length,'请选择保存确认或准备本轮')
 }else if(['implementation','repair_completion'].includes(operation)){
  const task=p.source_task_id?find(project.tasks,p.source_task_id,'原行动'):null
  if(operation==='repair_completion'){
   requireValue(task,'请选择要继续的原修复行动');truth(p.confirmed,'修复完成');requireValue(task.status!=='取消','已取消的行动不能登记修复完成',409)
   if(task.status!=='已完成')add('task.update',{...task,id:task.id,status:'已完成',note:text(p,'completion_note',true),evidence:text(p,'completion_evidence',true),evidence_path:p.completion_evidence_path||'',...Object.hasOwn(p,'completed_on')?{completed_on:p.completed_on}:{}},'completed_task')
  }
  const sourceId=p.source_validation_id||task?.source_validation_id||'',source=sourceId?find(project.validations,sourceId,'来源验证'):null,sourceBuild=source?find(project.builds,bid(source),'来源实现'):null
  const iterationId=p.iteration_id||task?.iteration_id||sourceBuild?.iteration_id
  let iteration=iterationId?find(project.iterations,iterationId,'本轮安排'):null,scope=source?refs(source):task&&refs(task).length?refs(task):iteration?refs(iteration):chooseScope(p.requirement_version_ids||p.requirement_versions)
  if(p.requirement_version_ids){const chosen=chooseScope(p.requirement_version_ids);requireValue(chosen.every(id=>scope.includes(id)),'本次范围不能超出来源固定范围',409);scope=chosen}
  if(!iteration){
   for(const id of scope){const version=store.record(project_id,id,'version');requireValue(['已确认','已批准'].includes(version.confirmation?.status||version.status),'开始实现前请核对需求范围确认',409)}
   const versions=scope.map(id=>store.record(project_id,id,'version')),name=store.record(project_id,versions[0].requirement_id,'requirement').name
   const roundName=unique(project.iterations,name+' · 本轮');add('iteration.add',{name:roundName,scopeVersion:'v1',scope:p.scope||versions.map(v=>v.summary).join('\n'),remaining:p.remaining||'',status:'计划中',requirement_version_ids:scope,write_document:true},'round');iteration={id:'$round',name:roundName}
  }
  const name=p.name||unique(project.builds,iteration.name+(source?' · 修复实现':' · 实现'))
  add('build.add',{name,iteration_id:iteration.id,summary:text(p,'summary',true),status:'已登记，验证待记录',source_task_id:task?.id||'',source_validation_id:sourceId,requirement_version_ids:scope,write_document:true},'build')
  const mode=p.check_mode||'none';requireValue(['none','plan','result'].includes(mode),'检查方式不正确')
  if(mode!=='none'){
   if(source)truth(p.conditions_reviewed,'复测条件变化')
   const fields=mode==='result'?checkedResult(source):{...checkFields(source),actual_run:false,evidence:'',evidence_path:'',status:'未运行',result:'未运行',purpose:'plan'}
   add('validation.add',{...fields,name:p.check_name||unique(project.validations,name+(source?' · 复测':' · 检查')),build_id:'$build',source_validation_id:sourceId,requirement_version_ids:scope,write_document:true},'validation')
   if(mode==='result')addFollowup('$validation','$build',scope,fields.result)
  }
 }else if(operation==='validation_result'){
  const prior=p.validation_id?find(project.validations,p.validation_id,'原检查计划'):null,build=find(project.builds,prior?bid(prior):p.build_id,'本次实现'),scope=prior?refs(prior):p.requirement_version_ids?chooseScope(p.requirement_version_ids):refs(build),source=prior|| (p.source_validation_id?find(project.validations,p.source_validation_id,'来源验证'):null)
  if(p.build_id)requireValue(p.build_id===build.id,'不能更换原计划的固定实现',409)
  if((prior?.source_validation_id||p.source_validation_id))truth(p.conditions_reviewed,'复测条件变化')
  const fields=checkedResult(source),payload={...fields,build_id:build.id,requirement_version_ids:scope,write_document:true}
  if(prior)add('validation.complete',{...payload,id:prior.id},'validation')
  else add('validation.add',{...payload,name:p.name||unique(project.validations,build.name+' · 检查'),source_validation_id:p.source_validation_id||''},'validation')
  addFollowup(prior?.id||'$validation',build.id,scope,fields.result)
 }else if(operation==='delivery_package'){truth(p.confirmed,'交接材料');add('delivery.package',{id:text(p,'delivery_id',true),paths:p.paths,confirmed:true},'package')}else throw new Error('不支持的事项办理：'+operation)
 return {project,commands,operation}
}
export function applyWorkflow(store,args){
 workflowTables(store)
 const id=text(args,'project_id',true,100),request_id=text(args,'request_id',false,200),digest=createHash('sha256').update(JSON.stringify({operation:args.operation,payload:args.payload})).digest('hex')
 if(request_id){const saved=store.db.prepare('SELECT digest,result FROM workflow_receipts WHERE project_id=? AND request_id=?').get(id,request_id);if(saved){requireValue(saved.digest===digest,'同一次办理的内容已变化，请重新核对后提交',409);return {...JSON.parse(saved.result),replayed:true}}}
 const {project,commands,operation}=workflowCommands(store,args)
 let receipt
 store.commandBatch({project_id:id,revision:args.revision,commands},{on_commit:({revision})=>{
  const rows=store.db.prepare('SELECT type,after_value FROM audit WHERE project_id=? AND revision>? AND revision<=? ORDER BY sequence').all(id,args.revision,revision)
  const records=rows.map(row=>{const saved=JSON.parse(row.after_value),r=saved.version||saved;return {type:row.type,kind:row.type.split('.')[0]==='version'?'version':row.type.split('.')[0],id:r.id,name:r.name||r.title||'',path:r.path||''}})
  const primary=records.at(-1);receipt={type:'workflow_'+operation,operation,record_id:primary.id,name:primary.name,path:primary.path,files:records.flatMap(r=>r.path?[r.path,r.path.replace(/\.md$/,'.html')]:[]),records,primary,summary:'已保存'+records.length+'项关联记录，继续当前事项。',revision}
  if(request_id)store.db.prepare('INSERT INTO workflow_receipts VALUES(?,?,?,?)').run(id,request_id,digest,JSON.stringify(receipt))
 }})
 return receipt
}
