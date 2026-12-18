// Presentation and local navigation preferences only. Business facts stay on their original records.
const trOriginalRender=render;
let trDisposed=false,trObserver=null,trLastProject='';
const trDefaultFilter={query:'',project:'',owner:'',status:'全部',type:'all',date:'all',from:'',to:''};
function trFilter(){
 const saved=wsRead('tracking-filter',{}),filter={...trDefaultFilter,...(saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{})};
 for(const key of Object.keys(trDefaultFilter))if(typeof filter[key]!=='string')filter[key]=trDefaultFilter[key];
 if(!['全部',...statuses].includes(filter.status))filter.status='全部';
 if(!['all','today','week','overdue','undated','custom'].includes(filter.date))filter.date='all';
 if(!['all','task','milestone'].includes(filter.type))filter.type='all';
 if(filter.project&&!projects().some(project=>project.id===filter.project))filter.project='';
 const owners=new Set(projects().flatMap(project=>projectItems(project,'tasks').map(task=>task.owner||'__unknown__')));
 if(filter.owner&&!owners.has(filter.owner))filter.owner='';
 return filter;
}
function trPreference(){
 const saved=wsRead('tracking-projects',{}),known=new Set(projects().map(p=>p.id));
 const clean=value=>Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&known.has(id)))]:[];
 return {pinned:clean(saved?.pinned),recent:clean(saved?.recent).slice(0,8)};
}
function trProjectPinned(id){return trPreference().pinned.includes(id);}
function trPinButton(id){const pinned=trProjectPinned(id);return `<button type="button" class="tr-pin ${pinned?'is-pinned':''}" data-tr-pin="${h(id)}" aria-pressed="${pinned}" aria-label="${pinned?'取消置顶':'置顶'}${h(projects().find(p=>p.id===id)?.name||'项目')}" title="${pinned?'取消置顶':'置顶项目'}">${pinned?'★':'☆'}</button>`;}
function trVisitProject(){
 const id=!isGlobal()&&projectId();if(!id){trLastProject='';return;}
 if(id===trLastProject||!projects().some(p=>p.id===id))return;
 trLastProject=id;const prefs=trPreference();prefs.recent=[id,...prefs.recent.filter(value=>value!==id)].slice(0,8);wsWrite('tracking-projects',prefs);
}
function trReturnLinks(ids){return ids.map(id=>{const project=projects().find(p=>p.id===id);return project?`<button type="button" class="linked" data-open-project="${h(id)}">${h(project.name)} <span aria-hidden="true">↗</span></button>`:'';}).join('');}
function trPreferencesHtml(){
 if(!projects().length)return '';
 const prefs=trPreference();
 return `<section class="tr-return" aria-label="置顶与最近访问"><div><b>置顶项目</b>${prefs.pinned.length?trReturnLinks(prefs.pinned):'<span class="tr-muted">点击项目旁的 ☆ 置顶，仅影响当前空间的个人偏好。</span>'}</div><div><b>最近访问</b>${prefs.recent.length?trReturnLinks(prefs.recent.slice(0,5))+'<button type="button" class="linked tr-clear" data-tr-clear-recent>清空最近访问</button>':'<span class="tr-muted">进入项目后可从这里快速返回。</span>'}</div></section>`;
}
function trValidDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
 const time=new Date(value+'T00:00:00Z');return !Number.isNaN(time.getTime())&&time.toISOString().slice(0,10)===value?value:'';
}
function trToday(){const parts=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(part=>[part.type,part.value]));return parts.year+'-'+parts.month+'-'+parts.day;}
function trWeek(today){const date=new Date(today+'T00:00:00Z'),day=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-day);const from=date.toISOString().slice(0,10);date.setUTCDate(date.getUTCDate()+6);return {from,to:date.toISOString().slice(0,10)};}
function trTaskDate(task){return trValidDate(task.follow_up_on)||trValidDate(task.planned_finish)||trValidDate(task.planned_start);}
function trProjectActive(project){return !['暂停','本期完成','已结束'].includes(project.engagement_summary?.status||project.context?.engagement_status||'进行中');}
function trTaskOpen(task){return !['已完成','取消'].includes(task.status);}
function trDateMatches(task,filter,today){
 const date=trTaskDate(task);if(filter.date==='all')return true;if(filter.date==='undated')return !date;if(!date)return false;
 if(filter.date==='today')return date===today;
 if(filter.date==='week'){const range=trWeek(today);return date>=range.from&&date<=range.to;}
 if(filter.date==='overdue')return date<today&&trTaskOpen(task)&&trProjectActive(task.project);
 if(filter.date==='custom')return (!filter.from||date>=filter.from)&&(!filter.to||date<=filter.to);
 return true;
}
function trOptions(values,current,emptyLabel){return `<option value="">${h(emptyLabel)}</option>`+values.map(([value,label])=>`<option value="${h(value)}" ${current===value?'selected':''}>${h(label)}</option>`).join('');}
function trTaskRows(items){
 return items.length?odTable(['行动与项目','负责人','明确日期 / 业务节点','当前状态','继续处理'],items.map(task=>{
  const date=trTaskDate(task),dateLabel=trValidDate(task.follow_up_on)?'跟进':trValidDate(task.planned_finish)?'计划结束':trValidDate(task.planned_start)?'计划开始':'',overdue=date&&date<trToday()&&trTaskOpen(task)&&trProjectActive(task.project);
  return `<tr data-tr-task="${h(task.id)}" data-tr-project="${h(task.project.id)}"><td><b>${h(task.title)}</b><button class="project-inline" data-open-project="${h(task.project.id)}">${h(task.project.name)}</button>${task.milestone?'<small class="tr-node-label">关键节点</small>':''}${task.note?`<details class="tr-task-detail"><summary>进展与依据</summary><p>${h(task.note)}</p>${task.evidence?'<p>'+h(task.evidence)+'</p>':''}</details>`:''}</td><td>${h(task.owner||'负责人待明确')}</td><td>${date?`<time datetime="${h(date)}" class="${overdue?'tr-overdue':''}">${h(date)}</time><small>${dateLabel}${overdue?' · 已过约定日期':''}</small>`:'<span class="tr-muted">未约定日期</span>'}${task.due?'<small>业务节点 · '+h(task.due)+'</small>':''}${!trProjectActive(task.project)?'<small>项目已暂停或收尾，仅留存查看</small>':''}</td><td>${tag(task.status||'待处理',odTone(task.status||''))}</td><td><button type="button" class="linked" data-project-task="${h(task.project.id)}" data-task-id="${h(task.id)}">记录进展 →</button></td></tr>`;
 }).join(''),'跨项目行动明细'):empty('没有匹配的行动；可调整筛选或清除筛选。');
}
function trActionSummary(rows){
 const today=trToday(),groups=[['待处理',rows.filter(t=>t.status==='待处理').length,'attention'],['进行中',rows.filter(t=>t.status==='进行中').length,'active'],['等待',rows.filter(t=>['等待他人','等待实现'].includes(t.status)).length,'waiting'],['已完成',rows.filter(t=>t.status==='已完成').length,'done'],['其他',rows.filter(t=>!['待处理','进行中','等待他人','等待实现','已完成'].includes(t.status)).length,'neutral']];
 const overdue=rows.filter(t=>trTaskDate(t)&&trTaskDate(t)<today&&trTaskOpen(t)&&trProjectActive(t.project)).length;
 return `<section class="tr-summary" aria-label="筛选行动状态图"><div class="tr-summary-heading"><div><b>行动状态一览</b><p>当前筛选范围 · ${rows.length} 项原行动</p></div><span class="tr-summary-overdue">${overdue?'<b>'+overdue+'</b> 项已过约定日期':'当前筛选无已过约定日期的行动'}</span></div><div class="tr-summary-bar" role="img" aria-label="${h(groups.map(([name,count])=>name+' '+count+' 项').join('；'))}">${rows.length?groups.filter(([,count])=>count).map(([name,count,tone])=>`<span class="tr-state-${tone}" style="flex:${count}" title="${h(name+' '+count+' 项')}"></span>`).join(''):'<span class="tr-state-neutral" style="flex:1"></span>'}</div><div class="tr-summary-legend">${groups.filter(([name,count])=>name!=='其他'||count).map(([name,count,tone])=>`<span><i class="tr-state-${tone}" aria-hidden="true"></i>${h(name)}<b>${count}</b></span>`).join('')}</div></section>`;
}
allActions=function(){
 const filter=trFilter(),all=projects().flatMap(project=>projectItems(project,'tasks').map(task=>({...task,project}))),today=trToday(),query=String(filter.query||'').trim().toLowerCase();
 const dateError=filter.date==='custom'&&((filter.from&&!trValidDate(filter.from))||(filter.to&&!trValidDate(filter.to))||(filter.from&&filter.to&&filter.from>filter.to));
 const rows=dateError?[]:all.filter(task=>(!filter.project||task.project.id===filter.project)&&(!filter.owner||(filter.owner==='__unknown__'?!task.owner:task.owner===filter.owner))&&(filter.status==='全部'||task.status===filter.status)&&(filter.type==='all'||(filter.type==='milestone'?task.milestone:!task.milestone))&&(!query||[task.title,task.owner,task.project.name,task.due,task.note].join(' ').toLowerCase().includes(query))&&trDateMatches(task,filter,today));
 const owners=[...new Set(all.map(task=>task.owner).filter(Boolean))].sort().map(owner=>[owner,owner]);if(all.some(task=>!task.owner))owners.push(['__unknown__','负责人待明确']);
 return `<section class="card tr-actions" aria-label="跨项目跟进筛选">${cardHead('所有项目的行动','同一份原行动，按需要筛选并继续')}<div class="pad"><div class="tr-filter-grid"><label class="tr-search">搜索<input type="search" aria-label="搜索跨项目行动" placeholder="行动、项目、负责人或业务节点" data-tr-field="query" value="${h(filter.query)}"></label><label>项目<select aria-label="跟进项目" data-tr-field="project">${trOptions(projects().map(project=>[project.id,project.name]),filter.project,'全部项目')}</select></label><label>负责人<select aria-label="跟进负责人" data-tr-field="owner">${trOptions(owners,filter.owner,'全部负责人')}</select></label><label>状态<select id="task-filter" aria-label="查看行动状态" data-tr-field="status">${['全部',...statuses].map(value=>`<option ${filter.status===value?'selected':''}>${h(value)}</option>`).join('')}</select></label><label>事项类型<select aria-label="跟进事项类型" data-tr-field="type">${[['all','全部行动'],['task','普通行动'],['milestone','关键节点']].map(([key,label])=>`<option value="${key}" ${filter.type===key?'selected':''}>${label}</option>`).join('')}</select></label><label>明确日期<select aria-label="跟进日期范围" data-tr-field="date">${[['all','全部日期'],['today','今天'],['week','本周'],['overdue','已过约定日期'],['undated','未约定日期'],['custom','自定义日期']].map(([key,label])=>`<option value="${key}" ${filter.date===key?'selected':''}>${label}</option>`).join('')}</select></label>${filter.date==='custom'?`<label>从<input type="date" aria-label="跟进开始日期" data-tr-field="from" value="${h(filter.from)}"></label><label>至<input type="date" aria-label="跟进结束日期" data-tr-field="to" value="${h(filter.to)}"></label>`:''}</div>${dateError?'<p class="tr-error" role="alert">请核对日期范围，开始日期不能晚于结束日期。</p>':''}<div class="tr-results" role="status"><span>匹配 <b>${rows.length}</b> / ${all.length} 项行动 · 当前空间 ${projects().length} 个未归档项目</span><button type="button" class="linked" data-tr-clear-filter>清除筛选</button><button class="outline-button" data-new-task>＋ 新建行动</button></div><p class="tr-coverage">按北京时间（${today}）查看明确日期；保留原业务节点文字，不从文字推断逾期。已暂停或收尾项目不进入逾期筛选；本页不改变提醒或业务状态。</p>${trActionSummary(rows)}${trTaskRows(rows)}</div></section>`;
};
function trArrangeHome(){
 if(trDisposed||view!=='home'||dwLayout!=='full')return;
 const root=document.querySelector('.ob-portfolio'),anchor=root?.querySelector(':scope > .ob-portfolio-visual')||root?.querySelector(':scope > .ob-totals'),queue=root?.querySelector(':scope > .mw-home-queue');
 if(anchor&&queue&&anchor.nextElementSibling!==queue)anchor.after(queue);
}
function trChrome(){
 if(trDisposed)return;trVisitProject();trArrangeHome();
 const main=document.getElementById('main');if(!main)return;
 if(obEnabled&&dwLayout==='full'&&['home','all_projects'].includes(view)){
  const root=main.querySelector('.ob-overview');if(root&&!root.querySelector(':scope > .tr-return')){
   const html=trPreferencesHtml(),anchor=root.querySelector('.ob-visible-projects,.ob-directory-toolbar');if(html&&anchor)anchor.insertAdjacentHTML('beforebegin',html);
  }
 }
 if(!trObserver){const Observer=main.ownerDocument?.defaultView?.MutationObserver;if(Observer){trObserver=new Observer(trArrangeHome);trObserver.observe(main,{childList:true,subtree:true});}}
}
render=function(){trOriginalRender();trChrome();};
function trUpdateFilter(node){
 const field=node.dataset.trField;if(!Object.hasOwn(trDefaultFilter,field))return;
 const filter=trFilter();filter[field]=node.value;wsWrite('tracking-filter',filter);if(field==='status')taskFilter=node.value;
 const start=node.selectionStart;render();const next=document.querySelector('[data-tr-field="'+field+'"]');next?.focus({preventScroll:true});if(start!=null)next?.setSelectionRange?.(start,start);
}
document.addEventListener('input',event=>{if(!event.target.matches?.('[data-tr-field=query]'))return;event.stopImmediatePropagation();trUpdateFilter(event.target);},true);
document.addEventListener('change',event=>{if(!event.target.matches?.('[data-tr-field]:not([data-tr-field=query])'))return;event.stopImmediatePropagation();trUpdateFilter(event.target);},true);
document.addEventListener('click',event=>{
 const node=event.target.closest?.('[data-tr-pin],[data-tr-clear-recent],[data-tr-clear-filter]');if(!node||trDisposed)return;event.preventDefault();event.stopImmediatePropagation();
 if(node.hasAttribute('data-tr-clear-filter')){wsWrite('tracking-filter',trDefaultFilter);taskFilter='全部';render();return;}
 const prefs=trPreference();
 if(node.hasAttribute('data-tr-clear-recent'))prefs.recent=[];
 else{const id=node.dataset.trPin;if(!projects().some(project=>project.id===id))return;prefs.pinned=prefs.pinned.includes(id)?prefs.pinned.filter(value=>value!==id):[...prefs.pinned,id];}
 if(!wsWrite('tracking-projects',prefs))return notify('本机偏好未能保存，请核对浏览器存储设置。',true);render();
},true);
document.addEventListener('fde-dispose',()=>{trDisposed=true;trObserver?.disconnect();trObserver=null;});
