import {validationSample} from './validation-state.js'
import versionInfo from './version.cjs'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync, lstatSync, realpathSync, readdirSync, readFileSync, existsSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve, join, dirname, isAbsolute, relative, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { documentPlan, writeOutputs } from './outputs.js'
import { deriveProjectProgress } from './current-progress.js'
import { deliveryPackagePlan } from './delivery-package.js'
import { ENGAGEMENT_DEFAULTS, validateEngagementChange, engagementAuditMetadata, handoffFields } from './engagement.js'
import { changeSharing } from './reuse-library.js'
import { wouldCycle } from './evidence-chain.js'
import { applyProfessionalCommand, readProfessionalRecords, validateProfessionalSchema } from './professional-records.js'
import {applyCommercialCommand,readCommercialRecords,summarizeCommercial,validateCommercialSchema,replayCommercialRequest} from './commercial-records.js'

export const STAGES = ['调查与范围','技术策略与系统设计','编写与集成','验证与解除阻塞','生产部署','推动采用','沉淀复用','待确认']
export const HEALTH = ['平稳','需关注','受阻','待确认']
export const TASK_STATUSES = ['待处理','进行中','等待他人','等待实现','受阻','已完成','取消']
const KINDS = ['requirement','version','iteration','build','validation','task','decision','deployment','delivery']
const COLLECTIONS = {requirement:'requirements',version:'versions',iteration:'iterations',build:'builds',validation:'validations',task:'tasks',decision:'decisions',deployment:'deployments',delivery:'deliveries'}
const CONTEXT_DEFAULTS={goal:'',stage:'待确认',health:'待确认',next_milestone:'',adoption:'',reuse:'',evidence:'',...ENGAGEMENT_DEFAULTS}
const BLOCKED = new Set(['00合同','01发票','node_modules','venv','__pycache__','备份','工作台管理'])
const TEXT = new Set(['.md','.txt','.json','.csv','.py','.js','.ts','.tsx','.jsx','.html','.css','.yaml','.yml','.sql','.log'])
const SCHEMA = 2, APP_ID = 0x46444548
const CODE_ROOT = fileURLToPath(new URL('../', import.meta.url))
export class WorkshopError extends Error { constructor(message,status=400) { super(message); this.status=status } }
export function requireValue(ok,message,status=400) { if (!ok) throw new WorkshopError(message,status) }
export function text(p,key,required=false,max=10000) {
  const value = p[key] ?? ''
  requireValue(typeof value === 'string' && value.length <= max && !value.includes('\0'),`${key} 必须是有效文字且长度不超过 ${max}`)
  const result=value.trim(); requireValue(!required || result,`请填写 ${key}`); return result
}
function fields(p,keys,required=[]) { return Object.fromEntries(keys.map(k=>[k,text(p,k,required.includes(k))])) }
function enumeration(value,allowed,label) { requireValue(allowed.includes(value),`${label} 不在允许范围内`); return value }
function uid() { return randomUUID() }
function timestamp() { return new Date().toISOString() }
function clone(v) { return JSON.parse(JSON.stringify(v)) }
function snapshotWithoutHistory(record,key='history') { const {[key]:history,...snapshot}=record; return clone(snapshot) }
function sameIds(left,right) { return Array.isArray(left) && new Set(left).size===left.length && left.length===right.length && left.every(id=>right.includes(id)) }
// Scheduling is optional task metadata, separate from the legacy free-text due
// condition. Empty dates stay unknown; neither the clock nor an assistant can
// turn a plan into an actual completion.
export const TASK_SCHEDULE_FIELDS=Object.freeze(['follow_up_on','planned_start','planned_finish','milestone','completion_criteria'])
function taskDate(value,key) {
  const result=text({[key]:value},key,false,10)
  if(!result)return ''
  requireValue(/^\d{4}-\d{2}-\d{2}$/.test(result)&&!result.startsWith('0000-'),key+' 必须为有效日期 YYYY-MM-DD')
  const parsed=new Date(result+'T00:00:00.000Z')
  requireValue(Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===result,key+' 必须为有效日期 YYYY-MM-DD')
  return result
}
function taskSchedule(payload,prior={},status=prior.status,{completion=false}={}) {
  const result={}
  for(const key of ['follow_up_on','planned_start','planned_finish'])if(Object.hasOwn(payload,key)||Object.hasOwn(prior,key))result[key]=taskDate(Object.hasOwn(payload,key)?payload[key]:prior[key],key)
  if(Object.hasOwn(payload,'milestone')||Object.hasOwn(prior,'milestone')){
    const value=Object.hasOwn(payload,'milestone')?payload.milestone:prior.milestone
    requireValue(typeof value==='boolean','milestone 必须为布尔值');result.milestone=value
  }
  if(Object.hasOwn(payload,'completion_criteria')||Object.hasOwn(prior,'completion_criteria'))result.completion_criteria=text({...prior,...payload},'completion_criteria')
  requireValue(!result.planned_start||!result.planned_finish||result.planned_start<=result.planned_finish,'计划结束日期不能早于计划开始日期')
  requireValue(!result.milestone||result.completion_criteria,'关键节点需要明确完成条件')
  if(completion){
    const supplied=Object.hasOwn(payload,'completed_on'),value=taskDate(supplied?payload.completed_on:prior.completed_on,'completed_on')
    requireValue(!supplied||!value||status==='已完成'||value===prior.completed_on,'实际完成日期只能随本人登记的已完成结果保存')
    if(supplied||Object.hasOwn(prior,'completed_on')||status==='已完成')result.completed_on=status==='已完成'?value:''
    requireValue(!result.milestone||status!=='已完成'||result.completed_on,'关键节点达成需要本人登记实际完成日期')
  }else requireValue(!Object.hasOwn(payload,'completed_on'),'实际完成日期只能在本人记录行动完成结果时登记')
  return result
}
const DECISION_STATUSES=['待确认','已确认','不通过','附条件确认','已批准','拒绝','撤回','草稿']
const DEPLOYMENT_STATUSES=['计划','未部署','已部署','已回滚','停止','失败']
const DELIVERY_STATUSES=['待组包','已提交','已签收','附条件签收','客户已确认','已交付','已完成','拒绝','撤回']
const ACTUAL_STATUSES=['已部署','已回滚','已交付','已完成','已提交','已签收','附条件签收','客户已确认']
function inside(root,path) { const rel=relative(root,path); return rel === '' || (!rel.startsWith('..'+sep) && rel!=='..' && !isAbsolute(rel)) }
export function noLinks(path) {
  const absolute=resolve(path); let current=absolute
  while (true) { let st; try { st=lstatSync(current) } catch(error) { if(error.code!=='ENOENT')throw error } if(st)requireValue(!st.isSymbolicLink(),'路径不能包含符号链接',403); const next=dirname(current); if(next===current)break; current=next }
  return absolute
}
export function defaultDataDir() {
  if (process.platform==='darwin') return join(homedir(),'Library','Application Support','FDEWorkshopHarness','personal')
  if (process.platform==='win32') return join(process.env.LOCALAPPDATA || join(homedir(),'AppData','Local'),'FDEWorkshopHarness','personal')
  return join(process.env.XDG_DATA_HOME || join(homedir(),'.local','share'),'fde-workshop-harness','personal')
}
export function validateDatabase(db) {
  requireValue(db.prepare('PRAGMA application_id').get().application_id===APP_ID,'这不是 FDE Workshop 插件数据库',409)
  requireValue([1,SCHEMA].includes(db.prepare('PRAGMA user_version').get().user_version),'数据库结构未知，请保留原件并使用匹配版本',409)
  requireValue(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok','数据库完整性检查失败',409)
  requireValue(db.prepare('PRAGMA foreign_key_check').all().length===0,'数据库关联检查失败',409)
  validateProfessionalSchema(db)
  validateCommercialSchema(db)
}
export class WorkshopStore {
  #batchProject=null
  constructor(dataDir=defaultDataDir()) {
    requireValue(isAbsolute(dataDir),'数据目录必须是绝对路径')
    this.dataDir=noLinks(dataDir)
    requireValue(!inside(CODE_ROOT,this.dataDir),'数据目录必须位于插件源码之外')
    requireValue(!/[/\\]FDEWorkbench(?:[/\\]|$)/i.test(this.dataDir),'不能使用原工作台的数据目录')
    mkdirSync(this.dataDir,{recursive:true,mode:0o700})
    this.path=join(this.dataDir,'workshop.sqlite'); noLinks(this.path)
    const existing=existsSync(this.path)
    if(existing) { const check=new DatabaseSync(this.path,{readOnly:true}); try { validateDatabase(check) } finally { check.close() } }
    this.db=new DatabaseSync(this.path)
    try {
      this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
      if(existing && this.db.prepare('PRAGMA user_version').get().user_version===1) {
        const folder=join(this.dataDir,'backups'); noLinks(folder); mkdirSync(folder,{recursive:true,mode:0o700})
        this.db.prepare('VACUUM INTO ?').run(join(folder,'before-schema2-'+uid()+'.sqlite'))
        this.db.exec(`BEGIN IMMEDIATE; CREATE TABLE operations (id TEXT PRIMARY KEY,project_id TEXT NOT NULL,root TEXT NOT NULL,revision INTEGER NOT NULL,status TEXT NOT NULL,payload TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',FOREIGN KEY(project_id) REFERENCES projects(id)); PRAGMA user_version=${SCHEMA}; COMMIT;`)
      }
      if(!existing) this.db.exec(`BEGIN IMMEDIATE;
        PRAGMA application_id=${APP_ID}; PRAGMA user_version=${SCHEMA};
        CREATE TABLE projects (id TEXT PRIMARY KEY,name TEXT NOT NULL,root TEXT NOT NULL UNIQUE,archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)),revision INTEGER NOT NULL DEFAULT 0,context TEXT NOT NULL,created_at TEXT NOT NULL);
        CREATE TABLE records (project_id TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('requirement','version','iteration','build','validation','task','decision','deployment','delivery')),data TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(project_id,id),FOREIGN KEY(project_id) REFERENCES projects(id));
        CREATE INDEX records_by_kind ON records(project_id,kind);
        CREATE TABLE record_refs (project_id TEXT NOT NULL,owner_id TEXT NOT NULL,target_id TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(project_id,owner_id,target_id,role),FOREIGN KEY(project_id,owner_id) REFERENCES records(project_id,id),FOREIGN KEY(project_id,target_id) REFERENCES records(project_id,id));
        CREATE TABLE audit (sequence INTEGER PRIMARY KEY AUTOINCREMENT,project_id TEXT NOT NULL,revision INTEGER NOT NULL,type TEXT NOT NULL,before_value TEXT,after_value TEXT,created_at TEXT NOT NULL,FOREIGN KEY(project_id) REFERENCES projects(id));
        CREATE TABLE operations (id TEXT PRIMARY KEY,project_id TEXT NOT NULL,root TEXT NOT NULL,revision INTEGER NOT NULL,status TEXT NOT NULL,payload TEXT NOT NULL,error TEXT NOT NULL DEFAULT '',FOREIGN KEY(project_id) REFERENCES projects(id));
        COMMIT;`)
      this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;')
      if(process.platform!=='win32') chmodSync(this.path,0o600)
      this.previews=new Map()
    } catch(error) { this.db.close(); throw error }
  }
  close() { if(this.closed)return; this.db.close(); this.closed=true; this.previews.clear() }
  project(id,active=true) { const p=this.db.prepare('SELECT * FROM projects WHERE id=?').get(id); requireValue(p,'项目不存在',404); requireValue(!active || !p.archived,'项目已移除，请先恢复',409); return p }
  record(project,id,kind) {
    const row=this.db.prepare('SELECT * FROM records WHERE project_id=? AND id=?').get(project,id)
    requireValue(row && (!kind || row.kind===kind),'关联记录不在当前项目或类型不符',409)
    return {id:row.id,...JSON.parse(row.data)}
  }
  uniqueName(project,kind,name,parentKey=null,parentId=null) {
    const same=this.db.prepare('SELECT data FROM records WHERE project_id=? AND kind=?').all(project,kind).some(r=> { const v=JSON.parse(r.data); return v.name===name && (!parentKey || v[parentKey]===parentId) })
    requireValue(!same,'同一范围已有这个名称，请使用清楚的新版本名称',409)
  }
  put(project,kind,data,id=uid()) {
    this.db.prepare('INSERT INTO records VALUES(?,?,?,?,?)').run(project,id,kind,JSON.stringify(data),timestamp())
    return {id,...data}
  }
  update(project,id,data) { this.db.prepare('UPDATE records SET data=? WHERE project_id=? AND id=?').run(JSON.stringify(data),project,id) }
  ref(project,owner,target,role) { this.db.prepare('INSERT OR IGNORE INTO record_refs VALUES(?,?,?,?)').run(project,owner,target,role) }
  versions(project,p,allowed=null,message='关联需求版本不在允许范围内') {
    const ids=p.requirement_version_ids ?? []
    requireValue(Array.isArray(ids) && ids.length<=200 && ids.every(v=>typeof v==='string'),'需求版本必须是版本标识列表')
    requireValue(new Set(ids).size===ids.length,'需求版本不能重复')
    for(const id of ids) { this.record(project,id,'version'); requireValue(!allowed || allowed.includes(id),message,409) }
    return ids
  }
  professionalSources(project,p) {
    if(!Object.hasOwn(p,'source_professional_ids'))return {}
    const ids=p.source_professional_ids
    requireValue(Array.isArray(ids)&&ids.length<=100&&ids.every(id=>typeof id==='string'&&id.trim()&&id.length<=100&&!id.includes('\0')),'专业成果来源必须是不超过 100 项的版本标识列表')
    requireValue(new Set(ids).size===ids.length,'专业成果来源不能重复')
    if(!ids.length)return {}
    // The artifact id denotes one immutable version, never a family or its latest member.
    requireValue(validateProfessionalSchema(this.db),'来源专业成果不在当前项目',409)
    const find=this.db.prepare('SELECT 1 FROM professional_artifacts WHERE project_id=? AND id=?')
    for(const id of ids)requireValue(find.get(project,id),'来源专业成果版本不在当前项目',409)
    return {source_professional_ids:ids}
  }
  snapshot() {
    const projects=this.db.prepare('SELECT * FROM projects ORDER BY created_at,id').all().map(p=> {
      const out={id:p.id,name:p.name,root:p.root,archived:!!p.archived,revision:p.revision,context:{...CONTEXT_DEFAULTS,...JSON.parse(p.context)}}
      for(const [kind,key] of Object.entries(COLLECTIONS)) if(kind!=='version')out[key]=[]
      const rows=this.db.prepare('SELECT * FROM records WHERE project_id=? ORDER BY rowid').all(p.id)
      for(const row of rows) if(row.kind!=='version')out[COLLECTIONS[row.kind]].push({id:row.id,...JSON.parse(row.data)})
      for(const req of out.requirements) req.versions=rows.filter(r=>r.kind==='version' && JSON.parse(r.data).requirement_id===req.id).map(r=>({id:r.id,...JSON.parse(r.data)}))
      out.professionals=readProfessionalRecords(this,p.id)
      out.commercials=readCommercialRecords(this,p.id)
      out.commercial_summary=summarizeCommercial(out.commercials)
      // A plan can be completed much later than a subsequently created result.
      // Use the full formal event order rather than record creation order or the 100-row activity excerpt.
      const formalEvents=this.db.prepare('SELECT sequence,revision,type,before_value,after_value FROM audit WHERE project_id=? ORDER BY sequence').all(p.id),validationOrder=new Map(),period=engagementAuditMetadata(formalEvents)
      for(const event of formalEvents)if(['validation.add','validation.complete'].includes(event.type)){const saved=JSON.parse(event.after_value);if(saved.id)validationOrder.set(saved.id,event.sequence)}
      out.period_start_revision=period.period_start_revision
      for(const key of Object.values(COLLECTIONS))if(Array.isArray(out[key]))out[key]=out[key].map(record=>({...record,record_revision:period.created.get(record.id)||0,...key==='requirements'?{versions:record.versions.map(v=>({...v,record_revision:period.created.get(v.id)||0}))}:{}}))
      out.validations=out.validations.map(v=>({...v,result_sequence:validationOrder.get(v.id)||0}))
      out.activity=this.db.prepare('SELECT * FROM audit WHERE project_id=? ORDER BY sequence DESC LIMIT 100').all(p.id).reverse().map(r=>({...r,before_value:r.before_value?JSON.parse(r.before_value):null,after_value:JSON.parse(r.after_value)}))
      if(this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='import_history'").get()) {
        const histories=this.db.prepare('SELECT state FROM import_history WHERE project_id=? ORDER BY rowid').all(p.id)
        out.activity=[...histories.flatMap(row=>(JSON.parse(row.state).activity||[]).map(a=>({...a,source:'web-import'}))),...out.activity]
      }
      out.pending_operations=this.db.prepare("SELECT id,revision,status,error FROM operations WHERE project_id=? AND status!='done' ORDER BY rowid").all(p.id)
      out.available=existsSync(p.root) && lstatSync(p.root).isDirectory() && !lstatSync(p.root).isSymbolicLink()
      return deriveProjectProgress(out)
    })
    return {version:versionInfo.version,projects,storage:{engine:'SQLite',path:this.path,schema_version:SCHEMA,backup_dir:this.backupDir || join(this.dataDir,'backups')},stages:STAGES,health:HEALTH,task_statuses:TASK_STATUSES}
  }
  preview(payload) {
    const raw=text(payload,'path',true,4096)
    requireValue(isAbsolute(raw),'请填写项目目录的绝对路径')
    const path=noLinks(raw); requireValue(existsSync(path) && lstatSync(path).isDirectory(),'项目目录不存在或不是文件夹',404)
    requireValue(path!==homedir() && dirname(path)!==path,'请指定具体项目目录')
    requireValue(!inside(path,this.dataDir) && !inside(this.dataDir,path),'不能把插件数据库目录接入为项目')
    const canonical=realpathSync(path)
    const entries=readdirSync(canonical,{withFileTypes:true}).filter(e=>!e.name.startsWith('.') && !BLOCKED.has(e.name) && !e.isSymbolicLink()).slice(0,80).map(e=>({name:e.name,type:e.isDirectory()?'directory':'file'}))
    for(const [key,val] of this.previews)if(val.expires<Date.now())this.previews.delete(key)
    requireValue(this.previews.size<100,'预览过多，请稍后重试',429)
    const token=uid(), expires=Date.now()+10*60*1000
    const st=lstatSync(canonical)
    this.previews.set(token,{path:canonical,name:canonical.split(sep).pop(),dev:st.dev,ino:st.ino,expires})
    return {token,path:canonical,name:canonical.split(sep).pop(),entries,expires_at:new Date(expires).toISOString()}
  }
  evidencePath(project,path,allowDirectory=false) {
    requireValue(typeof path==='string' && path && !path.includes('\\') && !isAbsolute(path),'请填写项目内的相对文件路径')
    const parts=path.split('/'); requireValue(parts.every(p=>p && p!=='.' && p!=='..' && !p.startsWith('.') && !BLOCKED.has(p)),'该路径不在获准读取范围',403)
    const root=this.project(project).root; noLinks(root)
    const target=join(root,...parts); noLinks(target)
    requireValue(inside(root,target) && existsSync(target) && (lstatSync(target).isFile() || allowDirectory && lstatSync(target).isDirectory()),'关联资料不存在或类型不正确',404)
    return target
  }
  validatePath(project,p) { const value=text(p,'path',false,4096); if(value)this.evidencePath(project,value,true); return value }
  sourceEvidence(project,p,prior='') { const value=Object.hasOwn(p,'evidence_path')?text(p,'evidence_path',false,4096):prior; if(value)this.evidencePath(project,value); return value||'' }
  previewRebind(payload) {
    const project=this.project(text(payload,'project_id',true))
    const preview=this.preview(payload)
    const sources=new Set(),missing=[],matched=[]
    const rows=this.db.prepare('SELECT data FROM records WHERE project_id=?').all(project.id)
    for(const row of rows) { const value=JSON.parse(row.data)
      const snapshots=[value,...(value.history||[]).map(event=>event.snapshot),...(value.confirmation_history||[]).map(event=>event.snapshot),...(value.arrangement_history||[]).map(event=>event.snapshot)].filter(Boolean)
      const paths=new Set([...snapshots.flatMap(snapshot=>[snapshot.path,snapshot.evidence_path,snapshot.confirmation?.evidence_path,...(snapshot.progress||[]).map(event=>event.evidence_path)]),...(value.scope_history||[]).map(scope=>scope.path)].filter(Boolean))
      for(const path of paths) sources.add(path)
    }
    for(const row of this.db.prepare("SELECT after_value FROM audit WHERE project_id=? AND type='project.note'").all(project.id)) {
      const value=JSON.parse(row.after_value)
      for(const path of [value.path,value.evidence_path].filter(Boolean))sources.add(path)
    }
    for(const artifact of readProfessionalRecords(this,project.id)) {
      for(const path of [artifact.path,artifact.reading_path])if(path)sources.add(path)
      for(const source of artifact.source_refs)if(source.path&&!isAbsolute(source.path))sources.add(source.path)
    }
    for(const path of sources) {
        const target=join(preview.path,path)
        try { requireValue(inside(preview.path,target),'历史来源路径越界'); noLinks(target); requireValue(existsSync(target),'历史来源缺失'); matched.push(path) } catch { missing.push(path) }
    }
    const token=this.previews.get(preview.token); token.rebind_project_id=project.id; token.missing=missing
    const pending=!!this.db.prepare("SELECT id FROM operations WHERE project_id=? AND status!='done'").get(project.id)
    const occupied=!!this.db.prepare('SELECT id FROM projects WHERE root=? AND id!=?').get(preview.path,project.id)
    const blocking_reasons=[...(missing.length?['目标目录缺少历史来源']:[]),...(pending?['原目录有文件输出待重试']:[]),...(occupied?['目标目录已关联其他项目']:[])]
    return {...preview,project_id:project.id,old_root:project.root,new_root:preview.path,missing,matched,historical_sources:[...matched.map(path=>({path,status:'matched'})),...missing.map(path=>({path,status:'missing'}))],can_apply:!blocking_reasons.length,blocking_reasons,notice:'核对历史相对路径是否齐全，不证明原件内容未变。'}
  }
  rebind(payload) {
    const id=text(payload,'project_id',true), project=this.project(id), token=text(payload,'token',true), preview=this.previews.get(token)
    requireValue(preview && preview.expires>Date.now() && preview.rebind_project_id===id,'重新定位预览已过期或项目不符',409)
    requireValue(payload.revision===project.revision,'记录已更新，请刷新再重新定位',409)
    requireValue(!this.db.prepare("SELECT id FROM operations WHERE project_id=? AND status!='done'").get(id),'先处理原目录的待输出文件再重新定位',409)
    requireValue(!this.db.prepare('SELECT id FROM projects WHERE root=? AND id!=?').get(preview.path,id),'目标目录已关联其他项目',409)
    const current=this.previewRebind({project_id:id,path:preview.path})
    this.previews.delete(current.token)
    const st=lstatSync(preview.path)
    requireValue(st.dev===preview.dev && st.ino===preview.ino,'预览后目录发生变化',409)
    requireValue(!current.missing.length,'目标缺少历史来源：'+current.missing.slice(0,5).join('；'),409)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const changed=this.db.prepare('UPDATE projects SET root=?,revision=revision+1 WHERE id=? AND revision=?').run(preview.path,id,payload.revision)
      requireValue(changed.changes===1,'记录已更新，请刷新',409)
      this.audit(id,project.revision+1,'project.rebind',{root:project.root},{root:preview.path})
      this.db.exec('COMMIT'); this.previews.delete(token); return this.snapshot()
    } catch(error) { this.db.exec('ROLLBACK'); throw error }
  }
  file(project,path) {
    const target=this.evidencePath(project,path,true)
    if(lstatSync(target).isDirectory()) {
      const entries=readdirSync(target,{withFileTypes:true}).filter(e=>!e.name.startsWith('.') && !BLOCKED.has(e.name) && !e.isSymbolicLink()).slice(0,300).map(e=>({name:e.name,path:path+'/'+e.name,type:e.isDirectory()?'directory':'file'}))
      return {path,type:'directory',entries,content:entries.map(e=>(e.type==='directory'?'目录：':'文件：')+e.name).join('\n')}
    }
    requireValue(TEXT.has(extname(target).toLowerCase()),'仅预览文本类资料，其他文件请从项目目录打开',415)
    requireValue(lstatSync(target).size<=768*1024,'文件超过预览大小，请在本地打开',413)
    let content; try { content=new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(target)) } catch { throw new WorkshopError('文件不是有效UTF-8文本，不能预览') }
    return {path,content}
  }
  commandBatch(batch,options={}) {
    requireValue(batch && typeof batch==='object' && !Array.isArray(batch),'批量操作必须是对象')
    requireValue(options && typeof options==='object' && !Array.isArray(options),'批量内部选项必须是对象')
    const onCommit=options.on_commit
    requireValue(onCommit===undefined || typeof onCommit==='function' && onCommit.constructor?.name!=='AsyncFunction','批量提交回调必须是同步函数')
    const projectId=text(batch,'project_id',true,100),commands=batch.commands
    requireValue(Array.isArray(commands) && commands.length>0 && commands.length<=30,'每批需要 1–30 个管理操作')
    requireValue(!Object.hasOwn(batch,'dry_run') || typeof batch.dry_run==='boolean','dry_run 必须是布尔值')
    requireValue(!this.#batchProject,'不能嵌套执行批量操作',409)
    for(const command of commands) {
      requireValue(command && typeof command==='object' && !Array.isArray(command),'批量项必须是管理操作对象')
      const type=text(command,'type',true,80)
      requireValue(!type.startsWith('project.') || type==='project.note','项目接入、移除或恢复不能放入事项批量操作',403)
      requireValue(!Object.hasOwn(command,'project_id') || command.project_id===projectId,'同一批操作必须属于同一项目',409)
    }
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const project=this.project(projectId)
      requireValue(Number.isSafeInteger(batch.revision) && batch.revision===project.revision,'记录已被更新，请刷新后核对再提交',409)
      requireValue(!this.db.prepare("SELECT id FROM operations WHERE project_id=? AND status!='done'").get(projectId),'文件输出尚未完成，请先重试或处理冲突',409)
      this.#batchProject=projectId
      const bindings=new Map()
      const resolveRefs=(value,key='')=>{
        const idField=key==='id'||key.endsWith('_id')||key.endsWith('_ids')
        const reference=idField&&value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===1?value.$ref:idField&&typeof value==='string'&&/^[@$]/.test(value)?value.slice(1):null
        if(reference!==null&&reference!==undefined){requireValue(typeof reference==='string'&&bindings.has(reference),'本批关联尚未生成或引用无效：'+String(reference),409);return bindings.get(reference)}
        if(Array.isArray(value))return value.map(v=>resolveRefs(v,key))
        if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,resolveRefs(v,k)]))
        return value
      }
      for(const [index,command]of commands.entries()) {
        const revision=batch.revision+index
        requireValue(!Object.hasOwn(command,'revision') || command.revision===revision,'批量项版本与执行顺序不一致',409)
        const key=command.key
        if(key!==undefined)requireValue(typeof key==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)&&!bindings.has(key),'本批事项名称重复或格式无效',409)
        this.command({...command,payload:resolveRefs(command.payload||{}),project_id:projectId,revision})
        if(key){const row=this.db.prepare('SELECT after_value FROM audit WHERE project_id=? ORDER BY sequence DESC LIMIT 1').get(projectId),saved=JSON.parse(row.after_value);bindings.set(key,saved.version?.id||saved.id);if(saved.version?.id&&saved.requirement?.id){bindings.set(key+'.version',saved.version.id);bindings.set(key+'.requirement',saved.requirement.id)}requireValue(bindings.get(key),'本批事项无法作为关联对象',409)}
      }
      if(batch.dry_run) {
        const preview=this.snapshot()
        this.db.exec('ROLLBACK')
        return {...preview,dry_run:true}
      }
      if(onCommit) {
        const result=onCommit({project_id:projectId,revision:batch.revision+commands.length})
        requireValue(!result || typeof result.then!=='function','批量提交回调不能返回 Promise')
      }
      this.db.exec('COMMIT')
      return this.retryOutputs(projectId)
    } catch(error) {try {this.db.exec('ROLLBACK')}catch{};throw error}
    finally {this.#batchProject=null}
  }
  command(command) {
    requireValue(command && typeof command==='object' && !Array.isArray(command),'操作必须是对象')
    const type=text(command,'type',true,80), p=command.payload ?? {}
    requireValue(p && typeof p==='object' && !Array.isArray(p),'payload 必须是对象')
    const batched=this.#batchProject!==null
    if(batched)requireValue(command.project_id===this.#batchProject,'同一批操作必须属于同一项目',409)
    else this.db.exec('BEGIN IMMEDIATE')
    try {
      if(type==='project.connect') {
        const token=text(p,'token',true,100), preview=this.previews.get(token)
        requireValue(preview && preview.expires>Date.now(),'预览已过期，请重新预览',409)
        const root=noLinks(preview.path), st=lstatSync(root)
        requireValue(st.isDirectory() && st.dev===preview.dev && st.ino===preview.ino,'预览后目录发生变化，请重新预览',409)
        requireValue(!this.db.prepare('SELECT id FROM projects WHERE root=?').get(root),'该项目已经接入，请选择或恢复已有项目',409)
        const id=uid(), name=text(p,'name',false,200)||preview.name
        const context={goal:'',stage:'待确认',health:'待确认',next_milestone:'',adoption:'',reuse:'',evidence:''}
        this.db.prepare('INSERT INTO projects VALUES(?,?,?,0,0,?,?)').run(id,name,root,JSON.stringify(context),timestamp())
        this.audit(id,0,type,null,{name,root}); this.db.exec('COMMIT'); this.previews.delete(token)
        return this.snapshot()
      }
      const id=text(command,'project_id',true,100), project=this.project(id,type!=='project.restore')
      if(type.startsWith('commercial.')&&replayCommercialRequest(this,id,type,p)){requireValue(!batched,'本批包含已经办理的经营请求，请重新读取原记录',409);this.db.exec('ROLLBACK');return this.snapshot()}
      requireValue(Number.isSafeInteger(command.revision) && command.revision===project.revision,'记录已被更新，请刷新后核对再提交',409)
      requireValue(batched || !this.db.prepare("SELECT id FROM operations WHERE project_id=? AND status!='done'").get(id),'文件输出尚未完成，请先重试或处理冲突',409)
      let before=null, after=null, professionalDocs=null
      if(type==='project.archive' || type==='project.restore') {
        requireValue(type!=='project.restore'||project.archived,'项目尚未移除',409)
        before={archived:!!project.archived}; after={archived:type==='project.archive'}
        this.db.prepare('UPDATE projects SET archived=? WHERE id=?').run(after.archived?1:0,id)
      } else if(type==='project.note') {
        after={id:uid(),name:'推进记录',note:text(p,'note',true,10000),evidence_path:this.sourceEvidence(id,p),recorded_at:timestamp()}
      } else if(type==='reuse.share') {
        const result=changeSharing(this,id,p);before=result.before;after=result.after
      } else if(type.startsWith('professional.')) {
        const saved=applyProfessionalCommand(this,project,type,p,project.revision+1)
        before=saved.before;after=saved.after;professionalDocs=saved.docs
      } else if(type.startsWith('commercial.')) {
        const saved=applyCommercialCommand(this,project,type,p,project.revision+1)
        before=saved.before;after=saved.after;professionalDocs=saved.docs
      } else if(type==='context.update') {
        before={...CONTEXT_DEFAULTS,...JSON.parse(project.context)}; after={...before}
        for(const key of Object.keys(before)) if(Object.hasOwn(p,key))after[key]=text(p,key)
        if(Object.hasOwn(p,'stage_basis')){
          requireValue(!['本期完成','已结束','暂停'].includes(before.engagement_status),'本期已收尾或暂停，请先明确是否恢复项目',409)
          after.stage_basis=text(p,'stage_basis',true,2000)
          if(after.health==='待确认')after.evidence=after.stage_basis
        }else if(before.stage!==after.stage||Object.hasOwn(p,'stage')&&before.evidence!==after.evidence)delete after.stage_basis
        enumeration(after.stage,STAGES,'项目阶段'); enumeration(after.health,HEALTH,'项目风险')
        requireValue((after.stage==='待确认' && after.health==='待确认') || after.evidence,'阶段或风险判断必须填写依据')
        validateEngagementChange(before,after,p,requireValue)
        this.db.prepare('UPDATE projects SET context=? WHERE id=?').run(JSON.stringify(after),id)
      } else if(type==='trace.link') {
        requireValue(Object.keys(p).every(key=>['kind','id','source_professional_ids','confirmed'].includes(key)),'补充来源不能同时修改原记录')
        requireValue(p.confirmed===true,'请本人核对原成果版本和目标记录后确认关联')
        requireValue(!['暂停','已结束','本期完成'].includes(JSON.parse(project.context).engagement_status),'本期只读，不能补充来源',409)
        const kind=enumeration(p.kind,['version','task'],'来源关联对象')
        before=this.record(id,text(p,'id',true,100),kind)
        const {source_professional_ids:added}=this.professionalSources(id,p)
        requireValue(added?.length,'请选择来源专业成果版本')
        const all=[...(before.source_professional_ids||[]),...added]
        requireValue(new Set(all).size===all.length,'该版本已经关联，请勿重复添加',409)
        requireValue(all.length<=100,'专业成果来源不能超过 100 项')
        requireValue(!wouldCycle(this.snapshot().projects.find(row=>row.id===id),before.id,added),'所选成果已经引用此记录，不能循环关联',409)
        const {id:recordId,...prior}=before
        after={...before,source_professional_ids:all}
        this.update(id,recordId,{...prior,source_professional_ids:all})
      } else if(type==='requirement.add') {
        this.uniqueName(id,'requirement',text(p,'name',true,200))
        const req=this.put(id,'requirement',{name:text(p,'name',true,200)})
        const version=this.put(id,'version',{requirement_id:req.id,name:text(p,'version',true,200),...fields(p,['summary','status']),path:this.validatePath(id,p),...this.professionalSources(id,p)})
        this.ref(id,version.id,req.id,'requirement'); after={requirement:req,version}
      } else if(type==='requirement.version') {
        const parent=this.record(id,text(p,'requirement_id',true),'requirement')
        this.uniqueName(id,'version',text(p,'name',true,200),'requirement_id',parent.id)
        const version=this.put(id,'version',{requirement_id:parent.id,...fields(p,['name','summary','status'],['name']),path:this.validatePath(id,p),...this.professionalSources(id,p)})
        this.ref(id,version.id,parent.id,'requirement'); after=version
      } else if(type==='version.confirm') {
        before=this.record(id,text(p,'id',true),'version')
        const status=enumeration(text(p,'status',true),['待确认','已确认','附条件确认','已批准','不通过','撤回'],'需求确认状态')
        const confirmation={...fields(p,['decider','scope','evidence','note'],['scope']),evidence_path:this.sourceEvidence(id,p,before.evidence_path||before.confirmation?.evidence_path)}
        requireValue(!['已确认','附条件确认','已批准'].includes(status) || confirmation.decider && confirmation.evidence,'确认需求必须记录有权角色、适用范围与实际依据')
        const {id:recordId,...prior}=before
        const data={...prior,status,evidence_path:confirmation.evidence_path,confirmation:{...confirmation,status,recorded_at:timestamp()},original_path:prior.original_path||prior.path||'',confirmation_history:[...(prior.confirmation_history||[]),{sequence:(prior.confirmation_history||[]).length+1,recorded_at:timestamp(),snapshot:snapshotWithoutHistory(before,'confirmation_history')}]}
        this.update(id,recordId,data);after={id:recordId,...data}
      } else if(type==='iteration.add' || type==='iteration.revise') {
        const ids=this.versions(id,p)
        requireValue(ids.length>0,'迭代至少关联一个需求版本')
        const data={...fields(p,['name','scope','remaining','status'],['name','scope']),path:this.validatePath(id,p),requirement_version_ids:ids,scopeVersion:Object.hasOwn(p,'scopeVersion')?text(p,'scopeVersion',true,100):1}
        if(type==='iteration.revise') {
          before=this.record(id,text(p,'id',true),'iteration')
          data.scopeVersion=Object.hasOwn(p,'scopeVersion')?text(p,'scopeVersion',true,100):Number.isInteger(before.scopeVersion)?before.scopeVersion+1:before.scopeVersion+'（修订'+((before.scope_history||[]).length+1)+'）'
          const priorScopeVersions=[before,...(before.scope_history||[])].map(scope=>String(scope.scopeVersion))
          requireValue(!priorScopeVersions.includes(String(data.scopeVersion)),'请使用新的范围版本名称，不复用当前或历史范围版本',409)
          const {scope_history:oldHistory,...priorScope}=before
          data.scope_history=[...(oldHistory||[]),clone(priorScope)]
          requireValue(!data.path || data.path!==before.path,'范围变化后请关联新的范围资料，或清空路径另行生成',409)
          const {id:oldId,...oldData}=before
          this.update(id,oldId,data)
          this.db.prepare("DELETE FROM record_refs WHERE project_id=? AND owner_id=? AND role='scope'").run(id,oldId)
          after={id:oldId,...data}
        } else {
          const duplicate=this.db.prepare("SELECT data FROM records WHERE project_id=? AND kind='iteration'").all(id).some(r=> {const v=JSON.parse(r.data);return v.name===data.name && String(v.scopeVersion)===String(data.scopeVersion)})
          requireValue(!duplicate,'同名迭代范围版本已存在，请使用新范围名称',409)
          after=this.put(id,'iteration',data)
        }
        for(const v of ids)this.ref(id,after.id,v,'scope')
      } else if(type==='build.add') {
        const sourceTaskId=text(p,'source_task_id'),sourceTask=sourceTaskId?this.record(id,sourceTaskId,'task'):null
        const requestedValidation=text(p,'source_validation_id')
        requireValue(!requestedValidation || !sourceTask || requestedValidation===sourceTask.source_validation_id,'修复行动与来源验证不一致',409)
        const sourceValidationId=requestedValidation||sourceTask?.source_validation_id||''
        const sourceValidation=sourceValidationId?this.record(id,sourceValidationId,'validation'):null
        const sourceBuild=sourceValidation?this.record(id,sourceValidation.build_id||sourceValidation.build,'build'):null
        const iterationId=text(p,'iteration_id')||sourceTask?.iteration_id||sourceBuild?.iteration_id||''
        const iteration=this.record(id,iterationId,'iteration')
        requireValue(!Object.hasOwn(p,'use_current_scope') || typeof p.use_current_scope==='boolean','use_current_scope 必须是布尔值')
        const sourceScope=sourceValidation?.requirement_version_ids??sourceTask?.requirement_version_ids??[]
        const inherited=!!sourceBuild && p.use_current_scope!==true
        requireValue(!inherited || iteration.id===sourceBuild.iteration_id,'沿用来源范围时不能更换所属迭代；请明确改用当前迭代范围',409)
        this.uniqueName(id,'build',text(p,'name',true,200),'iteration_id',iteration.id)
        const allowed=inherited?sourceScope:iteration.requirement_version_ids
        if(inherited)this.versions(id,{requirement_version_ids:sourceScope},sourceBuild.requirement_version_ids,'来源行动范围不属于原验证构建；请明确改用当前迭代范围')
        const refs=Object.hasOwn(p,'requirement_version_ids')?this.versions(id,p,allowed,inherited?'修复构建范围必须来自来源验证的固定需求版本':'构建范围必须来自所属迭代的需求版本'):clone(allowed)
        requireValue(refs.length>0,'构建至少关联一个固定需求版本')
        const data={...fields(p,['name','status','summary'],['name']),path:this.validatePath(id,p),iteration_id:iteration.id,iterationScopeVersion:inherited?sourceBuild.iterationScopeVersion:iteration.scopeVersion,requirement_version_ids:refs}
        if(sourceTaskId)data.source_task_id=sourceTaskId
        if(sourceValidationId)data.source_validation_id=sourceValidationId
        after=this.put(id,'build',data); this.ref(id,after.id,iteration.id,'iteration')
        for(const v of data.requirement_version_ids)this.ref(id,after.id,v,'scope')
        if(sourceTaskId)this.ref(id,after.id,sourceTaskId,'task')
        if(sourceValidationId)this.ref(id,after.id,sourceValidationId,'validation')
      } else if(type==='validation.add') {
        const build=this.record(id,text(p,'build_id',true),'build'), ids=this.versions(id,p,build.requirement_version_ids,'验证范围必须来自所选构建')
        requireValue(ids.length>0,'请选择实际验证的需求版本')
        const purpose=p.purpose || (['未运行','待验证'].includes(p.status)?'plan':p.status==='样例'?'sample':'result')
        enumeration(purpose,['plan','sample','result'],'验证记录目的')
        requireValue(purpose!=='plan' || ['未运行','待验证'].includes(p.status),'安排验证只能保留未运行状态')
        requireValue(purpose!=='sample' || p.status==='样例','结果样例必须保留样例状态')
        requireValue(purpose!=='result' || !['未运行','待验证','样例'].includes(p.status),'实际结果请选择实际验证结论')
        const data={...fields(p,['name','environment','dataVersion','configVersion','result','status','evidence','note'],['name','result','status',...(purpose==='result'?['environment','dataVersion','configVersion']:[])]),purpose,build_id:build.id,requirement_version_ids:ids,actual_run:purpose==='result' && p.actual_run===true}
        data.evidence_path=this.sourceEvidence(id,p)
        const sourceValidation=text(p,'source_validation_id')
        const exampleId=text(p,'source_example_id')
        if(exampleId){
          const example=this.record(id,exampleId,'validation')
          requireValue(!sourceValidation && example.status==='样例' && !example.actual_run &&
            (example.build_id||example.build)===build.id && sameIds(example.requirement_version_ids||example.requirementVersions||[],ids),
            '从样例安排实际验证须保留原构建和样例范围，不能作为复测依据',409)
          data.source_example_id=exampleId
        }
        if(sourceValidation){const source=this.record(id,sourceValidation,'validation');requireValue(!['未运行','待验证','样例'].includes(source.status),'尚未实际检查的验证请在原计划上填写本次结果',409);data.source_validation_id=sourceValidation}
        enumeration(data.status,['未通过','部分通过','通过','待验证','受阻','未运行','样例'],'验证状态')
        requireValue(!['通过','部分通过','未通过'].includes(data.status) || data.evidence,'实际验证结论必须有证据')
        requireValue(!['通过','部分通过'].includes(data.status) || data.actual_run,'未实际执行不能登记为验证通过或部分通过')
        Object.assign(data,validationSample(p,data,requireValue))
        after=this.put(id,'validation',data); this.ref(id,after.id,build.id,'build'); for(const v of ids)this.ref(id,after.id,v,'scope');if(sourceValidation)this.ref(id,after.id,sourceValidation,'retest')
        if(exampleId)this.ref(id,after.id,exampleId,'example')
      } else if(type==='validation.complete') {
        before=this.record(id,text(p,'id',true),'validation')
        requireValue(['未运行','待验证'].includes(before.status||before.result) && before.purpose!=='sample','本次验证已记录结果；再次检查请新建复测批次',409)
        const buildId=before.build_id||before.build,build=this.record(id,buildId,'build')
        const ids=this.versions(id,{requirement_version_ids:before.requirement_version_ids||before.requirementVersions||[]},build.requirement_version_ids,'原计划的固定需求范围不属于原构建')
        requireValue(ids.length>0,'原验证计划尚未固定需求范围，请核对后重新安排',409)
        requireValue(!Object.hasOwn(p,'build_id') || p.build_id===buildId,'填写本次结果不能更换固定构建；请另行安排验证',409)
        requireValue(!Object.hasOwn(p,'requirement_version_ids') || sameIds(p.requirement_version_ids,ids),'填写本次结果不能更换固定需求范围；请另行安排验证',409)
        requireValue(!Object.hasOwn(p,'name') || p.name===before.name,'填写本次结果保留原验证名称',409)
        requireValue(!Object.hasOwn(p,'purpose') || p.purpose==='result','填写本次结果必须登记实际检查结果')
        const status=enumeration(text(p,'status',true),['未通过','部分通过','通过','受阻'],'验证状态')
        const {id:recordId,...prior}=before
        const data={...prior,...fields({...prior,...p},['name','environment','dataVersion','configVersion','note'],['name','environment','dataVersion','configVersion']),result:text(p,'result',true),status,purpose:'result',actual_run:p.actual_run===true,evidence:text(p,'evidence',true),evidence_path:this.sourceEvidence(id,p),build_id:buildId,requirement_version_ids:clone(ids)}
        requireValue(!['通过','部分通过'].includes(status) || data.actual_run,'未实际执行不能登记为验证通过或部分通过')
        Object.assign(data,validationSample(p,data,requireValue))
        data.original_path=prior.original_path||prior.path||''
        data.history=[...(prior.history||[]),{sequence:(prior.history||[]).length+1,recorded_at:timestamp(),snapshot:snapshotWithoutHistory(before)}]
        this.update(id,recordId,data);after={id:recordId,...data}
      } else if(type==='task.adjust') {
        before=this.record(id,text(p,'id',true),'task')
        requireValue(!Object.hasOwn(p,'source_professional_ids')||sameIds(p.source_professional_ids,before.source_professional_ids||[]),'调整行动不能更换专业成果来源',409)
        const {id:recordId,...prior}=before
        const schedule=taskSchedule(p,prior)
        requireValue(prior.status!=='已完成'||!!schedule.milestone===!!prior.milestone&&(schedule.completion_criteria||'')===(prior.completion_criteria||''),'已完成行动的节点性质与完成条件需先由本人重开后再调整',409)
        const data={...prior,...fields({...prior,...p},['title','owner','due','iteration_id'],['title','owner']),...schedule,status:prior.status,progress:clone(prior.progress||[])}
        const iteration=data.iteration_id?this.record(id,data.iteration_id,'iteration'):null
        const requested=Object.hasOwn(p,'requirement_version_ids')?p.requirement_version_ids:prior.requirement_version_ids||[]
        const preserving=data.iteration_id===(prior.iteration_id||'') && sameIds(requested,prior.requirement_version_ids||[])
        data.requirement_version_ids=this.versions(id,{requirement_version_ids:requested},preserving?null:iteration?.requirement_version_ids,'行动范围必须来自所选迭代的需求版本')
        data.arrangement_history=[...(prior.arrangement_history||[]),{sequence:(prior.arrangement_history||[]).length+1,recorded_at:timestamp(),reason:text(p,'note'),snapshot:snapshotWithoutHistory(before,'arrangement_history')}]
        this.update(id,recordId,data);after={id:recordId,...data}
        this.db.prepare("DELETE FROM record_refs WHERE project_id=? AND owner_id=? AND role IN('iteration','scope')").run(id,recordId)
        if(data.iteration_id)this.ref(id,recordId,data.iteration_id,'iteration')
        for(const v of data.requirement_version_ids)this.ref(id,recordId,v,'scope')
      } else if(type==='task.add' || type==='task.update') {
        const sourceValidationId=type==='task.add'?text(p,'source_validation_id'):''
        const sourceValidation=sourceValidationId?this.record(id,sourceValidationId,'validation'):null
        if(sourceValidation)requireValue(['未通过','部分通过','受阻'].includes(sourceValidation.status),'修复行动必须来自待处理的验证结果')
        const sourceBuild=sourceValidation?this.record(id,sourceValidation.build_id||sourceValidation.build,'build'):null
        const data=fields({...p,iteration_id:p.iteration_id||sourceBuild?.iteration_id||''},['title','owner','status','due','note','evidence','iteration_id'],['title','owner','status'])
        enumeration(data.status,TASK_STATUSES,'行动状态')
        requireValue(type!=='task.add' || data.status!=='已完成','新行动先登记待处理或进行状态，再据证据更新完成')
        requireValue(data.status!=='已完成' || data.evidence,'完成行动必须有证据')
        if(type==='task.update'){
          before=this.record(id,text(p,'id',true),'task')
          requireValue(!Object.hasOwn(p,'source_professional_ids')||sameIds(p.source_professional_ids,before.source_professional_ids||[]),'记录进展不能更换专业成果来源',409)
          if(before.source_professional_ids)data.source_professional_ids=before.source_professional_ids
        }else Object.assign(data,this.professionalSources(id,p))
        Object.assign(data,taskSchedule(p,before||{},data.status,{completion:type==='task.update'}))
        data.evidence_path=this.sourceEvidence(id,p,before?.evidence_path)
        const iteration=data.iteration_id?this.record(id,data.iteration_id,'iteration'):null
        const requested=Object.hasOwn(p,'requirement_version_ids')?p.requirement_version_ids:sourceValidation?.requirement_version_ids||before?.requirement_version_ids||[]
        const priorIds=before?.requirement_version_ids||[]
        const preservingScope=before && data.iteration_id===(before.iteration_id||'') && Array.isArray(requested) && requested.length===priorIds.length && requested.every(v=>priorIds.includes(v))
        // Progress belongs to the action's fixed scope, even when the current iteration has moved on.
        // Changing the association still has to use the iteration's current range.
        if(sourceBuild)requireValue(data.iteration_id===sourceBuild.iteration_id,'修复行动沿用来源验证的所属迭代',409)
        data.requirement_version_ids=this.versions(id,{requirement_version_ids:requested},sourceValidation?sourceValidation.requirement_version_ids:preservingScope?null:iteration?.requirement_version_ids,'行动范围必须来自所选迭代或来源验证的固定需求版本')
        if(sourceValidation)requireValue(data.requirement_version_ids.length>0,'修复行动至少保留一个来源验证的固定需求版本')
        if(type==='task.update') {
          if(before.arrangement_history)data.arrangement_history=clone(before.arrangement_history)
          if(before.source_validation_id)data.source_validation_id=before.source_validation_id
          data.progress=[...(before.progress||[]),{sequence:(before.progress||[]).length+1,from_status:before.status,status:data.status,note:data.note,evidence:data.evidence,evidence_path:data.evidence_path,...Object.hasOwn(data,'completed_on')?{from_completed_on:before.completed_on||'',completed_on:data.completed_on}:{},recorded_at:timestamp()}]
          this.update(id,before.id,data); after={id:before.id,...data}
          this.db.prepare("DELETE FROM record_refs WHERE project_id=? AND owner_id=? AND role='iteration'").run(id,before.id)
          this.db.prepare("DELETE FROM record_refs WHERE project_id=? AND owner_id=? AND role='scope'").run(id,before.id)
        } else {
          if(sourceValidationId)data.source_validation_id=sourceValidationId
          after=this.put(id,'task',{...data,progress:[]})
          if(sourceValidationId)this.ref(id,after.id,sourceValidationId,'validation')
        }
        if(data.iteration_id)this.ref(id,after.id,data.iteration_id,'iteration')
        for(const v of data.requirement_version_ids)this.ref(id,after.id,v,'scope')
      } else if(['decision.progress','deployment.progress','delivery.progress'].includes(type)) {
        const kind=type.split('.')[0]
        before=this.record(id,text(p,'id',true),kind)
        const {id:recordId,...prior}=before
        const merged={...prior,...p}
        requireValue(!Object.hasOwn(p,'name') || p.name===prior.name,'后续进展保留原事项名称，需要另一个事项时请新建',409)
        let fixedScope,fixedBuildId
        if(kind!=='decision') {
          fixedBuildId=prior.build_id??prior.build??prior.actualBuild??prior.candidateBuild??null
          const build=fixedBuildId?this.record(id,fixedBuildId,'build'):null
          fixedScope=this.versions(id,{requirement_version_ids:prior.requirement_version_ids??prior.requirementVersions??build?.requirement_version_ids??[]},build?.requirement_version_ids,'原事项的固定范围不属于原构建，请核对后另建批次')
          requireValue(!Object.hasOwn(p,'build_id') || p.build_id===fixedBuildId,'后续进展不能更换固定构建，请新建批次',409)
          requireValue(!Object.hasOwn(p,'requirement_version_ids') || sameIds(p.requirement_version_ids,fixedScope),'后续进展不能更换固定范围，请新建批次',409)
        }
        const keys=kind==='decision'?['status','scope','decider','evidence','note']:['status','environment','evidence','note']
        const data={...prior,...fields(merged,keys,['status',...(kind==='decision'?['scope']:kind==='deployment'?['environment']:[])])}
        if(kind==='decision'&&Object.hasOwn(p,'follow_up_on'))data.follow_up_on=taskDate(p.follow_up_on,'follow_up_on')
        if(kind==='decision'&&Object.hasOwn(p,'owner'))data.owner=text(p,'owner')
        if(fixedScope){data.requirement_version_ids=clone(fixedScope);data.build_id=fixedBuildId}
        data.evidence_path=this.sourceEvidence(id,p,prior.evidence_path)
        enumeration(data.status,kind==='decision'?DECISION_STATUSES:kind==='deployment'?DEPLOYMENT_STATUSES:DELIVERY_STATUSES,'事项进展状态')
        requireValue(kind==='decision' || !ACTUAL_STATUSES.includes(data.status) || fixedBuildId && fixedScope?.length,'原记录尚未固定构建和需求范围，请先登记带固定构建与范围的新批次，再记录实际部署、提交或客户确认',409)
        requireValue(kind!=='decision' || !['已确认','附条件确认','已批准'].includes(data.status) || data.decider && text(p,'evidence',true),'确认或批准必须记录实际决定人和本次依据')
        requireValue(!ACTUAL_STATUSES.includes(data.status) || text(p,'evidence',true),'实际部署或交付必须填写本次证据')
        data.original_path=prior.original_path||prior.path||''
        data.history=[...(prior.history||[]),{sequence:(prior.history||[]).length+1,recorded_at:timestamp(),snapshot:snapshotWithoutHistory(before)}]
        Object.assign(data,handoffFields(kind,p,data,requireValue))
        if(kind==='deployment'){data.candidateBuild=fixedBuildId;data.actualBuild=ACTUAL_STATUSES.includes(data.status)?fixedBuildId:null}
        if(kind==='delivery')data.actualBuild=ACTUAL_STATUSES.includes(data.status)?fixedBuildId:null
        this.update(id,recordId,data);after={id:recordId,...data}
        if(fixedBuildId)this.ref(id,recordId,fixedBuildId,'build')
        for(const version of fixedScope||[])this.ref(id,recordId,version,'scope')
      } else if(type==='delivery.package') {
        before=this.record(id,text(p,'id',true),'delivery')
        const plan=deliveryPackagePlan(this,project,before,p)
        const {id:recordId,...prior}=before
        const data={...prior,packages:[...(prior.packages||[]),plan.package]}
        this.update(id,recordId,data);after={id:recordId,...data}
        this.db.prepare('INSERT INTO operations(id,project_id,root,revision,status,payload) VALUES(?,?,?,?,?,?)').run(uid(),id,project.root,project.revision+1,'pending',JSON.stringify(plan.docs))
      } else if(type==='decision.add') {
        const data=fields(p,['name','status','scope','decider','evidence'],['name','status','scope'])
        data.evidence_path=this.sourceEvidence(id,p)
        if(p.subject==='data_permission')data.subject=p.subject
        if(Object.hasOwn(p,'owner'))data.owner=text(p,'owner')
        if(Object.hasOwn(p,'follow_up_on'))data.follow_up_on=taskDate(p.follow_up_on,'follow_up_on')
        enumeration(data.status,DECISION_STATUSES,'决定状态')
        requireValue(!['已确认','附条件确认','已批准'].includes(data.status) || data.decider && data.evidence,'确认或批准必须记录实际决定人和依据')
        after=this.put(id,'decision',data)
      } else if(type==='deployment.add' || type==='delivery.add') {
        const build=this.record(id,text(p,'build_id',true),'build')
        const refs=p.requirement_version_ids?this.versions(id,p,build.requirement_version_ids,type==='deployment.add'?'部署范围必须来自所选构建':'交付范围必须来自所选构建'):clone(build.requirement_version_ids)
        const data={...fields(p,['name','status','environment','evidence'],type==='deployment.add'?['name','status','environment']:['name','status']),build_id:build.id,requirement_version_ids:refs}
        data.evidence_path=this.sourceEvidence(id,p)
        enumeration(data.status,type==='deployment.add'?DEPLOYMENT_STATUSES:DELIVERY_STATUSES,'部署或交接状态')
        requireValue(!['已部署','已回滚','已交付','已完成','已提交','已签收','附条件签收','客户已确认'].includes(data.status) || data.evidence,'实际部署或交付必须填写证据')
        Object.assign(data,handoffFields(type.split('.')[0],p,data,requireValue))
        after=this.put(id,type==='deployment.add'?'deployment':'delivery',data); this.ref(id,after.id,build.id,'build')
        for(const v of data.requirement_version_ids)this.ref(id,after.id,v,'scope')
      } else throw new WorkshopError('不支持的管理操作',404)
      const revision=project.revision+1
      if(professionalDocs) {
        this.db.prepare('INSERT INTO operations(id,project_id,root,revision,status,payload) VALUES(?,?,?,?,?,?)').run(uid(),id,project.root,revision,'pending',JSON.stringify(professionalDocs))
      } else if(p.write_document===true) {
        requireValue(!p.path,'生成新文档时请清空已有资料路径')
        const record=type==='requirement.add'?after.version:after
        const requirement=type==='requirement.add'?after.requirement:['requirement.version','version.confirm'].includes(type)?this.record(id,record.requirement_id,'requirement'):null
        const versions=this.db.prepare("SELECT id,data FROM records WHERE project_id=? AND kind='version'").all(id).map(row=> { const v=JSON.parse(row.data); return {id:row.id,...v,requirement_name:this.record(id,v.requirement_id,'requirement').name} })
        const planned_paths=batched?this.db.prepare("SELECT payload FROM operations WHERE project_id=? AND status!='done'").all(id).flatMap(row=>JSON.parse(row.payload).map(doc=>doc.path)):[]
        const plan=documentPlan(type,project,record,{planned_paths,requirement_name:requirement?.name,previous:before,iteration:record.iteration_id?this.record(id,record.iteration_id,'iteration'):null,build:record.build_id?this.record(id,record.build_id,'build'):null},versions)
        if(batched) {
          const planned=new Set(this.db.prepare("SELECT payload FROM operations WHERE project_id=? AND status!='done'").all(id).flatMap(row=>JSON.parse(row.payload).map(doc=>doc.path)))
          requireValue(plan.docs.every(doc=>!planned.has(doc.path)),'同批操作将生成同名业务文件，请使用不同名称或版本',409)
        }
        record.path=plan.path
        if(type!=='project.note'){const {id:recordId,...body}=record; this.update(id,recordId,body)}
        this.db.prepare('INSERT INTO operations(id,project_id,root,revision,status,payload) VALUES(?,?,?,?,?,?)').run(uid(),id,project.root,revision,'pending',JSON.stringify(plan.docs))
      }
      this.db.prepare('UPDATE projects SET revision=? WHERE id=?').run(revision,id)
      this.audit(id,revision,type,before,type==='context.update'?{...after,_period_intent:p.start_new_period===true?'start':'keep'}:after)
      if(batched)return
      this.db.exec('COMMIT'); return this.retryOutputs(id)
    } catch(error) { if(!batched)try { this.db.exec('ROLLBACK') } catch {} throw error }
  }
  audit(project,revision,type,before,after) { this.db.prepare('INSERT INTO audit(project_id,revision,type,before_value,after_value,created_at) VALUES(?,?,?,?,?,?)').run(project,revision,type,before?JSON.stringify(before):null,JSON.stringify(after),timestamp()) }
  retryOutputs(projectId) {
    const operations=this.db.prepare("SELECT * FROM operations WHERE project_id=? AND status!='done' ORDER BY rowid").all(projectId)
    for(const operation of operations) {
      let result
      try { requireValue(this.project(projectId).root===operation.root,'项目目录已变化，请恢复原目录后重试'); result=writeOutputs(operation.root,JSON.parse(operation.payload)) }
      catch(error) { result={errors:[{error:error.message}]} }
      this.db.prepare('UPDATE operations SET status=?,error=? WHERE id=?').run(result.errors.length?'pending':'done',result.errors.map(e=>(e.path?e.path+'：':'')+e.error).join('；'),operation.id)
      if(result.errors.length)break
    }
    return this.snapshot()
  }
  export() {
    const snapshot=this.snapshot()
    return {format:'fde-workshop-harness-export',schema_version:SCHEMA,exported_at:timestamp(),...snapshot,audit:this.db.prepare('SELECT * FROM audit ORDER BY sequence').all().map(r=>({...r,before_value:r.before_value?JSON.parse(r.before_value):null,after_value:JSON.parse(r.after_value)}))}
  }
  importHistory(projectId) {
    if(!this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='import_batches'").get())return {batches:[],projects:[],source_audit:[]}
    const batches=this.db.prepare('SELECT digest,format,source_path,created_at,backup FROM import_batches ORDER BY created_at').all().map(row=>({...row,backup:JSON.parse(row.backup)}))
    if(!projectId)return {batches,projects:[],source_audit:[]}
    this.project(projectId,false)
    const histories=this.db.prepare('SELECT * FROM import_history WHERE project_id=? ORDER BY rowid').all(projectId)
    const digests=histories.map(r=>r.digest)
    const source_audit=digests.flatMap(digest=> {const row=this.db.prepare('SELECT payload FROM import_batches WHERE digest=?').get(digest); const source=JSON.parse(row.payload); return (source.raw_tables?.audit||[]).filter(r=>r.project_id===projectId)})
    return {batches:batches.filter(b=>digests.includes(b.digest)),projects:histories.map(r=>({project_id:r.project_id,registry:JSON.parse(r.registry),state:JSON.parse(r.state)})),source_audit}
  }
  backup() {
    const folder=this.backupDir || join(this.dataDir,'backups')
    requireValue(typeof folder==='string' && isAbsolute(folder),'备份目录必须是绝对路径')
    noLinks(folder)
    const code=resolve(CODE_ROOT),web=resolve(CODE_ROOT,'../fde-workbench')
    requireValue(!inside(code,folder) && !inside(folder,code) && !inside(web,folder) && !inside(folder,web),'备份位置不能包含插件或原工作台代码',403)
    requireValue(!/[/\\]FDEWorkbench(?:[/\\]|$)/i.test(folder),'不能使用原工作台的数据目录',403)
    requireValue(folder!==this.dataDir && !inside(folder,this.dataDir),'备份目录不能等于或包含个人数据目录',403)
    for(const project of this.db.prepare('SELECT root FROM projects').all())requireValue(!inside(project.root,folder) && !inside(folder,project.root),'备份目录不能包含项目原件或位于项目原件内',403)
    const volume=folder.match(/^\/Volumes\/([^/]+)(?:\/|$)/)
    if(volume) {
      const root='/Volumes/'+volume[1]
      requireValue(existsSync(root) && lstatSync(root).isDirectory(),'备份磁盘未连接，请先挂载磁盘：'+root,409)
      requireValue(folder!==root,'请在备份磁盘内指定独立文件夹')
    }
    mkdirSync(folder,{recursive:true,mode:0o700})
    const path=join(folder,'workshop-'+uid()+'.sqlite')
    this.db.prepare('VACUUM INTO ?').run(path)
    const candidate=new DatabaseSync(path,{readOnly:true}); try { validateDatabase(candidate) } finally { candidate.close() }
    if(process.platform!=='win32')chmodSync(path,0o600)
    return {path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}
  }
}
