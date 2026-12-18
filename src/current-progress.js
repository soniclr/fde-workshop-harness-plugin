// Current facts are derived; recorded states and historical references stay intact.
import { deriveEngagement } from './engagement.js'
import { validationResult, isActualValidation, compareRetest } from './validation-state.js'
const refs=r=>r.requirement_version_ids||r.requirementVersions||[]
const buildId=r=>r.build_id||r.build
const result=validationResult
const actual=isActualValidation
export function validationCoverage(validations,build,scope,repairSource=''){
 const related=validations.filter(v=>buildId(v)===build)
 const runs=related.filter(actual).sort((a,b)=>(Number(a.result_sequence)||0)-(Number(b.result_sequence)||0))
 const byId=new Map(validations.map(row=>[row.id,row]))
 const pending=[],pendingPlans=new Set(),effective=new Set(),latestByVersion=[]
 const source=byId.get(repairSource)
 for(const id of scope){
  // A passing normal case cannot supersede a still failing exceptional case.
  const latest=new Map(),firstFailures=new Map()
  for(const run of runs)if(refs(run).includes(id)){
   latest.set(run.sample_id||'',run)
   if(run.sample_id&&result(run)!=='通过'&&!firstFailures.has(run.sample_id))firstFailures.set(run.sample_id,run)
  }
  const samples=[...latest.values()]
  for(const sample of samples){
   effective.add(sample)
   const failed=firstFailures.get(sample.sample_id)
   if(failed&&result(sample)==='通过'){
    const comparison=compareRetest(failed,sample)
    if(!comparison.comparable)pending.push('样本 '+sample.sample_id+' 与同版首次失败的'+comparison.reason)
   }
   if(sample.source_validation_id){
    const parent=byId.get(sample.source_validation_id)
    const diff=parent?compareRetest(parent,sample):sample.comparison
    if(diff&&!diff.comparable)pending.push(diff.reason)
   }
  }
  // Coverage of the requirement alone cannot retire a different numbered
  // sample's plan. Keep its identity so both the guide and archive can return
  // to the plan, instead of asking the user to recheck a passing sample.
  for(const plan of related){
   if(plan.purpose!=='plan'||!plan.sample_id||!refs(plan).includes(id))continue
   const run=latest.get(plan.sample_id)
   if(run&&['sample_input','expected_output','source_validation_id'].every(key=>!plan[key]||plan[key]===run[key]))continue
   pendingPlans.add(plan)
   pending.push('样本 '+plan.sample_id+' 还没有与原计划匹配的实测记录')
  }
  if(source?.sample_id&&refs(source).includes(id)&&!samples.some(v=>v.source_validation_id===source.id&&compareRetest(source,v).comparable))
   pending.push('修复后尚缺原样本 '+source.sample_id+' 的同条件复测')
  latestByVersion.push(samples.find(row=>result(row)!=='通过')||samples.at(-1))
 }
 const covered=latestByVersion.filter(Boolean).length,statuses=latestByVersion.filter(Boolean).map(result)
 const conditions=new Set([...effective].map(v=>JSON.stringify([v.environment,v.dataVersion||v.data_version,v.configVersion||v.config_version])))
 return {related,runs,latestByVersion,effective:[...effective],pending:[...new Set(pending)],pendingPlans,covered,statuses,conditions,full_pass:scope.length>0&&covered===scope.length&&!pending.length&&statuses.every(v=>v==='通过')&&conditions.size===1}
}
export function deriveProjectProgress(project){
 const sources=new Map((project.validations||[]).map(row=>[row.id,row]))
 const validations=(project.validations||[]).map(row=>row.source_validation_id?{...row,comparison:compareRetest(sources.get(row.source_validation_id),row)}:row)
 project.validations=validations
 const deliveries=project.deliveries||[],tasks=project.tasks||[]
 const handover=row=>'交接'+row.status+(row.acceptance==='未通过'?'，验收未通过':'')
 project.builds=(project.builds||[]).map(build=>{
  const scope=refs(build),{related,runs,latestByVersion,covered,statuses,conditions,pending,full_pass}=validationCoverage(validations,build.id,scope,build.source_validation_id)
  let current_status=related.length?'已有检查安排，结果待记录':'尚无检查记录'
  if(runs.length){current_status=covered===scope.length&&scope.length&&statuses.every(v=>v==='通过')?(conditions.size===1?'实际验证通过':'不同条件分别通过，整体结果待核对'):statuses.some(v=>['未通过','受阻'].includes(v))?'实际验证有缺口，待修复':statuses.some(v=>v==='部分通过')?'实际验证部分通过':covered<scope.length?'部分范围已检查，尚未覆盖全部范围':'实际验证结果待核对'}
  if(pending.length&&runs.length)current_status='实际验证有缺口，'+pending[0]
  const delivery=deliveries.filter(d=>buildId(d)===build.id).at(-1)
  const summary=current_status+(delivery?'；'+handover(delivery):'')
  return {...build,recorded_status:build.status||'',current_status,current_summary:summary,validation_summary:{actual_runs:runs.length,planned:related.filter(v=>!actual(v)).length,covered,total:scope.length,latest_validation_id:(latestByVersion.find(row=>row&&result(row)!=='通过')||runs.at(-1))?.id||null,full_pass,...(pending.length?{pending}:{})}}
 })
 project.iterations=(project.iterations||[]).map(round=>{const builds=project.builds.filter(b=>b.iteration_id===round.id),latest=builds.at(-1);return {...round,recorded_status:round.status||'',current_status:latest?'已有'+builds.length+'份实现；'+latest.current_status:'本轮已安排，尚无实现',current_summary:latest?latest.current_summary:'本轮已安排，尚无实现'}})
 const completed=[],blockers=[];const allBuilds=project.builds||[],latest=allBuilds.at(-1),lastDelivery=deliveries.at(-1)
 if((project.requirements||[]).length)completed.push('已登记'+project.requirements.length+'项需求')
 if(allBuilds.length)completed.push('已登记'+allBuilds.length+'份实现')
 const passed=validations.filter(v=>actual(v)&&result(v)==='通过');if(passed.length)completed.push('已有'+passed.length+'次实际通过记录')
 const done=tasks.filter(t=>t.status==='已完成');if(done.length)completed.push(done.length+'项行动已有完成依据')
 const open=tasks.filter(t=>!['已完成','取消'].includes(t.status));for(const t of open.filter(t=>['受阻','等待他人','等待实现'].includes(t.status)).slice(0,3))blockers.push(t.title+'：'+t.status)
 if(latest&&latest.validation_summary.actual_runs&&!latest.validation_summary.full_pass)blockers.unshift(latest.current_status)
 const pending=(project.requirements||[]).flatMap(r=>(r.versions||[]).filter(v=>!['已确认','已批准','不通过','撤回','已废弃'].includes(v.confirmation?.status||v.status)));if(pending.length)blockers.push(pending.length+'个需求版本仍待核对')
 let next=lastDelivery?'核对交接材料缺项，继续这批交接':latest?.validation_summary.full_pass?'按已通过的实现准备交接':latest?'沿当前实现记录检查结果或继续修复':project.iterations?.length?'登记本轮已有实现':pending.length?'核对原需求的范围和确认依据':(project.requirements||[]).length?'选择这轮要做的范围':'说明要解决的问题或添加需求'
 if(lastDelivery?.acceptance==='未通过'){
  blockers.unshift('正式验收未通过')
  next='核对未通过的条件和重新验收所需依据'
 }
 project.progress_summary={completed,blockers,next,current:lastDelivery?handover(lastDelivery):latest?.current_summary||project.iterations?.at(-1)?.current_status||'项目范围与资料待明确'}
 const engagement=deriveEngagement(project)
 if(['调研成果','合同与方案'].includes(engagement.endpoint)||project.context?.trial_mode==='人工流程'||engagement.status!=='进行中')project.progress_summary={completed:engagement.completed,blockers:engagement.risks.filter(r=>r.severity!=='unknown').map(r=>r.summary),next:engagement.next_step,current:engagement.current}
 return project
}
