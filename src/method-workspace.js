// The native conversation and these views consume the same read-only plan.
// Commands come from the current projection, never from a pasted project name.
const fmTopics={discovery:'现场调研',value:'业务价值',adoption:'客户采用',reuse:'复用成果'};
// Stage selection is a local preview, never the saved project judgement.
const fmStageLabels=['调查与范围','策略与设计','编写与集成','验证与排障','生产部署','推动采用','沉淀复用'];
const fmTopicCue={discovery:'用一次真实经历找出卡点',value:'比较前后样本和指标',adoption:'观察用户能否独立完成',reuse:'提炼可复验的经验'};
const fmTopicStages={discovery:0,value:1,adoption:5,reuse:6};
const fmStageKinds=[['version','decision'],['decision'],['iteration','build'],['validation'],['deployment','delivery'],[],[]];
function fmCurrentPractices(){
 const start=state.engagement_summary?.period_start_revision||state.period_start_revision||0;
 return (state.professionals||[]).filter(row=>row.current!==false&&row.practice&&(!start||row.record_revision>=start));
}
function fmQueue(){
 const entry=mwEntry(projectId());
 return entry&&!entry.error&&entry.stamp===mwStamp(projectId())?entry.data:null;
}
function fmReviewLink(row,label){
 const text=row.can_resume===false?'原会话不可用':row.stale||row.can_review===false?'回原对话核实':label;
 return '<button type="button" class="linked" data-fm-review="'+h(row.candidate_id)+'" data-fm-session="'+h(row.session_id)+'" '+(row.can_resume===false?'disabled':'')+' title="'+h(row.unavailable_reason||row.title)+'">'+h(text)+' →</button>';
}
function fmReviewStrip(queue){
 const reviews=mwReviewRows(queue,projectId());
 if(!reviews.length){
  const entry=mwEntry(projectId());
  return entry?.error?'<div class="fm-strip">待核对内容暂未读全 <button class="linked" data-mw-refresh>重新读取</button></div>':'';
 }
 const row=reviews.find(item=>item.can_review)||reviews[0],count=queue.counts?.assistant_reviews??reviews.length;
 return '<div class="fm-strip"><strong>本项目有 '+h(count)+' 份草稿待核对</strong>'+
  (count>1?'<button class="linked" data-fm-inbox>查看全部 →</button>':
   '<span>'+h(row.title)+(row.stale?'（项目已更新）':'')+'</span>'+fmReviewLink(row,'查看修改'))+'</div>';
}
function fmTopicRows(guide,queue,practices){
 const pending=mwReviewRows(queue,projectId());
 return (guide.practices||[]).map(topic=>{
  const outputs=practices.filter(row=>row.practice.type===topic.id);
  const saved=outputs.length===1?outputs[0]:null;
  const matches=pending.filter(row=>row.can_resume&&row.practice_types?.includes(topic.id)),review=matches[0];
  const status=saved?'v'+saved.version+(prReviewed(saved)?' · 已核对':' · 已存草稿'):'';
  if(outputs.length>1){
   const options=outputs.slice().reverse().map(item=>'<div class="fm-choice"><button type="button" class="fm-output" data-fm-record="'+h(item.id)+'">'+h(item.title)+' · v'+h(item.version)+'</button>'+
    '<button class="linked" data-fm-trace="'+h(item.id)+'">查看去向 →</button> <button type="button" class="linked" data-fm-resume="'+h(item.id)+'">'+(guide.read_only?'回顾':'接着补充')+' ↗</button></div>').join('');
   return '<div class="fm-topic" data-fm-work="'+h(topic.id)+'"><b>'+h(fmTopics[topic.id])+'</b>'+
    '<details data-fm-fold="topic-'+h(topic.id)+'"><summary>选一份成果 · '+outputs.length+'</summary>'+options+'</details>'+
    (matches.length?'<button type="button" class="linked" data-fm-inbox>查看待核稿 →</button>':'')+'</div>';
  }
  const open='<button type="button" class="linked" data-fm-topic="'+h(topic.id)+'">'+(guide.read_only?'回顾':'开始')+' ↗</button>';
  const read=saved?'<button type="button" class="fm-output" data-fm-record="'+h(saved.id)+'" title="'+h(saved.title)+'">'+h(saved.title)+'</button>':'';
  return '<div class="fm-topic" data-fm-work="'+h(topic.id)+'"><div class="fm-title"><b>'+h(fmTopics[topic.id])+'</b><small>'+h(status)+'</small></div>'+
   (read||'<span>'+h(review?review.title:fmTopicCue[topic.id])+'</span>')+
   (saved?'<button class="linked" data-fm-trace="'+h(saved.id)+'">查看去向 →</button>':'')+
   (matches.length>1?'<button type="button" class="linked" data-fm-inbox>选择待核稿 · '+matches.length+' →</button>':review?fmReviewLink(review,'核对草稿'):saved?'<button type="button" class="linked" data-fm-resume="'+h(saved.id)+'">'+(guide.read_only?'回顾':'接着补充')+' ↗</button>':open)+'</div>';
 }).join('');
}
function fmNext(practices,guide){
 if(guide.read_only)return '';
 const rows=practices.slice().reverse().map(item=>{
  const p=item.practice;
  const tasks=lists('tasks').filter(task=>task.source_professional_ids?.includes(item.id));
  if(!tasks.length&&!p.next_action?.trim())return '';
  const work=tasks.length?tasks.map(task=>'<button class="linked" data-fm-task="'+h(task.id)+'">'+h([task.title,task.status,task.owner,task.follow_up_on||task.due].filter(Boolean).join(' · '))+' →</button>').join(''):
   '<span>'+h([p.next_action,p.owner,p.follow_up].filter(Boolean).join(' · '))+'</span><button class="linked" data-fm-plan="'+h(item.id)+'">和助手安排行动 ↗</button>';
  return '<div class="fm-next"><b>'+h(fmTopics[p.type])+' · '+(tasks.length?'已关联行动':'后续建议')+'</b>'+work+'</div>';
 }).filter(Boolean);
 return rows.length?rows[0]+(rows.length>1?'<details data-fm-fold="next"><summary>其他跟进 · '+(rows.length-1)+'</summary>'+rows.slice(1).join('')+'</details>':''):'';
}
function fmLatestChange(){
 const start=state.engagement_summary?.period_start_revision||0;
 const event=(state.activity||[]).findLast(item=>item.summary&&item.revision>=start&&item.source!=='web-import'&&
  !['import.confirmed','project.connect','project.rebind'].includes(item.type));
 return event?.summary;
}
function fmProgress(guide,overview){
 const focus=guide.focus||{};
 const values=[['最近变化',!overview&&fmLatestChange()],['还在等',focus.waiting],['尚未约定',focus.agreement],['接下来',focus.after]];
 const content=values.filter(([,value])=>value).map(([title,value])=>'<div><b>'+title+'</b><span>'+h(value)+'</span></div>').join('');
 return content?'<div class="fm-progress">'+content+'</div>':'';
}
function fmEvidence(index,queue,practices){
 const ids=new Set(practices.filter(item=>fmTopicStages[item.practice.type]===index).map(item=>item.id));
 // Only link a recorded item to its own type and period. No progress rating.
 return mwCurrentRows(queue,projectId()).filter(row=>row.period==='current'&&!row.superseded&&
  (fmStageKinds[index]?.includes(row.kind)||row.kind==='professional'&&
   (ids.has(row.record_id)||index===1&&['scenario','estimate'].includes(row.professional_kind))));
}
function fmProject(preview='',step='',overview=false){
 const guide=state.method_guidance;
 if(!guide)return '';
 const active=guide.focus?.stage||guide.stage,paths=guide.read_only?[]:guide.paths||[],explore=paths.find(path=>path.stage===preview);
 const selected=explore?.stage||active,queue=fmQueue(),practices=fmCurrentPractices();
 const stage=guide.read_only?'':'<button class="linked" data-fm-stage>和助手核对阶段 ↗</button>';
 const rail=paths.map((path,i)=>'<button type="button" data-fm-browse="'+h(path.stage)+'" aria-pressed="'+(selected===path.stage)+'" '+
   (path.stage===active?'aria-current="step" ':'')+'title="'+h(path.stage)+'"><small>0'+(i+1)+'</small>'+h(fmStageLabels[i]||path.stage)+'</button>').join('');
 const question=explore?.question||guide.lead?.question||guide.question;
 const fact=overview&&!explore&&!guide.read_only?guide.brief?.detail:'';
 const context=fact&&fact!==question?fact:'';
 const reason=explore?'本阶段关注'+stageOutputs[stages.indexOf(selected)]+'。':guide.focus?.why||guide.reason;
 const specific=!explore&&question!==guide.question;
 const offline=overview&&!hostBridge?.onProjectChat;
 const coach=explore?.coach||guide.coach;
 const lead=guide.coach?'<button class="primary" data-fm-coach title="'+h(guide.focus.title)+'" aria-label="带我做 · '+h(guide.focus.title)+'">带我做</button>':'';
 const alternatives=guide.actions.map((row,i)=>'<button class="outline-button" data-fm-step="'+i+'">'+h(row.label)+' ↗</button>').join('');
 const actions=offline?(explore?'<button class="linked" data-fm-back>回到当前建议</button>':'<button class="primary" data-ws-assistant="project">核对项目草稿</button>'):explore?'<button class="primary" data-fm-explore="'+h(selected)+'">'+h(explore.label)+' ↗</button><button class="linked" data-fm-back>回到当前建议</button>':
  lead||alternatives;
 const follow=!offline&&!explore&&guide.follow_up?'<button type="button" class="linked" data-fm-follow>起草跟进消息</button>':'';
 const samples=fmEvidence(stages.indexOf(selected),queue,practices);
 const evidence=samples.length?'<div class="fm-evidence"><b>本期相关记录</b>'+samples.slice(-2).reverse().map(row=>
  '<button class="linked" data-fm-evidence="'+h(mwId(row))+'">'+h(mwTitle(row))+' · '+h(mwStatus(row))+' →</button>').join('')+
  (samples.length>2?'<button class="linked" data-mw-view="matters">全部事项 →</button>':'')+'</div>':'';
 const goal=state.engagement_summary?.goal||state.context?.engagement_goal||state.context?.goal;
 const check=state.context?.next_milestone;
 const judgment=state.context?.stage_basis||(!guide.inferred&&state.context?.evidence);
 const heading=guide.focus?.differs?'当前阶段 · '+guide.stage+'　建议先看':guide.inferred?'建议切入':'当前阶段';
 const details=(explore?'':fmProgress(guide,overview))+evidence+
  (!explore&&(check||judgment)?'<div class="fm-basis">'+(check?'<span><b>下一检查点</b> '+h(check)+'</span>':'')+(judgment?'<span><b>阶段依据</b> '+h(judgment)+'</span>':'')+'</div>':'');
 const hints=coach?'<details data-fm-fold="coach" class="fm-coach"><summary>怎么判断</summary>'+(specific?'<p>'+h(reason)+'</p>':'')+'<p>'+h(coach.how)+'</p><p><b>示例</b>　'+h(coach.example)+'</p><p><b>判断标准</b>　'+h(coach.done)+'</p>'+follow+details+'</details>':follow+details;
 const owner=!explore&&guide.focus?.owner;
 const showOwner=owner&&!context.includes(owner)&&!question.includes(owner)&&!/待核对|待确认|待明确/.test(owner);
 const pathsPanel=rail?'<details class="fm-paths ob-disclosure" data-fm-fold="paths" '+(explore?'open':'')+'><summary>查看七个阶段与其他做法</summary>'+
  '<div class="fm-rail" role="group" aria-label="按阶段查看工作">'+rail+'</div>'+
  '<div class="fm-row"><span>当前建议的其他做法</span>'+alternatives+stage+'</div></details>':'';
 const products='<details class="fm-products ob-disclosure" data-fm-fold="products" '+(explore?'open':'')+'><summary>工作方法与成果'+(practices.length?'<small>'+practices.length+' 份本期成果</small>':'')+'</summary>'+
  '<div class="fm-topics-grid">'+fmTopicRows(guide,queue,practices)+'</div>'+fmNext(practices,guide)+
  '<button class="linked" data-pr-view="professional">查看工作成果与复用库 →</button>'+pathsPanel+'</details>';
 const journey=fjJourney(step);
 const records=overview&&journey?'<details class="ob-disclosure fm-records" data-fm-fold="journey"><summary>业务问题与依据<small>调查 · 判断 · 设计 · 验证 · 交付</small></summary>'+journey+'</details>':journey;
 const support=context||(specific?'':reason);
 const explanation=Array.from(support).length>96?
  '<details class="fm-context" data-fm-fold="context"><summary>查看完整背景</summary><p>'+h(support)+'</p></details>':
  support?'<p>'+h(support)+'</p>':'';
 return '<section class="fm-guide fm-flow" aria-label="FDE 阶段引导" data-fm-project-id="'+h(projectId())+'">'+
  (!overview&&goal?'<div class="fm-target"><b>本期目标</b> '+h(goal)+'</div>':'')+
  '<div class="fm-detail" '+(explore?'data-fm-preview="'+h(selected)+'"':'')+'>'+
  '<header class="fm-row"><strong>'+(guide.read_only?'本期回顾':explore?'阶段预览':'下一步')+'</strong><span>'+h(heading+' · '+active)+'</span>'+
  (showOwner?'<span>'+h(guide.focus?.kind==='decision'?'决定人':'跟进人')+' · '+h(owner)+'</span>':'')+'</header>'+
  (explore?'<div class="fm-caption">正在查看 · '+h(selected)+'　项目阶段保持不变</div>':'')+
  '<h2>'+h(question)+'</h2>'+explanation+
  '<div class="fm-row">'+actions+hints+'</div></div>'+
  fmReviewStrip(queue)+(overview?obProjectRisks(obSummary(state),guide):'')+records+products+'</section>';
}
function fmDailyCount(){
 const count=fmQueue()?.counts?.assistant_reviews;
 return count?'助手待核对 · '+count:'';
}
function fmDaily(){
 const guide=state.method_guidance;
 if(!guide)return '';
 return '<details class="fm-daily"><summary><b>FDE 工作路径 · '+h((guide.inferred||guide.focus?.differs?'建议从这里开始 · ':'')+(guide.focus?.stage||guide.stage))+'</b> '+h(guide.question)+' <span data-fm-count>'+h(fmDailyCount())+'</span></summary>'+fmProject()+'</details>';
}
function fmRefresh(preview){
 const root=document.querySelector('[data-fm-project-id]');
 if(!root||root.dataset.fmProjectId!==projectId()||isGlobal())return;
 const badge=root.closest('.fm-daily')?.querySelector('[data-fm-count]');
 if(badge)badge.textContent=fmDailyCount();
 const stage=preview??root.querySelector('[data-fm-preview]')?.dataset.fmPreview;
 const next=document.createElement('div');next.innerHTML=fmProject(stage,root.querySelector('[data-fj-active]')?.dataset.fjActive,!!root.closest('.ob-project-overview'));
 for(const fold of root.querySelectorAll('details[data-fm-fold][open]')){
  const copy=next.querySelector('[data-fm-fold="'+fold.dataset.fmFold+'"]');
  if(copy&&!(preview!==undefined&&fold.dataset.fmFold==='coach'))copy.open=true;
 }
 if(next.firstElementChild&&next.firstElementChild.innerHTML!==root.innerHTML)root.replaceWith(next.firstElementChild);
}
function fmCard(id,priority=false){
 const guide=projects().find(row=>row.id===id)?.method_guidance;
 if(!guide)return '';
 const label=(guide.inferred||guide.focus?.differs?'建议 · ':'')+(guide.focus?.stage||guide.stage);
 const text=guide.focus?.title||(priority?guide.actions?.[0]?.label||guide.question:guide.question);
 return '<button type="button" class="'+(priority?'linked fm-priority':'fm-card-question')+'" data-fm-open="'+h(id)+'"><b>'+h(label)+'</b> · '+h(text)+' →</button>';
}
function fmLibrary(){
 const entries=prEntry()?.data?.reuse_library||[];
 return '<details class="fm-library"><summary>复用库 · '+entries.length+'</summary><p>仅限本空间已核对并主动收录的当前版本。借用时先核实适用条件，原项目和原件保持不变。</p>'+
  (entries.length?'<input type="search" data-fm-search aria-label="搜索复用库" placeholder="按分类、做法或边界搜索">'+entries.map(row=>
    '<article data-fm-entry><div class="fm-row"><strong>'+h(row.category)+' · v'+h(row.version)+'</strong>'+
    (row.local?'<button class="linked" data-pr-select="'+h(row.id)+'">查看本项目原版</button>':state.method_guidance?.read_only?'<small>本期仅供查阅</small>':'<button class="linked" data-fm-use="'+h(row.id)+'">在本项目评估复用 ↗</button>')+'</div>'+
    '<p>'+h(row.asset)+'</p><p>适用边界 · '+h(row.boundary)+'</p><p>复验条件 · '+h(row.recheck)+'</p>'+(row.expires_on?'<p>授权至 '+h(row.expires_on)+'（上海时间）</p>':'')+'</article>').join('')+'<p data-fm-empty hidden>未找到匹配的复用成果。</p>':
    '<p>提炼一项复用成果，核对本版并确认脱敏后，可在此查阅。</p>')+'</details>';
}
function fmTopicsPanel(){
 const methods=state.method_guidance?.practices||[];
 if(!methods.length)return '';
 return '<section class="fm-guide fm-topics" aria-label="现场与成效"><div class="fm-row"><strong>现场与成效</strong>'+methods.map(row=>'<button class="linked" data-fm-topic="'+h(row.id)+'">'+h(row.label)+' ↗</button>').join('')+'</div>'+fmLibrary()+'</section>';
}
function fmShare(item){
 if(!item.current||item.practice?.type!=='reuse'||!prReviewed(item))return '';
 const shared=prEntry()?.data?.reuse_library?.some(entry=>entry.local&&entry.id===item.id);
 if(shared)return '<div class="fm-share fm-row">已收录到本空间复用库<button class="linked" data-fm-unshare="'+h(item.id)+'">撤下本版</button></div>';
 const p=item.practice;
 if(![p.asset,p.boundary,p.recheck,p.category].every(value=>value?.trim())||item.practice_result?.missing?.some(label=>['分类','可复用内容','适用范围与限制','复验条件'].includes(label)))return '<p>收录到复用库前，请先补齐分类、可复用内容、适用边界与复验条件。</p>';
 return '<details class="fm-share"><summary>收录到本空间复用库</summary><p>其他项目可查阅下面四项。修订后新版本需要重新核对与收录。撤下不影响已经借用的历史记录。</p>'+
  '<p>本项目保留，其他项目看不到</p><p>'+h(p.evidence||'未填内部依据')+'</p><p>将对当前空间公开</p>'+
  [p.category,p.asset,p.boundary,p.recheck].map(t=>'<p>'+h(t)+'</p>').join('')+
  '<label>授权人（默认本人）<input data-fm-grantor maxlength="150" placeholder="本人"></label> <label>授权至（留空表示撤下前有效）<input type="date" data-fm-expiry></label>'+
  '<label class="check-line"><input type="checkbox" data-fm-sanitized>我已核对并移除客户信息，允许本空间其他项目借鉴。</label><button class="outline-button" data-fm-share="'+h(item.id)+'" disabled>确认收录本版</button></details>';
}
function fmFollow(item){
 const guide=state.method_guidance,topic=guide?.practices?.find(row=>row.id===item.practice.type);
 if(!topic)return;
 const task=guide.read_only?'只读回顾这份工作成果与仍待核实的问题，不新建或修订。':'请查阅我选中的这份工作成果和依据，保留原有事实，先问我这次有什么变化，答复后沿原成果修订。';
 return obAgent(task,'',{kind:'professional',record_id:item.id});
}
async function fmSharing(id,shared,button){
 const project=projectId(),revision=state.revision;
 if(shared&&!button.closest('.fm-share')?.querySelector('[data-fm-sanitized]')?.checked)return;
 busy=true;button.disabled=true;
 try{
  const form=button.closest('.fm-share'),permitted_by=form.querySelector('[data-fm-grantor]')?.value.trim(),expires_on=form.querySelector('[data-fm-expiry]')?.value;
  const next=await api('/api/professional/reuse',{project_id:project,revision,id,shared,confirmed:true,...(permitted_by?{permitted_by}:{}),...(expires_on?{expires_on}:{})});
  if(project!==projectId()||prDisposed)return;
  state=next;prCache.clear();await refreshPortfolio();render();
  notify(shared?'本版已收录，其他项目可查看脱敏摘要。':'已撤下本版，已保存的历史引用保留。');
 }finally{busy=false;button.disabled=false;}
}
document.addEventListener('input',event=>{
 const node=event.target;
 if(!node.matches?.('[data-fm-search]'))return;
 const root=node.closest('.fm-library'),needle=node.value.trim().toLowerCase();
 let count=0;
 for(const row of root.querySelectorAll('[data-fm-entry]')){
  row.hidden=!row.textContent.toLowerCase().includes(needle);
  if(!row.hidden)count++;
 }
 root.querySelector('[data-fm-empty]').hidden=count>0;
});
document.addEventListener('change',event=>{
 if(event.target.matches?.('[data-fm-sanitized]'))event.target.closest('.fm-share').querySelector('[data-fm-share]').disabled=!event.target.checked;
});
document.addEventListener('click',async event=>{
 const button=event.target.closest?.('[data-fm-open],[data-fm-coach],[data-fm-follow],[data-fm-task],[data-fm-evidence],[data-fm-browse],[data-fm-back],[data-fm-explore],[data-fm-review],[data-fm-inbox],[data-fm-record],[data-fm-resume],[data-fm-plan],[data-fm-step],[data-fm-topic],[data-fm-stage],[data-fm-share],[data-fm-unshare],[data-fm-use]');
 if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(busy||dwNoteBusy)return;
 const data=button.dataset;
 try{
  if(data.fmOpen){
   await mwNavigate('overview',data.fmOpen);
   if(projectId()===data.fmOpen&&!isGlobal())fmRefresh(data.fmPath||'');
   return;
  }
  if(!projectId()||isGlobal()||!button.isConnected)return;
  const guide=state.method_guidance;
  if(data.fmTask&&lists('tasks').some(item=>item.id===data.fmTask))return wsTimeline('task',data.fmTask);
  if((data.fmCoach!==undefined&&guide?.coach||data.fmFollow!==undefined&&guide?.follow_up)&&!guide.read_only){
   const {kind,record_id}=guide.focus;
   return await obAgent(data.fmFollow!==undefined?guide.follow_up:guide.coach.request,'',record_id?{kind,record_id}:{});
  }
  if(data.fmBrowse||data.fmBack!==undefined){
   fmRefresh(data.fmBrowse||'');
   const selected=document.querySelector('[data-fm-browse][aria-pressed=true]');
   // A stage preview changes the question above the chooser. Keep it in view
   // even on a small screen or after opening a case with several references.
   document.querySelector('.fm-flow .fm-detail')?.scrollIntoView?.({block:'nearest'});
   selected?.focus({preventScroll:true});
   return;
  }
  if(data.fmExplore){
   const path=guide?.paths?.find(row=>row.stage===data.fmExplore);
   if(path&&!guide.read_only)return await obAgent(path.request);
   return;
  }
  if(data.fmReview){
   const row=mwReviewRows(fmQueue(),projectId()).find(item=>item.candidate_id===data.fmReview&&item.session_id===data.fmSession);
   if(!row?.can_resume)return notify('原修改已变化，请刷新后核对。',true);
   dwPersistInlineDraft();wsSaveDraft();
   return mwDispatch('fde-review-candidate',{...row,main_view:true});
  }
  if(data.fmInbox!==undefined)return mwDispatch('fde-open-matter-view',{view:'inbox',project_id:projectId(),tab:'assistant'});
  if(data.fmEvidence){
   const row=mwFindRow(data.fmEvidence,fmQueue());
   if(!row||row.project_id!==projectId())return notify('记录已变化，请刷新后再查看。',true);
   if(row.kind==='professional')return mwDispatch('fde-continue-record',{project_id:projectId(),action:'professional',id:row.record_id});
   return wsTimeline(row.kind,row.record_id);
  }
  if(data.fmRecord)return mwDispatch('fde-continue-record',{project_id:projectId(),action:'professional',id:data.fmRecord});
  if(data.fmResume||data.fmPlan){
   const item=fmCurrentPractices().find(row=>row.id===(data.fmResume||data.fmPlan));
   if(!item)return notify('该成果已换版，请刷新后再继续。',true);
   if(data.fmResume)return await fmFollow(item);
   if(!guide?.read_only)return await obAgent('请读取选中成果的后续建议和当前行动。先核对是否已有同一安排，有就沿原行动继续。缺少负责人或时间先问我一题，等我答复后再准备行动候选供核对。行动明确来自所选成果时，用 source_professional_ids 保留这份成果的版本 ID。不要直接写入或认定完成。','',{kind:'professional',record_id:item.id});
   return;
  }
  if(data.fmShare||data.fmUnshare)return await fmSharing(data.fmShare||data.fmUnshare,!!data.fmShare,button);
  if(data.fmUse!==undefined){
   const row=prEntry()?.data?.reuse_library?.find(item=>item.id===data.fmUse);
   if(!row||row.local||guide?.read_only)return;
   return await obAgent('请在同空间复用库查询编号 '+row.code+'。先对照本项目目标和限制，说明哪些做法可以借鉴、哪些条件需要重新验证。依赖人工裁决的做法缺少有权裁决人时标为不适用，另列正常、冲突和无权样本在目标项目复验，不能套用来源结论。问我一个关键问题，等我回答后在本项目准备带来源的复用成果草稿。找不到该版本就停下，不要改源项目。');
  }
  if(data.fmStage!==undefined&&guide?.check_stage)return await obAgent(guide.check_stage);
  const action=data.fmTopic?guide?.practices.find(row=>row.id===data.fmTopic):guide?.actions[Number(data.fmStep)];
  if(action?.request)return await obAgent(action.request);
 }catch(error){notify(error.message,true);}
},true);
