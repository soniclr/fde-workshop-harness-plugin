// A read-only index of original project matters. All handling returns to their owner.
const mwOriginalRender=render;
const mwCache=new Map();
const mwKinds={professional:'专业成果',task:'行动',version:'需求版本',requirement:'需求',iteration:'本轮范围',build:'实现',validation:'验证',decision:'客户决定',deployment:'部署',delivery:'交付',note:'工作记录',work_note:'工作记录',project:'项目判断',files:'原件位置',output:'文件输出'};
let mwDisposed=false;
let mwEvidencePreview=null,mwEvidenceSequence=0,mwAttentionBusy='';
headings.inbox=['待我处理','先处理需要你把关的事项，助手候选单独核对。'];
// A project queue is a project view. Filtering the global inbox by a project
// must never silently switch the native assistant to that project, or vice versa.
headings.project_inbox=['待办与草稿','查看本项目待处理的事项和助手草稿。'];
wsViewNames.project_inbox=odNames.project_inbox='待办与草稿';
headings.matters=['项目完整事项','在一处查看原事项，沿同一份记录继续办理。'];
wsViewNames.inbox='待我处理';wsViewNames.matters='完整事项';
if(!globalViews.includes('inbox'))globalViews.push('inbox');
if(!odGlobalViews.includes('inbox'))odGlobalViews.splice(1,0,'inbox');
odNames.inbox='待我处理';odNames.matters='完整事项';
odGuides.inbox=headings.inbox[1];odGuides.matters=headings.matters[1];
function mwScope(){return ['overview','project_inbox','matters'].includes(view)&&!isGlobal()?projectId()||'':'';}
function mwReadScope(){return view==='inbox'?mwFilter().project:mwScope();}
function mwKey(scope=mwReadScope()){return wsMode+':'+scope;}
function mwStamp(scope=mwReadScope()){return scope?String(scope===projectId()?state.revision:projects().find(p=>p.id===scope)?.revision):projects().map(p=>p.id+':'+p.revision).join('|');}
function mwEntry(scope=mwReadScope()){
 const entry=mwCache.get(mwKey(scope));return entry?.stamp===mwStamp(scope)?entry:undefined;
}
function mwMatches(data,scope){
 if(!Array.isArray(data?.projects)||data.projects.some(p=>p.revision===undefined))return true;
 return (scope?String(data.projects.find(row=>row.id===scope)?.revision):pcVersions(data.projects))===
  (scope?mwStamp(scope):pcVersions(projects()));
}
function mwFilterKey(){return 'matters-filter:'+view+':'+mwScope();}
function mwFilter(){return {query:'',kind:'all',status:'all',period:'current',project:'',tab:'mine',handling:'now',...wsRead(mwFilterKey(),{})};}
function mwSetFilter(change){wsWrite(mwFilterKey(),{...mwFilter(),...change});}
function mwArray(value){return Array.isArray(value)?value:[];}
function mwTitle(row){return row.title||row.name||'未命名事项';}
function mwId(row){return row.id||row.kind+':'+row.record_id;}
function mwStatus(row){return row.current_status||row.status||'待核对';}
function mwPeriod(row){return row.period||row.period_scope||'unassigned';}
function mwAttention(row){return row.requires_me===true||row.attention===true||typeof row.attention==='string'&&!!row.attention;}
function mwTone(row){return row.closed?'done':/受阻|未通过/.test(mwStatus(row))?'attention':/待|等待|附条件/.test(mwStatus(row))?'pending':'neutral';}
function mwBadge(text,tone='neutral'){return `<span class="mw-badge mw-badge-${tone}">${h(text)}</span>`;}
function mwCoverage(data){const c=data?.coverage;if(typeof c==='string')return c;return c?.label||c?.note_limit||'当前空间已保存的 SQLite 管理记录；未读取项目资料正文。';}
function mwShortDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?String(value).slice(0,16).replace('T',' '):new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);}
function mwProfileName(row){return row.profile_name||row.profile_label||({'workshop-project':'项目助手','workshop-reporter':'项目汇报助手','workshop-overview':'全局项目助手'})[row.profile]||'项目助手';}
function mwProjects(data){return (projects().length?projects():mwArray(data?.projects)).map(p=>({id:p.id||p.project_id,name:p.name||p.project_name||'项目'}));}
function mwCurrentRows(data,project=''){return mwArray(data?.items).filter(row=>!project||row.project_id===project);}
function mwReviewRows(data,project=''){return mwArray(data?.assistant_reviews).filter(row=>!project||row.project_id===project);}
function mwDataNote(entry){
 if(!entry||entry.loading&&!entry.data)return '<p class="mw-read-state" role="status">正在读取事项与助手候选…</p>';
 if(entry.error)return `<div class="mw-read-error" role="alert"><span>事项尚未读全：${h(entry.error)}</span><button class="linked" data-mw-refresh>重试读取</button></div>`;
 return entry.loading?'<p class="mw-read-state" role="status">正在核对最新记录…</p>':'';
}
function mwFindRow(key,data=mwEntry()?.data){return mwArray(data?.items).find(row=>mwId(row)===key);}
function mwActions(row,compact=false){
 const actions=mwArray(row.actions),fallback=typeof row.action==='object'?row.action:null,first=actions[0]||fallback;
 const label=compact?'继续处理':first?.label||row.label||(typeof row.action==='string'?row.action:'查看原事项');
 const button=`<button type="button" class="linked mw-continue" data-mw-continue="${h(mwId(row))}" data-mw-action="0">${h(label)} <span aria-hidden="true">→</span></button>`;
 const lifecycle=row.lifecycle||{},operation=row.fact_signature&&(lifecycle.can_resume?'resume':lifecycle.can_snooze?'snooze':''),later=operation?`<button type="button" class="linked" data-mw-attention="${h(mwId(row))}" data-mw-attention-action="${operation}" ${mwAttentionBusy===mwId(row)?'disabled':''} title="暂缓提醒，保留项目风险。24 小时后或原事项变化时重新列出">${mwAttentionBusy===mwId(row)?'正在保存…':operation==='resume'?'恢复处理':'稍后24小时'}</button>`:'';
 const restore=operation==='resume'?later:'';
 const more=(!compact?actions.slice(1).map((a,index)=>`<button type="button" class="linked" data-mw-continue="${h(mwId(row))}" data-mw-action="${index+1}">${h(a.label||'继续原事项')}</button>`).join(''):'')+(operation==='snooze'?later:'');
 return button+restore+(more?`<details class="mw-action-menu"><summary aria-label="${h(mwTitle(row))}的更多操作">更多</summary><div>${more}</div></details>`:'');
}
function mwEvidence(row){
 const refs=mwArray(row.evidence_refs||row.evidence),text=typeof row.evidence==='string'?row.evidence:'';
 if(!refs.length&&!text)return '<span class="mw-muted">'+(mwRelations(row)?'未另附依据':'尚未附来源')+'</span>';
 return `<details class="mw-evidence"><summary>${h(refs.length?refs.length+' 项来源':'查看依据')}</summary><ul>${refs.map((ref,index)=>{const value=typeof ref==='string'?ref:ref.type==='professional'?ref.display:ref.value||ref.path||'',file=typeof ref==='object'&&(ref.type==='path'||!!ref.path);return '<li>'+(ref.label?'<b>'+h(ref.label)+'</b>':'')+'<span>'+h(value||'来源内容尚未登记')+'</span>'+(file&&value?`<button type="button" class="linked" data-mw-evidence="${h(mwId(row))}" data-mw-evidence-index="${index}">预览资料</button>`:'')+'</li>';}).join('')}${text?'<li>'+h(text)+'</li>':''}</ul></details>`;
}
function mwEvidenceContext(){return wsMode+':'+view+':'+mwReadScope()+':'+JSON.stringify(mwFilter());}
function mwPaintEvidence(){
 const main=document.getElementById('main');if(!main)return;
 main.querySelector('.mw-evidence-row')?.remove();
 if(!mwEvidencePreview)return;
 if(mwEvidencePreview.context!==mwEvidenceContext()){mwEvidencePreview=null;mwEvidenceSequence++;return;}
 const preview=mwEvidencePreview,row=[...main.querySelectorAll('[data-mw-record]')].find(node=>node.dataset.mwRecord===preview.record);
 if(!row)return;
 const extra=document.createElement('tr');extra.className='mw-evidence-row';
 extra.innerHTML=`<td colspan="${row.cells.length}"><section class="mw-evidence-preview" role="region" aria-label="事项证据预览"><header><div><b>${h(preview.project_name||'所属项目')} · ${h(preview.title)}</b><p>${h(preview.path)}</p></div><button type="button" class="linked" data-mw-close-evidence aria-label="关闭事项证据预览">收起预览</button></header>${preview.loading?'<p role="status">正在读取所选资料…</p>':preview.error?'<p class="mw-evidence-error" role="alert">'+h(preview.error)+'</p><button type="button" class="linked" data-mw-retry-evidence>重试读取</button>':odDocument(preview.path,preview.content)}</section></td>`;
 row.after(extra);
}
async function mwReadEvidence(row,index){
 const ref=mwArray(row.evidence_refs||row.evidence)[index],path=ref&&typeof ref==='object'&&(ref.type==='path'||ref.path)?ref.value||ref.path:'';
 if(!path||!row.project_id)return notify('这项来源尚未登记可读取的项目文件。',true);
 const sequence=++mwEvidenceSequence,context=mwEvidenceContext();
 mwEvidencePreview={record:mwId(row),project_id:row.project_id,project_name:row.project_name,title:mwTitle(row),path,index,context,loading:true,error:''};mwPaintEvidence();
 try{
  const result=await nativeApi('/api/file?project_id='+encodeURIComponent(row.project_id)+'&path='+encodeURIComponent(path));
  if(mwDisposed||sequence!==mwEvidenceSequence||context!==mwEvidenceContext())return;
  if(result.type==='directory')throw new Error('所选资料目前是文件夹，请核对原记录中的文件位置。');
  mwEvidencePreview={...mwEvidencePreview,loading:false,content:result.content??''};
 }catch(error){if(mwDisposed||sequence!==mwEvidenceSequence||context!==mwEvidenceContext())return;mwEvidencePreview={...mwEvidencePreview,loading:false,error:'所选资料暂时无法读取：'+(error.message||'请核对文件是否仍在所属项目中。')};}
 mwPaintEvidence();
}
function mwRelations(row){
 const r=row.relations||{},parts=[];
 if(r.requirement_version_ids?.length)parts.push('关联 '+r.requirement_version_ids.length+' 个需求版本');
 if(r.iteration_id)parts.push('已关联本轮范围');if(r.build_id)parts.push('已关联固定实现');
 if(r.source_task_id)parts.push('承接修复行动');if(r.source_validation_id)parts.push('承接验证结果');
 return parts.join(' · ');
}
function mwSchedule(row){
 const lines=[];
 if(row.follow_up_on){
  const label=row.kind==='decision'?'复查':'跟进';
  lines.push((row.closed?'原定':'')+label+' '+row.follow_up_on);
 }
 if(row.planned_start&&row.planned_finish)lines.push('计划 '+row.planned_start+' 至 '+row.planned_finish);
 else if(row.planned_start)lines.push('计划开始 '+row.planned_start);
 else if(row.planned_finish)lines.push('计划结束 '+row.planned_finish);
 if(row.completed_on)lines.push('完成 '+row.completed_on);
 if(row.due&&![row.follow_up_on,row.planned_finish].includes(row.due))lines.push('期限 '+row.due);
 if(!lines.length&&!row.closed&&['task','decision','commercial'].includes(row.kind))lines.push('期限未约定');
 return lines.map(line=>'<small>'+h(line)+'</small>').join('');
}
function mwTable(rows,{global=false,compact=false,label='项目事项明细'}={}){
 return `<div class="table-wrap mw-table-wrap"><table class="mw-table ${compact?'mw-table-compact':''}" aria-label="${h(label)}"><thead><tr><th scope="col">事项${global?'与项目':''}</th><th scope="col">当前状态${compact?'':'与重点'}</th>${compact?'':'<th scope="col">安排与关联</th><th scope="col">依据</th>'}<th scope="col">继续处理</th></tr></thead><tbody>${rows.map(row=>`<tr data-mw-record="${h(mwId(row))}"><td><div class="mw-kind">${h(mwKinds[row.kind]||row.kind||'记录')}${mwPeriod(row)==='legacy'?'<span>往期</span>':''}</div><b class="mw-row-title">${h(mwTitle(row))}</b>${global?`<button class="linked mw-project-link" data-mw-project="${h(row.project_id)}">${h(row.project_name||'查看所属项目')}</button>`:''}</td><td>${mwBadge(mwStatus(row),mwTone(row))}${row.lifecycle?.snoozed_until?'<small class="mw-snoozed-until">稍后至 '+h(mwShortDate(row.lifecycle.snoozed_until))+'</small>':['changed','expired'].includes(row.lifecycle?.state)?'<small class="mw-snoozed-until">'+h(row.lifecycle.reason)+'</small>':''}${!compact&&row.handling_reason?'<p class="mw-row-note">'+h(row.handling_reason)+'</p>':''}</td>${compact?'':`<td><span>${h(row.owner||'负责人未约定')}</span>${mwSchedule(row)}${mwRelations(row)?'<small>'+h(mwRelations(row))+'</small>':''}</td><td>${mwEvidence(row)}</td>`}<td><div class="mw-row-actions">${mwActions(row,compact)}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function mwEmpty(title,detail){return `<div class="mw-empty"><b>${h(title)}</b><p>${h(detail)}</p></div>`;}
function mwQueueTabs(filter,mine,reviews,data){const mineCount=Number.isFinite(data?.counts?.attention)?data.counts.attention:mine.length,reviewCount=Number.isFinite(data?.counts?.assistant_reviews)?data.counts.assistant_reviews:reviews.length;return `<div class="mw-tabs" role="tablist" aria-label="待处理类型"><button id="mw-tab-mine" type="button" role="tab" aria-controls="mw-queue-panel" aria-selected="${filter.tab!=='assistant'}" tabindex="${filter.tab!=='assistant'?'0':'-1'}" class="${filter.tab!=='assistant'?'is-active':''}" data-mw-tab="mine">待我处理 <span>${mineCount}</span></button><button id="mw-tab-assistant" type="button" role="tab" aria-controls="mw-queue-panel" aria-selected="${filter.tab==='assistant'}" tabindex="${filter.tab==='assistant'?'0':'-1'}" class="${filter.tab==='assistant'?'is-active':''}" data-mw-tab="assistant">助手待核对 <span>${reviewCount}</span></button></div>`;}
function mwReviewList(rows){return `<ul class="mw-review-list">${rows.map(row=>`<li><div class="mw-review-copy"><div class="mw-kind">${h(row.project_name||'所属项目待核对')} · ${h(mwProfileName(row))}</div><b>${h(mwTitle(row))}</b><p>${h(row.summary||'助手整理的修改候选，请回原会话核对内容与依据。')}</p><div class="mw-review-meta">${mwBadge(row.stale?'记录已变化，不能保存旧候选':'候选未应用',row.stale?'pending':'neutral')}${row.created_at?'<time datetime="'+h(row.created_at)+'" title="'+h(row.created_at)+'">'+h(mwShortDate(row.created_at))+'</time>':''}</div>${row.reviewable===false||row.can_resume===false?'<small class="mw-muted">'+h(row.unavailable_reason||row.reason||'当前无法直接应用，请回原会话重新核对。')+'</small>':''}</div><button type="button" class="outline-button" ${row.can_resume===false?'disabled':''} data-mw-review="${h(row.candidate_id)}" data-mw-session="${h(row.session_id||'')}">${row.can_resume===false?'暂不可打开':row.reviewable===false||row.stale?'查看原会话':'核对候选'} <span aria-hidden="true">↗</span></button></li>`).join('')}</ul>`;}
function mwQueueContent(data,filter,limit=0){
 const mine=mwCurrentRows(data,filter.project).filter(mwAttention),now=mine.filter(row=>!row.lifecycle?.snoozed),later=mine.filter(row=>row.lifecycle?.snoozed),reviews=mwReviewRows(data,filter.project),assistant=filter.tab==='assistant',showLater=filter.handling==='later',all=assistant?reviews:showLater?later:now,shown=limit?all.slice(0,limit):all;
 const nowCount=data?.counts?.attention??now.length,laterCount=data?.counts?.snoozed??later.length,total=assistant?(data?.counts?.assistant_reviews??all.length):showLater?laterCount:nowCount,pagination=data?.assistant_review_pagination;
 const handling=assistant?'':`<div class="mw-handling" role="group" aria-label="待办处理时间"><button type="button" class="${!showLater?'is-active':''}" aria-pressed="${!showLater}" data-mw-handling="now">现在处理 <span>${nowCount}</span></button><button type="button" class="${showLater?'is-active':''}" aria-pressed="${showLater}" data-mw-handling="later">稍后处理 <span>${laterCount}</span></button></div>`;
 const notice=assistant?'这些是助手准备的候选，尚未成为项目正式记录。核对后在所属项目的原会话处理。':showLater?'24小时后或原事项变化时会重新列入现在处理；稍后安排不改变项目风险和业务状态。':'来自已保存的原事项；往期未结事项保留标记，已收尾或暂停项目不自动催办。';
 return `${mwQueueTabs(filter,now,reviews,data)}<div id="mw-queue-panel" role="tabpanel" aria-labelledby="${assistant?'mw-tab-assistant':'mw-tab-mine'}">${handling}<p class="mw-section-note">${notice}</p>${shown.length?(assistant?mwReviewList(shown):mwTable(shown,{global:view!=='project_inbox',compact:!!limit,label:showLater?'稍后处理事项':'待我处理事项'})):mwEmpty(assistant?'没有待核对的助手候选':showLater?'没有暂缓的事项':'当前没有需要你处理的事项',assistant?'助手准备新候选后会在这里集中显示。':showLater?'需要现在继续的事项可以在“现在处理”查看。':'这不代表项目已经验收完成；仍以本期约定与实际依据为准。')}</div>${limit&&total>shown.length?`<button class="linked mw-view-all" data-mw-view="inbox" data-mw-open-tab="${assistant?'assistant':'mine'}" data-mw-open-handling="${showLater?'later':'now'}">查看全部 ${total} 项 <span aria-hidden="true">→</span></button>`:''}${!limit&&assistant&&pagination?.next_offset!=null?`<div class="mw-pagination"><span>已显示 ${all.length} / ${total} 项</span><button class="outline-button" data-mw-more-reviews ${mwEntry()?.paging?'disabled':''}>${mwEntry()?.paging?'正在读取…':'加载更多候选'}</button></div>`:''}`;
}
async function mwUpdateAttention(row,action){
 if(mwAttentionBusy)return;
 const current=mwEntry()?.data,project=mwArray(current?.projects).find(project=>(project.id||project.project_id)===row.project_id);
 if(!project||!Number.isSafeInteger(project.revision)||!row.fact_signature)return notify('事项版本尚未读全，请重新读取后再安排。',true);
 if(action==='snooze'&&!row.lifecycle?.can_snooze||action==='resume'&&!row.lifecycle?.can_resume)return notify('这项提醒已有变化，请重新读取后核对。',true);
 mwAttentionBusy=mwId(row);mwPaintData();
 try{
  await nativeApi('/api/attention-lifecycle',{project_id:row.project_id,kind:row.kind,record_id:row.record_id,revision:project.revision,fact_signature:row.fact_signature,action});
  if(mwDisposed)return;
  mwCache.clear();mwAttentionBusy='';mwPaintData();await mwEnsureData(true);if(mwDisposed)return;mwDispatch('fde-attention-changed',{mode:wsMode,project_id:row.project_id});
  notify(action==='snooze'?'已放到稍后处理；24小时后或事项变化时会重新出现。':'已恢复到现在处理。');
 }catch(error){if(mwDisposed)return;notify('提醒安排未保存：'+error.message+'；请重新读取后重试。',true);void mwEnsureData(true);}
 finally{mwAttentionBusy='';if(!mwDisposed)mwPaintData();}
}
function mwChecklists(data){return mwArray(data?.checklists);}
function mwChecklist(data,{compact=false}={}){
 const list=mwChecklists(data).find(c=>c.project_id===projectId());if(!list)return '';
 const entries=mwArray(list.items||list.checklist),pending=entries.filter(c=>c.status!=='已登记'),registered=entries.filter(c=>c.status==='已登记'),goal=list.goal||list.summary?.goal||'',target=list.target||list.endpoint||list.summary?.endpoint||'待明确',status=list.status||list.summary?.status||'',active=list.active??list.summary?.active??!['本期完成','已结束','暂停'].includes(status);
 const foldKey='matters-checklist-open:'+view+':'+projectId(),registeredKey=foldKey+':registered',open=wsRead(foldKey,false)===true;
 const rows=values=>`<ul class="mw-check-list">${values.map(c=>`<li><span class="mw-check-mark ${c.status==='已登记'?'is-registered':''}" aria-hidden="true">${c.status==='已登记'?'✓':'○'}</span><div><b>${h(c.title||c.name)}</b><p>${h(c.detail||'请核对已有记录与本期约定。')}</p>${mwArray(c.item_ids).length?'<small>已关联 '+c.item_ids.length+' 项原记录</small>':''}</div>${c.status!=='已登记'&&active?`<button class="linked" data-mw-check="${h(c.id)}">${mwArray(c.item_ids).length?'查看原事项':'请助手核对'} <span aria-hidden="true">→</span></button>`:mwBadge(c.status||'待核对',c.status==='已登记'?'done':'neutral')}</li>`).join('')}</ul>`;
 return `<section class="mw-checklist mw-checklist-fold" aria-label="本期目标核对清单"><div class="mw-checklist-heading"><details class="mw-check-details" data-mw-fold-key="${h(foldKey)}" ${open?'open':''}><summary><span class="mw-check-summary-title">${active?'按本期目标核对':'本期约定与留存事项'}<small>${h(target)}</small></span><span class="mw-check-summary-count">${pending.length?pending.length+' 项待核对':'各项已有登记'}</span><span class="mw-fold-show">展开</span><span class="mw-fold-hide">收起</span></summary><div class="mw-checklist-body">${goal?'<p class="mw-check-goal">'+h(goal)+'</p>':''}${!active?`<p class="mw-section-note">本期已登记为${h(status)}，这里保留已有记录与待核实信息；需要继续时，由你决定下一步。</p>`:''}${rows(pending)}${registered.length?`<details class="mw-registered" data-mw-fold-key="${h(registeredKey)}" ${wsRead(registeredKey,false)===true?'open':''}><summary>查看 ${registered.length} 项已登记内容</summary>${rows(registered)}</details>`:''}<p class="mw-footnote">只按本期约定列项；“已登记”表示有记录，成果是否达标仍需本人核对。</p></div></details>${compact?'<button class="linked mw-check-link" data-mw-view="matters">完整事项 →</button>':''}</div></section>`;
}
function mwInbox(){
 const entry=mwEntry(),data=entry?.data,filter=mwFilter();
 if(view==='project_inbox')return `<section class="mw-workspace mw-inbox" aria-label="本项目待办与草稿">
  <header class="mw-page-heading"><div><p class="mw-eyebrow">${h(state.active_project?.name)}</p><h1>待办与草稿</h1></div>
   <div class="mw-heading-actions"><button class="linked" data-mw-project="${h(projectId())}">返回项目概况</button>
    <button class="outline-button" data-mw-refresh>重新读取</button></div></header>
  ${mwDataNote(entry)}${data?mwQueueContent(data,{...filter,project:projectId()}):''}</section>`;
 return `<section class="mw-workspace mw-inbox" aria-label="集中待处理"><header class="mw-page-heading"><div><p class="mw-eyebrow">${wsMode==='demo'?'演示空间':'个人空间'} / 集中办理</p><h1>先把需要你把关的事办完</h1><p>查看原事项、核对助手候选，都回到它所属的项目继续。</p></div><button class="outline-button" data-mw-refresh>重新读取</button></header><div class="mw-inbox-toolbar"><label>项目范围<select data-mw-filter="project" aria-label="待处理项目范围"><option value="">全部项目</option>${mwProjects(data).map(p=>`<option value="${h(p.id)}" ${filter.project===p.id?'selected':''}>${h(p.name)}</option>`).join('')}</select></label><span class="mw-muted">筛选只影响此列表，办理时会定位到所属项目。</span></div>${mwDataNote(entry)}${data?mwQueueContent(data,filter):''}<footer class="mw-coverage">${h(mwCoverage(data))}</footer></section>`;
}
function mwMatters(){
 const entry=mwEntry(),data=entry?.data,filter=mwFilter(),all=mwCurrentRows(data),kinds=[...new Set(all.map(r=>r.kind))],statuses=[...new Set(all.map(mwStatus))];
 const rows=all.filter(row=>(!filter.query||[mwTitle(row),row.owner,row.handling_reason,mwStatus(row),row.due,row.follow_up_on,row.planned_start,row.planned_finish,row.completed_on,...mwArray(row.evidence_refs).map(ref=>ref.display)].join(' ').toLowerCase().includes(filter.query.toLowerCase()))&&(filter.kind==='all'||row.kind===filter.kind)&&(filter.status==='all'||filter.status==='open'&&!row.closed||filter.status==='closed'&&row.closed||mwStatus(row)===filter.status)&&(filter.period==='all'||filter.period==='current'&&mwPeriod(row)==='current'||filter.period==='legacy'&&mwPeriod(row)==='legacy'&&!row.closed));
 const filtered=!!filter.query||filter.kind!=='all'||filter.status!=='all',periods=[['current','本期事项',all.filter(r=>mwPeriod(r)==='current').length],['legacy','往期未结',all.filter(r=>mwPeriod(r)==='legacy'&&!r.closed).length],['all','全部记录',all.length]];
 return `<section class="mw-workspace mw-matters" aria-label="项目完整事项"><header class="mw-page-heading"><div><p class="mw-eyebrow">${h(state.active_project?.name||'当前项目')} / 完整事项</p><h1>完整事项</h1><p>查当前状态，沿原事项继续。</p></div><div class="mw-heading-actions"><button class="outline-button" data-mw-project="${h(projectId())}">项目概况</button><button class="outline-button" data-mw-refresh>重新读取</button></div></header>${fmTraceArchive()}${mwDataNote(entry)}${data?`${mwChecklist(data)}<section class="mw-records" aria-label="全部项目记录"><div class="mw-periods" aria-label="事项时间范围">${periods.map(([key,label,count])=>`<button type="button" class="${filter.period===key?'is-active':''}" aria-pressed="${filter.period===key}" data-mw-period="${key}">${label} <span>${count}</span></button>`).join('')}</div><div class="mw-filters"><input type="search" value="${h(filter.query)}" placeholder="搜索事项、负责人或当前状态" aria-label="搜索项目事项" data-mw-search><label>事项类别<select aria-label="事项类别" data-mw-filter="kind"><option value="all">全部类别</option>${kinds.map(k=>`<option value="${h(k)}" ${filter.kind===k?'selected':''}>${h(mwKinds[k]||k)}</option>`).join('')}</select></label><label>状态<select aria-label="事项状态" data-mw-filter="status"><option value="all">全部状态</option><option value="open" ${filter.status==='open'?'selected':''}>未结束</option><option value="closed" ${filter.status==='closed'?'selected':''}>已结束 / 已撤回</option>${statuses.map(s=>`<option value="${h(s)}" ${filter.status===s?'selected':''}>${h(s)}</option>`).join('')}</select></label></div><div class="mw-result-count" role="status"><span>显示 ${rows.length} 项${filter.period==='legacy'?'往期未结事项':filter.period==='all'?'全部记录':'本期事项'}</span>${filtered?'<button class="linked" data-mw-clear>清除搜索与筛选</button>':'<span>助手候选在“待我处理”单独核对</span>'}</div>${rows.length?mwTable(rows):mwEmpty(all.length?'没有匹配的事项':'还没有保存的项目事项',all.length?'可切换时间范围、类别或状态继续查找。':'可以回到项目对话描述本次进展，或从原办理入口登记。')}</section>`:''}<footer class="mw-coverage">${h(mwCoverage(data))}</footer></section>`;
}
async function mwEnsureData(force=false){
 if(mwDisposed||!['home','overview','inbox','project_inbox','matters'].includes(view)||dwLayout!=='full'&&view!=='overview')return;
 const scope=mwReadScope(),key=mwKey(scope),stamp=mwStamp(scope),old=mwCache.get(key);
 if(!force&&old?.stamp===stamp&&(old.loading||Date.now()-old.at<20000))return;
 const entry={...(old?.stamp===stamp?old:{}),loading:true,error:'',stamp,at:Date.now()};mwCache.set(key,entry);
 try{
  const data=await nativeApi('/api/matters'+(scope?'?project_id='+encodeURIComponent(scope):''));
  if(mwDisposed||mwCache.get(key)!==entry)return;
  if(entry.stamp!==mwStamp(scope)||!mwMatches(data,scope)){
   mwCache.delete(key);void pcCheck();return;
  }
  entry.data=data;entry.loading=false;entry.at=Date.now();
 }
 catch(error){if(mwDisposed||mwCache.get(key)!==entry)return;entry.error=error.message||'读取失败';entry.loading=false;}
 if(!mwDisposed&&mwKey()===key&&['home','overview','inbox','project_inbox','matters'].includes(view))mwPaintData();
}
function mwChrome(){
 if(view!=='matters'||dwLayout!=='full')ftPick={};
 const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');if(!main||!frame)return;
 mwRememberFolds();
 for(const old of main.querySelectorAll('.mw-home-queue,.mw-project-entry'))old.remove();
 frame.classList.toggle('mw-custom-view',['inbox','project_inbox','matters'].includes(view)&&dwLayout==='full');
 const nav=frame.querySelector('.sidebar .nav');if(nav&&dwLayout==='full'){
  const add=(key,label,group)=>{let b=nav.querySelector('[data-mw-view="'+key+'"]');if(!b){b=document.createElement('button');b.type='button';b.dataset.mwView=key;b.textContent=label;}b.classList.toggle('active',view===key);if(view===key)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');group?.append(b);return b;};
  const global=nav.querySelector('.od-nav-global')||nav,local=nav.querySelector('.od-nav-project')||nav;
  const inbox=add('inbox','待我处理',global),home=global.querySelector('[data-view="home"]');if(home)home.after(inbox);
  const matters=add('matters','完整事项',local),overview=local.querySelector('[data-view="overview"]');if(overview)overview.after(matters);matters.hidden=isGlobal();
 }
 if(dwLayout!=='full')return;
 const entry=mwEntry(),data=entry?.data;
 if(view==='home'&&projects().length){
  const target=main.querySelector('.ob-portfolio'),section=document.createElement('section');section.className='mw-home-queue';section.setAttribute('aria-label','工作总览待处理');
  section.innerHTML=`<header class="mw-section-heading"><div><h2>待你把关</h2><p>处理具体事项，或核对助手准备的修改。</p></div><button class="linked" data-mw-view="inbox">集中办理 <span aria-hidden="true">→</span></button></header>${mwDataNote(entry)}${data?mwQueueContent(data,mwFilter(),4):''}`;
  if(target)target.querySelector(':scope > .ob-heading')?.after(section);else main.querySelector(':scope > .header')?.after(section);
 }
 if(view==='overview'&&projectId()){
  const section=document.createElement('section');section.className='mw-project-entry';section.setAttribute('aria-label','本期事项入口');
  section.innerHTML=data?mwChecklist(data,{compact:true}):`<header class="mw-section-heading"><div><h2>完整事项与本期缺项</h2><p>按本期约定核对，沿原事项继续。</p></div><button class="linked" data-mw-view="matters">查看完整事项 →</button></header>${mwDataNote(entry)}`;
  const target=main.querySelector('.ob-project-overview');if(target)target.querySelector('.ob-project-grid')?.after(section);else main.querySelector(':scope > .header')?.after(section);
 }
 mwPaintEvidence();
}
function mwRememberFolds(){for(const node of document.querySelectorAll('details[data-mw-fold-key]'))wsWrite(node.dataset.mwFoldKey,node.open);}
function mwPaintData(){
 if(view==='overview')fmRefresh();
 const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');if(!main||!frame||dwLayout!=='full')return;
 mwRememberFolds();
 const own=main.querySelector('.mw-workspace'),active=frame.getRootNode()?.activeElement;
 const focus=active&&own?.contains(active)?{selector:active.hasAttribute('data-mw-search')?'[data-mw-search]':active.hasAttribute('data-mw-filter')?'[data-mw-filter="'+active.dataset.mwFilter+'"]':active.hasAttribute('data-mw-tab')?'[data-mw-tab="'+active.dataset.mwTab+'"]':'',start:active.selectionStart,end:active.selectionEnd}:null;
 if(own&&['inbox','project_inbox','matters'].includes(view)){const host=document.createElement('div');host.innerHTML=view==='matters'?mwMatters():mwInbox();own.replaceWith(host.firstElementChild);}
 mwChrome();
 if(focus?.selector){const next=main.querySelector(focus.selector);next?.focus({preventScroll:true});if(focus.start!=null)next?.setSelectionRange?.(focus.start,focus.end);}
}
render=function(){mwRememberFolds();mwOriginalRender();mwChrome();void mwEnsureData();};
async function mwNavigate(target,id=''){
 if(busy||dwNoteBusy)return notify('正在保存本次办理，保存后可继续切换。',true);
 if(target==='matters'&&!id)id=projectId();
 if(target==='matters'&&!id)return notify('请先选择一个项目，再查看完整事项。',true);
 const frame=document.getElementById('main')?.closest('.fde-web-document'),previousView=view,previousState=state;
 busy=true;if(frame){frame.inert=true;frame.setAttribute('aria-busy','true');}
 try{
  dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();
  dwLayout='full';wsWrite('layout','full');obEnabled=true;wsWrite('operations-brief',true);view=target;
  if(id&&['matters','project_inbox','overview'].includes(target))mwCache.delete(mwKey(id));
  if(id&&(id!==projectId()||target==='overview')){await loadProject(id);if(projectId()!==id)throw new Error('所属项目尚未读取完成，请重试。');}else render();
  window.scrollTo(0,0);
 }catch(error){state=previousState;view=previousView;render();throw error;}
 finally{busy=false;if(frame){frame.inert=false;frame.removeAttribute('aria-busy');}}
}
async function mwMoreReviews(){
 const scope=mwReadScope(),key=mwKey(scope),entry=mwCache.get(key),offset=entry?.data?.assistant_review_pagination?.next_offset;
 if(!entry||entry.paging||offset==null)return;entry.paging=true;mwPaintData();
 try{const params=new URLSearchParams({offset:String(offset),limit:'100'});if(scope)params.set('project_id',scope);const data=await nativeApi('/api/matters?'+params.toString());if(mwDisposed||mwCache.get(key)!==entry)return;const known=new Set(mwReviewRows(entry.data).map(r=>r.session_id+':'+r.candidate_id));entry.data={...data,assistant_reviews:[...mwReviewRows(entry.data),...mwReviewRows(data).filter(r=>!known.has(r.session_id+':'+r.candidate_id))]};entry.error='';}
 catch(error){if(!mwDisposed&&mwCache.get(key)===entry)entry.error=error.message||'更多候选读取失败';}
 finally{entry.paging=false;if(!mwDisposed&&mwKey()===key)mwPaintData();}
}
function mwDispatch(type,detail){const frame=document.getElementById('main')?.closest('.fde-web-document');if(frame)frame.dispatchEvent(new frame.ownerDocument.defaultView.CustomEvent(type,{detail}));}
document.addEventListener('click',async event=>{
 const b=event.target.closest?.('button');if(!b||!Object.keys(b.dataset).some(key=>key.startsWith('mw')))return;
 event.preventDefault();event.stopImmediatePropagation();if(busy||dwNoteBusy)return;
 try{
  if(b.dataset.mwEvidence){const row=mwFindRow(b.dataset.mwEvidence);if(!row)return notify('原事项已变化，请重新读取后核对。',true);return await mwReadEvidence(row,Number(b.dataset.mwEvidenceIndex));}
  if(b.hasAttribute('data-mw-close-evidence')){mwEvidenceSequence++;mwEvidencePreview=null;mwPaintEvidence();return;}
  if(b.hasAttribute('data-mw-retry-evidence')){const row=mwFindRow(mwEvidencePreview?.record);if(row)return await mwReadEvidence(row,mwEvidencePreview.index);return;}
  if(b.dataset.mwView){const tab=b.dataset.mwOpenTab;await mwNavigate(b.dataset.mwView,b.dataset.mwProject||'');if(tab){mwSetFilter({tab,...b.dataset.mwOpenHandling?{handling:b.dataset.mwOpenHandling}:{}});mwPaintData();}return;}
  if(b.dataset.mwProject)return await mwNavigate('overview',b.dataset.mwProject);
  if(b.hasAttribute('data-mw-refresh')){const entry=mwEntry();if(entry)entry.at=0;void mwEnsureData(true);mwPaintData();return;}
  if(b.hasAttribute('data-mw-more-reviews'))return await mwMoreReviews();
  if(b.dataset.mwTab){mwSetFilter({tab:b.dataset.mwTab});mwPaintData();document.querySelector('[data-mw-tab="'+b.dataset.mwTab+'"]')?.focus();return;}
  if(b.dataset.mwHandling){mwSetFilter({handling:b.dataset.mwHandling});mwPaintData();document.querySelector('[data-mw-handling="'+b.dataset.mwHandling+'"]')?.focus();return;}
  if(b.dataset.mwAttention){const row=mwFindRow(b.dataset.mwAttention);if(!row)return notify('原事项已变化，请重新读取后核对。',true);return await mwUpdateAttention(row,b.dataset.mwAttentionAction);}
  if(b.dataset.mwPeriod){mwSetFilter({period:b.dataset.mwPeriod});mwPaintData();return;}
  if(b.hasAttribute('data-mw-clear')){mwSetFilter({query:'',kind:'all',status:'all'});mwPaintData();return;}
  if(b.dataset.mwContinue){const row=mwFindRow(b.dataset.mwContinue);if(!row)return notify('原事项已变化，请重新读取后核对。',true);dwPersistInlineDraft();wsSaveDraft();mwDispatch('fde-matter-continue',{...row,selected_action:mwArray(row.actions)[Number(b.dataset.mwAction||0)]||null});return;}
  if(b.dataset.mwReview){const row=mwReviewRows(mwEntry()?.data).find(r=>r.candidate_id===b.dataset.mwReview&&(r.session_id||'')===b.dataset.mwSession);if(!row)return notify('原候选已变化，请重新读取后核对。',true);if(row.can_resume===false)return;dwPersistInlineDraft();wsSaveDraft();mwDispatch('fde-review-candidate',row);return;}
  if(b.dataset.mwCheck){const list=mwChecklists(mwEntry()?.data).find(c=>c.project_id===projectId()),check=mwArray(list?.items||list?.checklist).find(c=>c.id===b.dataset.mwCheck);if(!check)return;const row=mwArray(check.item_ids).map(id=>mwFindRow(id)).find(Boolean);if(row)return mwDispatch('fde-matter-continue',row);mwDispatch('fde-matter-continue',{project_id:projectId(),project_name:state.active_project?.name,kind:'checklist',record_id:check.id,title:check.title,handling_reason:check.detail,goal:list.goal||list.summary?.goal});}
 }catch(error){notify(error.message,true);}
},true);
document.addEventListener('input',event=>{const input=event.target;if(!input.matches?.('[data-mw-search]'))return;mwSetFilter({query:input.value});mwPaintData();});
document.addEventListener('change',event=>{const input=event.target;if(!input.matches?.('[data-mw-filter]'))return;mwSetFilter({[input.dataset.mwFilter]:input.value});mwPaintData();void mwEnsureData();});
document.addEventListener('keydown',event=>{const tab=event.target.closest?.('[data-mw-tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'mine':event.key==='End'?'assistant':tab.dataset.mwTab==='mine'?'assistant':'mine';mwSetFilter({tab:next});mwPaintData();document.querySelector('[data-mw-tab="'+next+'"]')?.focus();});
document.addEventListener('toggle',event=>{const node=event.target;if(node.matches?.('details[data-mw-fold-key]'))wsWrite(node.dataset.mwFoldKey,node.open);},true);
document.addEventListener('fde-matters-refresh',()=>{mwCache.clear();mwPaintData();void mwEnsureData();});
document.addEventListener('fde-open-matter-view',async event=>{
 try{
  const d=event.detail||{},target=d.view==='matters'?'matters':d.project_id?'project_inbox':'inbox';
  if(busy||dwNoteBusy)return notify('正在保存本次办理，保存后可打开事项。',true);
  await mwNavigate(target,d.project_id||(target==='matters'?projectId():''));
  if(target!=='matters'&&target===view){
   mwSetFilter({project:d.project_id||'',tab:d.tab==='assistant'?'assistant':'mine',handling:d.handling==='later'?'later':'now'});
   mwPaintData();void mwEnsureData();
  }
 }catch(error){notify(error.message,true);}
});
document.addEventListener('fde-dispose',()=>{mwDisposed=true;mwEvidenceSequence++;mwEvidencePreview=null;mwCache.clear();});
