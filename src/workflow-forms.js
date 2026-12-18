// Installed inside the unchanged Web application's closure by build.mjs.
// Business identity and fixed version checks remain authoritative in the Host.
const wfOriginal = {openRequirement,openIteration,openBuild,openTask,openTaskUpdate,taskRows};
let wfSavedResult = null;
const wfHidden=(name,value)=>`<input type="hidden" name="${h(name)}" value="${h(value??'')}">`;
const wfButton=(action,id,label,extra='')=>`<button type="button" class="linked" data-wf-action="${h(action)}" data-wf-id="${h(id||'')}" ${extra}>${h(label)}</button>`;
const wfAssistant=(kind,id)=>`<button type="button" class="linked" data-ws-assistant="${h(kind)}" data-ws-id="${h(id)}">请助手起草</button>`;
const wfRefs=record=>record.requirement_version_ids||record.requirementVersions||[];
const wfBuildId=record=>record.build_id||record.build||record.actualBuild||record.candidateBuild||'';
const wfSection=(title,body,caption='')=>`<section class="card">${cardHead(title,caption)}<div class="pad">${body}</div></section>`;
const wfEvidence=(value='',required=false,path='')=>area('evidence','依据说明与人工核对结论',value,required)+input('evidence_path','原始输出文件（项目内相对路径，选填）',path,false)+`<div class="form-field wide">${wfButton('evidence','','选择项目内原始输出')}<small>只选择本项目获准资料；说明与文件分别保存，文件存在仍需本人判断是否支持结论。</small></div>`;
function wfHistory(items,title='历史与变更') {
 if(!items?.length)return '';
 return `<details class="wf-history"><summary>${h(title)} · ${items.length} 次</summary>${items.map((entry,index)=>{
  const r=entry.snapshot||entry.before||entry,c=r.confirmation||{};
  return `<div class="management-entry"><b>${index+1} · ${h(r.scopeVersion?String(r.scopeVersion)+(r.status?' · '+r.status:''):r.status||r.name||'已保存快照')}</b>${r.title?`<p>${h(r.title)}</p>`:''}${r.owner?`<p>负责人：${h(r.owner)} · ${h(r.due||'未约定节点')}</p>`:''}${r.scope||c.scope?`<p>范围：${h(r.scope||c.scope)}</p>`:''}${wfRefs(r).length?`<p>关联需求：${wfRefs(r).map(vname).map(h).join('；')}</p>`:''}${c.decider?`<p>确认角色：${h(c.decider)}</p>`:''}${r.evidence||c.evidence?`<p>依据：${h(r.evidence||c.evidence)}</p>`:''}${r.note?`<p>${h(r.note)}</p>`:''}${entry.reason?`<p>此次调整原因：${h(entry.reason)}</p>`:''}${sourceButton(r.path,'查看这次原件')}${sourceButton(r.evidence_path||c.evidence_path,'查看原始输出')}</div>`;
 }).join('')}</details>`;
}
function wfForm(type,fields,extra='') {return form(type,fields,extra);}
function wfUniqueName(base,items=[]) {const names=new Set(items.map(r=>r.name)),stem=String(base||'新记录').slice(0,160);let name=stem,n=2;while(names.has(name))name=stem+' · '+n++;return name;}
function wfVersionSummary(name,ids,allowed=null,open=false){return `<div class="form-field wide" data-wf-version-summary><b>已带入需求版本</b><p data-wf-ref-text>${ids.map(vname).map(h).join('；')||'尚未选择，请展开补充'}</p><details ${open?'open':''}><summary>调整关联需求版本</summary>${versionChecks(name,ids,allowed)}</details></div>`;}
function wfBuildChoice(chosen,all,label='本次固定构建'){return (chosen?`<div class="form-field wide" data-wf-build-summary><b>${h(label)}：<span>${h(chosen.iteration+' · '+chosen.name)}</span></b><details><summary>改选其他构建</summary>`:'')+select('build_id',label,[{value:'',label:'请明确选择本次构建'},...all.map(b=>({value:b.id,label:b.iteration+' · '+b.name}))],chosen?.id||'')+(chosen?'</details></div>':'');}
function wfSuggestName(build,kind,items){return build?wfUniqueName(build.name+' · '+kind,items):'';}
function wfMarkSuggestedName(){const f=document.getElementById('action-form'),name=f?.querySelector('[name="name"]');if(name)name.dataset.wfSuggested=name.defaultValue;}
function wfIsValidationPlan(record){return ['未运行','待验证'].includes(record.result||record.status)||record.purpose==='plan';}
function wfApplySourceScope(f,selected=null){
 const current=f.querySelector('[data-wf-current-scope]');if(!current)return;
 const iteration=lists('iterations').find(i=>i.id===f.querySelector('[name="iteration_id"]').value),source=lists('validations').find(v=>v.id===f.querySelector('[name="source_validation_id"]').value),ids=current.checked?wfRefs(iteration):wfRefs(source),field=f.querySelector('.version-checks');
 if(field)field.outerHTML=versionChecks('requirement_versions',selected===null?ids:selected.filter(id=>ids.includes(id)),ids);
 const scope=f.querySelector('[data-wf-scope-text]'),old=builds().find(b=>b.id===wfBuildId(source));if(scope)scope.textContent=current.checked?'本次明确改用当前范围：'+iteration.scopeVersion+'；'+(iteration.scope||''):'沿用来源固定范围：'+(old?.iterationScopeVersion||'待确认');
 const summary=f.querySelector('[data-wf-ref-text]');if(summary)summary.textContent=[...f.querySelectorAll('[name="requirement_versions"]:checked')].map(n=>vname(n.value)).join('；')||'尚未选择，请展开补充';
}

function wfNextVersion(requirement){const used=new Set((requirement.versions||[]).map(v=>v.name));let n=1;while(used.has('v'+n))n++;return 'v'+n;}
function wfOpenRequirementVersion(id) {
 const req=lists('requirements').find(r=>r.id===id);if(!req)return;
 const last=(req.versions||[]).at(-1);
 show('新增版本：'+req.name,wfForm('create_requirement',wfHidden('requirement_id',req.id)+wfHidden('name',req.name)+`<div class="form-field wide"><b>需求：${h(req.name)}</b><small>新增内容版本沿用同一需求身份；已确认的旧版本不会被修改。</small></div>`+input('version','新版本名称',wfNextVersion(req))+select('status','新版本确认状态',['草稿','待确认','已废弃'],'待确认')+`<details class="form-field wide"><summary>对照上一版 ${h(last?.name||'无')}</summary><p>${h(last?.summary||'暂无范围说明')}</p>${sourceButton(last?.path,'查看上一版原件')}</details>`+area('summary','本版本范围、验收要点与变化',last?.summary||'')),'REQUIREMENT VERSION');
}
function wfConfirmVersion(id) {
 const v=versions().find(v=>v.id===id);if(!v)return;
 show('记录确认：'+v.requirement+' · '+v.name,wfForm('confirm_requirement_version',wfHidden('version_id',id)+`<div class="form-field wide"><b>${h(v.requirement)} · ${h(v.name)}</b><p>${h(v.summary||'范围待补充')}</p><small>本次只追加确认事件，不改原内容或历史构建引用。</small></div>`+select('status','本次确认状态',['待确认','已确认','附条件确认','已批准','不通过','撤回'],v.status||'待确认')+input('decider','决定人或待确认角色',v.confirmation?.decider||v.decider||'',false)+area('scope','适用范围与条件',v.confirmation?.scope||v.scope||v.summary||'')+wfEvidence('',false)+area('note','本次变化说明','',false)),'REQUIREMENT CONFIRMATION');
}
function wfOpenRevision(id) {
 const iteration=lists('iterations').find(i=>i.id===id);if(!iteration)return;
 let next='范围修订'+((iteration.scope_history||[]).length+1);
 const oldNames=[iteration,...(iteration.scope_history||[])].map(i=>String(i.scopeVersion));while(oldNames.includes(next))next+='（新）';
 show('调整本轮范围：'+iteration.name,wfForm('revise_iteration',wfHidden('iteration_id',id)+wfHidden('name',iteration.name)+`<div class="form-field wide"><b>当前范围：${h(iteration.scopeVersion)}</b><p>${h(iteration.scope||'')}</p><p>已有关联：${wfRefs(iteration).map(vname).map(h).join('；')}</p><p>已有 ${(iteration.builds||[]).length} 个构建继续固定各自旧范围；旧行动仍可收尾。</p></div>`+input('scope_version','新的范围版本名称',next)+versionChecks('requirement_versions',wfRefs(iteration))+area('scope','修订后的实现范围',iteration.scope||'')+area('remaining','排除项、延期项与剩余工作',iteration.remaining||'',false)+select('status','本轮状态',['计划中','待处理','进行中','等待他人','受阻','已完成','取消'],iteration.status||'计划中'),`<label class="check-line"><input name="scope_reviewed" type="checkbox" required value="true">我已对照旧范围核对本次变更，了解已有构建和验证不会随之改变。</label>`),'ITERATION SCOPE REVIEW');
}
openRequirement=function(existing){if(existing)return wfOriginal.openRequirement(existing);if(!requireProject())return;show('新建需求',wfForm('create_requirement',input('name','需求名称')+input('version','首版名称','v1')+select('status','确认状态',['草稿','待确认','已废弃'],'待确认')+area('summary','业务范围与验收要点')),'REQUIREMENT');};
openIteration=function(existing,selectedIds=[]){
 if(existing)return wfOriginal.openIteration(existing);if(!requireProject())return;
 const refs=selectedIds.filter(id=>versions().some(v=>v.id===id)),selected=versions().filter(v=>refs.includes(v.id));
 const title=selected.length?wfUniqueName(selected[0].requirement+' · 本轮安排',lists('iterations')):'';
 const scope=selected.map(v=>v.requirement+' · '+v.name+'：'+(v.summary||'请补充本轮要实现的范围')).join('\n');
 show('安排本轮实现',wfForm('create_iteration',input('name','本轮安排名称',title)+input('scope_version','本轮范围版本','v1')+wfVersionSummary('requirement_versions',refs,null,!refs.length)+area('scope','本轮要实现什么、哪些暂不覆盖',scope)),'ITERATION SCOPE');
};
openBuild=function(iterationId='',existing,source={}){
 if(existing)return wfOriginal.openBuild(iterationId,existing);if(!requireProject())return;
 if(!lists('iterations').length){notify('先建立或关联一个开发迭代。',true);return;}
 const task=lists('tasks').find(t=>t.id===source.task_id),validation=lists('validations').find(v=>v.id===(source.validation_id||task?.source_validation_id)),oldBuild=builds().find(b=>b.id===wfBuildId(validation||{}));
 const iteration=lists('iterations').find(i=>i.id===(iterationId||task?.iteration_id||oldBuild?.iteration_id))||lists('iterations')[0];
 const refs=validation?wfRefs(validation):task&&wfRefs(task).length?wfRefs(task):wfRefs(iteration),scopeVersion=oldBuild?.iterationScopeVersion||iteration.scopeVersion;
 let fields=(task?wfHidden('source_task_id',task.id):'')+(validation?wfHidden('source_validation_id',validation.id):'');
 fields+=`<div class="form-field wide" data-wf-iteration-summary><b>所属本轮：<span>${h(iteration.name)}</span></b><p data-wf-scope-text>${h(validation?'沿用来源固定范围：'+scopeVersion:iteration.scope||'请核对本轮范围')}</p>`;
 fields+=validation?wfHidden('iteration_id',iteration.id)+`<p>修复来源：${h(validation.name)}${task?' · '+h(task.title):''}。原验证仍固定旧实现，不会自动通过。</p><label class="check-line"><input type="checkbox" name="use_current_scope" value="true" data-wf-current-scope>改用本轮当前范围 ${h(iteration.scopeVersion)}（原验证引用保留）</label>`:`<details><summary>调整所属本轮</summary>${select('iteration_id','所属本轮',lists('iterations').map(i=>({value:i.id,label:i.name})),iteration.id)}</details>`;
 fields+='</div>'+input('name','实现版本名称',wfUniqueName(iteration.name+' · '+(validation?'修复实现':'实现'),builds()))+wfVersionSummary('requirement_versions',refs,refs)+area('summary','本次实现改动、代码位置与运行入口','');
 show(validation?'登记修复后的新实现':'登记本轮实现',wfForm('create_build',fields),'BUILD VERSION');wfMarkSuggestedName();
 const f=document.getElementById('action-form');if(f.querySelector('[data-wf-current-scope]')?.checked){const draft=wsRead('draft:'+wsDraftKey,null),saved=draft?.fields?.filter(v=>v.name==='requirement_versions'&&v.checked).map(v=>v.value);wfApplySourceScope(f,saved||null);}
};
function wfSampleFields(source={}){
 return '<details class="form-field wide" '+(source?.sample_id?'open':'')+'><summary>逐条对照输入与输出'+(source?.sample_id?' · '+h(source.sample_id):'')+'</summary><p class="small">正常、冲突与无权样本分别记录。复测沿用同一编号、输入和预期，输出需本人重新核对。</p><div class="form-grid">'+
 input('sample_id','样本编号',source?.sample_id||'',false)+area('sample_input','样本输入（脱敏）',source?.sample_input||'',false)+area('expected_output','预期结果',source?.expected_output||'',false)+area('actual_output','本次实际输出','',false)+'</div></details>';
}
function wfSampleMode(form,actual){
 const output=form.querySelector('[name="actual_output"]');
 if(output){output.disabled=!actual;output.closest('.form-field').hidden=!actual;}
}
function wfValidationEvidence(c){
 return (c.sample_id?'<p>样本 '+h(c.sample_id)+' · '+h(c.sample_input)+'<br>预期 '+h(c.expected_output)+'<br>实测 '+h(c.actual_output||'未运行')+'</p>':'')+
 (c.comparison?'<p class="small">'+h(c.comparison.reason)+'</p>':'');
}
openValidation=function(buildId='',sourceId='') {
 if(!requireProject())return;
 if(!builds().length){notify('先登记具体构建版本，再记录针对它的验证。',true);return;}
 const all=builds(),requested=all.find(b=>b.id===buildId),source=lists('validations').find(v=>v.id===(sourceId||requested?.source_validation_id)),selected=requested||all.find(b=>b.id===wfBuildId(source||{}))||(all.length===1?all[0]:null);
 const conditions=input('environment','验证环境',source?.environment||'',false)+input('data_version','输入资料版本',source?.dataVersion||source?.data_version||'',false)+input('config_version','配置版本',source?.configVersion||source?.config_version||'',false)+wfSampleFields(source)+wfEvidence('',false);
 const name=source?wfUniqueName(source.name+' · '+(source.actual_run?'复测':'实际验证'),lists('validations')):wfSuggestName(selected,'验证',lists('validations'));
 let fields=(source?wfHidden('source_validation_id',source.id):'')+input('name','验证名称',name)+select('purpose','本次记录目的',[{value:'plan',label:'安排验证，尚未运行'},{value:'sample',label:'保存结果样例'},{value:'result',label:'登记实际验证结果'}],'plan')+wfBuildChoice(selected,all)+wfVersionSummary('requirement_version_ids',selected?wfRefs(selected):[],selected?wfRefs(selected):[])+select('result','人工核对结论',['未运行','样例','未通过','部分通过','通过'],'未运行')+area('note','发现什么、下一步做什么','',false);
 fields+=`<details class="form-field wide" data-wf-conditions><summary>计划条件与资料（选填）</summary><div class="form-grid">${conditions}</div></details>`;
 if(source)fields+=`<div class="form-field wide"><b>来源：${h(source.name)} · ${h(source.result||source.status)}</b><p>${selected&&selected.id!==wfBuildId(source)?'已带入本次修复构建、固定范围与来源验证条件':'已带入原构建、范围与条件'}；本次原始输出和结论需重新填写。</p><label class="check-line"><input type="checkbox" name="conditions_reviewed" value="true" required>我已核对本次构建、范围和条件变化，旧结论不作为本次结果。</label></div>`;
 fields+=`<div class="form-field wide" data-wf-actual><label class="check-line"><input type="checkbox" name="actual_run" value="true">我已实际运行本次构建并核对原始输出；通过或部分通过还需足够证据。</label></div>`;
 show(source?(source.actual_run?'基于此次结果复测':'安排实际验证'):'安排或记录验证',wfForm('record_validation',fields),'VALIDATION');wfMarkSuggestedName();wfValidationMode(false);
};
function wfCompleteValidation(id){
 const source=lists('validations').find(v=>v.id===id);if(!source)return;if(!wfIsValidationPlan(source)){notify('这份验证已有结果，请另建一次复测。',true);return;}
 const conditions=input('environment','本次实际验证环境',source.environment||'')+input('data_version','本次输入资料版本',source.dataVersion||source.data_version||'')+input('config_version','本次配置版本',source.configVersion||source.config_version||'')+wfSampleFields(source)+wfEvidence('',true);
 const fields=wfHidden('validation_id',source.id)+wfHidden('purpose','result')+`<div class="form-field wide"><b>${h(source.name)}</b><p>固定构建：${h(bname(wfBuildId(source)))}<br>固定需求：${wfRefs(source).map(vname).map(h).join('；')}</p><small>直接在这项计划记录本次结果；原计划与历史保留，不另建同名验证。</small></div>`+select('result','本次人工核对结论',['未通过','部分通过','通过'],'未通过')+area('note','发现什么、下一步做什么','',false)+`<details open class="form-field wide" data-wf-conditions><summary>实际验证条件与证据（必填）</summary><div class="form-grid">${conditions}</div></details><div class="form-field wide" data-wf-actual><label class="check-line"><input type="checkbox" name="actual_run" value="true">我已实际运行本次构建并核对原始输出；这是本次结果。</label></div>`;
 show('填写本次验证结果',wfForm('complete_validation',fields),'VALIDATION RESULT');wfValidationMode(false);
}
function wfValidationMode(fromPurpose) {
 const f=document.getElementById('action-form');if(!['record_validation','complete_validation'].includes(f?.dataset.type))return;
 const purpose=f.querySelector('[name="purpose"]'),result=f.querySelector('[name="result"]');
 if(f.dataset.type==='complete_validation')purpose.value='result';
 else if(fromPurpose){if(purpose.value==='plan')result.value='未运行';else if(purpose.value==='sample')result.value='样例';else if(['未运行','样例'].includes(result.value))result.value='未通过';}
 else purpose.value=result.value==='未运行'?'plan':result.value==='样例'?'sample':'result';
 const actual=purpose.value==='result',conditions=f.querySelector('[data-wf-conditions]');
 conditions.open=actual;conditions.querySelector('summary').textContent=actual?'实际验证条件与证据（必填）':purpose.value==='sample'?'样例条件与依据（选填）':'计划条件与资料（选填）';
 for(const name of ['environment','data_version','config_version'])f.querySelector('[name="'+name+'"]').required=actual;
 f.querySelector('[name="evidence"]').required=actual;
 const block=f.querySelector('[data-wf-actual]'),check=f.querySelector('[name="actual_run"]');block.hidden=!actual;wfSampleMode(f,actual);if(!actual)check.checked=false;
}
function wfOpenTaskFromValidation(id){
 const source=lists('validations').find(v=>v.id===id);if(!source)return;
 const sourceBuild=builds().find(b=>b.id===wfBuildId(source)),iteration=lists('iterations').find(i=>i.id===sourceBuild?.iteration_id);
 const note='来源验证：'+source.name+'；构建：'+bname(wfBuildId(source))+'；结论：'+(source.result||source.status)+'。请核对失败原因、明确修复结果与复测条件。';
 show('从验证建立修复行动',wfForm('create_task',wfHidden('source_validation_id',source.id)+input('title','具体要做什么','跟进：'+source.name)+input('owner','唯一负责人')+select('status','当前状态',statuses.filter(x=>x!=='已完成'),'待处理')+input('due','期限或业务节点','',false)+wfHidden('iteration_id',iteration?.id||'')+wfVersionSummary('requirement_version_ids',wfRefs(source),wfRefs(source))+`<div class="form-field wide">已带入所属本轮：${h(iteration?.name||'来源未关联本轮')}</div>`+area('note','修复结果与复测条件',note,false)),'VALIDATION REPAIR');
}
function wfTaskDetails(id){const t=lists('tasks').find(t=>t.id===id);if(!t)return;show('调整行动安排：'+t.title,wfForm('update_task_details',wfHidden('task_id',id)+`<div class="form-field wide">当前状态：${h(t.status)}。本次只调整安排，已有进展和完成证据保留。</div>`+input('title','具体要做什么',t.title)+input('owner','唯一负责人',t.owner)+input('due','期限或业务节点',t.due||'',false)+select('iteration_id','关联开发迭代',[{value:'',label:'暂不关联'},...lists('iterations').map(i=>({value:i.id,label:i.name}))],t.iteration_id||'',false)+versionChecks('requirement_version_ids',wfRefs(t))+area('note','调整原因','',true)),'ACTION ARRANGEMENT');}
function wfAdjustTask(id){return wfTaskDetails(id);}
openTaskUpdate=function(id){
 const t=lists('tasks').find(t=>t.id===id);if(!t)return;
 show('记录行动进展：'+t.title,wfForm('update_task',wfHidden('task_id',t.id)+`<div class="form-field wide"><b>${h(t.title)}</b><p>当前状态：${h(t.status)}；负责人：${h(t.owner)}${t.due?'；期限：'+h(t.due):''}</p><p>固定关联：${wfRefs(t).map(vname).map(h).join('；')||'尚未关联需求版本'}</p>${t.note?`<details><summary>上次进展</summary><p>${h(t.note)}</p><p>${h(t.evidence||'未登记证据')}</p>${sourceButton(t.evidence_path,'查看上次原始输出')}</details>`:''}</div>`+select('status','更新后的状态',statuses,statuses.includes(t.status)?t.status:'待处理')+area('note','这次推进了什么、还缺什么','',true)+wfEvidence('',false),'<p class="small">每次记录本次结果与依据。完成行动前，仍需人工核对实际结果和可追溯证据。</p>'),'ACTION PROGRESS');
};

function wfHandoffFields(kind,row={}){
 const support=input('support_owner','异常接手人',row.support_owner||'',false)+area('rollback','退出与回退办法',row.rollback||'',false);
 if(kind==='deployment')return '<div class="form-field wide small">实际部署前请核对许可、环境、回退和本次独立结果。这里只登记，不执行发布。</div>'+area('approval','部署许可依据',row.approval||'',false)+support;
 return input('receiver','交接或实际签收人',row.receiver||'',false)+area('receipt_conditions','签收附带条件',row.receipt_conditions||'',false)+support+
 '<details class="form-field wide" '+(row.acceptance&&row.acceptance!=='未验收'?'open':'')+'><summary>正式验收 · '+h(row.acceptance||'未验收')+'</summary><p>收件仅证明收到材料。另有正式验收记录时，再核对验收主体与结论。</p><div class="form-grid">'+
 select('acceptance','独立验收结论',['未验收','已验收','未通过'],row.acceptance||'未验收')+input('accepted_by','验收人',row.accepted_by||'',false)+area('acceptance_evidence','本次验收依据',row.acceptance_evidence||'',false)+'</div></details>';
}
function wfProgress(kind,id){const collection={decision:'decisions',deployment:'deployments',delivery:'deliveries'}[kind],r=lists(collection).find(r=>r.id===id);if(!r)return;
 const choices={decision:['待确认','附条件确认','已确认','不通过','撤回'],deployment:['计划','未部署','已部署','已回滚','停止','失败'],delivery:['待组包','已提交','已签收','附条件签收','客户已确认','已交付','已完成','拒绝','撤回']}[kind];
 let fields=wfHidden('record_id',id)+`<div class="form-field wide"><b>${h(r.name)}</b><p>当前状态：${h(r.status)}</p>${kind==='decision'?'':`<p>固定构建：${h(bname(wfBuildId(r)))}；固定需求：${wfRefs(r).map(vname).map(h).join('；')||'未登记'}</p>`}<small>追加本次进展与独立原件，已有历史保留；范围或构建变化需另建批次。</small></div>`+select('status','本次状态',choices,r.status);
 if(kind==='decision')fields+=wfDecisionFollow(r)+input('decider','本次决定人或待确认角色',r.decider||'',false)+area('scope','适用范围与条件',r.scope||'');
 if(kind==='deployment')fields+=input('environment','本次目标或实际环境',r.environment||'');
 if(kind!=='decision')fields+=wfHandoffFields(kind,r);
 fields+=area('note','本次发生什么、还有什么未完成','',true)+wfEvidence('',false);
 show('记录后续结果：'+r.name,wfForm('update_'+kind,fields),'RECORD PROGRESS');
}
function wfDecisionFollow(row={}){
 return input('owner','跟进人（可选）',row.owner||'',false)+'<label class="form-field">约定复查日（可选）<input type="date" name="follow_up_on" value="'+h(row.follow_up_on||'')+'"></label>';
}
openDecision=function(){if(!requireProject())return;show('记录客户决定',wfForm('record_decision',input('name','要决定什么')+wfDecisionFollow()+'<label class="check-line"><input type="checkbox" name="subject" value="data_permission">涉及资料使用许可</label>'+select('status','决定状态',['待确认','已确认','不通过','附条件确认'],'待确认')+input('decider','决定人或待确认角色','',false)+area('scope','适用范围与条件')+wfEvidence('',false)),'CUSTOMER DECISION');};
openDeployment=function(buildId=''){if(!requireProject())return;const all=builds();if(!all.length){notify('先登记构建版本。',true);return;}const chosen=all.find(b=>b.id===buildId)||(all.length===1?all[0]:null);show('登记部署记录',wfForm('record_deployment',input('name','发布 / 部署记录名称',wfSuggestName(chosen,'部署',lists('deployments')))+wfBuildChoice(chosen,all)+input('environment','目标 / 实际环境')+select('status','当前部署状态',['计划','未部署','已部署','已回滚'],'计划')+wfHandoffFields('deployment')+wfEvidence('',false)),'DEPLOYMENT RECORD');wfMarkSuggestedName();};
openDelivery=function(buildId=''){if(!requireProject())return;const all=builds();if(!all.length){notify('先登记构建版本。',true);return;}const chosen=all.find(b=>b.id===buildId)||(all.length===1?all[0]:null);show('登记交付批次',wfForm('record_delivery',input('name','交付批次名称',wfSuggestName(chosen,'交付',lists('deliveries')))+wfBuildChoice(chosen,all)+wfVersionSummary('requirement_version_ids',chosen?wfRefs(chosen):[],chosen?wfRefs(chosen):[])+select('status','交付状态',['待组包','已提交','已签收','附条件签收','客户已确认'],'待组包')+wfHandoffFields('delivery')+wfEvidence('',false)),'DELIVERY BATCH');wfMarkSuggestedName();};
relations=function(){return `<div class="record-toolbar"><button class="primary" data-new-requirement>＋ 新需求</button><button class="outline-button" data-new-iteration>建立开发迭代</button><button class="outline-button" data-new-build>登记构建版本</button><button class="outline-button" data-link-existing>关联已有文件</button></div>`+wfSection('需求、固定范围与验证',lists('requirements').map(req=>`<div class="management-entry" data-wf-record="${h(req.id)}"><div class="task-title"><b>${h(req.name)}</b>${wfButton('requirement-version',req.id,'新增版本')}${wfAssistant('requirement',req.id)}</div><div class="table-wrap"><table><thead><tr><th>内容版本</th><th>迭代与构建</th><th>验证</th><th>继续办理</th></tr></thead><tbody>${(req.versions||[]).map(v=>{const bs=builds().filter(b=>wfRefs(b).includes(v.id));const its=lists('iterations').filter(i=>wfRefs(i).includes(v.id)||(i.builds||[]).some(b=>wfRefs(b).includes(v.id)));const vs=lists('validations').filter(c=>wfRefs(c).includes(v.id));return `<tr data-wf-version="${h(v.id)}"><td><b>${h(v.name)}</b> ${tag(v.status||'待确认')}<p>${h(v.summary||'')}</p>${v.confirmation?`<p>当前确认：${h(v.confirmation.decider||'角色待确认')} · ${h(v.confirmation.scope||'')}<br>依据：${h(v.confirmation.evidence||'待取得')}</p>`:''}${sourceButton(v.path)}${sourceButton(v.evidence_path||v.confirmation?.evidence_path,'查看原始输出')}${wfHistory(v.confirmation_history,'确认历史')}</td><td>${its.map(i=>h(i.name)).join('；')||'尚未纳入迭代'}<p>${bs.map(b=>h(b.name)).join('；')||'尚无构建'}</p></td><td>${vs.map(c=>tag(c.result||c.status,/^通过$/.test(c.result||c.status)?'green':'amber')).join(' ')||'尚无验证记录'}</td><td>${wfButton('confirm-version',v.id,'记录确认')}${wfButton('iteration-for',v.id,'安排本轮实现')}${wfAssistant('version',v.id)}</td></tr>`}).join('')}</tbody></table></div></div>`).join('')||empty('尚无明确关联，先新建需求或关联已有原件。'))+wfSection('迭代与固定构建版本',lists('iterations').map(i=>`<div class="management-entry" data-wf-record="${h(i.id)}"><b>${h(i.name)} · ${h(i.scopeVersion)}</b><p>${h(i.scope||'')}</p><div class="pill-row">${wfRefs(i).map(id=>tag(vname(id),'green')).join('')}</div><p>${h(i.remaining||'')}</p><div class="line-links">${sourceButton(i.path,'查看迭代范围')}${wfButton('revise-iteration',i.id,'调整本轮范围')}${wfAssistant('iteration',i.id)}<button class="linked" data-build-for="${h(i.id)}">登记本轮构建 →</button></div>${wfHistory(i.scope_history,'旧范围')}<div class="wf-builds">${(i.builds||[]).map(b=>`<div class="management-entry" data-wf-record="${h(b.id)}"><b>${h(b.name)}</b><p>固定范围：${h(b.iterationScopeVersion||'待确认')} · ${wfRefs(b).map(vname).map(h).join('；')}</p><p>${h(b.summary||'')}</p><div class="line-links">${sourceButton(b.path,'查看构建记录')}${wfButton('validate-build',b.id,'验证此构建')}${wfButton('deliver-build',b.id,'按此构建准备交付')}${wfButton('deploy-build',b.id,'登记此构建部署')}${wfAssistant('build',b.id)}</div></div>`).join('')||empty('尚未登记构建。')}</div></div>`).join('')||empty('尚未建立迭代。'))+candidates();};
validations=function(){return `<div class="record-toolbar"><button class="primary" data-new-validation>＋ 安排或记录验证</button></div>`+wfSection('每次验证都有固定版本和条件',lists('validations').map(c=>`<div class="management-entry" data-wf-record="${h(c.id)}"><div class="task-title"><b>${h(c.name)}</b>${tag(c.result||c.status,(c.result||c.status)==='通过'?'green':'amber')}</div><p>构建：${h(bname(wfBuildId(c)))}<br>需求：${wfRefs(c).map(vname).map(h).join('；')}<br>环境：${h(c.environment||'待确认')} · 资料：${h(c.dataVersion||'待确认')} · 配置：${h(c.configVersion||'待确认')}</p>${wfValidationEvidence(c)}${c.source_validation_id?`<p>复测来源：${h(lists('validations').find(v=>v.id===c.source_validation_id)?.name||'历史验证')}</p>`:''}<p>${h(c.note||'')}</p><p>证据：${h(c.evidence||'待取得')}</p><div class="line-links">${sourceButton(c.path,'查看本次验证记录')}${sourceButton(c.evidence_path,'查看原始输出')}${wfIsValidationPlan(c)?wfButton('complete-validation',c.id,'填写本次结果'):wfButton('retest',c.id,c.actual_run?'基于此次结果复测':'安排实际验证')}${wfAssistant('validation',c.id)}${c.actual_run&&(c.result||c.status)==='通过'&&builds().find(b=>b.id===wfBuildId(c))?.validation_summary?.full_pass!==false?wfButton('deploy-build',wfBuildId(c),'部署此构建')+wfButton('deliver-build',wfBuildId(c),'按此构建准备交付'):''}${['未通过','部分通过','受阻'].includes(c.result||c.status)?wfButton('task-from-validation',c.id,'建立修复行动'):''}</div>${wfHistory(c.history,'计划与结果历史')}</div>`).join('')||empty('先选择具体构建安排验证，实际结果另行核对。'));};
decisions=function(){return `<div class="record-toolbar"><button class="primary" data-new-decision>＋ 记录客户决定</button></div>`+wfSection('决定的当前状态与历史',lists('decisions').map(r=>`<div class="management-entry" data-wf-record="${h(r.id)}"><div class="task-title"><b>${h(r.name)}</b>${tag(r.status,r.status==='已确认'?'green':'amber')}</div><p>决定人：${h(r.decider||'待确认')}<br>范围：${h(r.scope||'')}<br>来源：${h(r.evidence||'待取得')}</p>${r.note?`<p>本次结果：${h(r.note)}</p>`:''}<div class="line-links">${wfButton('progress-decision',r.id,'记录后续结果')}${wfAssistant('decision',r.id)}${sourceButton(r.path)}${sourceButton(r.evidence_path,'查看原始输出')}</div>${wfHistory(r.history)}</div>`).join('')||empty('尚无客户决定，未取得回复时保持待确认。'));};
delivery=function(){const rows=(kind,collection)=>lists(collection).map(r=>`<div class="management-entry" data-wf-record="${h(r.id)}"><div class="task-title"><b>${h(r.name)}</b>${tag(r.status,['已部署','客户已确认','已交付','已完成'].includes(r.status)?'green':'amber')}</div><p>固定构建：${h(bname(wfBuildId(r)))}<br>需求：${wfRefs(r).map(vname).map(h).join('；')||'待明确'}${kind==='deployment'?'<br>环境：'+h(r.environment||'待确认'):''}<br>依据：${h(r.evidence||'待取得')}</p>${kind==='delivery'?'<p>接收人 '+h(r.receiver||'待核对')+' · '+h(r.acceptance||'未验收')+(r.receipt_conditions?' · '+h(r.receipt_conditions):'')+'</p>':''}${r.note?`<p>本次结果：${h(r.note)}</p>`:''}<div class="line-links">${wfButton('progress-'+kind,r.id,'记录后续结果')}${wfAssistant(kind,r.id)}${sourceButton(r.path)}${sourceButton(r.evidence_path,'查看原始输出')}</div>${wfHistory(r.history)}</div>`).join('');return `<div class="record-toolbar"><button class="primary" data-new-deployment>登记部署记录</button><button class="outline-button" data-new-delivery>登记交付批次</button></div>`+wfSection('部署记录',rows('deployment','deployments')||empty('还没有部署记录，计划与实际结果分别核对。'))+wfSection('交付批次',rows('delivery','deliveries')||empty('还没有交付批次，固定构建和范围后开始准备。'));};
taskRows=function(items){if(!items.length)return wfOriginal.taskRows(items);return `<div class="task-rows">${items.map(t=>`<article class="task-row" data-wf-record="${h(t.id)}"><div class="task-title"><b>${h(t.title)}</b>${tag(t.status,t.status==='已完成'?'green':'amber')}</div><p>${h(t.owner||'负责人待确认')} · ${wfRefs(t).map(vname).map(h).join('；')||'未关联需求版本'}${t.due?' · '+h(t.due):''}</p><p>${h(t.note||'')}</p>${t.evidence?`<p>结果／证据：${h(t.evidence)}</p>`:''}${t.source_validation_id?`<p>来源验证：${h(lists('validations').find(v=>v.id===t.source_validation_id)?.name||'历史验证')}</p>`:''}<div class="line-links"><button class="linked" data-update-task="${h(t.id)}">记录进展 / 状态 →</button>${wfButton('task-details',t.id,'调整行动安排')}${t.source_validation_id?wfButton('build-from-task',t.id,'登记修复后的新实现'):''}${wfAssistant('task',t.id)}${sourceButton(t.evidence_path,'查看原始输出')}</div>${wfHistory(t.arrangement_history,'安排变更')}${wfHistory(t.progress,'进展记录')}</article>`).join('')}</div>`;};
function wfAfterSave(type,payload,next){const cfg={create_requirement:['requirements','需求版本'],link_requirement:['requirements','需求关联'],link_iteration:['iterations','迭代范围'],link_build:['builds','固定构建'],create_iteration:['iterations','迭代范围'],revise_iteration:['iterations','范围修订'],create_build:['builds','固定构建'],record_validation:['validations','验证'],complete_validation:['validations','验证结果'],record_decision:['decisions','客户决定'],update_decision:['decisions','决定进展'],record_deployment:['deployments','部署'],update_deployment:['deployments','部署进展'],record_delivery:['deliveries','交付批次'],update_delivery:['deliveries','交付进展'],create_task:['tasks','行动'],update_task:['tasks','行动进展'],update_task_details:['tasks','行动安排'],confirm_requirement_version:['versions','需求确认']}[type];
 if(!cfg){wfSavedResult=null;return;}
 let all=cfg[0]==='builds'?(next.iterations||[]).flatMap(i=>i.builds||[]):cfg[0]==='versions'?(next.requirements||[]).flatMap(r=>r.versions||[]):next[cfg[0]]||[];
 const id=next.last_action?.record_id||payload.record_id||payload.task_id||(type==='revise_iteration'?payload.iteration_id:'')||payload.version_id||payload.validation_id;
 let r=id?all.find(r=>r.id===id):all.at(-1);
 if(cfg[0]==='requirements'){const req=payload.requirement_id?all.find(r=>r.id===payload.requirement_id):all.find(r=>r.name===payload.name);r=req?.versions?.at(-1);}
 wfSavedResult={project_id:next.active_project?.id,label:cfg[1],record:r,target:cfg[0]==='tasks'?'tasks':cfg[0]==='validations'?'validations':cfg[0]==='decisions'?'decisions':['deployments','deliveries'].includes(cfg[0])?'delivery':'relations',pending:next.save_status==='pending_files'};
 wfAfterRender();
}
function wfValidationFollowup(record){
 if(!record)return '';
 if(wfIsValidationPlan(record))return wfButton('complete-validation',record.id,'填写本次结果');
 const result=record.result||record.status;
 let next='';
 if(record.actual_run&&['未通过','部分通过','受阻'].includes(result)){
  const repair=lists('tasks').filter(t=>t.source_validation_id===record.id&&t.status!=='取消').at(-1);
  next=repair?(repair.status==='已完成'?wfButton('build-from-task',repair.id,'登记修复后的新实现'):`<button type="button" class="linked" data-update-task="${h(repair.id)}">继续跟进原修复行动</button>`):wfButton('task-from-validation',record.id,'建立修复行动');
 }
 if(record.actual_run&&result==='通过'&&builds().find(b=>b.id===wfBuildId(record))?.validation_summary?.full_pass!==false)next=wfButton('deliver-build',wfBuildId(record),'按此构建准备交付')+wfButton('deploy-build',wfBuildId(record),'按需登记此构建部署');
 return next+wfButton('retest',record.id,record.actual_run?'安排后续复测':'安排实际验证');
}
function wfAfterRender(){const main=document.getElementById('main');if(!main)return;main.querySelector('.wf-save-result')?.remove();if(!wfSavedResult||wfSavedResult.project_id!==projectId()||isGlobal())return;const r=wfSavedResult.record;const node=document.createElement('section');node.className='card wf-save-result';node.setAttribute('role','status');node.innerHTML=`<div class="pad"><b>已保存${h(wfSavedResult.label)}${r?'：'+h(r.name||r.title||''):''}</b><p>${wfSavedResult.pending?'管理记录已保存，部分文件待生成，请核对上方失败项后重试。':r?.path?'记录与项目文档已保存：'+h(r.path):'管理记录已保存，可在本项目继续查看。'}</p><div class="line-links">${wfButton('view-saved',r?.id,'查看本次记录')}${sourceButton(r?.path,'打开本次文档')}${sourceButton(r?.evidence_path,'查看原始输出')}${wfSavedResult.label==='固定构建'?wfButton('validate-build',r?.id,'继续验证此构建'):''}${wfSavedResult.label==='迭代范围'||wfSavedResult.label==='范围修订'?`<button class="linked" data-build-for="${h(r?.id)}">继续登记本轮构建</button>`:''}${wfSavedResult.target==='validations'?wfValidationFollowup(r):''}${wfButton('dismiss-save','','收起')}</div></div>`;main.prepend(node);}
document.addEventListener('click',event=>{const b=event.target.closest?.('[data-wf-action]');if(!b)return;event.preventDefault();event.stopImmediatePropagation();const action=b.dataset.wfAction,id=b.dataset.wfId;
 if(action==='requirement-version')return wfOpenRequirementVersion(id);if(action==='confirm-version')return wfConfirmVersion(id);if(action==='revise-iteration')return wfOpenRevision(id);
 if(action==='iteration-for')return openIteration(null,[id]);
 if(action==='complete-validation')return wfCompleteValidation(id);if(action==='build-from-task'){const task=lists('tasks').find(t=>t.id===id);return openBuild(task?.iteration_id||'',null,{task_id:id});}if(action==='validate-build')return openValidation(id);if(action==='deliver-build')return openDelivery(id);if(action==='deploy-build')return openDeployment(id);if(action==='retest')return openValidation('',id);if(action==='task-from-validation')return wfOpenTaskFromValidation(id);if(action==='task-details')return wfTaskDetails(id);
 if(action.startsWith('progress-'))return wfProgress(action.slice(9),id);if(action==='evidence'){if(typeof wfChooseEvidence==='function')return wfChooseEvidence('evidence_path');notify('请在项目资料中核对原始证据，并填写相对位置。');return;}
 if(action==='view-saved'&&wfSavedResult){view=wfSavedResult.target;render();const record=document.querySelector('[data-wf-record="'+id+'"],[data-wf-version="'+id+'"]');if(record){record.setAttribute('tabindex','-1');record.focus();record.scrollIntoView?.({block:'center',behavior:'smooth'});}return;}
 if(action==='dismiss-save'){wfSavedResult=null;wfAfterRender();}
},true);
document.addEventListener('change',event=>{if(event.target.name==='iteration_id'&&event.target.closest('#action-form')?.dataset.type==='update_task_details'){const i=lists('iterations').find(i=>i.id===event.target.value),ids=i?wfRefs(i):versions().map(v=>v.id),field=dialog.querySelector('.version-checks');if(field)field.outerHTML=versionChecks('requirement_version_ids',[],ids);}
 if(event.target.name==='purpose')wfValidationMode(true);if(event.target.name==='result'&&['record_validation','complete_validation'].includes(event.target.closest('#action-form')?.dataset.type))wfValidationMode(false);});

// Updating a selector only refreshes carried context, never the user's description.
document.addEventListener('change',event=>{
 const f=event.target.closest?.('#action-form');if(!f)return;
 if(event.target.name==='build_id'){
  const build=builds().find(b=>b.id===event.target.value),summary=f.querySelector('[data-wf-build-summary] b span');if(summary)summary.textContent=build?build.iteration+' · '+build.name:'请明确选择本次构建';
  const name=f.querySelector('[name="name"]'),kind={record_validation:['验证','validations'],record_deployment:['部署','deployments'],record_delivery:['交付','deliveries']}[f.dataset.type];
  if(name&&kind&&name.value===name.dataset.wfSuggested){name.value=wfSuggestName(build,kind[0],lists(kind[1]));name.dataset.wfSuggested=name.value;}
 }
 if(event.target.name==='iteration_id'&&f.dataset.type==='create_build'&&!f.querySelector('[name="source_validation_id"]')){
  const iteration=lists('iterations').find(i=>i.id===event.target.value),summary=f.querySelector('[data-wf-iteration-summary] b span'),scope=f.querySelector('[data-wf-scope-text]');if(summary)summary.textContent=iteration?.name||'请选择本轮';if(scope)scope.textContent=iteration?.scope||'';
  const name=f.querySelector('[name="name"]');if(name.value===name.dataset.wfSuggested){name.value=wfUniqueName((iteration?.name||'本轮')+' · 实现',builds());name.dataset.wfSuggested=name.value;}
 }
 if(event.target.matches('[data-wf-current-scope]'))wfApplySourceScope(f);
 if(['build_id','iteration_id','requirement_versions','requirement_version_ids','use_current_scope'].includes(event.target.name)){
  const summary=f.querySelector('[data-wf-ref-text]');if(summary)summary.textContent=[...f.querySelectorAll('[name="requirement_versions"]:checked,[name="requirement_version_ids"]:checked')].map(n=>vname(n.value)).join('；')||'尚未选择，请展开补充';
 }
});
