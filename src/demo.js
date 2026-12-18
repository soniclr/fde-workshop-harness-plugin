import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID, createHash } from 'node:crypto'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { noLinks, requireValue } from './store.js'
import { Importer } from './import.js'
const SOURCE=fileURLToPath(new URL('../vendor/demo/',import.meta.url))
const PROJECTS=['云栖咨询助手','订单受理助手','知识接入梳理']
function copyMissing(source,target) {
  noLinks(source); noLinks(target)
  if(lstatSync(source).isDirectory()) {
    if(existsSync(target))requireValue(lstatSync(target).isDirectory(),'演示路径已有非目录内容，未覆盖',409)
    else mkdirSync(target,{recursive:true,mode:0o700})
    for(const entry of readdirSync(source))copyMissing(join(source,entry),join(target,entry))
  } else {
    requireValue(lstatSync(source).isFile(),'演示来源必须是普通文件')
    const content=readFileSync(source)
    if(existsSync(target))requireValue(lstatSync(target).isFile() && readFileSync(target).equals(content),'演示准备位置已有不同内容，保留原件并停止',409)
    else writeFileSync(target,content,{flag:'wx',mode:0o600})
  }
}
export function demoPaths(personalDataDir) {
  const base=dirname(personalDataDir),prefix=basename(personalDataDir)==='personal'?'':basename(personalDataDir)+'-'
  return {dataDir:join(base,prefix+'demo'),projectsDir:join(base,prefix+'demo-projects')}
}
export function seedDemo(store,projectsDir) {
  const db=store.db
  const hasSetup=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='demo_setup'").get()
  if(hasSetup && db.prepare('SELECT done FROM demo_setup WHERE id=1').get()?.done)return store.snapshot()
  // Removing every demo project later must never resurrect the frozen seed.
  if(db.prepare('SELECT id FROM projects LIMIT 1').get()) {
    db.exec('CREATE TABLE IF NOT EXISTS demo_setup(id INTEGER PRIMARY KEY,done INTEGER NOT NULL); INSERT OR REPLACE INTO demo_setup VALUES(1,1)')
    return store.snapshot()
  }
  noLinks(projectsDir); mkdirSync(projectsDir,{recursive:true,mode:0o700})
  const registry={kind:'fde-local-workbench-v1',projects:[]}
  for(const name of PROJECTS) {
    const root=join(projectsDir,name); copyMissing(join(SOURCE,name),root)
    const original=JSON.parse(readFileSync(join(root,'演示状态.json'),'utf8'))
    const project={id:'demo-'+({'云栖咨询助手':'support','订单受理助手':'orders','知识接入梳理':'knowledge'}[name]),name:name+' · 演示',root,demo:true}
    const state={...original,kind:'fde-local-workbench-v1',project_name:project.name,revision:0,activity:[{sequence:1,type:'demo.initialized',summary:'读取原版模拟项目副本',detail:'独立演示空间；不代表真实客户批准、执行或采用。'}]}
    for(const key of ['requirements','iterations','tasks','validations','decisions','deployments','deliveries'])state[key]??=[]
    const management=join(root,'工作台管理'); noLinks(management); mkdirSync(management,{recursive:true,mode:0o700})
    const path=join(management,'管理记录.json'),content=JSON.stringify(state,null,2)+'\n'
    if(existsSync(path))requireValue(readFileSync(path,'utf8')===content,'演示准备记录已有不同内容，未覆盖',409)
    else writeFileSync(path,content,{flag:'wx',mode:0o600})
    registry.projects.push(project)
  }
  const path=join(projectsDir,'演示项目注册表.json'),content=JSON.stringify(registry,null,2)+'\n'
  noLinks(path)
  if(existsSync(path))requireValue(readFileSync(path,'utf8')===content,'演示注册信息不同，保留原件',409)
  else writeFileSync(path,content,{flag:'wx',mode:0o600})
  const importer=new Importer(store),preview=importer.preview({path,format:'legacy-json'})
  importer.commit({token:preview.token,digest:preview.digest})
  db.exec('CREATE TABLE IF NOT EXISTS demo_setup(id INTEGER PRIMARY KEY,done INTEGER NOT NULL); INSERT OR REPLACE INTO demo_setup VALUES(1,1)')
  return store.snapshot()
}

const TEMPLATE_IDS={support:'云栖咨询助手',orders:'订单受理助手',knowledge:'知识接入梳理'}
const CODE_ROOT=resolve(fileURLToPath(new URL('../',import.meta.url)))
const inside=(root,path)=>{const r=relative(root,path);return r==='' || r!=='..' && !r.startsWith('..'+sep) && !isAbsolute(r)}
const intersects=(a,b)=>inside(a,b) || inside(b,a)
const sha=value=>createHash('sha256').update(value).digest('hex')

/** Each explicitly confirmed exercise is a new project copied from a frozen sample. */
export class DemoExercises {
  constructor(store,projectsDir){this.store=store;this.projectsDir=resolve(projectsDir);this.previews=new Map()}
  row(path){return this.store.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='demo_exercises'").get()?this.store.db.prepare('SELECT * FROM demo_exercises WHERE root=?').get(path):null}
  templates(){
    return {parent:this.projectsDir,templates:Object.entries(TEMPLATE_IDS).map(([id,name])=>{
      let n=1;while(existsSync(join(this.projectsDir,name+'-演练'+n)))n++
      return {id,name,suggested_name:name+'-演练'+n,description:'从原始模拟材料新建独立演练，现有项目和进展保留。'}
    })}
  }
  sourceDigest(template){
    const meta=JSON.parse(readFileSync(join(SOURCE,'SOURCE.json'),'utf8')),items=Object.entries(meta.sha256).filter(([path])=>path.startsWith(template+'/'))
    requireValue(items.length>0,'演练样例来源清单不存在',409)
    for(const [path,expected] of items){const file=join(SOURCE,path);noLinks(file);requireValue(sha(readFileSync(file))===expected,'演练样例已变化，请核对来源后重试',409)}
    return sha(JSON.stringify(items))
  }
  target(parent,name){
    requireValue(typeof parent==='string' && isAbsolute(parent),'请选择演练父目录的绝对路径')
    requireValue(typeof name==='string' && name===name.trim() && name.length>0 && name.length<=100 && !name.startsWith('.') && !/[\\/\0<>:"|?*\r\n]/.test(name) && !/[. ]$/.test(name),'演练名称必须是普通文件夹名称')
    const base=noLinks(resolve(parent)),path=noLinks(join(base,name))
    requireValue(existsSync(base) && lstatSync(base).isDirectory(),'演练父目录不存在或不是文件夹',404)
    requireValue(!intersects(path,this.store.dataDir) && !intersects(path,CODE_ROOT) && !intersects(path,resolve(CODE_ROOT,'../fde-workbench')) && !/[/\\]FDEWorkbench(?:[/\\]|$)/i.test(path),'演练目录必须独立于数据库和代码',403)
    for(const project of this.store.db.prepare('SELECT root FROM projects').all())requireValue(!intersects(path,project.root),'新演练不能覆盖项目或放进已有项目目录',403)
    const row=this.row(path)
    requireValue(!existsSync(path) || row?.status==='preparing','同名演练目录已经存在，请使用新名称；现有进展未重置',409)
    return {base,path,row}
  }
  preview({template_id,name,parent=this.projectsDir}={}){
    const template=TEMPLATE_IDS[template_id];requireValue(template,'请选择已知演练样例')
    const {path,row}=this.target(parent,name)
    if(row)requireValue(row.template_id===template_id && row.name===name,'未完成演练与所选样例不符，请使用新目录',409)
    const source_digest=this.sourceDigest(template),id=row?.id || 'exercise-'+randomUUID(),token=randomUUID(),expires=Date.now()+600000
    const digest=sha(JSON.stringify({id,template_id,name,path,source_digest}))
    const value={token,digest,template_id,template_name:template,name,path,parent:dirname(path),project_id:id,resuming:!!row,notes:['将原样例复制成新的独立演练，不修改或重置现有项目。','样例中的验证、批准和部署是模拟状态，不代表真实客户执行。','确认后登记到演示数据库；个人数据库不受影响。']}
    for(const [key,p] of this.previews)if(p.expires<Date.now())this.previews.delete(key)
    requireValue(this.previews.size<50,'演练预览过多，请稍后重试',429)
    this.previews.set(token,{...value,expires,source_digest})
    return value
  }
  confirm({token,digest}={}){
    const p=this.previews.get(token);requireValue(p && p.expires>Date.now() && p.digest===digest,'演练预览已失效，请重新预览',409)
    this.previews.delete(token)
    const {path,row}=this.target(p.parent,p.name),template=TEMPLATE_IDS[p.template_id]
    requireValue(!row || row.id===p.project_id,'演练准备状态已变化，请重新预览后继续',409)
    requireValue(this.sourceDigest(template)===p.source_digest,'演练样例已变化，请重新预览',409)
    const db=this.store.db
    db.exec('CREATE TABLE IF NOT EXISTS demo_exercises(id TEXT PRIMARY KEY,template_id TEXT NOT NULL,name TEXT NOT NULL,root TEXT NOT NULL UNIQUE,status TEXT NOT NULL,created_at TEXT NOT NULL)')
    db.prepare('INSERT OR IGNORE INTO demo_exercises VALUES(?,?,?,?,?,?)').run(p.project_id,p.template_id,p.name,path,'preparing',new Date().toISOString())
    try{
      copyMissing(join(SOURCE,template),path)
      const original=JSON.parse(readFileSync(join(path,'演示状态.json'),'utf8'))
      const state={...original,kind:'fde-local-workbench-v1',project_name:p.name,revision:0,activity:[{sequence:1,type:'demo.exercise.created',summary:'从原样例新建独立演练',detail:'原样例：'+template+'；模拟状态不代表真实执行。'}]}
      for(const key of ['requirements','iterations','tasks','validations','decisions','deployments','deliveries'])state[key]??=[]
      const management=join(this.store.dataDir,'exercise-sources',p.project_id);noLinks(management);mkdirSync(management,{recursive:true,mode:0o700})
      const registryPath=join(management,'演练接手源.json')
      // The single-project envelope keeps the new identity and frozen state together.
      // Its explicit root remains the new project copy, not this private source folder.
      const imported={project:{id:p.project_id,name:p.name,root:path,demo:true},state}
      const content=JSON.stringify(imported,null,2)+'\n'
      if(existsSync(registryPath))requireValue(readFileSync(registryPath,'utf8')===content,'演练准备来源已有不同内容，已保留',409)
      else writeFileSync(registryPath,content,{flag:'wx',mode:0o600})
      const importer=new Importer(this.store),preview=importer.preview({path:registryPath,format:'legacy-json'})
      importer.commit(preview)
      db.prepare("UPDATE demo_exercises SET status='ready' WHERE id=?").run(p.project_id)
      return {project_id:p.project_id,path,name:p.name,snapshot:this.store.snapshot()}
    }catch(error){error.message='演练尚未接入，已创建的原件保留；修复权限后按相同名称重新预览可继续。'+error.message;throw error}
  }
}
