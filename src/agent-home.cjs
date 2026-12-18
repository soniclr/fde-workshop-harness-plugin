const React=require('react')
const {composingKey}=require('./composer-suggestions.cjs')
const {useEffect,useRef,useState}=React,h=React.createElement
const button={font:'inherit',border:'1px solid #d1d7e1',borderRadius:6,padding:'7px 10px',background:'#fff',color:'#31405b',cursor:'pointer'}
const closedStatus=new Set(['本期完成','已结束','暂停'])
const methodStyles=`
[data-agent-home-chat]{display:flex;flex:1;min-width:0;min-height:0;container:agent-chat / inline-size}
[data-agent-home-chat] .ah-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;position:relative;flex:none;box-sizing:border-box;padding:12px 22px;border-bottom:1px solid #e5eaf1;background:#fff;color:#36445d;font:13px/1.55 "PingFang SC",system-ui,sans-serif}
.ah-toolbar [data-agent-tools]{display:contents}
.ah-toolbar .ah-focus{flex:1 1 210px;min-width:0;margin-right:8px}
.ah-toolbar .ah-focus b{display:block;color:#162c2c;font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ah-toolbar .ah-focus span{color:#566b69;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.ah-toolbar [data-agent-tools] button,.ah-toolbar [data-new-conversation]{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;cursor:pointer;font:inherit;font-size:12px;color:#44597a;background:transparent;border:0;border-radius:6px;padding:7px 9px;white-space:nowrap}
.ah-toolbar [data-agent-tools] button:enabled:hover,.ah-toolbar [data-new-conversation]:enabled:hover,.ah-toolbar [data-agent-tools] button[aria-expanded=true]{background:#edf3fc;color:#194a9c}
.ah-toolbar [data-agent-tools] button[data-coach-start]{background:#08695b;color:#fff;padding-inline:17px}
.ah-toolbar [data-agent-tools] button[data-coach-start]:enabled:hover{background:#07554a;color:white}
.ah-toolbar [data-agent-tools] button:disabled{opacity:.55;cursor:wait}
.ah-toolbar [data-agent-tools] button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
.ah-toolbar [data-agent-tools] button small{font:inherit;color:#98521b}
.ah-toolbar [data-agent-drawer]{order:1;flex:0 0 100%;min-width:0;max-height:28vh;overflow:auto;border-top:1px solid #edf0f6;margin-top:6px;padding-top:6px;font-size:12px;line-height:1.7;overflow-wrap:anywhere}
.ah-toolbar [data-agent-drawer] p{margin:4px 0}
.ah-toolbar [data-agent-drawer] b{color:#324866;font-weight:600;margin-right:10px}
.ah-toolbar [data-agent-drawer] button{color:#2659a4}
.ah-toolbar [data-agent-practices],.ah-toolbar .ah-capture{display:flex;align-items:center;flex-wrap:wrap;gap:4px}
.ah-toolbar [data-agent-practices] strong,.ah-toolbar .ah-capture strong{font-weight:500;color:#657790;min-width:5em}
.ah-toolbar [data-method-practice][data-pending=true]:after{content:'待核对';font-size:11px;color:#98521b}
[data-agent-home-chat] .ah-toolbar [data-method-options]{display:grid;gap:1px;border-bottom:1px solid #e6ebf2;padding-bottom:6px;margin-bottom:6px}
.ah-toolbar [data-method-options]>button{justify-content:space-between;width:100%;text-align:left;font-size:13px;color:#213953;padding:7px 6px;white-space:normal;overflow-wrap:anywhere}
.ah-toolbar [data-method-options] [data-agent-drawer]{order:0;margin:0;padding:8px;background:#f7f9fc;border:none;max-height:none;line-height:1.6}
.ah-toolbar [data-method-options]>button[aria-expanded]:after{content:'›';color:#7890ae}
.ah-toolbar [data-method-options]>button[aria-expanded=true]:after{transform:rotate(90deg)}
.ah-toolbar [data-method-options] .ah-capture,.ah-toolbar [data-agent-practices]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}
.ah-toolbar [data-method-options] strong{grid-column:1/-1}
.ah-toolbar [data-method-options] [data-agent-drawer] button{white-space:normal;flex-wrap:wrap;border:1px solid #e4eaf2;background:white}
.ah-toolbar [data-method-options] [data-agent-drawer] button:enabled:hover{background:#edf3fb}
[data-chat-review-link]{display:flex;align-items:center;gap:10px;background:#f4f8f6;padding:7px 12px;border-radius:9px;color:#264e46;min-width:0;font:13px/1.5 "PingFang SC",system-ui,sans-serif}
[data-chat-review-link] strong{color:#596d67;font-size:12px;font-weight:500;flex:none}
[data-chat-review-link] span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
[data-chat-review-link] button{font:inherit;background:transparent;color:#08695b;cursor:pointer;border:0;font-weight:600;padding:5px;flex:none}
[data-chat-review-link] button:hover{text-decoration:underline;text-underline-offset:4px}
[data-chat-review-link] button:focus-visible{outline:2px solid #08695b;outline-offset:1px}
[data-chat-review-link] button:disabled{cursor:wait;opacity:.55}
.ah-toolbar .ah-focus .ah-context{display:flex;align-items:baseline;gap:10px;line-height:1.7}
.ah-toolbar .ah-context em{color:#08695b;font-weight:600;flex:none;font-style:normal}
.ah-toolbar .ah-context span{min-width:0}
.ah-toolbar .ah-focus b{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere}
.ah-toolbar [aria-label="对话辅助选项"]>details>summary{padding:7px 6px!important;font-size:13px!important;color:#36445d}
.ah-toolbar [data-chat-options]>summary:hover{background:#edf3fc;border-radius:6px}
@container agent-chat (max-width:570px){
 [data-agent-home-chat] .ah-toolbar{gap:4px;padding:10px 12px}
 .ah-toolbar .ah-focus{flex-basis:100%;margin:0 0 3px}
 .ah-toolbar [data-new-conversation]{margin-left:auto}
}
@container agent-chat (max-width:540px){
 [data-agent-home-chat] .ah-toolbar{padding:8px;gap:3px}
 .ah-toolbar [data-agent-tools] button,.ah-toolbar [data-new-conversation]{padding:6px}
 .ah-toolbar [data-agent-tools] button[data-coach-start]{padding-inline:10px}
 .ah-toolbar .ah-optional{display:none}
 .ah-toolbar .ah-focus b{white-space:normal;overflow-wrap:anywhere}
}
[data-agent-home-summary]{width:318px;flex:0 0 318px;overflow:auto;background:#f6f8f6;border-left:1px solid #e3e9f1;box-sizing:border-box;padding:20px 20px 28px;font:13px/1.65 "PingFang SC",system-ui,sans-serif;color:#35455d}
[data-agent-home-summary] h2{font-size:15px;margin:0;color:#1e314f}
[data-agent-home-summary] h3{font-size:12px;font-weight:500;color:#62738a;margin:0 0 7px}
[data-agent-home-summary] p{margin:6px 0;overflow-wrap:anywhere}
[data-agent-home-summary] button:focus-visible,[data-agent-home-summary] summary:focus-visible{outline:2px solid #2563eb;outline-offset:3px}
[data-agent-home-summary] details{border-top:1px solid #e2e7ef;padding-top:12px;margin-top:12px}
[data-agent-home-summary] summary{cursor:pointer;color:#506584;font-size:12px}
[data-agent-home-summary] .ah-focus-section{padding:16px 0;border-bottom:1px solid #e2e7ef}
[data-agent-home-summary] .ah-current{font-size:14px;line-height:1.65;color:#23354d;font-weight:500}
[data-agent-home-summary] .ah-next-button{width:100%;background:#08695b;color:#fff;border-color:#245bc4;margin-top:10px}
[data-agent-home-summary] .ah-link{border:0;background:transparent;padding:4px 0;color:#275797;font:inherit;font-size:12px;text-align:left;cursor:pointer}
[data-agent-home-summary] .ah-link:enabled:hover{text-decoration:underline}
[data-agent-home-summary] .ah-project-row{display:block;overflow-wrap:anywhere;width:100%;text-align:left;font:inherit;padding:10px 0;border:0;border-bottom:1px solid #e5eaf1;background:transparent;color:#303f58;cursor:pointer}
[data-agent-home-summary] .ah-project-row span{display:block;font-size:12px;color:#65738a;margin-top:3px}
[data-agent-home-summary] .ah-queue{display:flex;flex-direction:column;gap:2px;margin:8px 0 0}
[data-agent-home-summary] .ah-muted{font-size:12px;color:#67788e}
[data-agent-home-summary] button:disabled{opacity:.55;cursor:wait}
[data-agent-home-summary][hidden]{display:none}
@container (max-width:940px){
 [data-agent-home-summary][data-expanded=true]{display:block;position:absolute;right:0;top:0;bottom:0;width:min(350px,100%);z-index:20;box-shadow:-8px 0 30px #222d4020}
}
[data-agent-home-summary] .ah-brief{overflow-wrap:anywhere}
[data-agent-home-summary] .ah-brief h3{margin:0 0 4px;font-size:12px;font-weight:500;color:#60718a}
[data-agent-home-summary] .ah-brief p{margin:0}
[data-agent-home-summary] .ah-brief [data-agent-current]{margin:18px 0;color:#273b54}
[data-agent-home-summary] .ah-brief [data-agent-next]{background:#ecf3ff;border-radius:9px;padding:13px 14px;color:#384d69}
[data-agent-home-summary] .ah-brief [data-agent-next] h3{color:#285699;font-weight:600}
[data-agent-home-summary] .ah-brief [data-agent-next] h4{margin:0 0 6px;text-wrap:balance;font-size:15px;font-weight:600;color:#162f52;line-height:1.5}
[data-agent-home-summary] .ah-brief [data-agent-next]>button{font-size:13px;color:#1654ab;font-weight:500;margin:8px 0 0;padding:0}
[data-agent-home-summary] .ah-brief [data-agent-next]>button:after{content:' →'}
[data-agent-home-summary] .ah-brief [data-brief-wait]{margin-top:16px}
[data-agent-home-summary] .ah-brief-queues{padding:0 0 4px}
[data-agent-home-summary] .ah-brief-queues button{display:flex;align-items:baseline;width:100%;gap:6px;color:#364c67;padding:6px 0;font-size:13px}
[data-agent-home-summary] .ah-brief-queues span{margin-left:auto;font-size:12px;color:#08695b}
[data-agent-home-summary] .ah-brief-queues button:after{content:'›';color:#6c82a0}
[data-agent-home-summary] .ah-brief details,[data-agent-home-summary] .ah-brief~details{margin:0;padding:10px 0;border-top:1px solid #e1e7f1}
[data-agent-home-summary] .ah-brief summary,[data-agent-home-summary] .ah-brief~details summary{font-size:13px;color:#465c78}
[data-agent-home-summary] .ah-brief details[open]>summary{margin-bottom:10px;color:#1e3654;font-weight:600}
[data-agent-home-summary] .ah-brief details p+p{margin-top:6px}
[data-agent-home-summary] .ah-brief dl{margin:0 0 8px}
[data-agent-home-summary] .ah-brief dt{margin-top:10px;color:#64758c;font-size:12px}
[data-agent-home-summary] .ah-brief dd{margin:0}
[data-agent-home-summary] .ah-brief ul{margin:4px 0;padding-left:17px}
[data-agent-home-summary] .ah-brief li+li{margin-top:6px}
[data-agent-home-summary] .ah-brief>details:first-of-type{margin-top:18px}
[data-agent-home-summary] .ah-story button{display:block;width:100%;color:#315c9c}
[data-agent-home-summary] .ah-story .ah-ask{display:flex;gap:8px;align-items:baseline;line-height:1.65;color:#324965;padding:3px 0}
[data-agent-home-summary] .ah-story .ah-ask:enabled:hover{color:#175fc4;background:#ebf1fa}
[data-agent-home-summary] .ah-story .ah-ask:after{content:'↗';margin-left:auto;color:#5878a7}
[data-agent-home-summary] .ah-story .ah-ask span{color:#536781;min-width:0;overflow-wrap:anywhere}
[data-agent-home-summary] .ah-story b{flex:none;font-weight:500}
[data-agent-home-summary] .ah-story [aria-current=step] b{color:#1d58b8;font-weight:700}
[data-agent-home-summary] .ah-story [aria-current=step] b:before{content:'› ';color:#1d58b8}
[data-agent-home-summary] .ah-method-stage{display:flex;align-items:baseline;justify-content:space-between;gap:0 6px;flex-wrap:wrap;margin-bottom:6px}
[data-agent-home-summary] .ah-method-stage h3{margin:0}
[data-agent-home-summary] .ah-method-stage strong{color:#24529a;font-size:13px;font-weight:600}
[data-agent-home-summary] .ah-method-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:10px}
[data-agent-home-summary] .ah-method-actions button{font:inherit;line-height:1.5;white-space:normal;overflow-wrap:anywhere;min-width:0;padding:7px 6px;border-radius:6px;border:1px solid #cad5e5;color:#284774;background:#fff;cursor:pointer}
[data-agent-home-summary] .ah-method-actions button:enabled:hover{border-color:#7898c7;background:#f0f6ff}
[data-agent-home-summary] .ah-method-actions button:first-child:nth-last-child(odd){grid-column:1/-1}
[data-agent-home-summary] .ah-method-actions button.ah-recommended{color:#fff;background:#08695b;border-color:#245bc4}
[data-agent-home-summary] .ah-method-actions button.ah-recommended:enabled:hover{color:#fff;background:#184ca6;border-color:#184ca6}
[data-agent-home-summary] .ah-queue{flex-flow:row wrap;gap:2px 16px;border-bottom:1px solid #e2e7ef;padding-bottom:10px}
[data-agent-home-summary] .ah-priority{display:block;width:100%;padding:7px 0;border:none;text-align:left;font:inherit;color:#304461;background:transparent;cursor:pointer}
[data-agent-home-summary] .ah-priority small{float:right;margin-left:6px;color:#677991;font-size:11px}
[data-agent-home-summary] .ah-priority strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#24529a}
[data-agent-home-summary] .ah-priority:enabled:hover strong{text-decoration:underline}
[data-agent-home-summary] .ah-priority span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
`
// Keep the native chat mounted while users inspect a lesson, choose a method
// or open the brief. Only the current question and its next action are primary.
function ConversationTools({guide,disabled,onChoose,reviews,onReview,organize,summary,resume}){
 const [drawer,setDrawer]=useState(''),[notice,setNotice]=useState('')
 const {focus,coach}=guide||{}
 const root=useRef(null)
 const close=()=>{setDrawer('');setNotice('')}
 const dismiss=()=>{close();root.current?.closest('[data-chat-options]')?.removeAttribute('open')}
 const toggle=name=>{setNotice('');setDrawer(drawer===name?'':name)}
 const choose=request=>{dismiss();onChoose(request)}
 const quick=event=>{
  const chat=event.currentTarget.closest('[data-agent-home-chat]')
  const owner=chat.querySelector('[data-fde-composer-boundary]')
  close()
  if(owner?.closest('[hidden]'))return setNotice('请先返回对话，再把本次材料贴进输入框。')
  const inserted=owner&&!owner.dispatchEvent(new Event('fde-quick-intake',{cancelable:true}))
  if(inserted)return dismiss()
  setNotice('未修改输入框。请在对话中输入「帮我整理本次变化和跟进」，附上原始记录后发送。')
 }
 const examples=drawer==='lesson',methods=drawer==='methods'
 return h('div',{ref:root,'data-agent-tools':true,'data-method-options':true},
  summary,resume,
  coach?h('button',{type:'button','aria-expanded':examples,onClick:()=>toggle('lesson')},examples?'收起示例':'怎么判断'):null,
  examples&&coach?h('div',{'data-agent-drawer':'lesson'},
   h('p',null,h('b',null,'为什么'),focus.why||guide.reason),
   h('p',null,h('b',null,'试着做'),coach.how),
   h('p',null,h('b',null,'举个例子'),coach.example),
   h('p',null,h('b',null,'判断标准'),coach.done),
   h('p',null,h('b',null,'接下来'),focus.after)):null,
  guide?.practices?.length?h('button',{type:'button','data-methods-toggle':true,'aria-expanded':methods,onClick:()=>toggle('methods'),
   title:guide.read_only?'按方法回顾本期记录':'快速整理、整理到项目和四种工作方法'},guide.read_only?'只读回顾':'工作方法'):null,
  guide?.practices?.length?h('div',{'data-agent-drawer':'methods',hidden:!methods},
   coach?h('div',{className:'ah-capture'},h('strong',null,'整理材料'),
    h('button',{type:'button','data-coach-intake':true,title:'先在输入框加上整理要求，粘贴新材料后自行发送',disabled,onClick:quick},'快速整理'),
    organize?h('button',{type:'button','data-agent-sync-discussion':true,disabled,
      title:'让助手对照项目记录，只把本次对话中新增的事实整理成待核对的修改。不会发送输入框草稿。',
      onClick:()=>choose('整理本次对话到项目')},'整理到项目'):null):null,
   h(PracticeBar,{guide,disabled,onChoose:choose,reviews,onReview:review=>{dismiss();onReview(review)}})):null,
  notice?h('div',{'data-agent-drawer':'notice',role:'status'},notice,h('button',{type:'button',onClick:close},'知道了')):null)
}
function PracticeBar({guide,disabled,onChoose,reviews=[],onReview}){
 const heading=guide.read_only?'只读回顾':'工作方法'
 return h('div',{role:'group','aria-label':heading,'data-agent-practices':true},
  h('strong',{className:guide.read_only?'ah-readonly':undefined},guide.read_only?'只读回顾':'专项工作'),
  guide.practices.map(action=>{
   const recommended=action.id===guide.actions[0].id
   const matches=guide.read_only?[]:reviews.filter(row=>row.practice_types?.includes(action.id)&&row.can_resume)
   const pending=matches[0]
   const label=action.label
   return h('button',{key:action.id,type:'button','data-method-practice':action.id,
    className:recommended?'ah-recommended':undefined,disabled,'data-pending':!!pending,onClick:()=>pending?onReview(matches.length===1?pending:null):onChoose(action.request),
    'aria-label':pending?label+' · 待核对':guide.read_only?'只读回顾 · '+label:label,title:matches.length>1?'选择要核对的修改':pending?'回原对话核对 · '+pending.title:(guide.read_only?'只读回顾 · ':recommended?'建议先做 · ':'在对话中开始 · ')+label},
    label)
  }))
}
function selectedCase(journey,scope,mode){
 if(!journey)return null
 let id
 try{id=JSON.parse(localStorage.getItem('fde-workshop-v4:'+mode+':case:'+scope+':'+journey.period))}catch{}
 return journey.cases.find(item=>item.id===id)
}
function Journey({journey,scope,mode,locked,onOpen,onAsk,disabled,portfolioFocus}){
 const route=(!portfolioFocus&&selectedCase(journey,scope,mode))||journey.overview
 return h('section',{className:'ah-story','aria-label':'业务问题与依据'},
  h('button',{type:'button',className:'ah-link',disabled:locked,onClick:onOpen},route.id?'所选问题 · 查看依据 →':'本期记录 · 按业务问题查看 →'),
  route.id?h('p',{title:route.title},route.title,' ',route.scene):null,
  journey.steps.map(({key,label,request,case_request})=>{
   const section=route.sections.find(row=>row.key===key),first=section.refs[0]
   const text=first&&section.label===first.status?first.status+' · '+first.title:section.label
   return h('button',{key,type:'button',disabled,className:'ah-link ah-ask',title:'和助手核对'+label+' · '+text,
    'data-agent-step':key,'aria-label':'和助手核对'+label+' · '+text,'aria-current':!route.id&&journey.active===key?'step':undefined,
    onClick:()=>onAsk(route.id?case_request:request,route.id)},
    h('b',null,label),h('span',null,text))
  }))
}
function MethodGuide({guide,basis,disabled,onChoose,children}){
 const [explore,setExplore]=useState('')
 const path=guide.paths?.find(item=>item.stage===(explore||guide.focus?.stage||guide.stage))||guide.paths?.[0]
 const actions=guide.actions.filter(action=>!guide.practices?.some(topic=>topic.id===action.id)).slice(0,3)
 return h('details',{'aria-label':'FDE 工作方法','data-agent-method':true},
  h('summary',null,path?'按阶段探索与其他做法':guide.read_only?'只读回顾':'其他做法'),
  h('div',{className:'ah-method-stage'},
   h('h3',null,guide.inferred?'建议切入 ':'当前阶段 ',h('strong',null,guide.inferred?guide.focus?.stage||guide.stage:guide.stage),guide.read_only?' · 只读':null),
   !guide.read_only&&guide.check_stage?h('button',{type:'button','data-method-check-stage':true,className:'ah-link',disabled,onClick:()=>onChoose(guide.check_stage)},'和助手核对阶段 ↗'):null),
  basis?h('p',{className:'ah-muted'},'阶段依据 · '+basis):null,
  guide.focus?.differs?h('p',null,'建议先看 · ',h('strong',null,guide.focus.stage)):null,
  guide.focus?.after?h('p',null,guide.focus.after):null,
  children,
  actions.length?h('div',{className:'ah-method-actions'},actions.map(action=>
   h('button',{key:action.id,type:'button','data-method-action':action.id,className:action===guide.actions[0]?'ah-recommended':undefined,disabled,onClick:()=>onChoose(action.request)},action.label))):null,
  path?h(React.Fragment,null,
   h('select',{'aria-label':'选择思考阶段',disabled,value:path.stage,onChange:e=>setExplore(e.target.value),style:{...button,width:'100%',marginBlock:12,boxSizing:'border-box'}},
    guide.paths.map(item=>h('option',{key:item.stage,value:item.stage},item.stage))),
   h('p',null,path.question),
   path.coach?h('p',null,path.coach.how,' 例如，',path.coach.example):null,
   h('button',{type:'button','data-method-path':path.stage,style:{...button,marginBlock:8},disabled,onClick:event=>{event.currentTarget.closest('details').open=false;onChoose(path.request)}},path.label+' ↗'),
   h('p',{className:'ah-muted'},'选择只影响这次提问，不会更改项目阶段。')
  ):null)
}

function BriefText({text}){
 const [open,setOpen]=useState(false)
 const chars=Array.from(text)
 if(chars.length<=96)return h('p',null,text)
 return h('p',null,open?text:chars.slice(0,90).join('')+'… ',
  h('button',{type:'button',className:'ah-link','aria-expanded':open,onClick:()=>setOpen(!open)},open?'收起':'展开全文'))
}

function ProjectBrief({project,guide,current,latest,closed,paused,locked,disabled,onChoose,onNext,onQueue,queues,children}){
 const {context={},engagement_summary:summary={}}=project
 const goal=summary.goal||context.engagement_goal||context.goal
 const endpoint=summary.endpoint||context.delivery_endpoint
 const brief=guide?.brief,waiting=brief?.waiting
 const question=brief?.question||guide?.lead?.question||guide?.question||summary.next_step||context.next_milestone
 const detail=closed?current:brief?.detail||guide?.reason||current
 const risks=(summary.risks||[]).filter(r=>r.severity!=='unknown')
 const facts=[
  ['本期交付',endpoint&&endpoint!=='待明确'?endpoint:'还没约定要交付什么。'],
  ['完成条件',summary.success_criteria||context.success_criteria||'还没约定怎样才算完成。'],
  ['当前进展',!closed&&!risks.some(r=>r.summary===current)&&current],
  ['最近变化',latest!==current&&latest]
 ].filter(([,value])=>value)
 const follow=!closed&&guide?.follow_up
 const next=onNext?h('button',{type:'button',className:'ah-link',disabled,onClick:onNext},closed?'查询留存事项':'请助手接着办'):null
 return h('div',{className:'ah-brief'},
  h('section',{'data-agent-current':true},h('h3',null,'本期目标'),
   h(BriefText,{text:goal||(endpoint&&endpoint!=='待明确'?'本期交付为「'+endpoint+'」，具体目标尚未约定。':'还没确定这期要解决的客户问题。')})),
  h('section',{'data-agent-next':true},
   h('h3',null,closed?paused?'项目暂停中':'本期已收尾':'下一步'),
   question?h('h4',null,question):null,
   detail&&detail!==question?h(BriefText,{text:detail}):null,
   follow?h('button',{className:'ah-link',type:'button','data-agent-follow':true,disabled,onClick:()=>onChoose(follow)},'起草跟进消息'):next),
  waiting?h('section',{'data-brief-wait':true},
   h('h3',null,waiting.resume_at?'已暂缓':'另外在等'),h(BriefText,{text:waiting.title}),
   h('p',{className:'ah-muted'},waiting.resume_at?'提醒暂缓至 '+waiting.resume_at:
    [waiting.owner?'由'+waiting.owner+'跟进':'跟进人待明确',waiting.follow_up_on&&'约定 '+waiting.follow_up_on+' 跟进',waiting.status==='等待实现'&&'等待实现'].filter(Boolean).join(' · '))):null,
  queues?h('details',{'data-brief-queues':true},h('summary',null,'待办与草稿'),queues):null,
  h('details',{'data-agent-agreement':true},
   h('summary',null,'本期约定与进展'),
   h('dl',null,facts.map(([label,value])=>h(React.Fragment,{key:label},h('dt',null,label),h('dd',null,value)))),
   h('section',{'data-agent-attention':true},
    risks.length?h(React.Fragment,null,h('h3',null,'风险与等待'),h('ul',null,risks.map((r,i)=>{
     const task=r.kind==='task'&&project.tasks?.find(t=>t.id===r.record_id)
     const schedule=task?.follow_up_on?'下次跟进 · '+task.follow_up_on:task?.due?'约定时间 · '+task.due:''
     return h('li',{key:r.id||i},r.summary||r.title,r.owner?'（'+r.owner+'跟进）':'',schedule?h('p',{className:'ah-muted'},schedule):null)
    }))):null),
   onQueue?h('button',{type:'button',disabled:locked,className:'ah-link',onClick:()=>onQueue(project.id,'matters')},'本项目完整事项 →'):null),
  children?h('details',{'data-brief-evidence':true},h('summary',null,'业务问题与依据'),children):null,
  guide?h(MethodGuide,{guide,basis:context.stage_basis,disabled,onChoose},follow?next:null):null)
}

function MethodFocus({rows,disabled,onSelect}){
 return h('div',{'data-method-focus':true},rows.map(item=>{
  const detail=(item.focus?.differs?item.stage+' · 建议先看 ':item.inferred?'建议切入 · ':'')+(item.focus?.stage||item.stage)+' · '+(item.focus?.title||item.question||item.reason)
  return h('button',{key:item.project_id,className:'ah-priority',type:'button',disabled,
   'data-priority-project':item.project_id,title:item.name+' · '+detail,onClick:()=>onSelect(item.project_id)},
   h('small',null,item.priority),h('strong',null,item.name),h('span',null,detail))
 }))
}
// Two in-process requests may straddle a save or an archive operation.
function sameRevisions(portfolio,queue,scope,mode){
 if(queue.mode&&queue.mode!==mode)return false
 if(!queue.projects)return true
 const revisions=rows=>rows.filter(row=>!scope||row.id===scope).map(row=>row.id+':'+row.revision).sort()
 return JSON.stringify(revisions(portfolio.projects))===JSON.stringify(revisions(queue.projects))
}
function AgentHome({active=true,mode,context,request,onPortfolio,onProjectChange,onOperations,onAddProject,onQueue,onAssist,locked=false,methodBusy=false,roleCanOrganize=false,refreshToken=0,renderChat,children}){
 const [facts,setFacts]=useState({}),[attempt,setAttempt]=useState(0),[expanded,setExpanded]=useState(false),[allProjects,setAllProjects]=useState(false),[selectionError,setSelectionError]=useState('')
 const requestRef=useRef(request),onPortfolioRef=useRef(onPortfolio);requestRef.current=request;onPortfolioRef.current=onPortfolio
 const projectIds=(context?.projects||[]).map(p=>p.id).join(':'),scope=context?.scope==='project'?context.project_id:''
 // A prompt belongs to the project and facts that produced it. Hide old prompts
 // immediately on a scope change, even when both projects have the same revision.
 const query=React.useMemo(()=>({active,scope}),[active,mode,scope,projectIds,context?.revision,refreshToken,attempt])
 const {portfolio,error,queue,queueError}=facts.query===query?facts:{},loading=!portfolio&&!error
 useEffect(()=>{
  if(!query.active)return
  let live=true
  async function read(retry=true){
   const [overview,matters]=await Promise.allSettled([requestRef.current('/api/portfolio'),
    requestRef.current('/api/matters'+(query.scope?'?project_id='+encodeURIComponent(query.scope):''))])
   if(!live)return
   if(overview.status==='rejected')return setFacts({query,error:overview.reason.message})
   const portfolio=overview.value,queue=matters.value
   if(queue&&!sameRevisions(portfolio,queue,query.scope,mode)){
    if(retry)return read(false)
    return setFacts({query,error:'项目正在更新，请重新读取后继续。'})
   }
   setFacts({query,portfolio,queue,queueError:matters.reason?.message})
   onPortfolioRef.current?.(portfolio)
  }
  read()
  return()=>{live=false}
 },[query])
 const projects=portfolio?.projects||[],insights=portfolio?.portfolio_insights||{},selected=projects.find(p=>p.id===scope),summary=selected?.engagement_summary
 const visibleRisks=(insights.risks||[]).filter(r=>r.severity!=='unknown').sort((a,b)=>(a.severity==='risk'?0:1)-(b.severity==='risk'?0:1)).slice(0,2)
 const shown=allProjects?projects:projects.slice(0,6)
 const status=summary?.status||selected?.context?.engagement_status,closed=closedStatus.has(status),paused=status==='暂停'
 const stale=selected&&((context.mode&&context.mode!==mode)||selected.revision<context.revision)
 const current=summary?.current||selected?.progress_summary?.current||'尚未登记明确的本期结果'
 const focus=scope?[]:(portfolio?.method_focus||[]).slice(0,3)
 const lastKey='fde-workshop:last-project:'+mode
 useEffect(()=>{if(active&&selected&&!stale)try{localStorage.setItem(lastKey,scope)}catch{}},[active,selected,stale,lastKey,scope])
 let last
 if(!scope)try{const id=localStorage.getItem(lastKey);last=projects.find(row=>row.id===id)}catch{}
 const original=selected?.method_guidance
 const selection=context?.portfolio_focus?null:selectedCase(selected?.work_journey,scope,mode)
 const step=selection?.flow?.steps.find(item=>item.key===selection.flow.current)
 // Bind saved focus by immutable ID. Text from the record is display-only.
 const question=selection?.flow?.focused?original?.brief?.question||original?.question:step?.question
 const guidance=original&&step?{...original,
   lead:{...original.lead,question},brief:{question,detail:selection.scene||selection.title},
   coach:original.coach&&{...original.coach,how:step.source,done:step.condition,request:'请只围绕所选版本和明确关联的记录，带我核对「'+step.label+'」。'+step.question+'一次只问一个问题。'},
   follow_up:undefined,focus:{title:selection.title,kind:'professional',record_id:selection.id,stage:original.focus.stage,why:step.source,after:step.condition}}:original
 const guide=onAssist&&!stale&&guidance?.actions?.length&&(!closed||guidance.read_only)?guidance:null
 const toggleLabel=expanded?'收起简报':scope?'项目简报':'全局简报'
 const assistDisabled=locked||!!scope&&methodBusy
 const chooseMethod=prompt=>{
  if(!guide||assistDisabled||!prompt)return
  setExpanded(false)
  const {kind,record_id}=guide.focus||{}
  onAssist(prompt,{method:true,...(record_id&&(prompt===guide.coach?.request||prompt===guide.follow_up)?{kind,record_id}:{})})
 }
 const endpoint=summary?.endpoint||selected?.context?.delivery_endpoint||'尚未明确'
 const askProject=async (id,options)=>{setSelectionError('');try{await onProjectChange(id,undefined,options);setExpanded(false)}catch(error){setSelectionError('项目切换未完成：'+error.message)}}
 const askPriority=id=>askProject(id,{portfolio_focus:true})
 useEffect(()=>{setSelectionError('');setAllProjects(false);setExpanded(false)},[mode,scope])
 const queryNext=()=>guide?.coach?chooseMethod(guide.coach.request):onAssist?.(!scope?'请只读查询当前空间所有项目的实际进展与风险，优先说明最需要我判断的事项及依据。按各自本期交付目标判断，不要求走满开发与部署流程；不修改记录。':closed?'请只读查询当前项目的本期结论、已保存成果、报告核对回执及遗留事项。若项目暂停，说明已登记的恢复条件。不要生成变更候选、修改状态或自动准备下一期。':'请先查询当前项目本期目标、现有成果、未决事项和需要我判断的缺项，只沿当前最有用的原事项接着办理。已有信息直接复用，需要修改时准备候选供我核对；未知事实只问必要问题，不为填齐页面新增事项，不代我确认实际结果或本期完成。')
 const projectBrowser=h('details',{'data-agent-project-browser':true,key:mode+':'+scope},h('summary',null,'项目速览 · '+projects.length),
  shown.length?shown.map(project=>{const s=project.engagement_summary;return h('button',{key:project.id,type:'button',disabled:locked,onClick:()=>askProject(project.id),'aria-label':'与项目对话：'+project.name,'aria-current':project.id===scope?'true':undefined,className:'ah-project-row'},h('strong',null,project.name),h('span',null,s?.current||project.progress_summary?.current||project.context?.next_milestone||'本期目标待核对'))}):h('p',null,'当前空间还没有项目。添加已有项目或从零开始。'),
  projects.length>6?h('button',{type:'button',disabled:locked,onClick:()=>setAllProjects(v=>!v),style:{...button,fontSize:11,marginTop:8}},allProjects?'收起项目列表':'其余项目（'+(projects.length-6)+'）'):null,
  h('button',{type:'button',disabled:locked,onClick:onAddProject,style:{...button,marginTop:12,width:'100%'}},'添加项目'))
 const queues=onQueue?h('div',{'aria-label':'当前范围待处理入口',className:scope?'ah-brief-queues':'ah-queue'},
  h('button',{type:'button',disabled:locked,className:'ah-link',title:scope?'项目中已登记、需要你跟进的工作':undefined,onClick:()=>onQueue(scope,'mine')},
   scope?'项目事项':'待我处理',scope?h('span',null,queue?queue.counts.attention+' 项待我处理':'查看清单'):queue?' · '+queue.counts.attention:null),
  h('button',{type:'button',disabled:locked,className:'ah-link',title:scope?'本项目全部对话中尚未写入项目的修改':undefined,onClick:()=>onQueue(scope,'assistant')},
   scope?'助手草稿':'助手待核对',scope?h('span',null,queue?queue.counts.assistant_reviews+' 份待我核对':'查看草稿'):(queue?' · '+queue.counts.assistant_reviews:'')+'（全部项目）'),
  queueError?h('p',{role:'status',className:'ah-muted'},'数量暂未读到，可打开清单重试。'):null):null
 const summaryToggle=useRef(null),summaryPanel=useRef(null)
 useEffect(()=>{
  if(!expanded||!summaryPanel.current)return
  summaryPanel.current.scrollTop=0
  summaryPanel.current.querySelector('[data-close-summary]')?.focus({preventScroll:true})
 },[expanded])
 const closeSummary=()=>{setExpanded(false);summaryToggle.current?.closest('[data-chat-options]')?.querySelector('summary')?.focus()}
 const pending=scope&&queue?.counts?.assistant_reviews
 // Mirror the project overview. Connecting a folder is not business progress.
 const latest=selected?.activity?.findLast(item=>item.summary&&item.revision>=(summary?.period_start_revision||0)
  &&item.source!=='web-import'&&!['import.confirmed','project.connect','project.rebind'].includes(item.type))?.summary
 const basis=guide?.focus?.record_id&&guide.focus.kind==='professional'?selected?.professionals?.find(row=>row.id===guide.focus.record_id)?.practice:null
 const cue=selection?.scene||[basis?.example,basis?.impact].filter(Boolean).join(' · ')
 const flow=selection?.flow||selected?.work_journey?.overview?.flow
 const currentStep=flow?.steps.find(row=>row.key===flow.current)
 const focusLine=h('div',{className:'ah-focus'},
    h('span',{className:'ah-context'},
     currentStep&&!stale?h('em',null,currentStep.group+' / '+currentStep.label):null,
     h('span',{title:summary?.goal||undefined},scope?'本期目标 · '+(guide?.lead?.goal||summary?.goal||endpoint):'工作总览 · '+projects.length+' 个项目')),
    cue&&!error&&!stale?h('span',{className:'ah-evidence',title:cue},cue):null,
    h('b',{title:guide?.focus?.title},error||stale?'项目概况需要刷新':scope?
      guide?.lead?.question||guide?.question||(closed?'回顾本期成果':'说说客户现场遇到的问题。'):
      focus[0]?.equal_priority?'有几件事同样紧要，先选一家客户':focus.length?'优先跟进 · '+focus[0].name:loading?'正在读取项目…':projects.length?'这次想了解哪个项目？':'告诉我项目名和存放位置，或选择已有文件夹'))
 const lead=active?h('div',{'data-agent-tools':true,'data-agent-coach':guide?.coach?true:undefined,role:'group','aria-label':'本次工作引导'},
   focusLine,
   error||stale?h('button',{type:'button',disabled:loading||locked,onClick:()=>setAttempt(v=>v+1)},'重新读取'):
   guide?.coach?h('button',{type:'button','data-coach-start':true,disabled:assistDisabled,onClick:()=>chooseMethod(guide.coach.request)},'带我做'):
   !scope&&focus.length?h('button',{type:'button','data-coach-start':true,disabled:locked,onClick:()=>focus[0].equal_priority?setExpanded(true):askPriority(focus[0].project_id)},focus[0].equal_priority?'选择项目':'进入项目'):
   !scope&&portfolio&&!projects.length?h('button',{type:'button',disabled:locked,onClick:onAddProject},'添加项目'):null
  ):null
 const options=()=>active?h(ConversationTools,{key:mode+':'+scope+':'+(selected?.revision??''),guide,disabled:assistDisabled,onChoose:chooseMethod,
   reviews:queue?.assistant_reviews?.filter(row=>row.project_id===scope&&row.mode===mode),
   onReview:review=>{setExpanded(false);if(review)onAssist('',{review});else onQueue?.(scope,'assistant')},
   organize:!guide?.read_only&&roleCanOrganize,
   summary:h('button',{ref:summaryToggle,'data-agent-summary-toggle':true,type:'button','aria-label':toggleLabel,'aria-description':pending?pending+' 份修改待核对':undefined,'aria-expanded':expanded,
    onClick:e=>{e.currentTarget.closest('[data-chat-options]')?.removeAttribute('open');setExpanded(v=>!v)}},
    toggleLabel,pending?h('small',null,pending+' 份待核对'):null),
   resume:last?h('button',{type:'button','data-agent-resume':true,disabled:locked,onClick:()=>askProject(last.id)},'继续 · '+last.name+' →'):null
  }):null
 return h('section',{'aria-label':active?'Agent 项目工作台':undefined,'data-agent-home':active?true:undefined,style:{display:active?'flex':'contents',flex:active?1:undefined,minHeight:0,minWidth:0,overflow:'hidden',containerType:active?'inline-size':undefined}},
  h('style',null,methodStyles),
  h('div',{'data-agent-home-chat':true,style:{display:active?'flex':'contents',position:'relative',flexDirection:'column'}},
   renderChat?renderChat(active?{lead,focusLine,options}:null):h(React.Fragment,null,lead,options(false),children)),
  active?h('aside',{ref:summaryPanel,key:mode+':'+scope,'aria-label':scope?'当前项目把关':'全局项目把关','data-agent-home-summary':true,hidden:!expanded,'data-expanded':expanded?'true':'false',onKeyDown:e=>{if(expanded&&e.key==='Escape'&&!e.defaultPrevented&&!composingKey(e)){e.stopPropagation();e.preventDefault();closeSummary()}}},
   h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}},
    h('h2',null,scope?'项目简报':'全局把关'),
    selected&&!stale&&onOperations?h('button',{type:'button',disabled:locked,className:'ah-link',style:{marginLeft:'auto'},onClick:()=>{setExpanded(false);onOperations(scope)}},'查看项目详情 →'):null,
    h('button',{type:'button','aria-label':'重新读取项目概况',onClick:()=>setAttempt(v=>v+1),disabled:loading||locked,style:{...button,padding:'3px 6px',fontSize:11}},loading?'读取中':'刷新'),
    h('button',{type:'button','data-close-summary':true,'aria-label':'关闭简报',className:'ah-link',onClick:closeSummary,style:{fontSize:17,lineHeight:1,padding:5}},'×')),
   selectionError?h('p',{role:'alert'},selectionError):null,
   error?h('div',{role:'alert'},h('p',null,'项目概况暂未读全：'+error),h('button',{type:'button',style:button,onClick:()=>setAttempt(v=>v+1)},'重试读取')):loading&&!portfolio?h('p',{role:'status'},'正在读取当前空间的已保存记录…'):null,
   portfolio&&scope&&!selected?h('p',{role:'status'},'当前项目尚未读到，请重新读取或选择项目。'):null,
   stale?h('p',{role:'status'},'项目记录已变化，请刷新简报再继续。'):null,
   portfolio&&!stale&&(!scope||selected)?h(React.Fragment,null,
    selected?h(ProjectBrief,{project:selected,guide,current,latest,closed,paused,locked,disabled:assistDisabled,onChoose:chooseMethod,
     onNext:onAssist?()=>{setExpanded(false);queryNext()}:null,onQueue,queues},
     guide&&selected.work_journey&&onOperations?h(Journey,{journey:selected.work_journey,portfolioFocus:context.portfolio_focus,mode,scope,locked,disabled:assistDisabled,onOpen:()=>{setExpanded(false);onOperations(scope)},
      onAsk:(prompt,id)=>{setExpanded(false);onAssist(prompt,{method:true,...(id?{kind:'professional',record_id:id}:{})})}}):null
    ):h(React.Fragment,null,
     h('section',{className:'ah-focus-section','data-agent-current':true},h('h3',null,'现在怎样'),
      h('p',{className:'ah-current'},(insights.total??projects.length)+' 个项目 · '+(insights.ongoing??projects.length)+' 个未登记收尾'),
      h('p',null,(insights.at_risk??0)+' 个存在已登记风险，'+(insights.needs_attention??0)+' 个需要跟进。')),
     h('section',{className:'ah-focus-section','data-agent-attention':true},h('h3',null,'需要你判断'),
      visibleRisks.length?visibleRisks.map((risk,index)=>h('div',{key:risk.id||index,style:{padding:'3px 0 8px'}},
       h('button',{type:'button',disabled:locked,onClick:()=>askProject(risk.project_id),className:'ah-link'},risk.project_name),
       h('p',null,risk.summary||risk.title||'待核对事项'),risk.owner?h('p',{className:'ah-muted'},'跟进人：'+risk.owner):null)):
       h('p',{className:'ah-muted'},'已保存记录暂未显示明确阻塞，以实际依据为准。'),queues),
     h('section',{className:'ah-focus-section','data-agent-next':true},
      h('h3',null,focus.length?'优先介入':'接着做'),
      focus.length?h(MethodFocus,{rows:focus,disabled:locked,onSelect:askPriority}):h('p',null,'先找出需要介入的项目，再沿原事项继续。'),
      onAssist?h('button',{type:'button',disabled:assistDisabled,onClick:()=>{setExpanded(false);queryNext()},style:{...button,background:'#245bc4',color:'#fff',borderColor:'#245bc4'},className:'ah-next-button'},'汇总进度与风险'):null,
      h('button',{type:'button',disabled:locked,className:'ah-link',onClick:()=>onOperations(scope),style:{marginTop:10}},'查看全部项目 →')),
     insights.unknown_endpoint?h('p',{className:'ah-muted'},insights.unknown_endpoint+' 个项目的本期交付终点待核对。'):null),
    scope?null:projects.length?projectBrowser:h(React.Fragment,null,h('p',null,'当前空间还没有项目。添加已有项目或从零开始。'),h('button',{type:'button',disabled:locked,onClick:onAddProject,style:{...button,marginTop:12,width:'100%'}},'添加项目')),
    h('p',{className:'ah-muted',style:{marginTop:18}},(mode==='demo'?'演示空间 · 模拟项目':'个人空间')+' · 基于已保存记录。')):null):null)
}
module.exports={AgentHome}
