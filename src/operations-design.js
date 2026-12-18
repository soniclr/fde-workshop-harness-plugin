// Presentation only: the existing records, actions, guards and save paths stay authoritative.
const odOriginal={render,show,wsEvidenceOverlay};
const odExpanded=new Set();
const odGlobalViews=['home','all_projects','all_actions','attention','review','methods'];
const odProjectViews=['overview','tasks','relations','validations','decisions','delivery','files','activity'];
const odNames={home:'工作总览',all_projects:'全部项目',all_actions:'跨项目待办',attention:'等待与决定',review:'工作回顾',methods:'工作方法',overview:'项目概况',tasks:'待办与进展',relations:'需求与实现',validations:'检查与验证',decisions:'客户决定',delivery:'部署与交接',activity:'变更历史',files:'项目资料'};
const odGuides={all_actions:'按负责人跟进所有项目的待办；点进原事项继续记录。',attention:'把等待回复和需要决定的事项放在一起，核对谁来处理、还缺什么。',review:'查看已经保存的完成结果与各项目近期变化。',tasks:'一行看清要做什么、谁负责和当前状态；展开后继续原事项。',relations:'需求是要解决的问题；本轮安排界定范围，实现记录固定本次成果。',validations:'先区分未运行计划、样例和实际结果，再沿原记录处理。',decisions:'查看决定的当前有效状态；后续回复继续记在同一事项上。',delivery:'需要实际部署或交接时再办理；准备记录和正式结果分别核对。',activity:'这里保留已保存的变更经过，帮助核对来源与历史。',files:'先按文件名和位置找资料，再预览正文；不会自动扫描文件内容。'};
function odTone(status){return /未通过|受阻/.test(status)?'red':/部分通过|等待|待确认|附条件/.test(status)?'amber':/已完成|已确认|已批准|已交付|已部署|(?:^|·\s*)通过$/.test(status)?'green':/进行中/.test(status)?'blue':'gray';}
function odTable(heads,rows,label){return `<div class="table-wrap od-table-wrap"><table class="od-table" aria-label="${h(label)}"><thead><tr>${heads.map(v=>'<th scope="col">'+h(v)+'</th>').join('')}</tr></thead><tbody>${rows||'<tr><td colspan="'+heads.length+'">暂无匹配记录。</td></tr>'}</tbody></table></div>`;}
globalTaskRows=function(items){return items.length?odTable(['行动与项目','负责人 / 节点','当前状态','继续处理'],items.map(t=>`<tr class="task-row"><td><b>${h(t.title)}</b><button class="project-inline" data-open-project="${h(t.project.id)}">${h(t.project.name)}</button>${t.note?'<p class="od-clamp">'+h(t.note)+'</p>':''}</td><td>${h(t.owner||'负责人待明确')}<small>${h(t.due||'未约定期限')}</small></td><td>${tag(t.status,odTone(t.status||''))}</td><td><button class="linked" data-project-task="${h(t.project.id)}" data-task-id="${h(t.id)}">记录进展 →</button></td></tr>`).join(''),'跨项目行动明细'):empty('当前没有这类行动。');};
globalDecisions=function(limit){const rows=pendingDecisions(),items=limit?rows.slice(0,limit):rows;return items.length?odTable(['决定与项目','等待谁 / 范围','当前状态','继续处理'],items.map(d=>`<tr><td><b>${h(d.name)}</b><small>${h(d.project.name)}</small></td><td>${h(d.decider||'决定角色待明确')}<p class="od-clamp">${h(d.scope||'适用范围待核对')}</p></td><td>${tag(d.status||'待确认',odTone(d.status||'待确认'))}</td><td><button class="linked" data-open-project="${h(d.project.id)}" data-target-view="decisions">查看决定 →</button></td></tr>`).join(''),'等待客户决定明细'):'';};
wsFileRows=function(tree,choose){
 const query=wsFileQuery.trim().toLowerCase(),rows=tree.filter(entry=>entry.type==='file'&&(!query||entry.path.toLowerCase().includes(query)));
 return rows.length?odTable(['文件','类型','相对位置','操作'],rows.map(entry=>{const parts=entry.path.split('/'),name=parts.pop(),type=name.includes('.')?name.split('.').pop().toUpperCase():'文件';return `<tr class="ws-file-row"><td><b>${h(name)}</b></td><td><span class="od-file-type">${h(type)}</span></td><td class="od-file-path">${h(parts.join('/')||'项目根目录')}</td><td><div class="line-links"><button type="button" class="linked" data-ws-preview-file="${h(entry.path)}">预览原始内容</button>${choose?'<button type="button" class="linked" data-ws-select-evidence="'+h(entry.path)+'">选择此证据</button>':''}</div></td></tr>`;}).join(''),'项目文件明细'):empty('没有匹配资料，可以修改搜索词或核对项目位置。');
};
function odFormatInlinePreview(){
 const pane=dialog.querySelector('[data-ws-inline-preview]');
 if(!pane||pane.querySelector('.od-document'))return;
 const pre=pane.querySelector('pre'),title=pane.querySelector('h3');
 if(!pre||!title)return;
 const wrapper=document.createElement('div');wrapper.className='od-document-view';wrapper.innerHTML=odDocument(title.textContent,pre.textContent);pre.replaceWith(wrapper);
}
wsEvidenceOverlay=async function(...args){await odOriginal.wsEvidenceOverlay(...args);odFormatInlinePreview();};
openFile=async function(path){
 const id=projectId();
 try{const value=await api('/api/file?project_id='+encodeURIComponent(id)+'&path='+encodeURIComponent(path));if(id!==projectId())return;show(path.split('/').pop(),`<p class="od-file-location">${h(value.path||path)}</p>`+odDocument(path,value.content||''),'项目资料');}
 catch(error){notify(error.message,true);}
};
function odRecordMetadata(node){
 for(const p of [...node.querySelectorAll(':scope > p')]){
  if(!p.querySelector('br'))continue;
  const lines=[];let line='';for(const child of p.childNodes){if(child.nodeName==='BR'){lines.push(line);line='';}else line+=child.textContent;}lines.push(line);
  const rows=lines.map(value=>/^([^：:]{1,14})[：:]\s*([\s\S]*)$/.exec(value.trim()));
  if(rows.some(row=>!row))continue;
  const dl=document.createElement('dl');dl.className='od-record-meta';for(const [,key,value]of rows){const group=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=value||'待核对';group.append(dt,dd);dl.append(group);}p.replaceWith(dl);
 }
}
function odRecordTables(main){
 const kinds={tasks:['task','tasks'],validations:['validation','validations'],decisions:['decision','decisions']};
 if(!kinds[view]&&view!=='delivery')return;
 for(const card of main.querySelectorAll(':scope > .card')){
  const pad=card.querySelector(':scope > .pad');if(!pad||pad.querySelector('.od-record-table'))continue;
  const nodes=[...pad.querySelectorAll(':scope > .management-entry,:scope > .task-rows > .task-row')];if(!nodes.length)continue;
  const table=document.createElement('table');table.className='od-table od-record-table';table.setAttribute('aria-label',(odNames[view]||'项目记录')+'明细');table.innerHTML='<thead><tr><th scope="col">事项</th><th scope="col">当前状态</th><th scope="col">关联与安排</th><th scope="col">详情</th></tr></thead><tbody></tbody>';
  const body=table.querySelector('tbody');
  for(const node of nodes){
   const id=node.dataset.wfRecord;let kind,record;
   for(const [candidate,collection]of view==='delivery'?[['deployment','deployments'],['delivery','deliveries']]:[kinds[view]]){const found=lists(collection).find(row=>row.id===id);if(found){kind=candidate;record=found;break;}}
   if(!record)continue;
   const key=projectId()+':'+kind+':'+id,status=kind==='validation'?(record.actual_run?'实际 · '+(record.result||record.status||'待核对'):(record.result==='样例'?'样例 · 非实际运行':'计划 · 未运行')):record.status||'待核对';
   const related=kind==='task'?(record.owner||'负责人待明确'):kind==='decision'?(record.decider||'决定角色待明确'):'实现：'+bname(wfBuildId(record));
   const note=kind==='task'?(record.due||'期限未约定'):kind==='decision'?(record.scope||'范围待核对'):(record.environment||wfRefs(record).map(vname).join('；')||'固定范围待核对');
   const tr=document.createElement('tr'),detail=document.createElement('tr');detail.className='od-record-expanded';detail.dataset.odDetail=key;detail.id='od-detail-'+kind+'-'+id;
   const selected=typeof wfSavedResult!=='undefined'&&wfSavedResult?.record?.id===id;if(selected)odExpanded.add(key);
   detail.hidden=!odExpanded.has(key);
   tr.innerHTML=`<td><button class="name-button" data-od-expand="${h(key)}" aria-controls="${h(detail.id)}" aria-expanded="${!detail.hidden}">${h(record.title||record.name)}</button></td><td>${tag(status,odTone(status))}</td><td>${h(related)}<small class="od-clamp">${h(note)}</small></td><td><button class="linked" data-od-expand="${h(key)}" aria-controls="${h(detail.id)}" aria-expanded="${!detail.hidden}">${detail.hidden?'展开办理':'收起详情'}</button></td>`;
   const cell=document.createElement('td');cell.colSpan=4;odRecordMetadata(node);cell.append(node);detail.append(cell);body.append(tr,detail);
  }
  if(!body.children.length)continue;
  pad.querySelector('.task-rows')?.remove();const wrapper=document.createElement('div');wrapper.className='table-wrap od-table-wrap';wrapper.append(table);pad.append(wrapper);
 }
}
// The original routes remain available; primary navigation follows the current scope.
const odNavPrimary={workspace:['home','inbox','all_projects'],project:['overview','matters','files']};
const odNavEngineering=new Set(['relations','validations','delivery']);
let odNavObserver=null,odNavDisposed=false;
function odNavView(button){return button.dataset.view||button.dataset.mwView||button.dataset.prView||button.dataset.cmView||'';}
function odNavLabel(button,label){const span=button.querySelector('span:last-child');if(span){if(span.textContent!==label)span.textContent=label;}else if(button.textContent!==label)button.textContent=label;if(button.hasAttribute('aria-label'))button.setAttribute('aria-label',label);}
function odNavPreferenceKey(scope){return 'focused-navigation:'+scope+':'+(scope==='project'||scope==='engineering'?projectId():'workspace');}
function odNavSetOpen(details,open){if(details.open===open)return;details.dataset.odExpectedOpen=String(open);details.open=open;}
function odNavBindDisclosure(details){
 details.addEventListener('toggle',()=>{
  const expected=details.dataset.odExpectedOpen;delete details.dataset.odExpectedOpen;
  if(expected===String(details.open)||odNavDisposed)return;
  wsWrite(details.dataset.odPreferenceKey,{open:details.open,...!details.open?{closed_view:view}:{}});
  odFocusNavigation();
 });
}
function odNavEngineeringGroup(items){
 let details=items.querySelector(':scope > .od-nav-engineering-group');if(details)return details;
 details=document.createElement('details');details.className='od-nav-engineering-group';details.dataset.odNavScope='engineering';
 const summary=document.createElement('summary');summary.textContent='工程记录（按需）';
 const body=document.createElement('div');body.className='od-nav-engineering-items';details.append(summary,body);items.append(details);odNavBindDisclosure(details);return details;
}
function odNavGroup(group,scope){
 let primary=group.querySelector(':scope > .od-nav-primary'),details=group.querySelector(':scope > .od-nav-extra'),location=group.querySelector(':scope > .od-nav-location');
 if(!primary){primary=document.createElement('div');primary.className='od-nav-primary';group.append(primary);}
 if(!location){location=document.createElement('div');location.className='od-nav-location';location.hidden=true;group.append(location);}
 if(!details){
  details=document.createElement('details');details.className='od-nav-extra';details.dataset.odNavScope=scope;
  const summary=document.createElement('summary');summary.textContent=scope==='project'?'完整档案与专业操作':'更多工作视图';
  const hint=document.createElement('p');hint.className='od-nav-extra-hint';
  const items=document.createElement('div');items.className='od-nav-extra-items';details.append(summary,hint,items);group.append(details);
  odNavBindDisclosure(details);
 }
 return {primary,details,location,items:details.querySelector('.od-nav-extra-items'),hint:details.querySelector('.od-nav-extra-hint')};
}
function odNavPlace(node,target){if(node.parentElement!==target)target.append(node);}
function odFocusNavigation(){
 if(odNavDisposed)return;
 const nav=document.querySelector('.sidebar .nav');if(!nav)return;
 odNavObserver?.disconnect();
 try{
  nav.classList.add('od-nav-focused');
  for(const [scope,selector] of [['workspace','.od-nav-global'],['project','.od-nav-project']]){
   const group=nav.querySelector(selector);if(!group)continue;
   const {primary,details,location,items,hint}=odNavGroup(group,scope),preferenceKey=odNavPreferenceKey(scope);
   details.dataset.odPreferenceKey=preferenceKey;
   const endpoint=state.engagement_summary?.endpoint||state.context?.delivery_endpoint||'待明确',business=scope==='project'&&['调研成果','合同与方案'].includes(endpoint),engineering=business?odNavEngineeringGroup(items):items.querySelector(':scope > .od-nav-engineering-group');
   if(engineering){engineering.hidden=!business;engineering.dataset.odPreferenceKey=odNavPreferenceKey('engineering');}
   const buttons=[...group.querySelectorAll('button')].filter(button=>!button.closest('.od-nav-location'));
   for(const button of buttons){
    const key=odNavView(button);if(!key)continue;
    const isPrimary=odNavPrimary[scope].includes(key);odNavPlace(button,isPrimary?primary:business&&odNavEngineering.has(key)?engineering.querySelector('.od-nav-engineering-items'):items);
    button.dataset.odNavView=key;button.classList.toggle('od-nav-engineering',odNavEngineering.has(key));
    if(key==='overview')odNavLabel(button,'项目概况');if(key==='matters')odNavLabel(button,'事项与成果');
   }
   // Keep the three main entries in a stable order after later modules add their buttons.
   for(const [index,key] of odNavPrimary[scope].entries()){const button=[...primary.children].find(node=>odNavView(node)===key);if(button&&primary.children[index]!==button)primary.insertBefore(button,primary.children[index]||null);}
   if(engineering&&engineering!==items.lastElementChild)items.append(engineering);
   const active=[...items.querySelectorAll('button')].find(button=>odNavView(button)===view),preference=wsRead(preferenceKey,null),activeEngineering=!!active&&business&&odNavEngineering.has(view);
   const requested=preference?.open===true||(!!active&&preference?.closed_view!==view);
   odNavSetOpen(details,requested);
   if(engineering){const saved=wsRead(engineering.dataset.odPreferenceKey,null);odNavSetOpen(engineering,business&&(saved?.open===true||(activeEngineering&&saved?.closed_view!==view)));}
   details.hidden=!items.children.length;
   if(scope==='project'){
    group.dataset.odDeliveryEndpoint=endpoint;
    hint.textContent=business?'本期交付为'+endpoint+'；工程记录按需展开。':endpoint==='待明确'?'先说明本期目标；需要查旧记录或单独办理时再展开。':'已有记录与专业办理按需查看，助手也可直接带你继续原事项。';
   }else hint.textContent='按负责人、等待事项或历史记录进一步查看。';
   // A closed archive still shows where the user is, without duplicating a navigation button.
   location.hidden=!active||(details.open&&(!activeEngineering||engineering.open));
   const text=active?'当前：'+active.textContent.trim():'';
   if(location.querySelector(':scope > span')?.textContent!==text){location.replaceChildren();if(active){const label=document.createElement('span');label.textContent=text;const reveal=document.createElement('button');reveal.type='button';reveal.dataset.odRevealNav=activeEngineering?'engineering':scope;reveal.textContent='展开所在位置';location.append(label,reveal);}}
  }
 }finally{
  if(!odNavDisposed&&nav.isConnected){if(!odNavObserver)odNavObserver=new nav.ownerDocument.defaultView.MutationObserver(()=>odFocusNavigation());odNavObserver.observe(nav,{childList:true,subtree:true});}
 }
}
// Move the original daily action and native sidebar launcher so they keep
// their existing session, draft and focus handling. Other views are unchanged.
function odOverviewTools(frame,actions,daily){
 const capture=daily?.querySelector('[data-dw-mode="daily"]');
 if(capture){
  capture.classList.add('linked');
  capture.dataset.obDaily='';
  actions.prepend(capture);
  daily.hidden=true;
 }
 if(hostBridge?.onProjectChat){
  const launcher=frame.querySelector('#project-chat-launcher');
  if(launcher){
   launcher.removeAttribute('style');
   launcher.className='linked';
   launcher.textContent='在侧栏展开对话';
   launcher.setAttribute('aria-label',launcher.textContent);
   actions.prepend(launcher);
  }
  if(!hostBridge.projectPickerInHeader)actions.insertAdjacentHTML('afterbegin','<button class="linked" data-ob-agent>与项目对话</button>');
  actions.insertAdjacentHTML('afterbegin','<button class="linked" data-ob-brief>起草交接摘要</button>');
 }
}
document.addEventListener('pointerdown',event=>{
 const tools=document.querySelector(':is(.fw-reading,.ob-project-overview) .od-page-tools[open]');
 if(tools&&!tools.contains(event.target))tools.open=false;
},true);
function odChrome(){
 const main=document.getElementById('main'),frame=main?.closest('.fde-web-document');if(!main||!frame)return;
 frame.classList.add('od-designed');frame.dataset.odScope=isGlobal()?'workspace':'project';
 frame.toggleAttribute('data-global-project-picker',hostBridge?.projectPickerInHeader===true);
 const nav=frame.querySelector('.sidebar .nav');if(nav){
  let globalGroup=nav.querySelector('.od-nav-global'),projectGroup=nav.querySelector('.od-nav-project');
  if(!globalGroup){globalGroup=document.createElement('div');globalGroup.className='od-nav-global';projectGroup=document.createElement('div');projectGroup.className='od-nav-project';nav.append(globalGroup,projectGroup);}
  for(const button of nav.querySelectorAll('button[data-view]')){
   const key=button.dataset.view,group=odGlobalViews.includes(key)?globalGroup:projectGroup;group.append(button);button.title=odGuides[key]||odNames[key]||'';
   const span=button.querySelector('span');if(span)span.textContent=odNames[key]||span.textContent;else if(odNames[key])button.textContent=odNames[key];
  }
  const globalLabel=nav.querySelector('.nav-label:not(.project-section-label)'),projectLabel=nav.querySelector('.project-section-label');
  if(globalLabel){globalLabel.textContent='全部项目';globalGroup.prepend(globalLabel);}if(projectLabel)projectGroup.prepend(projectLabel);
  projectGroup.hidden=isGlobal();globalGroup.classList.toggle('od-nav-secondary',!isGlobal());
  odFocusNavigation();
 }
 const daily=frame.querySelector('.dw-nav');if(daily&&dwLayout==='full')daily.hidden=isGlobal();
 const toolbar=frame.querySelector('.topbar .toolbar');
 if(toolbar&&!toolbar.querySelector('.od-toolbar-more')){
  const more=document.createElement('details');more.className='od-toolbar-more';more.innerHTML='<summary>更多操作</summary><div class="od-toolbar-menu"></div>';
  const menu=more.querySelector('.od-toolbar-menu');for(const node of [...toolbar.children])if(!node.matches('[data-ws-add-project],.demo-chip'))menu.append(node);
  toolbar.append(more);
 }
 const runtime=main.querySelector(':scope > .runtime-strip');if(runtime){runtime.classList.add('od-runtime');main.append(runtime);}
 if(dwLayout==='full'){
  main.querySelector('.ws-next')?.setAttribute('hidden','');
  const heading=main.querySelector(':scope > .header h1');if(heading&&odNames[view])heading.textContent=odNames[view];
  const subtitle=main.querySelector(':scope > .header .subtitle');if(subtitle&&odGuides[view])subtitle.textContent=odGuides[view];
  const demo=main.querySelector(':scope > .ws-demo-toolbar');if(demo){demo.classList.add('od-demo-note');demo.querySelector('span')?.setAttribute('hidden','');}
  const actions=main.querySelector(':scope > .ws-project-actions'),overviewTools=main.querySelector('.ob-project-overview .ob-heading-actions');
  const target=overviewTools||main.querySelector(':scope > .header');
  if(actions&&target){
   const tools=document.createElement('details');
   tools.className='od-page-tools';
   tools.innerHTML=overviewTools?'<summary>项目工具</summary>':'<summary>资料与草稿</summary>';
   if(overviewTools){
    odOverviewTools(frame,actions,daily);
    tools.addEventListener('keydown',event=>{
     if(event.key!=='Escape'||!tools.open)return;
     tools.open=false;tools.querySelector('summary').focus();
    });
   }
   tools.append(actions);
   target.append(tools);
  }
  odRecordTables(main);
 }
 for(const record of main.querySelectorAll('.management-entry,.task-row'))odRecordMetadata(record);
 for(const table of main.querySelectorAll('table'))for(const th of table.querySelectorAll('thead th'))th.setAttribute('scope','col');
}
render=function(){odOriginal.render();odChrome();};
show=function(...args){odOriginal.show(...args);dialog.classList.add('od-dialog');};
document.addEventListener('click',event=>{
 const button=event.target.closest?.('[data-od-expand]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();
 const key=button.dataset.odExpand,row=[...document.querySelectorAll('[data-od-detail]')].find(node=>node.dataset.odDetail===key);if(!row)return;
 row.hidden=!row.hidden;if(row.hidden)odExpanded.delete(key);else odExpanded.add(key);
 for(const sibling of document.querySelectorAll('[data-od-expand]'))if(sibling.dataset.odExpand===key){sibling.setAttribute('aria-expanded',String(!row.hidden));if(sibling.classList.contains('linked'))sibling.textContent=row.hidden?'展开办理':'收起详情';}
},true);

document.addEventListener('click',event=>{const button=event.target.closest?.('[data-od-reveal-nav]');if(!button)return;event.preventDefault();event.stopImmediatePropagation();const details=document.querySelector('[data-od-nav-scope="'+button.dataset.odRevealNav+'"]');if(!details)return;wsWrite(details.dataset.odPreferenceKey,{open:true});if(button.dataset.odRevealNav==='engineering'){const parent=details.closest('.od-nav-extra');if(parent)wsWrite(parent.dataset.odPreferenceKey,{open:true});}odFocusNavigation();details.querySelector('button.active')?.focus?.();},true);
document.addEventListener('fde-dispose',()=>{odNavDisposed=true;odNavObserver?.disconnect();odNavObserver=null;});
