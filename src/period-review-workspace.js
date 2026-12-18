// Period facts reuse the existing review route. Saving is explicitly bound to one selected project.
const pvOriginalRender=render,pvCache=new Map();let pvDisposed=false,pvPreview=null,pvReceipt=null;
const pvDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
function pvRange(preset='week'){
 const day=pvDay(),at=Date.parse(day+'T00:00:00Z'),monday=at-((new Date(at).getUTCDay()+6)%7)*86400000;
 if(preset==='lastweek')return {start_date:new Date(monday-7*86400000).toISOString().slice(0,10),end_date:new Date(monday-86400000).toISOString().slice(0,10)};
 if(preset==='month')return {start_date:day.slice(0,7)+'-01',end_date:day};
 return {start_date:new Date(monday).toISOString().slice(0,10),end_date:day};
}
function pvFilter(){const saved=wsRead('period-review-filter',{}),preset=saved.preset||'week';return ['week','lastweek','month'].includes(preset)?{...saved,...pvRange(preset),preset,project_id:saved.project_id||''}:{...pvRange(),...saved,preset:'custom',project_id:saved.project_id||''};}
function pvArgs(){const value=pvFilter();return {start_date:value.start_date,end_date:value.end_date,...value.project_id?{project_id:value.project_id}:{}};}
function pvKey(){return wsMode+':'+JSON.stringify(pvArgs());}
function pvStamp(){return pvDay()+':'+JSON.stringify(projects().map(p=>[p.id,p.revision]));}
function pvEntry(){return pvCache.get(pvKey());}
function pvDraftKey(preview=pvPreview){return preview?'period-report:'+preview.project_id+':'+preview.start_date+':'+preview.end_date:'';}
function pvSetFilter(change){pvPreview=null;pvReceipt=null;wsWrite('period-review-filter',{...pvFilter(),...change});render();}
function pvTime(value){if(!value)return '时间未知';const at=new Date(value);return Number.isNaN(at.getTime())?'时间未知':new Date(at.getTime()+8*3600000).toISOString().replace('T',' ').slice(0,16);}
function pvEvents(rows){return rows.length?`<div class="table-wrap"><table class="pv-events" aria-label="周期登记事件"><thead><tr><th>上海登记时间</th><th>动作与对象</th><th>项目 / 版本</th><th>查看依据</th></tr></thead><tbody>${rows.map(row=>`<tr><td><time>${h(pvTime(row.registered_at))}</time></td><td><b>${h(row.label)}</b><p>${h(row.title)}${row.status?' · '+h(row.status):''}</p></td><td>${h(row.project_name)}<small>版本批次 ${h(row.revision)}</small></td><td><button class="linked" data-open-project="${h(row.project_id)}" data-target-view="activity">原项目记录 →</button><small>${h(row.record_id)}</small></td></tr>`).join('')}</tbody></table></div>`:'<div class="pv-empty"><b>本区间没有登记事件</b><p>可调整日期或项目；没有登记不等于没有实际推进。</p></div>';}
function pvOpenItems(rows){return rows.length?`<ul class="pv-open-list">${rows.map(row=>`<li><div><b>${h(row.title||row.name||row.project_name)}</b><p>${h(row.project_name)} · ${h(row.status)}${row.project_status&&row.project_status!=='进行中'?' · 项目'+h(row.project_status):''}</p></div><button class="linked" data-open-project="${h(row.project_id)}" data-target-view="${row.kind==='task'?'tasks':row.kind==='decision'?'decisions':'overview'}">查看原事项 →</button></li>`).join('')}</ul>`:'<p class="pv-muted">当前记录未显示未决行动、决定或已登记项目风险；仍以实际依据为准。</p>';}
function pvIcon(kind){
 const paths={events:'<path d="M5 19V12M12 19V5M19 19V9"/>',new:'<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="4"/>',done:'<path d="m7 12 3 3 7-7"/><circle cx="12" cy="12" r="9"/>',open:'<path d="M12 8v5M12 17h.01M10.3 4.3 2.5 18a1.4 1.4 0 0 0 1.2 2h16.6a1.4 1.4 0 0 0 1.2-2L13.7 4.3a2 2 0 0 0-3.4 0Z"/>',idea:'<path d="M9 18h6M10 21h4M8 13a6 6 0 1 1 8 0c-1 1-1 2-1 2H9s0-1-1-2Z"/>',next:'<path d="m13 5 7 7-7 7M20 12H4"/>'};
 return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind]||paths.events}</svg>`;
}
function pvMetrics(counts){return `<div class="pv-metrics" aria-label="周期事实数字">${[['登记事件',counts.events,'条','events','blue','所选周期内的已保存变化'],['新建对象',counts.new_objects,'个','new','violet','按原业务对象去重'],['登记完成行动',counts.registered_completed_tasks,'项','done','green','按登记时间统计'],['当前未决',counts.current_open,'项','open','amber','读取时状态，含往期留存']].map(([label,count,unit,icon,tone,note])=>`<div class="pv-metric pv-${tone}"><span class="pv-metric-icon">${pvIcon(icon)}</span><div><span>${label}</span><b>${h(count)}<small>${unit}</small></b><p>${note}</p></div></div>`).join('')}</div>`;}
function pvDailySeries(data){
 const start=Date.parse(data.coverage.start_date+'T00:00:00Z'),end=Date.parse(data.coverage.end_date+'T00:00:00Z'),days=[];
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return days;
 for(let at=start;at<=end&&days.length<367;at+=86400000)days.push({date:new Date(at).toISOString().slice(0,10),count:0});
 const byDate=new Map(days.map(day=>[day.date,day]));
 for(const event of data.events){const date=pvTime(event.registered_at).slice(0,10),day=byDate.get(date);if(day)day.count++;}
 return days;
}
function pvDailyChart(data){
 const days=pvDailySeries(data),peak=Math.max(1,...days.map(day=>day.count)),total=days.reduce((sum,day)=>sum+day.count,0),width=Math.max(500,days.length*34),height=160,left=34,bottom=132,plotHeight=104,slot=(width-left-12)/Math.max(1,days.length),barWidth=Math.min(34,slot*.54),labels=days.length>14?Math.ceil(days.length/12):1;
 const bars=days.map((day,index)=>{const x=left+slot*index+slot/2,y=bottom-day.count/peak*plotHeight;return `<g data-pv-day="${h(day.date)}" data-pv-count="${day.count}"><title>${h(day.date)}：${day.count} 条登记</title><rect class="pv-chart-bar ${day.count===peak?'is-peak':''}" x="${x-barWidth/2}" y="${day.count?y:bottom-2}" width="${barWidth}" height="${day.count?bottom-y:2}" rx="3"/>${day.count?'<text class="pv-chart-value" x="'+x+'" y="'+(y-7)+'" text-anchor="middle">'+day.count+'</text>':''}${index%labels===0||index===days.length-1?'<text class="pv-chart-label" x="'+x+'" y="151" text-anchor="middle">'+h(day.date.slice(5).replace('-','/'))+'</text>':''}</g>`;}).join('');
 return `<section class="pv-chart-card" aria-label="每日登记变化"><div class="pv-section-heading"><div><p class="pv-eyebrow">所选周期 · 上海日期</p><h3>每天发生了哪些登记</h3></div><span class="pv-chart-total">${total}<small> 条</small></span></div><div class="pv-chart-scroll"><svg class="pv-daily-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="每日登记事件柱状图，共 ${total} 条登记" style="min-width:${width}px"><title>每日登记事件，${h(data.coverage.start_date)} 至 ${h(data.coverage.end_date)}，上海时区</title><line class="pv-chart-grid" x1="${left}" y1="28" x2="${width-12}" y2="28"/><line class="pv-chart-grid" x1="${left}" y1="80" x2="${width-12}" y2="80"/><line class="pv-chart-grid" x1="${left}" y1="${bottom}" x2="${width-12}" y2="${bottom}"/><text class="pv-chart-label" x="24" y="32" text-anchor="end">${peak}</text><text class="pv-chart-label" x="24" y="136" text-anchor="end">0</text>${bars}</svg></div><p class="pv-chart-note">柱高表示登记条数；完整区间共 ${days.length} 天。当前未决与未知时间记录分别统计。</p></section>`;
}
function pvOpenGroup(row){return /受阻|需关注|风险/.test(row.status||'')?'risk':/等待/.test(row.status||'')?'waiting':row.status==='进行中'?'active':'review';}
function pvOpenGroups(rows){return [['risk','已登记风险','red'],['waiting','等待回复 / 实现','amber'],['review','待核对与决定','violet'],['active','行动进行中','blue']].map(([key,label,tone])=>({key,label,tone,rows:rows.filter(row=>pvOpenGroup(row)===key)}));}
function pvOpenChart(data){
 const groups=pvOpenGroups(data.current_open),total=data.current_open.length;
 return `<section class="pv-open-chart" aria-label="当前未决状态分布"><div class="pv-section-heading"><div><p class="pv-eyebrow">读取时状态 · 含往期留存</p><h3>现在需要关注什么</h3></div><span class="pv-chart-total pv-amber">${total}<small> 项</small></span></div><div class="pv-state-bar" role="img" aria-label="${h(groups.map(group=>group.label+' '+group.rows.length+' 项').join('，'))}">${groups.filter(group=>group.rows.length).map(group=>'<span class="pv-'+group.tone+'" style="width:'+(group.rows.length/Math.max(1,total)*100)+'%" title="'+h(group.label+' '+group.rows.length+' 项')+'"></span>').join('')||'<span class="pv-state-empty"></span>'}</div><ul class="pv-state-legend">${groups.map(group=>`<li><span class="pv-state-dot pv-${group.tone}"></span><span>${group.label}</span><b>${group.rows.length}</b></li>`).join('')}</ul><p class="pv-chart-note">当前未决不是本期新增，也不等同于待我处理催办队列。</p></section>`;
}
function pvRecentEvents(data){
 const rows=data.events.slice(0,5);
 return `<section class="pv-section pv-recent"><div class="pv-section-heading"><div><p class="pv-eyebrow">按登记时间倒序</p><h3>最近登记变化</h3></div><span class="pv-muted">显示 ${rows.length} / ${data.events.length} 条</span></div>${rows.length?'<ol class="pv-timeline">'+rows.map(row=>`<li><time>${h(pvTime(row.registered_at))}</time><div><span class="pv-event-kind">${h(row.label)}</span><b>${h(row.title)}</b><p>${h(row.project_name)}${row.status?' · '+h(row.status):''}</p></div><button class="linked" data-open-project="${h(row.project_id)}" data-target-view="activity">查看记录 →</button></li>`).join('')+'</ol>':'<p class="pv-empty">本区间没有登记事件，可调整日期查看。</p>'}</section>`;
}
function pvFocusOpen(data){
 const rows=pvOpenGroups(data.current_open).flatMap(group=>group.rows).slice(0,4);
 return `<section class="pv-section pv-focus"><div class="pv-section-heading"><div><p class="pv-eyebrow">沿原事项继续</p><h3>重点未决与等待</h3></div><span class="pv-muted">显示 ${rows.length} / ${data.current_open.length} 项</span></div><div class="pv-focus-grid">${rows.map(row=>`<article class="pv-focus-card pv-${pvOpenGroups([row]).find(group=>group.rows.length).tone}"><span class="pv-status-tag">${h(row.status||'待核对')}</span><h4>${h(row.title||row.name||row.project_name)}</h4><p>${h(row.project_name)}${row.project_status&&row.project_status!=='进行中'?' · 项目'+h(row.project_status):''}</p><button class="linked" data-open-project="${h(row.project_id)}" data-target-view="${row.kind==='task'?'tasks':row.kind==='decision'?'decisions':'overview'}">查看原事项 →</button></article>`).join('')||'<p class="pv-muted">当前未发现已登记未决事项，实际情况仍需本人核对。</p>'}</div><p class="pv-chart-note">先列已登记风险，再列等待、待核对与进行中事项。完整清单见下方。</p></section>`;
}
function pvRecap(data,selected){
 const completed=data.completed_tasks||[],counts=data.counts;
 return `<section class="pv-recap" aria-label="周期复盘概览"><h3>成果、问题与下一步</h3><div class="pv-recap-grid"><article class="pv-recap-card pv-green"><span class="pv-recap-icon">${pvIcon('done')}</span><h4>登记成果</h4><strong>${h(counts.registered_completed_tasks)}<small> 项行动登记完成</small></strong><p>${completed.slice(0,2).map(row=>h(row.title)).join('；')||'暂无登记完成行动，其他成果请在周报中补充。'}</p></article><article class="pv-recap-card pv-amber"><span class="pv-recap-icon">${pvIcon('open')}</span><h4>当前未决</h4><strong>${h(counts.current_open)}<small> 项留待继续</small></strong><p>包含既有等待与待确认事项，沿原事项核对影响和处理安排。</p></article><article class="pv-recap-card pv-blue"><span class="pv-recap-icon">${pvIcon('idea')}</span><h4>改进措施</h4><strong class="pv-awaiting">待本人补充</strong><p>需要改进什么、如何处理，由本人在${selected?'下方项目周报':'具体项目周报'}中明确。</p></article><article class="pv-recap-card pv-violet"><span class="pv-recap-icon">${pvIcon('next')}</span><h4>下周计划</h4><strong class="pv-awaiting">待本人安排</strong><p>明确下一步行动与所需配合，再沿原事项安排负责人和日期。</p></article></div></section>`;
}
function pvObservations(data){
 const rows=data.events.filter(event=>event.observation)
 if(!rows.length)return ''
 return '<section class="pv-section" aria-label="现场与成效复盘"><h3>现场与成效复盘</h3><p>按登记时间查看各版草稿，业务改善和客户采用需另行核实。</p><ul class="pv-open-list">'+rows.map(e=>{
  const o=e.observation
  return '<li><div><b>'+h(e.project_name+' · '+e.title+' v'+o.version)+'</b><p>'+h(e.registration_date+' · '+o.summary)+'</p><p>'+h([o.evidence?'依据 '+o.evidence:'',o.next_action,o.owner,o.follow_up,o.missing?.length?'待核实 '+o.missing.join('、'):''].filter(Boolean).join(' · '))+'</p></div><button class="linked" data-open-project="'+h(e.project_id)+'" data-target-view="professional">查看项目成果 →</button></li>'
 }).join('')+'</ul></section>'
}
function pvWorkspace(){
 const filter=pvFilter(),entry=pvEntry(),data=entry?.data,counts=data?.counts||{},available=projects(),selected=available.find(p=>p.id===filter.project_id);
 return `<section class="pv-workspace" aria-label="周期工作回顾"><header class="pv-heading"><div><p class="pv-kicker">${wsMode==='demo'?'演示空间 · 合成记录':'个人空间'} / 周期事实</p><h2>工作回顾与周报</h2><p>看清这段时间的成果与变化，再安排下一步。</p></div><button class="outline-button" data-pv-refresh ${entry?.loading?'disabled':''}>${entry?.loading?'正在读取…':'重新读取'}</button></header><div class="pv-filter"><div class="pv-presets" aria-label="回顾周期">${[['week','本周'],['lastweek','上周'],['month','本月']].map(([key,label])=>`<button type="button" data-pv-preset="${key}" aria-pressed="${filter.preset===key}" class="${filter.preset===key?'is-active':''}">${label}</button>`).join('')}</div><label>开始日期<input type="date" data-pv-start aria-label="回顾开始日期" value="${h(filter.start_date)}"></label><label>结束日期<input type="date" data-pv-end aria-label="回顾结束日期" value="${h(filter.end_date)}"></label><label class="pv-project">项目<select data-pv-project aria-label="回顾项目"><option value="">全部项目 · 只读汇总</option>${available.map(p=>`<option value="${h(p.id)}" ${filter.project_id===p.id?'selected':''}>${h(p.name)}</option>`).join('')}</select></label></div>${entry?.error?`<p class="pv-error" role="alert">${h(entry.error)} <button class="linked" data-pv-refresh>重试读取</button></p>`:''}${data?`${pvMetrics(counts)}<p class="pv-coverage">${h(data.coverage.start_date)} 至 ${h(data.coverage.end_date)} · Asia/Shanghai · 完整查询 ${h(data.coverage.project_count)} 个未归档项目 · 截至 ${h(pvTime(data.coverage.as_of))}。当前未决按读取时状态计算，不是周期末余额。</p><div class="pv-visual-row">${pvDailyChart(data)}${pvOpenChart(data)}</div>${pvRecap(data,selected)}<div class="pv-report-action"><div><b>${selected?'为“'+h(selected.name)+'”保存一份周报':'全局回顾仅查询'}</b><p>${selected?'先预览完整事实，再补充成果、问题、改进和下周计划。':'选择一个具体项目后可预览并保存项目报告。'}</p></div><button type="button" class="primary" data-pv-preview ${!selected||entry?.loading?'disabled':''}>预览周报草稿 →</button></div>${pvReceipt?`<p class="pv-success" role="status">报告草稿已保存，原事项和确认结果没有改变。<button class="linked" data-open-project="${h(pvReceipt.project_id)}" data-target-view="professional">查看已保存报告 →</button></p>`:''}${pvObservations(data)}${pvRecentEvents(data)}${pvFocusOpen(data)}<details class="pv-section pv-full-events"><summary>区间内的完整登记变化 <span>${h(counts.events)} 条</span></summary>${pvEvents(data.events)}</details><details class="pv-section pv-full-open"><summary>完整未决与等待清单 <span>${h(counts.current_open)} 项</span></summary><p class="pv-muted">包含遗留与已收尾项目留存事实，不等同于“待我处理”催办队列。</p>${pvOpenItems(data.current_open)}</details><details class="pv-unknown"><summary>时间未知的历史记录 ${h(counts.unknown_time)} 项</summary><p>不将导入时间当作原业务发生时间，这些记录未计入周期新增或完成。</p>${data.unknown_time.length?'<ul>'+data.unknown_time.map(row=>'<li>'+h(row.project_name)+' · '+h(row.title||row.name||row.label)+'</li>').join('')+'</ul>':''}</details><details class="pv-notices"><summary>统计口径与覆盖范围</summary><ul>${data.notices.map(n=>'<li>'+h(n)+'</li>').join('')}</ul><p>归档项目未纳入当前范围；没有期初计划集合，不提供计划达成率。</p></details>`:'<p class="pv-muted" role="status">'+(entry?.loading?'正在读取完整周期记录…':'选择周期后读取已保存记录。')+'</p>'}</section>`;
}
workReview=function(){return pvWorkspace();};
function pvPaint(){if(pvDisposed||view!=='review')return;const old=document.querySelector('.pv-workspace');if(!old)return;const wrapper=document.createElement('div');wrapper.innerHTML=pvWorkspace();old.replaceWith(wrapper.firstElementChild);}
async function pvEnsure(force=false){
 if(pvDisposed||view!=='review')return;
 const key=pvKey(),stamp=pvStamp(),old=pvCache.get(key);if(old?.loading||!force&&old?.stamp===stamp&&old.data&&Date.now()-(old.at||0)<60000)return;
 const entry={...old,stamp,loading:true,error:'',at:Date.now()};pvCache.set(key,entry);pvPaint();
 try{const query=Object.entries(pvArgs()).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&'),data=await nativeApi('/api/period-review?'+query);if(!pvDisposed&&pvCache.get(key)===entry)entry.data=data;}
 catch(error){if(!pvDisposed&&pvCache.get(key)===entry)entry.error=error.message||'读取失败';}
 finally{entry.loading=false;if(!pvDisposed&&pvKey()===key&&view==='review')pvPaint();}
}
render=function(){pvOriginalRender();void pvEnsure();};
async function pvOpenPreview(){
 const args=pvArgs();if(!args.project_id)return;const key=pvKey();
 const value=await nativeApi('/api/period-report-preview',args);if(pvDisposed||key!==pvKey()||view!=='review')return;
 pvPreview={...value,scope_key:key};const draft=wsRead(pvDraftKey(),{});
 show('核对周期事实并保存周报',`<form id="period-report-form" data-type="period-report:${h(value.project_id)}:${h(value.start_date)}:${h(value.end_date)}"><div class="pv-preview-range"><b>${h(value.start_date)} 至 ${h(value.end_date)}</b><p>只保存到所选项目；实际完成、客户批准、本期收尾继续沿原事项办理。</p></div><label class="form-field">报告标题<input name="title" required maxlength="200" value="${h(draft.title||value.title)}"></label><details class="pv-preview-facts" open><summary>本次冻结的登记事实与来源</summary><div class="pv-preview-body">${odMarkdown(value.body)}</div></details><div class="pv-summary-grid">${[['reflection','成果补充'],['problems','问题与影响'],['improvements','改进措施'],['next_plan','下周计划']].map(([name,label])=>`<label class="form-field">${label}<textarea name="${name}" maxlength="10000" rows="3" placeholder="尚待核对可留空；不自动创建或完成行动">${h(draft[name]||'')}</textarea></label>`).join('')}</div><p class="small">未保存文字保留在此客户端，按空间、项目与周期分开；不包含在数据库备份中。</p><label class="check-line"><input name="confirmed" type="checkbox" value="true" required>我已核对项目、周期与事实范围；本次仅保存报告草稿。</label><div id="form-error" class="form-error" hidden></div><footer class="pv-save-footer"><button type="button" class="outline-button" data-pv-close>继续核对</button><button type="submit" class="primary">保存本项目周报草稿</button></footer></form>`,'PERIOD REPORT');
 // This form owns a project-and-period draft key; the generic workspace draft identity is too broad.
 wsDraftKey=null;wsDraftDefaults=null;
}

function pvSaveDraft(form){if(!pvPreview||!form)return;const data=new FormData(form);wsWrite(pvDraftKey(),Object.fromEntries(['title','reflection','problems','improvements','next_plan'].map(key=>[key,String(data.get(key)||'')])));}
document.addEventListener('click',async event=>{
 const button=event.target.closest?.('button');if(!button||!Object.keys(button.dataset).some(key=>/^pv[A-Z]/.test(key)))return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;
 try{if(button.dataset.pvPreset)return pvSetFilter({...pvRange(button.dataset.pvPreset),preset:button.dataset.pvPreset});if(button.hasAttribute('data-pv-refresh'))return await pvEnsure(true);if(button.hasAttribute('data-pv-preview')){button.disabled=true;try{return await pvOpenPreview();}finally{button.disabled=false;}}if(button.hasAttribute('data-pv-close')){pvSaveDraft(document.getElementById('period-report-form'));dialog.close();}}
 catch(error){notify(error.message,true);}
},true);
document.addEventListener('change',event=>{const node=event.target;if(node.matches?.('[data-pv-start]'))pvSetFilter({start_date:node.value,preset:'custom'});else if(node.matches?.('[data-pv-end]'))pvSetFilter({end_date:node.value,preset:'custom'});else if(node.matches?.('[data-pv-project]'))pvSetFilter({project_id:node.value});});
document.addEventListener('input',event=>{if(event.target.closest?.('#period-report-form'))pvSaveDraft(event.target.closest('#period-report-form'));});
document.addEventListener('submit',async event=>{
 const form=event.target;if(form.id!=='period-report-form')return;event.preventDefault();event.stopImmediatePropagation();if(busy||!pvPreview)return;
 const preview=pvPreview;if(preview.scope_key!==pvKey()||view!=='review')return formError('范围已变化，请重新预览此项目报告。');const data=new FormData(form);if(data.get('confirmed')!=='true')return formError('请核对项目、周期与事实范围。');
 const payload={project_id:preview.project_id,revision:preview.revision,start_date:preview.start_date,end_date:preview.end_date,fingerprint:preview.fingerprint,...Object.fromEntries(['title','reflection','problems','improvements','next_plan'].map(key=>[key,String(data.get(key)||'')]))};
 pvSaveDraft(form);busy=true;const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 try{const result=await nativeApi('/api/period-report-save',payload);if(pvDisposed)return;pvReceipt={project_id:preview.project_id,report_id:result.report_id};wsRemove(pvDraftKey(preview));pvPreview=null;dialog.close();await refreshPortfolio();render();await pvEnsure(true);notify('周期报告草稿已保存；来源快照与MD/HTML输出待办一同留存。');}
 catch(error){formError(error.message);}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
},true);
document.addEventListener('fde-dispose',()=>{pvDisposed=true;pvCache.clear();pvPreview=null;});
