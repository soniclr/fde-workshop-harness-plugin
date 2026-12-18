import { WorkshopStore, requireValue } from './store.js'
import { ProjectFiles } from './project-files.js'
import { Importer } from './import.js'
import { WebAdapter } from './web-adapter.js'
import { demoPaths, seedDemo, DemoExercises } from './demo.js'
import { assistantContext } from './assistant-context.js'
import { isAbsolute,relative,resolve,sep } from 'node:path'

const contains=(root,path)=>{const rel=relative(resolve(root),resolve(path));return rel==='' || rel!=='..' && !rel.startsWith('..'+sep) && !isAbsolute(rel)}
const intersects=(left,right)=>contains(left,right)||contains(right,left)

/** The demo store is opened only after an explicit client mode selection. */
export class Workspaces {
  constructor(personalStore,{demoBaseDir=personalStore.dataDir}={}) { this.personalStore=personalStore; this.demoBaseDir=demoBaseDir; this.adapters=new Map(); this.demoStore=null }
  adapter(mode='personal') {
    requireValue(['personal','demo'].includes(mode),'工作空间模式无效')
    if(mode==='demo') {
      const paths=demoPaths(this.demoBaseDir),personalRoots=this.personalStore.db.prepare('SELECT root FROM projects').all().map(p=>p.root)
      for(const target of [paths.dataDir,paths.projectsDir]) {
        requireValue(!intersects(target,this.personalStore.dataDir),'演示空间位置与个人管理数据重叠，请先调整个人数据位置；未打开演示数据库',409)
        requireValue(personalRoots.every(root=>!intersects(target,root)),'演示空间位置与个人项目原件重叠，请先核对项目位置；未写入演示数据',409)
      }
    }
    let adapter=this.adapters.get(mode)
    if(!adapter) {
      let store=this.personalStore
      if(mode==='demo') {
        const paths=demoPaths(this.demoBaseDir)
        const candidate=new WorkshopStore(paths.dataDir)
        try { seedDemo(candidate,paths.projectsDir) } catch(error) {candidate.close();throw error}
        this.demoStore=candidate; store=candidate
      }
      adapter=new WebAdapter(store,{files:new ProjectFiles(store.dataDir),importer:new Importer(store),mode})
      this.adapters.set(mode,adapter)
    }
    return adapter
  }
  async request(payload) {
    const mode=payload.mode || 'personal', adapter=this.adapter(mode)
    const url=new URL(payload.path,'http://workshop.local'),body=payload.body
    if(url.pathname==='/api/project-files')return adapter.files.tree(adapter.store.project(url.searchParams.get('project_id')).root)
    if(url.pathname==='/api/assistant-context')return assistantContext(adapter.store,{...body,mode})
    if(url.pathname==='/api/import/preview')return adapter.importer.preview(body)
    if(url.pathname==='/api/import/confirm') {const result=adapter.importer.commit(body);return {...result,state:adapter.state()}}
    if(url.pathname.startsWith('/api/demo/')) {
      requireValue(mode==='demo','新建演练只用于演示空间',403)
      this.exercises??=new DemoExercises(adapter.store,demoPaths(this.demoBaseDir).projectsDir)
      if(url.pathname==='/api/demo/templates')return this.exercises.templates()
      if(url.pathname==='/api/demo/preview')return this.exercises.preview(body)
      if(url.pathname==='/api/demo/create') {const value=this.exercises.confirm(body);return {...value,state:adapter.state(value.project_id)}}
    }
    return adapter.request(payload.path,body)
  }
  close() { this.demoStore?.close(); this.demoStore=null; this.adapters.clear() }
}
