import {randomUUID,createHash} from 'node:crypto'
import {requireValue,text} from './store.js'
import {readWorkspace} from './workspace-insights.js'
import {readAssistantReviewQueue} from './assistant-review-queue.js'
import {agentSkill,agentReference,toolName,registerAgentSkills} from './agent-kit.js'
import {openNativeAssistantSession} from './native-assistant-session.js'
import {workspaceIntake} from './workspace-intake.js'

const PROFILE=Object.freeze({id:'workshop-workspace',name:'工作空间助手',description:'只读查询当前空间全部项目、跨项目行动、等待与决定和工作回顾。',read_only:true,provider:'FDE Workshop'})
const FIELDS={
  view:{type:'string',enum:['overview','projects','actions','attention','review','period_review','inbox','matters','assistant_review','commercial'],description:'period_review按上海登记日期查完整周期事实（可传start_date/end_date）；commercial经营；overview总览；projects项目；actions行动；attention等待；review累计回顾；inbox待处理；matters完整事项；assistant_review待核候选。全局只读，不能批准或保存报告。'},
  start_date:{type:'string',description:'仅period_review，上海登记开始日期YYYY-MM-DD，含当日；省略默认本周。'},
  end_date:{type:'string',description:'仅period_review，上海登记结束日期YYYY-MM-DD，含当日；登记日不等于实际发生日期。'},
  attention_scope:{type:'string',enum:['active','snoozed','all'],description:'仅inbox使用：默认active是当前待处理，snoozed查本人暂放24小时的事项，all查看两者；风险与原记录不会被稍后操作改写。'},
  query:{type:'string',maxLength:500,description:'选填的实际业务关键词。统计全部项目或查完整清单时省略；不要传整句问题或项目、状态等类别词。'},
  project_id:{type:'string',description:'选填的项目筛选；从本空间查询结果取得。省略则统计当前空间全部未归档项目，不表示更改当前写入项目。'},
  status:{type:'string',description:'选填的具体事项状态，例如待处理、受阻或待确认。'},
  owner:{type:'string',description:'选填的已登记负责人；assistant_review不登记负责人，请省略。'},stage:{type:'string',description:'选填的项目人工登记阶段。'},
  offset:{type:'integer',minimum:0,description:'明细起点，默认0；用返回的next_offset继续读取。'},
  limit:{type:'integer',minimum:1,maximum:100,description:'每页明细数，默认30；计数始终按全部匹配记录计算。'},
}
export const WORKSPACE_READING_INSTRUCTIONS=agentReference('workspace_reading')

export function workspaceReadTool(mode,execute,{intake=false}={}){
  const fields=intake?{...FIELDS,view:{...FIELDS.view,enum:['project_intake',...FIELDS.view.enum],description:'新建或接入项目先查 project_intake，核对当前对话可预览的草稿，不接收名称或路径。'+FIELDS.view.description}}:FIELDS
  return {name:toolName('workspace.read'),description:'只读查询当前空间全部项目及跨项目统计，对应工作总览、全部项目、本期目标缺项、待我处理、完整事项、助手待核对、行动与回顾。交付终点必须按delivery_agreement.endpoint回答；待明确时不能把业务目标句当作已约定终点。mode固定；project_id只用于可选筛选，查全空间时必须省略。统计计数不受分页限制。助手待核对只提供原项目会话接续，不能在全局批准。不能修改记录、执行SQL或读取外部原件。',
    parameters:{type:'object',properties:{mode:{type:'string',enum:['personal','demo']},...fields},required:['mode'],additionalProperties:false},
    output:{schema:{type:'object'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec){
      exec?.signal?.throwIfAborted()
      requireValue(args&&typeof args==='object'&&!Array.isArray(args)&&args.mode===mode,'仅可查询绑定的当前空间',403)
      requireValue(Object.keys(args).every(key=>key==='mode'||Object.hasOwn(FIELDS,key)),'工作空间查询只接受明确的分类、筛选与分页字段')
      const {mode:_,...query}=args
      if(query.view==='project_intake')requireValue(intake&&Object.keys(query).length===1,'请在工作总览中仅查询当前对话的添加项目草稿')
      return {scope:'workspace',mode,...await execute(query,exec)}
    },
  }
}

const instruction=agentSkill('fde-workspace-review').content

// Only the user's own words can prefill the owner's form. This has no
// filesystem side effects and gives the model no path or creation tool.
function intakeFor(agent){
  return workspaceIntake(agent?.session?.deriveMessages?.()||[])
}

/** Mode-bound native read-only chat; never invents a project to own global state. */
export class WorkspaceAssistant {
  constructor({adapter,runtime=()=>undefined}={}){this.adapter=adapter;this.runtime=runtime;this.live=new Map();this.opening=new Map();this.stores=new WeakSet();this.disposed=false}
  scope(args){
    requireValue(!this.disposed,'工作空间助手已关闭，请重新打开',409)
    requireValue(args&&typeof args==='object'&&!Array.isArray(args)&&['personal','demo'].includes(args.mode),'必须明确指定个人或演示空间')
    requireValue(args.project_id===undefined||args.project_id===null||args.project_id==='','工作空间会话不接受绑定某个项目',400)
    const adapter=this.adapter(args.mode),store=adapter.store
    if(!this.stores.has(store)){
      store.db.exec('CREATE TABLE IF NOT EXISTS assistant_workspace_bindings(mode TEXT PRIMARY KEY,session_id TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL)')
      this.stores.add(store)
    }
    return {mode:args.mode,adapter,store}
  }
  row(scope){return scope.store.db.prepare('SELECT * FROM assistant_workspace_bindings WHERE mode=?').get(scope.mode)}
  assertLive(scope,session_id){
    const entry=this.live.get(scope.mode),row=this.row(scope)
    requireValue(entry&&row&&row.session_id===session_id&&entry.store===scope.store&&entry.session_id===session_id&&this.runtime()?.agents?.get(session_id)===entry.handle.agent,'工作空间助手会话已失效，请重新打开',409)
    return entry
  }
  summary(scope){
    const value=readWorkspace(scope.store,{view:'overview'},{mode:scope.mode})
    return {name:'全部项目 · 工作总览',...value,scope:'workspace',mode:scope.mode}
  }
  currentHandoff(scope,entry){
    const value=entry?.handoff
    if(!value||!scope.store.db.prepare('SELECT id FROM projects WHERE id=? AND archived=0').get(value.project_id))return null
    if(value.kind!=='assistant_review')return value
    const row=readAssistantReviewQueue(scope.store,{mode:scope.mode,project_id:value.project_id,candidate_id:value.review.candidate_id,limit:1}).items[0]
    if(!row?.can_resume||row.profile!==value.review.profile||row.session_id!==value.review.session_id)return null
    return {...value,stale:row.stale,can_review:row.can_review,review:{...value.review,revision:row.revision,stale:row.stale},notice:row.unavailable_reason||''}
  }
  state(args){
    const scope=this.scope(args),row=this.row(scope),entry=this.live.get(scope.mode),summary=this.summary(scope)
    const projects=scope.store.db.prepare('SELECT id,revision,archived FROM projects ORDER BY id').all()
    const candidates=scope.store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='assistant_candidates'").get()?scope.store.db.prepare("SELECT c.id,c.project_id,c.revision FROM assistant_candidates c JOIN projects p ON p.id=c.project_id WHERE c.mode=? AND c.status='pending' AND p.archived=0 ORDER BY c.id").all(scope.mode):[]
    const attention=scope.store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='attention_lifecycle'").get()?scope.store.db.prepare('SELECT project_id,kind,record_id,state,fact_signature,snoozed_until FROM attention_lifecycle WHERE mode=? ORDER BY project_id,kind,record_id').all(scope.mode).map(row=>({...row,still_snoozed:row.state==='snoozed'&&row.snoozed_until>Date.now()})):[]
    const token=createHash('sha256').update(JSON.stringify({projects,candidates,attention})).digest('hex')
    const ready=!!(row&&entry&&entry.store===scope.store&&entry.session_id===row.session_id&&this.runtime()?.agents?.get(row.session_id)===entry.handle.agent)
    const project_intake=ready?intakeFor(entry.handle.agent):null
    return {scope:'workspace',mode:scope.mode,project_id:null,project:{id:'',name:'全部项目 · 工作总览'},agent_id:PROFILE.id,active_agent_id:PROFILE.id,agents:[{...PROFILE}],session_id:row?.session_id||null,ready,status:entry?.handle.agent.status||'idle',summary,scope_token:token,project_intake,handoff:project_intake?null:this.currentHandoff(scope,entry),workspace:entry?.workspace,workspace_warnings:[],candidates:[],sources:[]}
  }
  registry(){
    const runtime=this.runtime(),registry=runtime?.get?.('workspaceRegistry')||runtime?.workspaceRegistry
    requireValue(typeof registry?.create==='function','Harness 工作区服务尚未就绪，请稍后重试',503)
    return registry
  }
  async group(scope,session_id,agent){
    // A resumed chat keeps its original header cwd, including after a library move.
    // Register that directory instead of silently retargeting its native history.
    const path=agent?.session?.header?.cwd||scope.store.dataDir
    const group=await this.registry().create(path,'FDE 工作总览 · '+(scope.mode==='demo'?'演示空间':'个人空间'))
    requireValue(typeof group?.attachSession==='function','Harness 工作区暂不能接纳总览对话',503)
    if(session_id)await group.attachSession(session_id)
    return {id:group.id,title:group.title,path:group.path}
  }
  async open(args,signal){
    const scope=this.scope(args),runtime=this.runtime()
    requireValue(runtime?.agents?.create&&runtime?.tools&&runtime?.systemPrompt,'Harness 原生会话服务尚未就绪，请稍后重试',503)
    if(this.opening.has(scope.mode))await this.opening.get(scope.mode)
    const existing=this.live.get(scope.mode)
    if(existing&&existing.store===scope.store&&runtime.agents.get(existing.session_id)===existing.handle.agent){existing.workspace=await this.group(scope,existing.session_id,existing.handle.agent);return this.state(args)}
    const opening=(async()=>{
      if(existing){this.live.delete(scope.mode);await existing.handle.dispose()}
      const prior=this.row(scope),session_id=prior?.session_id||'fde-workspace-'+randomUUID()
      this.registry()
      const selection=prior&&runtime.agents.get(session_id)?undefined:runtime.get?.('agentDefaultModel')?.currentSelection(),setup=(agentCtx,agent)=>this.setup(agentCtx,agent,{...scope,session_id})
      const handle=await openNativeAssistantSession({runtime,session_id,binding:JSON.stringify(['workspace',scope.mode]),resume:!!prior,setup,options:{...!prior?{meta:{cwd:scope.store.dataDir}}:{},...selection?{agentOptions:selection}:{}},signal})
      try{
        requireValue(!this.disposed,'工作空间助手已关闭',409)
        if(!prior)scope.store.db.prepare('INSERT INTO assistant_workspace_bindings VALUES(?,?,?)').run(scope.mode,session_id,new Date().toISOString())
        this.live.set(scope.mode,{store:scope.store,session_id,handle})
      }catch(error){await handle.dispose();throw error}
      this.live.get(scope.mode).workspace=await this.group(scope,session_id,handle.agent)
    })()
    this.opening.set(scope.mode,opening)
    try{await opening}finally{if(this.opening.get(scope.mode)===opening)this.opening.delete(scope.mode)}
    return this.state(args)
  }
  setup(agentCtx,agent,binding){
    const tool=workspaceReadTool(binding.mode,args=>{
      const scope=this.scope({mode:binding.mode})
      requireValue(scope.store===binding.store,'数据位置已变化，请重新打开工作空间助手',409)
      const entry=this.assertLive(scope,binding.session_id)
      // Harness can assemble the turn context before appending its user
      // message. Resolve this against the live turn when the tool runs.
      if(args.view==='project_intake'){
        const draft=intakeFor(entry.handle.agent)
        const project_intake=draft&&{kind:draft.kind,name_provided:!!draft.name,path_provided:!!draft.path}
        const next=!draft?'请了解本人要新建项目还是接入已有文件夹。'
          :draft.kind==='create'&&!draft.name?'只问项目名，已知位置不用再填。'
          :!draft.path?'请在输入框旁点「选择文件夹」选取'+(draft.kind==='create'?'存放位置。':'已有项目目录。')
          :draft.kind==='create'?'请在输入框旁点「预览创建」，核对位置和文件，确认后进入项目对话。':'请在输入框旁点「预览接入」，核对目录后确认打开。'
        return {project_intake,next}
      }
      return readWorkspace(scope.store,args,{mode:binding.mode})
    },{intake:true})
    const focus={name:toolName('workspace.focus'),description:'只准备准确接续按钮，不修改项目或自动发消息。普通交办带project_id和用户原request_text；用户要核对已查到的助手候选时，带project_id与candidate_id，系统核对原角色/会话，点击后直接打开原候选审核，不另发起草请求。' ,
      parameters:{type:'object',properties:{mode:{type:'string',enum:['personal','demo']},project_id:{type:'string'},request_text:{type:'string',maxLength:20000},candidate_id:{type:'string',maxLength:200,description:'核对助手候选时填写，必须来自assistant_review查询；不接受模型指定角色、会话或批准。'}},required:['mode','project_id'],additionalProperties:false},
      output:{schema:{type:'object'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
      execute:async(args,exec)=>{
        exec?.signal?.throwIfAborted();requireValue(args&&typeof args==='object'&&args.mode===binding.mode,'只能准备当前绑定空间的项目接续',403)
        requireValue(Object.keys(args).every(key=>['mode','project_id','request_text','candidate_id'].includes(key)),'接续仅接受准确项目与原交办文字')
        const scope=this.scope({mode:binding.mode});requireValue(scope.store===binding.store,'数据位置已变化，请重新打开工作空间助手',409)
        const entry=this.assertLive(scope,binding.session_id),id=text(args,'project_id',true,100),project=scope.store.project(id)
        requireValue(!project.archived,'归档项目请先恢复，再继续办理',409)
        if(args.candidate_id){
          const candidate_id=text(args,'candidate_id',true,200),row=readAssistantReviewQueue(scope.store,{mode:scope.mode,project_id:id,candidate_id,limit:1}).items[0]
          requireValue(row,'这份候选已处理或不在指定项目，请重新查询待核对清单',409)
          requireValue(row.can_resume,row.unavailable_reason||'原会话不可接续，请重新核对',409)
          const request_text=args.request_text?text(args,'request_text',true,20000):'核对助手候选：'+row.title
          const review={candidate_id:row.candidate_id,profile:row.profile,session_id:row.session_id,revision:row.revision,stale:row.stale}
          if(entry.handoff?.kind!=='assistant_review'||entry.handoff.review.candidate_id!==candidate_id||entry.handoff.review.session_id!==row.session_id)entry.handoff={id:randomUUID(),kind:'assistant_review',project_id:id,project_name:project.name,title:row.title,request_text,review}
          return {prepared:true,handoff:this.currentHandoff(scope,entry),notice:'请本人点击当前对话中的“核对这份修改”，进入原项目、原助手会话审核；不会写入、批准或另发起草消息。'+(row.stale?'候选已过期，只可先查看并重新核对。':'')}
        }
        const request_text=text(args,'request_text',true,20000);requireValue(!request_text.startsWith('/'),'请带入用户的业务交办文字，不使用宿主命令',400)
        if(!entry.handoff||entry.handoff.kind==='assistant_review'||entry.handoff.project_id!==id||entry.handoff.request_text!==request_text)entry.handoff={id:randomUUID(),project_id:id,project_name:project.name,request_text}
        return {prepared:true,handoff:entry.handoff,notice:'仅准备接续。请本人在当前对话点击“在'+project.name+'继续”，准确切到该项目后交办；此工具没有修改记录或发送额外模型消息。'}
      }}
    agentCtx.tools.register(tool);agentCtx.tools.register(focus);agentCtx.tools.restrict({allow:[]})
    requireValue(typeof agentCtx.tools.guard==='function','宿主缺少工作空间助手所需的工具范围守卫',503)
    agentCtx.tools.guard(execution=>[tool.name,focus.name].includes(execution.name)?undefined:'工作空间助手只可查询当前空间的管理记录；修改请进入具体项目。')
    agentCtx.systemPrompt.section({name:'fde-workshop-workspace-assistant',order:5,interpolate:false,text:instruction})
    agentCtx.systemPrompt.context({name:'fde-workshop-workspace',order:5,interpolate:false,text:()=>{
      const {summary,coverage,notices,method_focus}=this.summary(this.scope({mode:binding.mode}))
      return JSON.stringify({scope:'workspace',mode:binding.mode,summary,coverage,notices,method_focus})
    }})
    registerAgentSkills(agentCtx,'workspace')
  }
  async prompt(args,signal){
    const scope=this.scope(args),session_id=text(args,'session_id',true,200),entry=this.assertLive(scope,session_id),value=text(args,'text',true,20000)
    signal?.throwIfAborted();requireValue(!value.startsWith('/'),'快捷提问请填写工作空间问题；宿主命令请在原生输入框使用',400)
    const request_id='fde-workspace-shortcut:'+randomUUID()
    entry.handle.agent.followup(Object.freeze({id:randomUUID(),role:'user',content:[{type:'text',text:value}],source:{kind:'user',rpcId:request_id}}))
    return {accepted:true,scope:'workspace',mode:scope.mode,session_id,request_id}
  }
  async close(){this.disposed=true;const entries=[...this.live.values()];this.live.clear();await Promise.allSettled([...this.opening.values()]);await Promise.allSettled(entries.map(entry=>entry.handle.dispose()))}
}
