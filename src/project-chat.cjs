const React=require('react')
const {ProjectIntake}=require('./project-intake.cjs')
const {ChatResultCard,ReviewEditor,ConflictChoices,SaveReceipt}=require('./chat-result-cards.cjs')
const {ComposerSuggestionsBoundary,composingKey}=require('./composer-suggestions.cjs')
const {useEffect,useRef,useState}=React,h=React.createElement
const buttonStyle={font:'inherit',border:'1px solid #c5ccd9',borderRadius:6,padding:'7px 11px',background:'#fff',color:'#303f58',cursor:'pointer'}
const fieldStyle={font:'inherit',border:'1px solid #c5ccd9',borderRadius:5,padding:'6px 9px',background:'#fff',color:'#273348',maxWidth:'100%'}
const names={engagement:'明确本期目标',note:'记录项目推进',task:'安排下一步',task_arrangement:'调整行动安排',requirement:'整理需求',requirement_version:'新增需求版本',iteration:'安排本轮实现',iteration_revision:'调整本轮范围',build:'登记本次实现',context:'更新项目介绍',decision_pending:'登记待决定事项',validation_plan:'安排验证',deployment_plan:'安排部署计划',delivery_preparation:'准备交付批次',create_task:'安排下一步',create_requirement:'整理需求',create_iteration:'安排本轮实现',create_build:'登记本次实现',record_progress_note:'记录项目推进',update_context:'更新项目介绍'}
const labels={
 report_type:'报告用途',sample_id:'样本编号',sample_input:'样本输入（脱敏）',expected_output:'预期结果',receiver:'拟接收人',support_owner:'异常接手人',rollback:'退出与回退办法',
 stage:'关注阶段',stage_basis:'判断依据',customer:'客户',contract_no:'合同编号',amount:'金额',currency:'币种',deliverable:'本节点交付物',acceptance:'验收条件',payment_amount:'约定收款金额',delivery_due_date:'交付期限',due_date:'约定收款或开票日期',invoice_required:'是否约定开票',invoice_due_date:'约定开票日期',engagement_status:'本期状态',delivery_endpoint:'本期交付终点',engagement_goal:'本期目标',success_criteria:'结束条件',cycle_name:'本期名称',name:'名称',title:'事项',summary:'内容',note:'说明',goal:'业务目标',scope:'本轮范围',scopeVersion:'范围版本',remaining:'暂不覆盖',owner:'负责人',due:'约定节点',status:'状态',version:'版本',environment:'环境',dataVersion:'输入资料版本',configVersion:'配置版本',evidence:'依据',next_milestone:'下一步',adoption:'实际使用',reuse:'复用情况'}
const referenceLabels={version:['内容版本','版本'],dataVersion:['资料版本','输入资料版本'],status:['保存后的状态','状态']}
function Change({change,children}){
 const data=change.data||change.payload||{},heading=change.object_name||data.name||data.title||'项目修改',verb=change.label||names[change.kind]||'修改项目'
 const differences=change.before_after||[],compared=new Set(differences.map(row=>row.field))
 const changedLabels=new Set(differences.map(d=>d.label))
 const references=(change.references||[]).filter(row=>!changedLabels.has(row.label)),rows=[...references,...Object.entries(data).filter(([key,value])=>labels[key]&&!compared.has(key)&&value!==''&&value!==undefined&&value!==null&&!['name','title','practice'].includes(key)&&!references.some(row=>(referenceLabels[key]||[labels[key]]).includes(row.label)&&String(row.value)===String(value))).map(([key,value])=>({label:labels[key],value:String(value)}))]
 const content=list=>h('dl',{style:{margin:'7px 0 0',fontSize:12,lineHeight:1.7}},list.map((row,index)=>h('div',{key:index,style:{marginTop:5}},h('dt',{style:{color:'#6d7584'}},row.label),h('dd',{style:{margin:0,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},row.value))))
 const fixed=rows.filter(row=>references.includes(row)&&!['保存后的状态','负责人','约定节点'].includes(row.label)),changed=rows.filter(row=>!fixed.includes(row));
 return h('li',{style:{margin:'10px 0',padding:'10px 12px',border:'1px solid #d7dce5',borderRadius:6}},h('strong',null,verb+' · '+heading),
  change.source_quote?h('details',null,h('summary',{style:{cursor:'pointer',fontSize:12,color:'#08695b'}},'对照本对话原话'),h('blockquote',{style:{margin:'5px 0',fontSize:13,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},change.source_quote)):null,
  differences.length?h('table',{'aria-label':'本次拟调整对照',style:{width:'100%',fontSize:12,marginTop:10,textAlign:'left',borderCollapse:'collapse',tableLayout:'fixed'}},h('thead',null,h('tr',null,['调整项','当前登记','本次拟调整'].map(label=>h('th',{key:label,scope:'col',style:{fontWeight:500,color:'#6d7584',padding:'5px 3px'}},label)))),h('tbody',null,differences.map(row=>h('tr',{key:row.field},[row.label,row.before,row.after].map((value,index)=>h('td',{key:index,style:{padding:'6px 3px',verticalAlign:'top',borderTop:'1px solid #e0e5ee',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},value)))))):null,content(changed),change.professional_preview?h(ProfessionalPreview,{preview:change.professional_preview}):null,fixed.length?h('details',null,h('summary',{style:{cursor:'pointer',fontSize:12,marginTop:8}},'已带入的关联与条件'),content(fixed)):null,children)
}
const professionalLabels={name:'姓名／方案',organization:'组织',role:'角色',responsibility:'职责',influence:'影响力',contact:'联系信息',decision_scope:'决策范围',authority_note:'权限说明',authority_status:'权限核实',next_action:'下一步联系',currency:'币种',items:'明细',quantity:'数量',unit:'单位',unit_price:'单价',cadence:'发生周期',months:'月数',contingency_pct:'预留比例（%）',pricing:'报价方式',method:'计价方法',rate_pct:'加成／毛利率（%）',discount_pct:'折扣（%）',tax_pct:'税率（%）',assumptions:'假设',source:'来源',criteria:'评估维度',key:'维度',title:'名称',weight:'权重',options:'候选场景',scores:'评分',score:'得分',evidence:'依据',gates:'前提条件',status:'状态',context:'评估范围',complete:'输入完整',missing_inputs:'待补信息',subtotal:'小计',known_subtotal:'已知小计',total:'合计',total_cost:'总成本',quote:'报价',notice:'说明',notices:'说明',warnings:'需核对',eligible:'前提满足',ranking:'供人工复核的排序',result:'结果'}
function ProfessionalValue({value,label}){
 if(value===null||value===undefined)return h('span',null,'待补充')
 if(Array.isArray(value))return h('div',null,value.map((entry,index)=>h('div',{key:index,style:{padding:'6px 0',borderBottom:'1px solid #e2e7ef'}},h(ProfessionalValue,{value:entry,label}))))
 if(typeof value==='object')return h('dl',{style:{fontSize:12,margin:'5px 0',lineHeight:1.7}},Object.entries(value).map(([key,entry])=>h('div',{key,style:{margin:'5px 0'}},h('dt',{style:{color:'#68768b'}},professionalLabels[key]||key),h('dd',{style:{margin:'0 0 0 10px',overflowWrap:'anywhere'}},h(ProfessionalValue,{value:entry,label:key})))))
 const words={high:'高',medium:'中',low:'低',unknown:'待核实',met:'满足',not_met:'不满足',once:'一次性',monthly:'每月',cost:'按成本',markup:'成本加成',margin:'目标毛利'}
 return h('span',null,typeof value==='boolean'?(value?'是':'否'):words[value]||String(value))
}
function ProfessionalPreview({preview}){
 const result=preview.calculation_result,cellStyle={padding:'7px 5px',borderBottom:'1px solid #e0e6ef',textAlign:'left',verticalAlign:'top'},table=(headings,rows)=>h('table',{style:{width:'100%',fontSize:12,borderCollapse:'collapse'}},h('thead',null,h('tr',null,headings.map((title,i)=>h('th',{key:i,scope:'col',style:cellStyle},title)))),h('tbody',null,rows.map((row,i)=>h('tr',{key:i},row.map((value,j)=>h('td',{key:j,style:cellStyle},value))))));
 const amounts={known_base_cost:'已知成本小计',base_cost:'总成本',contingency:'预留金额',cost_with_contingency:'含预留成本',price_before_discount:'折扣前定价',discount:'折扣金额',net_price:'未税报价',tax:'税额',gross_price:'含税报价'};
 const missing=result?.missing_inputs||[],longBody=(preview.body?.length||0)>400;
 const [expanded,setExpanded]=useState(!longBody&&!result&&!preview.stakeholder);
 return h('section',{'aria-label':'专业成果审核预览',style:{marginTop:10}},preview.body_html?h('details',{open:expanded,onToggle:event=>setExpanded(event.currentTarget.open),'data-review-body':true},h('summary',{style:{fontSize:12,cursor:'pointer',margin:'7px 0'}},longBody?'查看完整内容与依据 · '+preview.body.length+' 字':preview.practice?'核对工作成果与依据':result||preview.stakeholder?'查看补充说明正文':'阅读报告正文'),h('div',{style:{fontSize:12,lineHeight:1.8,overflowWrap:'anywhere'},dangerouslySetInnerHTML:{__html:preview.body_html}})):null,preview.stakeholder?h(ProfessionalValue,{value:preview.stakeholder}):null,result?h('div',null,h('strong',{style:{fontSize:12}},'服务端复算结果'),result.kind==='cost'?table(['金额项目','人民币（元）'],Object.entries(result.totals||{}).filter(([key])=>(key!=='known_base_cost'||!result.cost_complete)&&(result.normalized?.pricing?.method!=='cost'||['known_base_cost','base_cost','contingency','cost_with_contingency'].includes(key))).map(([key,value])=>[amounts[key]||key,value===null?(result.tax_status==='not_specified'&&['tax','gross_price'].includes(key)?'未指定税率，未计税':'待补充'):value])):table(['场景','证据完整得分','前提条件'],(result.options||[]).map(option=>[option.name,option.weighted_score??'尚有缺项',({ready:'已满足，供本人评审',blocked:'未满足',unknown:'待核实',not_defined:'尚未定义'})[option.gate_status]||'待核实'])),missing.length?h('div',null,h('p',{style:{fontSize:12}},'本次仍需补充：'),h('ul',{style:{fontSize:12}},missing.map((item,i)=>h('li',{key:i},item.label||'输入待补充')))):null,(result.notices||[]).length?h('ul',{style:{fontSize:11,color:'#6c7788'}},result.notices.map((notice,i)=>h('li',{key:i},notice))):null,h('p',{style:{fontSize:11,color:'#6c7788'}},'测算与排序仅供本人核对，不构成报价承诺或项目决定。'),h('details',null,h('summary',{style:{fontSize:12,cursor:'pointer'}},'核对本次计算输入与公式'),h(ProfessionalValue,{value:preview.calculation_input}),h('p',{style:{fontSize:11}},result.formula),result.rounding?h('p',{style:{fontSize:11}},result.rounding):null)):null)
}

function CandidateReview({candidates,revision,locked,agents=[],reviewing,focusCandidateId='',onApply,onReject,onRecheck,recheck,onLater}){
 const [editing,setEditing]=useState(null)
 useEffect(()=>{if(recheck?.replaced_id){setSelectedId(recheck.candidate_id);setEditing(null)}},[recheck?.candidate_id,recheck?.replaced_id])
 const [selectedId,setSelectedId]=useState(focusCandidateId||candidates[0]?.id||'')
 useEffect(()=>{if(focusCandidateId)setSelectedId(focusCandidateId)},[focusCandidateId])
 const candidate=candidates.find(row=>row.id===selectedId)||candidates.find(row=>row.id===focusCandidateId)||candidates[0]
 const reading=useRef(null),cancelledEdit=useRef(null)
 const editIndex=editing&&editing.id===candidate?.id?editing.index:null
 React.useLayoutEffect(()=>{
  if(!reviewing||!reading.current)return
  const region=reading.current,panel=region.closest('[data-candidate-review]')
  if (cancelledEdit.current!=null){
   const button=region.querySelector('[data-adjust-change="'+cancelledEdit.current+'"]')
   cancelledEdit.current=null
   if(button&&!button.disabled){button.focus();return}
  }
  // Keep the native selector's focus when the user compares several drafts.
  if(panel.querySelector('[data-review-header] select')===region.ownerDocument.activeElement)return
  const field=region.querySelector('form select')
  if(field)field.focus()
  else region.focus({preventScroll:true})
 },[reviewing,candidate?.id,candidate?.revision,editIndex])
 if(!candidate)return null
 const stale=candidate.revision!==revision
 const escape=event=>{
  if(!onLater||locked||event.key!=='Escape'||event.defaultPrevented||composingKey(event)||event.target.closest('input,select'))return
  event.preventDefault();event.stopPropagation();onLater()
 }
 const checked=recheck?.candidate_id===candidate.id&&recheck?.revision===revision?recheck:null
 return h('aside',{'aria-label':'待确认的项目修改',hidden:!reviewing,'data-candidate-review':true,onKeyDown:escape,style:{overflowWrap:'anywhere',display:reviewing?'flex':'none',flex:'1 1 0%',flexDirection:'column',minWidth:0,minHeight:0,overflow:'hidden',background:'#f3f5f9'}},
  h('header',{'data-review-header':true,style:{flexShrink:0,padding:'10px 16px',borderBottom:'1px solid #d7dce5'}},h('h2',{style:{fontSize:15,margin:0}},'当前对话待你确认的修改'),h('p',{style:{margin:'3px 0 0',fontSize:12,color:'#687282'}},'核对内容后保存，原记录与历史保留。'),candidates.length>1?h('label',{style:{display:'block',fontSize:12,marginTop:8}},'选择要核对的修改',h('select',{'aria-label':'选择要核对的修改',value:candidate.id,disabled:locked||editIndex!==null,onChange:event=>setSelectedId(event.target.value),style:{...fieldStyle,width:'100%',boxSizing:'border-box',marginTop:4}},candidates.map((row,index)=>h('option',{key:row.id,value:row.id},(index+1)+' / '+candidates.length+' · '+(row.title||'项目整理建议'))))):null),
  h('article',{key:candidate.id+':'+candidate.revision,'data-review-candidate':candidate.id,'data-review-focus':candidate.id===focusCandidateId?'true':undefined,style:{display:'flex',flexDirection:'column',flex:'1 1 0%',minHeight:0,minWidth:0,overflow:'hidden'}},
   h('div',{ref:reading,'aria-label':'本次修改详细内容','data-review-scroll':true,role:'region',tabIndex:0,style:{flex:'1 1 0%',minHeight:0,minWidth:0,overflow:'auto',overscrollBehavior:'contain',padding:'12px 16px'}},
    checked?h('section',{'aria-label':'对照项目变化',style:{padding:10,borderRadius:6,background:checked.rechecked?'#edf6ee':'#fff4e8',fontSize:12,lineHeight:1.65,marginBottom:10}},
     h('strong',null,checked.rechecked?'已重新校验，原稿待你核对':'原稿已保留，需先核对变化'),
     h('p',{style:{margin:'4px 0'}},checked.correction||checked.reason||'项目中的其他修改与本稿没有冲突。尚未保存这份修改。'),
     checked.conflicts?.length&&onRecheck?h(ConflictChoices,{conflicts:checked.conflicts,locked,onResolve:resolve=>onRecheck(candidate,false,{resolve})}):null,
     checked.updates.length?h('details',{open:true},h('summary',null,'起草后新增或修改了 '+checked.updates.length+' 项'),h('ul',null,checked.updates.map((item,index)=>h('li',{key:index},item)))):null):null,
    h('h3',{style:{fontSize:14,margin:'0 0 5px'}},candidate.title||'项目整理建议'),h('p',{style:{fontSize:11,color:'#6c7483',margin:'5px 0'}},'来自'+(agents.find(agent=>agent.id===candidate.profile)?.name||'项目助手')+'，由你确认后保存。'),candidate.summary?h('p',null,candidate.summary):null,(candidate.changes||[]).length>1?h('p',{style:{fontSize:12,color:'#5b6678'}},'一次核对保存 '+candidate.changes.length+' 项关联准备，系统维护身份与历史。'):null,h('ol',{style:{paddingLeft:20,marginBottom:0}},(candidate.changes||[]).map((change,index)=>h(Change,{key:index,change},
      onRecheck&&change.editable_fields?.length&&(!stale||editIndex===index)?(editIndex===index
       ?h(ReviewEditor,{change,locked,stale,onCancel:()=>{cancelledEdit.current=index;setEditing(null)},onCorrect:edit=>onRecheck(candidate,false,{edit:{index,...edit}})})
       :h('button',{type:'button','data-adjust-change':index,disabled:locked||editIndex!==null,onClick:()=>setEditing({id:candidate.id,index}),style:{...buttonStyle,fontSize:12,marginTop:10}},'调整这一项')):null))),
    candidate.unchanged?.length?h('p',{style:{fontSize:13,color:'#526960'}},'保持不变 · '+candidate.unchanged.join('，')):null),
   h('footer',{'aria-label':'本次修改审核操作','data-review-actions':true,style:{flexShrink:0,padding:'10px 16px',borderTop:'1px solid #d7dce5',background:'#fff',boxShadow:'0 -3px 12px #27334808'}},
    h('p',{title:candidate.title||'项目整理建议',style:{margin:'0 0 3px',fontSize:12,fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},'正在核对：'+(candidate.title||'项目整理建议')),
    stale?h('p',{role:'status',style:{margin:'3px 0 8px',fontSize:12,color:'#8d513c'}},editIndex!==null?'项目已更新。请复制要保留的修改，取消本次调整后再对照。':checked?.conflicts?.length?'请先选择要保留的值。':checked?.reason?'项目已更新，'+checked.reason+'。请带原稿回对话核对。':'项目已更新，原稿仍在。先对照变化，校验后再决定是否保存。'):h('p',{style:{margin:'0 0 8px',fontSize:11,color:'#687282'}},candidate.changes?.some(c=>c.kind==='professional_report')?'请展开核对正文与来源。报告会保存为项目草稿，本版核对与客户确认另行办理。':'请先阅读并核对上方内容，再保存这份修改。'),
    h('div',{style:{display:'flex',gap:6,flexWrap:'wrap',alignItems:'stretch'}},h('button',{type:'button',disabled:locked||stale||editIndex!==null,onClick:()=>onApply(candidate,false),style:{...buttonStyle,flex:'1 1 175px',maxWidth:'100%',fontSize:12,background:'#e5ebf4'}},'核对并保存这份修改'),h('button',{type:'button',disabled:locked||stale||editIndex!==null,onClick:()=>onApply(candidate,true),style:{...buttonStyle,flex:'1 1 175px',maxWidth:'100%',fontSize:12}},'保存并继续准备下一步'),onLater?h('button',{type:'button',disabled:locked,onClick:onLater,style:{...buttonStyle,fontSize:12}},'稍后再核'):null,h('button',{type:'button',disabled:locked||editIndex!==null,onClick:()=>onReject(candidate),style:{...buttonStyle,fontSize:12}},'暂不采用'),
     stale&&onRecheck?h('button',{type:'button',disabled:locked||editIndex!==null,onClick:()=>onRecheck(candidate,false),style:{...buttonStyle,fontSize:12}},'对照变化并重新校验'):null,
     stale&&onRecheck?h('button',{type:'button',disabled:locked||editIndex!==null,onClick:()=>onRecheck(candidate,true),style:{...buttonStyle,fontSize:12}},'带原稿回对话核对'):null))))

}

function FormalConfirmation(props){return ['commercial','delivery_package'].includes(props.card.kind)?h(ChatResultCard,props):h(StandardConfirmation,props)}
function StandardConfirmation({card,scopeKey,files=[],revision,locked,onSubmit,onRefresh,onDismiss,onPreview}){
 const draftKey='fde-workshop-confirmation:'+scopeKey+':'+card.kind+':'+card.record_id,record=card.record||{},isResult=['validation','build'].includes(card.kind)
 const [fields,setFields]=useState(()=>{
  let prior={}
  try{prior=JSON.parse(globalThis.localStorage?.getItem(draftKey)||'{}')}catch{}
  const handoff=card.kind==='delivery'?{receiver:record.receiver||'',support_owner:record.support_owner||'',rollback:record.rollback||'',receipt_conditions:record.receipt_conditions||'',acceptance:record.acceptance||'未验收',accepted_by:record.accepted_by||'',acceptance_evidence:record.acceptance_evidence||''}:{}
  return {status:card.kind==='task'?'已完成':['project','version'].includes(card.kind)?'':record.status||'',result:'',decider:record.decider||'',scope:record.scope||record.summary||'',environment:record.environment||'',data_version:record.dataVersion||'',config_version:record.configVersion||'',evidence:'',evidence_path:'',...handoff,...prior}
 })
 const sample=!!(record.sample_id||fields.sample_id||fields.sample_input||fields.expected_output||fields.actual_output)
 const signing=['已签收','附条件签收'].includes(fields.status)
 const accepting=['客户已确认','已交付','已完成'].includes(fields.status)
 const submit=event=>{
  event.preventDefault()
  if(!checked||stale||locked)return
  const payload={...fields}
  if(isResult){
   payload.actual_run=true
   payload.conditions_reviewed=true
   // Fixed samples are taken from the original plan by the server.
   if(record.sample_id)for(const name of ['sample_id','sample_input','expected_output'])delete payload[name]
  }
  if(card.kind==='delivery'){
   if(fields.status!=='附条件签收')delete payload.receipt_conditions
   if(!accepting)delete payload.acceptance
   if(!accepting||fields.acceptance==='未验收'){
    delete payload.accepted_by
    delete payload.acceptance_evidence
   }
  }
  onSubmit(payload)
 }
 const [checked,setChecked]=useState(false),[expanded,setExpanded]=useState(false),[preview,setPreview]=useState(''),[previewError,setPreviewError]=useState(''),[fileQuery,setFileQuery]=useState('')
 const alive=useRef(true),previewSequence=useRef(0)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;previewSequence.current++}},[])
 useEffect(()=>{setChecked(false);previewSequence.current++;setPreview('');setPreviewError('')},[card.id,card.revision,revision])
 useEffect(()=>{try{globalThis.localStorage?.setItem(draftKey,JSON.stringify(fields))}catch{}},[fields,draftKey])
 const update=(name,value)=>{
  setFields(old=>({...old,[name]:value}));setChecked(false)
  if(name==='evidence_path'){previewSequence.current++;setPreview('');setPreviewError('')}
 }
 const control=(name,label,required=false,multiline=false)=>h('label',{style:{display:'block',margin:'7px 0',fontSize:12}},label,h(multiline?'textarea':'input',{name,type:multiline?undefined:name==='completed_on'?'date':'text','aria-label':label,value:fields[name]||'',required,disabled:locked,onChange:event=>update(name,event.target.value),style:{...fieldStyle,width:'100%',boxSizing:'border-box',minHeight:multiline?64:undefined}}))
 const statuses={project:['进行中','本期完成','暂停','已结束'],version:['已确认','附条件确认','已批准','不通过','撤回','待确认'],decision:['待确认','附条件确认','已确认','不通过','撤回'],deployment:['计划','未部署','已部署','已回滚','停止','失败'],delivery:['待组包','已提交','已签收','附条件签收','客户已确认','已交付','已完成','拒绝','撤回']}
 const select=(name,label,values)=>h('label',{style:{display:'block',fontSize:12}},label,h('select',{name,'aria-label':label,required:true,value:fields[name],disabled:locked,onChange:event=>update(name,event.target.value),style:{...fieldStyle,width:'100%'}},h('option',{value:''},'请选择本次结论'),values.map(value=>h('option',{key:value,value},value))))
 const stale=card.stale||card.revision!==revision,previewFile=async()=>{const sequence=++previewSequence.current;setPreview('');setPreviewError('');try{const content=await onPreview(fields.evidence_path);if(alive.current&&sequence===previewSequence.current)setPreview(content)}catch(error){if(alive.current&&sequence===previewSequence.current)setPreviewError(error.message)}}
 return h('section',{'aria-label':'当前事项人工确认',style:{flexShrink:0,maxHeight:expanded?'min(40vh,360px)':undefined,overflow:'auto',padding:'10px 12px',background:'#f1f4f8',borderBottom:'1px solid #d7dce5'}},
  h('div',{style:{display:'flex',gap:8,alignItems:'center',justifyContent:'space-between'}},h('strong',{style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:expanded?'normal':'nowrap'}},card.title+' · '+card.name),h('button',{type:'button','aria-expanded':expanded,style:{...buttonStyle,padding:'2px 7px',whiteSpace:'nowrap'},onClick:()=>setExpanded(value=>!value)},expanded?'收起核对':'展开核对')),
  h('form',{hidden:!expanded,onSubmit:submit},
   h('p',{style:{margin:'6px 0',fontSize:12}},(card.project_name||'当前项目')+(card.fixed_build?' · 固定实现：'+card.fixed_build:'')+(card.fixed_requirements?.length?' · '+card.fixed_requirements.join('；'):'')),
   stale?h('p',{role:'alert',style:{fontSize:12,color:'#8e4033'}},'项目已有新记录，请保留本次输入并重新核对。',h('button',{type:'button',disabled:locked,onClick:onRefresh,style:buttonStyle},'重新核对当前事项')):null,
   isResult?select('result','本次实际检查结论',['未通过','部分通过','通过','受阻']):statuses[card.kind]?select('status',card.kind==='project'?'本期状态':'本次确认状态',statuses[card.kind]):null,
   card.kind==='project'?h('div',{'aria-label':'本期目标与结束条件',style:{fontSize:12}},h('p',null,'本期目标：'+(record.engagement_goal||'待明确')),h('p',null,'交付终点：'+(record.delivery_endpoint||'待明确')),h('p',null,'结束条件：'+(record.success_criteria||'待明确；请先告诉助手整理本期目标，再办理收尾。'))):null,
   card.kind==='version'||card.kind==='decision'?h('div',null,control('decider','本次确认角色',card.kind==='version'),h('details',null,h('summary',{style:{cursor:'pointer',fontSize:12}},'已带入的适用范围'),control('scope','适用范围与条件',true,true))):null,
   isResult?h('details',{open:!record.environment||!record.dataVersion||!record.configVersion},h('summary',{style:{cursor:'pointer',fontSize:12}},'核对本次环境、资料和配置'),control('environment','本次实际环境',true),control('data_version','本次资料版本',true),control('config_version','本次配置版本',true)):card.kind==='deployment'?control('environment','本次实际环境',true):null,
   isResult?h('details',{open:sample},h('summary',{style:{cursor:'pointer',fontSize:12}},record.sample_id?'核对原样本 · '+record.sample_id:'逐条核对样本（可选）'),
    record.sample_id?h('div',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12}},
     h('p',null,'样本输入（脱敏） · '+record.sample_input),h('p',null,'预期结果 · '+record.expected_output)):
     h(React.Fragment,null,control('sample_id','样本编号',sample),control('sample_input','样本输入（脱敏）',sample,true),control('expected_output','预期结果',sample,true)),
    control('actual_output','本次实际输出',sample,true)):null,
   card.kind==='delivery'?h(React.Fragment,null,
    control('receiver',signing?'实际签收人':'交接接收人',signing),
    fields.status==='附条件签收'?control('receipt_conditions','签收附带条件',true,true):null,
    h('details',null,h('summary',{style:{cursor:'pointer',fontSize:12}},'异常接手与回退办法'),control('support_owner','异常接手人'),control('rollback','退出与回退办法',false,true)),
    accepting?h(React.Fragment,null,select('acceptance','验收结论',['未验收','已验收','未通过']),
     fields.acceptance!=='未验收'?h(React.Fragment,null,control('accepted_by','验收人',true),control('acceptance_evidence','独立验收依据',true,true)):null):
     signing?h('p',{style:{fontSize:12}},'本次只记录签收，正式验收需单独核对。'):null):null,
   control('evidence','本次事实与核对结论',true,true),
   card.kind==='task'?control('completed_on',record.milestone?'关键节点实际完成日期':'实际完成日期（可选）',record.milestone===true):null,
   h('details',null,h('summary',{style:{cursor:'pointer',fontSize:12}},'选择并预览原始输出'),control('evidence_path','本项目证据相对路径'),h('input',{type:'search','aria-label':'筛选确认卡证据',value:fileQuery,onChange:event=>setFileQuery(event.target.value),style:{...fieldStyle,width:'100%',boxSizing:'border-box'},placeholder:'搜索文件'}),h('select',{'aria-label':'选择确认卡证据',value:fields.evidence_path,disabled:locked,onChange:event=>update('evidence_path',event.target.value),style:{...fieldStyle,width:'100%',margin:'6px 0'}},h('option',{value:''},'请选择项目内文件'),fields.evidence_path&&!files.filter(file=>!fileQuery||file.path.toLowerCase().includes(fileQuery.toLowerCase())).slice(0,100).some(file=>file.path===fields.evidence_path)?h('option',{value:fields.evidence_path},fields.evidence_path):null,files.filter(file=>!fileQuery||file.path.toLowerCase().includes(fileQuery.toLowerCase())).slice(0,100).map(file=>h('option',{key:file.path,value:file.path},file.path))),h('button',{type:'button',disabled:locked||!fields.evidence_path,onClick:previewFile,style:buttonStyle},'预览原始输出'),previewError?h('p',{role:'alert'},previewError):null,preview?h('pre',{'aria-label':'确认卡证据预览',style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:180,overflow:'auto',fontSize:11}},preview):null),
   h('label',{style:{display:'flex',alignItems:'flex-start',gap:7,fontSize:12,margin:'10px 0'}},h('input',{type:'checkbox','aria-label':'本人已核对本次事实与依据',checked,disabled:locked||stale,onChange:event=>setChecked(event.target.checked)}),isResult?'我已核对本次构建、范围和条件，实际运行并核对了本次原始输出。':'我已核对本次事实、确认角色、适用范围和实际依据。'),
   h('div',{style:{display:'flex',gap:8,flexWrap:'wrap'}},h('button',{type:'submit',disabled:locked||stale||!checked,style:{...buttonStyle,background:'#e5ebf4'}},'核对并保存本次结果'),h('button',{type:'button',disabled:locked,onClick:onDismiss,style:buttonStyle},'暂不办理'))))
}

function ConversationMenu({data,disabled,onChange}){
 const [expanded,setExpanded]=useState(false)
 function choose(event,id){
  event.currentTarget.closest('[data-chat-options]')?.removeAttribute('open')
  onChange(id)
 }
 return h('section',{'aria-label':'项目对话管理',style:{borderBottom:'1px solid #dee2ea',paddingBottom:8,marginBottom:6}},
  h('button',{type:'button','aria-expanded':expanded,onClick:()=>setExpanded(value=>!value),style:{display:'flex',alignItems:'center',gap:4,width:'100%',color:'inherit',font:'inherit',background:'transparent',border:0,padding:'4px 0',cursor:'pointer'}},
   h('svg',{'aria-hidden':true,width:9,height:10,viewBox:'0 0 10 10',fill:'currentColor'},h('path',{d:expanded?'M0 1L10 1L5 9Z':'M1 0L9 5L1 10Z'})),'历史对话'),
  expanded?h('div',{'aria-label':'历史对话列表',style:{display:'grid',gap:4,marginTop:8,maxHeight:210,overflowY:'auto'}},data.conversations.map(row=>{
   const current=row.session_id===data.session_id,name='对话 '+row.number,date=new Date(row.created_at)
   return h('button',{key:row.session_id,type:'button','aria-label':(current?'当前':'切换到')+name,'aria-current':current?'true':undefined,disabled:disabled||current,onClick:event=>choose(event,row.session_id),style:{...buttonStyle,display:'flex',gap:8,alignItems:'center',fontSize:12,textAlign:'left',minWidth:0,padding:'6px 8px',background:current?'#eef3fb':'white',borderColor:current?'transparent':'#dee2ea',cursor:current?'default':'pointer'}},
    h('span',{style:{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},row.title||name),
    h('span',{style:{fontSize:11,color:current?'#275ac5':'#68758b'}},current?'当前':Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):''))
  })):null)
}

const chatLayout=`
[data-chat-frame] > :is([role=alert],[role=status],[aria-label="项目交办接续"]){
  overflow-wrap:anywhere;max-height:24cqh;overflow:auto;overscroll-behavior:contain;flex:none;box-sizing:border-box
}
[data-chat-dock]{overflow-wrap:anywhere}
@container fde-chat (max-height:660px){
  [data-chat-result-card] form:not([hidden]){display:block!important}
  [data-result-card-scroll]{overflow:visible!important}
}
[data-review-scroll]:focus-visible{outline:2px solid #08695b;outline-offset:-2px}
[data-review-scroll] pre{white-space:pre-wrap;overflow-wrap:anywhere}
[data-review-scroll] table{max-width:100%}
[data-candidate-review]{container:fde-review / size}
@container fde-review (max-width:560px){
  [data-review-header],[data-review-actions],[data-review-scroll]{padding:8px 10px!important}
  [data-review-actions]>div{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))}
  [data-review-actions] button{padding:6px 4px!important;white-space:normal}
}
@container fde-review (max-height:420px){
  [data-review-header] h2,[data-review-header] p{display:none}
  [data-review-header]:not(:has(select)){display:none}
  [data-review-header] label{margin:0!important}
  [data-review-header]{padding-block:4px!important}
  [data-review-candidate]{display:block!important;overflow:auto!important;overscroll-behavior:contain}
  [data-review-scroll]{overflow:visible!important}
}
`
function ProjectChat({mainHeader,rpc,request:workbenchRequest,context,nativeChat,open=true,presentation='sidebar',projectPickerInHeader=false,onBusyChange,onMethodBusyChange,onCanOrganizeChange,onQueryStarted,onClose,onProjectChange,onUpdated}){
 const [data,setData]=useState(null),[reference,setReference]=useState(null),[agentSelection,setAgentSelection]=useState({scope:'',id:''}),[error,setError]=useState(''),[busy,setBusy]=useState(''),[selected,setSelected]=useState([]),[query,setQuery]=useState(''),[notice,setNotice]=useState(''),[changingProject,setChangingProject]=useState(false),[reviewing,setReviewing]=useState(false),[connectionAttempt,setConnectionAttempt]=useState(0),[draftFailure,setDraftFailure]=useState(null),[continuationFailure,setContinuationFailure]=useState(null)
 const [intakeBusy,setIntakeBusy]=useState(false),[hiddenIntake,setHiddenIntake]=useState('')
 const pendingChatRequest=useRef(null),[lastHandoff,setLastHandoff]=useState(null),[recheck,setRecheck]=useState(null)
 const selectionScope=useRef(''),lastWorkspaceToken=useRef(null),consumedHandoffs=useRef(new Set()),pendingHandoff=useRef(null)
 const active=useRef(true),scopeGeneration=useRef(0),sentDraftRequests=useRef(new Set()),pendingDraftRequests=useRef(new Set()),failedDraftRequests=useRef(new Set()),lastRevision=useRef(context.revision),refreshRef=useRef(onUpdated);refreshRef.current=onUpdated
 const candidateSignature=useRef(null),handoffGeneration=useRef(0),refreshAssistant=useRef(null),mutationActive=useRef(null)
 const nextSession=useRef(null),replacedReview=useRef(null),conversation=useRef(null)
 const isWorkspace=context.scope==='workspace',projectId=isWorkspace?'':context.project_id,mode=context.mode,scopeId=isWorkspace?'__workspace__':projectId
 const reviewRequest=context.review_request&&context.scope==='project'?context.review_request:null,reviewToken=reviewRequest?.request_id||reviewRequest?.candidate_id||'',roleScope=mode+':'+scopeId
 const review=replacedReview.current===reviewToken?null:reviewRequest
 const agentId=agentSelection.scope===roleScope&&agentSelection.review_request===reviewToken?agentSelection.id:review?.profile||'',setAgentId=id=>setAgentSelection({scope:roleScope,id,review_request:reviewToken})
 useEffect(()=>{onBusyChange?.(!!busy||changingProject||intakeBusy);return()=>onBusyChange?.(false)},[!!busy,changingProject,intakeBusy,onBusyChange])
 selectionScope.current=mode+':'+scopeId
 const dataScopeMatches=!!data&&data.mode===mode&&(isWorkspace?data.scope==='workspace':data.project_id===projectId)
 async function call(method,payload={}){
  if(isWorkspace){if(!['assistant.open','assistant.state','assistant.prompt'].includes(method))throw new Error('工作总览只查询管理记录，请进入具体项目办理。');method=method.replace('assistant.','assistant.workspace.')}
  const result=await rpc.call('/fde-workshop',method,{mode,...(!isWorkspace?{project_id:projectId,...(agentId?{agent_id:agentId}:{})}:{}),...payload})
  if(!result?.ok){const error=new Error(result?.error?.message||'项目助手暂时没有返回结果，请重试。');error.status=Number(result?.error?.code||500);throw error}return result.value
 }
 function accept(value,announced=false){
  if(!isWorkspace&&value.revision<lastRevision.current)return
  setData(value)
  if(isWorkspace&&value.scope_token&&value.scope_token!==lastWorkspaceToken.current){lastWorkspaceToken.current=value.scope_token;refreshRef.current?.({scope:'workspace',scope_token:value.scope_token})}
  if(!isWorkspace){
   const signature=JSON.stringify((value.candidates||[]).map(row=>[row.id,row.status,row.revision])),changed=candidateSignature.current!==null&&candidateSignature.current!==signature
   const recordsChanged=value.revision!==undefined&&value.revision!==lastRevision.current
   candidateSignature.current=signature
   if(recordsChanged)lastRevision.current=value.revision
   if(!announced&&(changed||recordsChanged))refreshRef.current?.({project_id:projectId,revision:value.revision,candidates_changed:changed,records_changed:recordsChanged})
  }
 }
 // Detach the old native subscriber before its lease is released. Only the next
 // matching effect may consume this state; retrying never repeats the mutation.
 function adoptSession(value,expectedAgent){
  if(value.mode!==mode||value.project_id!==projectId||(value.active_agent_id||value.agent_id)!==expectedAgent||!value.session_id)throw new Error('对话所属项目或处理方式已变化，请重新连接。')
  nextSession.current={value,roleScope,agentId,reviewToken}
  if(review)replacedReview.current=reviewToken
  setData(null);setReference(null);setQuery('');setDraftFailure(null);setConnectionAttempt(n=>n+1)
 }
 async function changeSession(target){
  if(isWorkspace||locked||pendingChatRequest.current||!data?.ready||!data.session_id||target===data.session_id)return
  const request={agent_id:selectedAgent,session_id:data.session_id,...target?{action:'switch',target_session_id:target}:{action:'new'}}
  handoffGeneration.current++
  const generation=scopeGeneration.current,current=()=>active.current&&generation===scopeGeneration.current
  pendingChatRequest.current=request;setBusy('session');setError('');setNotice(target?'正在切换对话…':'正在新建对话…')
  try{
   const next=await call('assistant.session',request)
   if(!current())return
   if(target?next.session_id!==target:next.session_id===request.session_id)throw new Error('未连接到所选对话，请重新连接。')
   adoptSession(next,request.agent_id)
  }catch(e){if(current())setError(e.message)}
  finally{if(pendingChatRequest.current===request)pendingChatRequest.current=null;if(current()){setBusy('');setNotice('')}}
 }
 // A role reset may run while the requested project is still loading.
 // Only a committed project/space change releases the project selection lock.
 useEffect(()=>{setAgentSelection({scope:roleScope,id:review?.profile||'',review_request:reviewToken});setChangingProject(false);setDraftFailure(null);setContinuationFailure(null);if(pendingHandoff.current?.project_id===projectId){consumedHandoffs.current.add(pendingHandoff.current.id);pendingHandoff.current=null}},[scopeId,mode,reviewToken])
 useEffect(()=>{
  let live=true,held,timer,inflight=false;scopeGeneration.current++;active.current=true;candidateSignature.current=null;setBusy('');setReviewing(false);setData(null);setReference(null);setError('');setSelected([]);setNotice('');lastRevision.current=context.revision;pendingChatRequest.current=null;setContinuationFailure(null)
  setLastHandoff(null);setRecheck(null)
  async function open(){
   try{
    const seed=nextSession.current;nextSession.current=null
    const value=seed&&seed.roleScope===roleScope&&seed.agentId===agentId&&seed.reviewToken===reviewToken?seed.value:await call('assistant.open',review&&agentId===review.profile?{review_candidate_id:review.candidate_id,expected_session_id:review.session_id}:{})
    if(!live)return
    if(review&&agentId===review.profile&&value.session_id!==review.session_id)throw new Error('原助手会话已变化，请刷新待核对清单。');
    if(review&&agentId===review.profile)setReviewing(true);
    if(value.session_id&&nativeChat?.retain){held=nativeChat.retain(value.session_id);await held.ready;if(!live)return;setReference(held)}
    accept(value)
    const poll=async()=>{
     if(!live||inflight||pendingChatRequest.current||mutationActive.current)return
     const generation=handoffGeneration.current
     inflight=true
     try{
      const next=await call('assistant.state',review&&agentId===review.profile?{review_candidate_id:review.candidate_id}:{})
      if(live&&generation===handoffGeneration.current){
       if(!isWorkspace&&next.session_id&&next.session_id!==value.session_id)adoptSession(next,value.active_agent_id||value.agent_id)
       else accept(next)
      }
     }catch(e){if(live&&generation===handoffGeneration.current)setError(e.message)}
     finally{inflight=false}
    }
    refreshAssistant.current=poll;timer=setInterval(poll,2000)
   }catch(e){if(live)setError(e.message)}
  }
  open();return()=>{live=false;refreshAssistant.current=null;mutationActive.current=null;scopeGeneration.current++;active.current=false;clearInterval(timer);queueMicrotask(()=>held?.release?.())}
 },[scopeId,mode,agentId,rpc,nativeChat?.retain,connectionAttempt,reviewToken])
 useEffect(()=>{
  if(dataScopeMatches&&!isWorkspace&&context.revision>data.revision)refreshAssistant.current?.()
 },[dataScopeMatches,scopeId,mode,context.revision,data?.revision])
 function trackPrompt(result,prompt){
  if(!isWorkspace&&result?.request_id)setLastHandoff({mode,project_id:projectId,session_id:data.session_id,agent_id:selectedAgent,request_id:result.request_id,prompt})
 }
 async function action(key,method,payload,success){
  if(busy||pendingChatRequest.current)return;const generation=scopeGeneration.current,current=()=>active.current&&generation===scopeGeneration.current;setBusy(key);setError('')
  try{
   mutationActive.current=generation;handoffGeneration.current++
   let result
   try{result=await call(method,payload)}catch(error){
    // Applying may have committed before the response was lost. Resolve the
    // receipt in the same role/session. Never retry a write or a model turn.
    if(!current()||method!=='assistant.apply'||payload.retry_continue)throw error
    const state=await call('assistant.state',{review_candidate_id:payload.candidate_id})
    if(!current())return
    const saved=state.session_id===payload.session_id&&state.candidates?.find(row=>row.id===payload.candidate_id&&row.status==='applied'&&row.receipt)
    if(!saved){accept(state);throw error}
    result={applied:true,revision:saved.applied_revision,receipt:saved.receipt}
    success='已找回这份修改的保存回执。'
   }
   if(!current())return
   const recordsChanged=!!(result?.saved||result?.applied),candidatesChanged=method==='assistant.apply'||method==='assistant.reject'||method==='assistant.recheck'&&result.rechecked
   if(recordsChanged||candidatesChanged){
    if(recordsChanged&&result.revision>lastRevision.current)lastRevision.current=result.revision
    refreshRef.current?.({project_id:projectId,revision:result?.revision,candidates_changed:candidatesChanged,records_changed:recordsChanged})
   }
   if(method==='assistant.recheck'&&!payload.discuss){
    setRecheck(result)
    if(result.unchanged===true){setReviewing(false);success=result.notice}
   }
   if(payload.continue_after||payload.retry_continue||payload.discuss){
    setReviewing(false)
    trackPrompt(result)
   }else if(['assistant.apply','assistant.recheck','assistant.reject'].includes(method))setLastHandoff(null)
   const message=result?.continuation_error||success||''
   setNotice(result?.receipt?h(SaveReceipt,{key:result.receipt.candidate_id,receipt:result.receipt,message}):message)
   if(method==='assistant.sources')setSelected([])
   const next=await call('assistant.state')
   if(current())accept(next,(recordsChanged||candidatesChanged)&&next.revision===lastRevision.current)
  }catch(e){if(current())setError(e.message)}finally{if(mutationActive.current===generation)mutationActive.current=null;if(current())setBusy('')}
 }
 async function changeProject(id,request){
  if(locked||pendingChatRequest.current)return;const key=selectionScope.current;setChangingProject(true);setError('');if(request)pendingHandoff.current={id:request.request_id,project_id:id}
  try{await onProjectChange(id,request)}catch(error){if(active.current&&selectionScope.current===key){pendingHandoff.current=null;setError('项目切换未完成：'+error.message)}}finally{if(active.current&&selectionScope.current===key)setChangingProject(false)}
 }
 function beginHandoff(step){
  if(isWorkspace||locked||!data?.ready||!data.session_id||pendingChatRequest.current)return
  const request={mode,project_id:projectId,agent_id:selectedAgent,session_id:data.session_id,revision:data.revision,request_id:globalThis.crypto?.randomUUID?.()||'chat-continue-'+Date.now()+'-'+Math.random().toString(36).slice(2),action:step.action,record_id:step.id,...step.commercial_action?{commercial_action:step.commercial_action}:{}}
  setError('');setNotice('');setContinuationFailure(null);setLastHandoff(null);setReviewing(false)
  return continueInChat(request)
 }
 function matchesSession(request){
  return dataScopeMatches&&request?.mode===mode&&request.project_id===projectId&&request.agent_id===selectedAgent&&request.session_id===data.session_id
 }
 async function continueInChat(request){
  if(isWorkspace||locked||!data?.ready||!data.session_id||pendingChatRequest.current)return;
  if(!matchesSession(request))return setError('原项目或助手会话已变化，请重新选择当前事项。');
  handoffGeneration.current++
  const generation=scopeGeneration.current,current=()=>active.current&&generation===scopeGeneration.current;pendingChatRequest.current=request;setBusy('continue:'+request.request_id);setError('');setContinuationFailure(null);setReviewing(false);
  try{
   const payload={...request};delete payload.message
   const result=await call('assistant.continue',payload)
   if(!current())return
   if(!result?.accepted)throw new Error('助手没有确认收到消息，请重试。')
   setLastHandoff(payload)
  }
  catch(error){if(current())setContinuationFailure({...request,message:error.message})}
  finally{if(pendingChatRequest.current===request)pendingChatRequest.current=null;if(current())setBusy('');}
 }
 async function ask(text){
  if(!dataScopeMatches||!data?.session_id||busy||pendingChatRequest.current)return;const generation=scopeGeneration.current,current=()=>active.current&&generation===scopeGeneration.current;setBusy('prompt');setError('')
  try{const result=await call('assistant.prompt',{session_id:data.session_id,text,...!isWorkspace?{kind:'project'}:{}});if(current()){trackPrompt(result,text);setNotice('')}}catch(e){if(current())setError(e.message)}finally{if(current())setBusy('')}
 }
 async function draft(request,retry=false){
  if(!dataScopeMatches||!data?.ready||busy||pendingChatRequest.current||sentDraftRequests.current.has(request.key)||pendingDraftRequests.current.has(request.key)||(!retry&&failedDraftRequests.current.has(request.key)))return;
  if(request.mode!==mode||request.project_id!==projectId||isWorkspace&&request.session_id!==data.session_id)return
  const generation=scopeGeneration.current,current=()=>active.current&&generation===scopeGeneration.current;pendingDraftRequests.current.add(request.key);setBusy('draft');setError('');setDraftFailure(null);
  try{
   // The host may unmount the chat while data tools are open. Consume the
   // one-shot navigation request now; only the retry button may send it again.
   if(!retry)onQueryStarted?.(context.draft_request)
   const payload=isWorkspace?{session_id:request.session_id,text:request.text}:{session_id:data.session_id,kind:request.kind,record_id:request.record_id,...request.discussion_only?{discussion_only:true}:{},text:request.text||'请围绕当前选定事项检查缺口，并起草可以继续办理的下一步候选。'}
   const result=await call('assistant.prompt',payload)
   if(current()){trackPrompt(result,request.kind==='project'?payload.text:undefined);setNotice('')}
   sentDraftRequests.current.add(request.key);failedDraftRequests.current.delete(request.key)
  }
  catch(error){failedDraftRequests.current.add(request.key);if(current()){setError(error.message);setDraftFailure({...request,message:error.message})}}
  finally{pendingDraftRequests.current.delete(request.key);if(current())setBusy('')}
 }
 useEffect(()=>{
  if(!context.draft_request||!dataScopeMatches||!data?.ready||!data.session_id||busy)return
  // Never forward a project request into the global chat, or vice versa.
  const reviewQuery=String(context.draft_request).startsWith('workspace-review:')
  if(isWorkspace!==reviewQuery)return
  const key=[mode,scopeId,context.draft_request].join(':')
  if(isWorkspace){
   if(!open||context.project_id||context.kind||context.record_id||context.review_request||typeof context.draft_text!=='string'||!context.draft_text.trim())return
   draft({key,mode,project_id:'',session_id:data.session_id,text:context.draft_text})
   return
  }
  if(String(context.draft_request).startsWith('intake:')){
   if(!open||sentDraftRequests.current.has(key)||reference?.sessionId!==data.session_id)return
   if(reviewing){setReviewing(false);return}
   sentDraftRequests.current.add(key)
   onQueryStarted?.(context.draft_request)
   const editor=conversation.current?.querySelector('[data-fde-composer-boundary]')
   const prepared=canOrganize&&!locked&&!running&&!data.confirmation&&editor&&
    !editor.dispatchEvent(new editor.ownerDocument.defaultView.CustomEvent('fde-quick-intake',{cancelable:true,detail:{emptyOnly:true}}))
   setNotice(prepared?'':canOrganize?'已保留输入框。请在对话中粘贴纪要，补充发生日期，注明需要整理的变化。':'当前角色无法整理纪要，请从更多选项切回自动识别。')
   return
  }
  if(!sentDraftRequests.current.has(key))setReviewing(false)
  draft({key,mode,project_id:projectId,kind:context.kind||'project',record_id:context.record_id||'',discussion_only:String(context.draft_request).startsWith('discussion:'),text:context.draft_text||''})
 },[context.draft_request,dataScopeMatches,data?.ready,data?.session_id,scopeId,mode,busy,open,reviewing,reference?.sessionId]);
 const candidates=isWorkspace||!dataScopeMatches?[]:(data?.candidates||[]).filter(c=>c.status==='pending'&&c.profile===(agentId||data?.active_agent_id||data?.agent_id)&&c.session_id===data?.session_id).sort((a,b)=>(a.id===review?.candidate_id?-1:0)-(b.id===review?.candidate_id?-1:0)),sources=isWorkspace?[]:data?.sources||[],agents=data?.agents||[],revision=dataScopeMatches&&context.revision>data.revision?context.revision:data?.revision??context.revision
 useEffect(()=>{if(!candidates.length)setReviewing(false)},[candidates.length])
 const files=(context.files||[]).filter(f=>!query||f.path.toLowerCase().includes(query.toLowerCase())).slice(0,80)
 const selectedAgent=agentId||data?.active_agent_id||data?.agent_id
 const method=dataScopeMatches&&!isWorkspace?data?.summary?.method_guidance:null
 const readOnlyRole=agents.find(row=>row.id===selectedAgent)?.read_only,chatHandoffs=(data?.handoffs||[]).filter(step=>!readOnlyRole||['professional','commercial'].includes(step.action)),failedContinuation=matchesSession(continuationFailure)?continuationFailure:null
 const handoffIssue=matchesSession(lastHandoff)&&data.handoff_issue?.request_id===lastHandoff.request_id?data.handoff_issue:null
 const recoverStep=handoffIssue?.retryable&&lastHandoff.revision===revision&&chatHandoffs.find(step=>step.id===lastHandoff.record_id&&step.action===lastHandoff.action&&step.commercial_action===lastHandoff.commercial_action)
 const locked=!!busy||changingProject||!dataScopeMatches||!isWorkspace&&data.revision<revision,projectName=data?.project?.name||data?.summary?.name||context.name,failedDraft=draftFailure?.mode===mode&&draftFailure.project_id===projectId&&(!isWorkspace||draftFailure.session_id===data?.session_id)?draftFailure:null
 const selectedProfile=agents.find(row=>row.id===(agentId||data?.active_agent_id||data?.agent_id)),selectionLabel=isWorkspace?'全局查询':selectedProfile?.selection_label||(selectedProfile?.id==='workshop-project'?'自动识别':selectedProfile?.name||'自动识别')
 const roleHint=!isWorkspace&&selectedProfile&&selectedAgent!=='workshop-project'?(readOnlyRole?'当前角色只读，仅可查询和汇报':selectedAgent==='workshop-requirements'?'当前角色仅可准备需求和行动安排':'当前角色仅可准备验证和修复安排')+' · 可从更多切回自动识别':''
 const hasConversations=!isWorkspace&&dataScopeMatches&&data.conversations?.length>0
 const running=!['idle','ready'].includes(data?.status||'idle'),sessionDisabled=locked||!data?.ready||running
 const canOrganize=!!(!isWorkspace&&dataScopeMatches&&data.ready&&data.session_id&&selectedAgent==='workshop-project'&&(data.active_agent_id||data.agent_id)===selectedAgent&&!readOnlyRole)
 useEffect(()=>{onCanOrganizeChange?.(canOrganize);return()=>onCanOrganizeChange?.(false)},[canOrganize,roleScope,onCanOrganizeChange])
 useEffect(()=>{onMethodBusyChange?.(running);return()=>onMethodBusyChange?.(false)},[running,onMethodBusyChange])
 const menu=useRef(null)
 useEffect(()=>{
  const element=menu.current
  if(!element||!open)return
  const outside=event=>{if(element.open&&!element.contains(event.target))element.open=false}
  const close=event=>{
   if(event.key!=='Escape'||!element.open||event.defaultPrevented||composingKey(event))return
   element.open=false
   element.querySelector('summary')?.focus()
  }
  const doc=element.ownerDocument
  doc.addEventListener('pointerdown',outside,true)
  doc.addEventListener('keydown',close)
  return()=>{element.open=false;doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('keydown',close)}
 },[open,scopeId,presentation])
 const returnToReviewLink=useRef(false)
 const leaveReview=()=>{returnToReviewLink.current=true;setReviewing(false)}
 React.useLayoutEffect(()=>{
  if(!returnToReviewLink.current||reviewing)return
  returnToReviewLink.current=false
  if(open)conversation.current?.closest('[data-project-chat-panel]')?.querySelector('[aria-label="待核对修改提示"] button')?.focus({preventScroll:true})
 },[open,reviewing])
 const showReview=!!mainHeader&&candidates.length>0
 const pendingTitle=showReview?(candidates.length===1?candidates[0].title:'本对话有 '+candidates.length+' 份修改待核对'):''
 const pendingLink=showReview&&!reviewing?h('div',{'data-chat-review-link':true,role:'status','aria-label':'待核对修改提示'},
  h('strong',null,'待核稿'),h('span',{title:pendingTitle},pendingTitle),
  h('button',{type:'button','data-review-toggle':true,'data-count':candidates.length,disabled:locked,
    'aria-label':'查看修改，当前对话有 '+candidates.length+' 份修改待核对',onClick:()=>setReviewing(true)},'查看修改')):null
 // The native assistant stays read-only. Only the mounted owner UI can
 // preview a path and submit its one-use token, with the original mode.
 const intake=isWorkspace&&dataScopeMatches&&data.ready&&workbenchRequest&&data.project_intake
 const intakeKey=intake&&'fde-workshop:intake:'+mode+':'+data.session_id
 const intakeId=intake&&intakeKey+':'+intake.id
 const alreadyHandled=React.useMemo(()=>{
  try{return !!intakeKey&&globalThis.localStorage?.getItem(intakeKey)===intake.id}catch{return false}
 },[intakeId])
 function dismissIntake(){
  try{globalThis.localStorage?.setItem(intakeKey,intake.id)}catch{}
  setHiddenIntake(intakeId)
 }
 async function openIntakeProject(id,{guide=false}={}){
  if(!id||!active.current||selectionScope.current!==roleScope)throw new Error('请在原空间打开刚才的项目。')
  // Only the explicit “创建并开始对话” action sends a question. Neither
  // the workspace transcript nor the selected filesystem path is forwarded.
  const handoff=guide?{request_id:'onboard-'+intake.id,request_text:'我刚接手这个项目，带我从手头的线索开始吧。'}:undefined
  await onProjectChange(id,handoff)
  dismissIntake()
 }
 const intakeCard=intake&&!alreadyHandled&&intakeId!==hiddenIntake?h(ProjectIntake,{
  key:intakeId,intake,mode,request:workbenchRequest,locked,onBusyChange:setIntakeBusy,
  onDismiss:dismissIntake,onReady:openIntakeProject
 }):null
 const dock=isWorkspace?intakeCard:(pendingLink||handoffIssue||data?.confirmation||busy.startsWith('continue:'))?h('div',{'data-chat-dock':true,style:{margin:'0 auto 6px',width:'100%',maxWidth:'var(--dsh-composer-card-max-width, 900px)',flexShrink:0,minWidth:0,boxSizing:'border-box',borderRadius:8,overflow:'hidden',pointerEvents:'auto',fontSize:12}},
   !data?.confirmation?pendingLink:null,
   busy.startsWith('continue:')?h('div',{role:'status',style:{padding:'6px 12px'}},'正在交给当前助手…'):null,
   handoffIssue?h('div',{role:handoffIssue.unverified?'status':'alert',style:{background:handoffIssue.unverified?'#f3f6fa':'#fff3e9',color:handoffIssue.unverified?'#536580':'#8e4033',fontSize:12,padding:'8px 12px'}},handoffIssue.message,handoffIssue.retryable&&lastHandoff.prompt?h('button',{type:'button',disabled:locked||running,onClick:()=>ask(lastHandoff.prompt),style:{...buttonStyle,marginLeft:8}},'重新提问'):null,recoverStep?h('button',{type:'button',disabled:locked,onClick:()=>beginHandoff(recoverStep),style:{...buttonStyle,marginLeft:8}},'重新发起引导'):null,h('button',{type:'button',onClick:()=>{setLastHandoff(null);setNotice('')},style:{...buttonStyle,marginLeft:8}},'关闭提示')):null,
   !isWorkspace&&data?.confirmation?h(FormalConfirmation,{key:[mode,projectId,data.session_id,data.confirmation.kind,data.confirmation.record_id,data.confirmation.commercial_action||''].join(':'),card:data.confirmation,scopeKey:[mode,projectId,data.session_id].join(':'),files:context.files||[],revision,locked,onSubmit:payload=>action(data.confirmation.id,'assistant.confirm',{session_id:data.session_id,confirmation_id:data.confirmation.id,revision:data.confirmation.revision,confirmed:true,payload},'本次人工核对已保存到原事项。'),onRefresh:()=>action('refresh-confirm','assistant.confirm',{session_id:data.session_id,confirmation_id:data.confirmation.id,refresh:true},'已读取最新事项，请再次核对。'),onDismiss:()=>action('dismiss-confirm','assistant.confirm',{session_id:data.session_id,confirmation_id:data.confirmation.id,dismiss:true},''),onPreview:async path=>{const result=await rpc.call('/fde-workshop','web.request',{mode,path:'/api/file?project_id='+encodeURIComponent(projectId)+'&path='+encodeURIComponent(path)});if(!result?.ok)throw new Error(result?.error?.message||'无法读取该项目资料');return result.value?.content||''}}):null):null
 return h('section',{role:presentation==='main'?'region':'dialog','aria-modal':false,'aria-label':presentation==='main'?'项目助手工作区':'项目对话栏',hidden:!open,'data-project-chat-panel':true,'data-chat-presentation':presentation,style:{display:open?'flex':'none',position:'relative',flex:presentation==='main'?'1 1 auto':'0 0 clamp(340px,33.333%,560px)',width:presentation==='main'?'100%':'33.333%',height:'100%',minWidth:0,minHeight:0,padding:0,borderLeft:presentation==='main'?0:'1px solid #d3d8e1',background:'#fff',color:'#273348',font:'13px/1.6 "PingFang SC",system-ui,sans-serif'}},
  h('style',null,'[data-new-conversation]{display:inline-flex;align-items:center;flex-shrink:0;gap:4px;border:1px solid #d4dcea;border-radius:6px;padding:4px 9px;font:inherit;font-size:12px;color:#405473;background:#fff;cursor:pointer;white-space:nowrap}[data-new-conversation]:enabled:hover{background:#f2f6ff;border-color:#96b1e5;color:#245ac5}[data-new-conversation]:focus-visible{outline:2px solid #275ac5;outline-offset:2px}[data-new-conversation]:disabled{opacity:.55;cursor:default}[data-slot="fde-workshop.assistant"]{display:flex;flex:1;min-height:0;height:100%;flex-direction:column}[data-fde-composer-boundary] [data-composer-card]:has([data-fde-composer-suggestions]){padding-top:38px}'),
  h('div',{'data-chat-frame':true,style:{width:'100%',height:'100%',display:'flex',flexDirection:'column',minHeight:0,minWidth:0,container:'fde-chat / size'}},
   h('style',null,chatLayout),
   h('header',{className:mainHeader?'ah-toolbar':undefined,style:mainHeader?undefined:{position:'relative',padding:'10px 12px',borderBottom:'1px solid #dee2ea',display:'flex',gap:6,alignItems:'center',minHeight:44,boxSizing:'border-box',flexShrink:0}},
    showReview&&reviewing?h('div',{'data-agent-tools':true},
     h('div',{className:'ah-focus'},h('span',null,'仅核对本次修改 · 保存后才更新项目'),h('b',{title:pendingTitle},pendingTitle)),
     h('button',{type:'button','data-review-toggle':true,disabled:locked,onClick:leaveReview},'返回对话')):mainHeader?.lead,
    h('label',{hidden:!!mainHeader,style:{flex:1,minWidth:0}},projectPickerInHeader?h('span',{style:{display:'flex',alignItems:'center',gap:9,minWidth:0}},h('strong',{style:{fontSize:12,fontWeight:600,color:'#405473',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},context.name),h('span',{'aria-label':'当前处理方式',title:isWorkspace?'查询当前空间所有项目':selectionLabel==='自动识别'?'按你的请求选用项目能力，保留当前对话':'已指定处理范围；可在更多选项中恢复自动识别',style:{fontSize:10,color:'#748096',whiteSpace:'nowrap',fontWeight:400}},selectionLabel)):null,h('select',{'aria-label':'对话项目',hidden:projectPickerInHeader,value:scopeId,disabled:locked,style:{...fieldStyle,display:projectPickerInHeader?'none':undefined,width:'100%',fontWeight:600,borderColor:'transparent',padding:'5px 4px',textOverflow:'ellipsis'},onChange:event=>{setAgentId('');changeProject(event.target.value)}},h('option',{value:'__workspace__'},'全部项目 · 工作总览'),(context.projects||[]).map(p=>h('option',{key:p.id,value:p.id},p.name)))),
    hasConversations?h('button',{type:'button','data-new-conversation':true,disabled:sessionDisabled,title:running?'助手处理结束后可新建对话':'从空白对话开始，项目记录和历史对话会保留',onClick:event=>{
     event.currentTarget.closest('header')?.querySelector('[data-chat-options]')?.removeAttribute('open')
     changeSession()
    }},h('svg',{'aria-hidden':true,width:14,height:14,viewBox:'0 0 16 16',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round'},h('path',{d:'M8 2v12M2 8h12'})),'新建对话'):null,
    h('details',{ref:menu,'data-chat-options':true,style:{position:'static'}},h('summary',{'aria-label':'更多对话选项',title:hasConversations?'历史对话、助手、快捷提问与项目资料':'助手、快捷提问与项目资料',style:{cursor:'pointer',listStyle:'none',padding:'3px 7px',fontSize:21,lineHeight:'28px',color:'#6d7583'}},'⋯',!mainHeader&&candidates.length?h('span',{'aria-hidden':true,style:{fontSize:10,verticalAlign:'super',color:'#2563eb'}},candidates.length):null),
     h('div',{'aria-label':'对话辅助选项',style:{position:'absolute',right:10,top:'calc(100% + 4px)',zIndex:40,width:310,maxWidth:'calc(100% - 20px)',maxHeight:'min(70vh, max(120px, 100cqh - 148px))',overflow:'auto',overscrollBehavior:'contain',overflowWrap:'anywhere',padding:16,boxSizing:'border-box',background:'#fff',border:'1px solid #d7dce5',borderRadius:8,boxShadow:'0 8px 30px #202a3b22'}},
      mainHeader?.options(),
      hasConversations?h(ConversationMenu,{key:data.session_id,data,disabled:sessionDisabled,onChange:changeSession}):null,
      !mainHeader&&candidates.length?h('button',{type:'button','aria-label':'查看待确认修改',onClick:event=>{setReviewing(value=>!value);event.currentTarget.closest('[data-chat-options]')?.removeAttribute('open')},style:{...buttonStyle,width:'100%',padding:'7px 9px',marginBottom:14,fontSize:12,background:'#e7ecf4'}},reviewing?'返回对话':'待确认（'+candidates.length+'）'):null,
      !mainHeader&&method?.actions?.length?h('section',{'aria-label':'按阶段开展工作',style:{margin:'6px 0 12px',fontSize:12,lineHeight:1.6}},
       h('b',null,(method.inferred?'建议从这里开始 · ':'')+method.stage),
       h('p',{style:{margin:'4px 0 8px',color:'#526582'}},method.question),
       h('div',{style:{display:'flex',flexWrap:'wrap',gap:6}},method.actions.map(item=>h('button',{key:item.id,type:'button','data-chat-method':item.id,disabled:locked||running||!data?.ready,onClick:event=>{event.currentTarget.closest('[data-chat-options]')?.removeAttribute('open');setReviewing(false);ask(item.request)},style:{...buttonStyle,fontSize:12}},item.label))),
       selectedAgent!=='workshop-project'?h('p',{style:{color:'#637492'}},'沿用当前角色权限，制作专业成果请选「自动识别」。'):null):null,
      !isWorkspace&&chatHandoffs.length?h('details',null,h('summary',{style:{cursor:'pointer',padding:'6px 0 10px'}},'交给助手继续'),h('p',{style:{fontSize:11,color:'#6d7584',margin:'0 0 10px'}},'选好事项，助手会在当前对话中提问。你可以点选或自己填写。'),h('div',{style:{display:'grid',gap:6,marginBottom:14}},chatHandoffs.map(step=>h('button',{key:step.action+':'+step.id+':'+(step.commercial_action||''),type:'button',disabled:locked||!data?.ready,'data-chat-continue':step.action,'aria-label':'交给助手：'+step.label,onClick:event=>{event.currentTarget.closest('[data-chat-options]')?.removeAttribute('open');beginHandoff(step)},style:{...buttonStyle,textAlign:'left',fontSize:12}},step.label)))):null,
      !isWorkspace&&agents.length?h('details',null,h('summary',{style:{cursor:'pointer',fontSize:12,padding:'5px 0'}},'指定处理方式（可选）'),h('p',{style:{fontSize:11,color:'#6d7584',margin:'3px 0 10px'}},'默认自动识别需求、验证、汇报等任务，在当前对话接着办，无需手动切换。'),h('label',{style:{display:'flex',alignItems:'center',gap:8,marginBottom:8}},'处理方式',h('select',{'aria-label':'选择项目助手',value:agentId||data?.active_agent_id||data?.agent_id||agents[0]?.id,disabled:locked,style:{...fieldStyle,flex:1,minWidth:0},onChange:event=>setAgentId(event.target.value)},agents.map(agent=>h('option',{key:agent.id,value:agent.id},agent.id==='workshop-project'?'自动识别（推荐）':agent.name+(agent.read_only?'（只读）':''))))),h('p',{style:{fontSize:11,color:'#6d7584',margin:'0 0 14px'}},'手动指定适合专门处理一类任务，会进入独立会话；原对话和草稿保留。',selectedProfile&&selectedProfile.id!=='workshop-project'?'当前：'+selectedProfile.description:'')):null,
      h('details',null,h('summary',{style:{cursor:'pointer',padding:'5px 0'}},'快捷提问'),
       h('div',{style:{display:'flex',gap:6,marginBottom:14}},(isWorkspace?[{label:'项目进度',text:'当前空间共有多少个未归档项目？分别处于什么阶段、风险和下一步？请查询整个空间，不要用返回页数量代替总数。'},{label:'跨项目待办',text:'汇总当前空间所有项目未结束的行动，给出总数，再按项目列出负责人和约定节点。'},{label:'等待与决定',text:'当前空间哪些项目受阻或等待？还有哪些客户决定待确认或需要核对条件？'}]:[{label:'介绍项目',text:'介绍这个项目'},{label:'看进展',text:'汇总目前进展和阻塞'},{label:'下一步',text:'下一步应该做什么'}]).map(item=>h('button',{key:item.label,type:'button',disabled:locked||!data?.ready,onClick:event=>{ask(item.text);event.currentTarget.closest('[data-chat-options]')?.removeAttribute('open')},style:{...buttonStyle,flex:1,padding:'6px 5px',fontSize:12}},item.label)))),
    !isWorkspace?h('details',null,h('summary',{style:{cursor:'pointer',padding:'6px 8px'}},'项目资料'+(sources.length?' · '+sources.length+' 份':'')),
     h('section',{'aria-label':'选择助手可读的项目资料',style:{padding:'8px 0',fontSize:12}},h('p',{style:{marginTop:0}},'只添加你明确选择的本项目资料。也可直接用对话输入区上传文件。'),h('input',{type:'search','aria-label':'搜索助手项目资料',value:query,onChange:event=>setQuery(event.target.value),style:{...fieldStyle,width:'100%',boxSizing:'border-box'},placeholder:'搜索资料名称'}),
      files.length?files.map(file=>h('label',{key:file.path,style:{display:'flex',gap:8,alignItems:'flex-start',padding:'6px 0',overflowWrap:'anywhere'}},h('input',{type:'checkbox',checked:selected.includes(file.path),disabled:locked,onChange:event=>setSelected(old=>event.target.checked?[...old,file.path]:old.filter(path=>path!==file.path))}),file.path)):h('p',null,'没有匹配的项目资料，可改搜索词或上传文件。'),
      h('button',{type:'button',disabled:locked||!selected.length,onClick:()=>action('sources','assistant.sources',{session_id:data?.session_id,paths:selected,confirmed:true},'选定资料已交给当前项目助手。'),style:buttonStyle},'添加选定资料'),sources.length?h('details',null,h('summary',null,'已提供的资料'),h('ul',null,sources.map(source=>h('li',{key:source.id},(source.name||source.path)+(source.readable===false?' · '+(source.notice||'暂不可读'):''))))):null)):null,
      h('details',null,h('summary',{style:{cursor:'pointer',padding:'8px 0',borderTop:'1px solid #dee2ea'}},'怎样使用'),h('p',{style:{fontSize:12,color:'#6d7583'}},'当前'+(mode==='demo'?'演示空间':'个人空间')+' · '+projectName+'。'+(isWorkspace?'可查询全部项目进度、跨项目行动、等待与决定和工作回顾。统计读取当前空间保存的管理记录；选择具体项目后可继续办理和整理文件。':'直接说要做什么，也可上传资料。'+(agents.find(a=>a.id===(agentId||data?.active_agent_id||data?.agent_id))?.description||'助手先查当前项目，再办理明确请求。')+'结构化修改列出具体内容，由你核对后保存；实际验证与客户确认仍按有效证据办理。'))))),
    presentation==='main'?null:h('button',{type:'button','aria-label':'收起项目对话','aria-expanded':true,title:'收起项目对话',disabled:!!busy,onClick:onClose,style:{...buttonStyle,border:0,padding:'3px 7px',fontSize:24,lineHeight:'28px',background:'transparent',color:'#6d7583'}},'−')),
   roleHint?h('div',{'aria-label':'当前角色范围',style:{padding:'5px 12px',fontSize:12,color:'#536580',background:'#f3f6fa'}},mainHeader?selectionLabel+' · ':null,roleHint):null,
   isWorkspace&&data?.handoff&&!consumedHandoffs.current.has(data.handoff.id)?h('section',{'aria-label':'项目交办接续',style:{padding:'10px 14px',borderBottom:'1px solid #d7dce5',background:'#ecf0f6',fontSize:12}},h('strong',null,(data.handoff.kind==='assistant_review'?'待核对：':'接着办理：')+data.handoff.project_name),h('p',{style:{margin:'5px 0',whiteSpace:'pre-wrap'}},data.handoff.request_text),data.handoff.stale?h('p',{style:{margin:'5px 0',color:'#8d513c'}},'候选生成后项目已有变化；先查看原会话，旧候选不能直接保存。'):null,h('button',{type:'button',disabled:locked,onClick:()=>changeProject(data.handoff.project_id,{request_id:data.handoff.id,request_text:data.handoff.request_text,...data.handoff.kind==='assistant_review'?{review_request:data.handoff.review}:{}}),style:buttonStyle},data.handoff.kind==='assistant_review'?'核对这份修改':'在'+data.handoff.project_name+'继续')):null,
   !mainHeader&&candidates.length?h('div',{role:'status','aria-label':'待核对修改提示',style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,padding:'6px 12px',borderBottom:'1px solid #dee2ea',background:'#eff2f7',fontSize:12,flexShrink:0}},h('span',null,'当前对话有 '+candidates.length+' 份修改待核对'),h('button',{type:'button',disabled:locked,'aria-expanded':reviewing,onClick:reviewing?leaveReview:()=>setReviewing(true),style:{...buttonStyle,padding:'3px 9px',fontSize:12}},reviewing?'返回对话':'查看修改')):null,
   (error||failedDraft||failedContinuation||data?.workspace_warnings?.length)?h('p',{role:'alert',style:{margin:0,padding:'8px 12px',fontSize:12,color:'#8e4033',background:'#fff0e9'}},error||failedDraft?.message||failedContinuation?.message||data.workspace_warnings.join(' '),failedDraft?h('button',{type:'button',disabled:locked||!data?.ready,onClick:()=>draft(failedDraft,true),style:{...buttonStyle,marginLeft:8,padding:'3px 7px',fontSize:12}},isWorkspace?'重试查询':'重试起草'):null,failedContinuation?h('button',{type:'button',disabled:locked||!data?.ready,onClick:()=>continueInChat(failedContinuation),style:{...buttonStyle,marginLeft:8,padding:'3px 7px',fontSize:12}},'重试交办'):null,error||failedDraft||failedContinuation?h('button',{type:'button',disabled:!!busy||changingProject,onClick:()=>setConnectionAttempt(value=>value+1),style:{...buttonStyle,marginLeft:8,padding:'3px 7px',fontSize:12}},'重试连接'):null):null,
   !isWorkspace&&(busy==='draft'||busy==='prompt')?h('p',{role:'status',style:{margin:0,padding:'6px 12px',fontSize:12,color:'#3f4e68'}},'正在把这次问题交给项目助手…'):null,
   (!handoffIssue&&notice)||changingProject?h('div',{role:'status',style:{margin:0,padding:'6px 12px',fontSize:12,color:'#3f4e68'}},changingProject?'正在切换项目…':notice):null,
   !isWorkspace?(data?.continuations||[]).map(item=>h('div',{key:item.candidate_id,role:'status','aria-label':'继续准备未成功',style:{padding:'8px 12px',background:'#fff5e7',fontSize:12}},h('p',{style:{margin:'0 0 6px'}},'“'+item.title+'”已保存，助手继续准备未成功。'),h('button',{type:'button',disabled:locked||!data?.ready,onClick:()=>action('continue:'+item.candidate_id,'assistant.apply',{session_id:data.session_id,candidate_id:item.candidate_id,confirmed:true,retry_continue:true,retry_token:item.retry_token},'已保存的内容不变，助手已继续准备下一步。'),style:{...buttonStyle,padding:'3px 8px',fontSize:12}},'仅重试继续准备'))):null,
   h('div',{'data-chat-body':true,style:{display:'flex',flex:'1 1 0%',minWidth:0,minHeight:0,overflow:reviewing&&candidates.length?'hidden':'visible'}},
    h('section',{ref:conversation,'aria-label':'项目对话',hidden:reviewing&&!!candidates.length,style:{flex:1,minWidth:0,minHeight:0,display:reviewing&&candidates.length?'none':'flex',flexDirection:'column',overflow:'visible'}},dataScopeMatches&&(!agentId||agentId===(data?.active_agent_id||data?.agent_id))&&reference?.sessionId===data?.session_id&&nativeChat?.render?h(ComposerSuggestionsBoundary,{dock,key:[mode,scopeId,agentId,data?.session_id].join(':'),scopeKey:[mode,scopeId,agentId,data?.session_id].join(':'),enabled:open&&dataScopeMatches&&!!data?.ready&&(!agentId||agentId===(data?.active_agent_id||data?.agent_id))&&!locked&&!reviewing&&!data?.confirmation,context:{scope:isWorkspace?'workspace':'project',name:projectName,summary:data?.summary,handoffs:chatHandoffs,sources,readOnlyRole,profile_id:agentId||data?.active_agent_id||data?.agent_id,session_id:data?.session_id}},nativeChat.render(reference)):h('div',{style:{padding:24}},error?'项目助手未连接，请核对提示后重新打开。':'正在连接 Harness 项目助手…')),
    candidates.length?h(CandidateReview,{key:[mode,projectId,agentId,data?.session_id,reviewToken].join(':'),candidates,revision,locked,agents,reviewing,focusCandidateId:review?.candidate_id,recheck,onLater:leaveReview,onRecheck:(candidate,discuss,correction={})=>action('recheck:'+candidate.id,'assistant.recheck',{candidate_id:candidate.id,revision:candidate.revision,current_revision:revision,session_id:data.session_id,discuss,...correction},discuss?'已带原稿回对话，请先核对变化。':''),onApply:(candidate,continueAfter)=>action(candidate.id,'assistant.apply',{session_id:data.session_id,...(continueAfter?{continue_after:true}:{}),candidate_id:candidate.id,revision:candidate.revision,confirmed:true},(candidate.changes.some(change=>change.kind==='professional_report')?'已保存报告草稿，本版仍待本人核对。':'已将确认的修改保存到当前项目。')+(continueAfter?'助手将沿本次保存的记录继续。':'')),onReject:candidate=>action(candidate.id,'assistant.reject',{candidate_id:candidate.id,session_id:data.session_id},'已暂不采用这份建议，项目记录未改。')}):null)))
}
module.exports={ProjectChat,Change,FormalConfirmation,CandidateReview}
