import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, existsSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { requireValue, text } from './store.js'
import { component, readingHtml } from './outputs.js'
import { validationCoverage } from './current-progress.js'
import { validationResult } from './validation-state.js'
const refs=r=>r.requirement_version_ids||r.requirementVersions||[]
const hash=b=>createHash('sha256').update(b).digest('hex')
export function deliveryReadiness(store,project_id,delivery_id){
 store.project(project_id);const project=store.snapshot().projects.find(p=>p.id===project_id),delivery=store.record(project_id,delivery_id,'delivery'),fixedBuild=delivery.build_id||delivery.build||delivery.actualBuild||delivery.candidateBuild
 if(!fixedBuild)return {project_id,delivery_id,delivery:{id:delivery_id,name:delivery.name,status:delivery.status},build:null,scope:[],files:[],missing:['原交接尚未固定实现，请核对原范围后新建明确批次'],can_package:false,packages:[],notice:'保留旧交接原件与历史，不推断实际交付。'}
 const build=store.record(project_id,fixedBuild,'build'),explicit=Object.hasOwn(delivery,'requirement_version_ids')||Object.hasOwn(delivery,'requirementVersions'),requested=explicit?delivery.requirement_version_ids??delivery.requirementVersions:refs(build),scope=Array.isArray(requested)?requested:[],missing=[],files=[],seen=new Set()
 if(!Array.isArray(requested)||scope.length===0)missing.push('原交接固定范围为空或无效，请核对原范围后新建明确批次')
 if(new Set(scope).size!==scope.length)missing.push('原交接固定范围包含重复版本，请核对后新建明确批次')
 const invalidScope=scope.filter(id=>!refs(build).includes(id));if(invalidScope.length)missing.push('原交接范围不属于固定实现，请核对原范围后新建明确批次')
 const file=(path,label,required=true)=>{if(!path){if(required)missing.push(label+'尚未关联原件');return}if(seen.has(path))return;seen.add(path);let exists=false;try{store.evidencePath(project_id,path);exists=true}catch{}files.push({path,label,exists,required});if(required&&!exists)missing.push(label+'原件不可用：'+path)}
 file(delivery.path,'交接记录');file(build.path,'固定实现记录')
 const versions=scope.filter(id=>!invalidScope.includes(id)).map(id=>{const version=store.record(project_id,id,'version'),req=store.record(project_id,version.requirement_id,'requirement');file(version.original_path||version.path,req.name+' '+version.name+' 范围');if(version.original_path&&version.path!==version.original_path)file(version.path,req.name+' '+version.name+' 确认记录');if(!['已确认','已批准'].includes(version.confirmation?.status||version.status))missing.push(req.name+' '+version.name+'仍待范围确认');return{id,name:req.name+' · '+version.name,status:version.status,path:version.path}})
 const coverage=validationCoverage(project.validations,build.id,scope,build.source_validation_id)
 missing.push(...coverage.pending)
 if(scope.length&&coverage.covered===scope.length&&coverage.statuses.every(v=>v==='通过')&&coverage.conditions.size!==1)missing.push('固定范围在不同环境、资料或配置下分别通过，整体结果仍待核对')
 for(const [index,id] of scope.entries()){const latest=coverage.latestByVersion[index];if(!latest||validationResult(latest)!=='通过'){missing.push('固定需求范围尚无本次实现的实际通过结果：'+versions.find(v=>v.id===id)?.name);continue}}
 for(const row of coverage.effective)if(validationResult(row)==='通过'){file(row.path,'实际通过验证记录');file(row.evidence_path,'本次验证原始输出')}
 const packages=(delivery.packages||[]).map(p=>({...p,verified:Array.isArray(p.files)&&p.files.length>0&&p.files.every(f=>{try{const target=store.evidencePath(project_id,f.path);return hash(readFileSync(target))===f.sha256}catch{return false}})}))
 return {project_id,delivery_id,delivery:{id:delivery_id,name:delivery.name,status:delivery.status},build:{id:build.id,name:build.name,current_status:project.builds.find(b=>b.id===build.id)?.current_status},scope:versions,files,missing:[...new Set(missing)],can_package:missing.length===0,packages,notice:'生成材料仅表示本机交接包已准备，原批次状态、客户提交和验收仍按实际发生另行核对。'}
}
export function deliveryPackagePlan(store,project,record,payload){
 const readiness=deliveryReadiness(store,project.id,record.id);requireValue(readiness.can_package,'交接材料仍有缺项：'+readiness.missing.join('；'),409);requireValue(payload.confirmed===true,'请核对固定范围、材料与原始输出后生成')
 const chosen=payload.paths===undefined?readiness.files.filter(f=>f.required).map(f=>f.path):payload.paths;requireValue(Array.isArray(chosen)&&chosen.length>0&&chosen.length<=600&&chosen.every(p=>typeof p==='string'),'请选择本项目交接资料')
 const paths=[...new Set(chosen)];for(const required of readiness.files.filter(f=>f.required))requireValue(paths.includes(required.path),'不能遗漏固定范围、实现、通过记录和本次原始输出：'+required.path)
 const id=randomUUID(),base='07最终交付/交接材料/'+component(record.name)+'/'+id,docs=[],sources=[];let total=0
 for(const [index,path]of paths.entries()){
  const target=store.evidencePath(project.id,path);total+=lstatSync(target).size;requireValue(total<=8*1024*1024,'交接资料超过8MB，请保留原件并分批准备',413);const bytes=readFileSync(target)
  const name=path.split('/').at(-1),copy=base+'/原件快照/'+String(index+1).padStart(3,'0')+'-'+component(name)
  docs.push({path:copy,content:bytes.toString('base64'),encoding:'base64'});sources.push({source_path:path,path:copy,sha256:hash(bytes),bytes:bytes.length,label:readiness.files.find(f=>f.path===path)?.label||'本人选定资料'})
 }
 const handoff={receiver:record.receiver||'',support_owner:record.support_owner||'',rollback:record.rollback||'',receipt_conditions:record.receipt_conditions||'',acceptance:record.acceptance||'未验收'}
 const handoffText=['接手人 '+(handoff.receiver||'待明确'),'异常由 '+(handoff.support_owner||'待指定人员')+' 接手','退出与恢复 '+(handoff.rollback||'待核对'),'签收条件 '+(handoff.receipt_conditions||'未登记'),'验收记录 '+handoff.acceptance].join('\n\n')
 const manifest_path=base+'/manifest.json',index_path=base+'/交接清单.md',reading_path=base+'/交接清单.html',manifest={format:'fde-workshop-delivery-package',version:1,id,project_id:project.id,delivery_id:record.id,build_id:readiness.build.id,requirement_version_ids:readiness.scope.map(v=>v.id),scope:readiness.scope,handoff,files:sources,notice:readiness.notice}
 const markdown='# '+record.name+'｜交接材料\n\n固定实现：'+readiness.build.name+'\n\n当前批次状态：'+record.status+'\n\n'+readiness.notice+'\n\n## 交接安排\n\n'+handoffText+'\n\n## 固定需求范围\n\n'+readiness.scope.map(v=>'- '+v.name).join('\n')+'\n\n## 原件与校验\n\n'+sources.map(f=>'- '+f.label+'\n  - 来源：'+f.source_path+'\n  - 包内快照：'+f.path+'\n  - SHA-256：'+f.sha256).join('\n')+'\n\n## 接下来\n\n请从包内重新打开材料，核对适用范围、实际结果和接收对象；实际提交、客户回复与验收发生后，再在原交接批次记录后续结果。\n'
 docs.push({path:manifest_path,content:JSON.stringify(manifest,null,2)+'\n'},{path:index_path,content:markdown},{path:reading_path,content:readingHtml(record.name+'｜交接材料',markdown)})
 for(const doc of docs)requireValue(!existsSync(join(project.root,doc.path)),'材料位置已存在，不能覆盖',409)
 const files=docs.map(doc=>{const bytes=Buffer.from(doc.content,doc.encoding==='base64'?'base64':'utf8');return {path:doc.path,sha256:hash(bytes),bytes:bytes.length}})
 return {docs,package:{id,index_path,reading_path,manifest_path,paths:sources.map(s=>s.path),sources,files,missing:[],verified:false,prepared_at:new Date().toISOString(),notice:readiness.notice}}
}
