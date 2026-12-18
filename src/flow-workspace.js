// This layer owns reading position only. All writes still go through the original
// forms or the session-bound assistant review and the store's revision checks.
const fwRender=render,fwPaintMatters=mwPaintData;
const fwFrame=()=>document.getElementById('main')?.closest('.fde-web-document');
const fwLabels={home:'工作总览',inbox:'待我处理',all_projects:'全部项目',all_actions:'跨项目待办',schedule_all:'日期与排期',review:'工作回顾',library:'复用库',index:'项目索引'};
let fwScreen='',fwBrowse=null,fwReturn={view:'home',top:0,screen:''},fwRestore=null,fwCasePreview=null;
const fwEnabled=()=>hostBridge?.projectPickerInHeader&&obEnabled&&dwLayout==='full';
// Priority rows address the project's current issue. A previously pinned case
// remains a personal preference, including when a project is opened normally.
let fwPriorityVisit=null;
function fwPriorityFocus(){
 // The global conversation can open an issue before the full layout is shown.
 return !!(fwPriorityVisit&&hostBridge?.projectPickerInHeader&&!isGlobal()&&projectId()===fwPriorityVisit.id&&
  state.work_journey?.period===fwPriorityVisit.period&&fjSelection().route?.id);
}
const fwSelected=()=>{
 const {journey,route:saved}=fjSelection();
 if(!saved?.flow)return {};
 const preview=fwCasePreview?.key===fjKey()&&fwCasePreview.revision===state.revision?fwCasePreview:null;
 const route=preview?journey.cases.find(r=>r.id===preview.id)||journey.overview:fwPriorityFocus()?journey.overview:saved;
 const flow=route.flow;
 const key=fjKey()+':'+(route.id||'')+':'+state.revision;
 const step=flow.steps.find(s=>s.key===(fwBrowse?.key===key?fwBrowse.step:flow.current))||flow.steps[0];
 return {key,route,saved,journey,flow,step,preview};
};
function fwStepButton(item,flow,step){
 const current=flow.current===item.key;
 return '<button type="button" data-fw-step="'+item.key+'" aria-pressed="'+(step===item)+'"'+(current?' aria-current="step"':item.folded?' data-fw-outside':'')+'><i class="'+(item.refs.length?'has-record':'')+'" aria-hidden="true"></i><span>'+h(item.label)+'</span>'+
  (current?'<b>'+(flow.read_only?'回顾':'当前')+'</b>':item.folded?'<span class="fw-outside">未约定</span>':item.refs.length?'<span class="fw-sr">有记录</span>':'')+'</button>';
}
function fwRail({step,flow}){
 const groups=[...new Set(flow.steps.map(row=>row.group))];
 return '<h2>工作流程</h2><div class="fw-legend"><i aria-hidden="true"></i> 有记录</div>'+groups.map(group=>{
  const items=flow.steps.filter(row=>row.group===group);
  return items.length?'<section><h3>'+group+'</h3>'+items.map(row=>fwStepButton(row,flow,step)).join('')+'</section>':'';
 }).join('')+
 '<details class="fw-help"><summary>项目概况与资料</summary><button type="button" data-fw-info>项目概况</button><button type="button" data-mw-view="matters">事项与成果</button><button type="button" data-view="files">项目资料</button><button type="button" data-ob-engagement>查看本期约定</button></details>';
}
function fwRefs(items){
 return items.map(ref=>'<div class="fw-ref"><button type="button" data-fw-ref="'+h(ref.id)+'">'+h(ref.title||mwKinds[ref.kind])+(ref.version?' · v'+h(ref.version):'')+' ↗</button><small>'+h([ref.status,ref.owner,ref.date&&ref.date+' 复查'].filter(Boolean).join(' · '))+'</small>'+
 (ref.fact?'<p>'+h(ref.fact)+'</p>':'')+'</div>').join('');
}
function fwPicker({journey,route,preview,saved}){
 if(!journey.cases.length&&!wsRead(fjKey(),''))return '';
 const missing=!!wsRead(fjKey(),'')&&!saved.id;
 const titles=new Set(),duplicates=new Set();
 for(const row of journey.cases){if(titles.has(row.title))duplicates.add(row.title);titles.add(row.title);}
 const choices=journey.cases.map(row=>{
  const label=duplicates.has(row.title)?row.title+' · '+(row.scene?.slice(0,36)||'查看依据')+' · '+row.id.slice(-6):row.title;
  return '<option value="'+h(row.id)+'" '+(row===route?'selected':'')+'>'+h(label)+'</option>';
 }).join('');
 return '<div class="fw-picker"><label>业务问题 <select data-fw-case><option value="">本期全部</option>'+choices+'</select></label>'+
 (preview||missing?'<button data-fw-confirm>设为关注点</button>':'')+
 (preview?'<button data-fw-cancel>取消预览</button>':'')+'</div>'+
 (!preview&&fwPriorityFocus()?'<button data-fw-original>回到原关注点 · '+h(saved.title)+'</button>':'')+
 (missing?'<p role="status">原关注版本已更新，请重新选择。旧版仍可在项目档案查阅。</p>':'');
}
function fwPair(label,html){
 return '<div><dt>'+label+'</dt><dd>'+html+'</dd></div>';
}
// A step preview teaches the selected method. A live task follows the specific
// record and action already chosen by the project's recommendation.
const fwStepHints={
 start:'先找一句客户原话，看看对方希望改变什么。还没有材料时，可以先准备一个交接问题。',
 investigate:'挑最近发生的一件事，按先后说说谁做了什么、在哪里等了多久。',
 reason:'选一个初步判断，找一件结果不同的事，看看原来的解释是否还成立。',
 notes:'把日期和访谈原话贴进对话。助手会把确定的事实、意向和待追问的事分开。',
 review:'打开待核稿，对照原话查看哪些内容会变。只保存你核实过的修改。',
 operations:'把已确认的进展、还在等谁和下次跟进时间，整理成一份可以交给同事的摘要。',
 pickup:'对照对方的原话，核实哪些资料可以用、用在哪里，还有哪些限制。',
 design:'拿同一件事比较两种做法，看看各自能省掉哪一步、出错时谁接手。',
 build:'选定一版需求和一条实际操作路径，核对入口、依赖和回退办法。',
 verify:'找到上次失败的输入和输出，用修复版在相同条件下重试，留下实际结果。',
 package:'对照本期约定核实要交给谁、还缺什么，以及对方怎样确认收到。',
 deliver:'请一位使用者独立做一遍，记下花了多久、在哪一步需要帮助。',
 archive:'选一条有依据的经验，去掉客户信息，核实哪些内容获准复用。',
 follow:'从还没解决的事里选一件，明确谁跟进、何时再问。'
};
// Preview requests remain read-only, even when a different step is active.
const fwDiscussions={
 start:'梳理本期目标',investigate:'还原一笔业务',reason:'一起找反例',notes:'梳理访谈要点',review:'对照变化',
 operations:'梳理交接事项',pickup:'准备许可问题',design:'一起比较方案',build:'核对实现范围',
 verify:'核对检查条件',package:'检查交接缺项',deliver:'准备回访问题',archive:'核对复用边界',follow:'梳理跟进安排'
};
function fwTask({step,flow,route,preview},guide){
 const active=flow.current===step.key,focused=active&&flow.focused&&!preview;
 const focus=guide.focus||{},action=focus.action_id;
 const task=guide.actions?.find(row=>row.id===action);
 const ref=step.refs.find(row=>row.id===focus.record_id);
 const question=focused?(guide.brief?.question||guide.lead?.question||guide.question||step.question):step.question;
 const base={question,hint:step.hint||fwStepHints[step.key],after:step.condition,discuss:step.discuss||fwDiscussions[step.key]};
 if(step.key==='reason'&&step.refs[0]?.kind==='decision'){
  base.hint='对照决定人的原话，把已确认的范围和未决条件分开。';base.discuss='核对决定依据';
 }
 if(step.key==='verify'&&state.context?.trial_mode==='人工流程')base.hint='选两笔条件相近的业务，比较改流程前后的耗时和错误。';
 if(preview)return {...base,hint:'先看这笔业务的依据。选定关注点后，助手会沿这笔业务继续。'};
 if(!active)return base;
 if(flow.read_only)return {...base,label:'请助手回顾',hint:guide.reason||'对照已保存的记录回顾这一期。',after:'仅回顾已保存的证据，不会更改项目进度。'};
 if(route.id)return {...base,label:'核对这笔问题',question:step.question};
 const normal={question,label:task?.label||'请助手带我做',hint:guide.coach?.how||focus.why||guide.reason||base.hint,
  after:focus.after||guide.coach?.done||base.after};
 if(action==='decision'&&focus.kind==='decision'&&ref){
  const permit=focus.permission,conditional=ref.status==='附条件确认';
  if(conditional)return {...normal,label:permit?'核对许可条件':'逐项核对条件',
   hint:'对照原回复，先找出哪一项条件还没满足。',after:permit?'只在已满足条件的范围内使用资料，其余部分先不用。':'把已有依据和仍待核实的条件分开，保留原回复。'};
  if(focus.needs_contact)return {...normal,contact:true,label:'一起找确认人',
   hint:'先说谁提供了资料，或平时由谁负责这件事。助手会帮你准备一句核实权限的问题。',after:permit?'先核实谁有权决定用途和范围，收到资料本身不能代表已获许可。':'找到有权决定的人，再核对实际答复。'};
  return {...normal,reply:true,label:'已收到，核对原话',
   hint:permit?'把原话贴给助手，一起圈出允许的用途和限制。跟进消息由你决定是否发送。':'把原话贴给助手，一起核对决定和附加条件。跟进消息由你决定是否发送。',
   after:permit?'确认谁有权决定、哪些资料能在哪些环境使用。没有明确许可的部分，先不用。':'核实决定人、答复范围和附加条件，再安排后续工作。没有答复就保留待确认。'};
 }
 if(action==='choose')return {...normal,hint:focus.why||guide.reason};
 if(action==='cases'&&step.key==='start')return {...normal,label:'从手头的线索开始',hint:base.hint,after:'先找出一件值得调查的事，再向经手人还原当时的经过。'};
 if(action==='waiting')return {...normal,label:'核对跟进情况',hint:'先说这件事有没有新进展。没有变化时，和助手一起确认何时再问。'};
 if(action==='prepare')return {...normal,hint:focus.why||guide.reason||normal.hint};
 if(action==='follow')return {...normal,label:'整理最新进展'};
 return normal;
}
function fwBody(selection){
 const {route,flow,step,preview}=selection,guide=state.method_guidance||{};
 const current=flow.steps.find(row=>row.key===flow.current),active=step===current;
 const {question,hint,after,label,reply,discuss}=fwTask(selection,guide);
 const stale=wsRead(fjKey(),'')&&!selection.saved.id;
 const handover=!active&&step.key==='operations'&&!route.id&&!preview;
 const note=preview?'正在预览，当前关注点未变。':step.folded?'本期还没约定这项工作，先了解做法即可。':!active?'当前仍在「'+current.label+'」。查看其他步骤不会改变项目进度。':'';
 const chat=!!hostBridge?.onProjectChat, canAsk=chat&&!preview&&!step.folded&&!flow.read_only&&!stale;
 const notes=canAsk&&!route.id&&step.key==='notes',review=!active&&canAsk&&!route.id&&step.key==='review';
 const primaryButton=(attr,label)=>'<button type="button" class="fw-primary" '+attr+'>'+h(label)+' <span aria-hidden="true">→</span></button>';
 let action='';
 if(stale&&!preview)action=primaryButton('data-fw-confirm','回到本期全部');
 else if(notes)action=primaryButton('data-fw-notes','粘贴纪要到对话');
 else if(review)action=primaryButton('data-fw-reviews','查看本项目待核稿');
 else if(active&&!preview)action=chat?primaryButton('data-fw-assist',label):primaryButton('data-ws-assistant="project"','核对项目草稿');
 else if(canAsk)action=handover?primaryButton('data-ob-brief','起草交接摘要'):primaryButton('data-fw-discuss',discuss);
 else if(!preview)action=primaryButton('data-fw-current','回到当前');
 if(!active&&canAsk)action+='<button data-fw-current>回到当前</button>';
 if(canAsk&&reply&&guide.follow_up)action+='<button data-fw-follow>还没收到，起草跟进消息</button>';
 if(active&&route.id&&!preview)action+='<button data-fm-trace="'+h(route.id)+'">查看来源与去向</button>';
 const stateLabel=preview?'预览':active?(flow.read_only?'回顾':'当前步骤'):step.folded?'本期未约定':step.refs.length?'查看记录':'提前了解';
 const outcome=after&&after!==hint&&after!==question?'<p class="fw-outcome"><strong>'+(flow.read_only?'回顾范围':'继续条件')+'</strong>'+h(after)+'</p>':'';
 return '<article class="fw-reading" data-fw-id="'+h(projectId())+'" data-fw-revision="'+h(state.revision)+'">'+
 '<header><div><strong>'+h(step.group)+' / '+h(step.label)+'</strong><small>'+stateLabel+'</small></div>'+fwPicker(selection)+'</header>'+
 fwSheet(selection,guide)+
 '<section class="fw-question"><h2>'+h(question)+'</h2>'+
 (hint&&hint!==question?'<p class="fw-instruction">'+h(hint)+'</p>':'')+
 (action?'<div class="fw-actions">'+action+'</div>':'')+outcome+'</section>'+
 (note?'<p class="fw-note">'+h(note)+'</p>':'')+'</article>';
}
function fwTools(selection,tools){
 const header=document.querySelector('.fw-reading>header');
 if(!header)return;
 if(!tools){
  tools=document.createElement('details');tools.className='od-page-tools';
  tools.innerHTML='<summary>项目工具</summary><div class="ws-project-actions"></div>';
 }
 const menu=tools.querySelector('.ws-project-actions');
 menu.querySelectorAll('[data-fw-notes],[data-fw-practice]').forEach(el=>el.remove());
 if(!selection.flow.read_only&&!selection.step.folded&&!selection.preview&&!selection.route.id&&selection.step.key!=='notes'&&hostBridge?.onProjectChat){
  menu.insertAdjacentHTML('afterbegin','<button type="button" class="linked" data-fw-notes>我有访谈纪要</button>');
 }
 menu.insertAdjacentHTML('beforeend','<button type="button" class="linked" data-fw-practice>单独演练这一步 ↗</button>');
 header.append(tools);
}
function fwPractice(step){
 // A local exercise is deliberately detached from all editable records and sessions.
 const examples={
  start:['客户说想做智能客服，第一句问什么？','想接哪个模型？','先弄清业务结果。换了模型，客服可能仍要等主管裁决。','最近哪次咨询让顾客等得最久？','请当事人讲这一单的经过，再核实他们希望缩短哪一段等待。'],
  investigate:['客服说找规则很慢，顾客一共等了 8 分钟。先问什么？','查找用了 8 分钟吗？','总耗时还包含核实和回复。直接给出数字容易引导对方。','第几分钟找到第一张表？','拿到查找时间，再追问后面发生了什么，分清查找与等待。'],
  reason:['一单缺少地址，系统仍在派单，夜班调度员看不到异常。你会先试哪一种？','只加提醒','夜班可能仍看不到提醒。需要核查谁能收到、何时能拦下误派。','先停派，转给夜班调度员','先核实夜班有人接手。若获准的数据源能可靠补齐地址，再比较自动补全和人工处理。'],
  notes:['会上说「下周给脱敏样本」，纪要里怎么写？','下周一收到样本','原话没有指定周一，也没说已经收到。保留原句，向提供人确认具体日期。','下周提供，日期待确认','保留说话人和会议日期，沿原事项核对变化。样本收到后还要核实用途。'],
  review:['纪要写周五交样本，项目刚改到下周一。怎么处理？','按纪要覆盖日期','先看改期依据和时间，避免把已经确认的改期覆盖掉。','对照两次来源','逐项比较原值、拟改值、最新值。核实采用哪一个以后，重新校验整组。'],
  operations:['明天由同事接手。许可明天复查，样本周五才到。怎么交班？','请同事明早催样本','样本尚未到期。先核实许可，避免无效催办。','写清两件事各找谁、何时再看','许可要核对用途和限制，样本到期再查收，分别写下能改变安排的回复。'],
  pickup:['客户把文件发给了你，能直接拿来做试点吗？','收到就能用','收到文件只说明可以接收。需要有权人明确试点用途和环境。','先确认用途和排除项','记录许可来源、使用人、环境和期限。未覆盖的部分仍需等待回复。'],
  design:['两张表的赠品规则互相冲突，先改什么？','把两张表都接入检索','更快找到两个答案也可能继续等裁决。先核实哪个版本生效。','先试一个生效版本和维护人','挑正常单与冲突单试行，观察等待时间和答错次数，再判断是否需要技术改动。'],
  build:['测试机跑通了，另一位同事无法复现。先做什么？','直接用最新版本再试','版本变化会掩盖问题。先固定上次运行的版本与输入。','核对版本、依赖和运行入口','请同事用同一输入独立复现，同时确认异常由谁处理、如何回退。'],
  verify:['首检漏转人工，修复后用另一张正常单跑通。能关闭问题吗？','正常单已通过，可以关闭','正常单没有覆盖原来的异常分支。保留首检失败记录。','用原失败单在修复版复测','对照相同输入和预期，记录实际输出与修复版本，再判断异常是否消失。'],
  package:['客户回复「材料已收到」，可以记到哪一步？','验收完成','还需核实约定的验收条件和有权人的明确意见。','记录收件事实','核实收件人和版本，另行追踪验收结论及遗留问题。'],
  deliver:['主管看过演示，一线客服能独立使用了吗？','主管认可就可以','演示没有覆盖客服自己处理异常的过程。','观察一线独立处理一单','记录是否求助、结果和耗时，按约定口径与改动前比较。'],
  archive:['另一个客户遇到了类似问题，能带去哪些内容？','把原始工单一起带去','原始工单仍受来源项目的授权约束。需要先核实跨项目使用边界。','核对授权后分享脱敏方法','保留适用条件和反例。在新场景重新验证效果。'],
  follow:['本轮已交接，仍有一条样本没收到。怎么接到下一轮？','随本轮一起关闭','交接没有解决样本缺失。保留遗留事项和原有依据。','约好复查人、日期和触发条件','下一轮从原事项接续，核实新信息是否会改变原判断。']
 };
 const [question,a,whyA,b,whyB]=examples[step.key];
 const choices=[[a,whyA],[b,whyB],['依据不足','先补一条可核实的依据。'+step.source+' 拿到以后再判断。']];
 show('单独演练 · '+step.label,'<section class="fw-practice"><p>模拟案例，仅供练习，不写入项目。</p><h3>'+h(question)+'</h3>'+choices.map(([label,feedback])=>'<details name="fw-practice"><summary>'+h(label)+'</summary><p>'+h(feedback)+'</p></details>').join('')+'</section>','FDE');
}
function fwPriorityLine(row,project,today,lead){
 const {focus,priority}=row,guide=project.method_guidance;
 const due=focus.milestone_on||focus.follow_up_on;
 const stamp=focus.milestone_on?(due<today?'节点已过':due===today?'今天到期':due===swShift(today,1)?'明天到期':due):
  due?(due<today?'已过约定日 · '+due:due===today?'今天复查':due):priority;
 const question=guide?.brief?.question||row.question||focus.title;
 const action=guide?.actions?.find(item=>item.id===focus.action_id)?.label||'打开项目';
 const risk=priority==='受阻'||due<today;
 return '<article class="fw-priority'+(lead?' fw-first':'')+'">'+
  '<div class="fw-who"><strong>'+h(project.name)+'</strong><small class="'+(risk?'fw-risk':'')+'">'+h(stamp)+'</small></div>'+
  '<div class="fw-why"><b>'+h(question)+'</b>'+(row.reason&&row.reason!==question?'<p>'+h(row.reason)+'</p>':'')+'</div>'+
  '<button'+(lead?' class="fw-primary"':'')+' aria-label="'+h(action+' · '+project.name)+'" data-fw-project="'+h(project.id)+'">'+h(action)+' <span aria-hidden="true">→</span></button></article>';
}
// A return trip may include a refresh or another writer's change. Describe
// only the difference in the saved next step, never infer success or approval.
function fwPriorityChange(previous,project){
 if(!previous||!project||!(project.revision>previous.revision))return '';
 const guide=project.method_guidance,now=guide?.read_only?obSummary(project).status:guide?.focus?.title;
 if(!now||!previous.title||now===previous.title)return '';
 return '<p class="fw-change" role="status"><strong>'+h(project.name)+'</strong>　'+
  h(previous.title)+' <span aria-hidden="true">→</span> '+(guide?.read_only?'当前状态':'接下来')+'　'+h(now)+'</p>';
}
function fwDashboard(){
 const all=projects(),byProject=new Map(all.map(p=>[p.id,p])),focus=portfolio.method_focus||[],today=swToday();
 // Honour the same ordering as the workspace assistant. Never promote a
 // deferred item, including projects whose other risks are still visible.
 const attention=focus.filter(row=>byProject.has(row.project_id)&&row.focus.action_id!=='prepare'&&row.priority!=='推进中');
 const top=attention.slice(0,3),byId=new Map(focus.map(row=>[row.project_id,row]));
 const tied=!!top[0]?.equal_priority;
 const line=(row,lead=false)=>fwPriorityLine(row,byProject.get(row.project_id),today,lead);
 const extra=attention.slice(top.length),moreTied=extra.filter(row=>row.equal_priority).length;
 const counts=['进行中','暂停','本期完成','已结束'].map(label=>[label,all.filter(p=>(p.engagement_summary?.status||'进行中')===label).length]);
 return '<section class="fw-dashboard"><header><h1>工作总览</h1><small>'+h(today)+' · '+all.length+' 个项目</small></header>'+
 (portfolioError?'<p role="alert">'+h(portfolioError)+'</p>':fwPriorityChange(fwReturn.previous,byProject.get(fwReturn.previous?.id)))+
 '<div class="fw-subhead"><h2>'+(tied?'同样紧要，选一件开始':'今天先处理')+'</h2>'+
 (hostBridge?.onProjectChat?'<button data-ob-review>问助手如何安排 ↗</button>':'')+'</div>'+
 '<div class="fw-rows">'+(top.length?
  top.map((row,i)=>(tied&&!row.equal_priority?'<h3>接下来</h3>':'')+line(row,!tied&&i===0)).join(''):
  '<p>'+(portfolioError?'完整清单尚未读取。':'暂无优先跟进的项目。')+'<button data-fw-go="schedule_all">查看排期 →</button></p>')+'</div>'+
 (extra.length?'<details class="fw-more" data-fw-more="priorities" '+(fwReturn.priorities?'open':'')+'><summary>还有 '+extra.length+' 个项目需要关注'+(moreTied?'，其中 '+moreTied+' 个同样紧要':'')+'</summary>'+extra.map(r=>line(r)).join('')+'</details>':'')+
 '<div class="fw-queues"><div data-fw-queues></div><button data-ws-add-project>＋ 添加项目</button></div>'+
 '<div class="fw-totals">'+counts.filter(([,n])=>n).map(([label,n])=>'<button data-ob-status-preset="'+label+'"><i></i>'+label+' '+n+'</button>').join('')+'</div>'+
 '<details class="fw-more" data-fw-more="projects" '+((fwReturn.projects??!top.length)?'open':'')+'><summary>项目速览 · '+all.length+'</summary>'+
 '<div class="fw-summary">'+all.map(p=>{
   const lead=byId.get(p.id),summary=obSummary(p);
   return '<div><div>'+trPinButton(p.id)+'<button data-fw-project="'+h(p.id)+'">'+h(p.name)+'</button></div><span>'+h(summary.status)+'</span><span>'+h(lead?.focus?.title||summary.current||summary.endpoint)+'</span><button aria-label="打开'+h(p.name)+'的档案" data-fw-archive="'+h(p.id)+'">档案 ↗</button></div>';
  }).join('')+'</div></details></section>';
}
function fwWorkspaceNav(){
 const link=k=>'<button data-fw-go="'+k+'" '+((fwScreen||view)===k?'aria-current="page"':'')+'>'+fwLabels[k]+(k==='inbox'?'<small data-fw-count></small>':'')+'</button>';
 const prefs=trPreference();
 return '<h2>我的工作</h2>'+['home','inbox','all_projects'].map(link).join('')+
  '<h3>工作视图</h3>'+['all_actions','schedule_all','review','library'].map(link).join('')+
  (prefs.pinned.length?'<h3>置顶项目</h3>'+trReturnLinks(prefs.pinned):'')+
  (prefs.recent.length?'<h3>最近访问</h3>'+trReturnLinks(prefs.recent.slice(0,4)):'');
}
function fwIndexBody(){
 const library=fwScreen==='library',items=library?portfolio.reuse_library||[]:projects();
 return '<section class="fw-dashboard"><header><h1>'+fwLabels[fwScreen]+'</h1><small>'+items.length+(library?' 条已授权摘要':' 个项目')+'</small></header>'+
 '<label class="fw-search"><input type="search" data-fw-filter placeholder="'+(library?'搜索做法或适用边界':'搜索项目或本期目标')+'" aria-label="筛选列表"></label><div class="fw-index">'+
 items.map(p=>library?'<article><b>'+h(p.category)+' · v'+h(p.version)+'</b><p>'+h(p.asset)+'</p><p>适用边界　'+h(p.boundary)+'</p><p>复验条件　'+h(p.recheck)+'</p>'+
 '<small>编号 '+h(p.code)+(p.expires_on?' · 授权至 '+h(p.expires_on):'')+'</small><label> 选择使用项目 <select data-fw-use="'+h(p.id)+'"><option value="">先选项目</option>'+projects().filter(row=>!row.method_guidance?.read_only).map(row=>'<option value="'+h(row.id)+'">'+h(row.name)+'</option>').join('')+'</select></label></article>':
 '<article><button data-fw-archive="'+h(p.id)+'">'+h(p.name)+' →</button><p>'+h(p.engagement_summary?.goal||'本期目标待明确')+'</p></article>').join('')+'</div><p data-fw-matches role="status">'+(items.length?'':library?'还没有可用的授权摘要。请在项目内核对复用内容和权限。':'添加项目后，可从这里查阅档案。')+'</p></section>';
}
function fwCount(){
 const entry=mwEntry(''),data=entry?.data,el=document.querySelector('[data-fw-count]');
 if(el)el.textContent=data&&!entry.error?String(data.counts.attention):'';
 const queue=document.querySelector('.fw-dashboard [data-fw-queues]');
 if(queue)queue.innerHTML=!data||entry.error?mwDataNote(entry):'<button data-fw-queue="mine">待我处理 '+h(data.counts.attention)+'</button><button data-fw-queue="assistant">助手待核对 '+h(data.counts.assistant_reviews)+'</button>';
}
function fwInsert(target,html){
 const node=document.createElement('div');
 node.innerHTML=html;target.before(node.firstElementChild);
}
function fwChrome(){
 const main=document.getElementById('main'),frame=fwFrame(),sidebar=frame?.querySelector('.sidebar');
 if(!sidebar)return;
 const global=isGlobal();
 if(fwPriorityVisit&&!fwPriorityFocus())fwPriorityVisit=null;
 if(!global&&fwReturn.previous?.id!==projectId())fwReturn.previous=null;
 if(global||!state.work_journey||fwCasePreview?.key!==fjKey())fwCasePreview=null;
 const selection=!global&&fwSelected(),available=fwEnabled()&&(global||selection.flow);
 frame.classList.toggle('fw-workspace',!!available);
 sidebar.querySelector('.fw-nav')?.remove();
 sidebar.querySelector('.fw-storage')?.remove();
 frame.querySelector('.fw-drawer')?.remove();
 if(!available)return;
 if(view!=='all_projects')fwScreen='';
 if(global||view!=='overview')fwBrowse=null;
 const index=!!fwScreen,archive=view==='matters'||fwScreen==='index';
 frame.dataset.fwView=fwScreen||view;
 frame.classList.toggle('fw-archive',archive);
 const root=main.querySelector('.ob-overview');
 const nav=document.createElement('nav');nav.className='fw-nav';nav.setAttribute('aria-label',global?'我的工作':'工作流程');
 nav.innerHTML=global?fwWorkspaceNav():fwRail(selection);
 sidebar.prepend(nav);
 nav.insertAdjacentHTML('afterbegin','<button type="button" class="fw-close" aria-label="收起导航" data-fw-close>×</button>');
 const entry=document.createElement('button');entry.type='button';entry.className='fw-drawer';entry.textContent=global?'工作视图':'工作流程';
 entry.setAttribute('aria-expanded','false');frame.classList.remove('fw-reveal');
 frame.querySelector('.app').prepend(entry);
 if(global){
  const remembered=fwRestore||(fwReturn.view===view&&fwReturn.screen===fwScreen?fwReturn:{});
  fwReturn={top:0,filter:'',...remembered,view,screen:fwScreen};
  if(root&&(index||view==='home'&&projects().length)){
   if(index)root.hidden=true;
   else{
    const extras=document.createElement('details');
    extras.className='fw-extra';extras.innerHTML='<summary>查看全部统计、待办与风险</summary>';
    root.before(extras);extras.append(root);
   }
   fwInsert(index?root:root.parentElement,index?fwIndexBody():fwDashboard());
   const dash=main.querySelector('.fw-dashboard');
   const input=dash.querySelector('[data-fw-filter]');
   if(input&&fwReturn.filter){input.value=fwReturn.filter;fwFilter(input);}
  }
  fwCount();fwRestorePosition();
 }else if(root&&view==='overview'){
  const fold=document.createElement('details');fold.className='fw-extra';fold.dataset.fwInfoPanel='';
  fold.innerHTML='<summary>项目概况与办理记录</summary>';root.before(fold);fold.append(root);
  fwInsert(fold,fwBody(selection));
  const tools=root.querySelector('.od-page-tools');
  fwTools(selection,tools);
 }
 if(main.querySelector('.fw-reading,.fw-dashboard')){
  const meta=main.querySelectorAll(':scope > .footer,:scope > .runtime-strip');
  if(meta.length){
   const storage=document.createElement(global?'details':'div');
   storage.className='fw-storage';
   if(global){storage.innerHTML='<summary>数据位置与备份</summary>';main.append(storage);}
   else sidebar.append(storage);
   storage.append(...meta);
  }
 }
}
function fwRestorePosition(){
 if(!fwRestore||view!==fwRestore.view||!isGlobal())return;
 const anchor=fwRestore;
 window.setTimeout(()=>{
  if(anchor!==fwRestore||view!==anchor.view||!isGlobal()||mwDisposed)return;
  window.scrollTo(0,anchor.top);
  if(!mwEntry()?.loading)fwRestore=null;
 },0);
}
function fwFilter(input){
 const query=input.value.trim().toLowerCase(),rows=[...document.querySelectorAll('.fw-index article')];
 for(const row of rows)row.hidden=![...row.querySelectorAll('p,b,small,button')].some(field=>field.textContent.toLowerCase().includes(query));
 fwReturn.filter=input.value;
 document.querySelector('[data-fw-matches]').textContent='命中 '+rows.filter(r=>!r.hidden).length+' / '+rows.length;
}
async function fwWorkspace(target){
 if(busy||dwNoteBusy)return notify('请等当前保存完成。',true);
 const back=target==='return';
 const saved=back?{...fwReturn}:null;
 const screen=back?saved.screen:target;
 const next=back?saved.view:['index','library'].includes(target)?'all_projects':target;
 if(!globalViews.includes(next))return;
 dwPersistInlineDraft();wsSaveDraft();if(dialog.open)dialog.close();
 busy=true;
 try{
  await refreshPortfolio();
  dwLayout='full';wsWrite('layout','full');obEnabled=true;wsWrite('operations-brief',true);
  fwScreen=['index','library'].includes(screen)?screen:'';
  fwRestore=saved;view=next;mwCache.delete(mwKey());render();
  if(!back)window.scrollTo(0,0);
 }catch(error){notify(error.message,true);}
 finally{busy=false;}
}
function fwSetFocus(row){
 if(!wsWrite(fjKey(),row.id||''))return notify('未能保存当前关注点。',true);
 fwPriorityVisit=null;
 fwCasePreview=null;fwBrowse=null;render();
}
function fwSyncFocus(){
 if(fwPriorityVisit){fwPriorityVisit=null;pcPublish();}
 const reading=document.querySelector('.fw-reading'),rail=document.querySelector('.fw-nav');
 if(!reading||!rail||!fwEnabled())return;
 fwCasePreview=null;fwBrowse=null;
 const selection=fwSelected(),tools=reading.querySelector('.od-page-tools');
 fwInsert(reading,fwBody(selection));reading.remove();
 fwTools(selection,tools);
 const close=rail.querySelector('.fw-close');rail.innerHTML=fwRail(selection);if(close)rail.prepend(close);
}
function fwRedraw(key){
 const top=fwFrame().querySelector('.sidebar').scrollTop;
 render();window.scrollTo(0,0);
 const rail=fwFrame().querySelector('.sidebar');rail.scrollTop=top;
 const button=rail.querySelector('[data-fw-step="'+key+'"]');
 if(button?.offsetWidth)button.focus({preventScroll:true});
 else document.querySelector('.fw-drawer')?.focus();
}
document.addEventListener('fde-workspace-route',e=>void fwWorkspace(e.detail?.target));
document.addEventListener('scroll',e=>{
 if(isGlobal()&&fwReturn.view===view&&e.target.classList?.contains('app')&&!fwRestore)fwReturn.top=window.scrollTop();
},true);
document.addEventListener('input',e=>{if(e.target.matches?.('[data-fw-filter]'))fwFilter(e.target);});
document.addEventListener('change',async e=>{
 const input=e.target;
 if(input.matches?.('[data-fw-case]')&&!isGlobal()&&!busy){
  fwCasePreview={key:fjKey(),id:input.value,revision:state.revision};fwBrowse=null;render();
  document.querySelector('[data-fw-case]')?.focus();
 }
 if(input.matches?.('[data-fw-use]')&&input.value&&!busy){
  const id=input.value,ref=input.dataset.fwUse;
  try{
   await mwNavigate('professional',id);
   if(isGlobal()||projectId()!==id)return;
   const data=await api('/api/professional?project_id='+encodeURIComponent(id));
   if(projectId()!==id||view!=='professional'||data.revision!==state.revision)return;
   const row=data.reuse_library?.find(r=>r.id===ref);
   if(!row)return notify('该授权已变化，请刷新复用库。',true);
   if(row.local)return mwDispatch('fde-continue-record',{project_id:id,action:'professional',id:ref});
   await obAgent('请在同空间复用库查询编号 '+row.code+'，结合本项目判断能否适用。先核实授权、适用边界和复验条件，缺少条件就停下，不能沿用原项目结论。');
  }catch(error){notify(error.message,true);}
 }
});
document.addEventListener('keydown',e=>{
 const frame=fwFrame();
 if(e.key==='Escape'&&frame?.classList.contains('fw-reveal')&&!dialog.open){
  frame.classList.remove('fw-reveal');const button=frame.querySelector('.fw-drawer');button.setAttribute('aria-expanded','false');button.focus();
 }
});
document.addEventListener('click',async event=>{
 const b=event.target.closest?.('button');
 if(!b||!fwEnabled())return;
 if(b.closest('.fw-nav')&&b.hasAttribute('data-ob-engagement'))fwFrame().classList.remove('fw-reveal');
 if(b.dataset.view&&globalViews.includes(b.dataset.view))fwScreen='';
 if(!b.matches('.fw-drawer')&&!Object.keys(b.dataset).some(key=>key.startsWith('fw')))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(busy||dwNoteBusy)return;
 const d=b.dataset,frame=fwFrame();
 try{
  if(b.matches('.fw-close')){
   frame.classList.remove('fw-reveal');const toggle=frame.querySelector('.fw-drawer');toggle.setAttribute('aria-expanded','false');toggle.focus();return;
  }
  if(b.matches('.fw-drawer')){
   const open=frame.classList.toggle('fw-reveal');b.setAttribute('aria-expanded',String(open));
   if(open)(frame.querySelector('.fw-nav [aria-current]')||frame.querySelector('.fw-nav button'))?.focus();
   return;
  }
  if(d.fwGo)return await fwWorkspace(d.fwGo);
  if(d.fwQueue){mwDispatch('fde-open-matter-view',{view:'inbox',tab:d.fwQueue});return;}
  if(d.fwProject||d.fwArchive){
   if(!isGlobal()||!b.isConnected)return;
   const project=projects().find(row=>row.id===(d.fwProject||d.fwArchive));
   if(!project)return notify('项目列表有变化，请重新选择。',true);
   fwPriorityVisit=b.closest('.fw-priority')?{id:project.id,period:project.work_journey?.period}:null;
   fwReturn.previous=fwPriorityVisit?{id:project.id,revision:project.revision,title:project.method_guidance?.focus?.title}:null;
   return await mwNavigate(d.fwArchive?'matters':'overview',project.id);
  }
  if(isGlobal())return;
  const {step,key,flow,route,preview}=fwSelected();
  if(!step)return;
  if(d.fwInfo!==undefined){
   frame.classList.remove('fw-reveal');
   if(view!=='overview'){view='overview';render();}
   const node=document.querySelector('[data-fw-info-panel]');node.open=true;node.querySelector('summary').focus({preventScroll:true});node.scrollIntoView?.({block:'start'});return;
  }
  if(d.fwStep||d.fwCurrent!==undefined){
   if(d.fwCurrent!==undefined)fwCasePreview=null;
   fwBrowse=d.fwStep?{key,step:d.fwStep}:null;
   view='overview';fwRedraw(d.fwStep||fwSelected().flow.current);return;
  }
  const box=b.closest('.fw-reading');
  if(!box||box.dataset.fwId!==projectId()||box.dataset.fwRevision!==String(state.revision))return;
  if(d.fwOriginal!==undefined){fwPriorityVisit=null;fwBrowse=null;render();return;}
  if(d.fwConfirm!==undefined)return fwSetFocus(route);
  if(d.fwCancel!==undefined){fwCasePreview=null;fwBrowse=null;render();return;}
  if(d.fwPractice!==undefined)return fwPractice(step);
  if(d.fwRef){
   const ref=step.refs.find(row=>row.id===d.fwRef);
   if(!ref)return;
   if(ref.kind==='professional')return mwDispatch('fde-continue-record',{project_id:projectId(),action:'professional',id:ref.id});
   return wsTimeline(ref.kind,ref.id);
  }
  if(preview)return;
  const guide=state.method_guidance,focus=guide.focus;
  const original=focus.record_id?{kind:focus.kind,record_id:focus.record_id}:{};
  const {reply,contact,discuss}=fwTask({step,flow,route,preview},guide);
  if(!flow.read_only&&!step.folded){
   if(d.fwFollow!==undefined&&reply&&guide.follow_up){
    return await obAgent(guide.follow_up,'',{...original,discussion_only:true});
   }
   // Prepare the native editor locally. Only the user's Send starts a model turn.
   if(d.fwNotes!==undefined&&!route.id)return await obAgent('','',{draft_request:'intake:'+Date.now()+':'+Math.random()});
   if(d.fwReviews!==undefined&&step.key==='review'&&!route.id)return mwDispatch('fde-open-matter-view',{project_id:projectId(),tab:'assistant'});
   if(d.fwDiscuss!==undefined&&step.key!==flow.current){
    const ask='请只读带我看「'+step.label+'」，帮我'+discuss+'。先用一条依据解释原因，再用原生提问工具问我一个关键问题，让我点选或自填。不改变当前步骤，不新建记录或候选。';
    const record=step.refs[0];
    const context=route.id?{kind:'professional',record_id:route.id}:record?{kind:record.kind,record_id:record.id}:{};
    return await obAgent(ask,'',{discussion_only:true,...context});
   }
  }
  if(d.fwAssist!==undefined&&step.key===flow.current){
   if(route.id)return await obAgent((flow.read_only?'只读回顾':'请带我核对')+'这版成果与明确关联的记录。'+step.question+' 只问一件事，缺少依据时先停下。','',{kind:'professional',record_id:route.id});
   if(contact)return await obAgent('帮我找出这件事要请谁确认。先看原事项，只用提问卡问我一个有关经手人的问题，允许直接填写或选择不清楚。再帮我拟一句核实决定权限的话。只读，不代发或登记。','',{...original,discussion_only:true});
   if(reply){
    const subject=focus.permission?'哪些资料允许在哪些环境用于什么目的，哪些限制还要确认':'对方决定了什么、还附带哪些条件';
    return await obAgent('帮我核对这件事的回复。先用提问卡让我贴出对方的原话，不用再问是否收到。已有原话就直接核对'+subject+'。只读讨论，不读取文件，不替我确认或登记。','',{...original,discussion_only:true});
   }
   return await obAgent(guide.coach?.request||guide.actions[0].request,'',original);
  }
 }catch(error){notify(error.message,true);}
},true);
// Snapshot disclosure state before the frame is replaced. A pin change can
// render synchronously, before the browser dispatches its toggle event.
render=function(){
 if(fwReturn.view==='home')for(const el of document.querySelectorAll('.fw-dashboard [data-fw-more]'))fwReturn[el.dataset.fwMore]=el.open;
 fwRender();fwChrome();
};
mwPaintData=function(){fwPaintMatters();fwCount();fwRestorePosition();};
