// These are draft report contents. A filled field or a computed difference
// never changes a project stage, grants publication or certifies an outcome.
import {requireValue} from './store.js'

const titles={discovery:'现场调研',value:'业务价值验证',adoption:'客户采用',reuse:'沉淀复用'}
const common={evidence:'事实依据与来源',next_action:'下一步',owner:'跟进人',follow_up:'下次核对时间'}
const fields={
  discovery:{user:'实际使用者',example:'最近一次真实案例',workflow:'现有业务流程',pain:'遇到的困难',impact:'业务影响',interview:'访谈提纲'},
  value:{metric:'业务指标',unit:'单位',baseline:'改造前',baseline_window:'改造前观察期',after:'改造后',after_window:'改造后观察期',basis:'样本与统计口径',comparable:'前后口径是否一致',direction:'预期方向',cohort:'观察人群与班次',baseline_count:'改造前样本数',after_count:'改造后样本数',baseline_errors:'改造前错误数',after_errors:'改造后错误数',baseline_build:'基线版本',after_build:'试点版本'},
  adoption:{users:'试点使用者',scenario:'实际使用场景',independent:'能否独立完成',feedback:'实际反馈',barrier:'采用障碍',fallback:'异常处理与接手人',observed:'本次办理情况',observed_on:'观察日期',build:'观察版本'},
  reuse:{category:'分类',asset:'可复用内容',boundary:'适用范围与限制',recheck:'复验条件',trial:'本次复验情况',origin:'复用库来源版本标识'},
}
const labels=Object.assign({},common,...Object.values(fields))
const options={
  direction:{higher:'越高越好',lower:'越低越好'},
  observed:{independent:'独立办理',assisted:'求助后办理',abandoned:'放弃',exception:'异常转接',demo:'仅演示'},
  independent:{yes:'能独立完成',no:'仍需协助',unknown:'待核实'},
  category:{行业知识:'行业知识',解决方案:'解决方案',通用组件:'通用组件',工作方法:'工作方法'},
}
const lengths={metric:200,unit:80,baseline_window:500,after_window:500,owner:200,follow_up:500,origin:100}
const counts=['baseline_count','after_count','baseline_errors','after_errors']
const numberKeys=['baseline','after',...counts]
const decimal=/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/

function property(key){
  const description=labels[key]
  if(counts.includes(key))return {description,anyOf:[{type:'integer',minimum:0},{type:'null'}]}
  if(numberKeys.includes(key))return {description,anyOf:[{type:'number'},{type:'string',pattern:decimal.source,maxLength:32},{type:'null'}]}
  if(key==='comparable')return {description:'同样本定义、同单位、同口径经核实时才填 true，未知时省略',type:'boolean'}
  if(options[key])return {description,type:'string',enum:Object.keys(options[key])}
  return {description,type:'string',maxLength:lengths[key]||4000}
}

export const practiceSchema={
  type:'object',additionalProperties:false,
  description:'仅在 professional_report 整理工作方法记录时使用。调研报告、交付方案等本期交回用途须省略整个 practice。新建工作记录须填 type，仅写对应字段和已知事实。修订沿原版 id，只补变化。未知数值用 null，差额和相对变化由服务端计算。origin 仅限新建 reuse 时使用本空间复用库中另一个项目的版本 ID。'+
    Object.entries(fields).map(([key,group])=>key+'（'+titles[key]+'）可用 '+Object.keys(group).join('、')).join('。')+'。通用字段为 '+Object.keys(common).join('、')+'。',
  properties:{type:{type:'string',enum:Object.keys(fields)},...Object.fromEntries(Object.keys(labels).map(key=>[key,property(key)]))},
}

function normalizeField(key,value){
  const spec=practiceSchema.properties[key]
  if(numberKeys.includes(key)){
    if(value===null)return null
    if(typeof value==='string'&&value.length<=32&&decimal.test(value))value=Number(value)
    requireValue(Number.isFinite(value)&&Math.abs(value)<=Number.MAX_SAFE_INTEGER,labels[key]+'需要有效数字，未知时请留为 null')
    if(counts.includes(key))requireValue(Number.isSafeInteger(value)&&value>=0,labels[key]+'应为非负整数')
    return value
  }
  if(key==='comparable'){
    requireValue(typeof value==='boolean','前后口径是否一致请填布尔值，未知时请省略')
    return value
  }
  requireValue(typeof value==='string'&&!value.includes('\0'),labels[key]+'应为文字')
  const trimmed=value.trim()
  if(spec.enum)requireValue(spec.enum.includes(trimmed),labels[key]+'选项无效')
  else requireValue(trimmed.length<=spec.maxLength,labels[key]+'过长')
  return trimmed
}

function known(value){
  if(typeof value==='number')return true
  if(typeof value==='boolean')return value
  return !!value&&!/^(?:待(?:明确|核实|补充|确认|核对|定|填写)|不详|未知|未提供|未确定|未填写|unknown|null|n\/a|[-—?？]+)$/i.test(value)
}

export function reusablePractice(practice){
  return practice?.type==='reuse'&&['category','asset','boundary','recheck'].every(key=>known(practice[key]))
}

function describe(practice){
  const {type}=practice
  const optional=['direction','interview','origin','observed','observed_on','build','cohort','baseline_build','after_build',...counts]
  const required=[...Object.keys(fields[type]).filter(key=>!optional.includes(key)),'evidence']
  const missing=required.filter(key=>!known(practice[key])).map(key=>labels[key])
  const concise=value=>String(value).replace(/\s+/g,' ').slice(0,160)
  if(type==='value'){
    const {metric,unit,baseline,after}=practice
    const label=known(metric)?concise(metric):'业务指标'
    // Older reviewed batches sometimes have an explicit shared count in the
    // sampling rule. Only recognise "各抽 20 笔", never dates or durations.
    const shared=practice.basis?.match(/各(?:抽样?|取样?|观察|记录)?\s*(\d+|十)\s*(?:笔|条|次|人|单|份|个样本)/)?.[1]
    const both=shared==='十'?10:Number(shared)
    const errorRates={}
    for(const side of ['baseline','after']){
      const n=Object.hasOwn(practice,side+'_count')?practice[side+'_count']:both
      const errors=practice[side+'_errors']
      if(!(n>1))missing.push(labels[side+'_count']+'（至少两条可比观察）')
      if(errors!=null&&n>0){
        requireValue(errors<=n,labels[side+'_errors']+'不能超过本组样本数')
        errorRates[side]=errors+'/'+n+'（'+Number((100*errors/n).toPrecision(5))+'%）'
      }
    }
    if(known(practice.baseline_build)!==known(practice.after_build))missing.push('前后版本需成对核对')
    if(missing.length)return {missing,delta:null,change_pct:null,summary:label+'暂不作前后比较'}
    const delta=Number((after-baseline).toPrecision(12))
    const change_pct=baseline>0?Number((delta/baseline*100).toPrecision(6)):null
    requireValue(change_pct===null||Number.isFinite(change_pct),'请先换算指标单位再比较')
    const relative=change_pct===null?'基线为零或负值，仅展示差额':'相对变化 '+change_pct+'%'
    const deltaUnit=/^(?:%|％|百分比)$/.test(unit)?'个百分点':concise(unit)
    return {missing,delta,change_pct,error_rates:errorRates,summary:label+'从 '+baseline+' 到 '+after+' '+concise(unit)+'，差额 '+delta+' '+deltaUnit+'，'+relative}
  }
  const main={discovery:['example','pain','workflow','interview'],adoption:['scenario','feedback','barrier','users'],reuse:['asset','boundary','recheck']}[type]
  const key=main.find(key=>known(practice[key]))
  const summary=key?labels[key]+' · '+concise(practice[key]):titles[type]+'待补充'
  return {missing,summary}
}

function shown(key,value){
  if(key==='comparable')return value?'已按相同口径观察':'口径不同，暂不可比'
  if(options[key])return options[key][value]
  return String(value)
}

function literal(value){
  return value.replace(/[\\`*_\[\]#!<>|~]/g,'\\$&').replace(/\r\n?/g,'\n')
}

function markdown(practice,result){
  const {type}=practice
  const lines=['## '+titles[type]]
  if(type==='value'){
    lines.push(literal(result.summary))
    if(result.error_rates?.baseline&&result.error_rates?.after)lines.push('错误数 / 总样本数，改造前 '+result.error_rates.baseline+'，改造后 '+result.error_rates.after+'。')
    if(result.delta!==null)lines.push('差额按改造后减去改造前计算。基线为正时，相对变化为差额除以基线再乘 100%。数值变化的原因与实际业务收益仍需核对。')
  }
  for(const key of [...Object.keys(fields[type]),...Object.keys(common)]){
    if(practice[key]==null||practice[key]==='')continue
    // Keep supplied field text literal, including multiline interviews.
    const value=literal(shown(key,practice[key]))
    lines.push('**'+labels[key]+'**\n'+value)
  }
  if(result.missing.length)lines.push('**仍待核对**\n'+result.missing.join('、'))
  return lines.join('\n\n')
}

// Preview and commit use the same merge, validation and arithmetic. Never
// accept computed fields or replace an earlier record's type or provenance.
export function preparePractice(kind,changes,prior){
  if(!Object.hasOwn(changes,'practice')&&!prior?.practice)return null
  requireValue(kind==='report'&&!changes.period_snapshot,'工作方法仅适用于独立的业务报告')
  const patch=Object.hasOwn(changes,'practice')?changes.practice:{}
  requireValue(patch&&typeof patch==='object'&&!Array.isArray(patch),'工作方法格式无效')
  const type=Object.hasOwn(patch,'type')?patch.type:prior?.practice?.type
  requireValue(typeof type==='string'&&Object.hasOwn(fields,type),'请明确工作方法类型')
  requireValue(!prior||prior.practice?.type===type,'修订不能更换工作方法或改写普通报告')
  const practice={...prior?.practice,type}
  for(const [key,value] of Object.entries(patch)){
    if(key==='type')continue
    requireValue(Object.hasOwn(fields[type],key)||Object.hasOwn(common,key),titles[type]+'不支持字段 '+key)
    practice[key]=normalizeField(key,value)
  }
  if(Object.hasOwn(practice,'origin')){
    requireValue(practice.origin&&(!prior||prior.practice.origin===practice.origin),'复用来源须在新建时明确，修订时不能修改或补填')
  }
  if(type==='adoption'&&practice.observed){
    requireValue(practice.independent!=='yes'||practice.observed==='independent','演示、求助、放弃和异常转接不能记为独立办理')
    requireValue(practice.observed!=='independent'||practice.independent!=='no','请核对实际观察和独立办理情况')
  }
  const practice_result=describe(practice)
  return {practice,practice_result,practice_markdown:markdown(practice,practice_result)}
}
