// Read queues always return to the exact existing project and object.
async function mhProject(id){
 if(busy||dwNoteBusy)throw new Error('正在保存本次办理，保存后可继续。');
 if(!id)throw new Error('请先选择这项记录所属的项目。');
 const frame=document.getElementById('main')?.closest('.fde-web-document'),previousView=view,previousState=state;
 busy=true;if(frame){frame.inert=true;frame.setAttribute('aria-busy','true');}
 try{
  dwPersistInlineDraft();wsSaveDraft();
  if(!projects().some(p=>p.id===id))await refreshPortfolio();
  if(!projects().some(p=>p.id===id))throw new Error('项目已移除或不在当前空间，请刷新清单。');
  if(dialog.open)dialog.close();obEnabled=true;wsWrite('operations-brief',true);dwLayout='full';wsWrite('layout','full');view='matters';await loadProject(id);
  if(projectId()!==id||isGlobal())throw new Error('所属项目尚未读取完成，请重试。');
 }catch(error){state=previousState;view=previousView;render();throw error;}
 finally{busy=false;if(frame){frame.inert=false;frame.removeAttribute('aria-busy');}}
}
document.addEventListener('fde-matter-continue',async event=>{
 try{
  const item=event.detail||{};await mhProject(item.project_id);
  const action=item.selected_action||item.actions?.[0]||item.action;
  if(action?.action){
   if(action.action==='professional'){if(!(state.professionals||[]).some(row=>row.id===(action.id||item.record_id)))throw new Error('该成果不在当前项目，请重新读取。');prSetSelection({id:action.id||item.record_id,history:true,kind:'all'});view='professional';render();wsRememberNavigation();return;}
   if(action.action==='revise-iteration')return wfOpenRevision(action.id);
   const frame=document.getElementById('main')?.closest('.fde-web-document');
   frame?.dispatchEvent(new frame.ownerDocument.defaultView.CustomEvent('fde-continue-record',{detail:{project_id:projectId(),action:action.action,id:action.id||item.record_id}}));return;
  }
  if(item.kind==='checklist')return obAgent('请只读核对本期交付目标“'+(item.goal||state.context.engagement_goal||state.context.goal||'待明确')+'”下这项缺口：“'+(item.title||'本期缺项')+'”。现有提示：'+(item.handling_reason||'待核对')+'。请查当前项目已保存事项，解释缺什么、已有材料在哪里、最有用的下一步。仅需准备时再列候选；不要代填实际结果或认定完成。');
  if(item.kind==='files')return show('核对项目原件位置',`<p>当前项目：${h(state.active_project.name)}</p><p>${h(state.active_project.root)}</p><p>管理记录仍保留。请接回原磁盘，或定位移动后的原件目录。</p><button class="outline-button" data-rebind="${h(projectId())}">重新定位项目原件</button>`,'PROJECT LOCATION');
  if(item.kind==='output')return show('核对待处理文件输出',outputWarnings()||'<p>当前没有待重试输出，请重新读取项目记录核对。</p>','PENDING OUTPUTS');
  if(item.kind==='note')return show('工作记录',`<h3>${h(item.title||item.name||'推进记录')}</h3><p>${h(item.summary||'')}</p>${(item.evidence_refs||[]).map(ref=>ref.type==='path'?sourceButton(ref.value,'查看登记原件'):'<p>'+h(ref.value)+'</p>').join('')}`,'SAVED NOTE');
  if(item.kind==='project')return openContext();
  if(['engagement','goal','criteria','engagement_evidence'].includes(item.kind))return obOpenEngagement();
  if(!wsKindRecords()[item.kind]?.some(row=>row.id===item.record_id))throw new Error('原事项已变化，请刷新清单后核对。');
  return wsTimeline(item.kind,item.record_id);
 }catch(error){notify(error.message,true);}
});
document.addEventListener('fde-review-candidate',async event=>{
 try{
  const row=event.detail||{};
  if(row.mode&&row.mode!==wsMode)throw new Error('这份修改属于其他空间，请刷新清单。');
  if(!row.candidate_id||!row.session_id||!row.profile||row.can_resume===false)throw new Error(row.unavailable_reason||'原助手会话关联不可用，请重新核对。');
  await mhProject(row.project_id);
  if(!hostBridge?.onProjectChat)throw new Error('宿主项目对话暂不可用，请重新打开插件。');
  hostBridge.onProjectChat({...pcContext(),...row.main_view?{main_view:true}:{},review_request:{request_id:'review:'+row.candidate_id+':'+Date.now(),candidate_id:row.candidate_id,session_id:row.session_id,profile:row.profile}});
 }catch(error){notify(error.message,true);}
});
