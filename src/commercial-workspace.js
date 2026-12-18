// Optional single-owner contract ledger. Harness prepares plans; the owner records actual facts.
const cmOriginalRender=render,cmCache=new Map();let cmDisposed=false;
const cmKinds={contract:'合同',milestone:'履约节点',receipt:'收款',invoice:'发票'};
const cmStatuses={draft:'草稿',signed:'已签署',terminated:'已终止',planned:'计划',in_progress:'进行中',delivered:'已交付待验收',accepted:'已验收',cancelled:'已取消',received:'已到账',refunded:'已退款',issued:'已开票',credited:'已红冲',void:'已作废'};
const cmActionNames={sign:'登记已签署',terminate:'登记终止',start:'开始履约',deliver:'登记交付',accept:'登记验收',cancel:'取消节点',receive:'登记实际到账',issue:'登记实际开票',refund:'登记实际退款',credit:'登记实际红冲',allocate:'关联付款节点',void:'登记作废'};
headings.commercial=['合同与收款','按需管理合同、履约、回款与发票；助手准备安排，实际结果由你核对。'];
wsViewNames.commercial=odNames.commercial='合同与收款';odGuides.commercial=headings.commercial[1];if(!odProjectViews.includes('commercial'))odProjectViews.push('commercial');mwKinds.commercial='合同与收款';
function cmKey(){return wsMode+':'+projectId();}
function cmEntry(){return cmCache.get(cmKey());}
function cmItems(){return cmEntry()?.data?.items||[];}
function cmCurrent(){return cmEntry()?.data?.current||cmItems().filter(row=>row.current!==false);}
function cmSelected(){return wsRead('commercial-selection:'+projectId(),'');}
function cmSelect(id){wsWrite('commercial-selection:'+projectId(),id);}
function cmLabel(row){return cmStatuses[row?.status]||row?.status||'待核对';}
function cmMoney(minor,currency='CNY'){return minor==null?'金额待明确':h(currency)+' '+(minor/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});}
function cmAmount(row){return cmMoney(row.kind==='milestone'?row.payment_amount_minor:row.amount_minor,row.currency);}
function cmContract(row){return row.kind==='contract'?row:cmItems().find(item=>item.id===row.contract_id);}
function cmSameContract(row,contract){const owner=cmContract(row);return owner?.family_id===contract.family_id||owner?.id===contract.id;}
function cmButton(action,id,label){return `<button type="button" class="linked" data-cm-action="${h(action)}" data-cm-id="${h(id)}">${h(label||cmActionNames[action]||'继续办理')}</button>`;}
function cmActions(row){
 if(row.current===false)return '';
 const actions=row.kind==='contract'?row.status==='draft'?['sign']:row.status==='signed'?['terminate']:[]:row.kind==='milestone'?({planned:['start','deliver','accept','cancel'],in_progress:['deliver','accept','cancel'],delivered:['accept','cancel']})[row.status]||[]:row.kind==='receipt'?row.status==='planned'?['receive','void']:row.status==='received'?['refund','allocate','void']:row.status==='refunded'?['void']:[]:row.kind==='invoice'?row.status==='planned'?['issue','void']:row.status==='issued'?['credit','allocate','void']:row.status==='credited'?['void']:[]:[];
 const first=actions[0],more=actions.slice(1).map(action=>cmButton(action,row.id)).join('');
 return (first?cmButton(first,row.id):'')+`<details class="cm-more"><summary>更多</summary><div>${more}${(row.kind==='contract'&&['draft','signed'].includes(row.status)||row.kind==='milestone'&&['planned','in_progress'].includes(row.status)||['receipt','invoice'].includes(row.kind)&&row.status==='planned')?`<button type="button" class="linked" data-cm-edit="${h(row.id)}">${row.status==='draft'||row.status==='planned'?'修改安排':'拟定变更'}</button>`:''}<button type="button" class="linked" data-cm-history="${h(row.id)}">查看历史与依据</button></div></details>`;
}
function cmMetrics(summary){return (summary.currencies||[]).map(value=>`<section class="cm-currency" aria-label="${h(value.currency)}经营汇总"><div class="cm-currency-title"><b>${h(value.currency)}</b><small>按已登记事实计算${value.unknown_contracts?' · '+value.unknown_contracts+' 份合同尚未计入已签金额':''}</small></div><dl class="cm-metrics">${[['已签合同',value.contract_amount_minor],['实际净收款',value.net_received_minor],['合同未收款',value.outstanding_minor],['到期节点余额',value.due_minor]].map(([label,amount])=>`<div><dt>${label}</dt><dd>${cmMoney(amount,value.currency)}</dd></div>`).join('')}</dl><p class="cm-metric-note">${value.unallocated_received_minor?'待关联到账 '+cmMoney(value.unallocated_received_minor,value.currency)+'，先核对节点分配。 ':''}实际净开票 ${cmMoney(value.net_invoiced_minor,value.currency)} · 待开票计划 ${cmMoney(value.pending_invoice_minor,value.currency)}${value.unknown_milestones?' · '+value.unknown_milestones+' 个付款节点金额待明确':''}</p></section>`).join('');}
function cmRows(rows,kind){
 if(!rows.length)return `<p class="cm-empty">暂无${h(cmKinds[kind])}记录。需要时再添加，或告诉项目助手准备。</p>`;
 return `<div class="table-wrap"><table class="cm-table" aria-label="${h(cmKinds[kind])}明细"><thead><tr><th>事项</th><th>${kind==='milestone'?'约定收款':'金额'}</th><th>当前状态 / 日期</th><th>继续办理</th></tr></thead><tbody>${rows.map(row=>`<tr><td><b>${h(row.title)}</b>${row.kind==='milestone'?'<small>'+h(row.deliverable||'交付物待明确')+'</small>':''}${row.invoice_no?'<small>发票号 '+h(row.invoice_no)+'</small>':''}${row.source_id?'<small>关联原'+(kind==='receipt'?'到账':'发票')+'，不覆盖原记录</small>':''}</td><td>${cmAmount(row)}</td><td><span class="cm-status">${h(cmLabel(row))}</span><small>${h(row.received_on||row.issued_on||row.actual_on||row.accepted_on||row.delivery_due_date||row.due_date||'未约定日期')}</small>${row.kind==='milestone'&&row.delivery_due_date&&row.due_date?'<small>收款 '+h(row.due_date)+'</small>':''}</td><td><div class="cm-row-actions">${cmActions(row)}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function cmDetail(contract){
 if(!contract)return '';
 const rows=cmCurrent().filter(item=>item.kind!=='contract'&&cmSameContract(item,contract)),summary=cmEntry()?.data?.summary?.contracts?.find(row=>row.family_id===contract.family_id||row.contract_id===contract.id);
 return `<section class="cm-detail" aria-label="当前合同事项"><header><div><p>${h(contract.customer||'客户待明确')} · ${h(contract.contract_no||'合同编号未登记')}</p><h2>${h(contract.title)}</h2><small>${h(cmLabel(contract))} · v${h(contract.version)}${summary?.effective_contract_id&&summary.effective_contract_id!==contract.id?' · 本版变更尚未签署，统计仍采用已签版本':''}</small></div><div class="cm-row-actions">${cmActions(contract)}</div></header>${contract.summary?'<p class="cm-contract-summary">'+h(contract.summary)+'</p>':''}${['milestone','receipt','invoice'].map(kind=>`<section class="cm-record-group"><div class="cm-section-heading"><h3>${h({milestone:'履约与付款节点',receipt:'收款与退款',invoice:'开票与红冲'}[kind])}</h3><button type="button" class="linked" data-cm-add="${kind}" data-cm-contract="${h(contract.id)}">＋ ${h({milestone:'安排节点',receipt:'安排收款',invoice:'安排开票'}[kind])}</button></div>${cmRows(rows.filter(row=>row.kind===kind),kind)}</section>`).join('')}</section>`;
}
function cmCommercial(){
 if(!projectId()||isGlobal())return '<section class="cm-workspace"><p>请选择项目，再查看合同与收款。</p></section>';
 const entry=cmEntry(),data=entry?.data||{},contracts=cmCurrent().filter(item=>item.kind==='contract'),selected=contracts.find(row=>row.id===cmSelected())||contracts[0],alerts=data.summary?.alerts||[];
 return `<section class="cm-workspace" aria-label="项目合同与收款"><header class="cm-heading"><div><p>${h(state.active_project.name)}</p><h1>合同与收款</h1><small>只办理本项目实际需要的合同与经营事项。</small></div><div><button type="button" class="outline-button" data-cm-refresh ${entry?.loading?'disabled':''}>${entry?.loading?'正在读取…':'重新读取'}</button><button type="button" class="primary" data-cm-assistant>告诉助手安排</button></div></header>${entry?.error?'<p role="alert" class="cm-error">尚未读全：'+h(entry.error)+' <button class="linked" data-cm-refresh>重试</button></p>':''}${cmMetrics(data.summary||{})}${alerts.length?`<section class="cm-alerts"><h2>接着处理 <small>${alerts.length}</small></h2><ul>${alerts.slice(0,4).map(row=>`<li><div><b>${h(row.title)}</b><p>${h(row.summary||row.status)}</p></div>${cmButton(row.commercial_action||'inspect',row.record_id,'查看并继续 →')}</li>`).join('')}</ul>${alerts.length>4?'<p>其余事项可在“待我处理”中查看。</p>':''}</section>`:''}<section class="cm-contract-index"><div class="cm-section-heading"><h2>合同 <small>${contracts.length}</small></h2><button type="button" class="linked" data-cm-add="contract">＋ 添加合同草稿</button></div>${contracts.length?`<div class="cm-contract-tabs" role="group" aria-label="选择合同">${contracts.map(row=>`<button type="button" data-cm-select="${h(row.id)}" aria-pressed="${selected?.id===row.id}" class="${selected?.id===row.id?'is-selected':''}"><b>${h(row.title)}</b><small>${h(cmLabel(row))} · ${cmAmount(row)}</small></button>`).join('')}</div>`:`<div class="cm-empty"><b>${entry?.loading?'正在读取…':'本项目尚无合同记录'}</b><p>可直接告诉助手：“为这个项目准备合同和分期收款安排”，再核对金额与条件。</p></div>`}</section>${cmDetail(selected)}<p class="cm-boundary">金额按币种分别统计；到期节点余额按关联计算，待分配到账先核对节点。未知金额保留待明确，历史版本与依据保留。这里只登记事实，不执行签署、付款或税务开票。</p></section>`;
}
function cmPaint(){const own=document.querySelector('.cm-workspace');if(!own||view!=='commercial'||cmDisposed)return;const wrapper=document.createElement('div');wrapper.innerHTML=cmCommercial();own.replaceWith(wrapper.firstElementChild);}
async function cmRead(force=false){
 const id=projectId(),key=cmKey(),old=cmCache.get(key),revision=state.revision;if(cmDisposed||!id||isGlobal())return;
 if(old?.loading)return old.promise;if(!force&&old?.revision===revision&&old.data)return old.data;
 const entry={...old,revision,loading:true,error:''};cmCache.set(key,entry);cmPaint();
 entry.promise=(async()=>{try{const data=await api('/api/commercial?project_id='+encodeURIComponent(id));if(!cmDisposed&&cmCache.get(key)===entry)entry.data=data;return data;}catch(error){if(cmCache.get(key)===entry)entry.error=error.message;throw error;}finally{entry.loading=false;if(!cmDisposed&&cmKey()===key)cmPaint();}})();return entry.promise;
}
function cmChrome(){const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');if(!frame)return;frame.classList.toggle('cm-custom-view',view==='commercial'&&dwLayout==='full');const group=frame.querySelector('.od-nav-project');if(group&&dwLayout==='full'){let button=group.querySelector('[data-cm-view]');if(!button){button=document.createElement('button');button.type='button';button.dataset.cmView='commercial';button.textContent='合同与收款';group.append(button);}button.hidden=isGlobal();button.classList.toggle('active',view==='commercial');if(view==='commercial')button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');odFocusNavigation();}}
render=function(){cmOriginalRender();cmChrome();if(view==='commercial')void cmRead().catch(()=>{});};
function cmRequestId(){return document.createElement('i').ownerDocument.defaultView.crypto?.randomUUID?.()||'commercial-'+Date.now()+'-'+Math.random().toString(36).slice(2);}
function cmDate(name,label,value='',required=false){return input(name,label,value,required).replace('<input ','<input type="date" ');}
function cmToday(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function cmForm(route,fields,record=null,extra={}){return `<form id="commercial-form" data-type="commercial-${h(route)}-${h(extra.kind||record?.kind||'')}-${h(extra.action||'')}" data-route="${h(route)}" data-cm-revision="${state.revision}">${wfHidden('project_id',projectId())}${wfHidden('request_id',cmRequestId())}${wfHidden('record_id',record?.id||'')}${Object.entries(extra).map(([key,value])=>wfHidden(key,value)).join('')}<div class="form-project-context"><span>保存到项目</span><b>${h(state.active_project.name)}</b></div><div class="form-grid">${fields}</div><div id="form-error" class="form-error" role="alert" hidden></div><div class="form-footer"><p>保存这次变化，原件与历史版本保留。</p><button type="submit" class="primary">${route==='confirm'?'保存本人核对结果':'保存安排'}</button></div></form>`;}
function cmOpenEdit(kind,record=null,contractId=''){
 const contract=record?cmContract(record):cmItems().find(row=>row.id===contractId),value=record||{},isContract=kind==='contract';if(!isContract&&!contract)return notify('请先选择合同，再安排事项。',true);
 const options=cmCurrent().filter(row=>row.kind==='milestone'&&cmSameContract(row,contract||{}));
 let fields=isContract?input('title','合同名称',value.title||state.active_project.name+' · 本期合同')+input('customer','客户名称',value.customer||'',false)+input('amount','合同金额',value.amount??'',false,'未明确可留空')+input('currency','币种',value.currency||'CNY')+`<details class="form-field wide"><summary>编号与范围说明（选填）</summary>${input('contract_no','合同编号',value.contract_no||'',false)}${area('summary','本期范围与约定',value.summary||'',false)}</details>`:wfHidden('contract_id',contract.id)+`<div class="form-field wide cm-inherited"><b>${h(contract.title)}</b><small>沿用本合同与币种 ${h(contract.currency)}。</small></div>`+input('title','事项名称',value.title||contract.title+' · '+cmKinds[kind])+(kind==='milestone'?area('deliverable','本节点交回什么',value.deliverable||'',false)+input('payment_amount','约定收款金额',value.payment_amount??'',false,'未明确可留空')+`<details class="form-field wide"><summary>验收条件与日期（选填）</summary>${area('acceptance','验收条件',value.acceptance||'',false)}${cmDate('delivery_due_date','交付期限',value.delivery_due_date||'')}${cmDate('due_date','收款期限',value.due_date||'')}${select('invoice_required','是否已约定开票',[{value:'',label:'待明确'},{value:'true',label:'需要'},{value:'false',label:'无需'}],value.invoice_required==null?'':String(value.invoice_required),false)}${cmDate('invoice_due_date','约定开票日期',value.invoice_due_date||'')}</details>`:input('amount',kind==='receipt'?'本次收款金额':'本次开票金额',value.amount??'',false,'未明确可留空')+select('milestone_id','对应节点',[{value:'',label:'不指定节点'},...options.map(row=>({value:row.id,label:row.title}))],value.milestone_id||(options.length===1?options[0].id:''),false)+`<details class="form-field wide"><summary>期限与补充说明（选填）</summary>${cmDate('due_date','约定日期',value.due_date||'')}${area('note','补充说明',value.note||'',false)}</details>`);
 show(record?'修改安排 · '+record.title:'安排'+cmKinds[kind],cmForm(record?'revise':'save',fields,record,{kind}), 'CONTRACT & CASH');
}
function cmOpenConfirm(record,action){
 if(!record||record.current===false)return notify('事项已变化，请重新读取最新版本。',true);
 if(!cmActionNames[action])return cmOpenHistory(record);
 if(action==='sign'&&(!record.customer||record.amount_minor===null)){notify('签署前先补齐客户与金额，再核对实际结果。');return cmOpenEdit(record.kind,record);}
 if(['receive','issue'].includes(action)&&!(record.amount_minor>0)){notify('请先补齐本次计划金额，再登记实际结果。');return cmOpenEdit(record.kind,record);}
 const dateKeys={allocate:['actual_on','本次关联日期'],sign:['signed_on','实际签署日期'],terminate:['terminated_on','实际终止日期'],receive:['received_on','实际到账日期'],issue:['issued_on','实际开票日期']},[dateKey,dateLabel]=dateKeys[action]||['actual_on','实际发生日期'];
 const reversal=action==='refund'||action==='credit';let fields=`<div class="form-field wide cm-inherited"><b>${h(record.title)} · v${h(record.version)}</b><p>${h(cmLabel(record))} · ${cmAmount(record)}</p><small>请核对实际凭据与适用范围。</small></div>`+cmDate(dateKey,dateLabel,cmToday(),true);
 if(action==='accept'&&(!record.deliverable||!record.acceptance))fields+=area('actual_acceptance_scope','本次实际验收内容与判据','',true);
 if(action==='allocate'){
  const contract=cmContract(record),nodes=cmCurrent().filter(row=>row.kind==='milestone'&&row.status!=='cancelled'&&cmSameContract(row,contract)),oldNode=cmItems().find(row=>row.id===record.milestone_id),selected=nodes.find(row=>row.family_id===oldNode?.family_id)?.id||'';
  fields+=select('milestone_id','对应付款节点',[{value:'',label:'暂不关联节点'},...nodes.map(row=>({value:row.id,label:row.title}))],selected,false)+`<p class="form-field wide">本次同时关联此笔收款或发票下已有的有效退款、红冲；原金额、实际发生日期与凭据保留。</p>`;
 }
 if(reversal)fields+=input('amount',action==='refund'?'本次实际退款金额':'本次实际红冲金额','',true);
 if(action==='issue'||action==='credit')fields+=input('invoice_no',action==='credit'?'红冲发票号码':'实际发票号码','',true);
 fields+=area('evidence','实际依据与本人核对结论','',true)+`<label class="check-line form-field wide"><input name="confirmed" type="checkbox" value="true" required>我已核对实际${h({sign:'签署',terminate:'终止',start:'开始',deliver:'交付',accept:'验收',cancel:'取消',receive:'到账',issue:'开票',refund:'退款',credit:'红冲',void:'作废',allocate:'节点关联'}[action])}事实与依据。本次仅登记结果或关联。</label>`;
 show(cmActionNames[action],cmForm('confirm',fields,reversal?null:record,{action,...reversal?{source_id:record.id,kind:record.kind}:{} }), 'RECORD ACTUAL FACT');
}
function cmOpenHistory(record){const rows=cmItems().filter(row=>row.family_id===record.family_id);show(record.title+' · 历史与依据',rows.map(row=>`<section class="cm-history"><h3>v${h(row.version)} · ${h(cmLabel(row))}${row.current!==false?' · 当前':''}</h3><p>${cmAmount(row)}</p>${row.evidence?'<p>'+h(row.evidence)+'</p>':''}${row.actual_acceptance_scope?'<p>实际验收内容与判据：'+h(row.actual_acceptance_scope)+'</p>':''}${row.allocation_evidence?'<p>节点关联 '+h(row.allocation_on||'')+'：'+h(row.allocation_evidence)+'</p>':''}${row.deliverable?'<p>'+h(row.deliverable)+'</p>':''}${row.acceptance?'<p>验收条件：'+h(row.acceptance)+'</p>':''}${row.path?sourceButton(row.path,'查看这一版原件'):''}</section>`).join(''),'SAVED HISTORY');}
async function cmOpenRecord(detail){
 const {project_id:project, id,commercial_action:action}=detail;if(!project)return notify('请先选择事项所属项目。',true);if(project!==projectId()||isGlobal())await mhProject(project);if(project!==projectId())throw new Error('项目切换未完成。');
 dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();dwLayout='full';wsWrite('layout','full');view='commercial';render();await cmRead(true);const item=cmItems().find(row=>row.id===id);if(!item)throw new Error('原事项不在当前项目，请重新读取。');const current=cmCurrent().find(row=>row.family_id===item.family_id);if(current?.id!==item.id)throw new Error('事项已有新版本，请核对最新记录后继续。');const contract=cmContract(item);if(contract)cmSelect(cmCurrent().find(row=>row.kind==='contract'&&row.family_id===contract.family_id)?.id||contract.id);cmPaint();wsRememberNavigation();if(action&&action!=='inspect')cmOpenConfirm(item,action);else cmOpenHistory(item);
}
for(const name of ['fde-continue-record','fde-matter-continue'])document.addEventListener(name,event=>{
 const detail=event.detail||{},selected=detail.selected_action||detail.actions?.[0]||{},action=typeof detail.action==='object'?detail.action.action:detail.action;
 if(!['commercial-confirm','commercial'].includes(action)&&!['commercial-confirm','commercial'].includes(selected.action)&&detail.kind!=='commercial')return;event.preventDefault();event.stopImmediatePropagation();if(busy||dwNoteBusy)return notify('正在保存，请保存后再继续。',true);
 cmOpenRecord({project_id:detail.project_id,id:selected.id||detail.id||detail.record_id,commercial_action:selected.commercial_action||detail.commercial_action}).catch(error=>notify(error.message,true));
},true);
document.addEventListener('click',async event=>{const button=event.target.closest?.('button');if(!button||!Object.keys(button.dataset).some(key=>/^cm[A-Z]/.test(key)))return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;try{
 if(button.dataset.cmView){dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();dwLayout='full';wsWrite('layout','full');view='commercial';render();wsRememberNavigation();return;}
 if(button.hasAttribute('data-cm-refresh'))return await cmRead(true);
 if(button.hasAttribute('data-cm-assistant'))return obAgent('请先读取本项目本期约定与 commercial 合同经营记录。按我的描述准备合同草稿、履约和付款节点、收款或开票计划；沿原事项带入已有信息。实际签署、验收、到账和开票只准备准确的本人办理入口，不替我确认。先问清本次需要办理什么。');
 if(button.dataset.cmSelect){cmSelect(button.dataset.cmSelect);cmPaint();return;}
 if(button.dataset.cmAdd)return cmOpenEdit(button.dataset.cmAdd,null,button.dataset.cmContract);
 const id=button.dataset.cmEdit||button.dataset.cmHistory||button.dataset.cmId,item=cmItems().find(row=>row.id===id);if(!item)throw new Error('事项已变化，请重新读取。');
 if(button.dataset.cmEdit)return cmOpenEdit(item.kind,item);
 if(button.dataset.cmHistory)return cmOpenHistory(item);
 if(button.dataset.cmAction)return cmOpenConfirm(item,button.dataset.cmAction);
 }catch(error){notify(error.message,true);}},true);
document.addEventListener('submit',async event=>{
 const form=event.target;if(form.id!=='commercial-form')return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;
 const data=new FormData(form),payload=Object.fromEntries(data),route=form.dataset.route,key=wsDraftKey,id=projectId();delete payload.record_id;if(data.get('record_id'))payload.id=data.get('record_id');payload.revision=Number(form.dataset.cmRevision);for(const field of Object.keys(payload))if(field.startsWith('draft_'))delete payload[field];
 for(const field of ['amount','payment_amount'])if(field in payload&&payload[field]==='')payload[field]=null;
 if('invoice_required'in payload)payload.invoice_required=payload.invoice_required===''?null:payload.invoice_required==='true';
 if(route==='confirm'){if(data.get('confirmed')!=='true')return formError('请本人核对实际事实与依据后确认。');payload.confirmed=true;}
 if(payload.project_id!==id)return formError('项目已切换，请回到原项目重新核对。');
 busy=true;wsSaveDraft();const buttons=[...form.querySelectorAll('button')],labels=buttons.map(button=>button.textContent);buttons.forEach(button=>{button.disabled=true;if(button.type==='submit')button.textContent='正在保存…';});
 try{
  await api('/api/commercial/'+route,payload);wsClearDraft(key);dialog.close();cmCache.delete(cmKey());render();
  try{await loadProject(id);await refreshPortfolio();await cmRead(true);render();notify('本次'+(route==='confirm'?'实际结果':'安排')+'已保存，历史版本保留。');}catch(error){notify('本次记录已保存；页面重新读取未成功，请点“重新读取”。'+error.message,true);}
 }catch(error){formError(error.message);}finally{busy=false;buttons.forEach((button,index)=>{button.disabled=false;button.textContent=labels[index];});}
},true);
const cmOriginalResumeDraft=wsResumeDraft;
wsResumeDraft=function(index){
 const meta=wsDraftIndex().filter(row=>row.project_id===(projectId()||''))[index],draft=meta&&wsRead('draft:'+meta.key,null);if(!draft?.type?.startsWith('commercial-'))return cmOriginalResumeDraft(index);
 const value=name=>draft.fields.find(field=>field.name===name)?.value||'',route=draft.type.split('-')[1],kind=value('kind');
 void cmRead(true).then(()=>{const id=value('record_id'),record=cmItems().find(row=>row.id===id);if(record&&record.current===false)throw new Error('草稿对应的事项已有新版本；请先核对最新事项，再对照旧草稿。');if(route==='confirm'){const source=value('source_id');cmOpenConfirm(record||cmItems().find(row=>row.id===source),value('action'));}else cmOpenEdit(kind,record||null,value('contract_id'));}).catch(error=>notify(error.message,true));
};
document.addEventListener('fde-dispose',()=>{cmDisposed=true;cmCache.clear();});
