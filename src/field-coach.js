import { needsPermissionReview } from './permission-review.js'

// Examples are teaching aids only. Never interpolate examples or project
// records into a shortcut, or let a preview change the project's stage.
const lessons = {
  '调查与范围': ['请经手人还原最近一单。分开看处理和等待，有总耗时也要核实时间花在哪一步。','客服查赠品规则时两张表说法冲突。顾客共等了 8 分钟，哪一刻开始请主管判断？','能指出谁在哪一步受阻、实际影响和核实来源。'],
  '技术策略与系统设计': ['用同一案例比较只改流程和技术辅助的维护成本、风险与退出办法。只改流程就约定观察人和复查日。','先统一规则来源能省掉哪一步？','能说明选择依据、异常时谁接手，以及什么证据会改变取舍。'],
  options: ['用同一笔业务比较只改流程和增加技术提示，分别看能省哪一步、维护成本与误判风险。只改流程就安排抽样观察。做技术试点先核实资料许可、范围、异常接手人和退出条件。','查赠品规则时两张表说法冲突。统一来源和系统提示冲突，哪种能减少等待？','能说清两种做法的代价、异常时谁接手，以及什么证据会改变取舍。'],
  roles: ['沿一条例外逐步分工，区分提供线索、做决定和执行。','两张表冲突时，系统列出处后，该交给谁决定？','能指明何时停止自动处理、谁有权判断、怎样转交。'],
  interface: ['跟一笔业务走过系统边界，核实每一步需要的数据和权限。','只有一张表可读时，怎样提醒经手人？','能说明最少需要的输入、输出和异常时的退路。'],
  constraints: ['先找一条会改变结论的流程或系统限制，向经手人核实。','客服平时能同时看到两份表吗？','能解释限制影响哪一步、依据何在。'],
  counterexample: ['挑一条条件不同的记录，看看原判断能否解释它。','规则一致时，客服是否还要等主管回复？','能说清什么证据会推翻判断，以及如何取得。'],
  conditions: ['核对现场条件和支持责任，标明会影响本期结论的缺口。','夜间没有主管值班时，谁能判断规则冲突？','能说明结论适用于哪些条件，例外需要向谁核实。'],
  '编写与集成': ['固定需求版本，先让一个案例从输入走到可观察的输出。','资料冲突时显示两处出处，把判断交给经手人。','能指明版本、入口、依赖和待测的异常路径。'],
  '验证与解除阻塞': ['固定版本、输入和环境，对照预期与真实输出，保留失败样例。','两处资料冲突时，预期转人工。实际输出是什么？','每个结论能回查原始结果，未运行的检查单独列出。'],
  '生产部署': ['先核实是否约定上线。要上线，先推演异常和退出，再确认接手人。','错误答复增加时谁叫停，如何切回人工？','发布许可、恢复办法和交接责任有据可查。'],
  '推动采用': ['观察一位真实用户独立办完一件事，记录求助和放弃的位置。','今天哪一步还要同事帮你做？','能区分演示、独立使用和持续使用，留有回访安排。'],
  '沉淀复用': ['移除客户特有信息，用一个反例找出迁移边界。','换成没有权威资料源的团队，哪些步骤会失效？','适用范围、禁用条件和复验方法写清，分享另行确认。'],
  outcome: ['对照已有约定，先说明本期交回什么，再核实谁用什么依据判断完成。','除了调研发现，这期还约定了试点吗？','交付物、接手人和完成条件都能从约定中核实。'],
  choose: ['按使用者、业务场景或版本分开看，每次先选一个对象。','这次先看退货咨询，还是付款核对？','能指明要继续的案例、记录或版本，其他事项保持原样。'],
  implement: ['沿已确认的需求版本和行动选一条最小流程。核对许可环境、包含与排除范围、异常接手人和退出办法。没有许可就暂停使用真实样本。','同事拿到一条冲突咨询，第一步从哪里开始？','能指出哪个版本覆盖哪个需求，尚未运行的部分单独标明。'],
  evidence: ['用一个案例对照预期和实际输出，记下使用的版本、资料和运行条件。','这条咨询本该转人工，屏幕上实际出现了什么？','结果可以回查原始输出，未运行的项目和样例单独保留。'],
  retest: ['拿原来的失败输入，在修复版上按相同条件重试。若条件改变，先明确影响。','上次漏掉的第二个来源，这次显示了吗？','保留首检失败和本次实际输出，能分别查到两个版本。'],
  barrier: ['让当事人再做一次卡住的步骤，观察他何时需要求助。','遇到来源冲突时，谁接手，用户能找到入口吗？','说得清卡点、接手人和下一次观察办法。'],
  follow: ['沿原行动只问本次变化，保留之前的负责人和约定。','上次访谈后拿到了哪项原来没有的证据？','已做、等待和下次检查点分开记录，行动结果由本人核对。'],
  repair: ['找到一条失败输入，先复现，再逐项排除数据、规则与实现差异。','资料相互矛盾时，实际是否直接给出了唯一答案？','原失败证据可回查，修复版本和同条件复测方法清楚。'],
  decision: ['核实有权人实际答复了什么，再说明这对下一步的影响。','维护人还不清楚，最近一次更新记录里写了谁？','明确谁能决定、回复依据及附加条件。暂不清楚就保留未知，不能推断无人负责或已批准。'],
  waiting: ['核对原行动有无新证据，分清能先做和必须等回复的事。','样本授权还没定，能先用模拟案例核对流程吗？','能指出什么答复会改变下一步。未核实回复前不催办。'],
  blocked: ['找出能改变现状的最小条件，请负责方说明怎样复查。','权限开通后，用哪条脱敏样本确认可以继续？','依赖、接手人和解除依据清楚，未复查前保留阻塞。'],
  compare: ['对照影响、发生频率和试验成本，先找一条能推翻判断的证据。','慢的是检索，还是检索之后等待裁决？','能解释优先处理哪一步、为什么，以及还缺什么证据。'],
  scope: ['挑一条必须成功的路径和一个明确排除的例外。','这版只提示冲突，是否排除自动发给客户？','业务方能用具体样例核对范围和验收条件。'],
  value: ['统一样本、单位和计时起点，同时核实质量有没有下降。','首次答复更快了，同类工单的错误答复增加了吗？','前后数据可比且有来源，无法归因的变化单独说明。'],
  match: ['逐项核对使用观察与指标样本的场景、版本、人群和口径。','这次回访和用时统计覆盖同一组经手人吗？','有依据才能关联，不可比的样本分开保留。'],
  review: ['对照原话、样本和当前版本，挑出最可能改变结论的假设。','只有一张工单时，可以说所有人都慢吗？','列清已证实、待核实和缺少来源的内容，由本人核对。'],
  findings: ['把现场观察、业务影响和待决定项分开，逐条附上依据。','等待主管的时间来自工单记录，还是受访者估计？','本期调研报告能从发现追到样本，已注明结论限制。'],
  contract: ['拿一条例外和业务方核对承诺边界，分清估算与约定。','试点支持是否包含夜间故障处理？','方案范围、费用假设与对方回复分开记录，签署另行确认。'],
  conclusion: ['逐项对照交付约定、成果版本、核对依据和未决项。','哪些内容已交接，哪些还在等客户回复？','能分开说明内部核对、对方回复和本人收尾决定。'],
  handover: ['请接手人用现有材料走一遍，记下仍需口头解释的地方。','遇到系统异常，接手人能找到处理办法吗？','版本、限制和接手责任明确，备好材料与验收分别核实。']
}

export function fieldCoach(stage, action, endpoint) {
  const business = ['调研成果','合同与方案'].includes(endpoint)
  const scope = business ? '本期只围绕'+endpoint+'核实条件，不安排范围外工作。' : ''
  const lesson = business && ['编写与集成','验证与解除阻塞','生产部署'].includes(stage)
    ? lessons[endpoint==='调研成果'?'调查与范围':'contract'] : lessons[stage]
  const [how,example,done] = lessons[action.id] || lesson
  const focus=action.id==='choose'?'先列出已有对象让我选，不能按时间代选。':action.id==='handover'?'先核实本期约定如何交回，不自行安排上线。':''
  const answer=action.id==='decision'
    ?'还不知道对方是否回复时，先用问题卡让我选「有回复」「没有回复」「暂不清楚」，我也可以直接填原话。收到回复不代表批准。'
    :'允许点选或自填。'
  return {how,example,done,request:'带我做「'+action.label+'」。'+scope+focus+'已有信息直接复用。用一两句说清依据和下一步，一次只问一个问题。'+answer+'我说暂不清楚时，只给一种核实办法就停。'}
}

// Interpret only the narrow observations for which we can explain the
// inference. No classification here grants permission to commit a record.
export function unresolvedAnswer(input){
  const text=String(input||'').trim().replace(/[。！!？?]+$/u,'').trim()
  return /^(?:我(?:也|还)?|目前|现在)?(?:暂时?|还)?(?:不清楚|不知道|不确定|无法核实|没有核实|没核实|尚未核实)(?:[^，。；、！？,;!?\n]{0,22}(?:回没回|有没有回|是否回复|是否回|有无回复|是否同意|是否批准|是否确认)(?:复|信|邮件|消息|了|过){0,3})?$/u.test(text)
}

const minute=/第?\s*(\d{1,5})\s*分钟/g
const contrast='请找同班次、同类但没有这项冲突的一单，对照查找时间和等待时间。'
// Suggestions and assumed causes are not observations. Consider this only
// for a short, unspecific pain + solution pitch, never a detailed account.
function firstExample(text){
  if(text.length>120||/[0-9]|(?:第|近|那|这|有|每)[一二三四五六七八九十几个]*[次单笔]|分钟|小时|记录|日志|回放|实测|纪要|已确认|安排|登记|保存|拟稿/u.test(text))return
  if(!/(慢|麻烦|容易错|经常错|效率低|老出错|容易漏|反复查|来回问|太久)/u.test(text))return
  if(!/(?:希望|想|计划|建议|准备|要不要|能不能|需要|要求).{0,15}(?:助手|智能体|知识库|系统|机器人|自动化|自动回复|自动处理|AI)/iu.test(text))return
  return {kind:'one_case',reason:'已有改进建议，还缺一次具体经过。先找出最费力的步骤，才能判断只改流程是否够用。',question:'能请经手人还原最近一笔业务中最费力的那一步吗？'}
}

// Typed replies and the Host question tool must follow the same decision.
// An owner follows up. Only an explicit, independent record can establish
// decision authority. Ignore a former follow-up date after a permission reply.
export function decisionReply(guide,decision,action){
  if(!guide||!needsPermissionReview(decision)||!['unknown','no_reply','has_reply'].includes(guide.kind))return guide
  if(['已确认','已批准'].includes(decision.status)&&action==='prepare'){
    if(guide.kind==='has_reply')return {...guide,question:'这次回复说明样本已送达，还是只说明了使用条件？'}
    return {...guide,reason:'许可已有回复，样本是否收到仍需另行核实。',check:'先查样本接收记录。没有新依据就按原约定等待，不提前催办。'}
  }
  if(decision.status!=='待确认')return guide
  const owner=decision.owner?.trim().replace(/\s+/g,' ').slice(0,55)
  const who=owner&&!/待定|待确认|未知|未指定|未明确/.test(owner)?owner:'经手人'
  if(guide.kind==='unknown')return {...guide,check:'先找'+who+'核对最近一次关于资料使用范围的原话。'}
  if(guide.kind==='has_reply')return {...guide,question:'哪句原话说明了允许使用的资料、用途、环境和排除项？'}
  const when=decision.follow_up_on?'按已登记的 '+decision.follow_up_on+' 复查。':'未约定日期就保留待定。'
  return {...guide,check:when+'只给一句可供'+who+'核实用途和边界的短消息，本人决定是否发送。'}
}

export function fieldReasoning(input){
  if(typeof input!=='string'||!input.trim()||input.length>1600)return
  const text=input.trim()
  if(unresolvedAnswer(text))return {kind:'unknown',stop:true,reason:'尚未核实，不能当成否定、未回复或取得许可。',check:/回|信/.test(text)?'先查对方关于这件事的最近一条原话。':'先请经手人回放这一步的原始记录。'}
  if(/^(?:(?:对方|客户|他|她))?(?:还|暂时)?(?:没收到回复|没(?:有)?回(?:复|信)?|未回复|未答复)[。！!]?$/u.test(text))
    return {kind:'no_reply',stop:true,reason:'本人说明尚未回复。不能推断对方拒绝或同意。',check:'按原约定的时间复查。需要时只拟跟进草稿，不代发。'}
  if(/^(?:(?:对方|客户|他|她))?(?:已|已经)?(?:有回复|有回信|收到回复|回复了|回信了|有答复)[。！!]?$/u.test(text))
    return {kind:'has_reply',reason:'收到回复只能说明对方有回信，不能据此推定批准。',question:'能给我看与这件事有关的那句原话吗？'}
  if(/^(?:客户说|用户说|感觉|听说|有点|操作|查询|查得|速度|处理起来|处理|流程|系统|响应)*[\s，,]*(?:很|挺|比较|太|有点|特别|非常|好)?慢(?:的|了)?[。！!]?$/u.test(text))
    return {kind:'one_case',reason:'只知道有人觉得慢，还看不出哪个环节耗时。',question:'能请经手人重走最近一笔业务，指出哪一步等得最久吗？'}
  const first=firstExample(text)
  if(first)return first
  if(/(?:没有冲突|无冲突|不冲突|(?<!不)一致|没有分歧|无分歧)(?:时|的|那单|仍然|仍|也|照样|还是|同样|很|一样){1,6}(?:慢|要等|花了)/u.test(text))
    return {kind:'counterexample',reason:'没有冲突也慢，单靠冲突解释不了等待。',check:'回放这笔对照记录，先看检索和排队各花了多久。'}
  if(/^(?:有)?冲突(?:时|的|那单|也|一样|很|还是|同样){1,5}慢[。！!]?$/u.test(text))
    return {kind:'support',reason:'冲突和等待同时出现，还排除不了排队等其他解释。',check:contrast}
  if(/^(?:还|尚)?(?:没有|没|缺|无)对照(?:单|样本|记录)?[。！!]?$/u.test(text))
    return {kind:'missing_comparison',stop:true,reason:'暂时只有单个案例，先保留假设。',check:contrast}
  if(/^(?:两(?:个)?人|双方|两个来源)(?:的)?(?:说法|时间|记录)(?:有出入|不同|不一样|不一致)[。！!]?$/u.test(text))
    return {kind:'source_conflict',reason:'暂时不能取舍。保留双方的原话和来源。',question:'谁能回放原记录，核实双方用的是同一起点吗？'}
  if(/^(?:总共|合计|一共|全程|总耗时|耗时|用时|用了)?\s*\d{1,5}\s*分钟[。！!]?$/u.test(text))
    return {kind:'duration',reason:'总耗时还不能区分处理和等待。',question:'这段时间从哪个动作开始，到哪个动作结束？'}
  const marks=Array.from(text.matchAll(minute))
  if(marks.length===2&&!/[.．负\-]\d+\s*分钟/.test(text)){
    const [first,second]=marks
    const a=Number(first[1]),b=Number(second[1])
    const before=text.slice(0,first.index),between=text.slice(first.index+first[0].length,second.index),after=text.slice(second.index+second[0].length)
    if(a!==b&&/(?:说|反映|估计|称|记录|显示)/.test(before)&&/(?:说|反映|估计|称|记录|显示)/.test(between))
      return {kind:'source_conflict',reason:'两个来源分别给出 '+a+' 分钟和 '+b+' 分钟。保留两处原话，暂不取舍。',question:'两边是从同一个事件开始计时的吗？'}
    if(!/(?:找到|查到|检索到|定位到|拿到|查完)/.test(between)||/(?:没|未|无法|尚未)(?:能)?(?:找到|查到|检索到|定位到|拿到|查完)/.test(between))return
    const isSpan=/(?:等|耗|用)了?\s*$/.test(between)&&!second[0].includes('第')
    const points=first[0].includes('第')&&second[0].includes('第')
    const brief=!before.trim()&&/^(?:查到|找到|定位到)(?:了)?[，,、；。]$/.test(between.trim())
    if(!isSpan&&!((points||brief)&&/(?:回复|答复|处理完|办完|完成|结束|回信)/.test(after)))return
    const elapsed=isSpan?b:b-a
    if(elapsed<0)return {kind:'sequence_conflict',reason:'结束时间早于查到的时间。',question:'两条记录对应同一笔业务、同一个计时起点吗？'}
    if(!points&&!isSpan)return {kind:'timeline',elapsed_minutes:elapsed,reason:'若两个时间都从同一时点开始，找到后还有 '+elapsed+' 分钟。原因仍待核实。',question:'这两个时间都从同一时点开始吗？'}
    const conflict=/(?:冲突|不一致|矛盾|分歧)/.test(text)&&!/(?:不冲突|无冲突|没有冲突)/.test(text)
    return {kind:'timeline',elapsed_minutes:elapsed,reason:'找到之后还有 '+elapsed+' 分钟，时间差本身不能证明等待的原因。',check:conflict?contrast:'请回放这段时间里发生的动作，再找同班次同类的一笔业务对照处理和等待时间。'}
  }
  if(marks.length===1&&/第\s*\d+\s*分钟(?:就|才|已经|已)?(?:找到|查到|定位到)/.test(text))
    return {kind:'found',reason:'已经有找到内容的时间点。先分清查找之后发生了什么。',question:'找到以后，下一步在等什么？'}
}
