// Each sheet reads only the selected period and business question. Opening a
// source uses the existing record viewer, never a second editable copy.
const fwOutputs={
 start:'本期约定',investigate:'现场经过',reason:'判断依据',notes:'访谈要点',review:'项目变更核对',
 operations:'交接摘要',pickup:'资料使用范围',design:'方案对比',build:'实现版本与范围',
 verify:'首检与复测',package:'交接清单',deliver:'使用回访',archive:'可复用的做法',follow:'下轮跟进安排'
};
function fwText(value){
 const text=String(value??'').trim();
 return h(text.length>160?text.slice(0,159)+'…':text);
}
function fwTable(comparison,refs){
 const {columns,rows,title,note}=comparison;
 const heading=column=>refs.some(r=>r.id===column.refId)?
  '<button type="button" data-fw-ref="'+h(column.refId)+'">'+h(column.label)+' ↗</button>':h(column.label);
 return '<div class="fw-comparison"><table aria-label="'+h(title)+'"><thead><tr><th scope="col">'+h(title)+'</th>'+
  columns.map(col=>'<th scope="col">'+heading(col)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr><th scope="row">'+h(row.label)+'</th>'+row.values.map(value=>'<td>'+(value?fwText(value):'<span>暂无记录</span>')+'</td>').join('')+'</tr>').join('')+
  '</tbody></table></div>'+(note?'<p class="fw-table-note">'+h(note)+'</p>':'');
}
function fwOutline(key,manual){
 if(key==='design')return {title:'比较要点',columns:[{label:'只改流程'},{label:'技术辅助'}],
  rows:[{label:'怎么做',values:['谁能少做一步？','系统替谁处理什么？']},{label:'出错时',values:['谁能发现并纠正？','什么时候转回人工？']}]};
 if(key==='verify')return {title:'需要记录',columns:manual?[{label:'改动前'},{label:'试行后'}]:[{label:'首次检查'},{label:'修复后复测'}],
  rows:manual?[{label:'样本',values:['选一笔典型业务','选同类业务和相近班次']},{label:'观察',values:['原来的耗时和差错','按相同口径再量一次']}]:
   [{label:'条件',values:['记下输入、版本和预期','沿用原样本，标明修复版本']},{label:'结果',values:['记录实际输出和偏差','核对原问题是否重现']}]};
}
function fwSheet({step,flow,route,preview},guide){
 const {key,refs,comparison}=step,first=refs[0],manual=state.context?.trial_mode==='人工流程';
 const summary=state.engagement_summary||{};
 let title=step.output||fwOutputs[key],rows='',table=comparison;
 const add=(name,value)=>{if(String(value??'').trim())rows+=fwPair(name,fwText(value));};
 const join=(...values)=>values.filter(Boolean).join(' · ');
 const find=items=>items?.find(item=>item.id===first?.id)||{};
 const record=first?.kind==='professional'?find(state.professionals):{};
 const p=record.practice||{};
 const decision=first?.kind==='decision'?find(state.decisions):null;
 const task=first?.kind==='task'?find(state.tasks):null;
 switch(key){
  case 'start':
   add('要改善什么',flow.goal||'先问客户希望改变什么');
   add('本期交付',flow.endpoint==='待明确'?'待和客户商定':flow.endpoint);
   add('完成标准',summary.success_criteria||'还需约定由谁、用什么结果判断');
   break;
  case 'investigate':
   add('经手人',p.user);add('发生了什么',p.example||p.workflow);
   add('卡在哪里',p.pain);add('造成的影响',p.impact);
   break;
  case 'reason':
  case 'pickup':
   if(decision){
    if(key==='reason')title='决定与依据';
    add('决定人',decision.decider||'待核实');
    add(key==='pickup'?'使用范围':'涉及范围',decision.scope);
    if(decision.evidence!==decision.scope)add('已有依据',decision.evidence);
    if(decision.note!==decision.evidence&&decision.note!==decision.scope)add('补充说明',decision.note);
   }else if(p.type==='value'){
    title='业务价值判断';
    add('观察指标',join(p.metric,p.unit));add('样本口径',p.basis);
    add('改动前',p.baseline);add('改动后',p.after);
   }else add('目前的判断',record.summary||record.body);
   break;
  case 'notes':
   add('访谈对象',p.user);add('提到的事',p.example||p.pain);
   add('原始依据',p.evidence);add('还要追问',p.next_action);
   break;
  case 'review':
   add('记录内容',record.summary||record.body);
   if(record.id)add('核对情况',record.review?.record_id===record.id&&record.review.version===record.version?'本人已核对这一版':'这一版待核对');
   break;
  case 'operations':
  case 'follow':
   if(key==='operations'&&!route.id&&!preview){
    if(key===flow.current&&guide.focus?.action_id==='waiting')title='等待与跟进';
    add('最近变化',fmLatestChange());
   }
   if(first){
    add('跟进人',task?.owner||decision?.owner||p.owner);
    add('要核实的事',task?.completion_criteria||decision?.scope||p.next_action||first.fact);
    add('下次跟进',first.date||p.follow_up||task?.planned_finish||'时间待约定');
   }
   break;
  case 'design':
   if(!table&&first)add('已有范围',first.fact||find(state.requirements?.flatMap(r=>r.versions||[])).scope);
   break;
  case 'build':{
   const build=find(state.iterations?.flatMap(i=>i.builds||[]));
   const iteration=build.id?state.iterations.find(i=>i.id===build.iteration_id&&refs.some(r=>r.id===i.id)):find(state.iterations);
   add('实现范围',iteration?.scope);
   add('范围版本',build.iterationScopeVersion);add('实现说明',build.summary);
   add('构建路径',build.path);
   break;
  }
  case 'verify':
   if(manual)title='人工试行前后';
   if(!table&&task)add('待跟进',task.completion_criteria||task.note);
   if(table?.phase==='plan'&&table.rows.every(row=>row.values.every(value=>!value))){
    add('检查准备','还缺样本、预期结果和运行条件。');
    table=null;
   }
   break;
  case 'package':{
   const delivery=find(state.deliveries),deploy=find(state.deployments);
   if(['调研成果','合同与方案'].includes(flow.endpoint))title=flow.endpoint+'交接清单';
   add('收件人',delivery.receiver);add('签收条件',delivery.receipt_conditions);
   add('目标环境',deploy.environment);add('回退办法',deploy.rollback);
   add('交接依据',delivery.evidence||deploy.evidence||record.summary||record.body);
   if(!rows&&!first)add('本期约定',summary.success_criteria);
   break;
  }
  case 'deliver':
   add('使用者',p.users);add('使用场景',p.scenario);
   add('办理情况',({yes:'能独立完成',no:'仍需协助',unknown:'待核实'})[p.independent]);
   add('实际反馈',join(p.feedback,p.barrier));add('异常接手',p.fallback);
   break;
  case 'archive':
   add('可复用内容',p.asset);add('适用限制',p.boundary);add('复验条件',p.recheck);
   break;
 }
 if(!comparison)table=fwOutline(key,manual);
 const inTable=ref=>table?.columns.some(col=>col.refId===ref.id);
 const showFirst=first&&!inTable(first);
 if(showFirst&&!rows&&first.fact)add('记录摘要',first.fact);
 if(!first&&!table&&key!=='start')add('先准备',step.source);
 const other=refs.filter(ref=>ref!==first&&!inTable(ref));
 const context=route.id?route.scene||route.title:'';
 const heading='<div class="fw-heading"><h1>'+h(title)+'</h1>'+
  (showFirst?'<div class="fw-origin"><button type="button" data-fw-ref="'+h(first.id)+'">'+h(first.title||mwKinds[first.kind])+(first.version?' · v'+h(first.version):'')+' ↗</button>'+
   (first.status?'<small>'+h(first.status)+'</small>':'')+'</div>':'')+'</div>';
 return '<section class="fw-sheet" data-fw-sheet="'+key+'">'+heading+
  (context&&context!==first?.fact?'<p class="fw-subject">'+fwText(context)+'</p>':'')+
  (rows?'<dl class="fw-facts">'+rows+'</dl>':'')+(table?fwTable(table,refs):'')+
  (other.length?'<details class="fw-more-refs"><summary>查看其他 '+other.length+' 条记录</summary>'+fwRefs(other)+'</details>':'')+'</section>';
}
