import {requireValue} from './store.js'
import {calculateCost,assessScenarios,costCalculationSchema,scenarioAssessmentSchema} from './professional-calculations.js'
import {odMarkdown} from './document-format.js'
import {practiceSchema,preparePractice} from './practice-records.js'

export const professionalKinds={professional_report:'report',professional_stakeholder:'stakeholder',professional_scenario:'scenario',professional_estimate:'estimate'}
export const professionalFields=Object.fromEntries(Object.keys(professionalKinds).map(kind=>[kind,['id','title','summary','body','source_refs',...kind==='professional_report'?['report_type','practice']:kind==='professional_stakeholder'?['stakeholder']:['calculation']]]))
const string={type:'string'}
export const professionalProperties={
 practice:practiceSchema,
 body:{type:'string',maxLength:80000,description:'报告 Markdown 正文；以当前项目记录与明确选定资料为依据，未知项单独说明。'},
 report_type:{type:'string',maxLength:100,description:'调研成果填「调研报告」，合同与方案填「交付方案」。本期交回用途与 practice 互斥，正文写入 body，来源放入 source_refs。工作记录如「现场调研」可省略用途。'},
 source_refs:{type:'array',maxItems:100,description:'引用本项目已查到的record_id，或当前会话获准资料source_id；不接受路径、权限或自报摘要值。',items:{oneOf:[{type:'object',properties:{record_id:string},required:['record_id'],additionalProperties:false},{type:'object',properties:{source_id:string},required:['source_id'],additionalProperties:false}]}},
 stakeholder:{type:'object',properties:Object.fromEntries(['name','organization','role','responsibility','contact','decision_scope','authority_note','next_action'].map(key=>[key,string]).concat([['influence',{type:'string',enum:['high','medium','low','unknown']}]])),required:['name'],additionalProperties:false,description:'关键人台账；职务不证明决策权，权限默认待核实，不能由候选改为已核实。'},
 calculation:{oneOf:[costCalculationSchema,scenarioAssessmentSchema],description:'成本或场景计算的原始输入，结构与fde_project_analyze的input相同；保存时服务端重新计算，不传result或自报总数。'},
}
export function analyzeProfessional(action,input){
 requireValue(action==='cost'||action==='scenario','请选择成本测算或场景评估')
 return {action,result:action==='cost'?calculateCost(input):assessScenarios(input),saved:false,notice:'仅按本次输入试算；未写项目记录。缺项与假设需要核对，测算不构成报价承诺或项目决定。'}
}
export function authorizeProfessionalChanges(assistant,scope,binding,changes){
 const professional=changes.filter(change=>Object.hasOwn(professionalKinds,change.kind));if(!professional.length)return
 const sources=new Set(assistant.sourceList(scope,binding).map(source=>source.id))
 for(const change of professional){
  requireValue(change.data.source_refs===undefined||Array.isArray(change.data.source_refs),'专业成果来源格式不正确')
  for(const ref of change.data.source_refs||[]){
   requireValue(ref&&typeof ref==='object'&&!Array.isArray(ref)&&Object.keys(ref).length===1,'来源只能为当前项目记录或当前会话选定资料')
   if(Object.hasOwn(ref,'source_id'))requireValue(typeof ref.source_id==='string'&&sources.has(ref.source_id),'该成果引用资料未获当前会话授权或已撤销',403)
   else requireValue(typeof ref.record_id==='string','来源只能为当前项目记录或当前会话选定资料',403)
  }
 }
}
export function professionalPreview(changes,kind,prior){
 const data={...prior,...changes,body:changes.body??prior?.content_body??'',stakeholder:changes.stakeholder?{...prior?.stakeholder,...changes.stakeholder}:prior?.stakeholder};
 const result=kind==='professional_estimate'?calculateCost(data.calculation):kind==='professional_scenario'?assessScenarios(data.calculation):undefined
 const practice=preparePractice(professionalKinds[kind],changes,prior)
 const body=[practice?.practice_markdown,data.body].filter(Boolean).join('\n\n')
 return {...practice,...body?{body,body_html:odMarkdown(body)}:{},...data.stakeholder?{stakeholder:{...Object.fromEntries(['name','organization','role','responsibility','influence','contact','decision_scope','authority_note','next_action'].filter(key=>data.stakeholder[key]!==undefined).map(key=>[key,data.stakeholder[key]])),authority_status:'待核实'}}:{},...result?{calculation_input:data.calculation,calculation_result:result}:{}}
}

export const professionalAnalysisInput={oneOf:[costCalculationSchema,scenarioAssessmentSchema]}
