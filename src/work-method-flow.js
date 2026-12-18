import { isDesignReport, stepComparison } from './step-comparisons.js'
import { needsPermissionReview } from './permission-review.js'

// Navigation follows the agreement, not the customer or the number of projects.
// A record is evidence of work, never an assertion that the step is complete.
export const methodSteps = [
  ['调查','start','接手客户项目','客户希望哪件事发生改变？','本期约定、客户原话和最近一件真实业务。','说清受影响的人、要改善的结果，以及由谁判断。'],
  ['调查','investigate','还原现场','上一次遇到问题时，实际发生了什么？','一笔实例的起点、操作顺序和结果。','能指出时间花在哪一步，观察和猜测分开。'],
  ['判断','reason','检验判断','哪些观察可能推翻当前判断？','支持判断的原话和一条相反的样本。','若问题在相反条件下仍出现，回到现场查其他原因。'],
  ['判断','notes','整理访谈纪要','访谈让我们知道了什么？','本次访谈原话、发生日期和已有记录。','只保留变化，区分事实、意向和仍需回复的事项。'],
  ['判断','review','核对项目变化','这次要更新哪些记录？','原记录、变更原话和拟修改的内容。','逐项核对来源、原值与新值，再由本人保存。'],
  ['判断','operations','准备次日交接','明天接手的人先找谁核实什么？','最近一次变化、责任人、约定时间和未决问题。','接手人知道要等什么，以及什么回复会改变安排。'],
  ['判断','pickup','确认资料许可','谁可以确认这份资料的用途和范围？','有权人的实际回复、允许的用途、环境和排除项。','只使用已明确获准的部分。未回复时保留待确认。'],
  ['设计','design','比较处理方案','先改流程能解决问题吗？','当前做法、最小改动和需要技术介入的替代方案。','对比效果、成本与出错后果，明确试行和退出条件。'],
  ['设计','build','实现与集成','这次实现覆盖了哪一版范围？','范围版本、可运行入口、依赖和异常接手人。','能按固定版本独立复现，并知道如何退回。'],
  ['验证','verify','失败与复测','修复后，原来失败的样本表现如何？','首检输入、预期、实际输出、修复版本和复测条件。','同一条件可比且有实际结果后，再判断能否交接。'],
  ['交付','package','试点交接','试点出现异常时，谁能接手？','交接范围、验证结果、许可、回退办法和收件记录。','部署许可、实际交付、收件和验收分别核实。'],
  ['交付','deliver','回访与采用','对方能独立使用吗？','真实使用者、实际结果和仍然需要协助的环节。','用约定的指标比较前后变化，不把收件视作采用。'],
  ['交付','archive','归档与复用','哪些做法可以在其他场景验证？','结论来源、适用条件、反例和授权边界。','客户资料留在原项目，只分享经核对且获准的摘要。'],
  ['交付','follow','下轮跟进','下一轮要重新核实什么？','本轮遗留事项、复查日期和下一轮的目标。','明确谁在什么条件下跟进，保留上轮的证据和限制。']
]
// Keep the inspection question in sync with the source shown on screen.
const inspection={
  plan:['首次检查','先用哪一笔业务检查，怎样才算符合预期？','选一笔有代表性的输入，写下预期结果，再核对要用的版本和环境。','完成实际检查并保留输出后，再判断有没有偏差。','准备首次检查'],
  issue:['检查发现的问题','实际输出和预期差在哪里？','找出最早出错或受阻的环节，保留原输入和当时的版本。','明确修复点和复测条件，保留这次结果。','分析检查结果'],
  passed:['检查结果','这次通过覆盖了哪些情况？','对照约定范围，找出还没检查的异常和边界。','只按实际覆盖的样本判断，交接和验收另行核实。','核对检查范围'],
  retest:['复测准备','复测能沿用上次的样本和条件吗？','先核对原输入、预期和修复版本，实际运行后再补充输出。','两次实测的条件可比，才能判断原问题是否解决。','核对复测条件'],
  compare:['检查与复测','两次结果能直接比较吗？','先排除输入、预期和环境的变化，再检查原问题是否重现。','只根据可比的实际输出判断，条件不同就分开记录。','对照两次结果'],
  unlinked:['复测记录','能找到这次复测对应的原检查吗？','先按原样本和版本查找依据。','找到原检查并核实条件前，不能判断问题是否解决。','核实复测来源']
}
const byAction = {
  cases:'investigate', process:'investigate', value:'reason', choose:'reason', compare:'reason',
  decision:'reason', contract:'reason', outcome:'start', review:'review', prepare:'operations', changes:'review',
  follow:'follow', waiting:'operations', blocked:'reason', options:'design', scope:'design',
  implement:'build', plan:'verify', evidence:'verify', repair:'verify', retest:'verify',
  recovery:'package', readiness:'package', handover:'package', findings:'package', retained:'package',
  adoption:'deliver', reuse:'archive', conclusion:'follow'
}
const byStage = {'调查与范围':'investigate','技术策略与系统设计':'design','编写与集成':'build','验证与解除阻塞':'verify','生产部署':'package','推动采用':'deliver','沉淀复用':'archive'}
const byKind = {decision:'reason',task:'operations',version:'design',iteration:'build',build:'build',validation:'verify',deployment:'package',delivery:'package'}
const byPractice = {discovery:'investigate',adoption:'deliver',reuse:'archive',value:'reason'}
const compact=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,180):''

export function projectFlow(project,guide,nodes,caseId) {
  const focus=guide.focus||{}, context=project.context||{}, summary=project.engagement_summary||{}
  const endpoint=summary.endpoint||context.delivery_endpoint||'待明确'
  const research=endpoint==='调研成果', proposal=endpoint==='合同与方案', unknown=endpoint==='待明确'
  const manual=context.trial_mode==='人工流程'
  const folded=new Set(research||unknown?['design','build','verify']:proposal?['build','verify']:manual?['build']:[])
  const rowById=new Map(['professionals','tasks','decisions','validations','deliveries','deployments'].flatMap(k=>(project[k]||[]).map(row=>[row.id,row])))
  const outputIds=new Set((summary.outcome_reports||[]).map(row=>row.id))
  const entries=new Map(methodSteps.map(([,key])=>[key,[]]))
  for(const node of nodes){
    const row=rowById.get(node.id)||{}, practice=row.practice||{}
    let key=node.kind==='professional'?(outputIds.has(node.id)?'package':byPractice[node.practice_type]||({stakeholder:'start',scenario:'reason',solution:'design'})[node.professional_kind]||'review'):byKind[node.kind]
    if(node.kind==='decision'&&needsPermissionReview(row))key='pickup'
    if(node.kind==='task'&&row.source_validation_id)key='verify'
    if(!key)continue
    const fact=compact(practice.example||practice.pain||practice.impact||row.scope||row.actual_output||row.note||row.evidence||row.summary)
    const ref={id:node.id,kind:node.kind,title:compact(node.title),status:node.kind==='validation'&&!node.actual_run?'未实测':node.status,
      version:node.version,revision:node.record_revision,result_sequence:node.result_sequence||0,owner:compact(row.owner||row.decider),date:row.follow_up_on||'',fact}
    entries.get(key).push(ref)
    if(node.kind==='professional'&&node.practice_type==='discovery')entries.get('notes').push(ref)
    if(key!=='design'&&node.kind==='professional'&&isDesignReport(row))entries.get('design').push(ref)
    if(manual&&['adoption','value'].includes(node.practice_type))entries.get('verify').push(ref)
    if(row.follow_up_on||manual&&node.practice_type==='value')entries.get('follow').push(ref)
  }
  const focused=!caseId||nodes.some(node=>node.id===focus.record_id)
  let current=byAction[focus.action_id]||byStage[focus.stage||guide.stage]||'start'
  if(entries.get('pickup').some(r=>r.id===focus.record_id))current='pickup'
  if(manual&&focus.stage==='验证与解除阻塞')current='verify'
  if(!focused)current=nodes.some(n=>n.kind==='validation')?'verify':nodes.some(n=>n.professional_kind==='scenario')?'reason':'investigate'
  if(unknown&&!focus.record_id)current='start'
  const goal=summary.goal||context.engagement_goal||context.goal||''
  const target=nodes.find(n=>n.id===focus.record_id)
  if(target&&focused&&!entries.get(current).some(ref=>ref.id===target.id)){
    const related=[...entries.values()].flat().find(ref=>ref.id===target.id)
    if(related)entries.get(current).push(related)
  }
  const steps=methodSteps.map(([group,key,label,question,source,condition])=>{
    if(key==='package'&&(research||proposal)){
      label=research?'交回调研成果':'交回合同与方案'
      question=research?'哪些发现已有来源，哪些仍需核实？':'哪些范围已有明确回复，哪些仍在商议？'
      source=research?'有出处的发现、限制、未决问题和交回对象。':'方案版本、范围、责任、条件和交回对象。'
      condition='核实实际交回记录。内部草稿不能代替对方签认。'
    }
    if(key==='operations')for(const item of entries.get('pickup'))if(!entries.get(key).includes(item))entries.get(key).push(item)
    if(manual&&key==='verify'){
      question='换了流程后，同类业务的结果有改善吗？'
      source='改动前后的同类实例、处理时间和异常结果。'
      condition='确认样本可以比较，再以观察到的变化决定是否推广。'
    }
    const refs=entries.get(key).sort((a,b)=>Number(b.id===focus.record_id)-Number(a.id===focus.record_id)||b.result_sequence-a.result_sequence||b.revision-a.revision)
    if(key==='reason'&&refs[0]?.kind==='decision'){
      question='这项决定能支持我们做到哪一步？'
      source='决定人的原话、答复范围和附加条件。'
      condition='只在明确答复的范围内安排下一步。'
    }
    const step={key,group,label,question,source,condition,refs,folded:folded.has(key)&&key!==current&&!refs.length}
    const comparison=stepComparison(project,step)
    if(key==='verify'&&!manual){
      const [output,prompt,hint,after,discuss]=inspection[comparison?.phase||'plan']
      Object.assign(step,{output,question:prompt,hint,condition:after,discuss})
    }
    return comparison?{...step,comparison}:step
  })
  return {current,steps,endpoint,goal,focused,read_only:!!guide.read_only}
}
