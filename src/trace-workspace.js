// Keep the selected immutable version while the matters list refreshes. An
// unconfirmed attachment belongs only to this project and this revision.
let ftPick={};
function ftSelect(origin=''){
 ftPick={project:projectId(),revision:state.revision,origin,target:'',confirmed:false};
}
function ftChain(){
 return (state.evidence_chains||[]).find(row=>row.root.id===ftPick.origin);
}
function ftReadOnly(){
 return state.method_guidance?.read_only||['暂停','本期完成','已结束'].includes(state.context?.engagement_status);
}
function ftStale(){
 const current=mwEntry(projectId())?.data?.projects?.find(row=>row.id===projectId());
 return ftPick.stale||current?.revision>state.revision;
}
function ftTitle(item){
 return item.kind==='professional'?item.title+' · v'+item.version+(item.current?'':'（历史版）'):item.title;
}
function ftKind(item){
 if(item.kind==='professional')return fmTopics[item.practice_type]||'专业成果';
 if(item.kind==='validation')return item.actual_run?'实际验证':item.status==='样例'?'验证样例':['待验证','未运行'].includes(item.status)?'验证计划':'未实测';
 return mwKinds[item.kind]||'记录';
}
function ftRecord(item){
 return '<button type="button" class="linked" data-ft-record="'+h(item.id)+'">'+h(ftTitle(item))+' →</button>';
}
function ftSources(chain){
 const selected=(state.professionals||[]).find(row=>row.id===chain.root.id);
 const known=new Set(chain.sources.map(row=>row.id));
 // File citations only identify the reviewed input. They grant no read access.
 const other=(selected?.source_refs||[]).filter(row=>!known.has(row.record_id)).map(row=>h(row.name||'已选资料'));
 return '<div class="ft-source">所选成果 '+ftRecord(chain.root)+'<span>'+h(chain.root.status)+'</span></div>'+
  (chain.sources.length?'<div class="ft-source">引用记录 '+chain.sources.map(ftRecord).join('')+'</div>':'')+
  (other.length?'<div class="ft-source">引用资料 <span>'+other.join('、')+'</span></div>':'');
}
function ftTargets(chain){
 const rows=[];
 const offer=(kind,row,title)=>{
  if(row.source_professional_ids?.includes(chain.root.id)||chain.sources.some(source=>source.id===row.id))return;
  rows.push({kind,id:row.id,label:mwKinds[kind]+' · '+title+' · '+(row.status||'待核对')});
 };
 for(const row of lists('tasks'))offer('task',row,row.title);
 for(const req of lists('requirements'))for(const row of req.versions||[])offer('version',row,req.name+' · '+row.name);
 return rows;
}
function ftOptions(rows,selected){
 const counts=new Map();
 for(const row of rows)counts.set(row.label,(counts.get(row.label)||0)+1);
 return rows.map(row=>'<option value="'+h(row.id)+'" '+(row.id===selected?'selected':'')+'>'+h(row.label)+(counts.get(row.label)>1?' · '+h(row.id):'')+'</option>').join('');
}
function ftActions(chain){
 if(ftReadOnly())return '<p>本期只读，可打开原记录回顾。</p>';
 const targets=ftTargets(chain);
 return '<div class="ft-actions"><button class="linked" type="button" data-ft-ask>请助手起草下一步 ↗</button>'+
  (targets.length?'<details '+(ftPick.target?'open':'')+'><summary>关联已有行动或需求版本</summary>'+
   '<div class="ft-form"><label>关联到<select data-ft-target aria-label="选择已有行动或需求版本"><option value="">选择记录</option>'+ftOptions(targets,ftPick.target)+'</select></label>'+
   '<label><input type="checkbox" data-ft-confirm '+(!ftPick.target?'disabled':'')+(ftPick.confirmed?' checked':'')+'>已核对来源版本和所选记录</label>'+
   '<button type="button" class="outline-button" data-ft-link '+(!ftPick.confirmed||ftPick.saving?'disabled':'')+'>'+(ftPick.saving?'正在关联…':'确认追加关联')+'</button></div>'+
   '<p>只追加来源，保留原记录、办理状态和已有引用。</p></details>':'')+'</div>';
}
function ftDownstream(chain){
 const nodes=new Map(chain.nodes.map(row=>[row.id,row])),parents=new Map();
 for(const link of chain.links){
  if(!parents.has(link.to))parents.set(link.to,new Set());
  parents.get(link.to).add(link.from);
 }
 const rows=chain.nodes.filter(item=>item.id!==chain.root.id);
 if(!rows.length)return '<p>尚未记录这版成果的后续用途。</p>';
 return '<ol class="ft-records" aria-label="后续关联记录">'+rows.map(item=>{
  const previous=[...parents.get(item.id)||[]].map(id=>nodes.get(id)).filter(Boolean);
  const from=previous.map(row=>row.id===chain.root.id?'所选成果':ftTitle(row)).join('、');
  const detail=[item.sample_id?'样本 '+item.sample_id+'，输入 '+item.sample_input+'，预期 '+item.expected_output+'，实测 '+(item.actual_output||'未运行'):'',
    item.comparison?.reason,item.acceptance,item.receipt_conditions,item.package_count?'材料包 '+item.package_count+' 份':''].filter(Boolean).join(' · ');
  return '<li><b>'+h(ftKind(item))+'</b>'+ftRecord(item)+'<span>'+h(item.status)+'</span><small>来自 '+h(from)+'</small>'+(detail?'<small class="ft-outcome">'+h(detail)+'</small>':'')+'</li>';
 }).join('')+'</ol>';
}
function ftReverse(chains){
 const ids=new Map();
 for(const chain of chains)for(const row of [...chain.nodes,...chain.sources]){
  if(!['build','validation','delivery','deployment','version','task'].includes(row.kind))continue;
  if(!ids.has(row.id))ids.set(row.id,{id:row.id,label:ftKind(row)+' · '+ftTitle(row),origins:new Map()});
  ids.get(row.id).origins.set(chain.root.id,chain.root);
 }
 if(!ids.size)return '';
 const match=ids.get(ftPick.record);
 return '<details class="ft-reverse" '+(match?'open':'')+'><summary>从实现、检查或交接反查业务问题</summary>'+
  '<select data-ft-reverse aria-label="按关联记录反查"><option value="">选择一条已关联的记录</option>'+ftOptions([...ids.values()],match?.id)+'</select>'+
  (match?'<div class="ft-source">有明确关联的成果 '+[...match.origins.values()].map(row=>'<button type="button" class="linked" data-ft-case="'+h(row.id)+'">'+h(ftTitle(row))+' · '+h(row.id.slice(-8))+' →</button>').join('')+'</div>':'')+'</details>';
}
function fmTraceArchive(){
 const chains=state.evidence_chains||[];
 if(ftPick.project!==projectId())ftSelect(fjSelection()?.route?.id||'');
 if(ftPick.revision!==state.revision)ftSelect(ftPick.origin);
 const chain=ftChain();
 const options=chains.slice().reverse().map(({root})=>({id:root.id,label:ftKind(root)+' · '+ftTitle(root)}));
 const header='<div class="ft-heading"><h2>成果去向</h2>'+
  (chains.length?'<select data-ft-origin aria-label="选择来源成果版本"><option value="">选择成果版本，查看来源和后续记录</option>'+ftOptions(options,chain?.root.id)+'</select>':'<span>保存专业成果后，可按版本查看后续用途。</span>')+
  '<button type="button" class="linked" data-pr-view="professional">专业成果 →</button></div>';
 const detail=chain?ftSources(chain)+ftDownstream(chain)+ftActions(chain):
  (chains.length?'<p>仅展示有明确关联的版本。同名记录不会合并，缺少关联时可选择来源成果并核对后补充。</p>':'');
 return '<section class="ft-archive" tabindex="-1" aria-label="成果去向" data-ft-project="'+h(projectId())+'" data-ft-revision="'+h(state.revision)+'">'+header+ftReverse(chains)+
  (ftStale()?'<p role="alert">项目记录已变化，请重新读取后核对。 <button class="linked" data-ft-refresh>重新读取项目</button></p>':detail)+
  (ftPick.error?'<p role="alert">'+h(ftPick.error)+'</p>':'')+'</section>';
}
function ftPaint(focus){
 const root=document.querySelector('.ft-archive');
 if(!root||view!=='matters'||root.dataset.ftProject!==projectId())return;
 const box=document.createElement('div');box.innerHTML=fmTraceArchive();
 const next=box.firstElementChild;root.replaceWith(next);
 if(focus)next.querySelector(focus)?.focus({preventScroll:true});
}
function ftCurrent(node){
 const box=node.closest('.ft-archive');
 return !mwDisposed&&node.isConnected&&view==='matters'&&box?.dataset.ftProject===projectId()&&box.dataset.ftRevision===String(state.revision);
}
document.addEventListener('change',event=>{
 const input=event.target;
 if(!input.matches?.('[data-ft-reverse],[data-ft-origin],[data-ft-target],[data-ft-confirm]')||!ftCurrent(input)||busy)return;
 if(input.hasAttribute('data-ft-reverse')){ftSelect();ftPick.record=input.value;ftPaint('[data-ft-reverse]');return;}
 if(input.hasAttribute('data-ft-origin')){ftSelect(input.value);ftPaint('[data-ft-origin]');return;}
 if(!ftChain()||ftReadOnly()||ftStale())return;
 if(input.hasAttribute('data-ft-target')){
  ftPick.target=input.value;ftPick.confirmed=false;ftPick.error='';
  ftPaint('[data-ft-target]');
 }else{
  ftPick.confirmed=input.checked&&!!ftPick.target;
  input.closest('.ft-form').querySelector('[data-ft-link]').disabled=!ftPick.confirmed;
 }
});
async function ftSave(button,refresh){
 const id=projectId(),revision=state.revision,chain=ftChain();
 const target=chain&&ftTargets(chain).find(row=>row.id===ftPick.target);
 if(!refresh&&(!target||!ftPick.confirmed||ftReadOnly()||ftStale()))return;
 const box=button.closest('.ft-archive'),pick=ftPick;
 busy=true;pick.saving=true;button.disabled=true;box.inert=true;
 const current=()=>!mwDisposed&&projectId()===id&&view==='matters';
 try{
  const next=refresh?await api('/api/state?project_id='+encodeURIComponent(id)):
   await api('/api/trace/link',{project_id:id,revision,kind:target.kind,id:target.id,source_professional_ids:[chain.root.id],confirmed:true});
  if(!current()||next.active_project?.id!==id||state.revision!==revision)return;
  state=next;ftSelect(ftPick.origin);mwCache.delete(mwKey(id));
  await refreshPortfolio();
  if(!current())return;
  render();
  if(!refresh)notify('已补充原成果版本的关联，办理状态保持不变。');
 }catch(error){
  if(current()){
   ftPick.saving=false;ftPick.confirmed=false;
   ftPick.error=error.message;
   if(error.status===409&&/刷新|更新/.test(error.message))ftPick.stale=true;
   ftPaint();
  }
 }finally{busy=false;pick.saving=false;button.disabled=false;box.inert=false;}
}
document.addEventListener('click',async event=>{
 const button=event.target.closest?.('[data-ft-case],[data-fm-trace],[data-ft-record],[data-ft-ask],[data-ft-link],[data-ft-refresh]');
 if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(!button.isConnected||busy||dwNoteBusy||!projectId()||isGlobal())return;
 const data=button.dataset,id=projectId();
 try{
  if(data.fmTrace){
   if(!state.evidence_chains?.some(row=>row.root.id===data.fmTrace))return notify('所选成果已变化，请刷新后核对。',true);
   ftSelect(data.fmTrace);
   await mwNavigate('matters',id);
   if(projectId()===id&&view==='matters'){
    const section=document.querySelector('.ft-archive');
    section?.scrollIntoView?.({block:'start'});section?.focus({preventScroll:true});
   }
   return;
  }
  if(!ftCurrent(button))return;
  if(data.ftCase){ftSelect(data.ftCase);ftPaint('[data-ft-origin]');return;}
  if(data.ftRefresh!==undefined)return await ftSave(button,true);
  const chain=ftChain();
  if(!chain||ftStale())return;
  if(data.ftRecord){
   const item=[...chain.nodes,...chain.sources].find(row=>row.id===data.ftRecord);
   if(!item)return;
   if(item.kind==='professional')return mwDispatch('fde-continue-record',{project_id:id,action:'professional',id:item.id});
   return wsTimeline(item.kind,item.id);
  }
  if(ftReadOnly())return;
  if(data.ftLink!==undefined)return await ftSave(button,false);
  if(data.ftAsk!==undefined)return await obAgent('请以选中的这版专业成果为来源，先核对已有行动和需求版本，避免重复。问我这次希望推进什么，给出可选方向并允许自填。确认意图后只准备行动或需求候选，用 source_professional_ids 关联所选原版，等我核对后再保存。','',{kind:'professional',record_id:chain.root.id});
 }catch(error){notify(error.message,true);}
},true);
