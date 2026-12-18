const React = require('react')
const {version:pluginVersion}=require('./version.cjs')
const {useState, useRef, useEffect} = React
const {mountWeb} = require('./web-runtime.cjs')
const {Panel: EnhancementPanel} = require('./enhancements.cjs')
const {StorageSettings} = require('./storage-settings.cjs')
const {DataTools} = require('./data-tools.cjs')
const {PathPicker} = require('./path-picker.cjs')
const {ProjectChat} = require('./project-chat.cjs')
const {ComposerSuggestions,ComposerDock,composingKey} = require('./composer-suggestions.cjs')
const {AgentHome} = require('./agent-home.cjs')
const {UsageHelp} = require('./usage-help.cjs')
const h = React.createElement
const workspaceNavStyles=`
[data-fde-topbar]{display:flex;align-items:center;gap:22px;padding:0 22px;background:white;border-bottom:1px solid #e2e7ef;font:13px/1.5 "PingFang SC",system-ui,sans-serif;flex:none;white-space:nowrap}
[data-fde-topbar] .fde-brand{display:flex;align-items:baseline;gap:7px;color:#182a45;font-size:14px}
[data-fde-topbar] .fde-brand span{color:#76859b;font-size:11px}
[data-fde-topbar] [data-workshop-scope-picker]{display:flex;min-width:0;flex:0 1 255px}
[data-fde-topbar] select{width:100%;min-width:0;text-overflow:ellipsis;font:inherit;font-weight:500;border:1px solid #e0e6ef;border-radius:7px;padding:7px 9px;color:#203351;background:#f8fafd;cursor:pointer}
[data-fde-topbar] select:hover{border-color:#b4c2da}
[data-fde-topbar] nav{display:flex;align-items:center;gap:16px}
[data-fde-topbar] nav>button{display:flex;align-items:center;gap:5px;padding:0 4px;height:54px;font:inherit;font-weight:500;cursor:pointer;background:none;color:#576980;border:0}
[data-fde-topbar] nav>button:hover,[data-fde-topbar] nav>button[aria-expanded=true]{color:#1e53ae}
[data-fde-topbar] nav>button[aria-pressed=true]{background:none;box-shadow:inset 0 -2px #245bc4;color:#194fab;font-weight:600}
[data-fde-topbar] .fde-utilities{margin-left:auto;font-size:12px;gap:9px}
[data-fde-topbar] .fde-utilities>button{font-size:0;gap:0;justify-content:center;width:28px;height:30px;border-radius:6px}
[data-fde-topbar] .fde-utilities>button:hover,[data-fde-topbar] .fde-utilities>button[aria-expanded=true]{background:#f0f5fc}
[data-fde-topbar] .fde-utilities>button svg{flex:none}
[data-fde-topbar] details summary{color:#526479}
@container(max-width:1040px){
 [data-fde-topbar]{gap:13px;padding:0 14px}
 [data-fde-topbar] nav{gap:8px}
 [data-fde-topbar] .fde-brand span{display:none}
}
@container(max-width:890px){
 [data-fde-topbar] .fde-brand{display:none}
}
@container(max-width:670px){
 [data-fde-topbar]{flex-wrap:wrap;gap:0 6px;padding:4px 12px 0}
 [data-fde-topbar] [data-workshop-scope-picker]{flex:1 1 110px}
 [data-fde-topbar] nav>button{height:38px}
 [data-fde-topbar] nav[aria-label="工作方式"]{order:1;width:100%;gap:18px}
}
[data-fde-topbar]{font-size:14px;gap:24px;padding:0 26px;color:#162c2c;border-color:#dce6e1}
[data-fde-topbar] .fde-brand{color:#162c2c;font-size:17px;align-items:center;letter-spacing:-.5px;padding-right:22px;border-right:1px solid #dce6e1}
[data-fde-topbar] .fde-brand span{font-size:10px;color:#607873;letter-spacing:0}
[data-fde-topbar] [data-workshop-scope-picker]{flex:0 1 210px}
[data-fde-topbar] select{border-color:transparent;background:white;color:#162c2c;font-weight:600;padding:6px 0}
[data-fde-topbar] nav>button{color:#526a67;height:61px}
[data-fde-topbar] nav>button[aria-pressed=true]{color:#08695b;box-shadow:inset 0 -3px #08695b}
[data-fde-topbar] nav>button:hover,[data-fde-topbar] nav>button.fde-back{color:#08695b}
[data-fde-topbar] nav>button.fde-back{font-size:12px}
@container(max-width:1120px){[data-fde-topbar]{gap:14px;padding:0 16px}[data-fde-topbar] .fde-brand span{display:none}}
@container(max-width:970px){[data-fde-topbar] .fde-brand{display:none}}
@container(max-width:860px){
 [data-fde-topbar]{flex-wrap:wrap;gap:0 6px;padding:6px 14px 0}
 [data-fde-topbar] [data-workshop-scope-picker]{flex:1 1 95px;max-width:60%}
 [data-fde-topbar] nav>button{height:38px;padding:0 1px}
 [data-fde-topbar] nav[aria-label="工作方式"]{order:1;width:100%;gap:clamp(7px,3cqw,18px);font-size:13px}
 [data-fde-topbar] nav>button.fde-back{margin-left:auto;max-width:32%;white-space:normal;line-height:1.3}
}
@container(max-width:760px){[data-project-chat-panel][data-chat-presentation=sidebar]{position:absolute!important;right:0;top:0;width:min(420px,100%)!important;flex:none!important;z-index:30}}
`
const MODE_KEY = 'fde-workshop-view-mode'
const SURFACE_KEY = 'fde-workshop-surface'
const RPC_UNAVAILABLE = '当前 Harness 未提供工作台数据连接（connection.rpc.call）。请重新加载插件后重试。'
function capabilityMessage(names) { return '当前 Harness 未提供原生对话能力（'+names.join('、')+'），已打开项目运营。你可以继续查看项目记录。' }
function CapabilityNotice({message}) { return h('section',{role:'alert',style:{padding:24,font:'13px/1.7 "PingFang SC",sans-serif',color:'#745629',background:'#fff9ed'}},message) }
function initialSurface() { try { return globalThis.localStorage?.getItem(SURFACE_KEY)==='operations'?'operations':'agent' } catch { return 'agent' } }
function initialMode() { try { return globalThis.localStorage?.getItem(MODE_KEY)==='demo'?'demo':'personal' } catch { return 'personal' } }
async function request(rpc, path, body, mode='personal') {
  if(typeof rpc?.call!=='function')throw new Error(RPC_UNAVAILABLE)
  const result = await rpc.call('/fde-workshop','web.request',{path,body,mode})
  if (!result?.ok) { const error = new Error(result?.error?.message || '工作台未返回有效结果，请重新读取。'); error.status = Number(result?.error?.code || 500); throw error }
  return result.value
}
function DataDialog({children,onClose}) {
  const ref=useRef(null)
  useEffect(()=>{const node=ref.current,previous=document.activeElement;node.showModal();return()=>{if(node.open)node.close();previous?.focus?.()}},[])
  return h('dialog',{ref,'aria-label':'个人备份与恢复',onCancel:event=>{event.preventDefault();if(ref.current?.querySelector('[aria-busy="true"]'))return;onClose()},style:{position:'fixed',inset:0,border:0,margin:0,width:'100vw',height:'100vh',maxWidth:'none',maxHeight:'none',boxSizing:'border-box',background:'#172b4965',display:'grid',placeItems:'center',padding:24}},h('div',{style:{width:960,maxWidth:'100%',maxHeight:'90vh',overflow:'auto',background:'#fff',borderRadius:12,padding:24}},children))
}
// Harness places its leading controls over the main panel. Measure from the
// window edge, so a docked sidebar or a nested frame pays only the remaining
// inset. Let the existing breakpoints use the width left for actual controls.
function WindowHeader({children}){
  const header=useRef(null)
  React.useLayoutEffect(()=>{
    const node=header.current,frames=[node]
    for(let frame=node.ownerDocument.defaultView?.frameElement;frame;frame=frame.ownerDocument.defaultView?.frameElement)frames.push(frame)
    const measure=()=>{
      const rect=node.getBoundingClientRect()
      let left=rect.left,top=rect.top,leading=0,height=48
      for(const frame of frames){
        const doc=frame.ownerDocument,root=doc.documentElement,style=doc.defaultView.getComputedStyle(frame)
        if(frame!==node){
          const offset=frame.getBoundingClientRect()
          left+=offset.left+frame.clientLeft;top+=offset.top+frame.clientTop
        }
        const published=parseFloat(style.getPropertyValue('--dsh-frame-leading-clearance'))
        if(Number.isFinite(published))leading=published
        else if(root.dataset.platform==='darwin')leading=root.hasAttribute('data-fullscreen')?84:160
        height=parseFloat(style.getPropertyValue('--dsh-frame-top-clearance'))||height
      }
      const occupied=top<height?Math.max(0,Math.ceil(leading-left)):0
      const below=occupied>0&&rect.width-occupied<320
      node.style.paddingLeft=below?'0px':occupied+'px'
      node.style.paddingTop=below?Math.ceil(height-top)+'px':'0px'
    }
    measure()
    const cleanup=frames.map(frame=>{
      const doc=frame.ownerDocument,win=doc.defaultView
      const resize=win.ResizeObserver&&new win.ResizeObserver(measure)
      resize?.observe(frame===node?node.parentElement:frame)
      const chrome=new win.MutationObserver(measure)
      chrome.observe(doc.documentElement,{attributes:true,subtree:true,attributeFilter:['data-fullscreen','data-sidebar-drawer','data-sidebar-collapsed','data-platform']})
      const events=['resize','pageshow','popstate','hashchange']
      for(const key of events)win.addEventListener(key,measure)
      return()=>{resize?.disconnect();chrome.disconnect();for(const key of events)win.removeEventListener(key,measure)}
    })
    return()=>cleanup.forEach(dispose=>dispose())
  },[])
  return h('header',{ref:header,'data-fde-window-inset':true,style:{containerType:'inline-size',flex:'none',boxSizing:'border-box',background:'#fff'}},
    h('div',{'data-fde-topbar':true},children))
}
function SpaceMenu({label,children}) {
  const ref=useRef(null)
  useEffect(()=>{
    const menu=ref.current,doc=menu.ownerDocument
    const dismiss=e=>{if(menu.open&&!menu.contains(e.target))menu.open=false}
    doc.addEventListener('pointerdown',dismiss,true)
    doc.addEventListener('focusin',dismiss)
    return()=>{doc.removeEventListener('pointerdown',dismiss,true);doc.removeEventListener('focusin',dismiss)}
  },[])
  return h('details',{ref,style:{position:'relative'},onKeyDown:e=>{
    if(e.key!=='Escape'||!e.currentTarget.open||e.defaultPrevented||composingKey(e))return
    e.stopPropagation();e.preventDefault();e.currentTarget.open=false
    e.currentTarget.querySelector('summary')?.focus()
  }},h('summary',{style:{cursor:'pointer',listStyle:'none',padding:'5px 8px',color:'#5d6470'}},label+' ▾'),children)
}
function Panel({rpc,uiWorkspace,nativeChat,hostNotice=''}) {
  const startingSurface=()=>hostNotice?'operations':initialSurface()
  const ref = useRef(null)
  const [mode,setMode] = useState(initialMode)
  const [enhanced,setEnhanced] = useState(false)
  const [surface,setSurface] = useState(startingSurface),surfaceRef=useRef(surface),pendingOperation=useRef(null)
  const [roleCanOrganize,setRoleCanOrganize]=useState(false),[factsRevision,setFactsRevision]=useState(0),[operationRequest,setOperationRequest]=useState(0),homeRequestSequence=useRef(0)
  const desiredScope=useRef(startingSurface()==='operations'?null:{scope:'workspace',project_id:''}),selectionSequence=useRef(0)
  const selectionPending=useRef(false),[scopeSwitching,setScopeSwitching]=useState(false),[chatBusy,setChatBusy]=useState(false),[methodBusy,setMethodBusy]=useState(false)
  const [helpOpen,setHelpOpen]=useState(false),[helpMounted,setHelpMounted]=useState(false),[helpTab,setHelpTab]=useState('assistant'),helpButton=useRef(null),guideButton=useRef(null)
  const [error,setError] = useState('')
  const [storageOpen,setStorageOpen] = useState(false)
  const [generation,setGeneration] = useState(0)
  const [picker,setPicker]=useState(null),[dataOpen,setDataOpen]=useState(false)
  const pendingPicker=useRef(null)
  const mountedWeb=useRef(null),contextRef=useRef(null),restoreChatFocus=useRef(false)
  const [projectContext,setProjectContext]=useState(()=>startingSurface()==='agent'?{mode,scope:'workspace',project_id:'',name:'全部项目 · 工作总览',revision:null,projects:[],files:[]}:null),[chatOpen,setChatOpen]=useState(false),[chatMounted,setChatMounted]=useState(()=>startingSurface()==='agent')
  function setConversation(value){setProjectContext(previous=>JSON.stringify(previous)===JSON.stringify(value)?previous:value)}
  function workspaceContext(value={}){
    const desired=desiredScope.current,draft=desired?.scope==='workspace'?desired.draft:null
    return {...value,mode,scope:'workspace',project_id:'',name:'全部项目 · 工作总览',revision:null,files:[],kind:undefined,record_id:undefined,review_request:undefined,draft_request:undefined,draft_text:undefined,...draft}
  }
  function withPendingDraft(value){const desired=desiredScope.current;if(value.scope!=='project'||value.project_id!==desired?.project_id)return value;return {...value,...desired.draft,...desired.review?{review_request:desired.review}:{}}}
  function publishContext(value){
    contextRef.current=value
    const desired=desiredScope.current
    if(surfaceRef.current==='operations'||!desired){const same=desired?.scope===value.scope&&desired?.project_id===(value.project_id||'');desiredScope.current={scope:value.scope,project_id:value.project_id||'',...same?{draft:desired.draft,review:desired.review}:{}};setConversation(withPendingDraft(value));return}
    if(desired.scope==='workspace')setConversation(workspaceContext(value))
    else if(value.scope==='project'&&value.project_id===desired.project_id)setConversation(withPendingDraft(value))
    else if(!(value.projects||[]).some(p=>p.id===desired.project_id)){desiredScope.current={scope:'workspace',project_id:''};setConversation(workspaceContext(value))}
  }
  function changeSurface(next){if(next==='agent'&&hostNotice){setError(hostNotice);return}surfaceRef.current=next;setSurface(next);setEnhanced(false);if(next==='agent')setChatMounted(true)}
  function openProjectChat(value){
    if(value.scope==='workspace'){
      const valid=value.draft_request?.startsWith('workspace-review:')&&!value.project_id&&!value.kind&&!value.record_id&&!value.review_request
      desiredScope.current={scope:'workspace',project_id:'',draft:valid?{draft_request:value.draft_request,draft_text:value.draft_text}:null}
      setConversation(workspaceContext(value));setChatMounted(true);setChatOpen(true)
      if(value.main_view)changeSurface('agent')
      return
    }
    desiredScope.current={scope:value.scope,project_id:value.project_id||'',...value.review_request?{review:value.review_request}:{},...value.draft_request?{draft:{draft_request:value.draft_request,draft_text:value.draft_text||'',kind:value.kind||'project',record_id:value.record_id||''}}:{}};setConversation(value);setChatMounted(true);setChatOpen(true);if(value.main_view)changeSurface('agent')}
  function consumeChatRequest(id){
    const desired=desiredScope.current
    if(desired?.draft?.draft_request===id)delete desired.draft
    setProjectContext(prev=>prev?.draft_request===id?{...prev,draft_request:undefined,draft_text:undefined}:prev)
  }
  function continueFromHome(prompt,options={}){
    if(scopeSwitching||chatBusy||projectContext?.scope!=='project'||!projectContext.project_id)return
    if(options.review){
      const row=options.review
      if(row.can_resume&&row.mode===mode&&row.project_id===projectContext.project_id)
        openProjectChat({...projectContext,draft_request:undefined,draft_text:undefined,kind:'project',record_id:'',main_view:true,
          review_request:{request_id:'practice-review:'+String(++homeRequestSequence.current),profile:row.profile,session_id:row.session_id,candidate_id:row.candidate_id}})
      return
    }
    openProjectChat({...projectContext,kind:options.kind||'project',record_id:options.record_id||'',review_request:options.method?projectContext.review_request:undefined,draft_request:(options.method?'method:':'project-home:')+String(++homeRequestSequence.current)+':'+Date.now(),draft_text:prompt,main_view:true})
  }
  function selectProject(project_id,request,options={}){
    if(selectionPending.current)return Promise.reject(new Error('正在切换项目，请稍后再试。'))
    selectionPending.current=true;setScopeSwitching(true)
    const workspace=project_id==='__workspace__'||!project_id,sequence=++selectionSequence.current,previousDesired=desiredScope.current,previousContext=projectContext
    desiredScope.current={scope:workspace?'workspace':'project',project_id:workspace?'':project_id,...!workspace&&request?.review_request?{review:{...request.review_request,request_id:'workspace-review:'+request.request_id}}:!workspace&&request?.request_id&&request.request_text?{draft:{draft_request:'workspace-focus:'+request.request_id,draft_text:request.request_text,kind:'project',record_id:''}}:{}}
    return new Promise((resolve,reject)=>{
      const onError=error=>{if(sequence===selectionSequence.current){desiredScope.current=previousDesired;setConversation(previousContext)}reject(error instanceof Error?error:new Error(error?.message||String(error||'请重新选择项目')))}
      const onComplete=value=>{if(sequence===selectionSequence.current){const current=value?.scope?value:contextRef.current;if(workspace)setConversation(workspaceContext(current));else if(current?.scope==='project'&&current.project_id===project_id)setConversation(withPendingDraft(current));else return onError(new Error('尚未取得这个项目的当前上下文，请重试选择。'))}resolve()}
      const name=workspace?'fde-open-workspace':'fde-open-project',detail={...(workspace?{}:{project_id,portfolio_focus:options.portfolio_focus===true}),preserve_view:options.preserve_view===true,operations:enhanced,onComplete,onError}
      if(enhanced){pendingOperation.current={name,detail};changeSurface('operations');setOperationRequest(value=>value+1)}
      else if(!projectEvent(name,detail))onError(new Error('项目尚未就绪，请稍后重试选择。'))
    }).finally(()=>{if(sequence===selectionSequence.current){selectionPending.current=false;setScopeSwitching(false)}})
  }
  function openOperations(project_id=projectContext?.project_id||'',eventName='fde-open-operations',detail){
    setChatOpen(false)
    pendingOperation.current={name:eventName,detail:detail||{project_id,view:project_id?'overview':'home'}}
    changeSurface('operations');setOperationRequest(v=>v+1)
  }
  function flushOperation(){if(surfaceRef.current!=='operations'||!pendingOperation.current||!mountedWeb.current?.element)return;const pending=pendingOperation.current;pendingOperation.current=null;projectEvent(pending.name,pending.detail)}
  useEffect(()=>{if(!enhanced)flushOperation()},[surface,enhanced,generation,operationRequest])
  function updateRegistry(value){
    const projects=(value.projects||[]).map(p=>({id:p.id,name:p.name,revision:p.revision}))
    const known=contextRef.current?.projects
    if(known&&JSON.stringify(known)!==JSON.stringify(projects))projectEvent('fde-sync-request')
    setProjectContext(previous=>{
      if(!previous||JSON.stringify(previous.projects)===JSON.stringify(projects))return previous
      if(previous.projects?.some(row=>projects.find(p=>p.id===row.id)?.revision<row.revision))return previous
      return {...previous,projects}
    })
  }
  function projectEvent(name,detail){const frame=mountedWeb.current?.element;if(!frame)return false;frame.dispatchEvent(new frame.ownerDocument.defaultView.CustomEvent(name,{detail}));return true}
  async function choosePath(options={}) {
    if(options.kind!=='file') {
      if(typeof globalThis.__DSH_DIRECTORY_PICKER__?.pick==='function')return globalThis.__DSH_DIRECTORY_PICKER__.pick()
      if(typeof uiWorkspace?.pickDirectory==='function')return uiWorkspace.pickDirectory()
    }
    return new Promise(resolve=>{pendingPicker.current?.(null);pendingPicker.current=resolve;setPicker(options)})
  }
  async function bridge(path,body) {
    if(path==='/ui/choose-path')return choosePath(body)
    if(path==='/ui/assistant') {
      if(typeof uiWorkspace?.startSession!=='function')return {prepared:false}
      await uiWorkspace.startSession(undefined,{prompt:body.prompt,whenDraftExists:'append'})
      return {prepared:true}
    }
    return request(rpc,path,body,mode)
  }
  useEffect(() => {
    if (enhanced || !ref.current) return
    setError('')
    const shadow = ref.current.shadowRoot || ref.current.attachShadow({mode:'open'})
    let mounted, active = true
    const attentionChanged=()=>{if(active)setFactsRevision(value=>value+1)}
    try { mounted = mountWeb(shadow,bridge,{mode,projectPickerInHeader:true,onStorageSettings:()=>{if(active)setStorageOpen(true)},onContext:value=>{if(active)publishContext(value)},onProjectChat:nativeChat?.retain?value=>{if(active)openProjectChat(value)}:undefined});mountedWeb.current=mounted;mounted.element.addEventListener('fde-attention-changed',attentionChanged);mounted.element.addEventListener('fde-sync-changed',attentionChanged); mounted.ready.then(()=>{if(active)flushOperation()}).catch(error=>{if(active){setError(error.message);pendingOperation.current?.detail?.onError?.(error);pendingOperation.current=null}}) }
    catch(error) { setError(error.message);pendingOperation.current?.detail?.onError?.(error);pendingOperation.current=null }
    return () => { active=false;mounted?.element.removeEventListener('fde-attention-changed',attentionChanged);mounted?.element.removeEventListener('fde-sync-changed',attentionChanged); mounted?.dispose();if(mountedWeb.current===mounted)mountedWeb.current=null }
  },[mode,rpc,uiWorkspace,enhanced,generation])
  useEffect(()=>{
    const page=ref.current?.ownerDocument,browser=page?.defaultView
    if(enhanced||!browser)return
    const check=()=>{if(page.visibilityState!=='hidden')projectEvent('fde-sync-request')}
    browser.addEventListener('focus',check)
    page.addEventListener('visibilitychange',check)
    const timer=browser.setInterval(check,15000)
    return()=>{browser.clearInterval(timer);browser.removeEventListener('focus',check);page.removeEventListener('visibilitychange',check)}
  },[mode,generation,enhanced])
  useEffect(()=>()=>{pendingPicker.current?.(null)},[])
  function choose(next) {
    if(next===mode&&!enhanced)return
    selectionSequence.current++;selectionPending.current=false;setScopeSwitching(false);setChatBusy(false);setRoleCanOrganize(false);const cancelled=pendingOperation.current;pendingOperation.current=null;cancelled?.detail?.onError?.(new Error('工作空间已切换，请在当前空间重新选择。'));setChatOpen(false);contextRef.current=null;desiredScope.current=surfaceRef.current==='agent'?{scope:'workspace',project_id:''}:null;setProjectContext(surfaceRef.current==='agent'?{mode:next,scope:'workspace',project_id:'',name:'全部项目 · 工作总览',revision:null,projects:[],files:[]}:null)
    setEnhanced(false)
    setMode(next)
    try { globalThis.localStorage?.setItem(MODE_KEY,next) } catch {}
  }
  const tab=(label,selected,onClick)=>h('button',{type:'button','aria-pressed':selected,onClick},label)
  const button=(label,selected,onClick)=>h('button',{type:'button','aria-pressed':selected,onClick:event=>{onClick();event.currentTarget.closest('details')?.removeAttribute('open')},style:{font:'inherit',border:'1px solid '+(selected?'#2563eb':'#d8dce2'),background:selected?'#dfe5ef':'#fff',color:selected?'#1d4ed8':'#5d6470',borderRadius:5,padding:'6px 11px',cursor:'pointer',whiteSpace:'nowrap'}},label)
  const helpContext={surface:enhanced?'data':surface,layout:projectContext?.layout||'full',view:enhanced?'personal_data':projectContext?.view==='project_inbox'?'inbox':projectContext?.view||'home',scope:enhanced?'workspace':projectContext?.scope||'workspace',project_name:!enhanced&&projectContext?.scope==='project'?projectContext.name:''}
  const chatAvailable=projectContext?.scope==='workspace'||!!projectContext?.project_id
  const chatVisible=(surface==='agent'||chatOpen)&&chatAvailable&&!enhanced
  const archive=projectContext?.scope==='project'?projectContext.view==='matters':projectContext?.workspace_page==='index'
  const mainChat=surface==='agent'&&!enhanced
  const chat=chatMounted&&chatAvailable&&!enhanced?mainHeader=>h(ProjectChat,{mainHeader,rpc,request:bridge,context:projectContext,nativeChat,open:!!chatVisible,projectPickerInHeader:true,onBusyChange:setChatBusy,onMethodBusyChange:setMethodBusy,onCanOrganizeChange:setRoleCanOrganize,onQueryStarted:consumeChatRequest,presentation:mainChat?'main':'sidebar',onClose:()=>{restoreChatFocus.current=true;setChatOpen(false)},onProjectChange:selectProject,onUpdated:detail=>{setFactsRevision(v=>v+1);projectEvent('fde-refresh-project',detail)},onHandoff:detail=>{const next={...detail,project_id:projectContext.project_id};if(surfaceRef.current==='agent')openOperations(projectContext.project_id,'fde-continue-record',next);else projectEvent('fde-continue-record',next)}}):null
  useEffect(()=>{if(!chatVisible&&restoreChatFocus.current){restoreChatFocus.current=false;mountedWeb.current?.element.querySelector('#project-chat-launcher')?.focus()}},[chatVisible])
  return h('section',{style:{position:'relative',height:'100%',minHeight:0,minWidth:0,containerType:'inline-size',display:'flex',flexDirection:'column',overflow:'hidden',background:'#f5f7fb',color:'#182334'},'aria-label':'FDE Workshop 完整工作台'},
    h(WindowHeader,null,
      h('div',{className:'fde-brand'},h('svg',{viewBox:'0 0 24 24',width:24,height:24,fill:'none',stroke:'#08695b',strokeWidth:2.4,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:'M3 20V4h17L3 20M4 12h6m0 9 10-10v7'})),h('strong',null,'FDE Workshop'),h('span',null,pluginVersion)),
      h('label',{'data-workshop-scope-picker':true},h('select',{'aria-label':'当前项目','data-workshop-project-picker':true,value:projectContext?.scope==='project'?projectContext.project_id:'__workspace__',disabled:scopeSwitching||chatBusy||(!contextRef.current&&!enhanced),onChange:async event=>{const next=event.target.value,sequence=selectionSequence.current+1;setError('');try{await selectProject(next,undefined,{preserve_view:true})}catch(error){if(sequence===selectionSequence.current)setError(error.message)}}},h('option',{value:'__workspace__'},'全部项目 · 工作总览'),(projectContext?.projects||[]).map(project=>h('option',{key:project.id,value:project.id},project.name)))),
      h('nav',{'aria-label':'工作方式'},tab('对话',surface==='agent'&&!enhanced,()=>changeSurface('agent')),tab('项目运营',surface==='operations'&&!enhanced&&!archive,()=>openOperations()),!enhanced?tab('项目档案',surface==='operations'&&archive,()=>projectContext?.scope==='project'?openOperations(projectContext.project_id,'fde-open-matter-view',{view:'matters',project_id:projectContext.project_id}):openOperations('','fde-workspace-route',{target:'index'})):null,
        !enhanced&&projectContext?.scope==='project'?h('button',{type:'button',className:'fde-back',disabled:scopeSwitching||chatBusy,onClick:()=>openOperations('','fde-workspace-route',{target:'return'})},'← 返回'+(projectContext.return_page||'工作总览')):null),
      h('nav',{'aria-label':'工作台空间与增强工具',className:'fde-utilities'},
        h('button',{ref:helpButton,type:'button','aria-label':'使用帮助','aria-expanded':helpOpen&&helpTab==='assistant','aria-controls':'fde-usage-help',title:'使用帮助 · 直接问如何操作',onClick:()=>{setHelpMounted(true);setHelpTab('assistant');setHelpOpen(value=>!value||helpTab!=='assistant')}},h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,'aria-hidden':true},h('circle',{cx:12,cy:12,r:9}),h('path',{d:'M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4m0 3h.01'})),'使用帮助'),
        h('button',{ref:guideButton,type:'button','aria-label':'使用指南','aria-expanded':helpOpen&&helpTab==='guide','aria-controls':'fde-usage-help',title:'使用指南 · 阅读操作说明',onClick:()=>{setHelpMounted(true);setHelpTab('guide');setHelpOpen(value=>!value||helpTab!=='guide')}},h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,'aria-hidden':true},h('path',{d:'M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1m0-15c3-2 6-2 9-1v15c-3-1-6-1-9 1Zm0 0v15'})),'使用指南'),
        h(SpaceMenu,{label:enhanced?'个人数据与迁移':mode==='demo'?'演示空间':'个人空间'},h('div',{style:{position:'absolute',zIndex:20,right:0,top:'100%',padding:10,background:'#fff',border:'1px solid #d8dce2',borderRadius:6,display:'grid',gap:6,minWidth:160,boxShadow:'0 8px 24px #1e273718'}},
          button('个人空间',!enhanced&&mode==='personal',()=>choose('personal')),
          button('演示空间',!enhanced&&mode==='demo',()=>choose('demo')),
          button('个人数据与迁移',enhanced,()=>setEnhanced(true)))))),
    hostNotice?h(CapabilityNotice,{message:hostNotice}):null,
    error?h('div',{role:'alert',style:{padding:'10px 16px',color:'#963f35',background:'#fff0e8',fontSize:12}},error):null,
    h('div',{'data-project-layout':true,'data-chat-open':chatVisible?'true':'false',style:{display:'flex',position:'relative',flex:1,minHeight:0,minWidth:0,containerType:'inline-size'}},
    h('style',null,workspaceNavStyles),
    enhanced?h('div',{key:'personal-data-tools-'+generation,style:{flex:1,minHeight:0,overflow:'auto'}},h('div',{style:{padding:'14px 20px',background:'#e7ebf2',fontSize:13}},'个人数据与迁移 · 仅管理个人记录库。项目内查证据请使用“项目资料”。',button('备份列表与恢复',false,()=>setDataOpen(true))),h(EnhancementPanel,{rpc,toolsOnly:true,onStorageSettings:()=>setStorageOpen(true)})):h('div',{key:'original-web-workspace-'+generation,ref,'data-project-content':true,'data-chat-open':chatVisible?'true':'false',hidden:mainChat,style:{display:mainChat?'none':undefined,flex:1,minWidth:0,minHeight:0,overflow:'hidden'}}),
    chat?h(AgentHome,{renderChat:chat,active:mainChat,mode,context:projectContext,request:bridge,onPortfolio:updateRegistry,refreshToken:factsRevision,locked:scopeSwitching||chatBusy,methodBusy,roleCanOrganize:roleCanOrganize&&!scopeSwitching&&projectContext?.scope==='project',onAssist:projectContext?.scope==='project'?continueFromHome:undefined,onProjectChange:selectProject,onOperations:id=>openOperations(id),onAddProject:()=>openOperations('','fde-add-project',{}),onQueue:(id,tab)=>openOperations(id,'fde-open-matter-view',{view:tab==='matters'?'matters':'inbox',project_id:id,tab})}):null,
    helpMounted?h(UsageHelp,{key:'usage-help:'+generation,rpc,nativeChat,mode:enhanced?'personal':mode,context:helpContext,open:helpOpen,tab:helpTab,onTabChange:setHelpTab,onProjectQuestions:()=>{setHelpOpen(false);changeSurface('agent');setChatMounted(true);setChatOpen(true)},onClose:()=>{setHelpOpen(false);(helpTab==='guide'?guideButton:helpButton).current?.focus?.()}}):null),
    storageOpen?h(StorageSettings,{rpc,onChoosePath:choosePath,onClose:()=>setStorageOpen(false),onApplied:()=>setGeneration(value=>value+1)}):null,
    dataOpen?h(DataDialog,{onClose:()=>setDataOpen(false)},h(DataTools,{rpc,onChoosePath:choosePath,onClose:()=>setDataOpen(false),onApplied:()=>{setGeneration(value=>value+1);setMode('personal')}})):null,
    picker?h(PathPicker,{rpc,options:picker,onDone:path=>{setPicker(null);pendingPicker.current?.(path);pendingPicker.current=null}}):null)
}
function Icon(){return h('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,'aria-hidden':true},h('path',{d:'m3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4'}))}
function EmbeddedChatViews({renderSlot,onUnavailable}){return typeof renderSlot==='function'?renderSlot('conversation.session',{view:'chat'}):h(MissingConversation,{message:capabilityMessage(['renderSlot']),onUnavailable})}
function MissingConversation({message,onUnavailable}){useEffect(()=>{onUnavailable?.(message)},[message,onUnavailable]);return h(CapabilityNotice,{message})}
module.exports.inject=['slots','connection']
module.exports.apply=ctx=>{
  const missing=['inject','register'].filter(name=>typeof ctx?.slots?.[name]!=='function')
  if(missing.length)throw new Error('FDE Workshop 无法显示页面：当前 Harness 缺少页面挂载能力（'+missing.map(name=>'slots.'+name).join('、')+'）。请重新加载插件后重试。')
  const rpc=ctx.connection?.rpc
  const operations=(names,uiWorkspace)=>h(Panel,{key:'operations-fallback',rpc,uiWorkspace,hostNotice:capabilityMessage(names)})
  function Main({renderSlot}){
    if(typeof rpc?.call!=='function')return h(CapabilityNotice,{message:RPC_UNAVAILABLE})
    const optional=name=>typeof ctx.get==='function'?ctx.get(name):ctx[name],unavailable=[]
    if(typeof optional('sessions')?.retain!=='function')unavailable.push('sessions.retain')
    if(!optional('uiWorkspace'))unavailable.push('uiWorkspace')
    const fallback=operations(unavailable.length?unavailable:['原生对话页面'])
    return typeof renderSlot==='function'?renderSlot('fde-workshop.content',{}, {fallback}):operations(['renderSlot'])
  }
  ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:'fde-workshop',children:{'fde-workshop.content':{kind:'single',scope:'root'}}},Main))
  function installNative(scope){
    const sessions=scope.sessions,uiWorkspace=scope.uiWorkspace,slots=scope.slots
    const absent=[]
    if(typeof sessions?.retain!=='function')absent.push('sessions.retain')
    if(typeof slots.scope==='function'&&!slots.scope('session'))absent.push('session scope')
    const retain=absent.length?undefined:sessionId=>sessions.retain(sessionId,{source:'mainView',facets:{conversation:true}})
    function NativeMain({SessionProvider,renderSlot}){
      const [conversationIssue,setConversationIssue]=useState('')
      const unavailable=[...absent,...typeof SessionProvider==='function'?[]:['SessionProvider'],...typeof renderSlot==='function'?[]:['renderSlot']]
      const issue=conversationIssue||(unavailable.length?capabilityMessage(unavailable):'')
      const nativeChat=React.useMemo(()=>issue?undefined:{retain,render:reference=>h(SessionProvider,{session:reference},renderSlot('fde-workshop.assistant',{onUnavailable:setConversationIssue}))},[issue,SessionProvider,renderSlot])
      return h(Panel,{key:issue?'operations-fallback':'native-chat',rpc,uiWorkspace,nativeChat,hostNotice:issue})
    }
    slots.inject('fde-workshop.content',()=>slots.register({name:'fde-workshop.content',...retain?{children:{'fde-workshop.assistant':{kind:'single',scope:'session'}}}:{}},NativeMain))
    if(retain)slots.inject('fde-workshop.assistant',()=>slots.register({name:'fde-workshop.assistant'},({renderFactorySlot,onUnavailable})=>{
      const Views=React.useMemo(()=>props=>EmbeddedChatViews({...props,onUnavailable}),[onUnavailable])
      const fallback=h(MissingConversation,{message:capabilityMessage(['conversation.content']),onUnavailable})
      return typeof renderFactorySlot==='function'?renderFactorySlot('conversation.content',{variant:'embedded',phase:'active',hero:false},{slots:{views:Views},fallback}):h(MissingConversation,{message:capabilityMessage(['renderFactorySlot']),onUnavailable})
    }))
  }
  if(typeof ctx.inject==='function')ctx.inject(['sessions','uiWorkspace'],installNative)
  else installNative(ctx)
  ctx.slots.inject('conversation.input.overlay',()=>ctx.slots.register({name:'conversation.input.overlay',id:'fde-workshop-suggestions',order:20},ComposerSuggestions))
  ctx.slots.inject('conversation.input.dock',()=>ctx.slots.register({name:'conversation.input.dock',id:'fde-workshop-review',order:10},ComposerDock))
  ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:'fde-workshop',order:9,label:()=>'FDE Workshop'},Icon))
}
module.exports.Panel=Panel
module.exports.request=request
module.exports.initialMode=initialMode
module.exports.initialSurface=initialSurface
