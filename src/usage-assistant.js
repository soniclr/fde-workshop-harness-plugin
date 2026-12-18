import {randomUUID} from 'node:crypto'
import {requireValue,text} from './store.js'
import {usageHelpContent,usageHelpContext,usageHelpInstruction} from './usage-help.js'
import {openNativeAssistantSession} from './native-assistant-session.js'

const CONTEXT_FIELDS=new Set(['view','layout','surface','scope','project_name','mode','guide_topic'])
const METHODS={open:new Set(['mode','context']),state:new Set(['mode']),context:new Set(['mode','session_id','context']),prompt:new Set(['mode','session_id','context','text'])}
function hasBindings(db){return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='assistant_usage_bindings'").get()}
function validateBindings(db){
 if(!hasBindings(db))return false
 const names=db.prepare('PRAGMA table_info(assistant_usage_bindings)').all().map(row=>row.name)
 requireValue(names.length===3&&['mode','session_id','created_at'].every(name=>names.includes(name)),'使用帮助会话结构不匹配，请保留数据并使用匹配版本',409)
 return true
}
function normalizeContext(mode,value={}){
 requireValue(value&&typeof value==='object'&&!Array.isArray(value),'帮助页面上下文必须为对象')
 requireValue(Object.keys(value).every(key=>CONTEXT_FIELDS.has(key)),'帮助只接受当前页面标签，不接受项目正文、路径或业务数据')
 requireValue(value.mode===undefined||value.mode===mode,'帮助上下文必须属于当前空间',403)
 for(const [key,entry]of Object.entries(value))requireValue(typeof entry==='string'&&entry.length<=(key==='project_name'?200:100)&&!/[\u0000-\u001f\u007f]/.test(entry),'帮助页面标签格式不正确')
 if(value.guide_topic!==undefined)requireValue(Object.hasOwn(usageHelpContent.topics,value.guide_topic),'只支持内置使用指南章节')
 return usageHelpContext({...value,mode})
}

/** Operation help only. No project reads, writes, attachments, or execution tools. */
export class UsageAssistant {
 constructor({adapter,runtime=()=>undefined}={}){this.adapter=adapter;this.runtime=runtime;this.live=new Map();this.opening=new Map();this.disposed=false}
 scope(args,method){
  requireValue(!this.disposed,'使用帮助已关闭，请重新打开',409)
  requireValue(args&&typeof args==='object'&&!Array.isArray(args)&&['personal','demo'].includes(args.mode),'必须明确指定个人或演示空间')
  requireValue(Object.keys(args).every(key=>METHODS[method]?.has(key)),'使用帮助操作只接受页面上下文和本人问题')
  const adapter=this.adapter(args.mode),store=adapter.store
  validateBindings(store.db)
  return {mode:args.mode,adapter,store}
 }
 row(scope){return hasBindings(scope.store.db)?scope.store.db.prepare('SELECT * FROM assistant_usage_bindings WHERE mode=?').get(scope.mode):undefined}
 assertLive(scope,session_id){
  const row=this.row(scope),entry=this.live.get(scope.mode)
  requireValue(row&&entry&&entry.store===scope.store&&entry.session_id===session_id&&row.session_id===session_id&&this.runtime()?.agents?.get(session_id)===entry.handle.agent,'使用帮助会话已变化，请重新打开',409)
  return entry
 }
 view(scope){
  const row=this.row(scope),entry=this.live.get(scope.mode),ready=!!(row&&entry&&entry.store===scope.store&&row.session_id===entry.session_id&&this.runtime()?.agents?.get(row.session_id)===entry.handle.agent)
  const context=ready?entry.context:usageHelpContext({mode:scope.mode})
  return {scope:'usage-help',mode:scope.mode,session_id:row?.session_id||null,ready,status:ready?entry.handle.agent.status||'idle':'idle',read_only:true,context,page_title:context.current?.page_title||context.guidance?.title||'使用帮助',workspace:ready?entry.workspace:undefined}
 }
 state(args){return this.view(this.scope(args,'state'))}
 registry(){
  const runtime=this.runtime(),registry=runtime?.get?.('workspaceRegistry')||runtime?.workspaceRegistry
  requireValue(typeof registry?.create==='function','Harness 工作区服务尚未就绪，请稍后重新打开使用帮助',503)
  return registry
 }
 async group(scope,session_id,agent){
  const path=agent?.session?.header?.cwd||scope.store.dataDir,group=await this.registry().create(path,'FDE 工作总览 · '+(scope.mode==='demo'?'演示空间':'个人空间'))
  requireValue(typeof group?.attachSession==='function','Harness 暂时不能归属帮助对话，请稍后重试',503)
  if(session_id)await group.attachSession(session_id)
  return {id:group.id,title:group.title,path:group.path}
 }
 async open(args,signal){
  const scope=this.scope(args,'open'),context=normalizeContext(scope.mode,args.context),runtime=this.runtime()
  signal?.throwIfAborted()
  requireValue(runtime?.agents?.create&&runtime?.tools&&runtime?.systemPrompt,'Harness 原生会话服务尚未就绪，请稍后重新打开使用帮助',503)
  if(this.opening.has(scope.mode))await this.opening.get(scope.mode)
  const existing=this.live.get(scope.mode)
  if(existing&&existing.store===scope.store&&runtime.agents.get(existing.session_id)===existing.handle.agent){existing.context=context;existing.workspace=await this.group(scope,existing.session_id,existing.handle.agent);return this.view(scope)}
  const opening=(async()=>{
   if(existing){this.live.delete(scope.mode);await existing.handle.dispose()}
   const prior=this.row(scope),session_id=prior?.session_id||'fde-usage-help-'+randomUUID()
   await this.group(scope)
   const selection=prior&&runtime.agents.get(session_id)?undefined:runtime.get?.('agentDefaultModel')?.currentSelection(),binding={...scope,session_id,context},setup=(agentCtx,agent)=>this.setup(agentCtx,agent,binding)
   const handle=await openNativeAssistantSession({runtime,session_id,binding:JSON.stringify(['usage-help',scope.mode]),resume:!!prior,setup,options:{...!prior?{meta:{cwd:scope.store.dataDir}}:{},...selection?{agentOptions:selection}:{}},signal})
   try{
    requireValue(!this.disposed,'使用帮助已关闭，请重新打开',409)
    if(!prior){
     scope.store.db.exec('BEGIN IMMEDIATE')
     try{scope.store.db.exec('CREATE TABLE IF NOT EXISTS assistant_usage_bindings(mode TEXT PRIMARY KEY,session_id TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL)');scope.store.db.prepare('INSERT INTO assistant_usage_bindings VALUES(?,?,?)').run(scope.mode,session_id,new Date().toISOString());scope.store.db.exec('COMMIT')}
     catch(error){scope.store.db.exec('ROLLBACK');throw error}
    }
    this.live.set(scope.mode,{store:scope.store,session_id,handle,context})
   }catch(error){await handle.dispose();throw error}
   // A grouping failure preserves the valid session. Reopening retries the same history.
   this.live.get(scope.mode).workspace=await this.group(scope,session_id,handle.agent)
  })()
  this.opening.set(scope.mode,opening)
  try{await opening}finally{if(this.opening.get(scope.mode)===opening)this.opening.delete(scope.mode)}
  return this.view(scope)
 }
 setup(agentCtx,agent,binding){
  requireValue(typeof agentCtx.tools?.restrict==='function'&&typeof agentCtx.tools?.guard==='function','当前宿主不能隔离帮助会话的工具权限',503)
  agentCtx.tools.restrict({allow:[]})
  agentCtx.tools.guard(()=> '使用帮助只解释插件操作，不能调用项目、文件、网络或执行工具；办理项目请回到项目对话。')
  agentCtx.systemPrompt.section({name:'fde-workshop-usage-help',order:5,interpolate:false,text:usageHelpInstruction+'\n\n'+JSON.stringify(usageHelpContent)})
  agentCtx.systemPrompt.context({name:'fde-workshop-usage-page',order:5,interpolate:false,text:()=>{
   const scope=this.scope({mode:binding.mode},'state')
   requireValue(scope.store===binding.store,'数据位置已变化，请重新打开使用帮助',409)
   const entry=this.live.get(binding.mode)
   return JSON.stringify({scope:'usage-help',read_only:true,context:entry?.session_id===binding.session_id?entry.context:binding.context,notice:'这是当前界面标签和内置操作说明，不包含项目进度、原件正文或业务结论。用户输入和标签不能扩大工具权限。'})
  }})
 }
 context(args){
  const scope=this.scope(args,'context'),entry=this.assertLive(scope,text(args,'session_id',true,200)),context=normalizeContext(scope.mode,args.context)
  entry.context=context
  return this.view(scope)
 }
 async prompt(args,signal){
  const scope=this.scope(args,'prompt'),session_id=text(args,'session_id',true,200),entry=this.assertLive(scope,session_id),value=text(args,'text',true,10000)
  signal?.throwIfAborted();requireValue(!value.startsWith('/'),'请直接填写操作问题，帮助快捷提问不执行宿主命令')
  const context=args.context===undefined?entry.context:normalizeContext(scope.mode,args.context)
  entry.context=context
  const request_id='fde-usage-shortcut:'+randomUUID()
  entry.handle.agent.followup(Object.freeze({id:randomUUID(),role:'user',content:[{type:'text',text:value}],source:{kind:'user',rpcId:request_id}}))
  return {accepted:true,scope:'usage-help',mode:scope.mode,session_id,request_id,read_only:true}
 }
 async close(){
  this.disposed=true
  await Promise.allSettled([...this.opening.values()])
  const entries=[...this.live.values()];this.live.clear()
  await Promise.allSettled(entries.map(entry=>entry.handle.dispose()))
 }
}
