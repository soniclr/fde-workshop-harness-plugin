import {projectFlow} from './work-method-flow.js'
// A view of saved evidence, never a completion score. The overview intentionally
// keeps independent records separate. A case follows only the selected edition.
const questions = [
  ['investigate','调查','谁在什么环节受阻？请还原最近一次真实经历，分清观察和推测。'],
  ['judge','判断','问题的影响有多大？哪条反例会改变优先级，谁有权作决定？'],
  ['design','设计','比较流程改动和技术方案，哪些范围暂不做，出错由谁接手？'],
  ['verify','验证','用同一版本和条件对照预期与实际输出。失败后如何复测？'],
  ['deliver','交付','对方拿到了什么，能否独立使用？交接、验收和实际成效分别有什么依据？']
]
const methodByStage = new Map([
  ['调查与范围','investigate'],['技术策略与系统设计','design'],['编写与集成','design'],
  ['验证与解除阻塞','verify'],['生产部署','deliver'],['推动采用','deliver'],['沉淀复用','deliver']
])
function recommended(focus,stage,business){
  if(['compare','decision','contract','outcome','review'].includes(focus.action_id))return 'judge'
  if(business&&['findings','handover','retained','conclusion'].includes(focus.action_id))return 'deliver'
  return methodByStage.get(focus.stage||stage)||'investigate'
}
const brief = text=>typeof text==='string'?text.replace(/\s+/g,' ').trim().slice(0,100):''
function scene(practice={}){
  return [practice.user,practice.pain||practice.example,practice.impact].map(brief).filter(Boolean).join(' · ')
}
function category(row,outputs,business){
  if(row.kind==='professional'){
    if(outputs.has(row.id))return 'deliver'
    if(row.practice_type==='discovery')return 'investigate'
    if(row.practice_type==='adoption'||row.practice_type==='reuse')return 'deliver'
    if(row.professional_kind==='stakeholder')return 'investigate'
    return 'judge'
  }
  if(row.kind==='task'||row.kind==='decision')return 'judge'
  if(!business){
    if(['version','iteration','build'].includes(row.kind))return 'design'
    if(row.kind==='validation')return 'verify'
    if(['deployment','delivery'].includes(row.kind))return 'deliver'
  }
}
function recordLabel(item,outputs){
  if(item.kind==='validation')return item.actual_run?'实测 · '+item.status:item.status==='样例'?'样例':'未实测'
  if(outputs.has(item.id)&&!outputs.get(item.id).sourced)return '来源待补'
  if(item.kind==='professional')return item.status
  const label={task:'行动',decision:'决定',version:'范围',build:'实现',iteration:'迭代',deployment:'部署',delivery:'交接'}[item.kind]
  return label+' · '+item.status
}
export function projectJourney(project,guide,{records,chains}){
  const summary=project.engagement_summary||{},endpoint=summary.endpoint||project.context?.delivery_endpoint
  const business=['调研成果','合同与方案'].includes(endpoint)
  const period=Number(project.period_start_revision??summary.period_start_revision)||0
  const outputs=new Map((summary.outcome_reports||[]).map(item=>[item.id,item]))
  const artifacts=new Map((project.professionals||[]).map(row=>[row.id,row]))
  const current=row=>row.current!==false&&row.record_revision>=period
  const steps=questions.filter(([key])=>!business||!['design','verify'].includes(key)).map(([key,label,question])=>{
    if(business&&key==='deliver')question='本期只核对'+endpoint+'的来源、结论、交回情况和未决项。谁还需要回复？'
    const start='从「'+label+'」接着看。'
    const end=question+(guide.read_only?'只读回顾，列出已有依据和遗留事项，不提出变更。':'先说已有事实、判断依据和一条仍需核实的信息。一次只问一个问题，允许点选、自填或暂不清楚。不要重复登记或代替本人确认。')
    return {key,label,question,
      request:start+'按业务问题分开核对本期记录，不能把不同案例拼成同一个结果。'+end,
      case_request:start+'围绕所选这版成果和明确关联的记录，标出证据缺口。'+end}
  })
  const focus=guide.focus||{},suggested=recommended(focus,guide.stage,business)
  const active=guide.read_only?'':steps.some(step=>step.key===suggested)?suggested:'judge'
  function route(nodes,root){
    const byStep=new Map(steps.map(step=>[step.key,[]]))
    for(const row of nodes)if(current(row))byStep.get(category(row,outputs,business))?.push(row)
    const sections=steps.map(({key})=>{
      // Within checks, use the time of the actual result. A previously
      // arranged test can be run after a more recently created test.
      const rows=byStep.get(key).sort((a,b)=>(b.result_sequence||0)-(a.result_sequence||0)||b.record_revision-a.record_revision)
      const primary=rows.findIndex(row=>row.id===focus.record_id)
      if(primary>0)rows.unshift(...rows.splice(primary,1))
      const latest=rows[0]
      const mixed=key==='verify'&&new Set(rows.map(row=>recordLabel(row,outputs))).size>1
      const label=mixed?'多项结果待比对':latest?recordLabel(latest,outputs):root?'未关联':'暂无记录'
      const refs=rows.slice(0,2).map(row=>({kind:row.kind,id:row.id,
        title:brief(row.title)+(row.kind==='professional'?' · v'+row.version:''),status:recordLabel(row,outputs)}))
      return {key,count:rows.length,label,refs}
    })
    const item=root&&artifacts.get(root.id)
    const flow=projectFlow(project,guide,nodes.filter(current),root?.id)
    return root?{id:root.id,title:root.title+' · v'+root.version,scene:scene(item?.practice),sections,flow}:{sections,flow}
  }
  const cases=chains.filter(({root})=>current(root)&&(root.practice_type==='discovery'||root.professional_kind==='scenario'))
    .map(({root,nodes,sources})=>{
      const inputs=sources.filter(item=>item.practice_type==='discovery'&&!nodes.some(row=>row.id===item.id))
      return route([...nodes,...inputs],root)
    }).reverse()
  return {period,steps,active,overview:route(records),cases}
}
