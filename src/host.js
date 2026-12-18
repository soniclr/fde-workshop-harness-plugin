import { WorkshopError } from './store.js'
import { ProjectFiles } from './project-files.js'
import { Importer } from './import.js'
import { Workspaces } from './workspace.js'
import { StorageLocations } from './storage-locations.js'
import { listLocations } from './data-services.js'
import { ProjectAssistant } from './project-assistant.js'
import { WorkspaceAssistant } from './workspace-assistant.js'
import { UsageAssistant } from './usage-assistant.js'
import { toolName } from './agent-kit.js'
import {portfolioCommercial} from './commercial-records.js'
import {createHash} from 'node:crypto'

export const name = 'fde-workshop-harness'
// Use the Host's existing server and admission; never create a listening server.
export const inject = ['connection','webServer']
export const CHANNEL = '/fde-workshop'
// Dispatch and native transport use the same exact project-assistant methods.
const PROJECT_ASSISTANT_OPERATIONS=Object.freeze({'assistant.open':'open','assistant.session':'session','assistant.state':'state','assistant.prompt':'prompt','assistant.continue':'continueInChat','assistant.sources':'sources','assistant.sources.revoke':'revokeSources','assistant.recheck':'recheck','assistant.apply':'apply','assistant.reject':'reject','assistant.confirm':'confirm'})
const hostService=(ctx,name)=>typeof ctx?.get==='function'?ctx.get(name)??ctx[name]:ctx?.[name]
const missingHostInterface=name=>'当前 Harness 宿主缺少必要接口 '+name+'，无法连接 FDE Workshop；请检查宿主服务是否已启用。'

export function readForAssistant(store,args={}) {
  const snapshot=store.snapshot()
  const projects=snapshot.projects.filter(p=>!p.archived)
  if(!args.project_id)return {commercial:portfolioCommercial(projects.map(p=>p.commercial_summary)),projects:projects.map(p=>({id:p.id,name:p.name,revision:p.revision,context:p.context,commercial_summary:p.commercial_summary,open_tasks:p.tasks.filter(t=>!['已完成','取消'].includes(t.status))})),notice:'只读管理记录；不代表实际执行、客户批准或采用。'}
  const project=projects.find(p=>p.id===args.project_id)
  if(!project)throw new WorkshopError('项目不存在或已移除',404)
  const {root,activity,...value}=project
  value.recent_progress_notes=activity.filter(entry=>entry.type==='project.note').slice(-20).map(entry=>entry.after_value)
  return {project:value,notice:'资料引用为用户登记，未读取外部原件。需要修改时，请在 FDE Workshop 页面逐项核对后保存。'}
}

// A focus check must not enumerate files or rebuild every project's projections.
// The pending queue can change without a business revision (including a reject).
function syncStatus({store:{db},mode}) {
  const projects=db.prepare('SELECT id,revision FROM projects WHERE archived=0 ORDER BY created_at,id').all()
  const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('assistant_candidates','attention_lifecycle')").all().map(row=>row.name))
  const pending=createHash('sha256'),attention=createHash('sha256').update(new Date(Date.now()+8*3600000).toISOString().slice(0,10))
  if(tables.has('assistant_candidates')){
    for(const row of db.prepare(`SELECT c.id,c.revision FROM assistant_candidates c JOIN projects p ON p.id=c.project_id
      WHERE c.mode=? AND c.status='pending' AND p.archived=0 ORDER BY c.rowid`).iterate(mode))pending.update(JSON.stringify(row))
  }
  if(tables.has('attention_lifecycle')){
    for(const row of db.prepare(`SELECT a.rowid,a.snoozed_until FROM attention_lifecycle a JOIN projects p ON p.id=a.project_id
      WHERE a.mode=? AND a.state='snoozed' AND a.snoozed_until>? AND p.archived=0 ORDER BY a.rowid`).iterate(mode,Date.now()))attention.update(JSON.stringify(row))
  }
  const attention_token=attention.digest('hex')
  return {mode,projects,attention_token,pending_token:pending.update(attention_token).digest('hex')}
}

/** Runs inside the Harness Host; no server, subprocess or model credentials. */
export function createDispatcher(source,{runtime=()=>undefined}={}) {
  const locations=source instanceof StorageLocations ? source : null
  let boundStore, files, importer, workspace, projectAssistant, workspaceAssistant, usageAssistant, assistantDrain=Promise.resolve()
  function retireAssistant(){
    const previous=[projectAssistant,workspaceAssistant,usageAssistant].filter(Boolean);projectAssistant=undefined;workspaceAssistant=undefined;usageAssistant=undefined
    if(previous.length)assistantDrain=Promise.allSettled([assistantDrain,...previous.map(service=>service.close())]).then(()=>{})
    return assistantDrain
  }
  function assistantAdapter(mode){
    const current=services()
    workspace??=new Workspaces(current,{demoBaseDir:locations?locations.status().default_data_dir:current.dataDir})
    return workspace.adapter(mode)
  }
  function services() {
    const store=locations ? locations.store : source
    if(!store)throw new WorkshopError(locations.status().error || '个人数据目录不可用，请在存储设置中检查原位置',409)
    if(boundStore!==store) {
      retireAssistant()
      workspace?.close(); workspace=undefined
      boundStore=store; files=new ProjectFiles(store.dataDir); importer=new Importer(store)
    }
    return store
  }
  const execute=async (endpoint,payload={},signal,peer) => {
    try {
      if(peer?.principal?.kind!=='owner')throw new WorkshopError('仅当前 Harness 宿主所有者可访问工作台',403)
      if(signal?.aborted)throw new WorkshopError('请求已取消，请刷新核对记录',409)
      if(!payload || typeof payload!=='object' || Array.isArray(payload))throw new WorkshopError('请求内容必须是对象')
      if(JSON.stringify(payload).length>1024*1024)throw new WorkshopError('请求内容过长',413)
      if(endpoint.startsWith('storage.')) {
        if(!locations)throw new WorkshopError('此宿主未启用数据位置设置',409)
        let value
        if(endpoint==='storage.status')value=locations.status()
        else if(endpoint==='storage.preview')value=locations.preview(payload)
        else if(endpoint==='storage.confirm') {
          await retireAssistant()
          value=locations.confirm(payload)
          workspace?.close(); workspace=undefined; boundStore=undefined
        }
        else if(endpoint==='storage.backups')value=locations.listBackups(payload)
        else if(endpoint==='storage.bundle.preview')value=locations.previewBundle(payload)
        else if(endpoint==='storage.bundle.confirm')value=locations.confirmBundle(payload)
        else if(endpoint==='storage.restore.preview')value=locations.previewRestore(payload)
        else if(endpoint==='storage.restore.confirm') {await retireAssistant();value=locations.confirmRestore(payload);workspace?.close();workspace=undefined;boundStore=undefined}
        else if(endpoint==='storage.reload') { locations.reload(); value=locations.status() }
        else throw new WorkshopError('不支持的数据位置操作',404)
        return {ok:true,value}
      }
      if(endpoint==='locations.list')return {ok:true,value:listLocations(payload)}
      const store=services()
      if(endpoint.startsWith('help.')){
        await assistantDrain
        const operation={'help.open':'open','help.state':'state','help.context':'context','help.prompt':'prompt'}[endpoint]
        if(!operation)throw new WorkshopError('不支持的使用帮助操作',404)
        usageAssistant??=new UsageAssistant({runtime,adapter:assistantAdapter})
        return {ok:true,value:await usageAssistant[operation](payload,signal)}
      }
      if(endpoint.startsWith('assistant.workspace.')){
        await assistantDrain
        workspaceAssistant??=new WorkspaceAssistant({runtime,adapter:assistantAdapter})
        const operation={'assistant.workspace.open':'open','assistant.workspace.state':'state','assistant.workspace.prompt':'prompt'}[endpoint]
        if(!operation)throw new WorkshopError('不支持的工作空间助手操作',404)
        return {ok:true,value:await workspaceAssistant[operation](payload,signal)}
      }
      if(endpoint.startsWith('assistant.')&&endpoint!=='assistant.read') {
        await assistantDrain
        projectAssistant??=new ProjectAssistant({runtime,adapter:assistantAdapter})
        const operation=PROJECT_ASSISTANT_OPERATIONS[endpoint]
        if(!operation)throw new WorkshopError('不支持的项目助手操作',404)
        return {ok:true,value:await projectAssistant[operation](payload,signal)}
      }
      let value
      switch(endpoint) {
        case 'web.request':
          workspace??=new Workspaces(store,{demoBaseDir:locations ? locations.status().default_data_dir : store.dataDir})
          value=payload.path==='/api/sync'&&payload.body===undefined?syncStatus(workspace.adapter(payload.mode||'personal')):await workspace.request(payload)
          break
        case 'assistant.read': workspace??=new Workspaces(store,{demoBaseDir:locations ? locations.status().default_data_dir : store.dataDir}); value={...readForAssistant(workspace.adapter(payload.mode||'personal').store,payload),mode:payload.mode||'personal'}; break
        case 'snapshot': value=store.snapshot(); break
        case 'preview': value=store.preview(payload); break
        case 'command': value=store.command(payload); break
        case 'file': value=store.file(payload.project_id,payload.path); break
        case 'export': value=store.export(); break
        case 'backup': value=store.backup(); break
        case 'retry.outputs': value=store.retryOutputs(payload.project_id); break
        case 'project.tree': value=files.tree(store.project(payload.project_id).root); break
        case 'project.initialize.preview': value=files.previewInitialize(payload); break
        case 'project.initialize.confirm': value=files.initialize(payload); break
        case 'project.create.preview': value=files.previewCreate(payload); break
        case 'project.create.confirm': {
          const result=files.create(payload)
          if(result.errors.length) {value=result; break}
          const preview=store.preview({path:result.path})
          value=store.command({type:'project.connect',payload:{token:preview.token,name:result.name}})
          if(result.delivery_endpoint!==undefined){
            const project=value.projects.find(project=>project.root===result.path)
            value=store.command({type:'context.update',project_id:project.id,revision:project.revision,payload:{delivery_endpoint:result.delivery_endpoint}})
          }
          break
        }
        case 'project.rebind.preview': value=store.previewRebind(payload); break
        case 'project.rebind.confirm': value=store.rebind(payload); break
        case 'import.preview': value=importer.preview(payload); break
        case 'import.confirm': value=importer.commit(payload); break
        case 'import.history': value=store.importHistory(payload.project_id); break
        default: throw new WorkshopError('不支持的工作台操作',404)
      }
      return {ok:true,value}
    } catch(error) {
      const known=error instanceof WorkshopError || Number.isInteger(error.status)
      const assistantEndpoint=Object.hasOwn(PROJECT_ASSISTANT_OPERATIONS,endpoint)||/^assistant\.workspace\.(open|state|prompt)$/.test(endpoint)||/^help\.(open|state|context|prompt)$/.test(endpoint)
      const fallback=assistantEndpoint
        ? endpoint.endsWith('.open')
          ? '暂时无法连接 Harness 对话，请重试连接；已有项目和对话无需重新创建。'
          : '助手操作暂未完成，请重新打开对话并核对最新状态后再试。'
        : '工作台操作失败，请保留数据并核对文件权限或数据库状态'
      return {ok:false,error:{code:String(known?error.status:500),message:known?error.message:fallback,details:{}}}
    }
  }
  // Drain old requests before switching stores so no page writes through a stale adapter.
  let pending=Promise.resolve(),closed=false,disposal
  const dispatch=(...args)=> {
    if(closed)return Promise.resolve({ok:false,error:{code:'409',message:'工作台连接已关闭，请重新打开插件',details:{}}})
    const result=pending.then(()=>execute(...args));pending=result.catch(()=>{});return result
  }
  dispatch.dispose=()=>{
    if(!disposal){closed=true;disposal=pending.then(async()=>{await retireAssistant();workspace?.close()})}
    return disposal
  }
  return dispatch
}
export function createTransport(ctx,dispatch) {
  return async (req,res) => {
    const send=(status,value)=> { res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}); res.end(JSON.stringify(value)) }
    let rpcId='invalid-request'
    try {
      const connection=hostService(ctx,'connection')
      if(typeof connection?.admit!=='function')return send(503,{message:missingHostInterface('connection.admit')})
      const admission=connection.admit(req)
      if('rejection' in admission)return send(admission.rejection,{message:'请先连接当前 Harness 宿主'})
      const path=new URL(req.url,'http://localhost').pathname
      const endpoint=path.startsWith(CHANNEL+'/')?path.slice(CHANNEL.length+1):''
      if(req.method!=='POST' || !Object.hasOwn(PROJECT_ASSISTANT_OPERATIONS,endpoint) && !/^(web\.request|help\.(?:open|state|context|prompt)|assistant\.(?:read|workspace\.(?:open|state|prompt))|locations\.list|snapshot|preview|command|file|export|backup|storage\.(?:status|preview|confirm|reload|backups|(?:restore|bundle)\.(?:preview|confirm))|retry\.outputs|project\.(?:tree|(?:initialize|create|rebind)\.(?:preview|confirm))|import\.(?:preview|confirm|history))$/.test(endpoint))return send(404,{message:'接口不存在'})
      if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')return send(415,{message:'请求应为JSON'})
      let size=0; const chunks=[]
      for await(const part of req) { const chunk=Buffer.from(part); size+=chunk.length; if(size>1024*1024)throw new WorkshopError('请求内容过长',413); chunks.push(chunk) }
      const message=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
      if(!message || typeof message!=='object' || message.type!=='client-request' || typeof message.rpcId!=='string' || message.rpcId.length>200 || message.method!==endpoint)throw new WorkshopError('无效的宿主RPC请求')
      rpcId=message.rpcId
      const result=await dispatch(endpoint,message.payload,undefined,admission.peer)
      send(200,{type:'server-response',rpcId,result})
    } catch(error) {
      send(200,{type:'server-response',rpcId,result:{ok:false,error:{code:String(error.status || 400),message:error instanceof WorkshopError?error.message:'请求格式无效',details:{}}}})
    }
  }
}
export function apply(ctx,config={}) {
  if(typeof ctx?.effect!=='function')throw new WorkshopError(missingHostInterface('ctx.effect'),503)
  const webServer=hostService(ctx,'webServer'),connection=hostService(ctx,'connection')
  const rpc=connection?.rpc,standardRpc=typeof rpc?.handle==='function'
  if(typeof webServer?.register!=='function')throw new WorkshopError(missingHostInterface('webServer.register'),503)
  if(!standardRpc&&typeof connection?.admit!=='function')throw new WorkshopError(missingHostInterface('connection.rpc.handle 或 connection.admit'),503)
  const locations=new StorageLocations({lockedDataDir:config.dataDir || process.env.FDE_WORKSHOP_DATA_DIR})
  // Prefer the Host's authenticated RPC channel and its wire protocol. Hosts
  // without that registration API can use the admitted transport fallback.
  let assistantRuntime
  const dispatcher=createDispatcher(locations,{runtime:()=>assistantRuntime})
  ctx.effect(()=>async()=>{await dispatcher.dispose();locations.close()},'drain assistants before closing FDE Workshop SQLite')
  ctx.effect(()=>standardRpc?rpc.handle(CHANNEL,dispatcher):webServer.register({kind:'prefix',path:CHANNEL,handler:createTransport(ctx,dispatcher)}),'FDE Workshop native RPC')
  if(typeof ctx.inject==='function')ctx.inject(['agents','tools','systemPrompt','workspaceRegistry'],scope=>{
    assistantRuntime=scope
    return ()=>{if(assistantRuntime===scope)assistantRuntime=undefined}
  })
  // Optional: use the current Harness conversation's model and tools registry.
  // No writes or external-file access are exposed to the assistant.
  if(typeof ctx.inject==='function')ctx.inject(['tools'],scope=>{
    const tools=hostService(scope,'tools')
    if(typeof tools?.register!=='function')return
    return tools.register({
    name:toolName('host.read'),
    description:'只读查看指定个人或演示空间的 FDE Workshop 管理记录。请按用户当前空间传mode，省略时为个人空间；无project_id时列项目。管理登记不证明实际执行或客户批准，不能修改记录或读取外部原件。',
    parameters:{type:'object',properties:{mode:{type:'string',enum:['personal','demo'],description:'必须与用户当前工作台空间一致。'},project_id:{type:'string',description:'先从当前空间列表取得标识；省略时列出项目。'}},additionalProperties:false},
    output:{schema:{type:'object'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec) {
      exec?.signal?.throwIfAborted()
      if(!args || typeof args!=='object' || Array.isArray(args) || Object.keys(args).some(k=>!['project_id','mode'].includes(k)) || args.project_id!==undefined && typeof args.project_id!=='string' || args.mode!==undefined && !['personal','demo'].includes(args.mode))throw new WorkshopError('工具输入只接受可选 project_id 与个人/演示 mode')
      const result=await dispatcher('assistant.read',args,exec?.signal,{principal:{kind:'owner'}})
      if(!result.ok)throw new WorkshopError(result.error.message,Number(result.error.code))
      return result.value
    },
    })
  })
}
export default {name,inject,apply}
