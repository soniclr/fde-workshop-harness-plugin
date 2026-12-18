import {randomUUID,createHash} from 'node:crypto'
import {requireValue,text} from './store.js'
import {component} from './outputs.js'
import {odEscape,odMarkdown} from './document-format.js'

export const COMMERCIAL_SCHEMA_VERSION=1
export const COMMERCIAL_KINDS=['contract','milestone','receipt','invoice']
export const COMMERCIAL_STATUS_LABELS={draft:'草稿',signed:'已签署',terminated:'已终止',planned:'计划',in_progress:'履行中',delivered:'已交付',accepted:'已验收',cancelled:'已取消',received:'已到账',refunded:'已退款',issued:'已开票',credited:'已红冲',void:'已作废'}
const LABELS={contract:'合同',milestone:'履约与收款节点',receipt:'收款',invoice:'开票'}
const COLUMNS=['project_id','id','family_id','kind','version','data','created_at']
const common=['kind','id','title','summary','note','request_id','write_document']
const fields={contract:['customer','contract_no','amount','currency'],milestone:['contract_id','deliverable','acceptance','payment_amount','due_date','delivery_due_date','invoice_required','invoice_due_date'],receipt:['contract_id','milestone_id','amount','currency','due_date'],invoice:['contract_id','milestone_id','amount','currency','due_date']}
const actualFields=['action','confirmed','evidence','evidence_path','signed_on','terminated_on','actual_on','received_on','issued_on','invoice_no','source_id','milestone_id','actual_acceptance_scope','amount','kind','id','note','request_id']
const table=(db,name)=>!!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name)
const parse=row=>({...JSON.parse(row.data),project_id:row.project_id,id:row.id,family_id:row.family_id,kind:row.kind,version:row.version,created_at:row.created_at})
const safeAdd=(a,b)=>{const n=a+b;requireValue(Number.isSafeInteger(n),'金额汇总超出安全范围，请按合同分开核对',409);return n}
const sum=rows=>rows.reduce(safeAdd,0)
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value
const requestHash=(type,payload)=>createHash('sha256').update(JSON.stringify(canonical({type,payload:Object.fromEntries(Object.entries(payload).filter(([key])=>key!=='request_id'))}))).digest('hex')
function strict(value,allowed){requireValue(Object.keys(value).every(key=>allowed.includes(key)),'经营记录包含不支持的字段：'+Object.keys(value).filter(key=>!allowed.includes(key)).join('、'))}
function line(p,key,required=false,max=500){const value=text(p,key,required,max);requireValue(!/[\r\n]/.test(value),key+' 必须为一行文字');return value}
export function moneyMinor(value,label='金额'){
 if(value===undefined||value===null||value==='')return null
 requireValue(typeof value==='string'&&/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/.test(value),label+' 请用非负十进制文字填写，最多两位小数；未知留空')
 const [whole,fraction='']=value.split('.'),minor=Number(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')))
 requireValue(Number.isSafeInteger(minor),label+' 超出安全金额范围');return minor
}
export const moneyText=minor=>minor===null?null:String(Math.trunc(minor/100))+'.'+String(minor%100).padStart(2,'0')
function date(value,label,required=false){
 if(value===undefined||value===null||value===''){requireValue(!required,'请填写 '+label);return ''}
 requireValue(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value),label+' 请填写 YYYY-MM-DD')
 const parsed=new Date(value+'T00:00:00.000Z');requireValue(!Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value,label+' 不是有效日期');return value
}
export function commercialDate(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
export function validateCommercialSchema(db){
 const metadata=table(db,'commercial_schema'),records=table(db,'commercial_records')
 requireValue(metadata===records,'经营记录结构不完整，请使用匹配版本并保留原库',409)
 if(!metadata)return false
 const meta=db.prepare('PRAGMA table_info(commercial_schema)').all().map(row=>row.name),versions=db.prepare('SELECT version FROM commercial_schema').all()
 requireValue(meta.length===1&&meta[0]==='version'&&versions.length===1&&versions[0].version===COMMERCIAL_SCHEMA_VERSION,'经营记录结构版本未知，请使用匹配版本并保留原库',409)
 const cols=db.prepare('PRAGMA table_info(commercial_records)').all().map(row=>row.name)
 requireValue(cols.length===COLUMNS.length&&COLUMNS.every(key=>cols.includes(key)),'经营记录结构不匹配，请使用匹配版本并保留原库',409)
 return true
}
function initialize(db){
 if(validateCommercialSchema(db))return
 db.exec(`CREATE TABLE commercial_schema(version INTEGER PRIMARY KEY CHECK(version=1)); INSERT INTO commercial_schema VALUES(1);
 CREATE TABLE commercial_records(project_id TEXT NOT NULL,id TEXT NOT NULL,family_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('contract','milestone','receipt','invoice')),version INTEGER NOT NULL CHECK(version>0),data TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(project_id,id),UNIQUE(project_id,family_id,version),FOREIGN KEY(project_id) REFERENCES projects(id));
 CREATE INDEX commercial_by_family ON commercial_records(project_id,family_id,version);`)
}
export function readCommercialRecords(store,projectId){
 if(!validateCommercialSchema(store.db))return []
 const rows=store.db.prepare('SELECT * FROM commercial_records WHERE project_id=? ORDER BY rowid').all(projectId),latest=new Map()
 for(const row of rows)latest.set(row.family_id,row.id)
 return rows.map(row=>({...parse(row),current:latest.get(row.family_id)===row.id}))
}
export function commercialRecord(store,projectId,id,{kind,current=false}={}){
 requireValue(validateCommercialSchema(store.db),'经营记录不存在',404)
 const row=store.db.prepare('SELECT * FROM commercial_records WHERE project_id=? AND id=?').get(projectId,id)
 requireValue(row&&(!kind||row.kind===kind),'经营关联不在当前项目或类型不符',409)
 if(current)requireValue(store.db.prepare('SELECT id FROM commercial_records WHERE project_id=? AND family_id=? ORDER BY version DESC LIMIT 1').get(projectId,row.family_id).id===id,'经营事项已有新版本，请打开当前版继续',409)
 return parse(row)
}
/** Persistent exact retry detection, before the optimistic revision gate. */
export function replayCommercialRequest(store,projectId,type,payload){
 if(payload.request_id===undefined)return false
 const request_id=line(payload,'request_id',true,100);requireValue(/^[\w-]{8,100}$/.test(request_id),'request_id 必须是稳定的请求标识')
 const row=readCommercialRecords(store,projectId).find(record=>record.request_id===request_id)
 if(!row)return false
 requireValue(row.command_type===type&&row.request_hash===requestHash(type,payload),'同一请求标识不能提交不同内容',409)
 return true
}
export function commercialActions(record){
 if(record.kind==='contract')return record.status==='draft'?['sign']:record.status==='signed'?['terminate']:[]
 if(record.kind==='milestone')return {planned:['start','deliver','accept','cancel'],in_progress:['deliver','accept','cancel'],delivered:['accept','cancel'],accepted:[],cancelled:[]}[record.status]||[]
 if(record.kind==='receipt')return record.status==='planned'?['receive','void']:record.status==='received'?['allocate','refund','void']:record.status==='refunded'?['void']:[]
 if(record.kind==='invoice')return record.status==='planned'?['issue','void']:record.status==='issued'?['allocate','credit','void']:record.status==='credited'?['void']:[]
 return []
}
const actionLabels={allocate:'关联或调整节点',sign:'核对合同签署',terminate:'登记合同终止',start:'登记开始履行',deliver:'登记实际交付',accept:'登记客户验收',cancel:'登记节点取消',receive:'登记实际到账',issue:'登记实际开票',refund:'登记退款',credit:'登记红冲',void:'登记作废'}
export function commercialHandoff(record,action){
 requireValue(commercialActions(record).includes(action),'当前经营状态不能办理该动作',409)
 return {action:'commercial-confirm',id:record.id,record_id:record.id,kind:record.kind,commercial_action:action,label:actionLabels[action],title:record.title}
}
function normalizeDraft(store,project,kind,payload,before){
 strict(payload,[...common,...fields[kind]])
 const combined={...before,...payload},record={title:line(combined,'title',true,200),summary:text(combined,'summary',false,20000),note:text(combined,'note',false,10000)}
 if(kind==='contract'){
  record.customer=line(combined,'customer',false);record.contract_no=line(combined,'contract_no',false)
  record.amount_minor=moneyMinor(Object.hasOwn(payload,'amount')?payload.amount:before?.amount,'合同金额');record.amount=moneyText(record.amount_minor)
  record.currency=line(combined,'currency',true,3).toUpperCase();requireValue(/^[A-Z]{3}$/.test(record.currency),'币种需为三位字母，如 CNY、USD')
  if(before)requireValue(record.currency===before.currency,'同一合同的币种固定，不能把历史到账改算为其他币种；请另建合同',409)
  record.status='draft'
 }else{
  record.contract_id=line(combined,'contract_id',true,100)
  const contract=commercialRecord(store,project.id,record.contract_id,{kind:'contract'})
  if(before)requireValue(commercialRecord(store,project.id,before.contract_id,{kind:'contract'}).family_id===contract.family_id,'修订不能改挂另一份合同',409)
  record.currency=contract.currency
  if(Object.hasOwn(payload,'currency'))requireValue(payload.currency===record.currency,'币种必须与所关联合同版本一致',409)
  if(kind==='milestone'){
   record.deliverable=text(combined,'deliverable',false,10000);record.acceptance=text(combined,'acceptance',false,10000)
   record.payment_amount_minor=moneyMinor(Object.hasOwn(payload,'payment_amount')?payload.payment_amount:before?.payment_amount,'节点收款金额');record.payment_amount=moneyText(record.payment_amount_minor)
   for(const key of ['due_date','delivery_due_date','invoice_due_date'])record[key]=date(combined[key],key)
   record.invoice_required=combined.invoice_required??null;requireValue(record.invoice_required===null||typeof record.invoice_required==='boolean','是否约定开票需为布尔值或未知')
   record.status=before?.status||'planned'
   if(before){
    const arrangement=['contract_id','deliverable','acceptance','payment_amount','due_date','delivery_due_date','invoice_required','invoice_due_date']
    if(['delivered','accepted','cancelled'].includes(before.status))requireValue(arrangement.every(key=>JSON.stringify(record[key]??null)===JSON.stringify(before[key]??null)),'已有实际交付、验收或取消依据的节点不能改写约定，请保留原节点并登记新的调整节点',409)
    for(const key of ['evidence','evidence_path','actual_on','confirmed_at','last_action'])if(before[key]!==undefined)record[key]=before[key]
   }
  }else{
   record.milestone_id=line(combined,'milestone_id',false,100)
   if(record.milestone_id){const node=commercialRecord(store,project.id,record.milestone_id,{kind:'milestone'});requireValue(commercialRecord(store,project.id,node.contract_id,{kind:'contract'}).family_id===contract.family_id,'节点不属于这份合同',409);if(before?.milestone_id)requireValue(commercialRecord(store,project.id,before.milestone_id,{kind:'milestone'}).family_id===node.family_id,'修订不能改挂另一收款节点',409)}
   record.amount_minor=moneyMinor(Object.hasOwn(payload,'amount')?payload.amount:before?.amount);record.amount=moneyText(record.amount_minor)
   record.due_date=date(combined.due_date,'计划日期');record.status='planned'
   record[kind==='receipt'?'receipt_type':'invoice_type']=kind==='receipt'?'receipt':'invoice'
  }
 }
 return record
}
function actual(store,project,payload,before){
 strict(payload,actualFields);requireValue(payload.confirmed===true,'实际经营结果必须由本人核对后确认')
 const action=line(payload,'action',true,30),evidence=text(payload,'evidence',true,10000),evidence_path=store.sourceEvidence(project.id,payload)
 requireValue(action==='accept'||!Object.hasOwn(payload,'actual_acceptance_scope'),'只有实际验收可以填写本次验收内容与判据')
 let source=null,record
 if(action==='allocate'){
  strict(payload,['id','kind','action','milestone_id','confirmed','evidence','evidence_path','actual_on','request_id'])
  requireValue(before&&(['receipt','invoice'].includes(before.kind))&&['received','issued'].includes(before.status),'仅原始实际到账或已开票记录可以调整节点关联',409)
  if(payload.kind!==undefined)requireValue(payload.kind===before.kind,'经营类型不符')
  requireValue(Object.hasOwn(payload,'milestone_id'),'请明确指定节点，解除关联请传空字符串')
  const milestone_id=line(payload,'milestone_id',false,100),contract=commercialRecord(store,project.id,before.contract_id,{kind:'contract'})
  if(milestone_id){const node=commercialRecord(store,project.id,milestone_id,{kind:'milestone'});requireValue(commercialRecord(store,project.id,node.contract_id,{kind:'contract'}).family_id===contract.family_id,'节点不属于这份合同',409)}
  return {...before,milestone_id,allocation_evidence:evidence,allocation_evidence_path:evidence_path,allocation_on:date(payload.actual_on,'关联核对日期',true),allocation_confirmed_at:new Date().toISOString(),last_action:action}
 }
 if(action==='refund'||action==='credit'){
  const kind=action==='refund'?'receipt':'invoice';source=commercialRecord(store,project.id,line(payload,'source_id',true,100),{kind,current:true})
  requireValue(!before,'退款或红冲请以 source_id 指定原实际记录，不修改原对象')
  requireValue(source.status===(action==='refund'?'received':'issued'),'退款或红冲需关联有效的原实际结果',409)
  if(payload.kind!==undefined)requireValue(payload.kind===kind,'退款或红冲的类型不符')
  const amount_minor=moneyMinor(payload.amount);requireValue(amount_minor!==null&&amount_minor>0,'实际退款或红冲金额必须大于0')
  const siblings=readCommercialRecords(store,project.id).filter(item=>item.current&&item.source_family_id===source.family_id&&item.status===(action==='refund'?'refunded':'credited'))
  requireValue(amount_minor<=source.amount_minor-sum(siblings.map(item=>item.amount_minor)),'退款或红冲超过原记录剩余可冲减金额',409)
  record={kind,title:source.title+(action==='refund'?' · 退款':' · 红冲'),contract_id:source.contract_id,milestone_id:source.milestone_id,currency:source.currency,amount_minor,amount:moneyText(amount_minor),source_id:source.id,source_family_id:source.family_id,status:action==='refund'?'refunded':'credited',[kind==='receipt'?'receipt_type':'invoice_type']:action,note:text(payload,'note',false,10000),actual_on:date(payload.actual_on,'实际日期',true)}
  if(kind==='invoice')record.invoice_no=line(payload,'invoice_no',true,200)
 }else{
  requireValue(before,'请指定要继续办理的原经营事项')
  requireValue(commercialActions(before).includes(action),'当前经营状态不能办理该动作',409)
  record={...before};delete record.current
  if(action==='sign'){
   requireValue(record.amount_minor!==null&&record.customer,'签署前请核对合同金额、币种与客户；金额未知不能记为已签署')
   record.status='signed';record.signed_on=date(payload.signed_on,'签署日期',true)
  }else if(action==='terminate'){record.status='terminated';record.terminated_on=date(payload.terminated_on,'终止日期',true)}
  else if(action==='receive'||action==='issue'){
   requireValue(record.amount_minor!==null&&record.amount_minor>0,'实际金额必须大于0，请先修订计划金额')
   record.status=action==='receive'?'received':'issued';const key=action==='receive'?'received_on':'issued_on';record[key]=date(payload[key]||payload.actual_on,'实际日期',true);record.actual_on=record[key]
   if(action==='issue')record.invoice_no=line(payload,'invoice_no',true,200)
  }else if(action==='void'){
   const dependents=readCommercialRecords(store,project.id).filter(item=>item.current&&item.source_family_id===record.family_id&&['refunded','credited'].includes(item.status))
   requireValue(!dependents.length,'原记录仍有有效退款或红冲，请先核对并作废关联冲减记录',409)
   record.status='void';record.actual_on=date(payload.actual_on,'作废日期',true)
  }else{
   record.status={start:'in_progress',deliver:'delivered',accept:'accepted',cancel:'cancelled'}[action]
   record.actual_on=date(payload.actual_on,'实际日期',true)
   if(action==='accept'){record.actual_acceptance_scope=text(payload,'actual_acceptance_scope',!record.deliverable||!record.acceptance,10000);requireValue(record.deliverable&&record.acceptance||record.actual_acceptance_scope,'原约定尚未明确，请填写本次实际验收内容与判据；保留原约定未知')}
  }
  if(Object.hasOwn(payload,'note'))record.note=text(payload,'note',false,10000)
 }
 return {...record,evidence,evidence_path,confirmed_at:new Date().toISOString(),last_action:action}
}
function markdown(record){
 const rows=[['类型',LABELS[record.kind]],['当前登记状态',COMMERCIAL_STATUS_LABELS[record.status]],['版本',record.version],['客户',record.customer],['合同编号',record.contract_no],['币种',record.currency],['金额',record.amount??record.payment_amount??'尚未明确'],['交付物',record.deliverable],['验收条件',record.acceptance],['本次实际验收内容与判据',record.actual_acceptance_scope],['约定交付日',record.delivery_due_date],['约定收款日',record.due_date],['实际日期',record.actual_on||record.signed_on||record.terminated_on],['票据编号',record.invoice_no],['固定合同版本',record.contract_id],['固定节点版本',record.milestone_id],['原到账或发票版本',record.source_id]].filter(([,v])=>v!==undefined&&v!=='')
 const cell=value=>String(value).replace(/\|/g,'\\|').replace(/[\r\n]+/g,' ')
 return '# '+record.title+'\n\n| 项目 | 登记内容 |\n| --- | --- |\n'+rows.map(([k,v])=>'| '+k+' | '+cell(v)+' |').join('\n')+'\n\n'+(record.summary||'')+'\n\n'+(record.note||'')+'\n\n## 本次依据\n\n'+(record.evidence||'计划或草稿；尚未登记实际结果。')+(record.evidence_path?'\n\n项目内来源：'+record.evidence_path:'')+(record.allocation_evidence?'\n\n## 节点关联核对\n\n'+record.allocation_evidence+'\n\n关联核对日期：'+record.allocation_on+(record.allocation_evidence_path?'\n\n关联依据：'+record.allocation_evidence_path:''):'')+'\n\n各版原记录及其依据保留；本记录不代替合同原件、银行回执、实际发票或客户验收材料。\n'
}
export function applyCommercialCommand(store,project,type,payload,revision){
 requireValue(['commercial.save','commercial.revise','commercial.confirm'].includes(type),'未知经营操作')
 const before=payload.id?commercialRecord(store,project.id,line(payload,'id',true,100),{current:true}):null
 requireValue(type==='commercial.save'?!before:type==='commercial.revise'?!!before:true,'新建不要指定id，修订必须指定当前id')
 let record
 if(type==='commercial.confirm')record=actual(store,project,payload,before)
 else{
  const kind=before?.kind||line(payload,'kind',true,30);requireValue(COMMERCIAL_KINDS.includes(kind),'经营记录类型不正确')
  requireValue(payload.kind===undefined||payload.kind===kind,'修订不能变更经营类型')
  requireValue(!before||!['receipt','invoice'].includes(kind)||before.status==='planned','实际收款或发票不能直接改写；请登记退款、红冲或作废后纠正',409)
  record=normalizeDraft(store,project,kind,payload,before)
 }
 initialize(store.db)
 record={...record,kind:record.kind||before?.kind||payload.kind,project_id:project.id,id:randomUUID(),family_id:before?.family_id||randomUUID(),version:(before?.version||0)+1,previous_id:before?.id||null,created_at:new Date().toISOString(),record_revision:revision}
 // No model supplied state or totals enter storage. Exact retries are persisted with the immutable row.
 delete record.request_hash;delete record.request_id;delete record.command_type
 if(payload.request_id!==undefined){line(payload,'request_id',true,100);requireValue(/^[\w-]{8,100}$/.test(payload.request_id),'request_id 必须是稳定的请求标识');record.request_id=payload.request_id;record.request_hash=requestHash(type,payload);record.command_type=type}
 const docs=persistRecord(store,project,record),allocation_updates=[]
 if(type==='commercial.confirm'&&payload.action==='allocate'){
  const dependents=readCommercialRecords(store,project.id).filter(item=>item.current&&item.source_family_id===record.family_id&&['refunded','credited'].includes(item.status))
  for(const prior of dependents){
   const next={...prior,id:randomUUID(),version:prior.version+1,previous_id:prior.id,milestone_id:record.milestone_id,source_id:record.id,created_at:record.created_at,record_revision:revision,allocation_evidence:record.allocation_evidence,allocation_evidence_path:record.allocation_evidence_path,allocation_on:record.allocation_on,allocation_confirmed_at:record.allocation_confirmed_at,last_action:'allocate'}
   delete next.current;delete next.request_id;delete next.request_hash;delete next.command_type
   docs.push(...persistRecord(store,project,next))
   store.audit(project.id,revision,'commercial.allocate_link',prior,next)
   allocation_updates.push({id:next.id,previous_id:prior.id,family_id:next.family_id,kind:next.kind,version:next.version,milestone_id:next.milestone_id})
  }
 }
 return {before,after:{...record,...allocation_updates.length?{allocation_updates}:{}},docs}
}

function persistRecord(store,project,record){
 const base='02需求/经营记录/'+record.family_id+'/v'+String(record.version).padStart(4,'0')+'/'+component(record.title)
 record.path=base+'.md';record.reading_path=base+'.html'
 const content=markdown(record),html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+odEscape(record.title)+'</title><style>body{max-width:960px;margin:32px auto;padding:24px;color:#17243b;font:16px/1.8 system-ui}table{width:100%;border-collapse:collapse}td,th{padding:10px;border:1px solid #dfe5ef}th{background:#eef3fa}</style><main>'+odMarkdown(content)+'</main></html>'
 store.db.prepare('INSERT INTO commercial_records VALUES(?,?,?,?,?,?,?)').run(project.id,record.id,record.family_id,record.kind,record.version,JSON.stringify(record),record.created_at)
 return [{path:record.path,content},{path:record.reading_path,content:html}]
}
/** Only explicitly registered facts; no filesystem reads, tax rules or inferred obligations. */
export function summarizeCommercial(items,{as_of=commercialDate()}={}){
 as_of=date(as_of,'统计日期',true)
 const byId=new Map(items.map(row=>[row.id,row])),current=items.filter(row=>row.current!==false),contracts=current.filter(row=>row.kind==='contract'),alerts=[],contractRows=[],currencyRows=new Map()
 const alert=(row,message,severity='attention',action)=>{const next=action===false?null:action||commercialActions(row)[0],id='commercial:'+row.id+':'+alerts.length;alerts.push({id,kind:'commercial',record_id:row.id,contract_id:row.kind==='contract'?row.id:row.contract_id,title:row.title,status:row.status,severity,summary:message,action:next?'commercial-confirm':'commercial',commercial_action:next||'',actions:next?[commercialHandoff(row,next)]:[{action:'commercial',id:row.id,label:'查看经营记录'}]})}
 const contractFamily=row=>byId.get(row.contract_id)?.family_id
 const nodeFamily=row=>byId.get(row.milestone_id)?.family_id
 const active=rows=>rows.filter(row=>row.status!=='void')
 const totals=rows=>{const receipts=active(rows.filter(row=>row.kind==='receipt')),invoices=active(rows.filter(row=>row.kind==='invoice'));const received_minor=sum(receipts.filter(row=>row.status==='received').map(row=>row.amount_minor)),refunded_minor=sum(receipts.filter(row=>row.status==='refunded').map(row=>row.amount_minor)),invoiced_minor=sum(invoices.filter(row=>row.status==='issued').map(row=>row.amount_minor)),credited_minor=sum(invoices.filter(row=>row.status==='credited').map(row=>row.amount_minor));return {received_minor,refunded_minor,net_received_minor:received_minor-refunded_minor,invoiced_minor,credited_minor,net_invoiced_minor:invoiced_minor-credited_minor}}
 for(const contract of contracts){
  const family=items.filter(row=>row.kind==='contract'&&row.family_id===contract.family_id),signed=family.filter(row=>row.status==='signed').at(-1),effective=contract.status==='terminated'?contract:signed
  const children=current.filter(row=>contractFamily(row)===contract.family_id),nodes=children.filter(row=>row.kind==='milestone'&&row.status!=='cancelled'),money=totals(children),agreed_minor=effective?.amount_minor??null
  const unallocated_received_minor=totals(children.filter(item=>!item.milestone_id)).net_received_minor
  const row={unallocated_received_minor,contract_id:contract.id,family_id:contract.family_id,title:contract.title,status:contract.status,currency:contract.currency,effective_contract_id:effective?.id||null,agreed_minor,...money,outstanding_minor:agreed_minor===null?null:agreed_minor-money.net_received_minor,unallocated_minor:agreed_minor===null||nodes.some(n=>n.payment_amount_minor===null)?null:agreed_minor-sum(nodes.map(n=>n.payment_amount_minor))}
  contractRows.push(row)
  if(!currencyRows.has(contract.currency))currencyRows.set(contract.currency,{currency:contract.currency,contract_amount_minor:0,receivable_minor:0,received_minor:0,refunded_minor:0,net_received_minor:0,invoiced_minor:0,credited_minor:0,net_invoiced_minor:0,outstanding_minor:0,due_minor:0,pending_invoice_minor:0,unallocated_received_minor:0,unknown_contracts:0,unknown_milestones:0})
  const currency=currencyRows.get(contract.currency)
  if(agreed_minor===null){currency.unknown_contracts++;alert(contract,effective?'合同金额尚未明确，欠款金额无法计算。':'合同仍为草稿，金额不计入已签约应收。','unknown')}
  else{for(const key of ['contract_amount_minor','receivable_minor'])currency[key]=safeAdd(currency[key],agreed_minor);currency.outstanding_minor=safeAdd(currency.outstanding_minor,row.outstanding_minor)}
  for(const [key,value] of Object.entries(money))currency[key]=safeAdd(currency[key],value)
  currency.unallocated_received_minor=safeAdd(currency.unallocated_received_minor,unallocated_received_minor)
  if(unallocated_received_minor>0&&nodes.length)alert(contract,'合同有 '+moneyText(unallocated_received_minor)+' '+contract.currency+' 实际净到账尚未分配节点，请先核对节点关联。','attention',false)
  if(contract.status==='draft'&&signed)alert(contract,'合同有待确认的修订；金额统计仍按最近一次已签署版本。','attention','sign')
  if(contract.status==='terminated'&&row.outstanding_minor>0)alert(contract,'合同已登记终止，仍有未结金额；终止不自动减免应收。','risk',false)
  if(agreed_minor!==null&&money.net_received_minor>agreed_minor)alert(contract,'实际净到账高于已签约金额，请核对超收、变更或关联。','risk',false)
  if(agreed_minor!==null&&money.net_invoiced_minor>agreed_minor)alert(contract,'实际净开票高于已签约金额，请核对重复开票、变更或关联。','risk',false)
  if(row.unallocated_minor<0)alert(contract,'节点约定收款合计超过当前已签约金额，请核对合同与节点版本。','risk',false)
  if(!effective&&(money.received_minor||money.invoiced_minor))alert(contract,'已有实际到账或开票，但尚无已签署合同登记，请核对依据。','risk')
  for(const node of nodes){
   const nodeRows=children.filter(item=>nodeFamily(item)===node.family_id),nodeMoney=totals(nodeRows)
   if(node.payment_amount_minor===null){currency.unknown_milestones++;alert(node,'收款节点金额尚未明确，到期应收无法完整计算。','unknown',false)}
   if(effective&&node.payment_amount_minor!==null&&node.due_date&&node.due_date<as_of&&nodeMoney.net_received_minor<node.payment_amount_minor){const due=node.payment_amount_minor-nodeMoney.net_received_minor;currency.due_minor=safeAdd(currency.due_minor,due);const plan=nodeRows.find(item=>item.kind==='receipt'&&item.status==='planned');alert(plan||node,unallocated_received_minor>0?'节点约定收款日期已过，关联余额 '+moneyText(due)+' '+node.currency+' 尚未核销；合同另有 '+moneyText(unallocated_received_minor)+' '+node.currency+' 未分配到账，请先核对关联，不能直接视作未收。':'约定收款日期已过，尚有 '+moneyText(due)+' '+node.currency+' 未登记到账。','risk',plan?'receive':false)}
   if(node.delivery_due_date&&node.delivery_due_date<as_of&&!['delivered','accepted'].includes(node.status))alert(node,'约定交付日期已过，尚未登记实际交付。','risk','deliver')
   if(node.invoice_required===true&&!nodeRows.some(item=>item.kind==='invoice'&&item.status!=='void'))alert(node,'此节点明确约定需开票，尚未登记开票安排或实际发票。','attention',false)
   if(node.invoice_required===true&&node.invoice_due_date&&node.invoice_due_date<as_of&&node.payment_amount_minor!==null&&nodeMoney.net_invoiced_minor<node.payment_amount_minor)alert(node,'约定开票日期已过，实际净开票尚未覆盖节点约定金额。','risk',false)
  }
  for(const plan of children.filter(item=>item.kind==='invoice'&&item.status==='planned')){
   if(plan.amount_minor!==null)currency.pending_invoice_minor=safeAdd(currency.pending_invoice_minor,plan.amount_minor)
   if(plan.due_date&&plan.due_date<as_of)alert(plan,'开票计划日期已过，尚未登记实际开票。','risk','issue')
  }
 }
 return {as_of,currencies:[...currencyRows.values()].sort((a,b)=>a.currency.localeCompare(b.currency)),contracts:contractRows,alerts,notice:'仅统计当前空间已登记的合同、履约、实际到账和发票；按币种分别计算，金额单位为分。outstanding_minor为合同总欠款，due_minor为明确节点关联的到期余额，有unallocated_received_minor时须先核对节点分配，不能直接称为未收。as_of仅用于判断约定日期，不是历史余额快照。草稿与未知不当零；未读取原件，不代替财务税务核对。'}
}
export function readCommercial(store,project_id,options={}){const items=readCommercialRecords(store,project_id);return {items,current:items.filter(row=>row.current),summary:summarizeCommercial(items,options)}}
export function portfolioCommercial(summaries){
 const currencies=new Map()
 for(const summary of summaries)for(const row of summary?.currencies||[]){if(!currencies.has(row.currency))currencies.set(row.currency,{...row});else{const target=currencies.get(row.currency);for(const key of Object.keys(row))if(key!=='currency')target[key]=safeAdd(target[key],row[key])}}
 return {currencies:[...currencies.values()],alerts:summaries.flatMap(summary=>summary?.alerts||[]),notice:'各币种独立汇总；outstanding_minor为合同总欠款，due_minor为明确节点关联的到期余额，有unallocated_received_minor时先核对节点分配。未知合同与节点金额单独计数；不含未登记原件。'}
}
