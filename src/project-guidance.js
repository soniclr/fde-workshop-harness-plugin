// A compact hint reads saved records. It never changes project stages or approval.
// Injected after the daily workspace so its render preserves the inline draft.
const pgOriginal={render,show};
function pgLatest(records){const byId=new Map(records.map(r=>[r.id,r]));for(const event of lists('activity').slice().reverse()){const record=byId.get(event.after_value?.id);if(record)return record;}return records.at(-1);}
function pgNext(){
 const reqs=versions(),iterations=lists('iterations'),allBuilds=builds(),checks=lists('validations');
 const engagement=state.engagement_summary;
 if(engagement&&['本期完成','已结束','暂停'].includes(engagement.status))return {now:engagement.current,next:engagement.status==='暂停'?'查询恢复条件':'查看本期成果与留存事项',action:'engagement-retained',id:projectId(),help:'本期成果、核对回执和未决事项分别保留。查询不会更改状态；继续新一期或恢复项目时再明确约定。'};
 if(engagement&&['调研成果','合同与方案'].includes(engagement.endpoint)){
  const next=engagement.next_action||{};
  if(next.kind==='professional')return {now:engagement.current,next:engagement.next_step,action:'professional',id:next.record_id,help:next.reason};
  if(next.intent==='close_period')return {now:engagement.current,next:engagement.next_step,action:'report-close',id:projectId(),help:next.reason};
  if(next.kind==='task'&&lists('tasks').some(t=>t.id===next.record_id))return {now:engagement.current,next:'继续：'+next.label,action:'progress-task',id:next.record_id,help:next.reason||'沿原行动只补这次进展。'};
  if(next.kind==='decision'&&lists('decisions').some(d=>d.id===next.record_id))return {now:engagement.current,next:'跟进：'+next.label,action:'progress-decision',id:next.record_id,help:next.reason||'核对本期需要的实际回复与来源，继续原事项。'};
  return {now:engagement.current,next:engagement.next_step,action:'engagement-next',id:projectId(),help:'让助手根据本期目标与已有成果整理下一步；正式结论与收尾由本人核对。'};
 }
 if(state.context?.trial_mode==='人工流程'){
  // Follow the same active record and reminder deferrals as the conversation.
  const focus=state.method_guidance?.focus||{};
  const next={now:'本期先试行人工流程',next:focus.title||'和助手核对观察安排',action:'manual-observe',id:projectId(),help:focus.why||'观察同类业务改动前后的处理和等待，约定异常接手人和退出条件。'};
  if(focus.kind==='decision'&&lists('decisions').some(d=>d.id===focus.record_id))return {...next,action:'progress-decision',id:focus.record_id};
  if(focus.kind==='task'&&lists('tasks').some(t=>t.id===focus.record_id))return {...next,action:'progress-task',id:focus.record_id};
  return next;
 }
 if(engagement?.endpoint==='待明确'&&!reqs.length&&!iterations.length&&!allBuilds.length&&!lists('tasks').some(t=>!['已完成','取消'].includes(t.status))&&!lists('decisions').some(d=>!['已确认','已批准','拒绝','不通过','撤回'].includes(d.status)))return {now:engagement.current||'这期要交回什么尚待明确',next:'说明这期要交回什么',action:'engagement-next',id:projectId(),help:'直接告诉助手本期要解决的问题、希望交回的成果和已有资料，无需先建立需求或工程安排。'};
 const early=!iterations.length&&!allBuilds.length&&/调查|待确认/.test(state.context?.stage||'待确认');
 if(early){
  const tasks=lists('tasks').filter(t=>!['已完成','取消'].includes(t.status)),available=tasks.filter(t=>!['等待他人','等待实现','受阻'].includes(t.status));
  const decisions=lists('decisions').filter(d=>!['已确认','已批准','不通过','拒绝','撤回'].includes(d.status)),task=pgLatest(available),decision=pgLatest(decisions),waiting=pgLatest(tasks);
  if(task)return {now:'调查与范围仍有行动待推进',next:'继续：'+task.title,action:'progress-task',id:task.id,help:'沿用现有行动记录调查进展；范围、材料与有权角色的回复继续按实际来源核对。'};
  if(decision)return {now:'当前范围仍有事项待确认',next:'跟进：'+decision.name,action:'progress-decision',id:decision.id,help:'在原事项追加实际回复与适用条件；没有取得有效回复时保留待确认。'};
  if(waiting)return {now:'调查行动仍在等待或受阻',next:'跟进：'+waiting.title,action:'progress-task',id:waiting.id,help:'继续原行动，记录当前缺口与下一次跟进安排。'};
 }
 if(!iterations.length&&!allBuilds.length){
  const pending=pgLatest(reqs.filter(v=>!['已确认','已批准','已废弃','不通过','撤回'].includes(v.confirmation?.status||v.status)));
  if(pending)return {now:'需求范围仍待核对确认',next:'核对：'+pending.requirement+' · '+pending.name,action:'confirm-version',id:pending.id,help:'核对原需求的适用范围、有权角色与实际依据；可连同本轮安排一次保存，尚未确认时只准备工作。'};
  if(early&&reqs.length)return {now:'当前仍以调查与范围为主',next:'安排下一步调查',action:'next-action',id:'',help:'按当前调查目标安排需要继续的工作；准备进入实现时，可在这里核对已确认范围并建立本轮安排。'};
 }
 if(!reqs.length)return {now:'还没有明确的需求范围',next:'明确首项需求',action:'requirement',id:'',help:'先写业务范围与验收要点；客户确认从原需求的“记录确认”办理。'};
 if(!iterations.length){const version=pgLatest(reqs);return {now:'已有需求版本，还没有本轮安排',next:'安排本轮实现',action:'iteration',id:version.id,help:'带入需求版本与范围，只调整这轮实际要做的内容；待确认状态仍需跟进。'};}
 if(!allBuilds.length){const iteration=pgLatest(iterations),pending=pgLatest(reqs.filter(v=>wfRefs(iteration).includes(v.id)&&!['已确认','已批准'].includes(v.confirmation?.status||v.status)));if(pending)return {now:'本轮已准备，需求范围仍待核对',next:'核对：'+pending.requirement+' · '+pending.name,action:'confirm-version',id:pending.id,help:'本轮安排可以先准备；开始实现前，沿原需求核对有权角色、依据与适用范围。'};return {now:'本轮范围已记录，尚无具体实现',next:'登记本轮实现',action:'build',id:iteration.id,help:'记录本次实现改动与可运行入口，验证会固定引用这份实现。'};}
 const build=pgLatest(allBuilds),current=checks.filter(v=>wfBuildId(v)===build.id),latest=pgLatest(current);
 if(!latest)return {now:'已有具体实现，尚无验证记录',next:'安排这份实现的验证',action:'validation',id:build.id,help:'已带入具体实现和需求范围；未实际运行时保持验证计划。'};
 if(wfIsValidationPlan(latest))return {now:'已有验证计划，尚未填写本次结果',next:'填写本次验证结果',action:'complete-validation',id:latest.id,help:'沿用计划身份与固定实现，核对本次条件后补充实际结论和原始输出。'};
 if(!latest.actual_run)return {now:'已有结果样例，尚无本次实际运行记录',next:'安排实际验证',action:'actual-validation',id:latest.id,help:'样例不能证明实现可用；实际验证重新核对条件和输出。'};
 if((latest.result||latest.status)==='通过'&&!wfRefs(build).every(id=>wfRefs(latest).includes(id)))return {now:'已有实际结果，尚未覆盖这份实现的全部范围',next:'核对其余范围的检查结果',action:'validation',id:build.id,help:'本次通过仅对应已检查的范围；继续原实现核对其余范围，不把局部结果写成整体通过。'};
 if((latest.result||latest.status)!=='通过'){
  const repairs=lists('tasks').filter(t=>t.source_validation_id===latest.id&&t.status!=='取消'),repair=pgLatest(repairs.filter(t=>t.status!=='已完成'))||pgLatest(repairs);
  if(repair&&repair.status!=='已完成')return {now:'实际验证仍有缺口，修复行动正在跟进',next:'继续：'+repair.title,action:'progress-task',id:repair.id,help:'先在原行动记录修复进展与剩余缺口；有具体修复实现后，可从行动旁登记新实现并重新验证。'};
  return {now:'实际验证仍有缺口',next:repair?'登记修复后的新实现':'安排修复行动',action:repair?'repair-build':'repair-task',id:repair?.id||latest.id,help:repair?'带入修复来源与原固定范围，登记新实现后重新验证；原结果保留。':'行动会沿用来源验证的构建、需求与所属本轮，明确要修复的结果。'};
 }
 const delivery=lists('deliveries').slice().reverse().find(d=>wfBuildId(d)===build.id);
 if(delivery)return {now:'已有交付批次 · '+delivery.status,next:delivery.status==='待组包'?'准备并核对交接材料':'跟进这批交付',action:delivery.status==='待组包'?'delivery-package':'delivery-progress',id:delivery.id,help:'在当前批次核对缺项、生成并重开材料；实际提交和客户确认按真实回复另行记录。'};
 return {now:'这份实现有实际通过记录，交付尚待准备',next:'按此实现准备交付',action:'delivery',id:build.id,help:'已带入通过结果对应的固定实现；验证通过不代表客户已批准或完成验收。'};
}
function pgImplementationVersion(){
 if(state.context?.trial_mode==='人工流程')return null;
 if(['调研成果','合同与方案'].includes(state.engagement_summary?.endpoint)||['本期完成','已结束','暂停'].includes(state.engagement_summary?.status))return null;
 if(lists('iterations').length||builds().length||!/调查|待确认/.test(state.context?.stage||'待确认'))return null;
 return pgLatest(versions().filter(v=>['已确认','已批准'].includes(v.confirmation?.status||v.status)));
}
function pgAfterRender(){
 const main=document.getElementById('main');if(!main)return;
 main.querySelector('.pg-guidance')?.remove();
 if(!projectId()||isGlobal()||['home','project_management','methods','files','activity'].includes(view))return;
 // Replace the old three parallel suggestions with one specific next step.
 main.querySelector('.ws-next')?.remove();
 const next=pgNext(),ready=pgImplementationVersion(),node=document.createElement('section');node.className='pg-guidance';node.setAttribute('aria-label','当前记录与下一步');
 node.innerHTML=`<div><span>现在</span><b>${h(next.now)}</b></div><button type="button" class="linked" data-pg-action="${h(next.action)}" data-pg-id="${h(next.id)}">下一步：${h(next.next)} →</button><details><summary>为什么做这一步</summary><p>${h(next.help)}</p>${ready?`<div class="pg-stage-choice"><p>已确认范围：${h(ready.requirement)} · ${h(ready.name)}。如果已准备进入实现，可先核对本轮要做的范围；项目阶段仍按实际进展确认。</p><button type="button" class="linked" data-pg-action="iteration" data-pg-id="${h(ready.id)}" data-pg-prepare-implementation>准备本轮实现 →</button></div>`:''}</details>`;
 const heading=main.querySelector('.dw-pagehead,.header');if(heading)heading.after(node);else main.prepend(node);
 const frame=main.closest('.fde-web-document');if(frame&&!frame.querySelector('#project-guidance-style')){const style=document.createElement('style');style.id='project-guidance-style';style.textContent=`.pg-guidance{display:flex;gap:8px 18px;align-items:center;flex-wrap:wrap;padding:10px 0 14px;margin-bottom:14px;border-bottom:1px solid #dfe5ed;font-size:12px}.pg-guidance>div{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.pg-guidance span{color:#849177;font-size:10px}.pg-guidance b{font-size:12px;font-weight:500;color:#4b6446}.pg-guidance details{font-size:10px;color:#85917c}.pg-guidance details p{font-size:11px;line-height:1.8;max-width:650px;margin:7px 0 0}.pg-guidance summary{cursor:pointer}.pg-stage-choice{border-top:1px solid #dce4d5;margin-top:9px;padding-top:3px}.pg-form-hint{font-size:12px;line-height:1.8;color:#617857;margin:0 0 16px}.pg-form-hint p{margin:0 0 5px}.pg-form-hint details{font-size:11px;color:#819174}.pg-form-hint summary{cursor:pointer}@media(max-width:700px){.pg-guidance{align-items:flex-start;gap:8px 12px}}`;frame.append(style);}
}
const pgFormCopy={
 create_requirement:['把一个需求的业务范围与验收要点留成固定版本。','已带入版本建议；补充或核对名称、范围，正式确认另行记录。'],
 confirm_requirement_version:['在原需求版本追加本次确认，不改历史内容。','已带入范围与现有确认角色；补本次变化、角色依据和适用条件。'],
 create_iteration:['把已明确的需求安排进本轮，界定这轮要实现的内容。','从需求进入时已带入版本与范围；核对本轮名称、范围和暂不覆盖的部分。'],
 revise_iteration:['在同一本轮记录范围变化，已有实现和验证保持原引用。','已带入当前范围；补本次变化，核对旧引用的影响。'],
 create_build:['登记一份具体实现，供后续验证固定引用。','已带入所属本轮和固定范围；只补本次实现改动、代码位置与运行入口。'],
 record_validation:['安排检查或登记一次实际结果，结论对应具体实现。','从实现进入时已带入固定范围；计划无需填写运行证据，实际结果再展开核对。'],
 complete_validation:['在这项验证计划记录本次结果，保留同一身份和原计划。','已带入固定实现、需求和原条件；核对本次变化后补结论、原始输出与实际运行确认。'],
 create_task:['安排一项可继续跟进的工作。','来源明确时已带入关联；核对要做什么和负责人，其余按需补充。'],
 update_task:['在原行动记录这次进展，已有安排与历史保留。','已带入负责人和固定关联；补本次进展，完成时再核对实际结果与依据。'],
 update_task_details:['调整原行动的安排，已有进展和完成依据保留。','已带入当前安排；只改有变化的部分并说明原因。'],
 record_decision:['记录一个需要客户或有权角色决定的事项。','尚未取得有效回复时保持待确认；确认需要角色、适用范围与可追溯依据。'],
 update_decision:['在原决定事项记录后续回复与条件。','已带入原事项与范围；补本次实际回复、角色和依据。'],
 record_deployment:['记录固定实现的一次部署计划或实际结果。','指定实现后带入建议名称；补环境，实际部署状态须有本次依据。'],
 update_deployment:['在原部署记录后续结果，保持固定实现。','已带入环境和原状态；补本次变化与实际依据。'],
 record_delivery:['按固定实现准备一个交付批次。','指定实现后带入需求范围与建议名称；先准备，取得客户回复后再确认。'],
 update_delivery:['在原交付批次追加本次进展与客户回复。','已带入固定实现和范围；补本次变化，正式确认须核对有权角色与依据。']
};
show=function(title,body,kicker){
 pgOriginal.show(title,body,kicker);
 const f=document.getElementById('action-form'),copy=pgFormCopy[f?.dataset.type];if(!copy)return;
 const hint=document.createElement('aside');hint.className='pg-form-hint';hint.innerHTML=`<p>${h(copy[0])} ${h(copy[1])}</p><details><summary>记录前的核对</summary><p>名称建议可以改。已带入的信息仍需本人核对；证据、实际运行、客户确认分别以本次有效来源为准。</p></details>`;f.prepend(hint);
};
render=function(){pgOriginal.render();pgAfterRender();};
document.addEventListener('click',event=>{
 const button=event.target.closest?.('[data-pg-action]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();
 if(typeof dwPersistInlineDraft==='function')dwPersistInlineDraft();
 const id=button.dataset.pgId,action=button.dataset.pgAction;
 if(action==='progress-task'){const row=dwLayout==='daily'?document.querySelector('[data-dw-task="'+id+'"]'):null;if(row)return row.click();return openTaskUpdate(id);}
 if(action==='progress-decision')return wfProgress('decision',id);
 if(action==='confirm-version')return typeof wfOpenJourney==='function'?wfOpenJourney('confirm_scope',{version_id:id}):wfConfirmVersion(id);
 if(action==='engagement-retained')return obAgent('请只读查询当前项目的本期结论、成果、核对回执、遗留事项与恢复条件，说明原记录；不生成候选、不改变状态、不自动重开或安排下一期。');
 if(action==='manual-observe')return obAgent(state.method_guidance?.coach?.request||'本期只试行人工流程。请按已有记录和资料许可核对同类业务改动前后的观察、异常处理和退出条件，只问一处缺口。');
 if(action==='engagement-next')return obAgent('请按当前项目这期约定查询已有成果与缺项，帮助我准备下一步或收尾核对；不要因为没有开发、验证或部署记录而要求补造流程。');
 if(action==='professional'){dwPersistInlineDraft();wsSaveDraft();const frame=document.getElementById('main')?.closest('.fde-web-document');frame?.dispatchEvent(new frame.ownerDocument.defaultView.CustomEvent('fde-continue-record',{detail:{project_id:projectId(),action:'professional',id}}));return;}
 if(action==='report-close')return prCloseRequest();
 if(action==='next-action'){const button=dwLayout==='daily'?document.querySelector('[data-dw-new-task]'):null;if(button)return button.click();return openTask();}
 if(action==='requirement')return openRequirement();
 if(action==='iteration')return typeof wfOpenJourney==='function'?wfOpenJourney('confirm_scope',{version_id:id,prepare_only:true}):openIteration(null,[id]);
 if(action==='build')return typeof wfOpenJourney==='function'?wfOpenJourney('implementation',{iteration_id:id}):openBuild(id);
 if(action==='validation')return typeof wfOpenJourney==='function'?wfOpenJourney('validation_result',{build_id:id}):openValidation(id);
 if(action==='complete-validation')return typeof wfOpenJourney==='function'?wfOpenJourney('validation_result',{validation_id:id}):wfCompleteValidation(id);
 if(action==='actual-validation')return typeof wfOpenJourney==='function'?wfOpenJourney('validation_result',{source_validation_id:id}):openValidation('',id);
 if(action==='repair-task')return wfOpenTaskFromValidation(id);
 if(action==='repair-build'){if(typeof wfOpenJourney==='function')return wfOpenJourney('repair_completion',{task_id:id});const task=lists('tasks').find(t=>t.id===id);return openBuild(task?.iteration_id||'',null,{task_id:id});}
 if(action==='delivery')return openDelivery(id);
 if(action==='delivery-progress')return wfProgress('delivery',id);
 if(action==='delivery-package')return wfOpenJourney('delivery_package',{delivery_id:id});
},true);
