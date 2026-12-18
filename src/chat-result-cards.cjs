// Human result cards stay beside the current Harness conversation.
const React=require('react'),{useEffect,useRef,useState}=React,h=React.createElement
const buttonStyle={font:'inherit',border:'1px solid #c5ccd9',borderRadius:6,padding:'7px 10px',background:'#fff',color:'#303f58',cursor:'pointer'}
const fieldStyle={font:'inherit',border:'1px solid #c5ccd9',borderRadius:5,padding:'6px 8px',background:'#fff',color:'#273348',maxWidth:'100%'}
const actionNames={sign:'登记已签署',terminate:'登记合同终止',start:'登记开始履约',deliver:'登记实际交付',accept:'登记实际验收',cancel:'登记节点取消',receive:'登记实际到账',issue:'登记实际开票',refund:'登记实际退款',credit:'登记实际红冲',void:'登记作废',allocate:'关联付款节点'}
const dateFields={sign:['signed_on','实际签署日期'],terminate:['terminated_on','实际终止日期'],receive:['received_on','实际到账日期'],issue:['issued_on','实际开票日期'],allocate:['actual_on','本次关联日期']}
const statuses={draft:'草稿',signed:'已签署',terminated:'已终止',planned:'计划',in_progress:'履行中',delivered:'已交付',accepted:'已验收',cancelled:'已取消',received:'已到账',refunded:'已退款',issued:'已开票',credited:'已红冲',void:'已作废'}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const pathOf=file=>typeof file==='string'?file:file?.path
const localPath=path=>typeof path==='string'&&path!==''&&!/^(?:[\\/]|[a-z]:)/i.test(path)&&!path.split(/[\\/]/).includes('..')
const money=record=>{const minor=record.kind==='milestone'?record.payment_amount_minor:record.amount_minor,major=record.kind==='milestone'?record.payment_amount:record.amount;return minor==null&&major==null?'金额待明确':String(record.currency||'')+' '+Number(minor==null?major:minor/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})}
function identity(card,scopeKey){return [scopeKey,card.kind,card.record_id,card.commercial_action||'',card.record?.version||'',...(card.kind==='delivery_package'?[card.readiness?.packages?.length||0]:[])].join(':')}
function initial(card){
 if(card.kind==='delivery_package')return {paths:(card.readiness?.files||[]).filter(file=>file.exists&&localPath(file.path)).map(file=>file.path)}
 const action=card.commercial_action,record=card.record||{},[dateKey]=dateFields[action]||['actual_on'];const result={[dateKey]:today(),evidence:'',evidence_path:''}
 if(action==='refund'||action==='credit')result.amount=''
 if(action==='issue'||action==='credit')result.invoice_no=''
 if(action==='allocate')result.milestone_id=record.milestone_id||''
 if(action==='accept'&&(!record.deliverable||!record.acceptance))result.actual_acceptance_scope=''
 return result
}
function savedDraft(key,defaults){
 try{const stored=JSON.parse(globalThis.localStorage?.getItem(key)||'null');if(!stored||typeof stored!=='object'||Array.isArray(stored))return {fields:defaults,restored:false};const clean={...defaults};for(const name of Object.keys(defaults)){const value=stored[name];if(name==='paths'&&Array.isArray(value)&&value.every(localPath))clean[name]=[...new Set(value)];else if(typeof value==='string')clean[name]=value;}return {fields:clean,restored:true}}catch{return {fields:defaults,restored:false}}
}
function ChatResultCard(props){return h(BoundResultCard,{...props,key:identity(props.card,props.scopeKey)})}
function BoundResultCard({card,scopeKey,files=[],revision,locked=false,onSubmit,onRefresh,onDismiss,onPreview}){
 const draftKey='fde-workshop-chat-result:'+identity(card,scopeKey),[draft]=useState(()=>savedDraft(draftKey,initial(card))),[fields,setFields]=useState(draft.fields),[checked,setChecked]=useState(false),[expanded,setExpanded]=useState(false),[preview,setPreview]=useState(null),[previewError,setPreviewError]=useState(''),[query,setQuery]=useState(''),[submitting,setSubmitting]=useState(false),[submitError,setSubmitError]=useState('')
 const alive=useRef(true),sequence=useRef(0),inflight=useRef(false)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;sequence.current++}},[])
 useEffect(()=>{setChecked(false);sequence.current++;setPreview(null);setPreviewError('')},[card.id,card.revision,revision])
 useEffect(()=>{try{globalThis.localStorage?.setItem(draftKey,JSON.stringify(fields))}catch{}},[draftKey,fields])
 const update=(name,value)=>{setFields(prior=>({...prior,[name]:value}));setChecked(false);setSubmitError('');if(name==='evidence_path'){sequence.current++;setPreview(null);setPreviewError('')}}
 const isPackage=card.kind==='delivery_package',action=card.commercial_action,record=card.record||{},readiness=card.readiness||{},stale=card.stale||card.revision!==revision,disabled=locked||submitting,title=isPackage?'核对并生成交接材料':actionNames[action]||card.title||'核对本次结果'
 const requiredFiles=(readiness.files||[]).filter(file=>file.required===true),projectFiles=files.map(pathOf).filter(localPath),available=new Set([...projectFiles,...(readiness.files||[]).filter(file=>file.exists).map(pathOf).filter(localPath)]),chosen=isPackage?[...new Set([...(fields.paths||[]).filter(path=>available.has(path)),...requiredFiles.filter(file=>file.exists&&localPath(file.path)).map(pathOf)])]:[]
 const missing=isPackage?readiness.missing||[]:[],blocked=isPackage?readiness.can_package!==true||requiredFiles.some(file=>!file.exists||!localPath(file.path))||chosen.length===0:!actionNames[action]||action==='sign'&&(!record.customer||record.amount_minor==null&&record.amount==null)||['receive','issue'].includes(action)&&!(record.amount_minor>0||Number(record.amount)>0)
 const control=(name,label,{required=false,multiline=false,type='text'}={})=>h('label',{style:{display:'block',fontSize:12,margin:'8px 0'}},label,h(multiline?'textarea':'input',{name,'aria-label':label,type:multiline?undefined:type,value:fields[name]||'',required,disabled,onChange:event=>update(name,event.target.value),...(name==='amount'?{inputMode:'decimal',pattern:'(?:0|[1-9]\\d{0,12})(?:\\.\\d{1,2})?',placeholder:'本次实际冲减金额'}:{}),style:{...fieldStyle,display:'block',width:'100%',boxSizing:'border-box',marginTop:4,minHeight:multiline?60:undefined}}))
 const previewFile=async path=>{if(!localPath(path)||!onPreview)return;const current=++sequence.current;setPreview(null);setPreviewError('');try{const content=await onPreview(path);if(alive.current&&sequence.current===current)setPreview({path,content:String(content??'')})}catch(error){if(alive.current&&sequence.current===current)setPreviewError(error.message||'该原件暂时无法读取，请核对当前项目与文件。')}}
 const evidencePicker=!isPackage?h('details',{style:{margin:'10px 0'}},h('summary',{style:{cursor:'pointer',fontSize:12,color:'#596e8b'}},'选择并预览依据文件（可选）'),control('evidence_path','本项目证据相对路径'),h('input',{type:'search','aria-label':'筛选结果卡证据',value:query,disabled,onChange:event=>setQuery(event.target.value),placeholder:'搜索项目文件',style:{...fieldStyle,width:'100%',boxSizing:'border-box',margin:'4px 0'}}),h('select',{'aria-label':'选择结果卡证据',value:fields.evidence_path||'',disabled,onChange:event=>update('evidence_path',event.target.value),style:{...fieldStyle,width:'100%',marginBottom:6}},h('option',{value:''},'请选择项目内依据文件'),fields.evidence_path&&!projectFiles.includes(fields.evidence_path)?h('option',{value:fields.evidence_path},fields.evidence_path):null,projectFiles.filter(path=>!query||path.toLowerCase().includes(query.toLowerCase())).slice(0,100).map(path=>h('option',{key:path,value:path},path))),h('button',{type:'button',disabled:disabled||!localPath(fields.evidence_path)||!onPreview,onClick:()=>previewFile(fields.evidence_path),style:buttonStyle},'预览依据文件')):null
 const packageFiles=isPackage?h('details',{style:{margin:'10px 0'}},h('summary',{style:{cursor:'pointer',fontSize:12,color:'#596e8b'}},'已带入 '+chosen.length+' 份项目原件 · 展开核对'),h('p',{style:{fontSize:11,color:'#687b94'}},'固定范围、实现及实际通过依据一并带入；补充资料按需选择。'),(readiness.files||[]).map(file=>h('div',{key:file.path,style:{fontSize:12,padding:'5px 0',borderBottom:'1px solid #e0e6ef'}},h('label',{style:{display:'flex',gap:6,alignItems:'flex-start'}},h('input',{type:'checkbox','aria-label':'交接资料：'+file.path,checked:chosen.includes(file.path),disabled:disabled||!file.exists||file.required===true,onChange:event=>update('paths',event.target.checked?[...(fields.paths||[]),file.path]:(fields.paths||[]).filter(path=>path!==file.path))}),h('span',null,file.label||file.path,file.required?' · 固定必需':'',!file.exists?' · 原件不可用':'')),h('small',{style:{display:'block',fontSize:10,color:'#7b8aa0',overflowWrap:'anywhere',margin:'2px 0 4px 19px'}},file.path),file.exists&&localPath(file.path)&&onPreview?h('button',{type:'button',disabled,onClick:()=>previewFile(file.path),style:{...buttonStyle,fontSize:11,padding:'2px 6px',marginLeft:19}},'预览此原件'):null)),projectFiles.some(path=>!(readiness.files||[]).some(file=>file.path===path))?h('details',null,h('summary',{style:{fontSize:12,cursor:'pointer',marginTop:8}},'另选本项目补充资料'),projectFiles.filter(path=>!(readiness.files||[]).some(file=>file.path===path)).map(path=>h('label',{key:path,style:{display:'flex',gap:6,alignItems:'flex-start',fontSize:11,margin:'6px 0',overflowWrap:'anywhere'}},h('input',{type:'checkbox','aria-label':'补充交接资料：'+path,checked:chosen.includes(path),disabled,onChange:event=>update('paths',event.target.checked?[...(fields.paths||[]),path]:(fields.paths||[]).filter(value=>value!==path))}),path))):null):null
 let commercialFields=null
 if(!isPackage){const [dateKey,dateLabel]=dateFields[action]||['actual_on','实际发生日期'];const milestones=card.milestones||[];commercialFields=h(React.Fragment,null,
  h('p',{'aria-label':'经营原事项摘要',style:{fontSize:12,margin:'4px 0 10px',lineHeight:1.7}},(statuses[record.status]||record.status||'待核对')+(record.version?' · v'+record.version:'')+' · '+money(record)),
  record.kind==='contract'&&record.customer?h('p',{style:{fontSize:11,color:'#687b94',margin:'3px 0'}},'客户：'+record.customer+(record.contract_no?' · 合同编号：'+record.contract_no:'')):null,
  blocked?h('p',{role:'alert',style:{fontSize:12,color:'#8e553b'}},!actionNames[action]?'此办理动作暂不可用，请在当前对话重新准备。':action==='sign'?'签署前还需补齐客户与合同金额。请在当前对话告诉助手补充原合同，核对保存后继续。':'实际金额仍未明确。请在当前对话补充原收款或开票计划金额，再登记结果。'):null,
  control(dateKey,dateLabel,{required:true,type:'date'}),
  action==='refund'||action==='credit'?control('amount',action==='refund'?'本次实际退款金额':'本次实际红冲金额',{required:true}):null,
  action==='issue'||action==='credit'?control('invoice_no',action==='credit'?'红冲发票号码':'实际发票号码',{required:true}):null,
  action==='accept'&&(!record.deliverable||!record.acceptance)?control('actual_acceptance_scope','本次实际验收内容与判据',{required:true,multiline:true}):null,
  action==='allocate'?h(React.Fragment,null,h('label',{style:{display:'block',fontSize:12,margin:'8px 0'}},'对应付款节点',h('select',{name:'milestone_id','aria-label':'对应付款节点',value:fields.milestone_id||'',disabled,onChange:event=>update('milestone_id',event.target.value),style:{...fieldStyle,width:'100%',marginTop:4}},h('option',{value:''},'暂不关联节点'),fields.milestone_id&&!milestones.some(node=>node.id===fields.milestone_id)?h('option',{value:fields.milestone_id},'原关联节点（请核对）'):null,milestones.map(node=>h('option',{key:node.id,value:node.id},node.title||node.name||'本项目付款节点')))),h('p',{style:{fontSize:11,color:'#687b94'}},'金额、原实际日期与依据保留。'+(card.related_adjustments?'同时调整 '+card.related_adjustments+' 项有效退款或红冲的节点关联。':'仅调整这笔记录的节点关联。'))):null,
  control('evidence',action==='allocate'?'本次关联依据与核对结论':'本次事实与核对依据',{required:true,multiline:true}),evidencePicker)}
 async function submit(event){event.preventDefault();if(!checked||stale||blocked||disabled||inflight.current||!event.currentTarget.checkValidity())return;inflight.current=true;setSubmitting(true);setSubmitError('');try{await onSubmit(isPackage?{paths:chosen}:{...fields})}catch(error){if(alive.current)setSubmitError(error.message||'本次保存未成功，输入已保留，请核对后重试。')}finally{inflight.current=false;if(alive.current)setSubmitting(false)}}
 return h('section',{'aria-label':isPackage?'当前对话交接材料核对':'当前对话经营结果核对','data-chat-result-card':card.kind,style:{display:'flex',flexDirection:'column',flexShrink:0,minHeight:0,maxHeight:expanded?'min(40vh,360px)':undefined,overflowWrap:'anywhere',overflow:'auto',overscrollBehavior:'contain',borderBottom:'1px solid #d7dce5',background:'#f1f4f8'}},
  h('header',{style:{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:10,padding:'10px 12px',flexShrink:0}},h('div',{style:{minWidth:0}},h('strong',{style:{display:'block',fontSize:13,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:expanded?'normal':'nowrap'}},title+' · '+(card.name||record.title||record.name||'原事项')),h('p',{hidden:!expanded,style:{margin:'4px 0 0',fontSize:11,color:'#667991'}},card.project_name||'当前项目',card.fixed_contract?' · 合同：'+card.fixed_contract:'',card.fixed_build?' · 固定实现：'+card.fixed_build:'')),h('button',{type:'button','aria-expanded':expanded,onClick:()=>setExpanded(value=>!value),style:{...buttonStyle,whiteSpace:'nowrap',padding:'2px 7px',fontSize:11}},expanded?'收起核对':'展开核对')),
  h('form',{hidden:!expanded,onSubmit:submit,style:{display:expanded?'flex':'none',flexDirection:'column',minHeight:0,overflow:'visible'}},
   h('div',{'aria-label':'本次结果核对内容','data-result-card-scroll':true,style:{overflow:'auto',minHeight:88,padding:'0 12px 8px',flex:'1 1 auto',overscrollBehavior:'contain'}},
    stale?h('p',{role:'alert',style:{fontSize:12,color:'#8e4033'}},'项目已有新记录，本次输入保留。请重新核对当前事项。',h('button',{type:'button',disabled,onClick:onRefresh,style:{...buttonStyle,fontSize:11,marginLeft:5}},'重新核对当前事项')):null,
    draft.restored?h('p',{style:{fontSize:11,color:'#687b94'}},'已恢复本机未提交输入；请重新核对本次事实与依据。'):null,
    card.fixed_requirements?.length?h('details',{style:{fontSize:11,marginBottom:8}},h('summary',{style:{cursor:'pointer'}},'已带入固定范围 · '+card.fixed_requirements.length+' 项'),h('ul',null,card.fixed_requirements.map((name,index)=>h('li',{key:index},name)))):null,
    isPackage?h(React.Fragment,null,blocked?h('div',{role:'alert',style:{fontSize:12,color:'#8e553b'}},h('strong',null,'交接材料还有缺项'),h('ul',null,missing.map((item,index)=>h('li',{key:index},typeof item==='string'?item:item.message||item.label||'原件待核对'))),!chosen.length&&!missing.length?h('p',null,'尚无可带入的项目原件，请先补齐。'):null,h('p',null,'请在当前对话继续补齐，完成后重新核对。')):h('p',{style:{fontSize:12}},'固定范围及实际通过依据已找到，可核对原件后生成本机材料包。'),packageFiles):commercialFields,
    previewError?h('p',{role:'alert',style:{fontSize:12,color:'#8e4033'}},previewError):null,
    preview?h('div',{'aria-label':'当前结果卡原件预览',style:{border:'1px solid #d7dce5',padding:8,marginTop:8,background:'#fff'}},h('small',{style:{overflowWrap:'anywhere'}},preview.path),h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:180,overflow:'auto',fontSize:11}},preview.content),h('button',{type:'button',onClick:()=>{sequence.current++;setPreview(null)},style:{...buttonStyle,fontSize:11,padding:'2px 6px'}},'收起原件预览')):null,
    submitError?h('p',{role:'alert',style:{fontSize:12,color:'#8e4033'}},submitError):null),
   h('footer',{'aria-label':'本次结果人工核对操作','data-result-card-actions':true,style:{flexShrink:0,borderTop:'1px solid #dce2eb',padding:'8px 12px 10px',background:'#fff'}},
    h('label',{style:{display:'flex',alignItems:'flex-start',gap:7,fontSize:11,marginBottom:8,lineHeight:1.7}},h('input',{type:'checkbox','aria-label':isPackage?'本人已核对交接范围与原件':'本人已核对经营事实与依据',checked,disabled:disabled||stale||blocked,onChange:event=>setChecked(event.target.checked)}),isPackage?'我已核对固定范围、所选原件及实际通过依据；本次只生成本机交接材料。':'我已核对本次实际事实、适用范围和依据；本次只登记结果或关联。'),
    h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},h('button',{type:'submit',disabled:disabled||stale||blocked||!checked,style:{...buttonStyle,fontSize:12,background:'#e5ebf4'}},submitting?'正在保存…':isPackage?'核对并生成交接材料':'核对并保存本次结果'),h('button',{type:'button',disabled,onClick:onDismiss,style:{...buttonStyle,fontSize:12}},'暂不办理')),
    h('p',{style:{fontSize:10,color:'#76869d',lineHeight:1.7,margin:'7px 0 0'}},isPackage?'生成材料不代表已向客户提交、获得客户确认或验收通过。':'这里只登记事实，不执行合同签署、转账或税务开票。'))))
}

// Review corrections are confined to a single server-supplied field. The
// native chat composer and the other draft cards are never overwritten.
function ReviewEditor({change,locked,stale,onCancel,onCorrect}){
 const fields=change.editable_fields
 const original=name=>(name.startsWith('practice.')?change.data.practice[name.slice(9)]:change.data[name])??''
 const [name,setName]=useState(fields[0].field)
 const [value,setValue]=useState(original(name))
 const field=fields.find(f=>f.field===name)
 const disabled=locked||stale||value.trim()===original(name)
 return h('form',{'aria-label':'调整这一项',style:{padding:12,marginTop:10,borderRadius:8,background:'#f3f7f5',fontSize:13},
  onSubmit:e=>{e.preventDefault();if(!disabled)onCorrect({field:name,value})}},
  h('label',null,'修改字段 ',h('select',{value:name,disabled:locked||stale,style:fieldStyle,onChange:e=>{const next=e.target.value;setName(next);setValue(original(next))}},
   fields.map(f=>h('option',{key:f.field,value:f.field},f.label)))),
  h(field.input==='date'?'input':'textarea',{...(field.input==='date'?{type:'date'}:{rows:3}),value,'aria-label':'拟改'+field.label,disabled:locked,readOnly:stale,onChange:e=>setValue(e.target.value),style:{...fieldStyle,display:'block',width:'100%',boxSizing:'border-box',margin:'8px 0'}}),
  h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},
   h('button',{type:'submit',disabled,style:buttonStyle},'重新校验整组'),
   h('button',{type:'button',disabled:locked,onClick:onCancel,style:buttonStyle},'取消调整')))
}

function ConflictChoices({conflicts,locked,onResolve}){
 return h('section',{'aria-label':'冲突字段核对',style:{padding:'8px 0',overflowWrap:'anywhere'}},
  conflicts.map(c=>h('div',{key:c.index+':'+c.field,style:{marginBottom:8}},
   h('strong',null,c.title+' · '+c.label),
   h('div',null,'起草时登记　'+(c.before||'未约定')),
   h('div',null,'原稿拟改　'+(c.proposed||'未约定')),
   h('div',null,'项目最新　'+(c.current||'未约定')))),
   h('p',null,'选择适用于以上冲突字段，重新校验后仍需你核对保存。'),
   h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},
     h('button',{type:'button',disabled:locked,onClick:()=>onResolve('latest'),style:buttonStyle},'采用项目最新值'),
     h('button',{type:'button',disabled:locked,onClick:()=>onResolve('draft'),style:buttonStyle},'保留原稿拟改值')))
}

function SaveReceipt({receipt,message}){
 const {records,remaining,next,unchanged}=receipt
 return h('details',{'aria-label':'项目保存回执',style:{fontSize:13,overflowWrap:'anywhere',maxHeight:'28vh',overflowY:'auto',color:'#225e51',padding:'2px 0'}},
  h('summary',{style:{cursor:'pointer'}},message+' 已登记 '+records.length+' 项。'+(remaining.project?'本项目另有 '+remaining.project+' 份待核。':'')+(next?'下次复查 '+next.follow_up_on+' · '+next.title:'')),
  h('ul',{style:{paddingLeft:18}},records.map(record=>h('li',{key:record.revision},
   [record.title,record.version&&('版本 '+record.version),record.owner,record.follow_up_on||record.due].filter(Boolean).join(' · ')))),
  h('p',null,unchanged.join('，')+'。'),
  h('p',null,'保存后待核稿 · 本对话 '+remaining.conversation+' 份，本项目 '+remaining.project+' 份。'))
}
module.exports={ChatResultCard,ReviewEditor,ConflictChoices,SaveReceipt}
