import {createHash,randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {existsSync,lstatSync,realpathSync,readdirSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,chmodSync,renameSync,rmSync,readlinkSync} from 'node:fs'
import {join,resolve,relative,dirname,basename,isAbsolute,sep} from 'node:path'
import {homedir} from 'node:os'
import {spawnSync} from 'node:child_process'

export const RELEASE_FORMAT='fde-workshop-fixed-release-v1'
const PACKAGE='fde-workshop-harness',MARKER='RELEASE.json',APP_ID=0x46444548
const fail=(ok,message)=>{if(!ok)throw new Error(message)}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest=value=>hash(JSON.stringify(value))
const inside=(base,path)=>{const r=relative(base,path);return !r||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
const validRelative=path=>typeof path==='string'&&path.length>0&&!path.includes('\\')&&!path.includes('\0')&&!isAbsolute(path)&&path.split('/').every(part=>part&&part!=='.'&&part!=='..')
function noLinks(path){let current=resolve(path);while(true){if(existsSync(current)||lstatMaybe(current))fail(!lstatSync(current).isSymbolicLink(),'发布位置不能经过符号链接：'+current);const next=dirname(current);if(next===current)break;current=next}return resolve(path)}
function lstatMaybe(path){try{return lstatSync(path)}catch(error){if(error.code!=='ENOENT')throw error}}
export function defaultAppBase({platform=process.platform,home=homedir(),env=process.env}={}){
 if(platform==='darwin')return join(home,'Library','Application Support','FDEWorkshopHarness')
 if(platform==='win32')return join(env.LOCALAPPDATA||join(home,'AppData','Local'),'FDEWorkshopHarness')
 return join(env.XDG_DATA_HOME||join(home,'.local','share'),'fde-workshop-harness')
}
export function releaseBase(raw=process.env.FDE_WORKSHOP_RELEASE_DIR||join(defaultAppBase(),'releases')){
 fail(typeof raw==='string'&&isAbsolute(raw)&&!raw.includes('\0'),'固定版本目录必须是绝对路径')
 const path=noLinks(raw);fail(path!==homedir()&&dirname(path)!==path,'请为固定版本指定独立目录')
 const volume=path.match(/^\/Volumes\/[^/]+/);if(volume)fail(existsSync(volume[0]),'发布磁盘未连接，请先挂载：'+volume[0])
 if(existsSync(path))fail(lstatSync(path).isDirectory(),'固定版本位置不是目录')
 return path
}
function manifest(root){const value=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));fail(value.name===PACKAGE&&/^\d+\.\d+\.\d+$/.test(value.version),'发布包名称或版本无效');return value}
export function packageSchemas(value){const result={core:2,professional:0,commercial:0,...value.fdeRelease?.dataSchemas};for(const [key,version]of Object.entries(result))fail(['core','professional','commercial'].includes(key)&&Number.isSafeInteger(version)&&version>=0,'发布数据兼容声明无效');return result}
function checkedFeatures(value){
 fail(value===undefined||value&&typeof value==='object'&&!Array.isArray(value),'发布业务能力声明无效')
 const result={planning:0,...value}
 for(const [key,version]of Object.entries(result))fail(key==='planning'&&Number.isSafeInteger(version)&&version>=0,'发布业务能力声明无效')
 return result
}
export function packageFeatures(value){return checkedFeatures(value.fdeRelease?.features)}
function walk(root,{allowLinks=false,excludeMarker=false}={}){
 const entries=[];let total=0
 const visit=(path,relativePath)=>{
  const stat=lstatSync(path);fail(entries.length<100000,'发布文件数量超过上限')
  if(stat.isSymbolicLink()){
   fail(allowLinks,'发布源不能包含符号链接：'+relativePath)
   const target=readlinkSync(path);fail(!isAbsolute(target)&&inside(root,resolve(dirname(path),target)),'发布依赖链接指向包外：'+relativePath)
   fail(inside(root,realpathSync(path)),'发布依赖链接越出固定目录：'+relativePath)
   entries.push({path:relativePath,type:'link',target});return
  }
  if(stat.isDirectory()){
   if(relativePath)entries.push({path:relativePath,type:'directory'})
   for(const name of readdirSync(path).sort()){if(excludeMarker&&!relativePath&&name===MARKER)continue;visit(join(path,name),relativePath?relativePath+'/'+name:name)}return
  }
  fail(stat.isFile(),'发布包只接受普通文件：'+relativePath)
  total+=stat.size;fail(total<=2*1024*1024*1024,'发布内容超过2GiB')
  entries.push({path:relativePath,type:'file',bytes:stat.size,executable:!!(stat.mode&0o111),sha256:hash(readFileSync(path))})
 }
 visit(root,'');return entries.sort((a,b)=>a.path.localeCompare(b.path,'en'))
}
function gitState(root){
 const run=args=>spawnSync('git',args,{cwd:root,encoding:'utf8',shell:false})
 const top=run(['rev-parse','--show-toplevel']);if(top.status!==0||realpathSync(top.stdout.trim())!==root)return {commit:null,dirty:null}
 const commit=run(['rev-parse','HEAD']),status=run(['status','--porcelain','--untracked-files=normal']);return {commit:commit.status===0?commit.stdout.trim():null,dirty:status.status===0?!!status.stdout.trim():null}
}
export function planRelease(sourceRoot){
 const root=realpathSync(sourceRoot);noLinks(root)
 if(existsSync(join(root,MARKER))){const marker=JSON.parse(readFileSync(join(root,MARKER),'utf8'));if(marker.format===RELEASE_FORMAT)verifyRelease(root)}
 const pkg=manifest(root);fail(Array.isArray(pkg.files)&&pkg.files.length,'缺少显式发布资源清单')
 const resources=[...new Set(['package.json','package-lock.json',...pkg.files])]
 let entries=[]
 for(const path of resources){
  fail(validRelative(path)&&!path.split('/').some(part=>['node_modules','.git',MARKER].includes(part)),'发布资源路径无效：'+path)
  const absolute=join(root,path);fail(existsSync(absolute),'发布资源缺失：'+path);noLinks(absolute)
  const stat=lstatSync(absolute)
  if(stat.isDirectory())entries.push({path,type:'directory'},...walk(absolute).map(entry=>({...entry,path:path+'/'+entry.path})))
  else{fail(stat.isFile(),'发布资源必须是文件或目录：'+path);entries.push({path,type:'file',bytes:stat.size,executable:!!(stat.mode&0o111),sha256:hash(readFileSync(absolute))})}
 }
 const unique=new Map();for(const entry of entries)unique.set(entry.path,entry);entries=[...unique.values()].sort((a,b)=>a.path.localeCompare(b.path,'en'))
 const lock=JSON.parse(readFileSync(join(root,'package-lock.json'),'utf8'));fail(lock.name===pkg.name&&lock.version===pkg.version&&lock.packages?.['']?.version===pkg.version,'package-lock 与发布版本不一致')
 for(const required of ['lib/client.js','src/host.js','agent-kit/manifest.json','cordis.patch.yml'])fail(entries.some(e=>e.path===required&&e.type==='file'&&e.bytes>0),'缺少运行资源：'+required)
 const source_digest=digest(entries),id=pkg.version+'-'+source_digest.slice(0,16)
 return {root,package:pkg,entries,source_digest,id,data_schemas:packageSchemas(pkg),data_features:packageFeatures(pkg),git:gitState(root)}
}
function installProduction(root){const result=spawnSync('npm',['ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{cwd:root,stdio:'inherit',shell:false});if(result.error)throw result.error;fail(result.status===0,'固定版本生产依赖安装失败，当前 App 安装不变')}
function seal(root){
 for(const entry of walk(root,{allowLinks:true})){if(entry.type==='file')chmodSync(join(root,entry.path),entry.executable?0o555:0o444)}
 const directories=walk(root,{allowLinks:true}).filter(e=>e.type==='directory').sort((a,b)=>b.path.length-a.path.length)
 for(const entry of directories)chmodSync(join(root,entry.path),0o555)
 chmodSync(root,0o555)
}
export function createRelease(sourceRoot,base,{installDependencies=installProduction,now=()=>new Date().toISOString(),expectedDigest}={}){
 base=releaseBase(base);const plan=planRelease(sourceRoot),target=join(base,plan.id);fail(!expectedDigest||expectedDigest===plan.source_digest,'安装检查后发布源已变化，请重新执行安装')
 if(existsSync(target)){const existing=verifyRelease(target);fail(existing.source_digest===plan.source_digest,'同名固定版本内容不一致，停止覆盖');return {path:target,metadata:existing,reused:true}}
 fail(!inside(plan.root,base),'固定版本目录不能放在开发工程中')
 mkdirSync(base,{recursive:true,mode:0o700});noLinks(base)
 const staging=join(base,'.staging-'+randomUUID());mkdirSync(staging,{mode:0o700})
 try{
  for(const entry of plan.entries){const destination=join(staging,entry.path)
   if(entry.type==='directory')mkdirSync(destination,{recursive:true,mode:0o700})
   else{mkdirSync(dirname(destination),{recursive:true,mode:0o700});const source=join(plan.root,entry.path);noLinks(source);fail(hash(readFileSync(source))===entry.sha256,'发布源在复制时变化，请重新构建');copyFileSync(source,destination,1);chmodSync(destination,entry.executable?0o755:0o644)}
  }
  installDependencies(staging)
  fail(planRelease(plan.root).source_digest===plan.source_digest,'发布期间开发源已变化，请重新构建后发布')
  for(const entry of plan.entries.filter(e=>e.type==='file'))fail(hash(readFileSync(join(staging,entry.path)))===entry.sha256,'依赖安装改动了发布正文：'+entry.path)
  const inventory=walk(staging,{allowLinks:true}),metadata={format:RELEASE_FORMAT,id:plan.id,name:plan.package.name,version:plan.package.version,source_digest:plan.source_digest,source_files:plan.entries,content_digest:digest(inventory),data_schemas:plan.data_schemas,data_features:plan.data_features,git:plan.git,created_at:now(),node_version:process.versions.node,lock_sha256:hash(readFileSync(join(staging,'package-lock.json'))),files:inventory}
  writeFileSync(join(staging,MARKER),JSON.stringify(metadata,null,2)+'\n',{flag:'wx',mode:0o600});verifyRelease(staging,{expectedId:plan.id});seal(staging)
  fail(!existsSync(target),'同名固定版本已由其他发布创建，请重新执行以核对');renameSync(staging,target)
  return {path:target,metadata:verifyRelease(target),reused:false}
 }catch(error){if(existsSync(staging)){try{chmodSync(staging,0o700);for(const e of walk(staging,{allowLinks:true}).filter(e=>e.type==='directory'))chmodSync(join(staging,e.path),0o700);rmSync(staging,{recursive:true,force:true})}catch{}}throw error}
}
export function verifyRelease(path,{expectedId}={}){
 const root=noLinks(path);fail(existsSync(root)&&lstatSync(root).isDirectory(),'固定版本不存在')
 const marker=join(root,MARKER);noLinks(marker);fail(existsSync(marker)&&lstatSync(marker).isFile()&&lstatSync(marker).size<=32*1024*1024,'缺少或无效的固定发布清单')
 const meta=JSON.parse(readFileSync(marker,'utf8'))
 fail(meta.format===RELEASE_FORMAT&&meta.name===PACKAGE&&/^\d+\.\d+\.\d+-[a-f0-9]{16}$/.test(meta.id)&&/^[a-f0-9]{64}$/.test(meta.source_digest)&&meta.id===meta.version+'-'+meta.source_digest.slice(0,16),'固定发布清单格式无效')
 if(expectedId)fail(meta.id===expectedId,'固定版本标识不匹配');else fail(basename(root)===meta.id,'固定版本目录与标识不匹配')
 fail(Array.isArray(meta.files)&&meta.files.length>0&&meta.files.every(e=>validRelative(e.path)&&e.path!==MARKER),'固定发布文件清单无效')
 fail(Array.isArray(meta.source_files)&&meta.source_files.length>0&&meta.source_files.every(e=>validRelative(e.path)&&e.type!=='link')&&digest(meta.source_files)===meta.source_digest,'固定发布源清单校验失败')
 const actual=walk(root,{allowLinks:true,excludeMarker:true});fail(digest(actual)===meta.content_digest&&digest(meta.files)===meta.content_digest,'固定版本文件校验失败；请保留原目录并重新发布，不覆盖受损版本')
 const index=new Map(actual.map(e=>[e.path,e]));fail(meta.source_files.every(e=>JSON.stringify(index.get(e.path))===JSON.stringify(e)),'固定发布源与运行文件不一致')
 const pkg=manifest(root);fail(pkg.version===meta.version&&JSON.stringify(packageSchemas(pkg))===JSON.stringify(meta.data_schemas),'固定发布版本或数据兼容声明不一致')
 fail(JSON.stringify(packageFeatures(pkg))===JSON.stringify(checkedFeatures(meta.data_features)),'固定发布业务能力声明与包内容不一致')
 fail(hash(readFileSync(join(root,'package-lock.json')))===meta.lock_sha256,'固定发布依赖锁校验失败')
 return meta
}
export function resolveRelease(base,id){base=releaseBase(base);fail(typeof id==='string'&&/^\d+\.\d+\.\d+-[a-f0-9]{16}$/.test(id),'请选择列表中已校验的固定版本标识');const path=join(base,id);return {path,metadata:verifyRelease(path)}}
export function listReleases(base){base=releaseBase(base);if(!existsSync(base))return [];return readdirSync(base).filter(name=>!name.startsWith('.')).flatMap(id=>{const path=join(base,id);if(!lstatSync(path).isDirectory()&&!lstatSync(path).isSymbolicLink())return [];try{const metadata=verifyRelease(path);return [{id,version:metadata.version,valid:true,git:metadata.git,data_schemas:metadata.data_schemas,data_features:checkedFeatures(metadata.data_features),path}]}catch(error){return [{id,path,valid:false,error:error.message}]}}).sort((a,b)=>b.id.localeCompare(a.id,'en',{numeric:true}))}
const PLANNING_FIELDS=new Set(['follow_up_on','planned_start','planned_finish','completed_on','milestone','completion_criteria'])
function planningValue(value){
 const pending=[value]
 while(pending.length){const item=pending.pop();if(!item||typeof item!=='object')continue;for(const [key,child]of Object.entries(item)){if(PLANNING_FIELDS.has(key))return true;if(child&&typeof child==='object')pending.push(child)}}
 return false
}
function featureRecord(raw){
 let value;try{value=JSON.parse(raw)}catch{throw new Error('数据库业务记录无法解析，停止兼容核对；请保留原库')}
 fail(value&&typeof value==='object'&&!Array.isArray(value),'数据库业务记录格式未知，停止兼容核对；请保留原库')
 return value
}
function databaseFeatures(db){
 const features={planning:0},table=name=>!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name)
 if(table('records')){
  const columns=db.prepare('PRAGMA table_info(records)').all().map(row=>row.name)
  fail(columns.includes('kind')&&columns.includes('data'),'数据库行动结构未知，停止兼容核对')
  for(const row of db.prepare("SELECT data FROM records WHERE kind='task'").iterate())if(planningValue(featureRecord(row.data))){features.planning=1;break}
 }
 if(table('professional_artifacts')){
  fail(db.prepare('PRAGMA table_info(professional_artifacts)').all().some(row=>row.name==='data'),'数据库专业成果结构未知，停止兼容核对')
  for(const row of db.prepare('SELECT data FROM professional_artifacts').iterate())if(Object.hasOwn(featureRecord(row.data),'period_snapshot')){features.planning=1;break}
 }
 return features
}
export function databaseSchemas(directory){
 fail(typeof directory==='string'&&isAbsolute(directory),'当前数据目录必须是绝对路径');const path=join(noLinks(directory),'workshop.sqlite');noLinks(path);fail(existsSync(path)&&lstatSync(path).isFile(),'当前数据目录缺少 workshop.sqlite，不能跳过兼容核对：'+directory)
 const db=new DatabaseSync(path,{readOnly:true})
 try{
  fail(db.prepare('PRAGMA application_id').get().application_id===APP_ID,'回退核对文件不是 FDE Workshop 数据库：'+directory)
  const result={core:db.prepare('PRAGMA user_version').get().user_version,professional:0,commercial:0};fail(Number.isSafeInteger(result.core)&&result.core>=1,'管理库结构版本未知，停止兼容核对')
  for(const feature of ['professional','commercial']){const table=feature+'_schema';if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)){const rows=db.prepare('SELECT version FROM '+table).all();fail(rows.length===1&&Number.isSafeInteger(rows[0].version)&&rows[0].version>=1,'数据库功能版本未知，停止回退：'+feature);result[feature]=rows[0].version}else fail(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(feature==='commercial'?'commercial_records':'professional_artifacts'),'数据库功能表缺少版本声明，停止回退：'+feature)}
  return {directory:resolve(directory),schemas:result,features:databaseFeatures(db)}
 }finally{db.close()}
}
export function assertDataCompatibility(meta,directories,{requireExplicit=false}={}){
 fail(!requireExplicit||directories.length>0,'回退前必须用 --data-dir 明确当前个人与演示数据目录（可重复指定），不会自动回滚数据库')
 const checked=[...new Set(directories)].map(databaseSchemas)
 for(const item of checked)for(const [feature,version]of Object.entries(item.schemas))fail(version<=(meta.data_schemas?.[feature]||0),'当前数据库 '+feature+' 结构为 '+version+'，目标版本只支持 '+(meta.data_schemas?.[feature]||0)+'；不能直接回退。请保留当前库，使用升级前备份恢复到新目录后再核对安装。')
 const supported=checkedFeatures(meta.data_features)
 for(const item of checked)for(const [feature,version]of Object.entries(item.features))fail(version<=supported[feature],'当前数据库已保存排期、关键节点或周期报告快照（'+feature+' '+version+'），目标版本只支持 '+supported[feature]+'；不能直接回退。请保留当前库，使用支持此能力的版本，或将旧版备份恢复到新目录后核对。')
 return checked
}
export function knownDataDirectories(){
 const base=defaultAppBase(),directories=[join(base,'personal'),join(base,'demo')]
 const locations=join(base,'locations.json');if(existsSync(locations)){noLinks(locations);fail(lstatSync(locations).size<65536,'数据位置指针无效，停止安装兼容检查');const saved=JSON.parse(readFileSync(locations,'utf8'));fail(saved.version===1,'数据位置指针版本未知');if(saved.data_dir){fail(typeof saved.data_dir==='string'&&isAbsolute(saved.data_dir),'已保存的数据位置无效');noLinks(saved.data_dir);fail(existsSync(join(saved.data_dir,'workshop.sqlite')),'已保存的个人管理库不可用，请先连接或恢复原数据位置再安装');directories.push(saved.data_dir)}}
 if(process.env.FDE_WORKSHOP_DATA_DIR){const path=resolve(process.env.FDE_WORKSHOP_DATA_DIR);directories.push(path,path+'-demo')}
 return [...new Set(directories)].filter(path=>existsSync(join(path,'workshop.sqlite')))
}
export function recordInstallation(base,profile,metadata,previous,{harnessVersion}={}){
 fail(['desktop','web'].includes(profile),'安装记录 profile 无效');const path=join(releaseBase(base),'installed-'+profile+'.json'),temp=path+'.'+randomUUID()+'.tmp';noLinks(path)
 writeFileSync(temp,JSON.stringify({format:RELEASE_FORMAT,release_id:metadata.id,version:metadata.version,previous_release:previous||null,...harnessVersion?{observed_harness_version:harnessVersion}:{},installed_at:new Date().toISOString()},null,2)+'\n',{flag:'wx',mode:0o600});renameSync(temp,path)
}
