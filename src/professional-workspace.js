// Professional outputs share the original project, sources and reviewed write path.
const prOriginalRender=render,prCache=new Map();let prDisposed=false;
const prKinds={report:'业务报告',stakeholder:'关键人台账',scenario:'场景比较',estimate:'成本估算'};
const prRequests={report:{title:'请助手写报告',detail:'调研结论、方案、周报或交接说明',request:'请根据本期目标、已有记录和本人选定资料制作业务报告。先明确报告用途与读者，引用来源，区分事实、判断和待核项；把正文做成 professional_report 候选供本人核对，保留 Markdown 与 HTML 阅读稿。'},stakeholder:{title:'梳理关键人',detail:'谁负责、谁决定、下一次找谁',request:'请按已有项目事实梳理关键人台账，区分角色、职责、影响与决定权限，给出下一次沟通动作及来源。整理为 professional_stakeholder 候选；未有本人核实证据的决定权限必须待核实，不把联系人当成批准人。'},scenario:{title:'比较场景',detail:'统一评分依据，比较收益与实施条件',request:'请结合本期目标比较候选业务场景，先明确评价标准、权重、各项评分及来源和未知项。使用 professional_scenario 候选与服务端计算，不自行把排序当作选择决定。'},estimate:{title:'估算成本',detail:'人力、调用、运维及一次性投入',request:'请根据已知范围准备成本估算，列明数量、单价、币种、计费周期、预备费和来源；未知价格保留待核。用 professional_estimate 候选与服务端计算，区分内部估算和客户报价，不自动承诺价格或合同条件。'}};
headings.professional=['专业成果','让助手准备报告、关键人、场景比较和成本估算，在这里核对正文与依据。'];
prRequests.meeting={title:'整理会议纪要',detail:'事实、待决定与行动候选分别核对',request:'请先读取当前项目、本期目标、原行动和待决定事项，只使用我已明确选定或上传的会议材料。材料尚未提供时先请我选择，不扫描目录或按正文里的路径扩展读取。将纪要按会议范围、已有事实、尚未决定的问题、行动草案、下一次核对整理为 professional_report 候选，引用来源。建议行动关联原对象；已有行动可准备调整安排候选，正式客户决定沿原记录人工确认，不自动标记批准、完成、运行或交付。先列候选，核对后再同批保存。'};
wsViewNames.professional='专业成果';odNames.professional='专业成果';odGuides.professional=headings.professional[1];
if(!odProjectViews.includes('professional'))odProjectViews.push('professional');
function prKey(){return wsMode+':'+projectId();}
function prEntry(){return prCache.get(prKey());}
function prSelection(){return {kind:'all',history:false,id:'',...wsRead('professional-selection:'+projectId(),{})};}
function prSetSelection(change){wsWrite('professional-selection:'+projectId(),{...prSelection(),...change});}
function prRecords(){const rows=prEntry()?.data?.items||state.professionals||[];return Array.isArray(rows)?rows:[];}
function prSources(item){return Array.isArray(item.source_refs)?item.source_refs:[];}
function prReviewed(item){return item.kind==='report'&&item.review?.record_id===item.id&&item.review.version===item.version;}
function prOutcomeType(){return {'调研成果':'调研报告','合同与方案':'交付方案'}[state.engagement_summary?.endpoint];}
function prOutcome(item){return state.engagement_summary?.outcome_reports?.find(row=>row.id===item.id&&row.version===item.version);}
function prPrepareOutcome(item){
 const type=prOutcomeType();
 if(!type||!item||item.current===false||item.kind!=='report'||state.engagement_summary.status!=='进行中')return notify('本期约定或版本已变化，请重新读取。',true);
 const revise=prOutcome(item)||(!item.practice&&!item.period_snapshot&&!item.report_type);
 const how=revise?'沿所选报告修订为新版本，保留历史正文和核对回执。':'保留所选工作成果，另拟一份独立报告，引用所选版本及其原始依据。';
 return obAgent('请把所选版本中有依据的内容整理成本期'+type+'。'+how+'先对照本期目标与完成条件，缺少来源就问我。请把报告用途 report_type 明确为「'+type+'」，用 source_refs 关联来源，把已有事实写进 body，省略 practice，只准备候选供我核对，不代为交付、验收或收尾。','',{kind:'professional',record_id:item.id});
}
function prCloseRequest(){return obAgent('请先查询当前项目本期目标、完成条件、报告本人核对回执及尚未完成的事项。沿现有成果准备本期收尾确认卡，只填写已有事实和依据，缺少依据就明确指出；由我在卡片中核对后保存。不要自动确认本期完成，不把报告核对当作客户批准、签署或交付。');}
function prReportReview(item){
 if(item.kind!=='report')return '';
 const reviewed=prReviewed(item),summary=state.engagement_summary||{},closed=['本期完成','已结束','暂停'].includes(summary.status),currentPeriod=!(summary.period_start_revision||state.period_start_revision)||(item.record_revision||0)>=(summary.period_start_revision||state.period_start_revision);
 const type=prOutcomeType(),outcome=prOutcome(item),active=item.current!==false&&!closed;
 const purpose=outcome?'本期'+type+(outcome.sourced?'':' · 待补来源'):item.practice?'工作方法成果':item.report_type||'用途未指定';
 const prepare=type&&active&&!outcome?.sourced?'<button class="linked" data-pr-outcome="'+h(item.id)+'">'+(outcome?'请助手补充来源':'整理成本期'+type)+' →</button>':'';
 const next=reviewed&&outcome?.sourced&&active&&currentPeriod&&summary.next_action?.intent==='close_period'?'<button class="outline-button" data-pr-close>核对本期是否收尾 →</button>':'';
 const check=outcome?.sourced?'已核对本期'+type+' v'+item.version:item.practice?'已核对本版工作成果':'已核对这份报告';
 return `<section class="pr-authority pr-report-review" aria-label="报告本人核对"><div><b>${h(purpose)} · ${reviewed?'本人已核对 v'+h(item.version):'本版正文待本人核对'}</b><p>${reviewed?'核对回执与这一版正文对应。未决项继续保留，不代表客户批准、签署或交付。':'核对正文、来源与待核实问题后，可直接登记，无需另建复核行动。'}</p><small>${closed?'本期状态已登记，报告核对与客户批准仍分别保留。':type&&!outcome?'本版仅供参考，核对后不会计作本期'+type+'。':reviewed?'正文原件保留原版本，核对回执另存管理记录。':'点击表示你已核对这一版，不会自动修改行动或本期状态。'}</small>${prepare}</div>${!reviewed&&item.current!==false?'<button class="outline-button" data-pr-review="'+h(item.id)+'">'+h(check)+'</button>':next}</section>`;
}
function prSourceIdentity(source){return source.record_id?{record_id:source.record_id}:source.source_id?{source_id:source.source_id}:{path:source.path};}
function prPreviewablePath(source){return typeof source.path==='string'&&source.path&&!/^(?:[\\/]|[a-z]:)/i.test(source.path)&&!source.path.split(/[\\/]/).includes('..')&&source.origin!=='native_reference';}
function prSourceList(item){return prSources(item).map(source=>`<li><span>${h(source.name||source.path||source.record_id||source.source_id||'已登记来源')}</span>${source.kind?'<small>'+h(source.kind)+'</small>':''}${prPreviewablePath(source)?sourceButton(source.path,'预览原件'):source.path?'<small>已选外部资料 · 仅作来源定位</small>':''}</li>`).join('')||'<li>尚无登记来源；请核对后补充。</li>';}
function prAuthority(item){const person=item.stakeholder;if(!person)return '';return `<section class="pr-authority"><div><b>决定权限 · ${h(person.authority_status||'待核实')}</b><p>${h(person.decision_scope||'决定范围待明确')}</p><small>${h([person.organization,person.role,person.responsibility].filter(Boolean).join(' · '))}</small><p>接下来：${h(person.next_action||'待安排')}</p><small>${h(person.authority_evidence||person.authority_note||'联系和影响关系不代表有权批准。')}</small></div>${item.current!==false&&person.authority_status!=='已核实'?'<button class="outline-button" data-pr-verify="'+h(item.id)+'">本人核对权限</button>':''}</section>`;}
function prNarrative(item){
 let body=item.practice?item.body:(item.content_body??item.body??''),first=/^#[ \t]+([^\n]+)\n+/.exec(body);
 const comparable=value=>String(value).replace(/草稿|[\s#（）()·-]/g,'');
 if(first&&comparable(first[1])===comparable(item.title))body=body.slice(first[0].length);
 return body;
}
function prBody(item){
 const narrative=prNarrative(item),renderText=value=>odDocument(item.path||'成果.md',value);
 if(item.result)return renderText(item.structured_body||item.document_body||item.body||'')+(narrative?'<details class="pr-narrative"><summary>补充说明正文</summary>'+renderText(narrative)+'</details>':'');
 if(item.stakeholder)return narrative?'<details class="pr-narrative"><summary>补充说明正文</summary>'+renderText(narrative)+'</details>':'';
 return renderText(narrative||'正文尚未提供，请核对已保存文件。');
}
function prReading(item){
 if(!item)return `<section class="pr-reading pr-empty"><h2>从已有资料准备一份成果</h2><p>选上方一项交给项目助手；助手先整理候选，你在原项目核对后保存。这里保留正文、版本和来源。</p></section>`;
 return `<section class="pr-reading" aria-label="专业成果正文"><header class="pr-reading-heading"><div><p>${h(fmTopics[item.practice?.type]||prKinds[item.kind]||item.kind)} · v${h(item.version)}${item.current===false?' · 历史版本':''}</p><h2>${h(item.title)}</h2><small>${h(item.summary||'')}</small></div>${item.current!==false?'<button class="linked" data-pr-revise="'+h(item.id)+'">让助手修订 →</button>':'<span class="pr-muted">历史保留版本</span>'}</header>${prAuthority(item)}<div class="pr-body">${prBody(item)}</div><details class="pr-sources"><summary>依据与保存位置 · ${prSources(item).length} 项来源</summary><ul>${prSourceList(item)}</ul><div class="line-links">${item.path?sourceButton(item.path,'打开 Markdown 原件'):''}${item.reading_path?sourceButton(item.reading_path,'打开 HTML 阅读稿'):''}</div></details>${prReportReview(item)}${fmShare(item)}<p class="pr-boundary">报告正文及核对回执随版本保留；本人核对不代表客户批准。正式确认、报价与交付仍按实际授权办理。</p></section>`;
}
function prProfessional(){
 if(!projectId()||isGlobal())return '<section class="pr-workspace"><p>请选择一个项目，再准备或查阅专业成果。</p></section>';
 const entry=prEntry(),selection=prSelection(),all=prRecords(),rows=all.filter(item=>(selection.history||item.current!==false)&&(selection.kind==='all'||item.kind===selection.kind||item.practice?.type===selection.kind)),selected=all.find(item=>item.id===selection.id&&rows.includes(item))||rows[0],summary=obSummary({...state.active_project,context:state.context,engagement_summary:state.engagement_summary});
 return `<section class="pr-workspace" aria-label="项目专业成果"><header class="pr-heading"><div><p>${h(state.active_project.name)} <span>/</span> ${h(summary.endpoint)}</p><h1>专业成果</h1><small>${h(summary.goal||'围绕本期约定整理，已有记录和资料继续复用。')}</small></div><button class="outline-button" data-pr-refresh ${entry?.loading?'disabled':''}>${entry?.loading?'正在读取…':'重新读取'}</button></header>${fmTopicsPanel()}<div class="pr-capabilities" aria-label="交给项目助手">${Object.entries(prRequests).map(([kind,request])=>`<button type="button" data-pr-agent="${kind}"><span class="pr-capability-symbol" aria-hidden="true">${{report:'文',stakeholder:'人',scenario:'比',estimate:'算',meeting:'记'}[kind]}</span><span><b>${h(request.title)}</b><small>${h(request.detail)}</small></span><span aria-hidden="true">↗</span></button>`).join('')}</div>${entry?.error?'<p class="pr-error" role="alert">'+h(entry.error)+' <button class="linked" data-pr-refresh>重试读取</button></p>':''}<div class="pr-index"><div class="pr-index-heading"><h2>已保存成果 <small>${rows.length}</small></h2><div><label>类型 <select data-pr-kind aria-label="筛选成果类型"><option value="all">全部</option>${Object.entries({...prKinds,...fmTopics}).map(([kind,label])=>'<option value="'+kind+'" '+(selection.kind===kind?'selected':'')+'>'+h(label)+'</option>').join('')}</select></label><label><input type="checkbox" data-pr-history ${selection.history?'checked':''}>显示历史版本</label></div></div>${rows.length?`<div class="table-wrap"><table class="pr-table"><thead><tr><th scope="col">成果</th><th scope="col">类型 / 版本</th><th scope="col">依据 / 核对</th><th scope="col">正文</th></tr></thead><tbody>${rows.map(item=>`<tr class="${selected?.id===item.id?'is-selected':''}"><td><button class="name-button" data-pr-select="${h(item.id)}">${h(item.title)}</button><p>${h(item.summary||'')}</p></td><td>${h(fmTopics[item.practice?.type]||prKinds[item.kind]||item.kind)}<small>v${h(item.version)}${item.current===false?' · 历史':' · 当前'}</small></td><td>${prSources(item).length} 项来源${item.stakeholder?'<small>权限'+h(item.stakeholder.authority_status||'待核实')+'</small>':item.result?'<small>已有计算明细</small>':prReviewed(item)?'<small>本人已核对 v'+h(item.version)+'</small>':'<small>正文待本人核对</small>'}</td><td><button class="linked" data-pr-select="${h(item.id)}" aria-pressed="${selected?.id===item.id}">${selected?.id===item.id?'正在阅读':'就地阅读'}</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="pr-index-empty">'+(entry?.loading?'正在读取本项目成果…':'暂无匹配的已保存成果。')+'</p>'}</div>${prReading(selected)}</section>`;
}
function prPaint(){const own=document.querySelector('.pr-workspace');if(!own||view!=='professional'||prDisposed)return;const wrapper=document.createElement('div');wrapper.innerHTML=prProfessional();own.replaceWith(wrapper.firstElementChild);}
async function prEnsure(force=false){
 if(prDisposed||view!=='professional'||!projectId()||isGlobal())return;
 const key=prKey(),id=projectId(),revision=state.revision,old=prCache.get(key);if(old?.loading&&old.revision===revision||!force&&old?.revision===revision&&old.data)return;
 const entry={...old,revision,loading:true,error:''};prCache.set(key,entry);prPaint();
 try{const value=await api('/api/professional?project_id='+encodeURIComponent(id));if(prDisposed||prCache.get(key)!==entry)return;entry.data={reuse_library:value.reuse_library||[],items:Array.isArray(value)?value:value.items||value.professionals||[]};}
 catch(error){if(!prDisposed&&prCache.get(key)===entry)entry.error=error.message;}
 finally{entry.loading=false;if(!prDisposed&&projectId()===id&&prKey()===key&&view==='professional')prPaint();}
}
function prChrome(){const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');if(!frame)return;frame.classList.toggle('pr-custom-view',view==='professional'&&dwLayout==='full');const group=frame.querySelector('.od-nav-project')||frame.querySelector('.sidebar .nav');if(group&&dwLayout==='full'){let button=group.querySelector('[data-pr-view]');if(!button){button=document.createElement('button');button.type='button';button.dataset.prView='professional';button.textContent='专业成果';}button.hidden=isGlobal();button.classList.toggle('active',view==='professional');if(view==='professional')button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');group.append(button);}}
// The library can change in a different project without changing our revision.
let prLastView='';
render=function(){
 prOriginalRender();prChrome();
 const key=view==='professional'&&!isGlobal()&&projectId()?prKey():'';
 if(key!==prLastView)prCache.clear();
 prLastView=key;
 void prEnsure();
};
function prAsk(kind,item=null){const request=prRequests[kind];if(!request)return;const type=kind==='report'&&prOutcomeType();const summary=obSummary({...state.active_project,context:state.context,engagement_summary:state.engagement_summary});return obAgent(`当前项目：${state.active_project.name}。本期终点：${summary.endpoint}；目标：${summary.goal||'待明确'}。${item?`请沿成果「${item.title}」v${item.version}修订，先读取原正文与来源，保留历史版本。`:''}${request.request}${type?'若本次用于本期交回，请将报告用途 report_type 明确为「'+type+'」，用 source_refs 关联原始来源，把现有事实写进 body，省略 practice。周报和内部记录请单独注明实际用途。':''}`,'',item?{kind:'professional',record_id:item.id}:{});}
function prOpenVerify(id){const item=prRecords().find(row=>row.id===id);if(!item||item.current===false||!item.stakeholder)return notify('此权限记录已变化，请重新读取最新版本。',true);show('本人核对决定权限',`<p>${h(item.stakeholder.name||item.title)} · ${h(item.stakeholder.decision_scope||'决定范围待明确')}</p><form id="professional-authority-form" data-type="professional-verify">${wfHidden('id',item.id)}<div class="form-grid">${area('authority_evidence','本人核实的决定权限与适用范围','',true)}<fieldset class="form-field wide pr-verify-sources"><legend>选择支持这次核实的来源</legend>${prSources(item).map((source,index)=>`<label class="check-line"><input name="source_refs" type="checkbox" value="${h(JSON.stringify(prSourceIdentity(source)))}">${h(source.name||source.path||source.record_id||source.source_id||'来源 '+(index+1))}</label>`).join('')}${input('authority_path','或选择一份项目内依据文件','',false)}<button type="button" class="linked" data-pr-evidence>查找并预览项目依据</button></fieldset><label class="check-line"><input type="checkbox" name="confirmed" value="true" required>我已核实此人的决定权限与适用范围，本次依据真实可追溯。</label></div><div id="form-error" class="form-error" hidden></div><button class="primary" type="submit">保存核对结果与新版本</button></form>`,'VERIFY AUTHORITY');}
document.addEventListener('click',async event=>{const button=event.target.closest?.('button');if(!button||!Object.keys(button.dataset).some(key=>/^pr[A-Z]/.test(key)))return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;try{
 if(button.dataset.prView){dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();dwLayout='full';wsWrite('layout','full');view='professional';render();wsRememberNavigation();return;}
 if(button.hasAttribute('data-pr-refresh'))return prEnsure(true);
 if(button.dataset.prAgent)return await prAsk(button.dataset.prAgent);
 if(button.dataset.prOutcome)return await prPrepareOutcome(prRecords().find(row=>row.id===button.dataset.prOutcome));
 if(button.dataset.prRevise){const item=prRecords().find(row=>row.id===button.dataset.prRevise);if(item&&item.current!==false)return item.practice?await fmFollow(item):await prAsk(item.kind,item);return;}
 if(button.dataset.prSelect){prSetSelection({id:button.dataset.prSelect,...button.closest('.fm-library')?{kind:'all'}:{}});prPaint();const reading=document.querySelector('.pr-reading');reading?.scrollIntoView?.({block:'start'});if(reading){reading.tabIndex=-1;reading.focus?.({preventScroll:true});}return;}
 if(button.dataset.prReview){const item=prRecords().find(row=>row.id===button.dataset.prReview);if(!item||item.current===false||prReviewed(item))return notify('报告版本已变化，请重新读取后核对。',true);const id=projectId(),revision=state.revision;busy=true;button.disabled=true;try{const value=await api('/api/professional/review',{project_id:id,revision,id:item.id,confirmed:true});if(projectId()!==id)return;const next=value.state||value;if(next.active_project)state=next;prCache.delete(prKey());await refreshPortfolio();render();notify('本人核对已保存到 v'+item.version+'；本期状态与客户批准没有改变。');}finally{busy=false;button.disabled=false;}return;}
 if(button.hasAttribute('data-pr-close'))return await prCloseRequest();
 if(button.dataset.prVerify)return prOpenVerify(button.dataset.prVerify);
 if(button.hasAttribute('data-pr-evidence'))return wsEvidenceOverlay('authority_path');
 }catch(error){notify(error.message,true);}},true);
document.addEventListener('change',event=>{const node=event.target;if(node.matches?.('[data-pr-kind]')){prSetSelection({kind:node.value,id:''});prPaint();}else if(node.matches?.('[data-pr-history]')){prSetSelection({history:node.checked,id:''});prPaint();}});
document.addEventListener('submit',async event=>{const form=event.target;if(form.id!=='professional-authority-form')return;event.preventDefault();event.stopImmediatePropagation();if(busy)return;const data=new FormData(form),sources=data.getAll('source_refs').map(value=>JSON.parse(value));if(data.get('authority_path'))sources.push({path:String(data.get('authority_path'))});if(!sources.length)return formError('请选中核实依据，或选择项目内依据文件。');if(data.get('confirmed')!=='true')return formError('请本人核对决定权限与依据后确认。');const id=projectId(),revision=state.revision,key=wsDraftKey,prior=prRecords().find(item=>item.id===data.get('id'));busy=true;wsSaveDraft();const buttons=[...form.querySelectorAll('button')];buttons.forEach(button=>button.disabled=true);try{const value=await api('/api/professional/verify-authority',{project_id:id,revision,id:data.get('id'),authority_evidence:data.get('authority_evidence'),confirmed:true,source_refs:sources});if(projectId()!==id)return;const next=value.state||value;if(next.active_project)state=next;const latest=(state.professionals||[]).find(item=>item.family_id===prior?.family_id&&item.current!==false);if(latest)prSetSelection({kind:'all',id:latest.id});prCache.delete(prKey());wsClearDraft(key);await refreshPortfolio();dialog.close();render();notify('权限核对已保存，历史版本保留。');}catch(error){formError(error.message);}finally{busy=false;buttons.forEach(button=>button.disabled=false);}},true);
document.addEventListener('fde-dispose',()=>{prDisposed=true;prCache.clear();});
