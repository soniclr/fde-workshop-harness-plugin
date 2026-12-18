// One business action can save several fixed records; the Host owns all validation.
const wjTitles={confirm_scope:'确认本轮范围',implementation:'登记成果并继续检查',repair_completion:'提交修复成果并准备复测',validation_result:'安排检查或记录结果',delivery_package:'准备可交接材料'};
const wjId=()=> 'workshop-journey:'+Date.now()+':'+Math.random().toString(36).slice(2);
const wjButton=(operation,options,label)=>`<button type="button" class="linked" data-journey-operation="${h(operation)}" data-journey-options="${h(JSON.stringify(options||{}))}">${h(label)}</button>`;
function wjSummary(title,content){return `<div class="form-field wide wj-context"><b>${h(title)}</b><p>${h(content||'待明确')}</p></div>`;}
function wjAdvanced(body,label='查看或调整已带入内容'){return `<details class="form-field wide wj-advanced"><summary>${h(label)}</summary><div class="form-grid">${body}</div></details>`;}
function wjConditionValue(source,key){return source?.[key]||source?.[{data_version:'dataVersion',config_version:'configVersion'}[key]]||'';}
function wjConditions(source={}){
 const keys=['environment','data_version','config_version'],labels=['本次环境','输入资料版本','配置版本'],known=keys.every(k=>wjConditionValue(source,k));
 return `<details class="form-field wide" data-wj-conditions data-wj-known="${known}"><summary>${known?'已带入条件，只需核对变化':'运行条件 · 安排时可稍后补充'}</summary><p data-wj-condition-summary>${keys.map((k,i)=>labels[i]+'：'+(wjConditionValue(source,k)||'待填写')).map(h).join('；')}</p><div class="form-grid">${keys.map((key,i)=>input(key,labels[i],wjConditionValue(source,key),false)).join('')}</div></details>`;
}
function wjEvidence(name='evidence',label='本次人工核对结论'){
 const path=name==='completion_evidence'?'completion_evidence_path':'evidence_path';
 return area(name,label,'',false)+`<div class="form-field wide">${input(path,'原始输出或来源（项目内文件，选填）','',false)}<button type="button" class="linked" data-wj-evidence="${path}">查找并预览项目证据</button></div>`;
}
function wjCheckFields(source={},mode='none',complete=false){
 return (complete?wfHidden('check_mode','result'):select('check_mode','接下来怎样检查',[{value:'none',label:'这次只登记成果'},{value:'plan',label:'安排检查，尚未运行'},{value:'result',label:'已有运行结果，现在记录'}],mode))+
 `<div class="form-field wide" data-wj-check><div class="form-grid">${wjConditions(source)}${wfSampleFields(source)}<p class="form-field wide small" data-wj-ready-note hidden>先补齐本次实际运行条件，随后填写结果与后续安排；内容在同一次办理中保存。</p><div class="form-field wide" data-wj-result>${select('result','本次实际结论',[{value:'',label:'请核对后选择本次结论'},'未通过','部分通过','通过'],'')}${wjEvidence()}<label class="check-line"><input type="checkbox" name="actual_run"  value="true">我已实际运行本次实现，并核对这次原始输出与结论。</label>${select('followup','结果保存后',[{value:'none',label:'这次只记录结果'},{value:'repair',label:'若有缺口，同时安排修复'},{value:'delivery',label:'若实际通过，同时准备交接'}],'none')}<div class="form-field wide" data-wj-followup-arrangement>${input('owner','修复负责人','',false)}${input('due','约定节点','',false)}</div></div>${source?.id&&(source.actual_run||source.source_validation_id)?`<label class="check-line" data-wj-review><input type="checkbox" name="conditions_reviewed" value="true">已核对本次实现、固定范围与条件变化，原结论不作为本次结果。</label>`:''}</div></div>`;
}
function wjChoose(operation,options,choices,label){
 show(wjTitles[operation],`<p>选择要继续办理的原事项，已有记录和历史沿用。</p><label class="form-field wide">${h(label)}<select data-wj-object aria-label="${h(label)}"><option value="">请明确选择办理对象</option>${choices.map(c=>`<option value="${h(JSON.stringify(c.options))}">${h(c.label)}</option>`).join('')}</select></label><div id="form-error" class="form-error" hidden></div>`,'CONTINUE WORK');
 const chooser=dialog.querySelector('[data-wj-object]');chooser._operation=operation;chooser._options=options;
}
function wfOpenJourney(operation,options={}){
 if(!wjTitles[operation]||!requireProject())return;
 const originalOptions={...options},allVersions=versions(),allBuilds=builds();let fields='',source=null,body='',submit='核对并保存本次办理';
 if(operation==='confirm_scope'){
  const version=allVersions.find(v=>v.id===options.version_id);
  if(!version)return wjChoose(operation,options,allVersions.map(v=>({label:v.requirement+' · '+v.name+' · '+v.status,options:{version_id:v.id}})),'本次需求版本');
  const confirmed=['已确认','已批准'].includes(version.confirmation?.status||version.status),prepareOnly=options.prepare_only===true||confirmed,alreadyPrepared=lists('iterations').some(i=>wfRefs(i).includes(version.id));
  const fixedScope=version.confirmation?.scope||version.summary||'';
  fields=wfHidden('version_id',version.id)+wjSummary(version.requirement+' · '+version.name,fixedScope)+`<label class="check-line"><input name="confirm_requirement" type="checkbox" value="true" ${prepareOnly?'':'checked'}>本次登记原需求确认</label><div class="form-field wide" data-wj-confirm><div class="form-grid">${input('decider','有权确认角色',version.confirmation?.decider||'',false)}${wjEvidence('evidence','本次确认依据与适用条件')}</div></div>`+wjAdvanced(area('scope','本轮要做什么、暂不覆盖什么',fixedScope,true),fixedScope?'调整已带入的本轮范围':'填写本轮范围')+`<label class="check-line"><input name="prepare_iteration" type="checkbox" value="true" ${options.prepare_iteration!==false&&!alreadyPrepared?'checked':''}>同时准备本轮实现安排</label>`+wjAdvanced(input('iteration_name','本轮名称（留空由系统建议）','',false)+input('scope_version','范围版本（留空由系统建议）','',false)+area('remaining','暂不覆盖的内容','',false)+area('note','本次变化说明',options.source_note||'',false),'名称与补充说明（可选）')+`<label class="check-line" data-wj-confirm><input name="confirmed" type="checkbox" value="true">我已核对本次确认角色、依据与适用范围。</label>`;
  body='<p>同一次核对保存范围与本轮安排；只准备工作时可不登记正式确认。</p>';
 }else if(['implementation','repair_completion'].includes(operation)){
  const task=lists('tasks').find(t=>t.id===(options.task_id||options.source_task_id));
  if(operation==='repair_completion'&&!task)return wjChoose(operation,options,lists('tasks').filter(t=>t.source_validation_id&&!['已完成','取消'].includes(t.status)).map(t=>({label:t.title+' · '+t.status,options:{task_id:t.id}})),'本次修复行动');
  source=lists('validations').find(v=>v.id===(options.source_validation_id||task?.source_validation_id));
  const old=allBuilds.find(b=>b.id===wfBuildId(source||{})),iteration=lists('iterations').find(i=>i.id===(options.iteration_id||task?.iteration_id||old?.iteration_id)),version=allVersions.find(v=>v.id===options.version_id),refs=source?wfRefs(source):task&&wfRefs(task).length?wfRefs(task):iteration?wfRefs(iteration):options.requirement_version_ids||version&&[version.id]||[];
  if(!iteration&&!refs.length)return wjChoose(operation,options,[...lists('iterations').map(i=>({label:'本轮：'+i.name,options:{iteration_id:i.id}})),...allVersions.filter(v=>['已确认','已批准'].includes(v.confirmation?.status||v.status)).map(v=>({label:'需求：'+v.requirement+' · '+v.name,options:{version_id:v.id}}))],'成果所属范围');
  if(operation==='repair_completion'&&task.status==='已完成')return wfOpenJourney('implementation',{...options,source_task_id:task.id});
  fields=(iteration?wfHidden('iteration_id',iteration.id):'')+(task?wfHidden('source_task_id',task.id):'')+(source?wfHidden('source_validation_id',source.id):'')+refs.map(id=>wfHidden('requirement_version_ids',id)).join('')+wjSummary(task?'原行动：'+task.title:iteration?'本轮：'+iteration.name:'沿已确认需求准备本轮',refs.map(vname).join('；'))+area('summary','本次改动与成果位置',options.source_note||'',true);
  if(operation==='repair_completion')fields+=wjEvidence('completion_evidence','已实际核对的修复完成依据')+`<label class="check-line"><input type="checkbox" name="confirmed" value="true">已核对实际修复结果，本次完成原行动；复测另按本次结果判断。</label>`;
  fields+=wjCheckFields(source||{},options.check_mode|| (source?'plan':'none'))+wjAdvanced(input('name','成果名称（留空由系统建议）','',false)+input('check_name','检查名称（留空由系统建议）','',false)+area('note','补充说明','',false),'名称与补充说明（可选）');
  body='<p>只补这次变化。所属范围和来源已带入，名称可由系统维护；检查安排与成果可一次保存。</p>';
 }else if(operation==='validation_result'){
  const validation=lists('validations').find(v=>v.id===options.validation_id),plan=validation&&wfIsValidationPlan(validation)?validation:null,requestedBuild=allBuilds.find(b=>b.id===options.build_id);
  source=plan||lists('validations').find(v=>v.id===(options.source_validation_id||validation?.id||requestedBuild?.source_validation_id));
  if(validation&&!plan&&!options.build_id)return wjChoose(operation,{...options,validation_id:'',source_validation_id:validation.id},allBuilds.filter(b=>wfRefs(validation).every(id=>wfRefs(b).includes(id))).map(b=>({label:b.name+' · '+(b.current_status||b.status),options:{build_id:b.id}})),'本次复测实现');
  const build=requestedBuild||allBuilds.find(b=>b.id===wfBuildId(plan||source||{}));
  if(!build)return wjChoose(operation,options,allBuilds.map(b=>({label:b.iteration+' · '+b.name,options:{build_id:b.id}})),'本次检查实现');
  const existingPlans=lists('validations').filter(v=>wfBuildId(v)===build.id&&wfIsValidationPlan(v));
  if(!plan&&!options.new_check&&existingPlans.length>1)return wjChoose(operation,options,[...existingPlans.map(v=>({label:'继续原计划：'+v.name,options:{validation_id:v.id}})),{label:'另记一次检查，不使用已有计划',options:{new_check:true,build_id:build.id}}],'本次检查事项');
  const priorPlan=plan||(!options.new_check&&existingPlans.length===1?existingPlans[0]:null);if(priorPlan)source=priorPlan;
  fields=wfHidden('build_id',build.id)+(priorPlan?wfHidden('validation_id',priorPlan.id):source?wfHidden('source_validation_id',source.id):'')+wjSummary(priorPlan?'原检查计划：'+priorPlan.name:'本次固定实现：'+build.name,wfRefs(build).map(vname).join('；'))+wjCheckFields(priorPlan||source||{},'result',!!priorPlan)+wjAdvanced(area('note','补充说明',options.source_note||'',false)+input('name','检查名称（留空由系统建议）','',false));
  body='<p>已有计划就在原事项填写结果；没有计划可直接登记实际结果。旧失败和原件保留。</p>';
 }else{
  const delivery=lists('deliveries').find(d=>d.id===options.delivery_id);
  if(!delivery)return wjChoose(operation,options,lists('deliveries').map(d=>({label:d.name+' · '+d.status,options:{delivery_id:d.id}})),'本次交接批次');
  fields=wfHidden('delivery_id',delivery.id)+wjSummary(delivery.name,'当前：'+delivery.status+'；固定实现：'+bname(wfBuildId(delivery)))+`<section class="form-field wide" data-wj-readiness role="status">正在核对本批材料、固定范围与缺项…</section><label class="check-line"><input type="checkbox" name="confirmed" value="true" required>我已核对本次选定材料，仅生成本机交接包；客户提交与验收另按真实回复办理。</label>`;
  submit='生成并校验交接材料';body='<p>核对材料缺项，生成独立清单与原件快照；已有包和历史不覆盖。</p>';
 }
 const context={...originalOptions};delete context.source_note;
 show(wjTitles[operation],body+`<form id="workflow-journey-form" data-type="workflow:${operation}" data-journey-operation="${operation}">${wfHidden('journey_context',JSON.stringify(context))}${wfHidden('request_id',wjId())}<div class="form-grid">${fields}</div><div id="form-error" class="form-error" hidden></div><button type="submit" class="primary">${submit}</button><button type="button" class="linked dialog-close">稍后继续</button></form>`,'CONTINUE WORK');
 if(operation==='validation_result')dialog.querySelector('[name=check_mode] option[value=none]')?.remove();wjSync();if(operation==='confirm_scope'&&!dialog.querySelector('[name=scope]').value)dialog.querySelector('[name=scope]').closest('details').open=true;if(operation==='delivery_package')wjReadiness(options.delivery_id);
}
function wjSync(){
 const f=document.getElementById('workflow-journey-form');if(!f)return;const op=f.dataset.journeyOperation,mode=f.querySelector('[name=check_mode]')?.value;
 if(op==='confirm_scope'){
  const confirm=f.querySelector('[name=confirm_requirement]').checked;f.querySelectorAll('[data-wj-confirm]').forEach(n=>n.hidden=!confirm);for(const n of ['decider','evidence','confirmed'])f.querySelector('[name='+n+']').required=confirm;
 }else if(mode){
  const actual=mode==='result',check=mode!=='none';wfSampleMode(f,actual);f.querySelector('[data-wj-check]').hidden=!check;f.querySelector('[data-wj-result]').hidden=!actual;
  for(const n of ['environment','data_version','config_version','evidence','result','actual_run']){const field=f.querySelector('[name='+n+']');if(field)field.required=actual;}
  const conditions=f.querySelector('[data-wj-conditions]');if(conditions){const keys=['environment','data_version','config_version'],labels=['环境','资料版本','配置版本'],missing=keys.filter(key=>!f.querySelector('[name='+key+']').value.trim());if(actual&&missing.length)conditions.open=true;else if(actual&&conditions.dataset.wjIncomplete==='true')conditions.open=false;conditions.dataset.wjIncomplete=String(missing.length>0);f.querySelector('[data-wj-result]').hidden=!actual||missing.length>0;f.querySelector('[data-wj-ready-note]').hidden=!actual||!missing.length;conditions.querySelector('summary').textContent=actual?(missing.length?'本次实际条件 · 还需补齐 '+missing.map(key=>labels[keys.indexOf(key)]).join('、'):'本次条件已齐全 · 核对变化'):(missing.length?'运行条件（选填，可到实际运行时补齐）':'已带入上次条件 · 仅核对变化');conditions.querySelector('[data-wj-condition-summary]').textContent=keys.map((key,index)=>labels[index]+'：'+(f.querySelector('[name='+key+']').value||'待填写')).join('；');}
  const reviewed=f.querySelector('[name=conditions_reviewed]');if(reviewed)reviewed.required=check;
  if(!actual){const run=f.querySelector('[name=actual_run]');if(run)run.checked=false;}
  const follow=f.querySelector('[name=followup]');if(follow){follow.closest('.form-field').hidden=!actual;const arrange=f.querySelector('[data-wj-followup-arrangement]');if(arrange)arrange.hidden=!actual||follow.value!=='repair';f.querySelector('[name=owner]').required=actual&&follow.value==='repair';}
 }
 if(op==='repair_completion'){f.querySelector('[name=completion_evidence]').required=true;f.querySelector('[name=confirmed]').required=true;}
}
async function wjReadiness(id){
 const f=document.getElementById('workflow-journey-form'),node=f?.querySelector('[data-wj-readiness]'),project=projectId();if(!node)return;
 f.querySelector('[type=submit]').disabled=true;
 try{const value=await api('/api/delivery-readiness?project_id='+encodeURIComponent(project)+'&delivery_id='+encodeURIComponent(id));if(!node.isConnected||project!==projectId())return;node._value=value;
  const missing=value.missing||[];node.innerHTML=`<h3>本批交接材料</h3>${missing.length?`<div class="warning"><b>仍需处理</b><ul>${missing.map(x=>'<li>'+h(typeof x==='string'?x:x.message||x.label||x.path)+'</li>').join('')}</ul></div>`:'<p>本批固定记录与材料已找到，可生成清单并继续核对。</p>'}<div>${(value.files||[]).map(file=>`<label class="check-line"><input type="checkbox" name="package_paths" value="${h(file.path)}" ${file.exists?'checked':'disabled'}>${h(file.label||file.path)}${file.exists?'':' · 原件缺失'} ${file.exists?`<button type="button" class="linked" data-wj-package-preview="${h(file.path)}">预览</button>`:''}</label>`).join('')}</div><details><summary>已有交接包 · ${(value.packages||[]).length} 份</summary>${(value.packages||[]).map(p=>`<p>${sourceButton(p.index_path,'重新打开材料清单')}${sourceButton(p.manifest_path,'查看校验清单')}</p>`).join('')||'<p>尚未生成交接包。</p>'}</details>`;
  const draft=wsRead('draft:'+wsDraftKey,null);if(draft)for(const field of f.querySelectorAll('[name=package_paths]')){const saved=draft.fields.find(item=>item.name==='package_paths'&&item.value===field.value);if(saved&&!field.disabled)field.checked=!!saved.checked;}
  f.querySelector('[type=submit]').disabled=value.can_package===false;
 }catch(error){if(node.isConnected)node.textContent=error.message;}
}
function wjReceipt(next,operation,payload){
 const last=next.last_action||{},primary=last.primary||last.records?.at(-1),kind=primary?.kind;
 const collections={version:(next.requirements||[]).flatMap(r=>r.versions||[]),iteration:next.iterations||[],build:(next.iterations||[]).flatMap(i=>i.builds||[]),validation:next.validations||[],task:next.tasks||[],delivery:next.deliveries||[]};
 let record=collections[kind]?.find(r=>r.id===primary.id),target={version:'relations',iteration:'relations',build:'relations',validation:'validations',task:'tasks',delivery:'delivery'}[kind];
 if(!record){const type=operation==='confirm_scope'?'create_iteration':operation==='validation_result'?'record_validation':'create_build';wfAfterSave(type,payload,next);return;}
 wfSavedResult={project_id:next.active_project.id,label:last.summary||'本次办理',record,target,pending:next.save_status==='pending_files'};
}
async function wjSubmit(f){
 if(busy)return;const id=projectId(),revision=state.revision,key=wsDraftKey,op=f.dataset.journeyOperation,fd=new FormData(f),payload=Object.fromEntries(fd);delete payload.request_id;delete payload.journey_context;payload.requirement_version_ids=fd.getAll('requirement_version_ids');
 for(const name of ['confirmed','actual_run','conditions_reviewed','confirm_requirement','prepare_iteration'])payload[name]=fd.get(name)==='true';
 if(op==='repair_completion')payload.completion_note=payload.summary;
 if(['implementation','repair_completion'].includes(op))for(const key of ['validation_id','version_id'])delete payload[key];
 const mode=payload.check_mode;if(mode==='result')payload.confirmed=payload.actual_run||payload.confirmed;else payload.followup='none';if(op==='validation_result'&&mode==='none')throw new Error('请选择安排检查或填写实际结果。');
 if(mode==='plan'){payload.actual_run=false;delete payload.result;delete payload.evidence;delete payload.evidence_path;}
 if(op==='validation_result'&&mode==='plan'){
  // Planning has the same fixed-input path as the existing complete archive form.
  const planPayload={name:payload.name||wfSuggestName(builds().find(b=>b.id===payload.build_id),'检查',lists('validations')),build_id:payload.build_id,source_validation_id:payload.source_validation_id||'',requirement_version_ids:wfRefs(builds().find(b=>b.id===payload.build_id)||{}),purpose:'plan',result:'未运行',sample_id:payload.sample_id,sample_input:payload.sample_input,expected_output:payload.expected_output,environment:payload.environment,data_version:payload.data_version,config_version:payload.config_version,note:payload.note,conditions_reviewed:payload.conditions_reviewed,actual_run:false};
  wsSaveDraft();await saveAction('record_validation',planPayload);return;
 }
 wsSaveDraft();busy=true;const buttons=[...f.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 try{
  const next=op==='delivery_package'?await api('/api/delivery-package',{project_id:id,revision,delivery_id:payload.delivery_id,paths:fd.getAll('package_paths'),confirmed:payload.confirmed,request_id:fd.get('request_id')}):await api('/api/workflow',{project_id:id,revision,operation:op,payload,request_id:fd.get('request_id')});
  if(projectId()!==id)return;state=next;wsClearDraft(key);wjReceipt(next,op,payload);await refreshPortfolio();dialog.close();render();wsRememberNavigation();notify(next.save_status==='pending_files'?'记录已保存，部分文件待重试。':'本次办理已保存。');
  if(op==='delivery_package'&&next.package){show('交接材料已生成',`<p>独立材料包已保存，状态仍按本批真实进展跟进。</p>${sourceButton(next.package.index_path,'打开并核对材料清单')}${sourceButton(next.package.reading_path,'打开阅读稿')}${sourceButton(next.package.manifest_path,'查看原件校验清单')}<div id="form-error" class="form-error" hidden></div>`,'HANDOVER MATERIALS');}
 }catch(error){formError(error.message);if(error.status===409){const box=document.getElementById('form-error');if(box&&!box.querySelector('[data-ws-refresh-draft]'))box.insertAdjacentHTML('beforeend','<button type="button" class="linked" data-ws-refresh-draft>保留输入并读取最新记录</button>');}}finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
document.addEventListener('submit',event=>{const f=event.target;if(f.id!=='workflow-journey-form')return;event.preventDefault();event.stopImmediatePropagation();wjSubmit(f).catch(error=>formError(error.message));},true);
document.addEventListener('change',event=>{const chooser=event.target.closest('[data-wj-object]');if(chooser&&chooser.value){wfOpenJourney(chooser._operation,{...chooser._options,...JSON.parse(chooser.value)});return;}if(event.target.closest('#workflow-journey-form')){wjSync();wsSaveDraft();}});
document.addEventListener('click',event=>{const b=event.target.closest('button[data-journey-operation],button[data-wj-evidence],button[data-wj-package-preview]');if(!b)return;event.preventDefault();event.stopImmediatePropagation();if(b.dataset.journeyOperation)wfOpenJourney(b.dataset.journeyOperation,JSON.parse(b.dataset.journeyOptions||'{}'));else if(b.dataset.wjEvidence)wsEvidenceOverlay(b.dataset.wjEvidence);else wsEvidenceOverlay('evidence_path',b.dataset.wjPackagePreview);},true);
// Keep the complete archive available while making the business action primary.
function wjCompactLinks(host,primary){
 if(!host||host.querySelector('[data-wj-primary]'))return;
 const old=[...host.children];const main=document.createElement('div');main.dataset.wjPrimary='';main.className='line-links';main.innerHTML=primary;host.prepend(main);
 if(old.length){const more=document.createElement('details');more.className='wj-more';more.innerHTML='<summary>更多办理与历史</summary><div class="line-links"></div>';old.forEach(node=>more.lastElementChild.append(node));host.append(more);}
}
function wjEnhance(){
 const main=document.getElementById('main');if(!main||!projectId()||isGlobal())return;
 for(const row of main.querySelectorAll('[data-wf-version]')){const version=versions().find(v=>v.id===row.dataset.wfVersion);if(!version)continue;wjCompactLinks(row.lastElementChild,wjButton('confirm_scope',{version_id:version.id,prepare_only:['已确认','已批准'].includes(version.confirmation?.status||version.status)},['已确认','已批准'].includes(version.confirmation?.status||version.status)?'安排本轮工作':'核对范围并继续')+wjButton('implementation',{version_id:version.id},'登记本次成果'));}
 for(const row of main.querySelectorAll('[data-wf-record]')){
  const id=row.dataset.wfRecord,links=[...row.children].find(n=>n.classList.contains('line-links'));if(!links)continue;
  const iteration=lists('iterations').find(i=>i.id===id),build=builds().find(b=>b.id===id),validation=lists('validations').find(v=>v.id===id),task=lists('tasks').find(t=>t.id===id),batch=lists('deliveries').find(d=>d.id===id);
  const current=build||iteration;if(current?.current_status&&!row.querySelector('[data-wj-current-status]')){const status=document.createElement('p');status.dataset.wjCurrentStatus='';status.textContent='当前成果：'+current.current_status;links.before(status);if(current.recorded_status){const history=document.createElement('details');history.innerHTML='<summary>登记时状态</summary>';const label=document.createElement('p');label.textContent=current.recorded_status;history.append(label);links.append(history);}}
  if(iteration)wjCompactLinks(links,wjButton('implementation',{iteration_id:id},'登记成果并继续检查'));
  else if(build)wjCompactLinks(links,wjButton('validation_result',{build_id:id},'检查这次成果'));
  else if(validation)wjCompactLinks(links,wjButton('validation_result',{validation_id:id},wfIsValidationPlan(validation)?'填写本次结果':'再检查一次'));
  else if(task?.source_validation_id&&task.status!=='取消')wjCompactLinks(links,wjButton(task.status==='已完成'?'implementation':'repair_completion',{task_id:id},task.status==='已完成'?'登记修复成果并复测':'提交修复成果并复测'));
  else if(batch)wjCompactLinks(links,wjButton('delivery_package',{delivery_id:id},'核对并生成交接材料')+wfButton('progress-delivery',id,'记录实际交接回复'));
 }
 const saved=main.querySelector('.wf-save-result .line-links');if(saved&&wfSavedResult?.record&&!saved.querySelector('[data-wj-primary]')){
  const r=wfSavedResult.record,target=wfSavedResult.target;let primary='';
  if(target==='validations'){
   if(wfIsValidationPlan(r))primary=wjButton('validation_result',{validation_id:r.id},'填写这次检查结果');
   else if(r.actual_run&&(r.result||r.status)==='通过'&&builds().find(b=>b.id===wfBuildId(r))?.validation_summary?.full_pass===false)primary=wjButton('validation_result',{build_id:wfBuildId(r)},'核对剩余样本或复测条件');
   else if(r.actual_run&&(r.result||r.status)==='通过')primary=wfButton('deliver-build',wfBuildId(r),'按本次成果准备交接');
   else if(r.actual_run){const repair=lists('tasks').filter(t=>t.source_validation_id===r.id&&!['已完成','取消'].includes(t.status)).at(-1);primary=repair?wjButton('repair_completion',{task_id:repair.id},'提交原行动的修复成果'):wfButton('task-from-validation',r.id,'安排这次修复');}
  }else if(target==='delivery')primary=wjButton('delivery_package',{delivery_id:r.id},'核对并生成交接材料');
  else if(target==='tasks'&&r.source_validation_id)primary=wjButton(r.status==='已完成'?'implementation':'repair_completion',{task_id:r.id},'继续办理这次修复');
  else if(builds().some(b=>b.id===r.id))primary=wjButton('validation_result',{build_id:r.id},'检查这次成果');
  else if(lists('iterations').some(i=>i.id===r.id))primary=wjButton('implementation',{iteration_id:r.id},'登记本轮成果');
  else if(versions().some(v=>v.id===r.id))primary=wjButton('confirm_scope',{version_id:r.id,prepare_only:true},'准备本轮工作');
  if(primary)wjCompactLinks(saved,primary);
 }
}
const wjBeforeAfterRender=wfAfterRender;wfAfterRender=function(){wjBeforeAfterRender();wjEnhance();};
const wjOriginalDelivery=openDelivery;openDelivery=function(buildId=''){
 if(!requireProject())return;const all=builds(),chosen=all.find(b=>b.id===buildId);
 if(!chosen)return wjOriginalDelivery(buildId);
 const name=wfSuggestName(chosen,'交接准备',lists('deliveries'));
 show('准备这次成果的交接',wfForm('record_delivery',wjSummary(chosen.name,wfRefs(chosen).map(vname).join('；'))+wfHidden('build_id',chosen.id)+wfRefs(chosen).map(id=>wfHidden('requirement_version_ids',id)).join('')+wfHidden('status','待组包')+wjAdvanced(input('name','交接批次名称',name)+wfEvidence('',false),'修改建议名称或补充说明'),'<p>先保存固定批次，再核对并生成材料。正式交接回复在原批次继续记录。</p>'),'HANDOVER PREPARATION');
};
