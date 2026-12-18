// The operations overview reads current facts; the complete archive stays available.
let obEnabled=wsRead('operations-brief',false)===true;
const obOriginal={render,overview,globalOverview,allProjects,projectContext};
const obFilter=()=>({...{query:'',status:'全部',risk:'全部'},...wsRead('operations-filter',{})});
function obSummary(project){return project?.engagement_summary||{project_id:project?.id,project_name:project?.name,endpoint:'待明确',goal:project?.context?.goal||'',status:'进行中',current:'本期目标与已有成果待核对',completed:[],risks:[],risk_level:'待核对',next_step:'和助手说明这期希望交付什么'};}
const obTone=value=>value==='受阻'||value==='risk'?'risk':value==='需关注'||value==='attention'?'attention':value==='本期完成'?'done':value==='进行中'?'active':'neutral';
function obBadge(label,tone=obTone(label)){return `<span class="ob-badge ob-tone-${tone}"><i aria-hidden="true"></i>${h(label)}</span>`;}
function obIcon(name){
 const paths={projects:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',active:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 6a8 8 0 0 1 13.3 2M4.6 16A8 8 0 0 0 18 18"/>',attention:'<path d="m10.3 4-7.1 12.3A2 2 0 0 0 5 19.3h14a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0Z"/><path d="M12 8v5m0 3h.01"/>',done:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.projects)+'</svg>';
}
function obRiskTitle(row){return row.kind==='project'?(row.status==='受阻'?'项目已受阻':'项目需要关注'):row.title||'待核对事项';}
function obRiskDetail(row){let value=row.summary||row.status||'需核对原记录';for(const prefix of [row.title,row.project_name])if(prefix&&value.startsWith(prefix))value=value.slice(prefix.length).replace(/^[：:·\s]+/,'');return value||row.status||'请核对原事项';}
function obRisks(rows,global=false){return rows.map(r=>`<li class="ob-risk ob-risk-${obTone(r.severity)}"><span class="ob-risk-marker" aria-hidden="true">${r.severity==='risk'?'!':r.severity==='unknown'?'?':'·'}</span><div class="ob-risk-copy">${global?`<span class="ob-risk-project">${h(r.project_name)}</span>`:''}<b>${h(obRiskTitle(r))}</b><p>${h(obRiskDetail(r))}</p>${r.owner?`<small>跟进人 · ${h(r.owner)}</small>`:''}</div>${r.record_id&&r.kind?`<button class="linked" data-ob-risk="${h(JSON.stringify({project_id:r.project_id||projectId(),kind:r.kind,id:r.record_id}))}">查看依据 <span aria-hidden="true">↗</span></button>`:''}</li>`).join('');}
function obContinueItems(summary){
 const start=summary.period_start_revision||state.period_start_revision||0,current=record=>!start||(record.record_revision||0)>=start,items=[],add=(id,title,detail,action)=>items.push({id,title,detail,action});
 if(['本期完成','已结束','暂停'].includes(summary.status)){const report=(state.professionals||[]).filter(current).filter(row=>row.kind==='report'&&row.current!==false).at(-1);add('closed',summary.status==='本期完成'?'本期已完成，成果与核对记录保留':summary.status==='已结束'?'项目已结束，成果与遗留事项保留':'项目已暂停，先核对恢复条件',report?'报告核对与本期状态分别保留；查看本期成果，需要继续下一期时再明确新目标。':summary.next_step||'核对遗留事项；明确开始下一期前不自动安排新实现。',report?'<button class="linked" data-ob-professional="'+h(report.id)+'">查看本期成果与核对记录 →</button>':'<button class="linked" data-mw-view="matters">核对完整事项 →</button>');return items;}
 if(summary.endpoint==='待明确'){add('goal','明确本期交付范围','调研、合同、一期交付或多期跟进，按实际约定选择。','<button class="primary" data-ob-goal>和助手明确这期目标 →</button>');return items;}
 if(['调研成果','合同与方案'].includes(summary.endpoint)){
  const next=summary.next_action||{};
  if(next.intent==='clarify_outcome')add('goal','明确本期完成条件',next.reason||next.label,'<button class="primary" data-ob-goal>和助手核对完成条件 →</button>');
  else if(next.intent==='commercial_reply')add('reply','核实方案回复',next.reason||next.label,'<button class="primary" data-ob-reply>准备向决策人核实 →</button>');
  else if(next.kind==='professional')add('professional:'+next.record_id,'查看已有报告，核对后继续',next.reason||'报告已保存，直接核对现有正文与来源，无需重复准备。','<button class="primary" data-ob-professional="'+h(next.record_id)+'">查看并核对报告 →</button>');
  else if(next.intent==='close_period')add('close-period','核对本期成果，准备收尾',next.reason,'<button class="primary" data-ob-close>核对本期是否收尾 →</button>');
  else if(['task','decision'].includes(next.kind))add(next.kind+':'+next.record_id,'继续已有'+(next.kind==='task'?'行动':'待确认事项'),next.label,'<button class="primary" data-ob-risk="'+h(JSON.stringify({project_id:projectId(),kind:next.kind,id:next.record_id}))+'">继续原事项 →</button>');
  else if((summary.risks||[]).some(row=>row.severity!=='unknown'))add('follow-up','先处理本期需要跟进的事项',next.label||summary.current,'<button class="primary" data-ob-next>和助手处理 →</button>');
  else add('professional',summary.endpoint==='调研成果'?'把调研结论整理成可交接报告':'整理方案、关键人与成本依据','使用已有记录与本人选定资料；缺少依据的结论继续待核。','<button class="primary" data-ob-professional>'+ (summary.endpoint==='调研成果'?'让助手整理调研报告 →':'让助手整理本期方案 →')+'</button>');
  return items;
 }
 const activeTasks=lists('tasks').filter(current).filter(t=>t.source_validation_id&&!['已完成','取消'].includes(t.status));
 for(const task of activeTasks)add('task:'+task.id,'提交修复并接着检查',task.title,wjButton('repair_completion',{task_id:task.id},'登记修复成果 →'));
 if(state.context?.trial_mode==='人工流程'){
  add('manual-trial','核对人工试行','用同类业务比较改动前后的等待和异常处置。','<button class="primary" data-ob-next>和助手核对试行情况 →</button>');
  return items;
 }
 const currentBuilds=builds().filter(current),checks=lists('validations').filter(current),plans=checks.filter(wfIsValidationPlan);
 for(const plan of plans)add('plan:'+plan.id,'填写这次实际检查结果',plan.name+' · 原计划和条件已带入',wjButton('validation_result',{validation_id:plan.id},'填写本次结果 →'));
 for(const build of [...currentBuilds].reverse()){
  if(plans.some(v=>wfBuildId(v)===build.id))continue;
  const actual=checks.filter(v=>wfBuildId(v)===build.id&&v.actual_run).at(-1),batch=lists('deliveries').filter(current).find(d=>wfBuildId(d)===build.id);
  if(!actual)add('build:'+build.id,'检查这次成果',build.name+' · 已固定需求与本轮范围',wjButton('validation_result',{build_id:build.id},'填写检查结果 →'));
  else if((actual.result||actual.status)==='通过'&&!batch)add('passed:'+build.id,'按已通过成果准备交接',build.name+' · 本次实际检查已登记通过',wfButton('deliver-build',build.id,'准备本次交接 →'));
  else if((actual.result||actual.status)!=='通过'&&!lists('tasks').some(t=>t.source_validation_id===actual.id&&t.status!=='取消'))add('failed:'+actual.id,'沿本次问题安排修复',actual.name+' · 原结论与证据保留',wfButton('task-from-validation',actual.id,'安排这次修复 →'));
 }
 for(const batch of lists('deliveries').filter(current).filter(d=>!['已交付','已验收','取消','撤回'].includes(d.status))){const packaged=(batch.packages||[]).length;add('delivery:'+batch.id,packaged?'记录本批真实交接回复':'核对并生成交接材料',batch.name+' · '+batch.status,packaged?wfButton('progress-delivery',batch.id,'继续原交接批次 →'):wjButton('delivery_package',{delivery_id:batch.id},'生成并核对材料 →'));}
 for(const iteration of lists('iterations').filter(current).filter(i=>!(i.builds||[]).length))add('iteration:'+iteration.id,'登记本轮成果并继续检查',iteration.name+' · 已带入约定范围',wjButton('implementation',{iteration_id:iteration.id},'登记成果 →'));
 for(const version of versions().filter(current).filter(v=>!lists('iterations').some(i=>wfRefs(i).includes(v.id))))add('version:'+version.id,['已确认','已批准'].includes(version.confirmation?.status||version.status)?'沿已确认范围安排本轮':'核对需求范围并安排本轮',version.requirement+' · '+version.name,wjButton('confirm_scope',{version_id:version.id},'核对范围并继续 →'));
 if(!items.length)add('prepare','把这次进展交给助手整理',summary.next_step||'沿本期目标核对已有成果，只补本次变化。','<button class="primary" data-ob-next>和助手接着做 →</button>');
 return items;
}
function obContinueWork(summary){
 const items=obContinueItems(summary),first=items[0],closed=['本期完成','已结束','暂停'].includes(summary.status),paused=summary.status==='暂停';
 return `<section class="ob-next ob-continue" aria-label="交付办理"><h2>${h(first.title)}</h2><p>${h(first.detail)}</p><div class="ob-continue-primary" data-ob-current="${h(first.id)}">${first.action}</div><small>${closed?paused?'已有成果与暂停依据保留；恢复前先核对约定条件。':'本期成果、核对回执与遗留事项保留，可随时查询。':'对象、固定范围和已知条件自动带入；只补这次变化。'}</small>${items.length>1?`<details class="ob-other-work"><summary>其他可继续事项 · ${items.length-1}</summary><ul>${items.slice(1).map(item=>`<li><div><b>${h(item.title)}</b><p>${h(item.detail)}</p></div>${item.action}</li>`).join('')}</ul></details>`:''}<button class="linked ob-assistant-alternative" ${closed?'data-ob-retained':'data-ob-next'}>${closed?paused?'请助手查询恢复条件 ↗':'请助手查询留存事项 ↗':'让助手帮我整理下一步 ↗'}</button></section>`;
}
// Only saved facts belong at the top. The suggested next step
// underneath them is drawn from the same guidance as the conversation.
function obCurrentState(summary){
 const {goal,endpoint,success_criteria}=summary;
 return `<section class="ob-state" aria-label="现在怎样">
  <details class="ob-goal ob-goal-fold">
   <summary class="ob-target-line ob-fact"><b>本期目标</b><span>${h(goal||'这次要交回什么尚待明确')}</span><small>完成条件</small></summary>
   <dl class="ob-agreement">
    <div><dt>本期交付</dt><dd>${h(endpoint)}</dd></div>
    <div><dt>完成条件</dt><dd>${h(success_criteria||'尚待明确，可和助手一起梳理。')}</dd></div>
   </dl>
   <button class="linked" data-ob-engagement>调整本期约定 →</button>
  </details>
 </section>`;
}
// This block is secondary to the single question shared with the conversation.
// Keep the full progress and risk register available without suggesting a second action.
function obProjectRisks(summary,guide){
 const {risks=[],status,current}=summary;
 const known=risks.filter(r=>r.severity!=='unknown'),unknown=risks.filter(r=>r.severity==='unknown');
 const latest=fmLatestChange(),waiting=guide.read_only?null:guide.brief?.waiting;
 const schedule=waiting?.resume_at?'提醒暂缓至 '+waiting.resume_at:waiting&&
  [waiting.owner?'由'+waiting.owner+'跟进':'跟进人待明确',waiting.follow_up_on&&'约定 '+waiting.follow_up_on+' 跟进',waiting.status==='等待实现'&&'等待实现'].filter(Boolean).join(' · ');
 const owner=risks.find(item=>item.summary===current)?.owner;
 const clear=['本期完成','已结束'].includes(status)?'成果、核对回执与遗留事项保留。':status==='暂停'?'暂停依据与已有成果保留，恢复前核对约定条件。':'当前没有明确登记的风险或等待事项。';
 const counts=[known.length&&known.length+' 项风险或等待',unknown.length&&unknown.length+' 项约定待明确'].filter(Boolean).join(' · ');
 return `<section class="ob-attention ob-project-attention" aria-label="需要你判断">
  ${latest&&latest!==guide.brief?.detail&&latest!==waiting?.title?`<p class="ob-latest ob-fact"><b>最近变化</b><span>${h(latest)}</span></p>`:''}
  ${waiting?`<p class="ob-wait ob-fact"><b>${waiting.resume_at?'已暂缓':'另外在等'}</b><span>${h(waiting.title)}<small> · ${h(schedule)}</small></span></p>`:''}
  <details class="ob-disclosure" data-fm-fold="progress">
   <summary>进展与风险${counts?`<small>${h(counts)}</small>`:''}</summary>
   ${current?`<p class="ob-current ob-fact"><b>当前进展</b><span>${h(current)}${owner?`<small> · ${h(owner)}</small>`:''}</span></p>`:''}
   ${known.length?`<ul class="ob-risk-list">${obRisks(known)}</ul>`:`<p class="ob-empty-note">${h(clear)}</p>`}
   ${unknown.length?`<ul class="ob-risk-list ob-unknown" aria-label="本期约定待明确">${obRisks(unknown)}</ul>`:''}
  </details>
 </section>`;
}
function obProjectBrief(archive=''){
 const p=state.active_project,s=obSummary({...p,context:state.context,engagement_summary:state.engagement_summary}),facts=s.completed||[],fold='project:'+p.id;
 return `<section class="ob-overview ob-project-overview ob-focused" aria-label="本期项目运营摘要">
 <header class="ob-heading">
  <div>
   <p class="ob-eyebrow">${wsMode==='demo'?'演示空间 · 模拟项目':'个人空间'} <span>/</span> 项目概况</p>
   <div class="ob-project-title"><h1>${h(p.name)}</h1>
   <div class="ob-heading-meta">${obBadge(s.status)}${['受阻','需关注'].includes(s.risk_level)?obBadge(s.risk_level):''}${s.cycle_name?`<span>${h(s.cycle_name)}</span>`:''}</div></div>
  </div>
  <div class="ob-heading-actions"></div>
 </header>
 <div class="ob-focus-grid">
  ${obCurrentState(s)}
  <section aria-label="接着做工作台">${fmProject('','',true)||obProjectRisks(s,{})}</section>
 </div>
 <details class="ob-support ob-disclosure fm-delivery" data-ob-fold="${h(fold)}" ${wsRead('ob-fold:'+fold,false)?'open':''}><summary>交付办理与留存记录${s.endpoint&&s.endpoint!=='待明确'?`<small>${h(s.endpoint)}</small>`:''}</summary>
 ${obContinueWork(s)}<div class="ob-project-grid"><section class="ob-saved-facts"><h2>已登记进展</h2>${facts.length?'<ul class="ob-facts">'+facts.map(f=>'<li><span aria-hidden="true">✓</span>'+h(f)+'</li>').join('')+'</ul>':'<p class="ob-empty-note">尚未登记成果，可以先告诉助手本次发生了什么。</p>'}</section></div><footer class="ob-quick-links"><button class="linked" data-view="files">查看项目资料 →</button><button class="linked" data-view="all_projects">返回全部项目 →</button></footer>${archive}</details></section>`;
}
function obMetrics(summaries){
 const attention=summaries.filter(s=>['受阻','需关注'].includes(s.risk_level)).length,complete=summaries.filter(s=>['本期完成','已结束'].includes(s.status)).length,ongoing=summaries.filter(s=>s.status==='进行中').length;
 const tiles=[['projects','全部项目',summaries.length,'当前空间未归档项目','data-ob-list-filter="all"'],['active','进行中',ongoing,'本期尚在推进','data-ob-status-preset="进行中"'],['attention','需要介入',attention,'已登记受阻或需关注','data-ob-list-filter="attention"'],['done','已登记收尾',complete,'本期完成或项目结束','data-ob-list-filter="closed"']];
 return `<div class="ob-totals" aria-label="项目关键数字">${tiles.map(([icon,label,count,detail,action])=>`<button class="ob-metric ob-metric-${icon}" ${action}><i class="ob-metric-icon">${obIcon(icon)}</i><span>${label}</span><b>${count}<em>个</em></b><small>${detail}</small></button>`).join('')}</div>`;
}
function obStatusChart(summaries){
 const tones={进行中:'active',本期完成:'done',暂停:'paused',已结束:'ended'},rows=Object.entries(tones).map(([status,tone])=>({status,tone,count:summaries.filter(s=>s.status===status).length})),other=summaries.filter(s=>!Object.hasOwn(tones,s.status)).length;if(other)rows.push({status:'待核对',tone:'unknown',count:other});
 const label=rows.map(r=>r.status+' '+r.count+' 个').join('；');let offset=0;
 const ring=rows.filter(r=>r.count).map(r=>{const length=r.count/Math.max(1,summaries.length)*289.03,part=`<circle class="ob-ring-${r.tone}" cx="60" cy="60" r="46" fill="none" stroke-width="12" stroke-dasharray="${length} ${289.03-length}" stroke-dashoffset="${-offset}"/>`;offset+=length;return part;}).join('');
 return `<section class="ob-distribution" aria-label="项目本期状态图"><div class="ob-section-heading"><div><h2>本期状态分布</h2><p>当前空间 · 全部 ${summaries.length} 个未归档项目</p></div></div><div class="ob-chart-content"><div class="ob-donut"><svg viewBox="0 0 120 120" role="img" aria-label="${h(label)}"><circle cx="60" cy="60" r="46" fill="none" stroke="#e9edf3" stroke-width="12"/><g transform="rotate(-90 60 60)">${ring}</g></svg><span><b>${summaries.length}</b><small>个项目</small></span></div><ul class="ob-status-legend">${rows.map(r=>`<li><button ${r.tone==='unknown'?'data-ob-list-filter="all"':'data-ob-status-preset="'+h(r.status)+'"'}><span class="ob-legend-dot ob-legend-${r.tone}" aria-hidden="true"></span><span>${h(r.status)}</span><b>${r.count}</b></button></li>`).join('')}</ul></div><div class="ob-status-bar" aria-hidden="true">${summaries.length?rows.filter(r=>r.count).map(r=>`<span class="ob-bar-${r.tone}" style="width:${r.count/summaries.length*100}%"></span>`).join(''):'<span class="ob-bar-empty"></span>'}</div><p class="ob-chart-note">状态占比用于比较项目数量。风险可与任一状态重叠，另在「优先介入」核对。</p></section>`;
}
function obPriorityCards(priority,summaries){
 return `<section class="ob-attention ob-priority ob-focused-priority"><div class="ob-section-heading"><div><h2><i class="ob-section-icon">${obIcon('attention')}</i>优先介入</h2><p>先处理已登记的阻塞与等待 · 显示 ${Math.min(priority.length,3)} / ${priority.length} 个项目</p></div><button class="linked" data-ob-review>请助手梳理 ↗</button></div>${priority.length?'<div class="ob-priority-cards">'+priority.slice(0,3).map((r,index)=>{const summary=summaries.find(s=>s.project_id===r.project_id),tone=obTone(r.severity);return `<article class="ob-priority-card ob-priority-${tone}"><div class="ob-priority-top"><span class="ob-priority-number">${String(index+1).padStart(2,'0')}</span>${obBadge(r.severity==='risk'?'受阻':'需关注',tone)}</div><button class="ob-priority-project" data-open-project="${h(r.project_id)}">${h(r.project_name)}</button><h3>${h(obRiskTitle(r))}</h3><p title="${h(obRiskDetail(r))}">${h(obRiskDetail(r))}</p><div class="ob-priority-next"><small>下一步</small>${fmCard(r.project_id,true)||'<span>'+h(summary?.next_step||'核对原事项与处理安排')+'</span>'}</div>${r.record_id&&r.kind?`<button class="linked" data-ob-risk="${h(JSON.stringify({project_id:r.project_id,kind:r.kind,id:r.record_id}))}">查看依据与办理 →</button>`:'<button class="linked" data-open-project="'+h(r.project_id)+'">进入项目核对 →</button>'}</article>`;}).join('')+'</div>':'<div class="ob-clear-state"><i>'+obIcon('done')+'</i><div><b>当前没有明确登记的风险</b><p>本期目标与完成条件待明确的项目，可从项目目录继续核对。</p></div></div>'}${priority.length>3?`<button class="linked ob-more-priority" data-ob-list-filter="attention">查看全部 ${priority.length} 个需关注项目 →</button>`:''}</section>`;
}
function obProjectCards(rows){return `<div class="ob-project-cards" aria-label="项目重点卡片">${rows.map(s=>`<article class="ob-project-card ob-card-tone-${obTone(s.risk_level)}" data-ob-project-card="${h(s.project_id)}"><div class="ob-project-card-top">${obBadge(s.status)}${typeof trPinButton==='function'?trPinButton(s.project_id):''}</div><button class="ob-project-card-name" data-open-project="${h(s.project_id)}">${h(s.project_name)}</button><p class="ob-card-goal" title="${h(s.goal||'本期目标待明确')}">${h(s.goal||'本期目标待明确')}</p><div class="ob-card-current">${s.risk_level==='暂未发现'?'':obBadge(s.risk_level)}<p title="${h(s.current)}">${h((s.current||'').replace(/^本期已完成 · /,''))}</p></div>${fmCard(s.project_id)}<footer><span>${h(s.endpoint)}</span><button class="linked" data-ob-project-agent="${h(s.project_id)}">和助手处理 →</button></footer></article>`).join('')}</div>`;}
function obProjectRows(rows,compact=false){return rows.map(s=>`<tr data-ob-project-row="${h(s.project_id)}"><td><div class="ob-project-name"><button class="name-button" data-open-project="${h(s.project_id)}">${h(s.project_name)}</button>${typeof trPinButton==='function'?trPinButton(s.project_id):''}</div><p class="ob-table-goal" title="${h(s.goal||'本期目标待明确')}">${h(s.goal||'本期目标待明确')}</p>${compact?`<small>${h(s.endpoint)}</small>`:''}<details class="ob-row-detail"><summary>完整摘要</summary><dl><dt>本期目标</dt><dd>${h(s.goal||'本期目标待明确')}</dd><dt>当前重点</dt><dd>${h(s.current)}</dd><dt>下一步</dt><dd>${h(projects().find(row=>row.id===s.project_id)?.method_guidance?.focus?.title||s.next_step)}</dd></dl></details></td>${!compact?`<td class="ob-endpoint">${h(s.endpoint)}</td>`:''}<td>${obBadge(s.status)}</td><td><div class="ob-table-focus"><p class="ob-table-current" title="${h(s.current)}">${h(s.current)}</p>${obBadge(s.risk_level)}${!s.available?'<small>原件位置不可用，管理记录仍保留。</small>':''}</div></td><td class="ob-table-next"><p title="${h(projects().find(row=>row.id===s.project_id)?.method_guidance?.focus?.title||s.next_step)}">${h(projects().find(row=>row.id===s.project_id)?.method_guidance?.focus?.title||s.next_step)}</p>${fmCard(s.project_id,true)}<button class="linked" data-ob-project-agent="${h(s.project_id)}">和助手处理 <span aria-hidden="true">→</span></button></td></tr>`).join('');}
function obProjectTable(rows,compact=false){return `<div class="table-wrap ob-table-wrap"><table class="ob-project-table ${compact?'ob-compact-table':''}"><thead><tr><th>项目与本期目标</th>${!compact?'<th>交付终点</th>':''}<th>本期状态</th><th>当前重点</th><th>下一步</th></tr></thead><tbody>${obProjectRows(rows,compact)||`<tr><td colspan="${compact?4:5}"><div class="ob-table-empty"><b>没有匹配的项目</b><p>调整筛选条件，或清除筛选查看全部项目。</p><button class="outline-button" data-ob-clear-filters>清除筛选</button></div></td></tr>`}</tbody></table></div>`;}
function obPortfolioBrief(directory=false){
 const all=projects(),filter=obFilter(),summaries=all.map(p=>({...obSummary(p),available:p.available!==false})),insights=portfolio.portfolio_insights||{},risks=(insights.risks||summaries.flatMap(s=>(s.risks||[]).map(r=>({...r,project_id:s.project_id,project_name:s.project_name})))).filter(r=>r.severity!=='unknown').sort((a,b)=>(a.severity==='risk'?0:1)-(b.severity==='risk'?0:1)),priority=[],seen=new Set();
 for(const r of risks)if(!seen.has(r.project_id)){priority.push(r);seen.add(r.project_id);}
 const order=new Map((portfolio.method_focus||[]).map((p,i)=>[p.project_id,i]));
 priority.sort((a,b)=>(order.get(a.project_id)??Infinity)-(order.get(b.project_id)??Infinity));
 const matches=s=>(!filter.query||[s.project_name,s.goal,s.endpoint].join(' ').toLowerCase().includes(filter.query.toLowerCase()))&&(filter.status==='全部'||filter.status==='已收尾'&&['本期完成','已结束'].includes(s.status)||s.status===filter.status)&&(filter.risk==='全部'||filter.risk==='需要关注'&&['受阻','需关注'].includes(s.risk_level)||filter.risk==='目标待核对'&&s.endpoint==='待明确');
 const rows=summaries.filter(matches),active=!!filter.query||filter.status!=='全部'||filter.risk!=='全部',rank=s=>(s.risk_level==='受阻'?0:s.risk_level==='需关注'?1:2)+(['本期完成','已结束'].includes(s.status)?3:0),shortRows=[...summaries].sort((a,b)=>rank(a)-rank(b)).slice(0,5);
 const heading=`<header class="ob-heading"><div><p class="ob-eyebrow">${wsMode==='demo'?'演示空间 · 模拟项目':'个人空间'} <span>/</span> 项目运营</p><h1>${directory?'全部项目':'工作总览'}</h1><p class="ob-intro">${directory?'比较各项目的本期目标、进展与待办，进入项目继续处理。':'先看哪些项目需要你介入，再决定今天推进什么。'}</p></div><div class="ob-heading-actions"><button class="outline-button" data-ob-agent>回到全局对话</button><button class="primary" data-ws-add-project>添加项目 <span aria-hidden="true">＋</span></button></div></header>`;
 const error=portfolioError?'<p class="ob-error" role="alert">全局记录读取不完整：'+h(portfolioError)+'</p>':'';
 const empty=!all.length?`<section class="ob-empty"><span class="ob-empty-symbol" aria-hidden="true">＋</span><h2>从一个项目开始</h2><p>添加项目后，就能在这里比较目标、进展和需要你介入的事项。</p><button class="primary" data-ws-add-project>添加第一个项目</button></section>`:'';
 const home=`${obMetrics(summaries)}${error}${all.length?`<div class="ob-portfolio-visual">${obPriorityCards(priority,summaries)}${obStatusChart(summaries)}</div><section class="ob-project-list ob-visible-projects"><div class="ob-section-heading"><div><h2>项目速览</h2><p>优先展示需要关注的项目 · ${shortRows.length} / ${all.length} 个项目</p></div><button class="linked" data-view="all_projects">查看全部项目 →</button></div>${obProjectCards(shortRows)}<details class="ob-project-table-details"><summary>完整表格 · ${shortRows.length} 个项目</summary>${obProjectTable(shortRows,true)}</details></section><details class="ob-support ob-portfolio-support" data-ob-fold="workspace" ${wsRead('ob-fold:workspace',false)?'open':''}><summary>统计口径与待明确项 <small>${all.length} 个项目</small></summary><p>${summaries.filter(s=>s.endpoint==='待明确').length} 个项目的本期交付终点尚待明确，单列核对。进行中、本期完成、暂停和已结束互斥；需要介入与收尾状态可以重叠。项目状态来自已保存记录，不代表行动完成率或交付百分比。</p></details>`:empty}`;
 const filters=`<div class="ob-directory-toolbar"><div class="ob-status-tabs" aria-label="按本期状态筛选">${['全部','进行中','本期完成','暂停','已结束'].map(status=>`<button class="${filter.status===status?'is-active':''}" aria-pressed="${filter.status===status}" data-ob-status-preset="${h(status)}">${h(status)} <b>${status==='全部'?all.length:summaries.filter(s=>s.status===status).length}</b></button>`).join('')}</div><div class="ob-filters"><input type="search" data-ob-search aria-label="搜索运营项目" value="${h(filter.query)}" placeholder="搜索项目名称、本期目标或交付类型"><label>本期状态<select data-ob-status>${['全部','进行中','本期完成','暂停','已结束',...(filter.status==='已收尾'?['已收尾']:[])].map(v=>`<option ${filter.status===v?'selected':''}>${v}</option>`).join('')}</select></label><label>关注范围<select data-ob-risk-filter>${['全部','需要关注','目标待核对'].map(v=>`<option ${filter.risk===v?'selected':''}>${v}</option>`).join('')}</select></label></div><div class="ob-filter-result" role="status"><span>匹配 <b>${rows.length}</b> / ${all.length} 个项目</span>${active?`<span class="ob-active-filters">当前筛选：${h([filter.query?'“'+filter.query+'”':'',filter.status!=='全部'?filter.status:'',filter.risk!=='全部'?filter.risk:''].filter(Boolean).join(' · '))}</span><button class="linked" data-ob-clear-filters>清除筛选</button>`:'<span class="ob-muted">显示当前空间全部项目</span>'}</div></div>`;
 return `<section class="ob-overview ${directory?'ob-directory':'ob-portfolio ob-focused'}" aria-label="全局项目运营摘要">${heading}${directory?error+filters+(all.length?rows.length?obProjectCards(rows)+'<details class="ob-project-table-details"><summary>完整项目表格 · '+rows.length+' 个项目</summary>'+obProjectTable(rows)+'</details>':obProjectTable(rows):empty):home}<p class="ob-boundary">进度来自当前空间已保存的本期记录。收尾状态与遗留风险分别显示，不以行动完成率推断交付进度。</p></section>`;
}
function obArchive(title,body){return `<details class="ob-archive"><summary>${h(title)}</summary>${body}</details>`;}
overview=function(){return obEnabled?obProjectBrief(obArchive('详细记录与单独办理',obOriginal.overview())):fmProject()+obOriginal.overview();};
projectContext=function(){return obEnabled?'':obOriginal.projectContext();};
globalOverview=function(){return obEnabled?obPortfolioBrief(false)+obArchive('展开完整工作总览',obOriginal.globalOverview()):obOriginal.globalOverview();};
allProjects=function(){return obEnabled?obPortfolioBrief(true)+obArchive('展开项目目录与原始摘要',obOriginal.allProjects()):obOriginal.allProjects();};
function obOpenEngagement(){
 if(!requireProject())return;const c=state.context||{};
 show('这期做到哪里算完成',`<p>只说明当前约定。调研或合同可以作为这期终点，不要求补齐后续开发页面。</p><form id="ob-engagement-form" data-type="update_engagement"><div class="form-grid">${select('delivery_endpoint','这期交付到哪里',['待明确','调研成果','合同与方案','一期智能体交付','持续迭代'],c.delivery_endpoint||'待明确',false)}${select('trial_mode','试行方式（可选）',['待明确','软件实现','人工流程'],c.trial_mode||'待明确',false)}${input('cycle_name','本期名称（可选）',c.cycle_name||'',false)}${area('engagement_goal','这期要交付什么',c.engagement_goal||c.goal||'',false)}${area('success_criteria','看到什么算完成',c.success_criteria||'',false)}<details class="form-field wide"><summary>本期状态与收尾</summary><label class="check-line"><input type="checkbox" name="start_new_period" value="true">明确开始新一期，原成果保留为往期。</label><p class="small">仅修改本期名称或调整本期内容时，无需选择。</p>${select('engagement_status','本期状态',['进行中','本期完成','暂停','已结束'],c.engagement_status||'进行中')}${area('evidence','本次变更或收尾依据','',true)}<label class="check-line"><input type="checkbox" name="confirmed" value="true">我已核对本期状态与收尾依据。</label></details></div><div id="form-error" class="form-error" hidden></div><button class="primary" type="submit">保存本期约定</button></form>`,'PROJECT OUTCOME');
 const evidence=dialog.querySelector('[name=evidence]');evidence.required=false;
}
const obHandoverRequest='请只读整理本项目的接手摘要。用五行写清本期约定、最近变化和证据、当前最重要的判断、还在等谁何时跟进、下次看到什么结果才能继续。没有依据就注明待核实。附一句可直接使用的跟进提问，仅供我核对，不代发或修改记录。';
async function obAgent(text='',id='',selection={}){
 dwPersistInlineDraft();wsSaveDraft();if(id&&(id!==projectId()||isGlobal())){view='overview';await loadProject(id);}
 if(id&&(id!==projectId()||isGlobal()))return notify('未能打开所选项目，请重新选择。',true);
 const context=pcContext();if(!hostBridge?.onProjectChat)return notify('当前宿主对话尚未连接，请从顶部返回 Agent。',true);
 if(context.scope==='workspace'){
  if(Object.keys(selection).length)return notify('请先选择这条记录所属的项目。',true);
  return hostBridge.onProjectChat({...context,main_view:true,...text?{draft_request:'workspace-review:'+Date.now()+':'+Math.random(),draft_text:text}:{}})
 }
 const requestType=text===obHandoverRequest||selection.discussion_only?'discussion:':'operations:';
 hostBridge.onProjectChat({...context,main_view:true,...text?{draft_request:requestType+Date.now()+':'+Math.random(),draft_text:text,kind:'project'}:{},...selection});
}
function obRefreshChrome(){
 const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');frame?.classList.toggle('ob-summary-mode',obEnabled&&dwLayout==='full'&&['home','all_projects','overview'].includes(view));
 if(!main||dwLayout!=='full'||!obEnabled||isGlobal())return;
 for(const toolbar of main.querySelectorAll(':scope > .record-toolbar')){if(toolbar.closest('.ob-record-tools'))continue;const details=document.createElement('details');details.className='ob-record-tools';details.innerHTML='<summary>新增或单独办理</summary>';toolbar.before(details);details.append(toolbar);}
}

render=function(){obOriginal.render();obRefreshChrome();};
document.addEventListener('fde-open-operations',async event=>{if(busy)return notify('本次办理正在保存，请稍后切换。',true);dwPersistInlineDraft();wsSaveDraft();obEnabled=true;wsWrite('operations-brief',true);dwLayout='full';wsWrite('layout','full');if(dialog.open)dialog.close();const id=event.detail?.project_id;if(id){mwCache.delete(mwKey(id));if(!projects().some(p=>p.id===id))await refreshPortfolio();if(!projects().some(p=>p.id===id))return notify('此项目不在当前空间，请重新选择。',true);view=event.detail?.view||'overview';await loadProject(id);}else{fwScreen='';view='home';await refreshPortfolio();render();}});
document.addEventListener('fde-add-project',()=>{if(busy)return;wsSaveDraft();wsAddProject();});
document.addEventListener('input',event=>{if(!event.target.matches?.('[data-ob-search]'))return;const f=obFilter();f.query=event.target.value;wsWrite('operations-filter',f);const start=event.target.selectionStart;render();const input=document.querySelector('[data-ob-search]');input?.focus();input?.setSelectionRange(start,start);});
document.addEventListener('change',event=>{const n=event.target;if(!n.matches?.('[data-ob-status],[data-ob-risk-filter]'))return;const f=obFilter();f[n.hasAttribute('data-ob-status')?'status':'risk']=n.value;wsWrite('operations-filter',f);render();});
document.addEventListener('click',async event=>{
 const b=event.target.closest?.('button');
 if(!b)return;
 const tools=b.closest(':is(.fw-reading,.ob-project-overview) .od-page-tools[open]');
 if(tools){tools.open=false;tools.querySelector('summary').focus({preventScroll:true});}
 if(!Object.keys(b.dataset).some(k=>k.startsWith('ob')))return;
 event.preventDefault();event.stopImmediatePropagation();if(busy)return;try{
 if(b.hasAttribute('data-ob-clear-filters')){wsWrite('operations-filter',{query:'',status:'全部',risk:'全部'});render();return;}
 if(b.hasAttribute('data-ob-status-preset')){const f={...(view==='all_projects'?obFilter():{query:'',status:'全部',risk:'全部'}),status:b.dataset.obStatusPreset};wsWrite('operations-filter',f);view='all_projects';render();return;}
 if(b.hasAttribute('data-ob-list-filter')){const kind=b.dataset.obListFilter;wsWrite('operations-filter',{query:'',status:kind==='closed'?'已收尾':'全部',risk:kind==='attention'?'需要关注':'全部'});view='all_projects';render();return;}
 if(b.hasAttribute('data-ob-brief'))return obAgent(obHandoverRequest);
 if(b.hasAttribute('data-ob-agent'))return obAgent();
 if(b.hasAttribute('data-ob-reply'))return obAgent('请核对本期方案的版本、范围和已登记回复，沿原决定起草一句给有权人的核实问题，说明缺什么依据。不要代发、代替答复或自动登记。');
 if(b.hasAttribute('data-ob-goal'))return obAgent('请先查询当前项目已有目标、资料和推进记录，帮我明确这期要交回什么、什么条件下算完成。复用已知内容，只问当前缺少的必要问题；能整理时准备本期目标候选供我核对，不自动确认范围、客户批准或项目完成。');
 if(b.hasAttribute('data-ob-review')){
  if(b.closest('.fw-dashboard'))return obAgent('请只读查询当前空间全部项目，用总览的优先顺序帮我安排今天的工作。先用一句话注明覆盖范围。只讲最需要我处理的一件事、影响的承诺和日期、今天能做什么。另列最多两件跟进，各用一行。同样紧要时让我选，不替我决定。已暂缓或未到约定日的不提前催办，没有紧急事项就说明。不逐个项目汇报，不修改记录。');
  return obAgent('请只读汇总当前空间所有项目的本期目标、进展和主要风险，按需要本人介入的优先级说明来源项目、依据和下一步；未知目标单列，不把没有开发或部署当风险。');
 }
 if(b.hasAttribute('data-ob-next')&&state.method_guidance?.coach){
  const {kind,record_id}=state.method_guidance.focus;
  return obAgent(state.method_guidance.coach.request,'',record_id?{kind,record_id}:{});
 }
 if(b.hasAttribute('data-ob-next'))return obAgent('请先查当前项目本期目标和已保存事实，沿最需要处理的原事项继续准备；只补本次缺项，能合并的准备放一份候选，需要事实或取舍时只问必要问题。不要代替本人确认实际结果或收尾。');
 if(b.hasAttribute('data-ob-retained'))return obAgent('本次只读查询当前项目已保存的'+(state.engagement_summary?.status==='暂停'?'暂停依据、恢复条件、已有成果与遗留事项':'本期结论、留存成果、核对回执与遗留事项')+'，说明原记录及仍待核实的问题。只查询和解释，不生成变更候选，不修改项目状态，不自动准备下一期或恢复项目。');
 if(b.dataset.obProjectAgent)return obAgent('',b.dataset.obProjectAgent);
 if(b.hasAttribute('data-ob-engagement'))return obOpenEngagement();
 if(b.hasAttribute('data-ob-professional')){if(!b.dataset.obProfessional)return await prAsk('report');dwPersistInlineDraft();wsSaveDraft();if(b.dataset.obProfessional)prSetSelection({kind:'all',history:false,id:b.dataset.obProfessional});view='professional';render();return;}
 if(b.hasAttribute('data-ob-close'))return await prCloseRequest();
 if(b.dataset.obRisk){const r=JSON.parse(b.dataset.obRisk);dwPersistInlineDraft();wsSaveDraft();view='overview';if(r.project_id!==projectId())await loadProject(r.project_id);if(['project','engagement','goal','criteria','engagement_evidence'].includes(r.kind))return obOpenEngagement();if(r.kind==='files')return show('核对项目原件位置',`<p>当前项目：${h(state.active_project.name)}</p><p>${h(state.active_project.root)}</p><p>原件位置暂不可用，管理记录仍保留。请连接原磁盘，或指定移动后的原位置重新核对。</p><button class="outline-button" data-rebind="${h(projectId())}">重新定位项目原件</button>`,'PROJECT LOCATION');if(r.kind==='output')return show('核对待处理文件输出',outputWarnings()||'<p>当前没有待重试的输出，请重新读取项目记录核对。</p>','PENDING OUTPUTS');if(!wsKindRecords()[r.kind]?.some(row=>row.id===r.id))return notify('原记录已变化，请重新读取后核对。',true);return wsTimeline(r.kind,r.id);}
 }catch(error){notify(error.message,true);}},true);
document.addEventListener('submit',async event=>{const f=event.target;if(f.id!=='ob-engagement-form')return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;const p=Object.fromEntries(new FormData(f));p.confirmed=p.confirmed==='true';p.start_new_period=p.start_new_period==='true';if(!p.evidence&&!['本期完成','已结束','暂停'].includes(p.engagement_status))p.evidence='本人调整本期目标与结束条件，未认定本期完成。';await saveAction('update_context',p);},true);

document.addEventListener('change',event=>{if(event.target.matches?.('#ob-engagement-form [name=start_new_period]')&&event.target.checked){const status=dialog.querySelector('[name=engagement_status]');if(status)status.value='进行中';}});

// Reading details are local presentation state, scoped by workspace and project.
document.addEventListener('toggle',event=>{const node=event.target;if(node.matches?.('details[data-ob-fold]'))wsWrite('ob-fold:'+node.dataset.obFold,node.open);},true);
