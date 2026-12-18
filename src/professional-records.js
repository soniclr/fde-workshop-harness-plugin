import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { WorkshopError, requireValue, text, noLinks } from './store.js'
import { component } from './outputs.js'
import { odEscape, odMarkdown } from './document-format.js'
import { calculateCost, assessScenarios } from './professional-calculations.js'
import {assertTrustedPeriodSnapshot} from './period-review.js'
import {preparePractice} from './practice-records.js'
import {isEndpointPurpose} from './engagement.js'
import {resolveReuseOrigin} from './reuse-library.js'

export const PROFESSIONAL_KINDS = ['report','stakeholder','scenario','estimate']
const LABELS={report:'业务报告',stakeholder:'关键人台账',scenario:'场景评估',estimate:'成本与报价'}
const PAYLOAD_FIELDS=new Set(['kind','id','title','summary','body','report_type','stakeholder','calculation','source_refs','write_document','period_snapshot','practice'])
const STAKEHOLDER_FIELDS=['name','organization','role','responsibility','influence','contact','decision_scope','authority_note','next_action']
const COLUMN_NAMES=['project_id','id','family_id','kind','version','data','created_at']
function table(db,name){return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name)}
function object(value,label){requireValue(value&&typeof value==='object'&&!Array.isArray(value),label+' 必须是对象');return value}
function strictKeys(value,allowed,label){object(value,label);for(const key of Object.keys(value))requireValue(allowed.has(key),label+' 包含不支持的字段：'+key)}
function singleLine(value,key,required=false,max=500){const out=text(value,key,required,max);requireValue(!/[\r\n]/.test(out),key+' 必须是一行文字');return out}
const parse=row=>({...JSON.parse(row.data),project_id:row.project_id,id:row.id,family_id:row.family_id,kind:row.kind,version:row.version,created_at:row.created_at})

/** Optional module: reading an old library never creates or migrates tables. */
export function validateProfessionalSchema(db){
  const metadata=table(db,'professional_schema'),artifacts=table(db,'professional_artifacts')
  requireValue(metadata===artifacts,'专业成果结构不完整，请保留数据库并使用匹配版本',409)
  if(!metadata)return false
  const metadataColumns=db.prepare('PRAGMA table_info(professional_schema)').all().map(row=>row.name)
  requireValue(metadataColumns.length===1&&metadataColumns[0]==='version','专业成果版本标记未知，请保留数据库并使用匹配版本',409)
  const rows=db.prepare('SELECT version FROM professional_schema').all()
  requireValue(rows.length===1&&rows[0].version===1,'专业成果结构未知，请保留数据库并使用匹配版本',409)
  const columns=db.prepare('PRAGMA table_info(professional_artifacts)').all().map(row=>row.name)
  requireValue(columns.length===COLUMN_NAMES.length&&COLUMN_NAMES.every(name=>columns.includes(name)),'专业成果结构不匹配，请保留数据库并使用匹配版本',409)
  return true
}
function initialize(db){
  if(validateProfessionalSchema(db))return
  // Called only inside WorkshopStore's explicit write transaction. A rejected
  // command or candidate dry-run rolls back both tables and business data.
  db.exec(`CREATE TABLE professional_schema(version INTEGER PRIMARY KEY CHECK(version=1));
    INSERT INTO professional_schema VALUES(1);
    CREATE TABLE professional_artifacts(project_id TEXT NOT NULL,id TEXT NOT NULL,family_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('report','stakeholder','scenario','estimate')),version INTEGER NOT NULL CHECK(version>0),data TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(project_id,id),UNIQUE(project_id,family_id,version),FOREIGN KEY(project_id) REFERENCES projects(id));
    CREATE INDEX professional_by_family ON professional_artifacts(project_id,family_id,version);`)
}
export function readProfessionalRecords(store,projectId,options={}){
  if(!validateProfessionalSchema(store.db))return []
  const rows=store.db.prepare('SELECT * FROM professional_artifacts WHERE project_id=? ORDER BY rowid').all(projectId)
  const latest=new Map();for(const row of rows)if(!latest.has(row.family_id)||latest.get(row.family_id).version<row.version)latest.set(row.family_id,row)
  const reviews=new Map(store.db.prepare("SELECT revision,after_value FROM audit WHERE project_id=? AND type='professional.review' ORDER BY sequence").all(projectId).map(event=>{const saved=JSON.parse(event.after_value);return [saved.id,saved.review]}))
  return rows.map(row=>{const record=parse(row),review=reviews.get(record.id);return {...record,...review?.record_id===record.id&&review.version===record.version?{review}:{},current:latest.get(row.family_id).id===row.id,...options.document_body?{document_body:markdown(record),structured_body:readableDetails(record)+resultTables(record)}:{}}})
}
function currentRecord(store,projectId,id){
  requireValue(validateProfessionalSchema(store.db),'专业成果不存在',404)
  const row=store.db.prepare('SELECT * FROM professional_artifacts WHERE project_id=? AND id=?').get(projectId,id)
  requireValue(row,'专业成果不在当前项目',409)
  const current=store.db.prepare('SELECT id FROM professional_artifacts WHERE project_id=? AND family_id=? ORDER BY version DESC LIMIT 1').get(projectId,row.family_id)
  requireValue(current.id===id,'成果已有新版本，请打开当前版本后继续',409)
  return parse(row)
}
function recordSource(store,projectId,id){
  const row=store.db.prepare('SELECT * FROM records WHERE project_id=? AND id=?').get(projectId,id)
  if(row){
    const data=JSON.parse(row.data)
    const events=store.db.prepare('SELECT revision,after_value FROM audit WHERE project_id=? ORDER BY sequence DESC').all(projectId)
    const changed=events.find(event=>{const after=JSON.parse(event.after_value);return after.id===id||after.version?.id===id||after.requirement?.id===id})
    return {record_id:id,name:data.name||data.title||id,kind:row.kind,path:data.path||'',record_revision:changed?.revision||0}
  }
  if(validateProfessionalSchema(store.db)){
    const artifact=store.db.prepare('SELECT * FROM professional_artifacts WHERE project_id=? AND id=?').get(projectId,id)
    if(artifact){const data=parse(artifact);return {record_id:id,name:data.title,kind:data.kind,path:data.path,family_id:data.family_id,version:data.version,record_revision:data.record_revision}}
  }
  // Ordinary progress notes live in the audit log, rather than records.
  for(const event of store.db.prepare("SELECT revision,after_value FROM audit WHERE project_id=? AND type='project.note' ORDER BY sequence DESC").all(projectId)){
    const data=JSON.parse(event.after_value)
    if(data.id===id)return {record_id:id,name:data.name||'推进记录',kind:'project.note',path:data.path||'',record_revision:event.revision}
  }
  requireValue(false,'来源记录不在当前项目',409)
}
function selectedSource(store,projectId,id){
  if(table(store.db,'assistant_sources')){
    const source=store.db.prepare('SELECT id,name,path,origin,digest FROM assistant_sources WHERE project_id=? AND id=?').get(projectId,id)
    if(source)return {source_id:source.id,name:source.name,path:source.path,origin:source.origin,digest:source.digest}
  }
  if(table(store.db,'assistant_native_sources')){
    const source=store.db.prepare('SELECT * FROM assistant_native_sources WHERE project_id=? AND id=? AND revoked=0').get(projectId,id)
    if(source){
      const ref=JSON.parse(source.ref)
      requireValue(!ref.error,'来源文件当前不可用，请重新选择后核对',409)
      return {source_id:source.id,name:source.name,origin:ref.kind==='path_reference'?'native_reference':'native_upload',format:source.format,bytes:source.bytes,...ref.kind==='path_reference'?{path:ref.path}:{},.../^sha256:[0-9a-f]{64}$/.test(ref.attachmentId||'')?{digest:ref.attachmentId}: {}}
    }
  }
  requireValue(false,'来源资料不在当前项目或已撤销',409)
}
function sources(store,projectId,value){
  requireValue(Array.isArray(value)&&value.length<=100,'来源必须是不超过100项的引用列表')
  const seen=new Set()
  return value.map(source=>{
    strictKeys(source,new Set(['record_id','source_id','path']),'来源')
    requireValue(Object.keys(source).length===1,'每项来源只指定一个记录、所选资料或项目相对路径')
    const key=Object.keys(source)[0],id=text(source,key,true,4096),dedup=key+':'+id
    requireValue(!seen.has(dedup),'来源不能重复');seen.add(dedup)
    if(key==='record_id')return recordSource(store,projectId,id)
    if(key==='source_id')return selectedSource(store,projectId,id)
    store.evidencePath(projectId,id)
    return {path:id,name:id.split('/').at(-1),origin:'project_file'}
  })
}
function stakeholderData(value,prior){
  strictKeys(value,new Set(STAKEHOLDER_FIELDS),'关键人')
  const data={}
  for(const key of STAKEHOLDER_FIELDS)data[key]=singleLine({...prior,...value},key,key==='name',key==='authority_note'||key==='next_action'?2000:500)
  data.influence=data.influence||'unknown'
  requireValue(['high','medium','low','unknown'].includes(data.influence),'影响程度需为 high、medium、low 或 unknown')
  return {...data,authority_status:'待核实'}
}
function cell(value){return String(value??'待补充').replace(/\|/g,'\\|').replace(/[\r\n]+/g,' ')}
function shown(value){return value===null||value===undefined?'待补充':String(value)}
function calculationBody(kind,result){
  // The result is always recomputed by the deterministic service, never copied
  // from an Agent's totals, rankings or approval assertions.
  const missing=(result.missing_inputs||[]).map(value=>'- '+(typeof value==='string'?value:value.label||value.field||JSON.stringify(value))).join('\n')
  const notes=(result.notices||result.notes||result.warnings||[])
  const info=Array.isArray(notes)?notes.map(value=>'- '+String(value)).join('\n'):String(notes||'')
  return `## ${kind==='estimate'?'测算结果':'评估结果'}\n\n${kind==='estimate'?'金额和口径由已登记输入计算；这份草稿不代表正式报价、合同承诺或税务判断。':'评分、证据缺口和前置条件由已登记输入计算；排序供本人判断，不代表客户已选定方案。'}\n\n${missing?'### 待补信息\n\n'+missing+'\n\n':''}${info?'### 计算说明\n\n'+info+'\n\n':''}`
}
function readableDetails(record){
  if(record.kind==='stakeholder'){
    const s=record.stakeholder
    return `## 关键人信息\n\n| 项目 | 当前记录 |\n| --- | --- |\n| 姓名 | ${cell(s.name)} |\n| 组织 | ${cell(s.organization||'待补充')} |\n| 角色 | ${cell(s.role||'待补充')} |\n| 职责 | ${cell(s.responsibility||'待补充')} |\n| 联系方式 | ${cell(s.contact||'待补充')} |\n| 影响程度 | ${cell({high:'高',medium:'中',low:'低',unknown:'待核实'}[s.influence])} |\n| 决策范围 | ${cell(s.decision_scope||'待核实')} |\n| 权限核实 | ${cell(s.authority_status)} |\n\n权限说明：${s.authority_note||'尚待本人核实，角色或职务不等于批准权限。'}\n\n${s.authority_evidence?'核实依据：'+s.authority_evidence+'\n\n':''}下一步：${s.next_action||'待安排。'}\n`
  }
  return ''
}
function resultTables(record){
  if(!record.result)return ''
  const result=record.result
  if(record.kind==='estimate'){
    const totals={known_base_cost:'已知基础成本（缺项时只是已知部分）',base_cost:'完整基础成本',contingency:'预留费用',cost_with_contingency:'含预留费用的成本',price_before_discount:'折前报价',discount:'折扣金额',net_price:'折后未税报价',tax:'税额',gross_price:'含税报价'}
    const input=record.calculation,method=input.pricing.method
    let content='\n### 成本输入\n\n'+(input.items.some(item=>item.cadence==='monthly')?'经常性费用估算：'+shown(input.months)+' 个月。\n\n':'')+'| 项目 | 数量 | 单位 | 单价（CNY） | 周期 | 来源或假设 |\n| --- | ---: | --- | ---: | --- | --- |\n'+input.items.map(item=>'| '+[item.name,shown(item.quantity),item.unit,shown(item.unit_price),item.cadence==='monthly'?'每月':'一次',item.source||'待补充'].map(cell).join(' | ')+' |').join('\n')+'\n'
    content+='\n定价口径：'+{cost:'仅成本测算',markup:'成本加成',margin:'目标毛利率'}[method]+(method==='cost'?'':' '+shown(input.pricing.rate_pct)+'%')+'；预留费用 '+input.contingency_pct+'%。'+(method==='cost'?'':'折扣 '+input.discount_pct+'%；税率 '+(input.tax_pct===null?'未指定':input.tax_pct+'%')+'。')+'\n'
    content+='\n### 金额汇总（CNY）\n\n| 测算项目 | 金额 |\n| --- | ---: |\n'+Object.entries(totals).filter(([key])=>method!=='cost'||['known_base_cost','base_cost','contingency','cost_with_contingency'].includes(key)).map(([key,label])=>'| '+label+' | '+cell(result.totals[key]===null&&['tax','gross_price'].includes(key)&&input.tax_pct===null?'税率未指定':shown(result.totals[key]))+' |').join('\n')+'\n'
    const assumptions=record.calculation.assumptions
    if(assumptions)content+='\n输入假设：'+assumptions+'\n'
    if(result.formula)content+='\n计算公式：'+(typeof result.formula==='string'?result.formula:JSON.stringify(result.formula))+'\n'
    if(result.rounding)content+='\n舍入口径：'+(typeof result.rounding==='string'?result.rounding:JSON.stringify(result.rounding))+'\n'
    return content
  }
  const gateLabels={ready:'条件齐全',blocked:'存在未满足条件',unknown:'条件待核实',not_defined:'尚未定义前置条件'}
  let content='\n### 场景对比\n\n| 场景 | 完整得分 | 已知得分 | 前置条件 | 是否可列入候选排序 |\n| --- | ---: | ---: | --- | --- |\n'+result.options.map(option=>'| '+[option.name,shown(option.weighted_score),shown(option.known_weighted_score),gateLabels[option.gate_status]||option.gate_status,option.eligible?'可供本人评审':'暂不列入'].map(cell).join(' | ')+' |').join('\n')+'\n'
  content+='\n### 评分口径\n\n| 维度 | 权重 |\n| --- | ---: |\n'+record.calculation.criteria.map(criterion=>'| '+cell(criterion.title)+' | '+cell(criterion.weight)+'% |').join('\n')+'\n'
  for(const option of record.calculation.options){
    content+='\n### '+option.name+'\n\n| 维度 | 分数（0–5） | 依据 |\n| --- | ---: | --- |\n'+option.scores.map(score=>'| '+[record.calculation.criteria.find(criterion=>criterion.key===score.key)?.title||score.key,shown(score.score),score.evidence||'待核实'].map(cell).join(' | ')+' |').join('\n')+'\n'
    if(option.gates.length)content+='\n| 前置条件 | 状态 | 依据 |\n| --- | --- | --- |\n'+option.gates.map(gate=>'| '+[gate.name,{met:'满足',not_met:'未满足',unknown:'待核实'}[gate.status],gate.evidence||'待核实'].map(cell).join(' | ')+' |').join('\n')+'\n'
  }
  const ranked=result.ranked_options||[]
  content+='\n### 可供本人评审的顺序\n\n'+(ranked.length?ranked.map(option=>option.rank+'. '+option.name+'（'+option.weighted_score+'）').join('\n'):'暂无满足证据和前置条件的完整排序。')+'\n'
  return content
}
function markdown(record){
  const refs=record.source_refs.length?record.source_refs.map(source=>'- '+source.name+'；'+(source.record_id?'管理记录 '+source.record_id+'；版本批次 '+source.record_revision:source.origin||'项目文件')+(source.path?'；位置 '+source.path:'')+(source.digest?'；资料指纹 '+source.digest:'')).join('\n'):'尚未关联来源。请核对事实后补充；草稿不代表已核实。'
  return '# '+record.title+'\n\n'+LABELS[record.kind]+' · 第 '+record.version+' 版 · 草稿\n\n'+(record.summary?record.summary+'\n\n':'')+record.body+'\n'+readableDetails(record)+resultTables(record)+'\n## 来源与核对\n\n'+refs+'\n\n保存记录不代表正式批准、报价、实际运行或对外交付。来源引用保留当时的标识与版本，不扩大后续文件读取权限。\n'
}
function readingHtml(title,content){
  return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+odEscape(title)+'</title><style>body{margin:0;background:#f5f7fb;color:#17243b;font:16px/1.8 system-ui,-apple-system,"PingFang SC",sans-serif}main{max-width:960px;margin:32px auto;padding:40px;background:white;border:1px solid #e2e7ef;border-radius:16px}h1{font-size:30px;line-height:1.3}h2{margin-top:2em;font-size:22px}h3{font-size:18px}p,li{overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:10px 12px;border:1px solid #dfe5ef;text-align:left}th{background:#eef3fa}.od-table-wrap,pre{overflow-x:auto}pre,code{background:#f0f3f8}pre{padding:16px;line-height:1.6}blockquote{margin:20px 0;padding:8px 20px;border-left:3px solid #9baec8;color:#516078}a{color:#2457a0}@media(max-width:700px){main{margin:0;padding:22px;border:0;border-radius:0}}@media print{body{background:white}main{border:0;margin:0;padding:0}}</style></head><body><main>'+odMarkdown(content)+'</main></body></html>\n'
}

/** Persist one immutable version; caller owns revision, audit and output outbox. */
export function applyProfessionalCommand(store,project,type,payload,revision){
  if(type==='professional.review'){
    strictKeys(payload,new Set(['id','confirmed']),'报告核对')
    requireValue(payload.confirmed===true,'请本人核对本版正文、来源与待核实问题后登记')
    const before=currentRecord(store,project.id,text(payload,'id',true,100))
    requireValue(before.kind==='report','这里只登记业务报告的本人核对')
    requireValue(!readProfessionalRecords(store,project.id).find(row=>row.id===before.id)?.review,'本版本已登记本人核对，请查看现有记录',409)
    const review={record_id:before.id,version:before.version,revision,reviewed_at:new Date().toISOString(),note:'本人已核对本版正文、来源与待核实问题；未决项保留，不代表客户批准、签署或交付。'}
    return {before,after:{...before,review},docs:null}
  }
  const verify=type==='professional.verify_authority'
  requireValue(['professional.save','professional.revise','professional.verify_authority'].includes(type),'不支持的专业成果操作',404)
  strictKeys(payload,verify?new Set(['id','confirmed','authority_evidence','source_refs','write_document']):PAYLOAD_FIELDS,'专业成果')
  requireValue(payload.write_document===undefined||typeof payload.write_document==='boolean','write_document 必须是布尔值')
  const before=type==='professional.save'?null:currentRecord(store,project.id,text(payload,'id',true,100))
  requireValue(type!=='professional.save'||!payload.id,'新建成果不能指定已有记录标识')
  const kind=before?.kind||text(payload,'kind',true,30)
  requireValue(PROFESSIONAL_KINDS.includes(kind),'专业成果类型不受支持')
  requireValue(!before||payload.kind===undefined||payload.kind===kind,'修订不能改变成果类型')
  const record={id:randomUUID(),project_id:project.id,family_id:before?.family_id||randomUUID(),kind,version:(before?.version||0)+1,previous_id:before?.id||null,status:'draft',title:singleLine({...before,...payload},'title',true,200),summary:text({...before,...payload},'summary',false,10000),report_type:singleLine({...before,...payload},'report_type',false,100),record_revision:revision,created_at:new Date().toISOString()}
  record.source_refs=Object.hasOwn(payload,'source_refs')?sources(store,project.id,payload.source_refs):before?.source_refs||[]
  // Legacy practice records can still be continued as such. Never turn one
  // into a deliverable just by adding a report purpose, or vice versa.
  const continuingPractice=before?.practice&&!Object.hasOwn(payload,'report_type')
  if(kind==='report'&&!continuingPractice&&isEndpointPurpose(record.report_type)&&(Object.hasOwn(payload,'practice')||before?.practice)){
    const correction=before?.practice
      ?'原版是工作方法记录。如需交回报告，请保留原版，另建一份不带 id 和 practice 的报告，在 source_refs 引用原版。仅补充原工作记录时请省略 report_type。'
      :'交回报告请保留 report_type、正文与来源，将现场事实写进 body，省略 practice。若仅整理工作记录，请保留 practice，省略 report_type。'
    throw Object.assign(new WorkshopError('同一份成果不能同时指定本期交回用途 report_type 和工作方法 practice。'+correction),{code:'REPORT_PURPOSE_CONFLICT'})
  }
  const practice=preparePractice(kind,payload,before)
  const narrative=Object.hasOwn(payload,'body')?text(payload,'body',kind==='report'&&!practice,120000):before?.content_body||''
  record.content_body=narrative
  if(payload.period_snapshot!==undefined){
    requireValue(type==='professional.save'&&kind==='report','周期快照仅用于新建周期报告')
    assertTrustedPeriodSnapshot(payload.period_snapshot,project.id,revision)
    record.period_snapshot=JSON.parse(JSON.stringify(payload.period_snapshot))
  }else if(before?.period_snapshot)record.period_snapshot=JSON.parse(JSON.stringify(before.period_snapshot))
  if(verify){
    requireValue(kind==='stakeholder','只有关键人台账可以核实权限')
    requireValue(payload.confirmed===true,'请由本人明确核对后确认权限')
    requireValue(Object.hasOwn(payload,'source_refs')&&record.source_refs.length>0,'权限核实必须重新指定可追溯的核对来源')
    record.stakeholder={...before.stakeholder,authority_status:'已核实',authority_evidence:text(payload,'authority_evidence',true,10000),verified_at:record.created_at}
  }else if(kind==='stakeholder'){
    requireValue(payload.calculation===undefined,'关键人台账不接受计算输入')
    record.stakeholder=stakeholderData(payload.stakeholder||{},before?.stakeholder)
  }else if(kind==='estimate'||kind==='scenario'){
    requireValue(payload.stakeholder===undefined,'测算或评估不接受关键人字段')
    const input=payload.calculation??before?.calculation
    object(input,'计算输入')
    const result=(kind==='estimate'?calculateCost:assessScenarios)(input)
    record.calculation=result.normalized
    record.result=result
  }else{
    requireValue(narrative||practice,'请填写报告正文')
    requireValue(payload.stakeholder===undefined&&payload.calculation===undefined,'业务报告不接受其他成果类型的数据')
    if(practice){
      record.practice=practice.practice
      record.practice_result=practice.practice_result
      if(record.practice.origin)record.reuse_origin=before?before.reuse_origin:resolveReuseOrigin(store,project.id,record.practice.origin)
    }
  }
  record.body=[practice?.practice_markdown,narrative].filter(Boolean).join('\n\n')+(record.result?'\n\n'+calculationBody(kind,record.result):'')
  const base='02需求/专业成果/'+LABELS[kind]+'/'+record.family_id+'/v'+String(record.version).padStart(4,'0')+'/'+component(record.title)
  record.path=base+'.md';record.reading_path=base+'.html'
  const content=markdown(record),docs=[{path:record.path,content},{path:record.reading_path,content:readingHtml(record.title,content)}]
  noLinks(project.root)
  for(const doc of docs){const target=join(project.root,doc.path);noLinks(target);requireValue(!existsSync(target),'专业成果目标已存在，请保留原件并核对版本',409)}
  initialize(store.db)
  store.db.prepare('INSERT INTO professional_artifacts VALUES(?,?,?,?,?,?,?)').run(project.id,record.id,record.family_id,record.kind,record.version,JSON.stringify(record),record.created_at)
  return {before,after:record,docs}
}
