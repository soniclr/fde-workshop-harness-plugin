import {requireValue} from './store.js'

// Survive a plugin module reload while the host still owns the same Agent object.
// This map owns only our scoped contributions, never the host's Agent lifetime.
const registryKey=Symbol.for('fde-workshop.native-assistant-leases.v1')
const policies=globalThis[registryKey]??=new WeakMap()
const unavailable='此助手会话尚未连接到工作台，请从 FDE Workshop 重新打开；当前不能调用工具。'

// A retained or resumed agent can still be archived. Harness accepts its
// followup into the inbox, then rejects the turn before user/message.
// Only call this after validating an explicit submission, never on open/poll.
const restoring=new WeakMap()
export function restoreForSubmission(runtime,agent,signal){
  const registry=runtime?.get?.('workspaceRegistry')||runtime?.workspaceRegistry
  const archived=()=>registry?.archivedSessionIds?.includes(agent.id)
  // The registry can publish the new list before its save has finished.
  if(!restoring.has(agent)&&!archived())return
  signal?.throwIfAborted()
  const message='当前 Harness 会话已归档，未能恢复。请在 Harness 的已归档会话中恢复原对话后再试。'
  requireValue(typeof registry.unarchiveSession==='function',message,409)
  if(!restoring.has(agent)){
    const operation=Promise.resolve().then(()=>{
      requireValue(runtime.agents.get(agent.id)===agent,'原助手会话已变化，请重新打开',409)
      return registry.unarchiveSession(agent.id)
    }).finally(()=>restoring.delete(agent))
    restoring.set(agent,operation)
  }
  return restoring.get(agent).then(()=>{
    signal?.throwIfAborted()
    requireValue(!archived(),message,409)
    requireValue(runtime.agents.get(agent.id)===agent,'原助手会话已变化，请重新打开',409)
  },()=>requireValue(false,message,409))
}

function install(agent,ctx,{runtime,session_id,binding,setup,borrowed}){
  requireValue(agent?.id===session_id&&(!borrowed||agent.session?.id===session_id),'原生会话身份不匹配，请重新打开原会话',409)
  if(borrowed){
    requireValue(runtime.agents.get(session_id)===agent,'原生会话已变化，请重试连接',409)
    requireValue(agent.status==='idle','原生会话正在运行，请等本次处理结束后重试连接',409)
  }
  requireValue(['restrict','guard','register'].every(name=>typeof ctx?.tools?.[name]==='function')&&['section','context'].every(name=>typeof ctx?.systemPrompt?.[name]==='function'),'当前宿主不能安全接入已保存的助手会话，请更新宿主后重试',503)
  let policy=policies.get(agent)
  requireValue(!policy||policy.binding===binding,'此原生会话已绑定其他项目或角色，请回到原会话',409)
  requireValue(!policy?.lease,'此助手会话已由另一个工作台连接，请关闭原工作台连接后重试',409)
  if(!policy){
    policy={binding,lease:null,guarded:false,restricted:false}
    policies.set(agent,policy)
  }
  // Install the absolute execution guard first. A partial setup or later unload
  // must not expose host shell/filesystem tools, including same-scope tools.
  if(!policy.guarded){
    const dispose=ctx.tools.guard(execution=>policy.lease?.ready?policy.lease.guard(execution):unavailable)
    requireValue(!borrowed||typeof dispose==='function','宿主不能安全隔离助手工具，请更新宿主后重试',503)
    policy.guarded=true
  }
  if(!policy.restricted){const dispose=ctx.tools.restrict({allow:[]});requireValue(!borrowed||typeof dispose==='function','宿主不能安全隔离助手工具，请更新宿主后重试',503);policy.restricted=true}
  let draining
  const lifetime=new AbortController(),disposers=[],pending=new Set(),lease={agent,ready:false,guard:()=>unavailable,guardInstalled:false,dispose(){
    if(draining)return draining
    if(policy.lease!==lease)return Promise.resolve()
    lease.ready=false;policy.lease=null
    lifetime.abort()
    for(const dispose of disposers.splice(0).reverse())try{dispose()}catch{}
    // A host-owned Agent keeps running. Drain only our already-started async
    // tools before the coordinator is allowed to close/migrate its database.
    return draining=Promise.allSettled([...pending])
  }}
  policy.lease=lease
  const capture=(service,method)=>(...args)=>{
    requireValue(policy.lease===lease,'助手连接已变化，请重新打开',409)
    const dispose=service[method](...args)
    requireValue(!borrowed||typeof dispose==='function','宿主不能独立清理助手扩展，请更新宿主后重新打开原会话',503)
    if(typeof dispose==='function')disposers.push(dispose)
    return dispose
  }
  const toolScope=new Proxy(ctx.tools,{get(target,key){
    if(key==='register')return (tool,...options)=>capture(target,'register')({...tool,execute(...args){
      if(policy.lease!==lease||!lease.ready)return Promise.reject(Object.assign(new Error('助手连接已关闭或变化，请重新打开'),{status:409}))
      const result=tool.execute.apply(tool,args)
      if(result&&typeof result.then==='function'){
        const promise=Promise.resolve(result);pending.add(promise)
        promise.then(()=>pending.delete(promise),()=>pending.delete(promise))
      }
      return result
    }},...options)
    if(key==='restrict')return ()=>()=>{}
    if(key==='guard')return guard=>{requireValue(policy.lease===lease&&typeof guard==='function','助手工具守卫无效',503);lease.guard=guard;lease.guardInstalled=true;return ()=>{}}
    const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value
  }})
  const promptScope=new Proxy(ctx.systemPrompt,{get(target,key){
    if(key==='section'||key==='context')return capture(target,key)
    const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value
  }})
  const facade=new Proxy(ctx,{get(target,key){
    if(key==='tools')return toolScope
    if(key==='systemPrompt')return promptScope
    if(key==='get')return name=>{
      const service=target.get?.(name)
      if(name!=='skills'||!service?.register)return service
      return new Proxy(service,{get(registry,key){if(key==='register')return capture(registry,'register');const value=Reflect.get(registry,key,registry);return typeof value==='function'?value.bind(registry):value}})
    }
    const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value
  }})
  try{
    const result=setup(facade,agent,lifetime.signal)
    // Native publication is asynchronous, but attaching scoped protections must
    // finish in one turn so an unrelated host turn cannot run in between.
    if(result&&typeof result.then==='function'){result.catch?.(()=>{});requireValue(false,'助手扩展必须同步接入，请更新插件后重试',503)}
    requireValue(lease.guardInstalled,'助手工具守卫未安装',503)
    if(borrowed)requireValue(runtime.agents.get(session_id)===agent&&agent.status==='idle','原生会话已变化或正在运行，请稍后重试连接',409)
    lease.ready=true
    return lease
  }catch(error){lease.dispose();throw error}
}

/** Recover only a persisted exact binding; a borrowed handle cannot dispose the Agent. */
export async function openNativeAssistantSession({runtime,session_id,binding,setup,resume=false,options={},signal}){
  signal?.throwIfAborted()
  const borrow=agent=>{
    signal?.throwIfAborted()
    const lease=install(agent,agent.ctx,{runtime,session_id,binding,setup,borrowed:true})
    return {agent,borrowed:true,async dispose(){await lease.dispose()}}
  }
  const resident=resume&&runtime.agents.get(session_id)
  if(resident)return borrow(resident)
  requireValue(typeof runtime.agents[resume?'resume':'create']==='function','当前宿主不能恢复已保存的助手会话',503)
  let lease,handle
  try{
    handle=await runtime.agents[resume?'resume':'create']({...options,...resume?{resumeSessionId:session_id}:{sessionId:session_id},setup:(ctx,agent)=>{lease=install(agent,ctx,{runtime,session_id,binding,setup,borrowed:false})},signal})
  }catch(error){
    lease?.dispose()
    signal?.throwIfAborted()
    // The host can resume the persisted chat while our resume is in flight.
    const concurrent=resume&&runtime.agents.get(session_id)
    if(concurrent&&concurrent!==lease?.agent)return borrow(concurrent)
    throw error
  }
  try{signal?.throwIfAborted();requireValue(lease?.agent===handle?.agent,'宿主未完成助手会话接入，请重试',503)}
  catch(error){lease?.dispose();await handle?.dispose?.();throw error}
  let disposal
  return {agent:handle.agent,borrowed:false,dispose(){
    if(!disposal){
      const drained=lease.dispose()
      disposal=Promise.allSettled([Promise.resolve().then(()=>handle.dispose()),drained]).then(results=>{const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason})
    }
    return disposal
  }}
}
