// Project context stays with the workbench; Harness owns the conversation UI.
const pcOriginalRender=render,pcOriginalPrepare=wsPrepareAssistant,pcOriginalWelcome=welcome;
welcome=function(){
 if(!hostBridge?.onProjectChat||!isGlobal()||projects().length||wsMode==='demo')return pcOriginalWelcome();
 return `<section class="welcome card"><h1>先接手第一个项目</h1>
 <p>试着说“新建项目「客服助手」”。可以一起说出存放位置，也可以在预览前选择文件夹。</p>
 <div class="welcome-buttons"><button class="primary" data-pc-start-intake>在对话中添加项目 ${icon('arrow')}</button></div>
 <details><summary>手动添加或初始化</summary><div class="welcome-buttons"><button class="outline-button" data-create-project>新建项目</button><button class="outline-button" data-connect>接入已有项目</button><button class="outline-button" data-initialize-project>项目初始化</button></div></details>
 ${archivedProjects().length?`<button class="linked" data-view="project_management">查看并恢复已归档的 ${archivedProjects().length} 个项目 →</button>`:''}</section>`;
};
document.addEventListener('click',event=>{
 if(!event.target.closest?.('[data-pc-start-intake]')||!isGlobal())return;
 event.preventDefault();event.stopImmediatePropagation();hostBridge.onProjectChat({...pcContext(),main_view:true});
},true);
let pcContextKey='',pcDraftSequence=0;
function pcContext(){const global=isGlobal();return {mode:wsMode,scope:global?'workspace':'project',project_id:global?'':projectId()||'',name:global?'全部项目 · 工作总览':state.active_project?.name||'',revision:global?null:state.revision||0,view,layout:dwLayout,workspace_page:global?fwScreen:'',...(!global&&typeof fwPriorityFocus==='function'&&fwPriorityFocus()?{portfolio_focus:true}:{}),return_page:global?'':(fwLabels[fwReturn.screen||fwReturn.view]||'工作总览'),projects:projects().map(p=>({id:p.id,name:p.name,revision:p.revision})),files:global?[]:lists('tree').filter(f=>f.type==='file').map(f=>({path:f.path})).slice(0,2000)};}
function pcPublish(){
 if(!hostBridge?.onContext)return;
 const frame=document.getElementById('main')?.closest('.fde-web-document');let launcher=frame?.querySelector('#project-chat-launcher');
 if((isGlobal()||projectId())&&hostBridge.onProjectChat){
  if(!launcher){
   launcher=document.createElement('button');launcher.id='project-chat-launcher';launcher.type='button';launcher.dataset.projectChat='project';launcher.setAttribute('aria-label','展开项目对话');launcher.setAttribute('title','与当前项目对话');launcher.setAttribute('aria-haspopup','dialog');
   launcher.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 1-8 8H5l-4 3 1.5-6A8 8 0 1 1 20 11Z"/><path d="M8 10h6m-3-3v6"/></svg>';
   launcher.style.cssText='position:absolute;right:22px;bottom:18px;z-index:8;display:grid;place-items:center;width:46px;height:46px;border:1px solid #b6c9a9;border-radius:50%;padding:0;background:#eef5e7;color:#34563c;box-shadow:0 4px 18px #203d2820;cursor:pointer';
   if(!frame.querySelector('[data-chat-launcher-style]')){const style=document.createElement('style');style.dataset.chatLauncherStyle='';style.textContent=':host([data-chat-open="true"]) #project-chat-launcher{visibility:hidden}';frame.append(style);}frame.append(launcher);
  }
  launcher.setAttribute('aria-label',isGlobal()?'展开工作总览对话':'展开项目对话');launcher.setAttribute('title',isGlobal()?'查询当前空间的全部项目':'与当前项目对话');
 }else launcher?.remove();
 const context=pcContext(),key=JSON.stringify(context);if(key===pcContextKey)return;pcContextKey=key;hostBridge.onContext(context);
 if(hostBridge.projectPickerInHeader)pcCheck();
}
async function pcOpen(kind='project',id='',draft=true,text=''){
 if(!projectId()&&!isGlobal()){notify('请先选择一个项目，再和项目助手对话。',true);return;}
 dwPersistInlineDraft();wsSaveDraft();
 if(hostBridge?.onProjectChat)return hostBridge.onProjectChat({...pcContext(),kind,record_id:id,...draft&&!isGlobal()?{draft_request:String(++pcDraftSequence)+':'+Date.now(),...text?{draft_text:text}:{}}:{} });
 return pcOriginalPrepare(kind,id);
}
wsPrepareAssistant=pcOpen;
render=function(){pcOriginalRender();pcPublish();};
document.addEventListener('click',event=>{const button=event.target.closest?.('[data-project-chat]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();pcOpen(button.dataset.projectChat||'project',button.dataset.recordId||'',false).catch(e=>notify(e.message,true));},true);
document.addEventListener('fde-open-project',async event=>{
 const previousState=state,previousView=view,previousVisit=fwPriorityVisit;let switched=false;
 const id=event.detail?.project_id,done=event.detail?.onComplete,fail=message=>{if(switched){state=previousState;view=previousView;fwPriorityVisit=previousVisit;render();}notify(message,true);event.detail?.onError?.(message)};
 if(!id)return fail('请选择准确的项目。');
 if(busy||dwNoteBusy)return fail('正在保存本次办理，保存完成后可切换项目。');
 const target=event.detail?.preserve_view&&fwScreen==='index'?'matters':event.detail?.preserve_view&&!isGlobal()&&['overview','tasks','relations','validations','decisions','delivery','activity','files','matters','professional','commercial'].includes(view)?view:'overview';
 const frame=document.getElementById('main')?.closest('.fde-web-document');busy=true;if(frame){frame.inert=true;frame.setAttribute('aria-busy','true');}
 try{
  if(!projects().some(p=>p.id===id))await refreshPortfolio();
  const project=projects().find(p=>p.id===id);
  if(!project)return fail('此项目不在当前空间，请重新选择。');
  dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();if(event.detail?.operations){obEnabled=true;wsWrite('operations-brief',true);dwLayout='full';wsWrite('layout','full');}
  if(event.detail?.portfolio_focus===true)fwPriorityVisit={id,period:project.work_journey?.period};
  switched=true;view=target;await loadProject(id);
  if(projectId()!==id||isGlobal()){const toast=document.getElementById('toast');return fail(toast?.classList.contains('error')?toast.textContent:'项目读取未完成，请重试选择。');}
  notify('已切换到所选项目。');done?.(pcContext());
 }catch(error){fail(error.message);}
 finally{busy=false;if(frame){frame.inert=false;frame.removeAttribute('aria-busy');}}
});
document.addEventListener('fde-open-workspace',event=>{
 if(busy||dwNoteBusy){const message='正在保存本次办理，保存完成后可切换工作范围。';notify(message,true);event.detail?.onError?.(message);return;}
 dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();if(event.detail?.operations){obEnabled=true;wsWrite('operations-brief',true);dwLayout='full';wsWrite('layout','full');}fwScreen=event.detail?.preserve_view&&view==='matters'?'index':'';view=fwScreen?'all_projects':'home';render();notify('已切换到全部项目。');event.detail?.onComplete?.(pcContext());
});
// Compare inexpensive project revisions first. Only publish complete, matching
// snapshots back to the current view, never a response from a previous route.
let pcDisposed=false,pcChecking=false,pcQueued=false,pcQueueChanged=false,pcTimer,pcToken,pcAttention,pcLastSignal='',pcManual=null;
function pcVersions(rows){return JSON.stringify(rows.map(p=>[p.id,p.revision]));}
function pcRetry(){
 if(pcDisposed||pcTimer)return;
 pcTimer=window.setTimeout(()=>{pcTimer=null;if(busy||dwNoteBusy)pcRetry();else pcCheck();},300);
}
function pcEditor(){
 if(dialog.open)return dialog.querySelector('form')||document.getElementById('detail-body');
 const library=document.querySelector('[data-fm-search]');
 if(library?.value||document.querySelector('[data-fm-sanitized]:checked'))return document.querySelector('.pr-workspace');
 const form=document.getElementById('daily-note-form');
 return form&&[...form.querySelectorAll('textarea,input')].some(el=>el.type==='checkbox'?el.checked:!!el.value)?form:null;
}
function pcDefer(form){
 if(form.querySelector('[data-pc-update]'))return;
 const box=document.createElement('div');
 box.className='warning';box.dataset.pcUpdate='';box.setAttribute('role','alert');
 box.innerHTML=form.matches('form')?'项目已有新记录。输入仍保留，请先对照最新内容再保存。 <button type="button" class="linked" data-pc-reload>保留草稿并重新读取</button>':
  '记录已变化，当前详情仍按打开时的内容显示。 <button type="button" class="linked" data-pc-reload>重新读取最新内容</button>';
 form.prepend(box);
 for(const button of form.querySelectorAll('button[type="submit"],input[type="submit"],[data-fm-share]'))button.disabled=true;
}
function pcStoreDraft(form){
 dwPersistInlineDraft();wsSaveDraft();
 if(!form.matches('form'))return true;
 if(form.id==='daily-note-form'){
  const saved=wsRead(dwInlineKey(form.dataset.projectId,form.dataset.taskId||''),{});
  return ['note','evidence','evidence_path'].every(name=>(saved[name]||'')===(form.elements.namedItem(name)?.value||''));
 }
 const fields=JSON.stringify(wsFormValues(form));
 return fields===JSON.stringify(wsDraftDefaults)||wsDraftKey&&fields===JSON.stringify(wsRead('draft:'+wsDraftKey,null)?.fields);
}
async function pcResume(key,id){
 const draft=wsRead('draft:'+key,null);
 if(!draft||draft.project_id!==id)return;
 const field=name=>draft.fields.find(row=>row.name===name)?.value||'';
 if(draft.form_id==='daily-task-form')return document.querySelector('[data-dw-new-task]')?.click();
 if(draft.form_id==='professional-authority-form'&&prRecords().some(row=>row.id===field('id')&&row.current!==false))return prOpenVerify(field('id'));
 if(draft.form_id==='commercial-form'&&view==='commercial'){
  const snapshot=state;
  await cmRead();
  if(pcDisposed||snapshot!==state||view!=='commercial'||dialog.open||projectId()!==id)return;
  const target=field('record_id')||field('source_id'),record=cmCurrent().find(row=>row.id===target);
  if(field('action')&&record)return cmOpenConfirm(record,field('action'));
  if(!field('action')&&(!target||record))return cmOpenEdit(field('kind'),record,field('contract_id'));
 }
 // If an original record is no longer current, show the saved draft for
 // comparison. Never substitute another version for it or replay a decision.
 wsResumeDraft(wsDraftIndex().filter(d=>d.project_id===id).findIndex(d=>d.key===key));
}
document.addEventListener('click',event=>{
 const button=event.target.closest?.('[data-pc-reload]');if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(busy||dwNoteBusy)return;
 pcManual=button.closest('form,#detail-body,.pr-workspace');pcCheck();
},true);
document.addEventListener('submit',event=>{
 if(event.target.querySelector?.('[data-pc-update]')){event.preventDefault();event.stopImmediatePropagation();}
},true);
dialog.addEventListener('close',()=>{if(dialog.querySelector('[data-pc-update]'))pcCheck();});
async function pcSync(){
 const before=state,registry=portfolio,id=projectId(),route=view,layout=dwLayout;
 const current=()=>!pcDisposed&&state===before&&portfolio===registry&&view===route&&dwLayout===layout&&projectId()===id;
 const stamp=await nativeApi('/api/sync');
 if(!current()){pcQueued=true;return;}
 if(stamp?.mode!==wsMode||!Array.isArray(stamp.projects))return;
 const own=stamp.projects.find(row=>row.id===id);
 const reminderChanged=pcAttention!==undefined&&pcAttention!==stamp.attention_token;
 const missing=id&&!own,changed=!!id&&(reminderChanged||missing||state.revision!==own.revision);
 const update=reminderChanged||changed||pcVersions(stamp.projects)!==pcVersions(projects());
 const pending=pcQueueChanged||pcToken!==undefined&&pcToken!==stamp.pending_token;
 if(!update&&!pending){pcAttention=stamp.attention_token;pcToken=stamp.pending_token;return;}
 if(busy||dwNoteBusy){pcRetry();return;}
 const signal=pcVersions(stamp.projects)+stamp.pending_token;
 if(pcLastSignal!==signal){
  pcLastSignal=signal;
  const frame=document.getElementById('main')?.closest('.fde-web-document');
  if(frame)frame.dispatchEvent(new frame.ownerDocument.defaultView.Event('fde-sync-changed'));
 }
 const affected=()=>update&&(changed||isGlobal()||view==='professional')?pcEditor():null;
 const defer=()=>{
  const form=affected();if(!form||form===pcManual)return false;
  pcDefer(form);return true;
 };
 if(defer())return;
 if(update){
  const [fresh,next]=await Promise.all([api('/api/portfolio'),changed&&!missing?api('/api/state?project_id='+encodeURIComponent(id)):null]);
  if(!current()){pcQueued=true;return;}
  if(busy||dwNoteBusy||pcVersions(fresh.projects)!==pcVersions(stamp.projects)||next&&(next.active_project?.id!==id||next.revision!==own.revision)){pcRetry();return;}
  if(defer())return;
  const editor=affected();
  if(editor&&!pcStoreDraft(editor)){
   editor.querySelector('[data-pc-update]').firstChild.textContent='本机草稿未能保留，请先复制输入内容。';return;
  }
  const reopen=editor?.matches('form')&&dialog.open&&wsDraftKey;
  if(editor&&dialog.open)dialog.close();
  portfolio=fresh;portfolioError='';
  if(missing){state={...state,active_project:null,projects:fresh.projects};view='home';}
  else if(next)state=next;
  if(changed||isGlobal()||view==='professional'){
   mwCache.clear();prCache.clear();cmCache.clear();render();
  }else{
   // A different project's revision does not invalidate the records behind
   // the active project's buttons. Workspace caches are revision-keyed.
   pcPublish();
   if(pending){mwCache.clear();mwPaintData();void mwEnsureData();}
  }
  if(reopen&&!missing)await pcResume(reopen,id);
  if(missing)notify('原项目已归档，已回到全部项目。',true);
 }else{
  mwCache.clear();mwPaintData();void mwEnsureData();
 }
 pcAttention=stamp.attention_token;pcToken=stamp.pending_token;pcQueueChanged=false;pcManual=null;
}
async function pcCheck(){
 if(pcDisposed)return;
 if(pcChecking){pcQueued=true;return;}
 pcChecking=true;
 try{await pcSync();}
 catch(error){if(!pcDisposed&&pcManual)notify('最新记录暂时无法读取，输入仍保留。'+error.message,true);pcManual=null;}
 finally{pcChecking=false;if(pcQueued){pcQueued=false;void pcCheck();}}
}
document.addEventListener('fde-sync-request',()=>pcCheck());
document.addEventListener('fde-refresh-project',event=>{
 if(event.detail?.mode&&event.detail.mode!==wsMode)return;
 pcQueueChanged||=!!event.detail?.candidates_changed;
 pcCheck();
});
document.addEventListener('fde-dispose',()=>{pcDisposed=true;window.clearTimeout(pcTimer);});
document.addEventListener('fde-continue-record',async event=>{
 const {project_id,action,id}=event.detail||{};
 if(busy){notify('正在保存本次办理，保存完成后再继续。',true);return;}
 if(!project_id||project_id!==projectId()||isGlobal()){notify('请先回到这项记录所属的项目，再继续办理。',true);return;}
 if(action==='professional'){
  const frame=document.getElementById('main')?.closest('.fde-web-document');busy=true;if(frame){frame.inert=true;frame.setAttribute('aria-busy','true');}
  try{
   dwPersistInlineDraft();wsSaveDraft();
   const next=await api('/api/state?project_id='+encodeURIComponent(project_id));
   if(projectId()!==project_id||isGlobal()||next.active_project?.id!==project_id)throw new Error('所属项目尚未读取完成，请重新选择后继续。');
   const item=(next.professionals||[]).find(record=>record.id===id);if(!item)throw new Error('该成果不在当前项目，请重新读取后核对。');
   if(dialog.open)dialog.close();applyProjectState(next);prCache.delete(prKey());prSetSelection({kind:'all',history:item.current===false,id});obEnabled=true;wsWrite('operations-brief',true);dwLayout='full';wsWrite('layout','full');view='professional';render();wsRememberNavigation();
  }catch(error){notify(error.message,true);}
  finally{busy=false;if(frame){frame.inert=false;frame.removeAttribute('aria-busy');}}
  return;
 }
 const journeys={'journey-confirm_scope':['version','version_id','confirm_scope'],'journey-implementation':['iteration','iteration_id','implementation'],'journey-implementation-version':['version','version_id','implementation'],'journey-repair_completion':['task','task_id','repair_completion'],'journey-validation_result':['validation','validation_id','validation_result'],'journey-validation_result-build':['build','build_id','validation_result'],'journey-delivery_package':['delivery','delivery_id','delivery_package']};
 if(journeys[action]){const [recordKind,field,operation]=journeys[action];if(!wsKindRecords()[recordKind]?.some(record=>record.id===id)){notify('这项记录已变化，请重新读取后继续。',true);return;}dwPersistInlineDraft();wsSaveDraft();if(typeof wfOpenJourney==='function')wfOpenJourney(operation,{[field]:id});return;}
 const kinds={'confirm-version':'version','iteration-for':'version','complete-validation':'validation','retest':'validation','task-from-validation':'validation','validate-build':'build','deliver-build':'build','deploy-build':'build','task-progress':'task','task-details':'task','build-from-task':'task','progress-decision':'decision','progress-deployment':'deployment','progress-delivery':'delivery'};
 const kind=kinds[action];if(!kind||!wsKindRecords()[kind]?.some(record=>record.id===id)){notify('当前项目记录已有变化，请重新读取并核对后继续。',true);return;}
 dwPersistInlineDraft();wsSaveDraft();
 const shortActions={'confirm-version':['confirm_scope','version_id'],'iteration-for':['confirm_scope','version_id'],'complete-validation':['validation_result','validation_id'],'retest':['validation_result','source_validation_id'],'validate-build':['validation_result','build_id'],'build-from-task':['repair_completion','task_id']};
 if(typeof wfOpenJourney==='function'&&shortActions[action]){const [operation,field]=shortActions[action];wfOpenJourney(operation,{[field]:id,...action==='iteration-for'?{prepare_only:true}:{}});return;}
 if(typeof wfOpenJourney==='function'&&action==='progress-delivery'&&lists('deliveries').find(d=>d.id===id)?.status==='待组包'){wfOpenJourney('delivery_package',{delivery_id:id});return;}
 if(action==='task-progress'){openTaskUpdate(id);return;}
 const button=document.createElement('button');button.type='button';button.dataset.wfAction=action;button.dataset.wfId=id;button.hidden=true;document.getElementById('main').append(button);
 try{button.click();}finally{button.remove();}
});
