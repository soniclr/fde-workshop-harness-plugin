const React=require('react'),h=React.createElement
const {useEffect,useRef,useState}=React
const {composingKey}=require('./composer-suggestions.cjs')
const {UsageGuide}=require('./usage-guide.cjs')
const {usageHelpContext,usageHelpContent}=require('./usage-guide-data.cjs')
const control={font:'inherit',border:'1px solid #dbe3ee',borderRadius:7,padding:'7px 10px',background:'#fff',color:'#405775',cursor:'pointer'}
const questions=['这里怎么操作？','第一次接手客户项目，先问什么？','聊过的内容怎么避免重复登记？','怎样让助手读取文件？']
const guideQuestions={start:'第一次接手客户项目，先问什么？',methods:'用赠品规则案例教我比较流程调整和技术方案',agent_project:'聊过的内容怎么避免重复登记？',write_intent:'整理到项目后，去哪里看变化？',overview:'怎样查同一件事的依据、接着做和交接？'}
function UsageHelp({rpc,nativeChat,mode,context={},open,onClose,onProjectQuestions,tab='assistant',onTabChange=()=>{}}){
 const [data,setData]=useState(null),[reference,setReference]=useState(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[sending,setSending]=useState(false)
 const [chatMode,setChatMode]=useState(()=>open&&tab==='assistant'?mode:null)
 const panel=useRef(null)
 useEffect(()=>{if(open)panel.current?.querySelector('[aria-label="收起使用帮助"]')?.focus({preventScroll:true})},[open])
 const connectChat=chatMode===mode
 useEffect(()=>{if(open&&tab==='assistant')setChatMode(mode)},[open,tab,mode])
 // Reading a section is local. Only an explicit follow-up includes its built-in key.
 const [followUp,setFollowUp]=useState(null)
 const pageKey=JSON.stringify([mode,context])
 const selectedTopic=open&&tab==='assistant'&&followUp?.pageKey===pageKey?followUp.topic:''
 useEffect(()=>{if(!selectedTopic)setFollowUp(null)},[selectedTopic])
 const question=guideQuestions[selectedTopic]
 const active=useRef(false),generation=useRef(0),current=useRef(context),latestKey=useRef(''),queue=useRef(Promise.resolve())
 current.current=selectedTopic?{...context,guide_topic:selectedTopic}:context
 const key=JSON.stringify(current.current);latestKey.current=key
 async function call(method,payload={}){
  const result=await rpc.call('/fde-workshop',method,{mode,...payload})
  if(!result?.ok)throw new Error(result?.error?.message||'使用帮助暂时不可用，请重试连接。')
  return result.value
 }
 useEffect(()=>{
  let live=true,held;active.current=true;const token=++generation.current
  setData(null);setReference(null);setError('');setSending(false);queue.current=Promise.resolve()
  async function connect(){
   try{
    if(typeof nativeChat?.retain!=='function'||typeof nativeChat?.render!=='function')throw new Error('当前宿主未连接原生对话，请重新打开 Harness。')
    const value=await call('help.open',{context:current.current})
    if(!live||generation.current!==token)return
    held=nativeChat.retain(value.session_id)
    try{await held.ready}catch(error){throw new Error('使用帮助历史未连接：'+(error?.message||'请重新连接')+'。重试连接会继续原会话。')}
    if(!live||generation.current!==token)return
    setReference(held);setData(value)
   }catch(error){if(live)setError(error.message)}
  }
  if(connectChat)void connect()
  return()=>{live=false;active.current=false;generation.current++;queueMicrotask(()=>held?.release?.())}
 },[mode,rpc,nativeChat?.retain,attempt,connectChat])
 useEffect(()=>{
  if(!open||tab!=='assistant'||!data?.ready||data.mode!==mode)return
  const token=generation.current,session_id=data.session_id,selected=current.current,selectedKey=key
  queue.current=queue.current.catch(()=>{}).then(async()=>{
   if(!active.current||generation.current!==token||latestKey.current!==selectedKey)return
   try{const value=await call('help.context',{session_id,context:selected});if(active.current&&generation.current===token&&latestKey.current===selectedKey){setData(value);setError('')}}
   catch(error){if(active.current&&generation.current===token&&latestKey.current===selectedKey)setError(error.message)}
  })
 },[open,tab,key,data?.session_id,data?.ready,mode])
 async function ask(text){
  if(sending||!data?.ready||data.mode!==mode)return
  const token=generation.current,selected=current.current;setSending(true);setError('')
  try{await queue.current;if(!active.current||generation.current!==token)return;await call('help.prompt',{session_id:data.session_id,text,context:selected})}
  catch(error){if(active.current&&generation.current===token)setError(error.message)}
  finally{if(active.current&&generation.current===token)setSending(false)}
 }
 const quickQuestion=text=>h('button',{type:'button',key:text,disabled:sending||!data?.ready,onClick:()=>ask(text),style:{...control,fontSize:11,padding:'5px 8px'}},text)
 const localContext=usageHelpContext({...context,mode}),title=localContext.guidance.title,project=localContext.current.project_name
 return h('aside',{ref:panel,id:'fde-usage-help','aria-label':'使用帮助对话','data-usage-help':true,hidden:!open,style:{display:open?'flex':'none',position:'absolute',zIndex:45,right:0,top:0,bottom:0,width:tab==='guide'?'clamp(460px,60%,940px)':'clamp(360px,34%,520px)',maxWidth:'100%',flexDirection:'column',minHeight:0,overflowWrap:'anywhere',overflow:'auto',boxSizing:'border-box',containerType:'inline-size',background:'#fff',borderLeft:'1px solid #d8e2ef',boxShadow:'-12px 0 40px #243e5915',font:'13px/1.65 "PingFang SC",system-ui,sans-serif',color:'#24344b'},onKeyDown:event=>{if(event.key==='Escape'&&!event.defaultPrevented&&!composingKey(event)){event.stopPropagation();onClose()}}},
  h('header',{style:{padding:'15px 16px 12px',borderBottom:'1px solid #e4eaf2',flexShrink:0}},h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12}},h('strong',{style:{fontSize:15}},tab==='guide'?'使用指南':'使用帮助'),h('button',{type:'button',onClick:onClose,'aria-label':'收起使用帮助',title:'收起，保留对话',style:{...control,border:0,fontSize:20,lineHeight:1,padding:'4px 7px'}},'−')),h('p',{style:{margin:'5px 0 0',fontSize:11,color:'#718097'}},title+(project?' · '+project:'')),h('p',{style:{margin:'5px 0 0',fontSize:11,color:'#718097'}},tab==='guide'?'按目录阅读操作说明，无需等待模型回答。':selectedTopic?h(React.Fragment,null,'正在追问「'+usageHelpContent.topics[selectedTopic].title+'」 ',h('button',{type:'button',style:{...control,padding:'2px 6px',fontSize:11},onClick:()=>setFollowUp(null)},'回到当前页说明')):'只解释操作。需要办理项目时请回顶部「对话」。'),onProjectQuestions?h('button',{type:'button',onClick:onProjectQuestions,style:{...control,fontSize:11,padding:'4px 7px',marginTop:7,border:0,background:'#f2f6fc'}},'问项目进度与风险 →'):null,
   h('div',{role:'tablist','aria-label':'使用帮助内容',style:{display:'flex',gap:6,marginTop:10},onKeyDown:event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?'assistant':event.key==='End'?'guide':tab==='guide'?'assistant':'guide';onTabChange(next);event.currentTarget.querySelector('[data-help-tab="'+next+'"]')?.focus()}}},[['assistant','操作问答'],['guide','使用指南']].map(([key,label])=>h('button',{key,type:'button',role:'tab','data-help-tab':key,'aria-selected':tab===key,'aria-controls':key==='guide'?'fde-help-guide':'fde-help-chat',tabIndex:tab===key?0:-1,onClick:()=>onTabChange(key),style:{...control,fontSize:12,padding:'6px 11px',background:tab===key?'#eaf2ff':'#fff',borderColor:tab===key?'#abc7f0':'#dbe3ee',color:tab===key?'#245eaf':'#718097'}},label)))),
  h('div',{id:'fde-help-chat',role:'tabpanel','aria-label':'操作问答',hidden:tab!=='assistant',style:{display:tab==='assistant'?'flex':'none',flexDirection:'column',flex:1,minHeight:0}},
  question?h('div',{style:{padding:'8px 16px',borderBottom:'1px solid #edf1f6'}},quickQuestion(question)):null,
  h('details',{style:{padding:'9px 16px',borderBottom:'1px solid #edf1f6',flexShrink:0}},h('summary',{style:{fontSize:12,cursor:'pointer',color:'#5c708c'}},'不知道怎么问？'),h('div',{style:{display:'flex',flexWrap:'wrap',gap:7,padding:'9px 0'}},questions.filter(text=>text!==question).map(quickQuestion))),
  error?h('div',{role:'alert',style:{padding:'12px 16px',fontSize:12,background:'#fff7ec',color:'#885e31'}},error,h('button',{type:'button',style:{...control,marginLeft:8},onClick:()=>setAttempt(value=>value+1)},'重试连接')):null,
  !reference&&!error?h('p',{role:'status',style:{padding:16,color:'#718097'}},'正在连接使用帮助…'):null,
  reference&&data?.mode===mode&&reference.sessionId===data.session_id?h('div',{'data-help-native-session':data.session_id,style:{flex:1,minHeight:0,overflow:'hidden',display:'flex',flexDirection:'column',minWidth:0}},nativeChat.render(reference)):null),
  h('div',{id:'fde-help-guide',role:'tabpanel','aria-label':'使用指南',hidden:tab!=='guide',style:{display:tab==='guide'?'block':'none',flex:1,minHeight:0}},h(UsageGuide,{mode,context,onAsk:topic=>{setFollowUp({topic,pageKey});onTabChange('assistant')}})))
}
module.exports={UsageHelp}
