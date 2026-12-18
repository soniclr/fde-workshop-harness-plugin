import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { accessSync, constants, existsSync, lstatSync, readdirSync, mkdirSync, readFileSync, writeFileSync, openSync, closeSync, fsyncSync, renameSync, unlinkSync, copyFileSync, chmodSync, rmdirSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WorkshopStore, defaultDataDir, noLinks, requireValue, text, validateDatabase } from './store.js'
import { demoPaths } from './demo.js'
import { previewProjectFiles, writeProjectBundle, inspectProjectBundle, restoreProjectFiles } from './project-backups.js'

const CODE_ROOT=resolve(fileURLToPath(new URL('../',import.meta.url)))
const WEB_ROOT=resolve(CODE_ROOT,'../fde-workbench')
const inside=(root,path)=>{const r=relative(root,path);return r==='' || !isAbsolute(r) && r!=='..' && !r.startsWith('..'+sep)}
const intersects=(a,b)=>inside(a,b) || inside(b,a)
const quote=name=>'"'+name.replaceAll('"','""')+'"'
const json=value=>JSON.stringify(value,(_key,v)=>typeof v==='bigint'?{$integer:String(v)}:v instanceof Uint8Array?{$blob:Buffer.from(v).toString('base64')}:v)

/** Includes every application table (imports, output queue and Web settings too). */
function fingerprint(db) {
  const hash=createHash('sha256')
  hash.update(json(db.prepare('PRAGMA application_id').get()))
  hash.update(json(db.prepare('PRAGMA user_version').get()))
  const schema=db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').all()
  hash.update(json(schema))
  for(const table of schema.filter(row=>row.type==='table')) {
    hash.update(table.name+'\0')
    const statement=db.prepare('SELECT * FROM '+quote(table.name))
    statement.setReadBigInts(true)
    // VACUUM may change rowids; compare actual values, including duplicate rows.
    for(const row of statement.all().map(json).sort())hash.update(row+'\0')
  }
  return hash.digest('hex')
}

function directory(path) {
  noLinks(path)
  if(existsSync(path))requireValue(lstatSync(path).isDirectory(),'位置必须是文件夹：'+path)
}

function selectedPath(raw,label) {
  requireValue(typeof raw==='string' && raw.trim() && !raw.includes('\0') && raw.length<=4096,'请填写'+label+'的绝对路径')
  requireValue(isAbsolute(raw.trim()),label+'必须是绝对路径')
  return resolve(raw.trim())
}

function absolute(raw,label) {
  const path=selectedPath(raw,label)
  noLinks(path)
  requireValue(path!==homedir() && dirname(path)!==path,'请为'+label+'指定独立文件夹')
  requireValue(!intersects(path,CODE_ROOT) && !intersects(path,WEB_ROOT),'位置不能包含插件或原工作台代码',403)
  requireValue(!/[/\\]FDEWorkbench(?:[/\\]|$)/i.test(path),'不能使用原工作台的数据目录',403)
  // Do not turn a disconnected external disk into a new directory on the boot disk.
  const volume=path.match(/^\/Volumes\/([^/]+)(?:\/|$)/)
  if(volume) {
    const root='/Volumes/'+volume[1]
    requireValue(existsSync(root) && lstatSync(root).isDirectory(),'外部磁盘未连接，请先挂载磁盘：'+root,409)
    requireValue(path!==root,'请在外部磁盘内指定独立文件夹')
  }
  directory(path)
  return path
}

function writable(path) {
  let parent=path
  while(!existsSync(parent))parent=dirname(parent)
  directory(parent)
  requireValue((lstatSync(parent).mode&0o222)!==0,'目录没有写入权限：'+parent,403)
  try{accessSync(parent,constants.W_OK|constants.X_OK)}catch{requireValue(false,'目录不可写：'+parent,403)}
}

function createPrivateDirectory(path) {
  directory(path); writable(path)
  mkdirSync(path,{recursive:true,mode:0o700})
  directory(path); writable(path)
}

function syncFile(path) {
  const fd=openSync(path,'r')
  try{fsyncSync(fd)}finally{closeSync(fd)}
}

/** Stable pointer outside the movable personal store. No directory scan or fallback. */
export class StorageLocations {
  constructor({settingsPath=join(dirname(defaultDataDir()),'locations.json'),defaultDir=defaultDataDir(),lockedDataDir}={}) {
    // Validate before resolve: relative Host paths must not become implicit absolute paths.
    this.settingsPath=selectedPath(settingsPath,'位置配置文件')
    this.defaultDir=selectedPath(lockedDataDir || defaultDir,'个人数据目录')
    this.locked=!!lockedDataDir
    this.previews=new Map()
    this.restorePreviews=new Map()
    this.bundlePreviews=new Map()
    this.store=null
    this.error=''
    this.saved=false
    this.dataDir=this.defaultDir
    this.backupDir=join(this.dataDir,'backups')
    this.previousDataDir=''
    this.selectionKnown=true
    try {
      requireValue(isAbsolute(settingsPath),'位置配置文件必须是绝对路径')
      noLinks(this.settingsPath)
      if(existsSync(this.settingsPath)) {
        this.selectionKnown=false
        requireValue(lstatSync(this.settingsPath).isFile() && lstatSync(this.settingsPath).size<65536,'位置配置文件无效，请保留原件后检查',409)
        const saved=JSON.parse(readFileSync(this.settingsPath,'utf8'))
        requireValue(saved.version===1,'位置配置版本未知，请保留原件后检查',409)
        // Record the selected pointer before checking whether its disk is connected.
        // reload() can then retry this exact location without opening a default old copy.
        const savedDataDir=selectedPath(saved.data_dir,'个人数据目录')
        if(!this.locked)this.dataDir=savedDataDir
        this.backupDir=selectedPath(saved.backup_dir || join(this.dataDir,'backups'),'备份目录')
        this.previousDataDir=typeof saved.previous_data_dir==='string'?saved.previous_data_dir:''
        this.saved=!this.locked || savedDataDir===this.dataDir
        this.selectionKnown=true
      }
      this.dataDir=absolute(this.dataDir,'个人数据目录')
      this.outsideDemo(this.dataDir)
      // A saved selection must contain its database. Never replace missing data with an empty store.
      if(this.saved)this.requireExistingDatabase()
      this.store=new WorkshopStore(this.dataDir)
      this.store.backupDir=this.backupDir
    } catch(error) {
      this.error=error.message || '数据位置不可用，请检查磁盘和权限'
    }
  }

  requireExistingDatabase() {
    noLinks(join(this.dataDir,'workshop.sqlite'))
    requireValue(existsSync(join(this.dataDir,'workshop.sqlite')) && lstatSync(join(this.dataDir,'workshop.sqlite')).isFile(),'已设置的数据目录缺少 workshop.sqlite；请连接原磁盘或恢复数据库后重新检查，不会创建空库',409)
  }

  status() {
    let backupError=''
    try{absolute(this.backupDir,'备份目录');this.outsideDemo(this.backupDir);writable(this.backupDir)}catch(error){backupError=error.message}
    return {
      data_dir:this.dataDir,backup_dir:this.backupDir,default_data_dir:this.defaultDir,
      settings_path:this.settingsPath,data_dir_locked:this.locked,available:!!this.store,
      previous_data_dir:this.previousDataDir,
      backup_available:!backupError,...(backupError?{backup_error:backupError}:{}),
      ...(this.error?{error:this.error}:{}),
    }
  }

  reload() {
    if(this.store)return this.status()
    try {
      requireValue(this.selectionKnown,'位置配置文件无效，无法确定原数据位置；请先检查配置文件，不会回退创建空库',409)
      absolute(this.dataDir,'个人数据目录')
      this.outsideDemo(this.dataDir)
      this.requireExistingDatabase()
      const store=new WorkshopStore(this.dataDir)
      store.backupDir=this.backupDir
      this.store=store;this.error=''
    } catch(error){this.error=error.message}
    return this.status()
  }

  validateLocations(dataDir,backupDir) {
    requireValue(this.store,'个人管理数据不可用。请连接原磁盘并重新检查；不会迁移或新建空库',409)
    const data=absolute(dataDir,'个人数据目录'), backup=absolute(backupDir,'备份目录')
    requireValue(!this.locked || data===this.dataDir,'个人数据目录由宿主配置或环境变量指定，请先在宿主配置中调整',409)
    requireValue(!inside(data,this.settingsPath),'数据目录不能包含固定位置配置文件',403)
    requireValue(backup!==data && !inside(backup,data),'备份目录不能等于或包含个人数据目录',403)
    const migrate=data!==this.dataDir
    if(migrate) {
      requireValue(!intersects(data,this.dataDir),'新旧个人数据目录不能相互包含',403)
      requireValue(!intersects(data,this.backupDir),'新数据目录不能包含或位于原备份目录中',403)
      requireValue(!existsSync(data) || readdirSync(data).length===0,'目标目录必须是新目录或空目录；已有数据不会覆盖',409)
    }
    for(const project of this.store.db.prepare('SELECT root FROM projects').all()) {
      requireValue(!intersects(data,project.root) && !intersects(backup,project.root),'数据与备份目录不能包含项目原件或位于项目原件内',403)
    }
    this.outsideDemo(data);this.outsideDemo(backup)
    writable(data);writable(backup)
    return {data,backup,migrate}
  }

  outsideDemo(path) {
    // Host keeps demo paths anchored to defaultDir across personal migrations.
    // Keep the same shared derivation, so a personal pointer cannot alias demo.
    const reserved=demoPaths(this.defaultDir)
    requireValue(!intersects(path,reserved.dataDir) && !intersects(path,reserved.projectsDir),'个人数据与备份位置不能包含或位于演示数据、演示项目目录内',403)
  }

  preview(payload={}) {
    const dataDir=text(payload,'data_dir',true,4096), backupDir=text(payload,'backup_dir',true,4096)
    const {data,backup,migrate}=this.validateLocations(dataDir,backupDir)
    const sourceDigest=fingerprint(this.store.db)
    const token=randomUUID(),expires=Date.now()+10*60*1000
    const projectCount=this.store.db.prepare('SELECT COUNT(*) AS n FROM projects').get().n
    const recordCount=this.store.db.prepare('SELECT COUNT(*) AS n FROM records').get().n
    const result={token,digest:createHash('sha256').update(json({data,backup,sourceDigest})).digest('hex'),current_data_dir:this.dataDir,data_dir:data,backup_dir:backup,migrate,project_count:projectCount,record_count:recordCount,expires_at:new Date(expires).toISOString(),notes:[
      migrate?'复制并校验完整管理数据库后切换；原数据目录保留，可用于人工恢复。':'个人管理数据库保持当前位置。',
      '管理数据库包含导入留存、审计历史和输出待办；外部项目原件及其位置保持不变。',
      '历史备份保留在原目录，不会搬移；今后备份写入指定的备份目录。',
    ]}
    for(const [key,value] of this.previews)if(value.expires<Date.now())this.previews.delete(key)
    requireValue(this.previews.size<50,'位置预览过多，请稍后重试',429)
    this.previews.set(token,{...result,sourceDigest,expires})
    return result
  }

  savePreferences(data,backup,previousDataDir) {
    noLinks(this.settingsPath)
    requireValue(!existsSync(this.settingsPath) || lstatSync(this.settingsPath).isFile(),'位置配置文件不可写，请保留当前数据目录',409)
    createPrivateDirectory(dirname(this.settingsPath))
    const temp=join(dirname(this.settingsPath),'.locations-'+randomUUID()+'.json')
    try {
      writeFileSync(temp,JSON.stringify({version:1,data_dir:data,backup_dir:backup,previous_data_dir:previousDataDir},null,2)+'\n',{flag:'wx',mode:0o600})
      syncFile(temp)
      noLinks(this.settingsPath)
      renameSync(temp,this.settingsPath)
      // Some platforms do not support syncing a directory; the pointer itself is already fsynced.
      try{syncFile(dirname(this.settingsPath))}catch{}
    } finally {if(existsSync(temp))unlinkSync(temp)}
  }

  confirm(payload={}) {
    const token=text(payload,'token',true), digest=text(payload,'digest',true)
    const preview=this.previews.get(token)
    requireValue(preview && preview.expires>Date.now() && preview.digest===digest,'位置预览已失效，请重新预览',409)
    this.previews.delete(token)
    const {data,backup,migrate}=this.validateLocations(preview.data_dir,preview.backup_dir)
    requireValue(fingerprint(this.store.db)===preview.sourceDigest,'管理记录已变化，请重新预览后再切换位置',409)
    const old=this.store
    let candidate=null,stage='',target='',ownsTarget=false,locked=false,committed=false
    try {
      if(migrate) {
        createPrivateDirectory(data)
        // Checking again after mkdir also rejects changes between preview and confirm.
        requireValue(readdirSync(data).length===0,'目标目录已有内容，请重新选择空目录',409)
        stage=join(data,'.migration-'+randomUUID()+'.sqlite')
        old.db.prepare('VACUUM INTO ?').run(stage)
        if(process.platform!=='win32')chmodSync(stage,0o600)
        syncFile(stage)
        old.db.exec('BEGIN IMMEDIATE');locked=true
        requireValue(fingerprint(old.db)===preview.sourceDigest,'管理记录已变化，请重新预览后再切换位置',409)
        const check=new DatabaseSync(stage,{readOnly:true})
        try {
          requireValue(fingerprint(check)===preview.sourceDigest,'复制的数据校验不一致，已保留原数据目录',409)
        } finally {check.close()}
        target=join(data,'workshop.sqlite');noLinks(target)
        // Exclusive copying also works on external disks without hard-link support.
        copyFileSync(stage,target,constants.COPYFILE_EXCL);ownsTarget=true
        unlinkSync(stage);stage=''
        candidate=new WorkshopStore(data)
        requireValue(fingerprint(candidate.db)===preview.sourceDigest,'目标数据库校验不一致，已保留原数据目录',409)
        candidate.backupDir=backup
      } else {
        old.db.exec('BEGIN IMMEDIATE');locked=true
        requireValue(fingerprint(old.db)===preview.sourceDigest,'管理记录已变化，请重新预览后再保存位置',409)
      }
      createPrivateDirectory(backup)
      if(migrate) {
        syncFile(target)
        // Publish the new database directory entry durably before its stable pointer.
        try{syncFile(data)}catch{}
      }
      this.savePreferences(data,backup,migrate?this.dataDir:this.previousDataDir)
      committed=true
      if(locked){try{old.db.exec('COMMIT')}catch{try{old.db.exec('ROLLBACK')}catch{}}locked=false}
      if(migrate) {
        this.previousDataDir=this.dataDir
        this.dataDir=data
        this.store=candidate;candidate=null
        try{old.close()}catch{}
      }
      this.backupDir=backup;this.store.backupDir=backup;this.saved=true;this.error=''
      this.previews.clear()
      return {...this.status(),migrated:migrate,notes:preview.notes}
    } finally {
      if(locked){try{old.db.exec('ROLLBACK')}catch{}}
      candidate?.close()
      if(stage && existsSync(stage))unlinkSync(stage)
      if(!committed && ownsTarget)for(const path of [target,target+'-wal',target+'-shm'])if(existsSync(path))unlinkSync(path)
      // Never remove a directory: it may have existed or received unrelated files.
    }
  }

  previewBundle(payload={}) {
    requireValue(this.store,'个人管理库不可用，不能创建备份',409)
    const ids=payload.project_ids??[],extras=payload.extra_files??[]
    requireValue(Array.isArray(ids)&&ids.length<=1000&&ids.every(id=>typeof id==='string')&&new Set(ids).size===ids.length,'请选择不重复的项目')
    requireValue(ids.length>0||Array.isArray(extras)&&extras.length>0,'请至少选择一个项目或一个原件文件')
    absolute(this.backupDir,'备份目录');this.outsideDemo(this.backupDir);writable(this.backupDir)
    const projects=ids.map(id=>{const p=this.store.db.prepare('SELECT id,name,root FROM projects WHERE id=?').get(id);requireValue(p,'所选项目不存在，请刷新后重选',404);return p})
    const plan=previewProjectFiles(projects,extras,this.backupDir),current=fingerprint(this.store.db)
    const token=randomUUID(),expires=Date.now()+10*60*1000
    const digest=createHash('sha256').update(json({plan:plan.files_digest,current,backup:this.backupDir,data:this.dataDir})).digest('hex')
    const value={...plan,token,digest,backup_dir:this.backupDir,project_count:projects.length,record_count:this.store.db.prepare('SELECT COUNT(*) AS n FROM records').get().n,coverage:{managed_database:true,project_originals:true,selected_projects:projects.length,extra_files:plan.extras.length},expires_at:new Date(expires).toISOString()}
    for(const [key,p] of this.bundlePreviews)if(p.expires<Date.now())this.bundlePreviews.delete(key)
    requireValue(this.bundlePreviews.size<30,'备份预览过多，请稍后重试',429)
    this.bundlePreviews.set(token,{...value,expires,current,data_dir:this.dataDir,project_ids:ids,extra_files:extras})
    return value
  }

  confirmBundle(payload={}) {
    const token=text(payload,'token',true),digest=text(payload,'digest',true),p=this.bundlePreviews.get(token)
    requireValue(p&&p.expires>Date.now()&&p.digest===digest,'备份预览已失效，请重新预览',409);this.bundlePreviews.delete(token)
    requireValue(p.can_apply,'原件存在不可用项，请重新选择后预览',409)
    requireValue(this.store&&this.dataDir===p.data_dir&&this.backupDir===p.backup_dir&&fingerprint(this.store.db)===p.current,'管理记录或保存位置已变化，请重新预览',409)
    const projects=p.project_ids.map(id=>this.store.db.prepare('SELECT id,name,root FROM projects WHERE id=?').get(id))
    const fresh=previewProjectFiles(projects,p.extra_files,this.backupDir)
    requireValue(fresh.files_digest===p.files_digest,'原件在预览后变化，请重新预览',409)
    createPrivateDirectory(this.backupDir);const path=join(this.backupDir,'fde-backup-'+randomUUID())
    let locked=false
    try {
      return writeProjectBundle({plan:fresh,directory:path,writeDatabase:dest=>{
        this.store.db.prepare('VACUUM INTO ?').run(dest);if(process.platform!=='win32')chmodSync(dest,0o600);syncFile(dest)
        this.store.db.exec('BEGIN IMMEDIATE');locked=true
        requireValue(fingerprint(this.store.db)===p.current,'管理记录在复制时变化，请重新预览',409)
        const check=this.backupMetadata(dest)
        requireValue(check.content_digest===p.current,'数据库复制校验失败',409)
        return {size:check.size,sha256:check.sha256,content_digest:check.content_digest,project_count:check.project_count,record_count:check.record_count,schema_version:check.schema_version}
      }})
    } finally {if(locked)try{this.store.db.exec('ROLLBACK')}catch{}}
  }

  backupMetadata(path) {
    const source=selectedPath(path,'备份文件');noLinks(source)
    if(existsSync(source)&&lstatSync(source).isDirectory()) {
      const bundle=inspectProjectBundle(source),db=this.backupMetadata(bundle.database_path),m=bundle.manifest
      requireValue(db.content_digest===m.database.content_digest&&db.project_count===m.database.project_count&&db.record_count===m.database.record_count,'原件备份数据库与清单不一致',409)
      for(const project of m.projects)requireValue(db.projects.some(p=>p.id===project.id&&p.root===project.original_root),'原件备份的项目映射与数据库不一致',409)
      return {...db,path:source,name:source.split(sep).at(-1),kind:'project-bundle',sha256:bundle.sha256,created_at:m.created_at,size:bundle.size,file_count:bundle.file_count,coverage:{managed_database:true,project_originals:true,selected_projects:m.projects.length,extra_files:m.extras.length},bundle:{...bundle,directory:source}}
    }
    requireValue(source!==this.store?.path,'请选择独立备份，不要选择当前运行中的管理数据库',409)
    requireValue(existsSync(source) && lstatSync(source).isFile(),'备份文件不存在或不是普通文件',404)
    const st=lstatSync(source)
    requireValue(st.size>0 && st.size<=512*1024*1024,'备份文件为空或超过512MiB，请核对来源',413)
    // A running WAL database is not an independent backup file.
    requireValue(!existsSync(source+'-wal') || lstatSync(source+'-wal').size===0,'请选择已生成的独立备份，不要选择仍在运行的数据库',409)
    // SQLite READONLY alone may still create WAL/SHM sidecars in the source
    // directory. Immutable mode reads this verified standalone file without them.
    const uri=pathToFileURL(source);uri.searchParams.set('immutable','1')
    const db=new DatabaseSync(uri.href,{readOnly:true})
    try {
      validateDatabase(db)
      const projects=db.prepare('SELECT id,name,root,archived FROM projects ORDER BY created_at,id').all().map(p=>({...p,archived:!!p.archived}))
      return {path:source,name:source.split(sep).at(-1),created_at:st.mtime.toISOString(),size:st.size,valid:true,schema_version:db.prepare('PRAGMA user_version').get().user_version,sha256:createHash('sha256').update(readFileSync(source)).digest('hex'),content_digest:fingerprint(db),project_count:projects.length,record_count:db.prepare('SELECT COUNT(*) AS n FROM records').get().n,projects}
    } finally {db.close()}
  }

  listBackups({limit=40}={}) {
    requireValue(Number.isInteger(limit) && limit>=1 && limit<=100,'备份列表数量应为1至100')
    const coverage={managed_database:true,project_originals:false,description:'包含管理记录、历史、导入留存和输出待办；外部项目原件需另外备份。'}
    try {
      absolute(this.backupDir,'备份目录')
      this.outsideDemo(this.backupDir)
      if(!existsSync(this.backupDir))return {directory:this.backupDir,available:true,items:[],coverage}
      const candidates=readdirSync(this.backupDir,{withFileTypes:true}).filter(e=>e.isFile() && /\.(?:sqlite3?|db)$/i.test(e.name) || e.isDirectory() && /^fde-backup-/.test(e.name)).map(e=>({path:join(this.backupDir,e.name),time:lstatSync(join(this.backupDir,e.name)).mtimeMs})).sort((a,b)=>b.time-a.time).slice(0,limit)
      const items=candidates.map(({path})=>{try{const {projects,content_digest,bundle,...value}=this.backupMetadata(path);return value}catch(error){return {path,name:path.split(sep).at(-1),valid:false,error:error.message}}})
      return {directory:this.backupDir,available:true,items,coverage}
    } catch(error){return {directory:this.backupDir,available:false,error:error.message,items:[],coverage}}
  }

  restoreTarget(raw,backup) {
    const target=absolute(raw,'恢复目标目录')
    this.outsideDemo(target)
    requireValue(!existsSync(target),'恢复目标必须是不存在的全新目录，不能覆盖或混入现有数据',409)
    requireValue(!this.locked || target===this.dataDir,'个人数据目录由宿主配置或环境变量固定；请先调整宿主配置再切换恢复目录',409)
    requireValue(!inside(target,this.settingsPath),'恢复目录不能包含位置配置文件',403)
    requireValue(!intersects(target,this.dataDir) || !this.store && target===this.dataDir,'恢复目录不能包含或位于当前管理目录内',403)
    requireValue(!intersects(target,this.backupDir),'恢复目录不能包含或位于备份目录内',403)
    requireValue(!intersects(target,backup.path),'恢复目录不能包含或位于备份来源内',403)
    const roots=[...backup.projects,...(this.store?this.store.db.prepare('SELECT root FROM projects').all():[])]
    for(const project of roots)requireValue(!intersects(target,project.root),'恢复目录不能包含项目原件或位于项目原件内',403)
    writable(target)
    return target
  }

  previewRestore(payload={}) {
    const backup=this.backupMetadata(text(payload,'path',true,4096))
    const target=this.restoreTarget(text(payload,'target_dir',true,4096),backup)
    const current=this.store?fingerprint(this.store.db):null
    const currentCounts=this.store?{project_count:this.store.db.prepare('SELECT COUNT(*) AS n FROM projects').get().n,record_count:this.store.db.prepare('SELECT COUNT(*) AS n FROM records').get().n}:null
    const token=randomUUID(),expires=Date.now()+10*60*1000
    const digest=createHash('sha256').update(json({source:backup.sha256,content:backup.content_digest,target,current,dataDir:this.dataDir})).digest('hex')
    const value={token,digest,path:backup.path,target_dir:target,sha256:backup.sha256,project_count:backup.project_count,record_count:backup.record_count,projects:backup.projects,current_data_dir:this.dataDir,current_available:!!this.store,current_counts:currentCounts,coverage:{managed_database:true,project_originals:false},notes:['校验备份后恢复到全新目录，再切换个人管理库；原库和备份文件保留。','恢复会回到备份时的管理状态，当前库之后新增的记录不会自动合并。','备份不含外部项目原件；恢复后仍需核对每个项目目录是否可用。']}
    if(backup.bundle) {
      value.kind='project-bundle';value.coverage=backup.coverage;value.data_dir=join(target,'data')
      value.project_mappings=backup.bundle.manifest.projects.map(p=>({...p,restored_root:join(target,p.relative_root)}))
      value.extra_files=backup.bundle.manifest.extras.map(p=>({...p,restored_path:join(target,p.path),requires_reselect:true}))
      value.notes=['校验记录库和所选原件后恢复到全新目录；原库、原件及备份保持原位。','只有本包勾选的项目重绑定到恢复副本，未选项目仍指向原位置；待输出文件同步指向恢复副本。','另选文件恢复到 extras 目录，项目中的历史原始路径保留供查证，不自动改写证据；附件和助手资料需重新选择授权。','恢复会回到备份时的状态；之后新增的记录不会自动合并。']
    }
    for(const [key,p] of this.restorePreviews)if(p.expires<Date.now())this.restorePreviews.delete(key)
    requireValue(this.restorePreviews.size<30,'恢复预览过多，请稍后重试',429)
    this.restorePreviews.set(token,{...value,expires,content_digest:backup.content_digest,currentDigest:current})
    return value
  }

  confirmRestore(payload={}) {
    const token=text(payload,'token',true),digest=text(payload,'digest',true),preview=this.restorePreviews.get(token)
    requireValue(preview && preview.expires>Date.now() && preview.digest===digest,'恢复预览已失效，请重新预览',409)
    this.restorePreviews.delete(token)
    requireValue(this.dataDir===preview.current_data_dir && (this.store?fingerprint(this.store.db):null)===preview.currentDigest,'当前管理记录或位置已变化，请重新预览后恢复',409)
    const backup=this.backupMetadata(preview.path)
    requireValue(backup.sha256===preview.sha256 && backup.content_digest===preview.content_digest,'备份在预览后发生变化，请重新选择并预览',409)
    if(backup.bundle)return this.confirmBundleRestore(preview,backup)
    const target=this.restoreTarget(preview.target_dir,backup),old=this.store,dest=join(target,'workshop.sqlite')
    let candidate=null,ownsTarget=false,createdDirectory=false,committed=false,locked=false
    try {
      if(old){old.db.exec('BEGIN IMMEDIATE');locked=true;requireValue(fingerprint(old.db)===preview.currentDigest,'当前记录发生变化，请重新预览',409)}
      createPrivateDirectory(target);createdDirectory=true
      requireValue(readdirSync(target).length===0,'恢复目标在确认时已有内容，未覆盖',409)
      copyFileSync(backup.path,dest,constants.COPYFILE_EXCL);ownsTarget=true
      if(process.platform!=='win32')chmodSync(dest,0o600)
      requireValue(createHash('sha256').update(readFileSync(dest)).digest('hex')===backup.sha256,'恢复副本校验失败，原数据未切换',409)
      candidate=new WorkshopStore(target)
      // Schema1 is upgraded by WorkshopStore after its own pre-upgrade backup.
      requireValue(candidate.db.prepare('SELECT COUNT(*) AS n FROM projects').get().n===backup.project_count && candidate.db.prepare('SELECT COUNT(*) AS n FROM records').get().n===backup.record_count,'恢复后的记录数量不一致，已保留原数据',409)
      if(backup.schema_version===candidate.db.prepare('PRAGMA user_version').get().user_version)requireValue(fingerprint(candidate.db)===backup.content_digest,'恢复后的内容校验不一致，已保留原数据',409)
      syncFile(dest);try{syncFile(target)}catch{}
      candidate.backupDir=this.backupDir
      this.savePreferences(target,this.backupDir,this.dataDir);committed=true
      if(locked){try{old.db.exec('COMMIT')}catch{try{old.db.exec('ROLLBACK')}catch{}}locked=false}
      this.previousDataDir=this.dataDir;this.dataDir=target;this.store=candidate;candidate=null;this.error='';this.saved=true;this.selectionKnown=true
      try{old?.close()}catch{}
      this.previews.clear();this.restorePreviews.clear()
      return {...this.status(),restored:true,source_path:backup.path,sha256:backup.sha256,project_count:backup.project_count,record_count:backup.record_count,notes:preview.notes}
    } finally {
      if(locked){try{old.db.exec('ROLLBACK')}catch{}}
      candidate?.close()
      if(!committed && ownsTarget)for(const path of [dest,dest+'-wal',dest+'-shm'])if(existsSync(path))unlinkSync(path)
      if(!committed && createdDirectory)try{rmdirSync(target)}catch{}
    }
  }

  confirmBundleRestore(preview,backup) {
    const target=this.restoreTarget(preview.target_dir,backup),old=this.store
    let locked=false,candidate=null,committed=false
    try {
      if(old){old.db.exec('BEGIN IMMEDIATE');locked=true;requireValue(fingerprint(old.db)===preview.currentDigest,'当前记录发生变化，请重新预览',409)}
      const result=restoreProjectFiles(backup.bundle,target)
      if(result.status!=='complete')return result
      candidate=new WorkshopStore(result.data_dir)
      requireValue(fingerprint(candidate.db)===backup.content_digest,'恢复后的记录库校验不一致，未切换',409)
      candidate.db.exec('BEGIN IMMEDIATE')
      try {
        for(const mapping of result.project_mappings) {
          const project=candidate.project(mapping.id,false)
          candidate.db.prepare('UPDATE projects SET root=?,revision=revision+1 WHERE id=?').run(mapping.restored_root,mapping.id)
          candidate.db.prepare("UPDATE operations SET root=? WHERE project_id=? AND status!='done'").run(mapping.restored_root,mapping.id)
          candidate.audit(mapping.id,project.revision+1,'project.restore_originals',{root:project.root},{root:mapping.restored_root,backup:backup.path,sha256:backup.sha256,source_reselection_required:true})
        }
        const has=name=>!!candidate.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?").get(name)
        // Keep historical material snapshots and references, detach their live session authorization.
        if(has('assistant_sources'))candidate.db.prepare("UPDATE assistant_sources SET session_id=?").run('restored-unbound-'+randomUUID())
        if(has('assistant_native_sources'))candidate.db.exec('UPDATE assistant_native_sources SET revoked=1')
        for(const table of ['assistant_session_history','assistant_bindings','assistant_workspace_bindings','assistant_usage_bindings'])if(has(table))candidate.db.exec('DELETE FROM '+quote(table))
        candidate.db.exec('COMMIT')
      }catch(error){candidate.db.exec('ROLLBACK');throw error}
      validateDatabase(candidate.db);candidate.db.exec('PRAGMA wal_checkpoint(FULL)');syncFile(candidate.path)
      candidate.backupDir=this.backupDir
      this.savePreferences(result.data_dir,this.backupDir,this.dataDir);committed=true
      if(locked){try{old.db.exec('COMMIT')}catch{try{old.db.exec('ROLLBACK')}catch{}}locked=false}
      this.previousDataDir=this.dataDir;this.dataDir=result.data_dir;this.store=candidate;candidate=null;this.error='';this.saved=true;this.selectionKnown=true
      try{old?.close()}catch{}
      this.previews.clear();this.restorePreviews.clear();this.bundlePreviews.clear()
      return {...this.status(),...result,restored:true,source_path:backup.path,sha256:backup.sha256,project_count:backup.project_count,record_count:backup.record_count,notes:preview.notes}
    }catch(error){
      if(existsSync(target)&&!committed)return {status:'partial',restored:false,target_dir:target,error:error.message,notes:['恢复未完成，当前管理库未切换；新目录中的副本保留供核对，原库、原件与备份保持原位。']}
      throw error
    }finally{if(locked)try{old.db.exec('ROLLBACK')}catch{};candidate?.close()}
  }

  close(){this.store?.close();this.store=null;this.previews.clear();this.restorePreviews.clear();this.bundlePreviews.clear()}
}
