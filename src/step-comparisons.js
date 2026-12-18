import {compareRetest, isActualValidation, validationResult} from './validation-state.js'

// Values are display data. Keep record IDs only on traceable column headers.
const text=value=>typeof value==='string'?value.trim():Number.isFinite(value)?String(value):''
const excerpt=(value,limit=180)=>text(value).length>limit?text(value).slice(0,limit-1)+'…':text(value)
const join=values=>values.map(text).filter(Boolean).join(' · ')
const row=(label,...values)=>({label,values:values.map(v=>excerpt(v))})
const column=(label,record)=>({label,refId:record.id})

// Reports have no structured alternative fields. Split only explicitly
// labelled lines from one version, never infer a choice from ordinary prose.
function alternatives(body){
  const fields=new Map()
  for(const line of text(body).split(/\r?\n/)){
    const match=line.match(/^\s*(?:[-*] )?(流程调整|技术方案)(成本|风险|回退)?[：:]\s*(.+)$/)
    if(!match)continue
    const key=match[1]+(match[2]||'')
    if(fields.has(key))return null
    fields.set(key,match[3].trim())
  }
  return fields.get('流程调整')&&fields.get('技术方案')?fields:null
}

export function isDesignReport(record){
  if(record?.kind!=='report'||record.practice||record.period_snapshot)return false
  const purpose=text(record.report_type)
  if(purpose)return /^(?:方案|处理方案|流程调整|技术方案|实施方案|交付方案|解决方案|项目方案|方案对比|方案比选|方案比较|方案取舍|方案报告)$/.test(purpose)
  return /(?:处理方案|技术方案|实施方案|交付方案|解决方案|方案对比|方案比选|方案比较|方案取舍)$/.test(text(record.title))||!!alternatives(record.body)
}

function design(records){
  const first=records.find(isDesignReport)
  if(!first)return null
  const fields=alternatives(first.body)
  if(fields){
    const labels=['流程调整','技术方案']
    return {title:first.title||'处理方案',columns:labels.map(label=>column(label,first)),rows:[
      row('做法',...labels.map(label=>fields.get(label))),
      row('成本',...labels.map(label=>fields.get(label+'成本'))),
      row('风险与回退',...labels.map(label=>join([fields.get(label+'风险'),fields.get(label+'回退')])))
    ]}
  }
  // Separate reports can describe different problems. Pair only versions
  // explicitly citing the same underlying business record.
  const sources=new Map((first.source_refs||[]).filter(s=>s.record_id).map(s=>[s.record_id,s.record_revision]))
  const other=records.find(r=>r.id!==first.id&&isDesignReport(r)&&(!first.family_id||first.family_id!==r.family_id)
    &&r.source_refs?.some(s=>sources.has(s.record_id)&&sources.get(s.record_id)===s.record_revision))
  // Some older references fall back to a UUID for a missing source name.
  const sourceName=s=>s.name===s.record_id||s.name===s.source_id?'':s.name
  const list=other?[first,other]:[first]
  return {title:other?'同一来源的方案':'已记录的方案',
    columns:list.map(r=>column(join([r.title||'方案',r.version&&'第 '+r.version+' 版']),r)),rows:[
      row('方案内容',...list.map(r=>r.summary||r.body)),
      row('来源',...list.map(r=>join((r.source_refs||[]).map(sourceName)))),
      row('核对情况',...list.map(r=>r.review?.record_id===r.id&&r.review.version===r.version?'本人已核对':'待核对'))
    ]}
}

function checks(records){
  const first=records[0]
  if(!first)return null
  const prior=first.source_validation_id&&records.find(r=>r.id!==first.id&&r.id===first.source_validation_id)
  const next=!first.source_validation_id&&records.find(r=>r.source_validation_id===first.id)
  const list=prior?[prior,first]:next?[first,next]:[first]
  const labels=list.length===2?[list[0].source_validation_id?'上次复测':'首检','复测']:[first.source_validation_id?'复测':'检查']
  const status=r=>isActualValidation(r)?validationResult(r):r.purpose==='sample'||r.status==='样例'?'样例，未运行':'未实测'
  const conditions=r=>[r.environment,r.dataVersion||r.data_version,r.configVersion||r.config_version]
  const comparison=list.length===2&&compareRetest(...list)
  const note=comparison?.comparable&&list.some(r=>conditions(r).some(v=>!text(v)))?'检查条件缺失，暂不能比较。'
    :comparison?comparison.reason:first.source_validation_id?'当前问题下没有对应的原检查，无法对照。':''
  const latest=list.at(-1)
  const phase=latest.source_validation_id&&!prior&&!next?'unlinked'
    :!isActualValidation(latest)?(list.length===2?'retest':'plan')
    :list.length===2?'compare':validationResult(latest)==='通过'?'passed':'issue'
  return {phase,title:list.length===2?'检查与复测':'检查记录',
    columns:list.map((r,i)=>column(join([labels[i],status(r)]),r)),
    rows:[
      row('输入与预期',...list.map(r=>join([excerpt(r.sample_input,80),r.expected_output&&'预期 '+r.expected_output]))),
      row('实测输出',...list.map(r=>isActualValidation(r)?r.actual_output:'')),
      row('检查条件',...list.map(r=>join(conditions(r).map((v,i)=>v&&['环境 ','资料 ','配置 '][i]+v))))
    ],note}
}

function manual(records){
  const record=records.find(r=>['adoption','value'].includes(r.practice?.type))
  if(!record)return null
  const p=record.practice
  if(p.type==='value'){
    const measured=p.comparable===true&&Number.isFinite(record.practice_result?.delta)
    return {title:'人工试行前后',columns:['试行前','试行后'].map(label=>column(label,record)),rows:[
      row(join([p.metric||'指标',p.unit]),p.baseline,p.after),
      row('观察期',p.baseline_window,p.after_window),
      row('样本数',p.baseline_count,p.after_count)
    ],note:measured?record.practice_result.summary:'观察依据或统计口径还需核对，暂不能比较。'}
  }
  const observed={independent:'独立办理',assisted:'求助后办理',abandoned:'放弃',exception:'异常转接',demo:'仅演示'}
  return {title:'人工试行观察',columns:[column(observed[p.observed]||'待核实',record)],rows:[
    row('使用者与场景',join([p.users,p.scenario])),row('实际反馈',join([p.feedback,p.barrier])),row('异常接手',p.fallback)
  ],note:p.observed==='demo'?'演示不能证明使用者能独立办理。':''}
}

export function stepComparison(project,step){
  if(!['design','verify'].includes(step?.key)||!step.refs?.length)return null
  const period=project.period_start_revision??project.engagement_summary?.period_start_revision??0
  const projectId=project.id||project.project_id||project.active_project?.id
  const trial=project.context?.trial_mode==='人工流程'
  const validations=step.key==='verify'&&!trial
  const kind=validations?'validation':'professional'
  const byId=new Map(((validations?project.validations:project.professionals)||[]).map(r=>[r.id,r]))
  const records=[]
  for(const ref of step.refs){
    const r=ref.kind===kind&&byId.get(ref.id)
    if(!r?.id||r.current===false||r.project_id&&projectId&&r.project_id!==projectId)continue
    if((r.record_revision??ref.revision??0)<period||r.mode&&project.mode&&r.mode!==project.mode)continue
    records.push(r)
  }
  return step.key==='design'?design(records):trial?manual(records):checks(records)
}
