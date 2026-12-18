// A project's agreed outcome is independent of the complete delivery directory.
// These read models use saved records only; they never infer customer acceptance.
export const DELIVERY_ENDPOINTS=['待明确','调研成果','合同与方案','一期智能体交付','持续迭代']
export const ENGAGEMENT_STATUSES=['进行中','本期完成','暂停','已结束']
export const ENGAGEMENT_DEFAULTS={delivery_endpoint:'待明确',engagement_goal:'',success_criteria:'',engagement_status:'进行中',cycle_name:'',engagement_evidence:''}
const terminal=new Set(['本期完成','暂停','已结束'])
const settingKeys=['trial_mode','delivery_endpoint','engagement_goal','success_criteria','cycle_name']
const outcomeKeys=settingKeys.filter(key=>key!=='cycle_name')
const closedTasks=new Set(['已完成','取消'])
const closedDecisions=new Set(['已确认','已批准','不通过','拒绝','撤回'])
const refs=r=>r.requirement_version_ids||r.requirementVersions||[]
const clean=value=>typeof value==='string'?value.trim():''

/** Current versions of saved professional work; no file or receipt reads. */
export function currentProfessionalArtifacts(project={},periodOnly=false){
 const families=new Map()
 for(const row of Array.isArray(project.professionals)?project.professionals:[]){
  if(!row?.id)continue
  const family=row.family_id||row.id,prior=families.get(family)
  if(!prior||(Number(row.version)||0)>(Number(prior.version)||0))families.set(family,row)
 }
 const start=Number(project.period_start_revision??project.engagement_summary?.period_start_revision)||0
 return [...families.values()].filter(row=>row.current!==false&&(!periodOnly||!start||(Number(row.record_revision)||0)>=start)).sort((left,right)=>(Number(left.record_revision)||0)-(Number(right.record_revision)||0))
}

/** A personal review receipt belongs to one immutable report version. */
export function isProfessionalReviewed(row){return row?.kind==='report'&&!!row.id&&row.review?.record_id===row.id&&row.review.version===row.version}

// Only a declared purpose identifies a deliverable. A title, a weekly snapshot
// or a practice receipt may be useful background but cannot designate one.
const reportTypes=new Map([
 ['调研成果',new Set(['调研成果','调研','调研报告','调研结论','调研发现','调研成果报告','调研发现报告','需求调研报告','现场调研报告','客户调研报告','业务调研报告','调查报告','访谈报告'])],
 ['合同与方案',new Set(['合同与方案','方案','交付方案','解决方案','项目方案','实施方案','技术方案','商务方案','合同方案','方案报告','合同草案','合同'])],
])
export function isEndpointPurpose(reportType,endpoint){
 const type=clean(reportType)
 if(endpoint!==undefined)return reportTypes.get(endpoint)?.has(type)===true
 for(const types of reportTypes.values())if(types.has(type))return true
 return false
}
export function isEndpointReport(row,endpoint){
 return row?.kind==='report'&&!row.practice&&!row.period_snapshot&&endpoint!==undefined&&isEndpointPurpose(row.report_type,endpoint)
}
export function hasReportSource(row){
 return Array.isArray(row?.source_refs)&&row.source_refs.some(source=>clean(source?.record_id)||clean(source?.source_id)||clean(source?.path))
}
export function hasBusinessDecision(row){
 return ['已确认','已批准','不通过','拒绝'].includes(row.status)&&!!(clean(row.evidence)||clean(row.evidence_path)||clean(row.confirmation?.evidence)||clean(row.confirmation?.evidence_path))
}

export function validateEngagementChange(before,after,p,requireValue){
 if(Object.hasOwn(p,'trial_mode'))after.trial_mode=p.trial_mode
 if(after.trial_mode==='待明确'&&!before.trial_mode)delete after.trial_mode
 requireValue(['待明确','软件实现','人工流程'].includes(after.trial_mode??'待明确'),'请核对试行方式')
 requireValue(DELIVERY_ENDPOINTS.includes(after.delivery_endpoint),'本期交付终点不在允许范围内')
 requireValue(ENGAGEMENT_STATUSES.includes(after.engagement_status),'本期状态不在允许范围内')
 requireValue(!Object.hasOwn(p,'start_new_period')||typeof p.start_new_period==='boolean','start_new_period 必须是布尔值')
 const outcomeChanged=outcomeKeys.some(key=>after[key]!==before[key])||(!clean(before.engagement_goal)&&after.goal!==before.goal)
 const settingsChanged=outcomeChanged||after.cycle_name!==before.cycle_name,statusChanged=after.engagement_status!==before.engagement_status,start=p.start_new_period===true
 if(terminal.has(before.engagement_status)&&outcomeChanged)requireValue(after.engagement_status==='进行中','已收尾或暂停项目调整本期目标时，请明确按进行中准备新一期',409)
 const freshEvidence=clean(p.engagement_evidence)||clean(p.evidence)
 if(start){
  requireValue(after.engagement_status==='进行中','明确开始新一期时，请选择进行中',409)
  requireValue(clean(after.engagement_goal)||clean(after.goal),'明确开始新一期前，请说明本期目标')
  requireValue(clean(after.success_criteria),'明确开始新一期前，请说明本期完成条件')
  requireValue(freshEvidence,'明确开始新一期需要本次依据，不能沿用旧判断')
 }
 if(statusChanged&&terminal.has(after.engagement_status)){
  requireValue(p.confirmed===true,'本期收尾或暂停需要本人核对本次事实与依据')
  requireValue(freshEvidence,'本期收尾或暂停需要填写本次依据，不能沿用旧判断')
  if(after.engagement_status==='本期完成'){
   requireValue(after.delivery_endpoint!=='待明确','请先明确本期交付终点，再核对是否完成')
   requireValue(clean(after.engagement_goal)||clean(after.goal),'请先说明本期目标，再核对是否完成')
   requireValue(clean(after.success_criteria),'请先说明本期完成条件，再核对实际成果')
  }
 }
 if((settingsChanged||statusChanged||start)&&freshEvidence)after.engagement_evidence=freshEvidence
 // A scope/closure note must not silently replace the original health judgement's basis.
 if((settingsChanged||statusChanged||start)&&after.stage===before.stage&&after.health===before.health)after.evidence=before.evidence
}

export function engagementAuditMetadata(events){
 let period_start_revision=0
 const created=new Map()
 for(const event of events){
  const after=typeof event.after_value==='string'?JSON.parse(event.after_value):event.after_value||{},before=typeof event.before_value==='string'?JSON.parse(event.before_value):event.before_value||{}
  if(event.type==='context.update'){
   const hasIntent=Object.hasOwn(after,'_period_intent')
   const reopen=['本期完成','已结束'].includes(before.engagement_status)&&after.engagement_status==='进行中'
   const rename=!hasIntent&&clean(before.cycle_name)&&clean(after.cycle_name)&&before.cycle_name!==after.cycle_name
   const resetPaused=before.engagement_status==='暂停'&&after.engagement_status==='进行中'&&(hasIntent?outcomeKeys:settingKeys).some(key=>after[key]!==before[key])
   if(after._period_intent==='start'||reopen||rename||resetPaused)period_start_revision=event.revision
  }
  if(/\.(add|version)$/.test(event.type)||['professional.save','professional.revise','professional.verify_authority'].includes(event.type))for(const record of [after,after.requirement,after.version])if(record?.id&&!created.has(record.id))created.set(record.id,event.revision)
 }
 return {period_start_revision,created}
}

export function deriveEngagement(project){
 const context={...ENGAGEMENT_DEFAULTS,...project.context},endpoint=DELIVERY_ENDPOINTS.includes(context.delivery_endpoint)?context.delivery_endpoint:'待明确',status=ENGAGEMENT_STATUSES.includes(context.engagement_status)?context.engagement_status:'进行中'
 const goal=clean(context.engagement_goal)||clean(context.goal),criteria=clean(context.success_criteria),risks=[],completed=[]
 const add=(kind,record,severity,summary)=>risks.push({id:kind+':'+(record.id||project.id),kind,record_id:record.id||project.id,title:record.title||record.name||summary,status:record.status||record.result||'',severity,summary,evidence_ref:record.evidence_path||record.path||record.evidence||'',...(record.owner?{owner:record.owner}:{})})
 const start=project.period_start_revision||0,inPeriod=r=>!start||(r.record_revision||0)>=start,legacy=r=>!inPeriod(r)?'遗留待核对：':''
 const tasks=project.tasks||[],open=tasks.filter(t=>!closedTasks.has(t.status)),decisions=(project.decisions||[]).filter(d=>!closedDecisions.has(d.status))
 const professional=currentProfessionalArtifacts(project,true),latestProfessional=professional.at(-1)
 const reports=professional.filter(row=>row.kind==='report'),reviewedReports=reports.filter(isProfessionalReviewed),pendingReports=reports.filter(row=>!isProfessionalReviewed(row))
 const outcome_reports=reports.filter(row=>isEndpointReport(row,endpoint)).map(row=>({id:row.id,version:row.version,reviewed:isProfessionalReviewed(row),sourced:hasReportSource(row)}))
 const businessOnly=['调研成果','合同与方案'].includes(endpoint)
 const manual=context.trial_mode==='人工流程'&&!businessOnly,omitSoftware=manual||businessOnly
 const latestBuild=omitSoftware?null:(project.builds||[]).filter(inPeriod).at(-1),deliveries=project.deliveries||[],delivery=omitSoftware?null:deliveries.filter(inPeriod).at(-1)
 for(const task of open.filter(t=>t.status==='受阻'))add('task',task,inPeriod(task)?'risk':'attention',legacy(task)+'行动受阻：'+task.title)
 for(const task of open.filter(t=>['等待他人','等待实现'].includes(t.status)))add('task',task,'attention',legacy(task)+task.title+'：'+task.status)
 for(const decision of decisions)add('decision',decision,'attention',legacy(decision)+'待取得有效回复：'+decision.name)
 // Closing a period does not clear a conditional receipt or a failed acceptance.
 const outstandingReceipts=omitSoftware?[]:deliveries.filter(d=>inPeriod(d)&&(d.status==='附条件签收'||d.acceptance==='未通过'))
 for(const item of outstandingReceipts){
  const reason=item.acceptance==='未通过'?'验收未通过，待复验':'附条件签收，尚未验收'+(item.receipt_conditions?' · '+item.receipt_conditions:'')
  add('delivery',item,'attention',reason)
 }
 // A later build only supersedes an earlier one in the same round and scope.
 // A passing unrelated implementation must not hide another scope's failure.
 const allBuilds=project.builds||[],currentBuilds=allBuilds.filter((build,index)=>!allBuilds.slice(index+1).some(later=>later.iteration_id===build.iteration_id&&refs(build).length&&refs(build).every(id=>refs(later).includes(id))))
 for(const build of omitSoftware?[]:currentBuilds)if(build.validation_summary?.actual_runs&&!build.validation_summary.full_pass){const last=(project.validations||[]).find(v=>v.id===build.validation_summary.latest_validation_id),severity=inPeriod(build)&&/缺口|部分通过/.test(build.current_status||'')?'risk':'attention';add('validation',last||build,severity,legacy(build)+build.name+'：'+(build.current_status||'实际检查仍待核对'))}
 if(context.health==='受阻')add('project',{id:project.id,name:project.name,status:'受阻',evidence:context.evidence},'risk','项目已登记受阻，需核对本期影响与处理安排')
 else if(context.health==='需关注')add('project',{id:project.id,name:project.name,status:'需关注',evidence:context.evidence},'attention','项目已登记需关注，需核对本期影响与后续安排')
 if(project.available===false)add('files',{id:project.id,name:'项目原件位置',status:'不可用'},'attention','原件位置不可用，SQLite管理记录仍保留')
 for(const op of project.pending_operations||[])add('output',{id:op.id,name:'文件输出',status:op.status},'attention','管理记录已保存，文件输出待处理：'+(op.error||'请核对原位置后重试'))
 const claimed=[]
 for(const task of tasks.filter(t=>t.status==='已完成'))if(!clean(task.evidence)&&!clean(task.evidence_path))claimed.push(['task',task,'行动已记完成，但登记中缺少完成依据：'+task.title])
 for(const d of (omitSoftware?[]:deliveries).filter(d=>['已提交','已签收','附条件签收','客户已确认','已交付','已完成'].includes(d.status)))if(!clean(d.evidence)&&!clean(d.evidence_path))claimed.push(['delivery',d,'交接已记实际进展，但登记中缺少依据：'+d.name])
 for(const [kind,record,summary]of claimed)add(kind,record,'attention',summary)
 if(endpoint==='待明确')add('engagement',{id:project.id,name:'本期目标',status:'待明确'},'unknown','本期交付终点待核对，不要求补齐整套开发流程')
 if(!goal)add('goal',{id:project.id,name:'本期目标',status:'待明确'},'unknown','可先告诉助手这次要解决什么，不必先配置完整流程')
 if(goal&&!criteria)add('criteria',{id:project.id,name:'完成条件',status:'待明确'},'unknown','本期完成条件尚未说明，需要时和助手一起核对')
 if(terminal.has(status)&&!context.engagement_evidence)add('engagement_evidence',{id:project.id,name:'本期状态依据',status},'attention','已登记'+status+'，但缺少本期状态依据，需回原记录核对')
 const done=tasks.filter(t=>t.status==='已完成'&&inPeriod(t));if(done.length)completed.push(done.length+'项行动已有完成记录')
 if((project.activity||[]).some(a=>a.type==='project.note'&&(!start||a.revision>=start)))completed.push('已有项目推进记录')
 if(professional.length){
  const reviewedPractices=reviewedReports.filter(row=>row.practice)
  const review=reviewedReports.length+'份报告本人已核对'+(reviewedPractices.length?'（含'+reviewedPractices.length+'份工作方法成果）':'')+(pendingReports.length?'，'+pendingReports.length+'份报告待核对':'')
  completed.push(professional.length+'份本期专业成果已登记'+(reviewedReports.length?'；'+review+'，交付与验收另行核对':pendingReports.length?'（草稿，待核对）':''))
 }
 const confirmed=(project.requirements||[]).flatMap(r=>(r.versions||[]).filter(v=>inPeriod(v)&&['已确认','已批准'].includes(v.confirmation?.status||v.status)));if(confirmed.length)completed.push(confirmed.length+'个需求版本已有确认记录')
 if(latestBuild)completed.push('已登记实现：'+latestBuild.name+'；'+(latestBuild.current_status||'实际结果待核对'))
 if(delivery){const count=delivery.packages?.length||0;completed.push((count?'已有'+count+'份交接材料包；':'')+'交接状态：'+delivery.status+'，'+(delivery.acceptance||'未验收'))}
 if(status==='本期完成')completed.unshift((context.cycle_name?context.cycle_name+'：':'')+'本期完成已由本人登记')
 if(status==='已结束')completed.unshift('项目结束已由本人登记，历史与未决事项保留')
 let current,next={kind:'project',record_id:project.id,label:'和助手明确本期目标与下一步',reason:'完整目录仅作成果归档，不代表每项都需办理'}
 if(status==='暂停'){current='项目已暂停；'+(context.engagement_evidence||'恢复条件待核对');next={kind:'project',record_id:project.id,label:'核对暂停原因与恢复条件',reason:context.engagement_evidence||'恢复前先明确本期目标'}}
 else if(status==='已结束'){current='项目已结束；'+(context.engagement_evidence||'结束依据待核对');next={kind:'project',record_id:project.id,label:'查看结项依据与遗留事项',reason:'后续新一期由本人明确恢复后继续'}}
 else if(status==='本期完成'){
  const receipt=outstandingReceipts.at(-1)||delivery
  const outcome=outcome_reports.at(-1)
  const followup=open.find(inPeriod)
  const purpose=outcome&&reports.find(row=>row.id===outcome.id)?.report_type
  const result=receipt
    ?[receipt.status,receipt.acceptance==='未通过'?'验收未通过':receipt.acceptance||'未验收',receipt.status==='附条件签收'&&receipt.receipt_conditions&&!followup?.title?.includes(receipt.receipt_conditions)&&receipt.receipt_conditions].filter(Boolean).join(' · ')
    :outcome?[purpose||endpoint,'v'+outcome.version,outcome.reviewed?'已核对':'待核对'].join(' '):''
  const remaining=followup?[followup.owner,followup.title].filter(Boolean).join(' · '):''
  current=['本期已完成',result,remaining].filter(Boolean).join(' · ')
  next={kind:'project',record_id:project.id,label:endpoint==='持续迭代'?'和助手准备下一期目标':'查看本期成果，决定是否继续下一期',reason:'本期完成不会自动创建下一期或结束全部合作'}
 }
 else{
  const first=risks.find(r=>r.severity==='risk')||risks.find(r=>r.severity==='attention')
  if(first){
   current=first.summary
   const name=first.title||'原事项',title='“'+name+'”',original={kind:first.kind,record_id:first.record_id,reason:'沿原事项核对本次变化；原始依据单独保留供查阅',evidence_ref:first.evidence_ref||''}
   const labels={task:first.status==='已完成'?'补核'+title+'的完成依据':first.status==='受阻'?'明确'+title+'的解除条件':'跟进'+title+'的约定回复',decision:'核对'+title+'的最新回复',validation:first.severity==='risk'?'处理'+title+'的检查缺口':'核对'+title+'是否仍影响本期',project:first.status==='受阻'?'明确本期阻塞的处理安排':'安排本期需要跟进的事项',files:'重新定位项目原件或连接原磁盘',output:'重试已保存的业务文件输出',delivery:'补核'+title+'的本次交接依据',engagement_evidence:'核对本期状态与本次依据'}
   next={...original,label:labels[first.kind]||'核对'+title+'并明确下一步'}
   if(first.kind==='validation'){
    const repair=tasks.find(task=>task.source_validation_id===first.record_id&&!closedTasks.has(task.status))
    if(repair)next={...original,kind:'task',record_id:repair.id,label:'继续修复行动：'+repair.title}
   }
  }
  else if(businessOnly){
   const pending=outcome_reports.findLast(row=>!row.reviewed||!row.sourced),actions=open.filter(inPeriod),task=actions[0]
   const name=endpoint==='调研成果'?'调研报告':'交付方案',review=outcome_reports.length+'份本期'+name+'本人已核对'
   if(pending){
    current='本期业务报告草稿 · '+name+' v'+pending.version+(pending.reviewed?' 本人已核对':' 待本人核对')+(pending.sourced?'':'，尚缺来源')
    next={kind:'professional',record_id:pending.id,label:pending.sourced?'查看已有报告并登记本人核对':'为本期'+name+'补充来源',reason:pending.sourced?'核对本版正文、来源与未决问题，客户批准和交付另行办理。':'请沿这份成果修订，关联实际材料或项目记录，再核对新版本。'}
   }else if(task){
    current=(outcome_reports.length?review+'；':'')+'仍有'+actions.length+'项行动待继续'
    next={kind:'task',record_id:task.id,label:task.title,reason:'继续已有行动，只补本次进展，不据此自动完成行动或本期'}
   }else if(!goal||!criteria){
    current=goal?'本期完成条件尚未说明':'本期目标待明确'
    next={kind:'project',record_id:project.id,intent:'clarify_outcome',label:'明确本期目标与完成条件',reason:'请说明要交回什么、由谁核对、怎样算完成。'}
   }else if(!outcome_reports.length){
    current='本期'+name+'尚未指定'+(reviewedReports.length?'，已核对的工作记录可作参考':'')
    next={kind:'project',record_id:project.id,label:endpoint==='调研成果'?'整理调研发现与待确认结论':'核对方案、商务约定与本期结果',reason:'从已有资料整理候选，将用途指定为「'+name+'」，关联来源后核对本版。'}
   }else if(endpoint==='合同与方案'&&!(project.decisions||[]).some(row=>inPeriod(row)&&hasBusinessDecision(row))){
    current=review+'，方案范围与商务回复仍待核实'
    next={kind:'project',record_id:project.id,intent:'commercial_reply',label:'核对方案范围和实际回复',reason:'核对有权回复人、答复范围和实际依据。未收到回复时只安排跟进，不推定签署或验收。'}
   }else{
    current=review+'；是否达到本期完成条件待本人判断'
    next={kind:'project',record_id:project.id,intent:'close_period',label:'核对本期成果，准备收尾',reason:'对照本期完成条件与未决问题准备收尾确认卡；本人确认后才变更本期状态，客户批准和合同签署另按真实依据办理'}
   }
  }
  else if(latestBuild){current=latestBuild.current_summary||latestBuild.current_status||'已有实现，结果待核对';next={kind:delivery?'delivery':'build',record_id:delivery?.id||latestBuild.id,label:delivery?'核对已有交接材料和实际回复':latestBuild.validation_summary?.full_pass?'按已通过实现准备本期成果':'核对当前实现的实际结果',reason:'只沿实际存在的实现与固定范围继续'}}
  else if(open.filter(inPeriod).length){const currentOpen=open.filter(inPeriod);current='已有'+currentOpen.length+'项行动待继续';next={kind:'task',record_id:currentOpen[0].id,label:currentOpen[0].title,reason:'沿已有行动继续，无需为完整目录另建事项'}}
  else if(manual&&goal&&criteria&&endpoint!=='待明确'){
   const observed=professional.findLast(row=>row.practice?.type==='adoption')?.practice
   const independent=observed?.observed==='independent'
   current=!observed?'本期按人工流程试行，实际办理情况待观察':independent?'已观察到独立办理，业务影响需单独核对':'人工试行尚未证实能独立办理'
   next={kind:'project',record_id:project.id,label:!observed?'选一条正常样本和一条例外样本试办':independent?'对照试行前后的业务指标':'核对求助原因、例外处理与接手人',reason:independent?'核对观察期、样本数和统计口径。独立办理不代表业务指标已改善。':'请记录谁实际办了什么、在哪一步求助，以及例外由谁接手。演示不能作为独立办理的依据。'}
  }
  else if(latestProfessional){current='已有'+professional.length+'份本期专业成果'+(isProfessionalReviewed(latestProfessional)?'；当前报告本人已核对':'草稿，内容与来源待核对');next={kind:'professional',record_id:latestProfessional.id,label:isProfessionalReviewed(latestProfessional)?'查看已核对报告，继续本期约定':'查看已登记专业成果，核对本次内容与来源',reason:'报告本人核对与范围确认、实际运行、签约或交付完成分别保留'}}
  else if(goal){current='本期目标已记录，等待下一次实际推进';next={kind:'project',record_id:project.id,label:'告诉助手这次进展，或提供本期资料',reason:criteria||'助手可先整理完成条件和最有用的下一步'}}
  else current='本期目标待明确，可以直接开始对话'
 }
 if(terminal.has(status)&&pendingReports.length)next.reason+='；'+pendingReports.length+'份报告尚未登记本人核对，本期状态不会代替报告核对或客户批准'
 for(const alert of project.commercial_summary?.alerts||[])risks.push({...alert,kind:'commercial',project_closed:terminal.has(status),project_period_status:status})
 const risk_level=risks.some(r=>r.severity==='risk')?'受阻':risks.some(r=>r.severity==='attention')?'需关注':risks.some(r=>r.severity==='unknown')?'待核对':'暂未发现'
 const summary={project_id:project.id,project_name:project.name,endpoint,goal,success_criteria:criteria,cycle_name:clean(context.cycle_name),status,current,completed,risks,risk_level,next_step:next.label,next_action:next,evidence:clean(context.engagement_evidence),period_start_revision:start,notice:'基于SQLite登记；不以目录完整度或行动完成率推断交付完成，项目收尾由本人核对。'+(start?'明确进入新一期后，旧成果不自动成为本期成果；未决项作为遗留待核对。':'尚未划分新的期次，已有记录按当前项目核对。')}
 summary.outcome_reports=outcome_reports
 project.engagement_summary=summary
 return summary
}

export function portfolioInsights(projects){
 const summaries=projects.filter(p=>!p.archived).map(p=>p.engagement_summary||deriveEngagement(p)),tag=(summary,row)=>({...row,project_id:summary.project_id,project_name:summary.project_name})
 return {total:summaries.length,ongoing:summaries.filter(p=>p.status==='进行中').length,completed:summaries.filter(p=>p.status==='本期完成').length,paused:summaries.filter(p=>p.status==='暂停').length,ended:summaries.filter(p=>p.status==='已结束').length,unknown_endpoint:summaries.filter(p=>p.endpoint==='待明确').length,at_risk:summaries.filter(p=>p.risk_level==='受阻').length,needs_attention:summaries.filter(p=>p.risk_level==='需关注').length,risks:summaries.flatMap(p=>p.risks.map(row=>tag(p,row))),next_steps:summaries.map(p=>tag(p,p.next_action)),projects:summaries,coverage:{source:'SQLite',original_files_read:false,project_count:summaries.length,scope:'当前空间未归档项目，含本人登记的本期完成、暂停与结束；未知目标不计为受阻'}}
}

// Receipt, customer acknowledgement and formal acceptance are separate facts.
// Derive no new authority from an existing package, deployment or receipt.
export function handoffFields(kind,payload,record,requireValue){
 if(kind==='decision')return {}
 const deploy=kind==='deployment',fields={}
 const keys=deploy?['approval','rollback','support_owner']:
   ['receiver','support_owner','rollback','receipt_conditions','acceptance','accepted_by','acceptance_evidence']
 for(const key of keys){
  const value=Object.hasOwn(payload,key)?payload[key]:record[key]
  if(value==null)continue
  requireValue(typeof value==='string'&&value.length<=4000&&!value.includes('\0'),'请核对交接或部署说明的格式')
  fields[key]=value.trim()
 }
 if(deploy){
  if(record.status==='已部署'){
   requireValue(!!fields.approval,'记录已部署需要许可依据')
   requireValue(!!fields.rollback,'记录已部署需要回退办法与接手安排')
  }
  return fields
 }
 if(['已签收','附条件签收'].includes(record.status)){
  requireValue(!!fields.receiver,'请填写实际签收人')
  if(record.status==='附条件签收')requireValue(!!fields.receipt_conditions,'请保留签收所附条件')
 }
 fields.acceptance=fields.acceptance||'未验收'
 requireValue(['未验收','已验收','未通过'].includes(fields.acceptance),'验收结论不在允许范围内')
 if(fields.acceptance!=='未验收'){
  requireValue(['客户已确认','已交付','已完成'].includes(record.status),'请将签收和正式验收分开登记')
  requireValue(!!fields.accepted_by&&!!fields.acceptance_evidence,'正式验收需要核对验收人和独立依据')
 }
 return fields
}
