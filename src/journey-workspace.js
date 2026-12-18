// Only a local view preference. Never resolve the last edition by title.
function fjKey(){
 return 'case:'+projectId()+':'+state.work_journey.period;
}
function fjSelection(){
 const journey=state.work_journey;
 if(!journey)return {};
 const saved=wsRead(fjKey(),null);
 return {journey,route:journey.cases.find(item=>item.id===saved)||journey.overview};
}
function fjDetail(route,step){
 const section=route.sections.find(item=>item.key===step.key);
 const refs=section.refs.map(item=>'<button class="linked" data-fj-record="'+h(item.id)+'">'+h(item.title)+' · '+h(item.status)+' →</button>').join('');
 const more=section.count>section.refs.length?'<small>显示 '+section.refs.length+' / '+section.count+' 条</small>':'';
 const read=route.id?'<button class="linked" data-fm-trace="'+h(route.id)+'">查看来源与去向 →</button>':'<button class="linked" data-mw-view="matters">全部事项 →</button>';
 return '<div class="fj-detail" data-fj-active="'+h(step.key)+'"><div>'+h(step.question)+'</div>'+
  '<div class="fm-row">'+(refs||'<span>'+(route.id?'这版还没有关联记录，可到档案核实已有内容。':'本期暂无相关记录。')+'</span>')+more+'</div>'+
  '<div class="fm-row"><button type="button" class="linked" data-fj-ask>'+h(state.method_guidance.read_only?'请助手回顾':'和助手核对')+' · '+h(step.label)+' ↗</button>'+read+'</div></div>';
}
function fjJourney(selected){
 const {journey,route}=fjSelection();
 if(!journey)return '';
 const active=journey.steps.find(step=>step.key===selected);
 const options=journey.cases.map(row=>'<option value="'+h(row.id)+'" '+(route.id===row.id?'selected':'')+'>'+h(row.title+(row.scene?' · '+row.scene:''))+'</option>').join('');
 const picker=options?'<select aria-label="按业务问题查看" data-fj-case><option value="">本期全部记录 · 按类别查看</option>'+options+'</select>':'';
 const buttons=journey.steps.map(step=>{
  const section=route.sections.find(item=>item.key===step.key);
  return '<button type="button" data-fj-step="'+h(step.key)+'" aria-expanded="'+(step===active)+'" '+(!route.id&&step.key===journey.active?'aria-current="step"':'')+'>'+
   '<b>'+h(step.label)+(!route.id&&step.key===journey.active?'<em>建议先看</em>':'')+'</b><small>'+h(section.label)+'</small></button>';
 }).join('');
 return '<section class="fj-journey" aria-label="业务问题与依据" data-fj-revision="'+h(state.revision)+'" data-fj-id="'+h(route.id||'')+'">'+
  '<div class="fm-row"><h2>业务问题与依据</h2>'+picker+'</div>'+
  (route.id?'<p>'+h(route.scene||route.title)+' <small>仅看本版及其明确关联的本期记录</small></p>':'')+
  '<div class="fj-steps">'+buttons+'</div>'+
  (active?fjDetail(route,active):'')+'</section>';
}
function fjCurrent(button){
 const box=button.closest('.fj-journey');
 return box&&button.isConnected&&!mwDisposed&&!busy&&!dwNoteBusy&&!isGlobal()&&state.work_journey&&
  box.closest('[data-fm-project-id]')?.dataset.fmProjectId===projectId()&&box.dataset.fjRevision===String(state.revision);
}
function fjPaint(input,step,selector){
 const wrapper=document.createElement('div');
 wrapper.innerHTML=fjJourney(step);
 const next=wrapper.firstElementChild;
 input.closest('.fj-journey').replaceWith(next);
 next.querySelector(selector)?.focus({preventScroll:true});
}
document.addEventListener('change',event=>{
 const input=event.target;
 if(!input.matches?.('[data-fj-case]')||!fjCurrent(input))return;
 const selected=state.work_journey.cases.find(row=>row.id===input.value);
 if(input.value&&!selected)return;
 if(!wsWrite(fjKey(),selected?.id||''))notify('未能保存当前视图，请检查本地存储。',true);
 fjPaint(input,selected?'investigate':'','[data-fj-case]');
 fwSyncFocus();
});
document.addEventListener('click',async event=>{
 const button=event.target.closest?.('[data-fj-step],[data-fj-ask],[data-fj-record]');
 if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(!fjCurrent(button))return;
 const {journey,route}=fjSelection(),box=button.closest('.fj-journey');
 if((route.id||'')!==box.dataset.fjId)return fjPaint(button,'','[data-fj-case]');
 const active=box.querySelector('[data-fj-active]')?.dataset.fjActive;
 const key=button.dataset.fjStep||active,step=journey.steps.find(row=>row.key===key);
 if(!step)return;
 if(button.dataset.fjStep)return fjPaint(button,key===active?'':key,'[data-fj-step="'+key+'"]');
 try{
  if(button.dataset.fjRecord){
   const item=route.sections.find(row=>row.key===key).refs.find(row=>row.id===button.dataset.fjRecord);
   if(!item)return;
   if(item.kind==='professional')return mwDispatch('fde-continue-record',{project_id:projectId(),action:'professional',id:item.id});
   return wsTimeline(item.kind,item.id);
  }
  await obAgent(route.id?step.case_request:step.request,'',route.id?{kind:'professional',record_id:route.id}:{});
 }catch(error){notify(error.message,true);}
},true);
