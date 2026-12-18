// A read-only schedule is a projection of saved actions and commercial dates.
const swOriginalRender=render,swOriginalShow=show,swOriginalResumeDraft=wsResumeDraft;
let swDisposed=false,swExample=false,swExampleScope='';
headings.schedule=['关键节点与排期','登记明确日期，沿原事项核对实际结果。'];
headings.schedule_all=['日期与甘特','当前空间的明确日期；条件型期限继续保留。'];
wsViewNames.schedule=odNames.schedule='关键节点与排期';
wsViewNames.schedule_all=odNames.schedule_all='日期与甘特';
odGuides.schedule=odGuides.schedule_all='只展示已登记日期，不推测工期或自动认定完成。';
globalViews.push('schedule_all');odGlobalViews.push('schedule_all');odProjectViews.push('schedule');
const swToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const swDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&!value.startsWith('0000-')&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const swClosed=row=>row.source==='decision'?['已确认','已批准','不通过','拒绝','撤回'].includes(row.status):['已完成','取消','accepted','cancelled','received','issued','void','refunded','credited'].includes(row.status);
function swOptionsKey(){return 'schedule-options:'+(view==='schedule'?'project:'+projectId():'workspace');}
function swOptions(){return {mode:'timeline',project:'',owner:'',kind:'all',period:'current',when:'all',from:'',to:'',query:'',...wsRead(swOptionsKey(),{})};}
function swSet(change){wsWrite(swOptionsKey(),{...swOptions(),...change});}
function swRows(){
 const selected=view==='schedule'?projects().filter(p=>p.id===projectId()):projects(),rows=[];
 for(const p of selected){
  const start=p.engagement_summary?.period_start_revision||p.period_start_revision||0;
  for(const task of p.tasks||[]){rows.push({...task,key:p.id+':task:'+task.id,project_id:p.id,project_name:p.name,project_status:p.engagement_summary?.status||p.context?.engagement_status,source:'task',kind:task.milestone?'关键节点':'行动',period:start&&(task.record_revision||0)<start?'legacy':'current',date:task.follow_up_on||task.planned_finish||task.planned_start||'',start:task.planned_start||'',finish:task.planned_finish||''});}
  for(const decision of p.decisions||[])if(swDay(decision.follow_up_on)){
   rows.push({...decision,title:decision.name,key:p.id+':decision:'+decision.id,project_id:p.id,project_name:p.name,
    project_status:p.engagement_summary?.status||p.context?.engagement_status,source:'decision',kind:'决定复查',
    period:start&&(decision.record_revision||0)<start?'legacy':'current',date:decision.follow_up_on,start:'',finish:''});
  }
  for(const row of p.commercials||[]){
   if(row.current===false||row.kind==='contract')continue;
   const dates=row.kind==='milestone'?[['delivery_due_date','计划交付'],['due_date','计划收款'],['invoice_due_date','计划开票']]:row.status==='planned'?[['due_date',row.kind==='receipt'?'计划收款':'计划开票']]:[];
   for(const [field,label]of dates)if(row[field])rows.push({...row,key:p.id+':commercial:'+row.id+':'+field,project_id:p.id,project_name:p.name,project_status:p.engagement_summary?.status,source:'commercial',kind:label,owner:'',period:start&&(row.record_revision||0)<start?'legacy':'current',date:row[field],start:'',finish:'',contract_id:row.contract_id});
  }
 }
 return rows;
}
function swFiltered(){
 const f=swOptions(),today=swToday(),end=new Date(today+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+7);const week=end.toISOString().slice(0,10);
 const matchesDates=r=>{
  const range=f.mode==='gantt'&&swDay(r.start)&&swDay(r.finish)&&r.start<=r.finish,date=swDay(r.date)?r.date:'';
  const intersects=(from,to)=>range?r.finish>=from&&r.start<=to:!!date&&date>=from&&date<=to;
  const when=f.when==='all'||f.when==='undated'&&!date||f.when==='today'&&intersects(today,today)||f.when==='week'&&(range?r.finish>=today&&r.start<week:date>=today&&date<week&&!!date)||f.when==='overdue'&&date&&date<today&&!swClosed(r)&&(!['本期完成','暂停','已结束'].includes(r.project_status)||r.source==='commercial');
  return when&&(!f.from||(range?r.finish>=f.from:date&&date>=f.from))&&(!f.to||(range?r.start<=f.to:date&&date<=f.to));
 };
 return swRows().filter(r=>(view==='schedule'||!f.project||r.project_id===f.project)&&(!f.owner||r.owner===f.owner)&&(f.kind==='all'||r.kind===f.kind)&&(f.mode!=='milestones'||r.milestone===true)&&(f.period==='all'||f.period==='current'&&r.period==='current'||f.period==='legacy'&&r.period==='legacy'&&!swClosed(r))&&(!f.query||[r.title,r.project_name,r.owner,r.due,r.completion_criteria].join(' ').toLowerCase().includes(f.query.toLowerCase()))&&matchesDates(r)).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.project_name.localeCompare(b.project_name)||a.title.localeCompare(b.title));
}
function swTable(rows){return `<div class="table-wrap"><table class="sw-table"><thead><tr><th>事项与项目</th><th>负责人 / 原业务节点</th><th>日期</th><th>状态 / 完成条件</th><th>继续</th></tr></thead><tbody>${rows.map(r=>`<tr data-sw-row="${h(r.key)}"><td><b>${h(r.title)}</b><small>${h(r.project_name)} · ${h(r.kind)}${r.period==='legacy'?' · 往期':''}</small></td><td>${h(r.owner||'未约定')}<small>${h(r.due||'无条件型节点')}</small></td><td>${h(r.date||'未约定日期')}${r.start||r.finish?'<small>计划 '+h(r.start||'未定')+' → '+h(r.finish||'未定')+'</small>':''}${r.completed_on?'<small>实际完成 '+h(r.completed_on)+'</small>':''}</td><td>${h(r.status||'待核对')}<small>${h(r.completion_criteria||'')}</small>${r.source==='task'&&['本期完成','暂停','已结束'].includes(r.project_status)?'<small>项目已收尾或暂停 · 仅留存</small>':''}</td><td><button class="linked" data-sw-open="${h(r.key)}">查看原事项</button>${r.source==='task'?'<button class="linked" data-sw-edit="'+h(r.key)+'">调整排期</button>':''}</td></tr>`).join('')||'<tr><td colspan="5">没有匹配事项。未约定日期的记录可单独查看。</td></tr>'}</tbody></table></div>`;}
const swShift=(value,days)=>new Date(Date.parse(value+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const swHasRange=r=>swDay(r.start)&&swDay(r.finish)&&r.start<=r.finish;
const swLate=r=>swDay(r.date)&&r.date<swToday()&&!swClosed(r)&&(!['本期完成','暂停','已结束'].includes(r.project_status)||r.source==='commercial');
function swTone(r){return ['取消','cancelled','void','refunded','credited'].includes(r.status)?'muted':swClosed(r)?'green':swLate(r)?'red':r.milestone?'purple':r.status==='进行中'?'blue':'amber';}
function swStatus(r){const labels={planned:'计划中',received:'已登记收款',issued:'已登记开票',cancelled:'已取消',accepted:'已确认',void:'已作废',refunded:'已退款',credited:'已冲抵'};return labels[r.status]||r.status||'待核对';}
function swSymbol(name){const paths={calendar:'M7 3v4m10-4v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z',clock:'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',alert:'m12 3 10 18H2L12 3Zm0 6v5m0 3v1',flag:'M5 21V4m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0'};return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';}
function swMetrics(rows){
 const today=swToday(),week=swShift(today,7),dated=rows.filter(r=>swDay(r.date)).length,soon=rows.filter(r=>swDay(r.date)&&r.date>=today&&r.date<week).length,late=rows.filter(swLate).length,nodes=rows.filter(r=>r.milestone).length;
 return `<div class="sw-metrics" aria-label="当前筛选排期摘要">${[['blue','calendar','已约定日期',dated,'项',rows.length+' 项中 · '+(rows.length-dated)+' 项日期待定'],['amber','clock','未来 7 天',soon,'项','今天起七天内的登记日期'],['red','alert','已过约定日期',late,'项','未结束的原事项 · 需核对'],['purple','flag','关键节点',nodes,'个','当前筛选内 · '+rows.filter(r=>r.milestone&&r.completed_on&&swClosed(r)).length+' 个登记完成']].map(([tone,icon,label,n,unit,note])=>`<article class="sw-metric sw-tone-${tone}"><span class="sw-metric-icon">${swSymbol(icon)}</span><div><span>${label}</span><strong>${n}<small>${unit}</small></strong><p>${h(note)}</p></div></article>`).join('')}</div>`;
}
function swItemCard(r){
 const tone=swTone(r);return `<article class="sw-date-card sw-tone-${tone}"><div class="sw-card-top"><span class="sw-kind">${h(r.kind)}${r.period==='legacy'?' · 往期':''}</span><span class="sw-status">${h(swStatus(r))}</span></div><h3><button data-sw-open="${h(r.key)}">${h(r.title)}</button></h3><p class="sw-card-project">${h(r.project_name)} · ${h(r.owner||'负责人未约定')}</p>${r.completion_criteria?'<p class="sw-card-condition">完成条件：'+h(r.completion_criteria)+'</p>':''}${r.due?'<p class="sw-card-condition">业务节点：'+h(r.due)+'</p>':''}<footer><span>${r.start||r.finish?'计划 '+h(r.start||'待定')+' → '+h(r.finish||'待定'):r.completed_on?'实际完成 '+h(r.completed_on):swDay(r.date)?h(r.date):'日期待约定'}</span>${r.source==='task'?'<button class="linked" data-sw-edit="'+h(r.key)+'">调整排期 →</button>':'<button class="linked" data-sw-open="'+h(r.key)+'">查看原事项 →</button>'}</footer>${r.source==='task'&&['本期完成','暂停','已结束'].includes(r.project_status)?'<small class="sw-retained">项目已收尾或暂停 · 仅留存</small>':''}</article>`;
}
function swDetails(rows,label='查看完整表格明细'){return `<details class="sw-detail-table"><summary>${label}<span>${rows.length} 项</span></summary>${swTable(rows)}</details>`;}
function swTimeline(rows){
 const dated=rows.filter(r=>swDay(r.date)),undated=rows.filter(r=>!swDay(r.date)),groups=new Map();for(const row of dated){if(!groups.has(row.date))groups.set(row.date,[]);groups.get(row.date).push(row);}
 return `<section class="sw-timeline" aria-label="按日期排列的事项"><div class="sw-section-heading"><h2>日期一览</h2><span>${dated.length} 项有日期${undated.length?' · '+undated.length+' 项待约定':''}</span></div>${dated.length?[...groups].map(([date,items])=>`<div class="sw-day-group"><div class="sw-day-stamp ${date===swToday()?'is-today':''}"><b>${date.slice(8)}</b><span>${date.slice(0,7)}</span><small>${date===swToday()?'今天':date<swToday()?'已过日期':'计划日期'}</small></div><div class="sw-day-cards">${items.map(swItemCard).join('')}</div></div>`).join(''):'<div class="sw-date-empty"><b>当前范围还没有明确日期</b><p>在原行动中填写跟进日期或计划起止，事项会按日期出现在这里。</p></div>'}${undated.length?'<details class="sw-undated"><summary><span>日期待约定</span><b>'+undated.length+' 项</b><small>展开选择原事项，保留业务条件</small></summary><div class="sw-card-grid">'+undated.map(swItemCard).join('')+'</div></details>':''}</section>${swDetails(rows)}`;
}
function swMilestones(rows){return `<section class="sw-node-section" aria-label="关键节点卡片"><div class="sw-section-heading"><h2>关键节点</h2><span>${rows.length} 个 · 逐项核对完成条件</span></div>${rows.length?'<div class="sw-node-grid">'+rows.map(r=>'<div class="sw-node-wrap"><span class="sw-node-marker sw-tone-'+swTone(r)+'">'+swSymbol('flag')+'</span>'+swItemCard(r)+'</div>').join(''):'<div class="sw-date-empty sw-node-empty">'+swSymbol('flag')+'<div><b>当前范围还没有关键节点</b><p>进入具体项目，在“安排关键节点 / 行动”中勾选关键节点，并填写完成条件。</p></div></div>'}</section>${swDetails(rows)}`;}
function swExampleRows(){const today=swToday();return [['范围与资料核对',-18,-12,'已完成',false],['方案设计与评审',-13,-5,'已完成',true],['实现与接口联调',-7,8,'进行中',false],['固定案例复测',5,15,'待处理',false],['成果交回与留档',14,20,'待处理',true]].map(([title,start,finish,status,milestone],i)=>({key:'example:'+i,title,project_name:'图形示例',owner:['业务对接人','项目负责人','实施负责人','验证负责人','项目负责人'][i],start:swShift(today,start),finish:swShift(today,finish),date:swShift(today,finish),status,milestone,source:'example'}));}
function swChart(rows,{example=false}={}){
 const f=example?{}:swOptions(),today=swToday(),dated=rows.filter(swHasRange),min=f.from||dated.reduce((a,r)=>r.start<a?r.start:a,dated[0].start),max=f.to||dated.reduce((a,r)=>r.finish>a?r.finish:a,dated[0].finish),day=86400000,from=Date.parse(min+'T00:00:00Z'),to=Date.parse(max+'T00:00:00Z'),span=Math.max(1,(to-from)/day+1),position=v=>Math.max(0,Math.min(100,(Date.parse(v+'T00:00:00Z')-from)/day/span*100));
 const step=Math.max(1,Math.ceil(span/12)),ticks=[];for(let offset=0;offset<span;offset+=step){const date=new Date(from+offset*day).toISOString().slice(0,10);ticks.push({date,left:offset/span*100});}
 const months=[];let cursor=new Date(from),yearStep=span>732?Math.max(1,Math.ceil((new Date(to).getUTCFullYear()-cursor.getUTCFullYear()+1)/12)):0;cursor.setUTCDate(1);if(yearStep)cursor.setUTCMonth(0);
 while(cursor.getTime()<=to&&months.length<26){const start=cursor.getTime(),next=new Date(start);if(yearStep)next.setUTCFullYear(next.getUTCFullYear()+yearStep);else next.setUTCMonth(next.getUTCMonth()+1);months.push({label:yearStep?cursor.getUTCFullYear()+'年':cursor.getUTCFullYear()+'年'+(cursor.getUTCMonth()+1)+'月',left:Math.max(0,(start-from)/day/span*100),width:(Math.min(to+day,next.getTime())-Math.max(from,start))/day/span*100});cursor=next;}
 const visible=dated.filter(r=>r.finish>=min&&r.start<=max),todayVisible=today>=min&&today<=max;
 return `<section class="sw-gantt ${example?'sw-gantt-example':''}" aria-label="${example?'甘特图形示例':'只读甘特图'}"><div class="sw-gantt-header"><div><b>${example?'图形示例':'计划起止'} · ${h(min)} — ${h(max)}</b><small>条带长度表示计划时段，不表示完成百分比</small></div><div class="sw-gantt-legend"><span class="sw-tone-blue">推进中</span><span class="sw-tone-green">已登记完成</span><span class="sw-tone-purple">关键节点</span><span class="sw-tone-red">已过约定日期</span></div></div><div class="sw-gantt-scroll"><div class="sw-gantt-board"><div class="sw-gantt-ruler"><div class="sw-gantt-label-head">事项 / 负责人 <small>${visible.length} 项计划</small></div><div class="sw-gantt-scale"><div class="sw-gantt-months">${months.map(m=>'<span style="left:'+m.left+'%;width:'+m.width+'%">'+h(m.label)+'</span>').join('')}</div><div class="sw-gantt-days">${ticks.map(t=>'<span style="left:'+t.left+'%">'+h(span>366?t.date.slice(0,7):t.date.slice(5))+'</span>').join('')}</div>${todayVisible?'<span class="sw-today-label" style="left:'+position(today)+'%">今天 '+today.slice(5)+'</span>':''}</div></div>${visible.map(r=>{const left=position(r.start),width=Math.max(.5,Math.min(100-left,(Date.parse(r.finish+'T00:00:00Z')-Math.max(from,Date.parse(r.start+'T00:00:00Z')))/day/span*100+100/span)),tone=swTone(r),label='<b>'+h(r.title)+'</b><small>'+h(r.project_name)+' · '+h(r.owner||'负责人未定')+'</small><span class="sw-row-date">'+h(r.start)+' → '+h(r.finish)+'</span>';return `<div class="sw-gantt-row"><div class="sw-gantt-label">${example?'<div>'+label+'</div>':'<button class="linked" data-sw-open="'+h(r.key)+'">'+label+'</button>'}<span class="sw-row-status sw-tone-${tone}">${h(swStatus(r))}</span></div><div class="sw-gantt-axis" style="--sw-grid:${step/span*100}%">${ticks.map(t=>'<i class="sw-grid-line" style="left:'+t.left+'%"></i>').join('')}<span class="sw-gantt-bar sw-tone-${tone} ${r.status==='已完成'?'sw-bar-closed':r.status==='取消'?'sw-bar-cancelled':''}" style="left:${left}%;width:${width}%" title="${h(r.start+' 至 '+r.finish+' · '+swStatus(r))}" role="img" aria-label="${h(r.title+'：'+r.start+' 至 '+r.finish+'，'+swStatus(r))}">${r.milestone?'<i class="sw-bar-node" aria-hidden="true"></i>':''}${width>15?'<span>'+h(swStatus(r))+'</span>':''}</span>${todayVisible?'<i class="sw-today" style="left:'+position(today)+'%" title="今天 '+today+'"></i>':''}</div></div>`;}).join('')}</div></div><p class="sw-chart-note">今天线：${today}（上海）${example?' · 图中均为示例时段':' · 点击事项回到原记录'}</p></section>`;
}
function swGantt(rows){
 const dated=rows.filter(swHasRange),excluded=rows.filter(r=>!swHasRange(r));
 if(swExample)return `<section class="sw-example" aria-label="只读图形示例"><div class="sw-example-banner"><div><b>图形示例 · 不属于项目记录</b><p>以下名称、负责人和时段仅展示甘特的读法，不计入上方统计，也不会保存到项目。</p></div><button class="outline-button" data-sw-example="close">返回项目排期</button></div>${swChart(swExampleRows(),{example:true})}</section>`;
 if(!dated.length)return `<section class="sw-empty"><div class="sw-gantt-placeholder" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div><span class="sw-empty-kicker">计划起止待补充</span><h2>尚无完整计划起止日期</h2><p>原行动填齐计划开始和结束后，即可在这里按时间查看。已有跟进日期与业务条件继续保留。</p><div class="sw-empty-actions"><button class="primary" data-sw-example="open">查看甘特示例</button>${excluded.find(r=>r.source==='task')?'<button class="outline-button" data-sw-edit="'+h(excluded.find(r=>r.source==='task').key)+'">为原行动填写日期</button>':''}</div><small>示例只帮助了解图形，不写入当前项目。</small></div></section>${swDetails(excluded,'查看无完整起止日期的原事项')}`;
 return swChart(dated)+(excluded.length?swDetails(excluded,'查看 '+excluded.length+' 项无完整起止日期（含单日经营节点）'):'');
}
function swSchedule(){
 if(swExampleScope!==wsMode+':'+view+':'+projectId())swExample=false;
 const f=swOptions(),all=swRows(),rows=swFiltered(),owners=[...new Set(all.map(r=>r.owner).filter(Boolean))],kinds=[...new Set(all.map(r=>r.kind))],option=(value,label,active)=>`<option value="${h(value)}" ${active===value?'selected':''}>${h(label)}</option>`;
 return `<section class="sw-workspace" aria-label="日期与关键节点"><header class="sw-heading"><div><p>${h(wsMode==='demo'?'演示空间 · 模拟记录':'个人空间')} / ${view==='schedule'?h(state.active_project?.name):'全部项目'}</p><h1>${view==='schedule'?'关键节点与排期':'日期与甘特'}</h1><small>先看关键日期与需要跟进的事项，再回原记录安排。</small></div><div><button class="outline-button" data-sw-refresh>重新读取</button>${view==='schedule'?'<button class="primary" data-sw-new>＋ 安排关键节点 / 行动</button>':''}</div></header>${swMetrics(rows)}<div class="sw-modes" role="group" aria-label="排期视图">${[['timeline','日期清单'],['milestones','关键节点'],['gantt','只读甘特']].map(([k,label])=>'<button aria-pressed="'+(f.mode===k)+'" data-sw-mode="'+k+'">'+swSymbol(k==='timeline'?'calendar':k==='milestones'?'flag':'clock')+label+'</button>').join('')}</div><div class="sw-filters"><input type="search" data-sw-query aria-label="搜索排期事项" placeholder="搜索事项、项目或条件" value="${h(f.query)}">${view==='schedule_all'?'<label>项目<select data-sw-filter="project">'+option('','全部项目',f.project)+projects().map(p=>option(p.id,p.name,f.project)).join('')+'</select></label>':''}<label>负责人<select data-sw-filter="owner">${option('','全部负责人',f.owner)+owners.map(o=>option(o,o,f.owner)).join('')}</select></label><label>类别<select data-sw-filter="kind">${option('all','全部类别',f.kind)+kinds.map(k=>option(k,k,f.kind)).join('')}</select></label><label>期次<select data-sw-filter="period">${[['current','本期'],['legacy','往期未结'],['all','全部留存']].map(([k,v])=>option(k,v,f.period)).join('')}</select></label><label>日期范围<select data-sw-filter="when">${[['all','全部日期'],['today','今天'],['week','未来7天'],['overdue','已过约定日期'],['undated','未约定日期']].map(([k,v])=>option(k,v,f.when)).join('')}</select></label><label>从<input type="date" data-sw-filter="from" value="${h(f.from)}"></label><label>至<input type="date" data-sw-filter="to" value="${h(f.to)}"></label><button class="linked" data-sw-clear>清除筛选</button></div><p class="sw-coverage" role="status">匹配 ${rows.length} / ${all.length} 项日期事项 · ${all.filter(r=>!swDay(r.date)).length} 项未约定日期。上方数字按当前筛选计算；经营同一节点的交付、收款、开票日期分别列示。</p>${(f.from&&!swDay(f.from)||f.to&&!swDay(f.to))?'<p role="alert">请选择有效的开始和结束日期。</p>':f.from&&f.to&&f.from>f.to?'<p role="alert">结束日期不能早于开始日期。</p>':f.mode==='gantt'?swGantt(rows):f.mode==='milestones'?swMilestones(rows):swTimeline(rows)}<p class="sw-boundary">日期不代表完成；项目收尾与经营结清分别核对。只有本人实际登记完成日期和依据，节点才会显示已完成。</p></section>`;
}
function swChrome(){
 if(swDisposed)return;const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');if(!frame)return;
 frame.classList.toggle('sw-custom-view',['schedule','schedule_all'].includes(view)&&dwLayout==='full');
 for(const [scope,route,label]of [['global','schedule_all','日期与甘特'],['project','schedule','关键节点与排期']]){const group=frame.querySelector('.od-nav-'+scope+' .od-nav-extra-items')||frame.querySelector('.od-nav-'+scope);if(!group)continue;let b=group.querySelector('[data-sw-view]');if(!b){b=document.createElement('button');b.type='button';b.dataset.swView=route;b.dataset.view=route;b.textContent=label;group.append(b);}b.hidden=scope==='project'&&isGlobal();b.classList.toggle('active',view===route);if(view===route)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
}
function swFind(key){return swRows().find(r=>r.key===key);}
async function swOpen(row,edit=false){
 if(row.source==='decision'){
  await mwNavigate('decisions',row.project_id);
  if(projectId()!==row.project_id||!lists('decisions').some(d=>d.id===row.id))throw new Error('原决定已变化，请重新读取。');
  return wsTimeline('decision',row.id);
 }
 if(row.source==='commercial'){
  await mwNavigate('commercial',row.project_id);await cmRead();
  const item=cmItems().find(record=>record.id===row.id&&record.current!==false),owner=item&&cmContract(item),contract=owner&&cmCurrent().find(record=>record.kind==='contract'&&(record.family_id===owner.family_id||record.id===owner.id));
  if(projectId()!==row.project_id||!item||!contract)throw new Error('原经营事项或所属合同已变化，请重新读取后核对。');
  cmSelect(contract.id);render();
  const target=[...document.querySelectorAll('[data-cm-id]')].find(node=>node.dataset.cmId===item.id)?.closest('tr');target?.classList.add('sw-original-focus');target?.scrollIntoView?.({block:'center'});return;
 }
 await mwNavigate('schedule',row.project_id);
 const task=lists('tasks').find(t=>t.id===row.id);if(projectId()!==row.project_id||!task)throw new Error('原行动已不可用，请重新读取所属项目。');
 if(edit)swTaskForm(task);else swTaskDetails(task,row.key);
}
function swTaskDetails(task,key){
 const entries=[['事项',task.title],['当前状态',task.status],['跟进人',task.owner],['原业务条件',task.due],['跟进日期',task.follow_up_on],['计划开始',task.planned_start],['计划结束',task.planned_finish],['节点完成条件',task.completion_criteria],['实际完成日期',task.completed_on],['已登记进展',task.note],['实际依据',task.evidence]];
 const history=(task.progress||[]).map(entry=>`<li><b>${h(entry.from_status||'')} → ${h(entry.status||'')}</b><p>${h(entry.note||'')}</p><small>${h(entry.recorded_at||'时间未登记')}</small></li>`).join('');
 show('查看原事项',`<section class="sw-task-detail" data-sw-task-detail="${h(task.id)}"><h2>${h(task.title)}</h2><p>${h(state.active_project?.name||'当前项目')} · ${task.milestone?'本期关键节点':'行动'}</p><dl>${entries.map(([label,value])=>'<div><dt>'+h(label)+'</dt><dd>'+h(value||'未登记')+'</dd></div>').join('')}</dl>${history?'<details><summary>已保存的进展历史（'+(task.progress||[]).length+'条）</summary><ul>'+history+'</ul></details>':''}<button type="button" class="outline-button" data-sw-edit="${h(key)}">调整原事项排期</button>${!swClosed(task)?'<button type="button" class="linked" data-sw-complete="'+h(task.id)+'">登记实际完成</button>':''}<p class="small">这里读取原行动，不因标题相同改用其他事项。查看不会保存或确认结果。</p></section>`,'SAVED ACTION');
}
function swDate(name,label,value=''){return `<label class="form-field">${h(label)}<input type="date" name="${name}" value="${h(value)}"></label>`;}
function swTaskForm(task){
 if(!projectId())return notify('请先选择项目。',true);const t=task||{},v=t;
 show(task?'调整原事项排期':'安排关键节点 / 行动',`<form id="schedule-task-form" data-project-id="${h(projectId())}" data-revision="${state.revision}" data-task-id="${h(t.id||'')}">${t.id?'<input type="hidden" name="task_id" value="'+h(t.id)+'">':''}<div class="form-grid">${input('title','事项名称',v.title||'')}${input('owner','跟进人',v.owner||'本人',true)}${input('due','原业务节点（可选）',v.due||'',false)}${swDate('follow_up_on','下次跟进日期（可选）',v.follow_up_on)}${swDate('planned_start','计划开始（可选）',v.planned_start)}${swDate('planned_finish','计划结束（可选）',v.planned_finish)}<label class="check-line"><input type="checkbox" name="milestone" value="true" ${v.milestone?'checked':''}>作为本期关键节点</label>${area('completion_criteria','节点完成条件（关键节点必填）',v.completion_criteria||'',false)}${area('note','安排说明',v.note||'',false)}</div><p>保存只调整安排；实际完成仍须另行登记依据与日期。</p><div id="form-error" role="alert" hidden></div><button type="submit" class="primary">核对并保存安排</button>${task&&!swClosed(t)?'<button type="button" class="linked" data-sw-complete="'+h(t.id)+'">登记实际完成</button>':''}</form>`,'SCHEDULE');
}
function swComplete(id){const t=lists('tasks').find(t=>t.id===id);if(!t||swClosed(t))return notify('原行动不存在或已经结束，请回原事项核对。',true);show('登记实际完成',`<form id="schedule-complete-form" data-task-id="${h(id)}" data-project-id="${h(projectId())}" data-revision="${state.revision}"><input type="hidden" name="task_id" value="${h(t.id)}"><h3>${h(t.title)}</h3><p>完成条件：${h(t.completion_criteria||'请核对原行动及成果')}</p>${swDate('completed_on','实际完成日期'+(t.milestone?'（必填）':'（可选）'))}${area('note','本次进展','',true)}${area('evidence','实际完成依据','',true)}<label class="check-line"><input type="checkbox" name="confirmed" value="true" required>我已核对实际成果与完成条件</label><div id="form-error" role="alert" hidden></div><button class="primary" type="submit">保存本人完成记录</button></form>`,'ACTUAL RESULT');if(t.milestone)document.querySelector('#schedule-complete-form [name=completed_on]')?.setAttribute('required','');}
render=function(){swOriginalRender();swChrome();};
show=function(...args){swOriginalShow(...args);const f=document.getElementById('action-form');if(f?.dataset.type==='update_task'){const id=f.querySelector('[name=task_id]')?.value,t=lists('tasks').find(t=>t.id===id);if(t?.milestone&&!f.querySelector('[name=completed_on]'))f.querySelector('button[type=submit]')?.insertAdjacentHTML('beforebegin',swDate('completed_on','关键节点实际完成日期（完成时必填）',t.completed_on));}};
document.addEventListener('click',async event=>{const b=event.target.closest?.('button');if(!b||!Object.keys(b.dataset).some(k=>/^sw[A-Z]/.test(k)))return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;try{
 if(b.dataset.swView){swExample=false;await mwNavigate(b.dataset.swView,b.dataset.swView==='schedule'?projectId():'');return;}
 if(b.dataset.swMode){swExample=false;swSet({mode:b.dataset.swMode});render();return;}
 if(b.dataset.swExample){swExample=b.dataset.swExample==='open';swExampleScope=wsMode+':'+view+':'+projectId();render();return;}
 if(b.hasAttribute('data-sw-clear')){swExample=false;swSet({project:'',owner:'',kind:'all',period:'current',when:'all',from:'',to:'',query:''});render();return;}
 if(b.hasAttribute('data-sw-refresh')){await loadProject(projectId());return;}
 if(b.hasAttribute('data-sw-new'))return swTaskForm();
 if(b.dataset.swComplete)return swComplete(b.dataset.swComplete);
 const row=swFind(b.dataset.swOpen||b.dataset.swEdit);if(row)await swOpen(row,!!b.dataset.swEdit);
 }catch(error){notify(error.message,true);}},true);
document.addEventListener('change',event=>{const n=event.target;if(n.matches?.('[data-sw-filter]')){swExample=false;swSet({[n.dataset.swFilter]:n.value});render();}});
document.addEventListener('input',event=>{const n=event.target;if(n.matches?.('[data-sw-query]')){swExample=false;swSet({query:n.value});const pos=n.selectionStart;render();const next=document.querySelector('[data-sw-query]');next?.focus();next?.setSelectionRange?.(pos,pos);}});
document.addEventListener('submit',async event=>{
 const f=event.target;if(!['schedule-task-form','schedule-complete-form'].includes(f.id))return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;
 const data=Object.fromEntries(new FormData(f)),complete=f.id==='schedule-complete-form',id=f.dataset.projectId,revision=Number(f.dataset.revision);
 if(id!==projectId()||revision!==state.revision)return formError('项目或版本已变化，请重新读取后核对。');
 if(f.querySelector('[name=draft_reviewed]')&&!f.querySelector('[name=draft_reviewed]').checked)return formError('记录已变化，请重新核对草稿与当前记录。');
 if(complete&&data.confirmed!=='true')return formError('请本人核对完成条件与依据。');
 if(complete){const task=lists('tasks').find(t=>t.id===f.dataset.taskId);if(!task||swClosed(task))return formError('原行动已变化或结束，请重新读取。');if(task.milestone&&!swDay(data.completed_on))return formError('关键节点达成需要本人登记实际完成日期。');}
 if(!complete){data.milestone=!!f.querySelector('[name=milestone]')?.checked;if(!data.owner?.trim())return formError('请填写跟进人。');if(data.milestone&&!data.completion_criteria?.trim())return formError('关键节点需要明确完成条件。');}
 for(const key of Object.keys(data))if(key==='confirmed'||key.startsWith('draft_'))delete data[key];
 const payload=complete?{...data,task_id:f.dataset.taskId,status:'已完成'}:{...data,...f.dataset.taskId?{task_id:f.dataset.taskId}:{}};
 await saveAction(complete?'update_task':f.dataset.taskId?'update_task_details':'create_task',payload);
},true);
wsResumeDraft=function(index){
 const meta=wsDraftIndex().filter(row=>row.project_id===(projectId()||''))[index],draft=meta&&wsRead('draft:'+meta.key,null);
 if(!draft||!['schedule-task-form','schedule-complete-form'].includes(draft.form_id))return swOriginalResumeDraft(index);
 const id=draft.fields.find(field=>field.name==='task_id')?.value||'',task=id?lists('tasks').find(row=>row.id===id):null;
 if(id&&!task)return notify('原行动已不可用，请回到当前项目重新核对。',true);
 return draft.form_id==='schedule-complete-form'?swComplete(id):swTaskForm(task);
};
document.addEventListener('fde-dispose',()=>{swDisposed=true;swExample=false;});
