// The daily surface uses the same project state and actions as the full archive.
// A progress note records the user's words; it never infers a formal outcome.
const dwOriginalRender=render;
let dwLayout=wsRead('layout','daily')==='full'?'full':'daily';
let dwTaskId='',dwTaskProjectId='',dwInlineError='',dwInlineNotice='',dwNoteBusy=false,dwSkipPersist=false;
const dwClosed=new Set(['已完成','取消']);
const dwDecisionClosed=new Set(['已确认','已批准','不通过','拒绝','撤回']);
const dwInlineKey=(id,target='')=>'daily-note:'+id+':'+(target||'project');
const dwCurrentTask=()=>lists('tasks').find(task=>task.id===dwTaskId);
function dwJourneyRecords(operation){
 const row=(kind,item,options)=>({kind,id:item.id,key:kind+':'+item.id,label:item.title||item.name||'当前事项',options});
 if(operation==='confirm_scope')return versions().filter(v=>!['撤回','不通过','已废弃'].includes(v.confirmation?.status||v.status)).map(v=>row('version',{...v,name:v.requirement+' · '+v.name},{version_id:v.id}));
 if(operation==='repair_completion'){
  const current=dwCurrentTask(),tasks=lists('tasks').filter(t=>t.source_validation_id&&t.status!=='取消');
  return (current?.source_validation_id?tasks.filter(t=>t.id===current.id):tasks).map(t=>row('task',t,{task_id:t.id}));
 }
 if(operation==='implementation')return lists('iterations').length?lists('iterations').map(i=>row('iteration',i,{iteration_id:i.id})):versions().filter(v=>['已确认','已批准'].includes(v.confirmation?.status||v.status)).map(v=>row('version',{...v,name:v.requirement+' · '+v.name},{version_id:v.id}));
 if(operation==='validation_result'){
  const plans=lists('validations').filter(v=>wfIsValidationPlan(v));
  return [...plans.map(v=>row('validation',v,{validation_id:v.id})),...builds().filter(b=>!plans.some(v=>wfBuildId(v)===b.id)).map(b=>row('build',b,{build_id:b.id}))];
 }
 if(operation==='delivery_package')return lists('deliveries').map(d=>row('delivery',d,{delivery_id:d.id}));
 return [];
}
function dwRunJourney(operation,options={}){
 dwPersistInlineDraft();wsSaveDraft();
 if(operation==='delivery_package'&&!options.delivery_id&&!lists('deliveries').length)return openDelivery(options.build_id||'');
 if(typeof wfOpenJourney==='function')return wfOpenJourney(operation,options);
 if(operation==='confirm_scope'&&options.version_id)return wfConfirmVersion(options.version_id);
 if(operation==='implementation')return openBuild(options.iteration_id||'');
 if(operation==='validation_result')return options.validation_id?wfCompleteValidation(options.validation_id):openValidation(options.build_id||'');
 if(operation==='repair_completion')return openTaskUpdate(options.task_id);
 return notify('请先选择要继续办理的原事项。',true);
}
function dwIntent(note){
 if(!note||/尚未确认|还没确认|未确认|尚未完成|还没完成|没修好|没有通过/.test(note))return null;
 if(/修复|修好/.test(note)&&/完成|好了|已|提交/.test(note))return {operation:'repair_completion',label:'提交修复成果并继续检查'};
 if(/测试|验证|检查|复测/.test(note)&&/通过|失败|结果|测完|已测|检查完/.test(note))return {operation:'validation_result',label:'核对并记录这次检查结果'};
 if(/需求|范围/.test(note)&&/确认|定下|同意/.test(note))return {operation:'confirm_scope',label:'核对原需求与本轮范围'};
 if(/实现|开发|代码|构建/.test(note)&&/完成|做好|好了|提交|实现了/.test(note))return {operation:'implementation',label:'提交本次成果并继续检查'};
 if(/交接|交付|组包|打包/.test(note))return {operation:'delivery_package',label:'准备并核对这批交接材料'};
 return null;
}
function dwUpdateIntent(){
 const form=document.getElementById('daily-note-form'),host=form?.querySelector('[data-dw-intent]');if(!host)return;
 const note=form.querySelector('[name=note]').value.trim(),intent=dwIntent(note);host.hidden=!intent;if(!intent){host.innerHTML='';return;}
 if(['调研成果','合同与方案'].includes(state.engagement_summary?.endpoint||state.context?.delivery_endpoint)){host.innerHTML='<p>这段话涉及本期结论或成果，可交给助手核对原事项。普通保存仍只记录这次进展。</p><button type="button" class="linked" data-dw-intent-assistant>交给项目助手核对 →</button>';return;}
 const all=dwJourneyRecords(intent.operation),named=all.filter(r=>note.includes(r.label)),rows=named.length===1?named:all;
 const selected=rows.length===1?rows[0].key:'',previous=host.querySelector('[data-dw-intent-target]')?.value||'';
 host.innerHTML=`<p>这段话可能需要继续办理原事项。先核对对象和本次变化，再保存正式结果。</p>${rows.length?`<label>办理对象<select data-dw-intent-target aria-label="办理对象"><option value="">请选择要继续的事项</option>${rows.map(r=>`<option value="${h(r.key)}" ${r.key===(selected||previous)?'selected':''}>${h(r.label)}</option>`).join('')}</select></label>`:'<p>尚无可直接接续的事项，可交给项目助手核对需要哪份原记录。</p>'}<div class="line-links">${rows.length?`<button type="button" class="linked" data-dw-intent-operation="${intent.operation}" ${selected||rows.some(r=>r.key===previous)?'':'disabled'}>${intent.label} →</button>`:intent.operation==='confirm_scope'?'<button type="button" class="linked" data-dw-intent-new-requirement>整理需求草案 →</button>':''}<button type="button" class="linked" data-dw-intent-assistant>交给项目助手</button></div>`;
}
function dwFacts(){
 const progress=state.progress_summary;
 if(!progress)return '';
 const completed=progress.completed||[],blockers=progress.blockers||[];
 return `<details class="dw-facts"><summary>已登记成果与待核对项 <span>${completed.length} 项成果 · ${blockers.length} 项待核对</span></summary><div class="dw-facts-grid"><section><h3>已有成果</h3>${completed.length?'<ul>'+completed.map(v=>'<li>'+h(v)+'</li>').join('')+'</ul>':'<p>尚未登记正式成果，可先说明本期目标。</p>'}</section><section><h3>待继续核对</h3>${blockers.length?'<ul>'+blockers.map(v=>'<li>'+h(v)+'</li>').join('')+'</ul>':'<p>当前记录中没有未解决的阻塞项。</p>'}</section></div></details>`;
}
function dwStatus(status){
 const tone=status==='受阻'?'risk':['已完成','本期完成','已结束'].includes(status)?'done':['等待他人','等待实现','待确认','需关注'].includes(status)?'waiting':status==='进行中'?'active':'neutral';
 return `<span class="dw-status dw-status-${tone}">${h(status||'待确认')}</span>`;
}
function dwWhen(entry){
 const value=entry.created_at||entry.after_value?.recorded_at;
 if(!value)return '';
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 return `<time datetime="${h(value)}">${h(new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date))}</time>`;
}
function dwNoteText(value){
 return String(value||'').split(/\n\s*\n/).filter(Boolean).map(paragraph=>'<p>'+h(paragraph).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`\n]+)`/g,'<code>$1</code>')+'</p>').join('');
}
function dwBusinessActions(){
 const business=['调研成果','合同与方案','待明确'].includes(state.engagement_summary?.endpoint||state.context?.delivery_endpoint||'待明确'),closed=['本期完成','已结束','暂停'].includes(state.engagement_summary?.status),engineering=`<div class="dw-business-actions"><button type="button" class="linked" data-dw-journey="confirm_scope">明确这轮范围</button><button type="button" class="linked" data-dw-journey="implementation">提交本次成果</button><button type="button" class="linked" data-dw-journey="validation_result" ${builds().length?'':'disabled'}>记录检查结果</button><button type="button" class="linked" data-dw-journey="delivery_package" ${builds().length?'':'disabled'}>准备交接材料</button></div>`;
 return `<details class="dw-business-tools"><summary>${closed?'查看留存记录与操作':'更多项目操作'}</summary><div class="dw-business-actions"><button type="button" class="linked" data-dw-open-archive="professional">查看报告与成果</button><button type="button" class="linked" data-dw-open-archive="matters">查看全部事项</button>${!closed?'<button type="button" class="linked" data-dw-new-task>安排下一步</button>':''}</div>${business||closed?'<details class="dw-engineering-tools"><summary>工程记录与交接（按需）</summary>'+engineering+'</details>':engineering}<p class="dw-small">沿用本项目的记录、资料和历史，按实际需要办理。</p></details>`;
}
function dwPersistInlineDraft(){
 const form=document.getElementById('daily-note-form');if(!form||dwSkipPersist)return;
 const id=form.dataset.projectId,target=form.dataset.taskId||'';
 const note=form.querySelector('[name="note"]').value,evidence=form.querySelector('[name="evidence"]')?.value||'',evidence_path=form.querySelector('[name="evidence_path"]').value;
 if(!note&&!evidence&&!evidence_path){wsRemove(dwInlineKey(id,target));return;}
 if(!wsWrite(dwInlineKey(id,target),{...wsRead(dwInlineKey(id,target),{}),note,evidence,evidence_path,revision:Number(form.dataset.revision)})){
  const status=form.querySelector('[data-dw-draft-status]');if(status)status.textContent='本机草稿保存失败，请先复制内容。';
 }
}
function dwWorkEntries(){return lists('activity').filter(entry=>{
 const value=entry.after_value||{};return typeof value.note==='string'&&value.note.trim()&&entry.type!=='task.adjust';
 }).slice().reverse();}
function dwEntryRows(entries){return entries.map(entry=>{
 const value=entry.after_value||{},title=entry.type==='project.note'?'项目推进':value.title||value.name||'事项进展',note=value.note||'',long=note.length>280||note.split('\n').length>6;
 const preview=long?note.slice(0,220).trim()+'…':note;
 return `<article class="dw-entry"><header><b>${h(title)}</b>${dwWhen(entry)}</header><div class="dw-entry-content">${dwNoteText(preview)}</div>${long?`<details class="dw-entry-expand"><summary>展开完整记录</summary><div class="dw-entry-full">${dwNoteText(note)}</div></details>`:''}${value.path||value.evidence_path?`<details class="dw-entry-sources"><summary>查看来源</summary>${sourceButton(value.path,'本次记录')}${sourceButton(value.evidence_path,'原始资料')}</details>`:''}</article>`;
 }).join('');}
function dwWarnings(){
 if(state.save_status==='pending_files')return outputWarnings();
 const unavailable=projects().find(p=>p.id===projectId())?.available===false;
 if(unavailable||lists('warnings').length)return `<div class="warning" role="alert"><b>项目资料位置需要核对</b><details><summary>查看原因与处理入口</summary><p>${lists('warnings').map(h).join('<br>')||'请连接原磁盘，或在项目管理中重新定位。'}</p><button type="button" class="linked" data-dw-open-archive="project_management">检查项目位置</button></details></div>`;
 return '';
}
function dwScope(){return `<p class="dw-scope">${wsMode==='demo'?'演示空间 · 模拟项目':'个人空间'}</p>`;}
function dwRecovery(){return wsRecovery?`<div class="warning" role="status">项目创建尚未完成：${h(wsRecovery.recovery?.name||wsRecovery.name||'上次创建的项目')} <button class="linked" data-ws-resume-create>继续完成</button></div>`:'';}
function dwProjects(){
 const ps=projects();return `${dwScope()}<header class="dw-pagehead"><h1>项目</h1><button class="primary" data-ws-add-project>添加项目</button></header>${dwRecovery()}${portfolioError?`<div class="warning" role="alert">项目列表暂未读全：${h(portfolioError)} <button class="linked" data-reload>重新读取</button></div>`:''}<div class="dw-projects">${ps.map(p=>{
  const count=(p.tasks||[]).filter(t=>!dwClosed.has(t.status)).length+(p.decisions||[]).filter(d=>!dwDecisionClosed.has(d.status)).length;
  return `<article class="card dw-project-card"><h2>${h(p.name)}</h2><p>${h(p.engagement_summary?.goal||p.context?.goal||'进入项目，记下要解决的事情。')}</p>${fmCard(p.id)}<footer><span>${count?'有 '+count+' 件事待跟进':'暂无待办事项'}</span><button class="linked" data-open-project="${h(p.id)}">进入项目 →</button></footer>${p.available===false?'<p class="read-error">项目资料暂不可用，可进入后核对位置。</p>':''}</article>`;
 }).join('')||'<section class="card dw-empty"><h2>从一个项目开始</h2><p>添加项目后，就可以直接记录推进。</p></section>'}</div><footer class="dw-pagefoot"><button class="linked" data-dw-open-archive="project_management">管理项目与恢复归档</button>${wsMode==='demo'?'<button class="linked" data-ws-new-exercise>从样例新建演练</button>':''}</footer>`;
}
function dwPending(){
 const rank=status=>status==='受阻'?0:status==='进行中'?1:['等待他人','等待实现'].includes(status)?2:3,closedPeriod=['本期完成','暂停','已结束'].includes(state.engagement_summary?.status);
 const tasks=lists('tasks').filter(t=>!dwClosed.has(t.status)).slice().reverse().sort((a,b)=>rank(a.status)-rank(b.status)),decisions=lists('decisions').filter(d=>!dwDecisionClosed.has(d.status));
 const rows=[...tasks.slice(0,decisions.length?2:3).map(item=>({kind:'task',item})),...decisions.slice(0,tasks.length?1:3).map(item=>({kind:'decision',item}))];
 const shown=new Set(rows.map(r=>r.kind+':'+r.item.id)),remaining=[...tasks.map(item=>({kind:'task',item})),...decisions.map(item=>({kind:'decision',item}))].filter(r=>!shown.has(r.kind+':'+r.item.id));
 if(!tasks.length&&!decisions.length)return `<section class="dw-section dw-followups dw-followups-empty" aria-label="待跟进事项"><p>当前没有待跟进事项。</p>${closedPeriod?'':'<button class="linked" data-dw-new-task>需要时安排下一步 →</button>'}</section>`;
 const row=({kind,item})=>`<article class="dw-pending-row ${item.id===dwTaskId?'dw-pending-current':''}"><div class="dw-pending-body"><div class="dw-pending-title"><span class="dw-item-kind">${kind==='task'?'行动':'待决定'}</span><b>${h(item.title||item.name)}</b></div><div class="dw-pending-meta">${dwStatus(item.status||'待确认')}<span>${h(item.owner||item.decider||(kind==='task'?'负责人待明确':'待有权角色回复'))}</span>${item.due?'<span>'+h(item.due)+'</span>':''}</div></div><button type="button" class="linked" ${kind==='task'?`data-dw-task="${h(item.id)}"`:`data-dw-decision="${h(item.id)}"`}>${kind==='task'?'记录进展':'跟进'} <span aria-hidden="true">↗</span></button></article>`;
 return `<section class="dw-section dw-followups" aria-label="待跟进事项"><header><div><h2>待跟进事项 <span class="dw-count">${tasks.length+decisions.length}</span></h2><p>${closedPeriod?'以下未决事项仍保留，按本期结论核对后续安排。':'先继续原事项，状态和历史会保留。'}</p></div><button class="linked" data-dw-new-task>安排下一步</button></header><div class="dw-pending">${rows.map(row).join('')||'<div class="dw-empty-inline"><b>暂无待跟进事项</b><p>有新的工作需要推进时，安排下一步即可。</p></div>'}</div>${remaining.length?`<details class="dw-more-pending"><summary>其余待办（${remaining.length}）</summary><div class="dw-pending">${remaining.map(row).join('')}</div></details>`:''}</section>`;
}
function dwComposer(){
 const task=dwCurrentTask(),draft=wsRead(dwInlineKey(projectId(),task?.id||''),null);
 const note=draft?.note||'',evidence=draft?.evidence||'',path=draft?.evidence_path||'',closed=task&&dwClosed.has(task.status);
 return `<section class="card dw-composer"><form id="daily-note-form" data-project-id="${h(projectId())}" data-task-id="${h(task?.id||'')}" data-revision="${h(state.revision)}">${task?`<header class="dw-task-context"><b>正在跟进：${h(task.title)}</b><p>${h(task.owner||'负责人待确认')} · ${h(task.status)}${task.due?' · '+h(task.due):''}</p><div class="line-links">${!closed?`<button type="button" class="linked" data-dw-adjust-task="${h(task.id)}">修改安排</button>`:''}${task.source_validation_id?`<button type="button" class="linked" data-dw-repair-result="${h(task.id)}">提交修复成果并准备复测</button>`:''}<button type="button" class="linked" data-dw-clear-task>返回项目推进</button></div></header>`:''}${closed?`<div class="warning" role="status">这项行动已变为${h(task.status)}，下方草稿尚未提交。<button type="button" class="linked" data-dw-convert-task>将这段文字改记项目推进</button></div>`:''}<label class="dw-note-label" for="daily-note">这次推进了什么？</label><p class="dw-composer-help">${task?'继续原行动，只写本次变化。':'先保存工作记录；需要办理具体事项时，可把这段话交给项目助手。'}</p><textarea id="daily-note" name="note" aria-label="这次推进了什么" rows="3" maxlength="10000" required placeholder="例如：和业务负责人核对了试用范围，还差一份冲突样本。">${h(note)}</textarea><div class="dw-intent" data-dw-intent hidden></div>${draft&&draft.revision!==state.revision&&!closed?'<p class="dw-small">已恢复草稿，项目已有新记录，请对照当前事项核对后保存。</p>':''}${task&&!closed?`<label class="dw-complete"><input type="checkbox" name="completed" value="true">这项行动已完成</label><div data-dw-completion hidden><label>完成依据<input name="evidence" aria-label="完成依据" value="${h(evidence)}" maxlength="10000" placeholder="填写可追溯的结果、资料或确认来源"></label><label><input type="checkbox" name="completion_reviewed" value="true">我已核对实际完成结果与依据</label></div>`:''}<details class="dw-evidence"><summary>附上原始资料（可选）</summary><input type="hidden" name="evidence_path" value="${h(path)}"><div class="dw-file-selected"><span data-dw-selected-file>${h(path||'尚未选择资料')}</span><button type="button" class="linked" data-dw-evidence>选择项目资料</button><button type="button" class="linked" data-dw-clear-evidence ${path?'':'hidden'}>清除</button></div><div data-dw-evidence-list hidden></div></details><footer><span class="dw-small" data-dw-draft-status>${note?'已恢复本机草稿':'草稿自动保留'}</span><button class="primary" type="submit" ${dwNoteBusy||closed?'disabled':''}>${dwNoteBusy?'正在保存…':task?'保存进展':'保存这次推进'}</button></footer><p id="daily-note-error" class="form-error" role="alert" ${dwInlineError?'':'hidden'}>${h(dwInlineError)}</p>${dwInlineError?'<button type="button" class="linked" data-dw-reload-inline>保留输入并读取最新记录</button>':''}<details class="dw-record-boundary"><summary>记录与正式确认</summary><p>这里保存本人的推进说明。行动可直接记录本次进展；决定、验证结论和验收结果需在对应事项中核对。</p></details></form></section>`;
}
function dwProject(){
 const id=projectId(),storedTarget=wsRead('daily-target:'+id,'');
 if(dwTaskProjectId!==id){dwTaskProjectId=id;dwTaskId=storedTarget;dwInlineError='';dwInlineNotice='';}
 else if(!dwTaskId||!lists('tasks').some(t=>t.id===dwTaskId))dwTaskId=storedTarget;
 const chosen=lists('tasks').find(t=>t.id===dwTaskId),chosenDraft=wsRead(dwInlineKey(id,dwTaskId),null);
 if(!chosen||dwClosed.has(chosen.status)&&!chosenDraft?.note)dwTaskId='';
 const entries=dwWorkEntries(),engagement=state.engagement_summary||{},goal=engagement.goal||state.context?.engagement_goal||state.context?.goal||'',endpoint=engagement.endpoint||state.context?.delivery_endpoint||'待明确',status=engagement.status||state.context?.engagement_status||'进行中';
 const closedPeriod=['本期完成','暂停','已结束'].includes(status),picker=hostBridge?.projectPickerInHeader===true?'':`<select data-dw-project aria-label="切换项目"><option value="">切换项目</option>${projects().filter(p=>p.id!==id).map(p=>`<option value="${h(p.id)}">${h(p.name)}</option>`).join('')}</select>`;
 return `${dwScope()}<header class="dw-pagehead"><div><p class="dw-kicker">项目工作</p><h1>${h(state.active_project.name)}</h1><div class="dw-project-labels"><span class="dw-endpoint">${h(endpoint==='待明确'?'本期目标待明确':endpoint)}</span>${dwStatus(status)}</div><details class="dw-project-more dw-agreement"><summary>本期约定与项目说明</summary><p class="dw-project-goal">${h(goal||'本期目标尚未明确，可先告诉助手这次希望交付什么。')}</p>${engagement.success_criteria?'<details class="dw-criteria"><summary>完成条件</summary><p>'+h(engagement.success_criteria)+'</p></details>':''}<button class="linked" data-context>编辑项目说明</button></details></div><div class="dw-project-controls"><button class="linked" data-dw-assistant>${closedPeriod?'向助手查询留存事项':'交给项目助手'} <span aria-hidden="true">↗</span></button>${picker}</div></header>${dwRecovery()}${dwWarnings()}${dwInlineNotice?`<p class="dw-saved" role="status">${h(dwInlineNotice)}</p>`:''}${fmDaily()}<div class="dw-workgrid"><div class="dw-writing">${dwComposer()}</div>${dwPending()}</div><details class="dw-supporting"><summary>已有成果、记录与更多操作</summary>${dwFacts()}<section class="dw-section dw-history" aria-label="最近工作记录"><header><div><h2>最近工作记录</h2><p>已保存的推进经过与依据。</p></div>${entries.length?'<button class="linked" data-dw-view="activity">全部记录 →</button>':''}</header><div class="dw-timeline">${dwEntryRows(entries.slice(0,3))||'<p class="dw-small">保存本次进展后，记录会留在这里。</p>'}</div></section>${dwBusinessActions()}</details>`;

}
function dwRecords(){return `${dwScope()}<header class="dw-pagehead"><div><h1>工作记录</h1><p>${h(state.active_project?.name||'')}的推进经过</p></div><button class="outline-button" data-dw-view="overview">返回项目</button></header>${dwWarnings()}<section class="dw-section dw-history"><div class="dw-timeline">${dwEntryRows(dwWorkEntries())||'<div class="dw-empty-inline"><b>还没有日常推进记录</b><p>回到项目记录本次变化，保存后会留在这里。</p></div>'}</div></section>`;}
const dwStyles=`
.dw-nav{display:grid;gap:4px}.dw-nav button{font:inherit;font-size:14px;text-align:left;border:0;background:none;color:inherit;padding:11px 12px;border-radius:7px;cursor:pointer}.dw-nav button.active{background:#eaf1ff;color:var(--op-accent,#2563eb);font-weight:600}.dw-nav button[data-dw-mode]{font-size:12px;margin-top:18px;padding-top:18px;border-top:1px solid var(--op-line,#dfe5ed)}.dw-nav button:disabled{opacity:.45;cursor:default}
.dw-scope{font-size:12px;color:var(--op-muted,#617085);margin:0 0 14px}.dw-pagehead{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin:0 0 24px}.dw-pagehead>div:first-child{flex:1;min-width:0}.dw-pagehead h1{margin:0;color:var(--op-ink,#182334);font-size:28px;font-weight:650;letter-spacing:-.6px;line-height:1.4;text-wrap:balance}.dw-pagehead p{margin:9px 0 0;max-width:760px;font-size:14px;line-height:1.8;color:var(--op-muted,#617085)}.dw-pagehead .dw-kicker{font-size:12px;color:var(--op-muted,#617085);margin:0 0 7px;font-weight:550}.dw-pagehead .dw-project-goal{font-size:16px;line-height:1.7;color:var(--op-ink,#182334);margin-top:13px;max-width:55ch}.dw-project-labels{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-top:12px;font-size:12px;color:var(--op-muted,#617085)}.dw-endpoint{font-weight:550;color:var(--op-ink,#182334)}.dw-project-more,.dw-criteria{font-size:12px;color:var(--op-muted,#617085)}.dw-criteria{margin-top:9px}.dw-criteria p{font-size:13px;margin:6px 0 0}.dw-project-more summary,.dw-criteria summary{cursor:pointer}.dw-project-controls{display:grid;gap:10px;justify-items:end;min-width:150px}.dw-project-controls .primary{font-size:13px;padding:10px 14px;white-space:nowrap}.dw-project-controls select{width:100%}
.dw-status{display:inline-flex!important;align-items:center;gap:5px;border-radius:4px;padding:3px 7px;font-size:11px!important;font-weight:550;line-height:1.4!important;white-space:nowrap;margin:0!important}.dw-status::before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor}.dw-status-active{color:#2458b8;background:#edf3ff}.dw-status-waiting{color:#986315;background:#fff5df}.dw-status-risk{color:#b42332;background:#fff0f1}.dw-status-done{color:#1b7954;background:#eaf7f0}.dw-status-neutral{color:#617085;background:#eef1f6}
.dw-projects{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.dw-project-card,.dw-empty{padding:23px;background:var(--op-paper,#fff);border:1px solid var(--op-line,#dfe5ed);border-radius:9px}.dw-project-card h2{font-size:18px;margin:0 0 10px;color:var(--op-ink,#182334)}.dw-project-card p{font-size:14px;line-height:1.8;color:var(--op-muted,#617085);min-height:45px}.dw-project-card footer,.dw-pagefoot{display:flex;justify-content:space-between;align-items:center;gap:14px;font-size:12px;color:var(--op-muted,#617085)}.dw-pagefoot{justify-content:flex-start;margin-top:24px}
.dw-workgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:22px;align-items:start;margin:24px 0}.dw-writing{min-width:0}.dw-composer{padding:22px;margin:0;background:var(--op-paper,#fff);border:1px solid var(--op-line,#dfe5ed);border-radius:10px;box-shadow:0 3px 12px #18233404}.dw-note-label{display:block;font-size:18px;font-weight:600;color:var(--op-ink,#182334);margin-bottom:6px}.dw-composer-help{font-size:12px;line-height:1.7;color:var(--op-muted,#617085);margin:0 0 14px}.dw-composer textarea{display:block;width:100%;box-sizing:border-box;border:1px solid #cfd8e5;border-radius:7px;padding:13px 14px;font:inherit;font-size:14px;line-height:1.8;resize:vertical;min-height:132px;color:var(--op-ink,#182334);background:var(--op-paper,#fff)}.dw-composer textarea::placeholder{color:#8994a5}.dw-composer textarea:focus{outline:2px solid #2563eb33;outline-offset:1px;border-color:#7b9fe6}.dw-composer form>footer{display:flex;align-items:center;justify-content:space-between;margin-top:17px;gap:12px}.dw-small{font-size:12px;line-height:1.8;color:var(--op-muted,#617085)}.dw-saved{font-size:13px;color:#1b7954;background:#edf8f1;border:1px solid #d4eddf;border-radius:6px;padding:10px 14px;margin:0 0 14px}.dw-evidence,.dw-record-boundary{font-size:12px;color:var(--op-muted,#617085);margin-top:13px}.dw-evidence summary,.dw-record-boundary summary{cursor:pointer}.dw-record-boundary p{font-size:12px;line-height:1.8;margin:9px 0 0}.dw-file-selected{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:12px;overflow-wrap:anywhere}
.dw-section{margin:28px 0}.dw-section>header{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:16px}.dw-section h2{font-size:17px;font-weight:600;margin:0;color:var(--op-ink,#182334)}.dw-section>header p{margin:6px 0 0;font-size:12px;line-height:1.7;color:var(--op-muted,#617085)}.dw-count{display:inline-flex;align-items:center;justify-content:center;min-width:21px;height:21px;margin-left:5px;padding:0 4px;background:#edf1f7;border-radius:4px;font-size:12px;font-weight:550;vertical-align:middle;color:var(--op-muted,#617085);font-variant-numeric:tabular-nums}.dw-followups{margin:0;padding:4px 0}.dw-followups>header>.linked{padding:0;margin-top:2px;font-size:12px;white-space:nowrap}.dw-pending{display:grid;gap:0}.dw-pending article{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:17px 0;border-bottom:1px solid var(--op-line,#dfe5ed);background:none;border-radius:0}.dw-pending-body{min-width:0}.dw-pending-title{display:flex;align-items:baseline;gap:8px}.dw-pending article b{display:block;font-size:14px;font-weight:550;line-height:1.65;color:var(--op-ink,#182334);overflow-wrap:anywhere}.dw-item-kind{font-size:11px;color:var(--op-muted,#617085);flex-shrink:0}.dw-pending-meta{display:flex;flex-wrap:wrap;gap:6px 9px;align-items:center;margin-top:8px;font-size:12px;color:var(--op-muted,#617085)}.dw-pending article button{white-space:nowrap;flex-shrink:0;font-size:12px;padding:5px 0}.dw-pending-current{box-shadow:inset 3px 0 0 var(--op-accent,#2563eb);padding-left:12px!important}.dw-more-pending{margin-top:14px;font-size:12px;color:var(--op-muted,#617085)}.dw-more-pending summary{cursor:pointer;margin-bottom:4px}.dw-empty-inline{padding:22px 0;color:var(--op-muted,#617085)}.dw-empty-inline b{display:block;color:var(--op-ink,#182334);font-size:14px;font-weight:550}.dw-empty-inline p{font-size:13px;line-height:1.8;margin:7px 0 0}
.dw-history{padding-top:6px;border-top:1px solid var(--op-line,#dfe5ed)}.dw-history>header{margin-top:18px}.dw-timeline{padding-left:10px}.dw-entry{position:relative;padding:0 0 22px 23px;border-left:1px solid var(--op-line,#dfe5ed);margin:0}.dw-entry::before{content:'';position:absolute;left:-4px;top:6px;width:7px;height:7px;background:#95a6bf;border:2px solid var(--op-bg,#f5f7fb);border-radius:50%;box-sizing:content-box}.dw-entry:last-child{border-color:transparent;padding-bottom:4px}.dw-entry>header{display:flex;align-items:baseline;justify-content:space-between;gap:14px}.dw-entry b{font-size:13px;color:var(--op-ink,#182334);font-weight:550}.dw-entry time{font-size:11px;font-variant-numeric:tabular-nums;color:var(--op-muted,#617085);flex-shrink:0}.dw-entry p{font-size:14px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0;color:#344258;max-width:76ch}.dw-entry code{font-size:12px;background:#eaf0f8;padding:2px 4px;border-radius:3px}.dw-entry details{font-size:12px;color:var(--op-muted,#617085)}.dw-entry details>summary{cursor:pointer;margin:8px 0}.dw-entry details button{margin:6px 12px 0 0;font-size:12px}.dw-entry-full{padding:9px 14px;background:var(--op-paper,#fff);border:1px solid var(--op-line,#dfe5ed);border-radius:6px;margin:10px 0}.dw-entry-sources{display:inline-block;margin-right:16px}.dw-entry-expand{margin-bottom:3px}
.dw-task-context{padding:0 0 16px;margin-bottom:18px;border-bottom:1px solid var(--op-line,#dfe5ed)}.dw-task-context b{font-size:14px;color:var(--op-ink,#182334)}.dw-task-context p{font-size:12px;color:var(--op-muted,#617085);line-height:1.8;margin:5px 0}.dw-task-context .line-links{gap:12px;flex-wrap:wrap}.dw-task-context .linked{font-size:12px}.dw-complete{display:flex;align-items:center;gap:8px;margin-top:13px;font-size:13px;color:var(--op-ink,#182334)}[data-dw-completion]{padding:14px;background:#f5f8fd;border:1px solid var(--op-line,#dfe5ed);border-radius:6px;margin-top:12px;font-size:13px;line-height:1.8}[data-dw-completion]>label{display:block;margin:5px 0}[data-dw-completion] input[type=text],[data-dw-completion] input:not([type]){display:block;width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid #cfd8e5;border-radius:5px;margin-top:5px}[data-dw-evidence-list]{margin-top:12px;max-height:260px;overflow:auto;border-top:1px solid var(--op-line,#dfe5ed)}[data-dw-evidence-list]>input{width:100%;box-sizing:border-box;padding:9px;border:1px solid #cfd8e5;border-radius:4px;font:inherit;margin:8px 0}[data-dw-evidence-list] button{display:block;text-align:left;padding:8px 0;font-size:12px;overflow-wrap:anywhere}
.dw-facts{margin:24px 0;padding:14px 0;border-top:1px solid var(--op-line,#dfe5ed);border-bottom:1px solid var(--op-line,#dfe5ed);font-size:13px;line-height:1.8;color:var(--op-ink,#182334)}.dw-facts>summary{cursor:pointer;font-weight:550}.dw-facts>summary>span{font-size:12px;color:var(--op-muted,#617085);font-weight:400;margin-left:10px}.dw-facts-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:18px 30px;margin-top:16px;padding:2px 0 5px}.dw-facts h3{font-size:13px;font-weight:550;margin:0 0 7px;color:var(--op-ink,#182334)}.dw-facts p,.dw-facts li{font-size:13px;color:var(--op-muted,#617085);margin:5px 0;line-height:1.85}.dw-facts ul{padding-left:18px;margin:0}.dw-business-tools{margin:14px 0 0;font-size:12px;color:var(--op-muted,#617085)}.dw-business-tools summary{cursor:pointer}.dw-business-actions{display:flex;gap:14px;flex-wrap:wrap;margin:14px 0}.dw-business-actions .linked{font-size:12px}.dw-intent{font-size:13px;line-height:1.8;margin-top:14px;padding:12px 14px;border-left:3px solid var(--op-accent,#2563eb);background:#f0f5ff}.dw-intent p{margin:0 0 8px;color:#344258}.dw-intent label{display:flex;gap:10px;align-items:center}.dw-intent select,.dw-project-controls select{font:inherit;font-size:12px;max-width:100%;padding:8px 10px;border:1px solid #d0d9e7;border-radius:6px;background:#fff;color:var(--op-ink,#182334)}.dw-intent .line-links{margin-top:9px}
[data-dw-layout="daily"] .pg-guidance{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px 22px;padding:17px 20px;margin:0 0 22px;border:1px solid #dce7fa;border-left:3px solid var(--op-accent,#2563eb);border-radius:7px;background:#f0f5ff;font-size:13px}[data-dw-layout="daily"] .pg-guidance>div{display:flex;align-items:baseline;gap:10px}[data-dw-layout="daily"] .pg-guidance span{font-size:12px;color:var(--op-muted,#617085)}[data-dw-layout="daily"] .pg-guidance b{font-size:13px;font-weight:550;color:#344258}[data-dw-layout="daily"] .pg-guidance>button{font-size:13px;font-weight:600;color:var(--op-accent,#2563eb);line-height:1.7;padding:0;text-align:left}[data-dw-layout="daily"] .pg-guidance details{grid-column:1/-1;font-size:12px;color:var(--op-muted,#617085)}[data-dw-layout="daily"] .pg-guidance details p{font-size:13px;color:var(--op-muted,#617085)}
@media(max-width:700px){.dw-pagehead{gap:16px;flex-direction:column}.dw-pagehead h1{font-size:24px}.dw-project-controls{display:flex;align-items:center;flex-wrap:wrap;gap:10px;width:100%}.dw-project-controls select{width:auto;max-width:200px}.dw-project-more{margin-left:auto}.dw-workgrid{gap:26px}.dw-composer{padding:18px}.dw-projects{grid-template-columns:1fr}.dw-pending article{padding:14px 0}.dw-nav button{padding:9px 11px}.dw-entry>header{flex-wrap:wrap;gap:4px 12px}[data-dw-layout="daily"] .pg-guidance{grid-template-columns:1fr;padding:15px 16px}[data-dw-layout="daily"] .pg-guidance>button{margin:1px 0 3px}.dw-facts>summary>span{display:block;margin-left:15px}}

.dw-pagehead{margin-bottom:14px;gap:18px}.dw-pagehead h1{font-size:25px}.dw-pagehead .dw-kicker{margin-bottom:4px}.dw-project-labels{margin-top:8px}.dw-agreement{margin-top:10px;max-width:70ch}.dw-agreement>summary{display:inline-block;color:var(--op-muted,#617085)}.dw-agreement>summary::before{content:'›';display:inline-block;margin-right:6px}.dw-agreement[open]>summary::before{transform:rotate(90deg)}.dw-agreement .dw-project-goal{font-size:14px;font-weight:400;margin:10px 0;line-height:1.8}.dw-agreement>button{font-size:12px;margin-top:8px}.dw-project-controls{min-width:0;padding-top:4px;gap:8px}.dw-project-controls>.linked{font-size:13px;white-space:nowrap;padding:0}.dw-workgrid{grid-template-columns:minmax(0,1fr);gap:22px;margin:16px 0 22px}.dw-followups{max-width:100%}.dw-followups>header{margin-bottom:8px}.dw-pending article{padding:12px 0}.dw-composer{padding:20px;border-radius:7px;box-shadow:none}.dw-composer textarea{min-height:110px}.dw-composer-help{margin-bottom:10px}.dw-supporting{border-top:1px solid var(--op-line,#dfe5ed);padding:15px 0;color:var(--op-muted,#617085);font-size:13px}.dw-supporting>summary{cursor:pointer}.dw-supporting>.dw-facts{margin:12px 0;border-top:0}.dw-supporting .dw-business-tools{margin:18px 0}.dw-engineering-tools{margin-top:12px;font-size:12px}.dw-engineering-tools>summary{cursor:pointer}.dw-followups-empty{padding:10px 0;font-size:13px;color:var(--op-muted,#617085)}.dw-followups-empty>p{margin:0 0 9px}.dw-followups-empty>.linked{font-size:12px}.dw-nav button[data-dw-mode]{margin-top:10px;padding-top:12px}
[data-dw-layout="daily"] .pg-guidance{display:flex;gap:8px 16px;align-items:baseline;padding:10px 0 14px;margin:0 0 16px;border:0;border-bottom:1px solid var(--op-line,#dfe5ed);border-radius:0;background:none}[data-dw-layout="daily"] .pg-guidance>div{flex:1 1 260px;align-items:baseline}[data-dw-layout="daily"] .pg-guidance>button{flex:0 1 auto}[data-dw-layout="daily"] .pg-guidance details{font-size:11px}[data-dw-layout="daily"] .pg-guidance details[open]{flex-basis:100%}
@media(max-width:880px){.dw-workgrid{grid-template-columns:minmax(0,1fr)}}
`;
function dwChrome(){
 const nav=document.querySelector('.sidebar .nav'),frame=document.getElementById('main')?.closest('.fde-web-document');
 if(!nav||!frame)return;
 frame.dataset.dwLayout=dwLayout;
 if(!frame.querySelector('#daily-workspace-style')){const style=document.createElement('style');style.id='daily-workspace-style';style.textContent=dwStyles;frame.append(style);}
 let daily=frame.querySelector('.dw-nav');if(!daily){daily=document.createElement('nav');daily.className='dw-nav';daily.setAttribute('aria-label','日常工作');nav.before(daily);}
 const inProject=projectId()&&!isGlobal(),name=state.active_project?.name||'';
 daily.innerHTML=dwLayout==='full'?`<button data-dw-mode="daily" title="${h(inProject?'记录「'+name+'」本次进展，沿用当前项目和未保存输入':'返回项目列表')}">${inProject?'记录本次进展':'← 返回项目列表'}</button>`:`<button class="${view==='home'?'active':''}" data-dw-view="home">全部项目</button><button class="${view==='activity'?'active':''}" data-dw-view="activity" ${projectId()?'':'disabled'}>工作记录</button><button class="${view==='files'?'active':''}" data-dw-view="files" ${projectId()?'':'disabled'}>项目资料</button><button data-dw-mode="full" title="${h(inProject?'查看「'+name+'」的详情、成果与历史，沿用当前项目':'查看全部项目概况与档案')}">${inProject?'查看项目详情 →':'查看项目概况与档案 →'}</button>`;
 nav.hidden=dwLayout==='daily';
 for(const selector of ['.topbar','.current-project','.side-bottom']){const node=frame.querySelector(selector);if(node)node.hidden=dwLayout==='daily';}
}
function dwRender(){
 if(dwLayout!=='full'){
  if(!['home','overview','activity','files'].includes(view))view=projectId()?'overview':'home';
  if(!projectId()&&view!=='home')view='home';
  const main=document.getElementById('main');
  if(main){main.innerHTML=view==='home'?dwProjects():view==='overview'?dwProject():view==='activity'?dwRecords():main.innerHTML;
   if(view==='files'){main.querySelector('.ws-demo-toolbar')?.remove();main.querySelector('.ws-project-actions')?.remove();main.querySelector('.ws-breadcrumb')?.remove();main.querySelector('.runtime-strip')?.remove();main.querySelector('.wf-save-result')?.remove();const oldHeader=main.querySelector('.header');if(oldHeader)oldHeader.outerHTML=dwScope()+`<header class="dw-pagehead"><div><h1>项目资料</h1><p>${h(state.active_project.name)}</p></div><div class="line-links"><button class="outline-button" data-dw-reload-files>重新读取</button><button class="outline-button" data-dw-view="overview">返回项目</button></div></header>`;}
  }
 }
 dwChrome();dwUpdateIntent();wsRememberNavigation();
}
render=function(){dwPersistInlineDraft();if(dwLayout==='daily'&&!['home','overview','activity','files'].includes(view))view=projectId()?'overview':'home';dwOriginalRender();dwRender();};
function dwEvidenceChoices(query=''){
 const term=query.trim().toLowerCase(),files=lists('tree').filter(entry=>entry.type==='file'&&(!term||entry.path.toLowerCase().includes(term)));
 return files.slice(0,60).map(entry=>`<button class="linked" type="button" data-dw-select-file="${h(entry.path)}">${h(entry.path)}</button>`).join('')||'<p class="dw-small">没有匹配资料，可在“项目资料”核对位置。</p>';
}
document.addEventListener('input',event=>{
 if(event.target.closest?.('#daily-note-form')){dwPersistInlineDraft();if(event.target.name==='note')dwUpdateIntent();}
 if(event.target.matches?.('[data-dw-evidence-search]')){const list=event.target.closest('[data-dw-evidence-list]');list.querySelector('[data-dw-evidence-results]').innerHTML=dwEvidenceChoices(event.target.value);}
});
document.addEventListener('change',async event=>{
 if(event.target.matches?.('[data-dw-project]')){const id=event.target.value;if(busy||dwNoteBusy){event.target.value='';notify('正在保存本次办理，保存完成后可切换项目。',true);return;}if(!id||!projects().some(p=>p.id===id))return;dwPersistInlineDraft();wsSaveDraft();view='overview';try{await loadProject(id)}catch(error){notify(error.message,true)}return;}
 if(event.target.matches?.('[data-dw-intent-target]')){const button=event.target.closest('[data-dw-intent]').querySelector('[data-dw-intent-operation]');if(button)button.disabled=!event.target.value;return;}
 if(event.target.name!=='completed'||!event.target.closest('#daily-note-form'))return;
 const block=document.querySelector('[data-dw-completion]'),done=event.target.checked;
 block.hidden=!done;block.querySelector('[name="completion_reviewed"]').required=done;
 block.querySelector('[name="evidence"]').required=done;
});
document.addEventListener('fde-dispose',()=>dwPersistInlineDraft());
document.addEventListener('click',async event=>{
 const button=event.target.closest?.('button');if(!button||!Object.keys(button.dataset).some(key=>key.startsWith('dw')))return;
 event.preventDefault();event.stopImmediatePropagation();if(dwNoteBusy||busy)return;
 dwPersistInlineDraft();
 try{
  if(button.hasAttribute('data-dw-assistant')){const closedPeriod=['本期完成','暂停','已结束'].includes(state.engagement_summary?.status),note=document.getElementById('daily-note')?.value?.trim()||'',task=dwCurrentTask(),request=closedPeriod?'请只读查询当前项目的本期目标、结论、核对回执和遗留未决事项，说明留存成果或恢复条件；不生成候选、不修改状态、不自动重开项目或安排下一期。'+(note?'\n\n本次补充问题：'+note:''):note?'请先查询当前项目的本期目标与原记录，再按我这次提供的进展准备需要核对的修改；只补本次变化，不代填正式确认或实际结果。\n\n'+note:'请先查询当前项目的本期目标、已保存成果和未解决事项，告诉我最需要处理的一步，并沿原事项准备；不要代填正式确认或实际结果。',scope=task?{kind:'task',record_id:task.id}:{};return typeof obAgent==='function'?obAgent(request,'',scope):pcOpen(task?'task':'project',task?.id||'',true,request);}
  if(button.dataset.dwJourney){const operation=button.dataset.dwJourney,rows=dwJourneyRecords(operation);if(operation==='confirm_scope'&&!rows.length)return openRequirement();return dwRunJourney(operation,rows.length===1?rows[0].options:{});}
  if(button.dataset.dwRepairResult)return dwRunJourney('repair_completion',{task_id:button.dataset.dwRepairResult,source_note:document.getElementById('daily-note')?.value||''});
  if(button.dataset.dwIntentOperation){const operation=button.dataset.dwIntentOperation,form=document.getElementById('daily-note-form'),key=form.querySelector('[data-dw-intent-target]')?.value,row=dwJourneyRecords(operation).find(r=>r.key===key);if(!row){notify('请先选择要继续的原事项。',true);return;}return dwRunJourney(operation,{...row.options,source_note:form.querySelector('[name=note]').value});}
  if(button.hasAttribute('data-dw-intent-new-requirement'))return openRequirement();
  if(button.hasAttribute('data-dw-intent-assistant'))return pcOpen('project','',true,document.getElementById('daily-note')?.value||'请查询当前项目并帮我准备下一步。');
  if(button.dataset.dwMode){const inProject=projectId()&&!isGlobal();dwLayout=button.dataset.dwMode==='full'?'full':'daily';wsWrite('layout',dwLayout);dwInlineError='';view=inProject?'overview':'home';render();return;}
  if(button.dataset.dwOpenArchive){dwLayout='full';wsWrite('layout','full');view=button.dataset.dwOpenArchive;render();return;}
  if(button.dataset.dwView){view=button.dataset.dwView;dwInlineError='';dwInlineNotice='';render();window.scrollTo(0,0);return;}
  if(button.dataset.dwTask){dwTaskId=button.dataset.dwTask;wsWrite('daily-target:'+projectId(),dwTaskId);dwInlineError='';dwInlineNotice='';view='overview';render();document.getElementById('daily-note')?.focus();return;}
  if(button.hasAttribute('data-dw-clear-task')){dwTaskId='';wsWrite('daily-target:'+projectId(),'');dwInlineError='';render();document.getElementById('daily-note')?.focus();return;}
  if(button.hasAttribute('data-dw-convert-task')){const id=projectId(),source=wsRead(dwInlineKey(id,dwTaskId),{}),existing=wsRead(dwInlineKey(id,''),{});const note=[existing.note,source.note].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join('\n\n');wsWrite(dwInlineKey(id,''),{...existing,note,evidence_path:existing.evidence_path||source.evidence_path||'',copied_from_task:dwTaskId,revision:state.revision});dwTaskId='';wsWrite('daily-target:'+id,'');dwInlineError='';dwInlineNotice='文字已带入项目推进；原行动状态保持不变。';render();return;}
  if(button.dataset.dwAdjustTask){wfAdjustTask(button.dataset.dwAdjustTask);return;}
  if(button.hasAttribute('data-dw-reload-files')){await loadProject(projectId());return;}
  if(button.dataset.dwDecision){wfProgress('decision',button.dataset.dwDecision);return;}
  if(button.hasAttribute('data-dw-new-task')){show('安排下一步',`<form id="daily-task-form"><div class="form-grid">${input('title','下一步要做什么')}<input type="hidden" name="status" value="待处理"><details class="form-field wide"><summary>负责人默认本人，可按需调整</summary><div class="form-grid">${input('owner','负责人','本人')}${input('due','约定的时间或业务节点','',false)}</div></details></div><div id="form-error" class="form-error" hidden role="alert"></div><div class="form-footer"><p>安排后，可以在项目中直接记录进展。</p><button class="primary" type="submit">保存安排</button></div></form>`,'NEXT ACTION');return;}
  if(button.hasAttribute('data-dw-evidence')){const list=document.querySelector('[data-dw-evidence-list]'),id=projectId();list.hidden=!list.hidden;if(!list.hidden){list.innerHTML='<p class="dw-small">正在读取项目资料…</p>';const result=await api('/api/project-files?project_id='+encodeURIComponent(id));if(projectId()!==id||!list.isConnected)return;state.tree=result.tree||[];list.innerHTML='<input type="search" data-dw-evidence-search aria-label="搜索可附资料" placeholder="搜索资料名称"><div data-dw-evidence-results>'+dwEvidenceChoices()+'</div>';list.querySelector('input').focus();}return;}
  if(button.dataset.dwSelectFile){const f=document.getElementById('daily-note-form');f.querySelector('[name="evidence_path"]').value=button.dataset.dwSelectFile;f.querySelector('[data-dw-selected-file]').textContent=button.dataset.dwSelectFile;f.querySelector('[data-dw-clear-evidence]').hidden=false;f.querySelector('[data-dw-evidence-list]').hidden=true;dwPersistInlineDraft();return;}
  if(button.hasAttribute('data-dw-clear-evidence')){const f=document.getElementById('daily-note-form');f.querySelector('[name="evidence_path"]').value='';f.querySelector('[data-dw-selected-file]').textContent='尚未选择资料';button.hidden=true;dwPersistInlineDraft();return;}
  if(button.hasAttribute('data-dw-reload-inline')){await loadProject(projectId());dwInlineError='项目已重新读取，输入已保留；请核对当前事项后保存。';render();return;}
 }catch(error){dwInlineError=error.message;render();}
},true);
document.addEventListener('submit',async event=>{
 const f=event.target;if(f.id==='daily-task-form'){event.preventDefault();event.stopImmediatePropagation();if(busy)return;const fd=new FormData(f),revision=state.revision;await saveAction('create_task',{title:String(fd.get('title')||'').trim(),owner:String(fd.get('owner')||'本人').trim(),due:String(fd.get('due')||'').trim(),status:'待处理',note:'',iteration_id:'',requirement_version_ids:[]});if(state.revision!==revision){dwInlineNotice='下一步已安排。';render();}return;}if(f.id!=='daily-note-form')return;event.preventDefault();event.stopImmediatePropagation();if(dwNoteBusy||busy)return;
 const fd=new FormData(f),note=String(fd.get('note')||'').trim(),evidence_path=String(fd.get('evidence_path')||'').trim(),taskId=f.dataset.taskId,id=f.dataset.projectId;
 if(!note)return;
 if(id!==projectId()){dwInlineError='项目已切换，请在当前项目核对后保存。';dwPersistInlineDraft();render();return;}
 const task=taskId?lists('tasks').find(t=>t.id===taskId):null,completed=fd.get('completed')==='true';
 if(taskId&&!task){dwInlineError='原行动已变化，请先读取最新记录。';dwPersistInlineDraft();render();return;}
 if(task&&dwClosed.has(task.status)){dwInlineError='这项行动已结束，请核对当前状态；草稿可以改记项目推进。';dwPersistInlineDraft();render();return;}
 if(completed&&(!String(fd.get('evidence')||'').trim()||fd.get('completion_reviewed')!=='true')){dwInlineError='完成前请补充依据，并核对实际结果。';dwPersistInlineDraft();render();return;}
 dwPersistInlineDraft();dwInlineError='';dwInlineNotice='';dwNoteBusy=true;busy=true;f.setAttribute('aria-busy','true');f.querySelectorAll('input,textarea,button').forEach(control=>control.disabled=true);f.querySelector('button[type="submit"]').textContent='正在保存…';
 let saved=false;
 try{
  const payload=task?{task_id:task.id,status:completed?'已完成':task.status,note,evidence:String(fd.get('evidence')||'').trim(),evidence_path}:{note,evidence_path};
  const next=await api('/api/action',{project_id:id,revision:Number(f.dataset.revision),type:task?'update_task':'record_progress_note',payload});
  state=next;await refreshPortfolio();const savedDraft=wsRead(dwInlineKey(id,task?.id||''),null);wsRemove(dwInlineKey(id,task?.id||''));if(!task&&savedDraft?.copied_from_task)wsRemove(dwInlineKey(id,savedDraft.copied_from_task));saved=true;
  if(completed){dwTaskId='';wsWrite('daily-target:'+id,'');}
  dwInlineNotice=next.save_status==='pending_files'?'推进已保存，原件输出待重试。':task?'行动进展已保存。':'这次推进已保存。';
 }catch(error){dwInlineError=error.message;}
 finally{busy=false;dwNoteBusy=false;dwSkipPersist=saved;render();dwSkipPersist=false;}
},true);
