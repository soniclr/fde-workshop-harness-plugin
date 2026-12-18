import { createHash, randomUUID } from 'node:crypto'
import { constants, existsSync, lstatSync, readdirSync, mkdirSync, readFileSync, writeFileSync, openSync, readSync, writeSync, closeSync, fstatSync, fsyncSync, copyFileSync, chmodSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { noLinks, requireValue } from './store.js'

const FORMAT='fde-project-backup-v1'
const MAX_FILES=20000,MAX_BYTES=4*1024*1024*1024,MAX_FILE_BYTES=512*1024*1024,MAX_MANIFEST=8*1024*1024
const CACHE_DIRS=new Set(['.git','node_modules','__pycache__','.pytest_cache','.mypy_cache','.ruff_cache','.next','.nuxt','.turbo','.cache'])
const inside=(root,path)=>{const p=relative(root,path);return p==='' || !isAbsolute(p) && p!=='..' && !p.startsWith('..'+sep)}
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const sameStat=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs
const privateMode=path=>{if(process.platform!=='win32')chmodSync(path,0o600)}
// Open the selected inode without following a replaced leaf; publish no partial file over an existing target.
function copyExclusive(source,target){
  noLinks(source);noLinks(target);const before=lstatSync(source)
  requireValue(before.isFile()&&!before.isSymbolicLink(),'原件不是普通文件：'+source,409)
  const input=openSync(source,constants.O_RDONLY|(constants.O_NOFOLLOW||0));let output
  try{
    requireValue(sameStat(before,fstatSync(input)),'原件在复制前变化：'+source,409)
    output=openSync(target,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|(constants.O_NOFOLLOW||0),0o600)
    const buffer=Buffer.alloc(1024*1024);let count,total=0
    while((count=readSync(input,buffer,0,buffer.length,null))>0){total+=count;requireValue(total<=before.size,'原件在复制时增长：'+source,409);let offset=0;while(offset<count){const written=writeSync(output,buffer,offset,count-offset,null);requireValue(written>0,'副本未能继续写入：'+target,409);offset+=written}}
    requireValue(total===before.size&&sameStat(before,fstatSync(input))&&sameStat(before,lstatSync(source)),'原件在复制时变化：'+source,409);fsyncSync(output)
  }finally{closeSync(input);if(output!==undefined)closeSync(output)}
}
function fileInfo(path){
  noLinks(path);const before=lstatSync(path)
  requireValue(before.isFile()&&!before.isSymbolicLink(),'文件不是普通文件：'+path,409)
  requireValue(before.size<=MAX_FILE_BYTES,'单个原件超过512MiB：'+path,413)
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0)),hash=createHash('sha256'),buffer=Buffer.alloc(1024*1024)
  try{requireValue(sameStat(before,fstatSync(fd)),'读取时原件已变化：'+path,409);let count,total=0;while((count=readSync(fd,buffer,0,buffer.length,null))>0){total+=count;requireValue(total<=before.size,'读取时原件已增长：'+path,409);hash.update(buffer.subarray(0,count))};requireValue(sameStat(before,fstatSync(fd)),'读取时原件已变化：'+path,409)}finally{closeSync(fd)}
  requireValue(sameStat(before,lstatSync(path)),'读取时原件已变化：'+path,409)
  return {size:before.size,sha256:hash.digest('hex')}
}
function selectedFile(path){requireValue(typeof path==='string'&&path.length<=4096&&!path.includes('\0')&&isAbsolute(path),'另选文件必须是明确的绝对路径');return resolve(path)}
function bundleRelative(path){requireValue(typeof path==='string'&&path.length>0&&path.length<=4096&&!/[\\\0:]/.test(path)&&!isAbsolute(path)&&path.split('/').every(x=>x!==''&&x!=='.'&&x!=='..'),'备份清单含不安全的相对路径',409);return path}
function part(index,id){return String(index+1).padStart(3,'0')+'-'+createHash('sha256').update(id).digest('hex').slice(0,12)}
function sync(path){const fd=openSync(path,'r');try{fsyncSync(fd)}finally{closeSync(fd)}}

/** Only traverses explicitly selected registered project roots and selected individual files. */
export function previewProjectFiles(projects,extraFiles,backupDir){
  requireValue(Array.isArray(extraFiles)&&extraFiles.length<=200,'另选文件数量应不超过200')
  const files=[],directories=[],exclusions=[],unavailable=[],selected=[],extras=[]
  let bytes=0
  function addFile(source,path){const info=fileInfo(source);bytes+=info.size;requireValue(files.length<MAX_FILES&&bytes<=MAX_BYTES,'所选原件超过20000个文件或4GiB，请分批备份',413);files.push({source,path,...info})}
  function scan(root,current,prefix){
    noLinks(current);const st=lstatSync(current)
    requireValue(st.isDirectory()&&!st.isSymbolicLink(),'项目位置不是普通文件夹：'+current,409)
    requireValue(directories.length<MAX_FILES*10,'所选原件目录数量超过200000，请分批备份',413);directories.push(prefix)
    for(const entry of readdirSync(current,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      const source=join(current,entry.name),path=prefix+'/'+entry.name,stat=lstatSync(source)
      if(stat.isSymbolicLink()){exclusions.push({path:source,reason:'符号链接不跟随'});continue}
      if(stat.isDirectory()&&CACHE_DIRS.has(entry.name)){exclusions.push({path:source,reason:'开发依赖、版本库或缓存目录（不扫描内容）'});continue}
      if(stat.isDirectory())scan(root,source,path)
      else if(stat.isFile())addFile(source,path)
      else exclusions.push({path:source,reason:'非普通文件（设备、套接字等）'})
    }
    requireValue(sameStat(st,lstatSync(current)),'扫描时文件夹已变化，请重新预览：'+current,409)
  }
  projects.forEach((project,index)=>{
    const prefix='projects/'+part(index,project.id),startF=files.length,startD=directories.length,startB=bytes
    try{
      const root=selectedFile(project.root);noLinks(root)
      requireValue(!inside(root,backupDir)&&!inside(backupDir,root),'项目目录与备份目录不能相互包含：'+root,403)
      scan(root,root,prefix);selected.push({id:project.id,name:project.name,original_root:root,relative_root:prefix})
    }catch(error){files.splice(startF);directories.splice(startD);bytes=startB;unavailable.push({path:project.root,project_id:project.id,error:error.message})}
  })
  const seen=new Set()
  extraFiles.forEach((raw,index)=>{
    try{
      const source=selectedFile(raw);requireValue(!seen.has(source),'另选文件重复：'+source);seen.add(source)
      requireValue(!inside(backupDir,source),'另选文件不能来自备份目录',403)
      const path='extras/'+part(index,source)+'-'+source.split(sep).at(-1)
      bundleRelative(path);addFile(source,path);extras.push({original_path:source,path})
    }catch(error){unavailable.push({path:String(raw),error:error.message})}
  })
  const plan={projects:selected,extras,files,directories,exclusions,unavailable,file_count:files.length,total_bytes:bytes,can_apply:unavailable.length===0,limits:{files:MAX_FILES,total_bytes:MAX_BYTES,file_bytes:MAX_FILE_BYTES},excluded_directory_names:[...CACHE_DIRS],notes:['备份所选项目文件夹内的普通原件及另选文件，排除项另列；若内含嵌套项目，其文件也会列入清单。未选独立项目文件夹不扫描；恢复仅重绑定勾选项目，未勾选项目仍指向原位置。','符号链接不跟随；明确列出的开发依赖、版本库及缓存目录不包含。其他普通业务文件（包括合同、发票和隐藏文件）按清单复制。','Harness完整会话、宿主附件库、未保存的客户端草稿不在本次范围；另选的可读附件文件单独复制，不恢复访问授权。']}
  return {...plan,files_digest:digest(plan)}
}

/** Partial copies remain visible and are never published as a valid backup. */
export function writeProjectBundle({plan,directory,writeDatabase,copyFile=copyExclusive}){
  requireValue(plan.can_apply,'有不可用原件，请重新选择后预览',409)
  noLinks(directory);requireValue(!existsSync(directory),'备份目标已存在，不会覆盖',409)
  mkdirSync(directory,{mode:0o700});const copied=[]
  try{
    mkdirSync(join(directory,'database'),{mode:0o700})
    const database=writeDatabase(join(directory,'database','workshop.sqlite'))
    copied.push('database/workshop.sqlite')
    for(const path of plan.directories){bundleRelative(path);noLinks(join(directory,path));mkdirSync(join(directory,path),{recursive:true,mode:0o700})}
    for(const file of plan.files){
      bundleRelative(file.path);const target=join(directory,file.path)
      noLinks(file.source);requireValue(JSON.stringify(fileInfo(file.source))===JSON.stringify({size:file.size,sha256:file.sha256}),'原件在预览后变化：'+file.source,409)
      noLinks(target);mkdirSync(dirname(target),{recursive:true,mode:0o700});copyFile(file.source,target,constants.COPYFILE_EXCL);copied.push(file.path);privateMode(target)
      const actual=fileInfo(target);requireValue(actual.sha256===file.sha256&&actual.size===file.size,'复制后校验失败：'+file.source,409);sync(target)
    }
    const manifest={format:FORMAT,id:randomUUID(),created_at:new Date().toISOString(),database:{path:'database/workshop.sqlite',...database},projects:plan.projects,extras:plan.extras,files:plan.files.map(({source,...file})=>file),directories:plan.directories,exclusions:plan.exclusions,notes:plan.notes,total_bytes:plan.total_bytes,file_count:plan.file_count}
    writeFileSync(join(directory,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});sync(join(directory,'manifest.json'));try{sync(directory)}catch{}
    return {status:'complete',valid:true,path:directory,file_count:plan.file_count,total_bytes:plan.total_bytes,sha256:digest(manifest),coverage:{managed_database:true,project_originals:true,selected_projects:plan.projects.length,extra_files:plan.extras.length}}
  }catch(error){return {status:'partial',valid:false,path:directory,created_files:['database/workshop.sqlite',...plan.files.map(file=>file.path)].filter(path=>existsSync(join(directory,path))),error:error.message,notes:['副本未完成，不可用于恢复。原管理库与项目文件未移动或修改；已复制文件保留在此目录，可核对后自行清理。']}}
}

/** Rejects extra entries, links, traversal, duplicate names and changed bytes before restore. */
export function inspectProjectBundle(directory){
  noLinks(directory);requireValue(existsSync(directory)&&lstatSync(directory).isDirectory(),'原件备份目录不存在',404)
  const manifestPath=join(directory,'manifest.json');noLinks(manifestPath)
  requireValue(existsSync(manifestPath)&&lstatSync(manifestPath).isFile()&&lstatSync(manifestPath).size<=MAX_MANIFEST,'备份未完成或清单不可用',409)
  let m;try{m=JSON.parse(readFileSync(manifestPath,'utf8'))}catch{requireValue(false,'备份清单无法读取',409)}
  requireValue(m?.format===FORMAT&&Array.isArray(m.files)&&Array.isArray(m.directories)&&Array.isArray(m.projects)&&Array.isArray(m.extras),'备份清单格式无效',409)
  requireValue(m.files.length<=MAX_FILES&&m.projects.length<=1000&&m.directories.length<=MAX_FILES*10&&m.extras.length<=200,'备份清单超出大小限制',413)
  requireValue(m.database?.path==='database/workshop.sqlite','备份数据库位置无效',409)
  const paths=new Map(),folded=new Set(),expectedDirs=new Set(['database']),projectIds=new Set()
  function reserve(path,type){bundleRelative(path);requireValue(!paths.has(path)&&!folded.has(path.normalize('NFC').toLocaleLowerCase()),'备份清单含重复路径',409);paths.set(path,type);folded.add(path.normalize('NFC').toLocaleLowerCase());let parent=dirname(path);while(parent!=='.'){expectedDirs.add(parent);parent=dirname(parent)}}
  reserve('manifest.json','file');reserve(m.database.path,'file')
  for(const project of m.projects){requireValue(typeof project.id==='string'&&typeof project.name==='string'&&typeof project.original_root==='string'&&isAbsolute(project.original_root)&&!projectIds.has(project.id),'备份项目映射无效',409);projectIds.add(project.id);bundleRelative(project.relative_root);requireValue(/^projects\/[0-9]{3,}-[a-f0-9]{12}$/.test(project.relative_root),'备份项目目录无效',409)}
  const allowed=path=>m.projects.some(p=>path===p.relative_root||path.startsWith(p.relative_root+'/'))||m.extras.some(x=>path===x.path)
  for(const path of m.directories){requireValue(allowed(path),'目录不在所选原件范围内',409);reserve(path,'directory');expectedDirs.add(path)}
  let total=0
  for(const file of m.files){requireValue(allowed(file.path),'文件不在所选原件范围内',409);reserve(file.path,'file');requireValue(Number.isSafeInteger(file.size)&&file.size>=0&&file.size<=MAX_FILE_BYTES&&/^[a-f0-9]{64}$/.test(file.sha256),'备份文件校验字段无效',409);total+=file.size}
  requireValue(total<=MAX_BYTES&&total===m.total_bytes&&m.files.length===m.file_count,'备份文件总量不一致',409)
  requireValue(m.projects.every(p=>m.directories.includes(p.relative_root)),'项目原件根目录缺失',409)
  for(const extra of m.extras)requireValue(typeof extra.original_path==='string'&&isAbsolute(extra.original_path)&&typeof extra.path==='string'&&extra.path.startsWith('extras/')&&m.files.some(f=>f.path===extra.path),'另选文件映射无效',409)
  function scan(current,prefix=''){for(const entry of readdirSync(current,{withFileTypes:true})){const path=prefix?prefix+'/'+entry.name:entry.name,absolute=join(current,entry.name),st=lstatSync(absolute);requireValue(!st.isSymbolicLink(),'备份中存在符号链接：'+path,409);if(st.isDirectory()){requireValue(expectedDirs.has(path)||paths.get(path)==='directory','备份中存在清单外目录：'+path,409);scan(absolute,path)}else requireValue(st.isFile()&&paths.get(path)==='file','备份中存在清单外文件：'+path,409)}}
  scan(directory)
  for(const path of m.directories){noLinks(join(directory,path));requireValue(lstatSync(join(directory,path)).isDirectory(),'备份目录缺失：'+path,409)}
  for(const file of [...m.files,m.database]){requireValue(Number.isSafeInteger(file.size)&&file.size>=(file===m.database?1:0)&&/^[a-f0-9]{64}$/.test(file.sha256),'备份校验字段无效',409);const actual=fileInfo(join(directory,file.path));requireValue(actual.size===file.size&&actual.sha256===file.sha256,'备份文件校验失败：'+file.path,409)}
  return {manifest:m,sha256:digest(m),database_path:join(directory,m.database.path),size:total+m.database.size,file_count:m.files.length}
}

export function restoreProjectFiles(bundle,target,copyFile=copyExclusive){
  noLinks(target);requireValue(!existsSync(target),'恢复目录必须全新，不会覆盖',409);mkdirSync(target,{mode:0o700})
  const m=bundle.manifest,copied=[]
  try{
    for(const path of m.directories){noLinks(join(target,path));mkdirSync(join(target,path),{recursive:true,mode:0o700})}
    mkdirSync(join(target,'data'),{mode:0o700})
    for(const file of [m.database,...m.files]){
      const dest=file===m.database?join(target,'data','workshop.sqlite'):join(target,file.path)
      noLinks(dest);mkdirSync(dirname(dest),{recursive:true,mode:0o700});copyFile(join(bundle.directory,file.path),dest,constants.COPYFILE_EXCL);copied.push(dest);privateMode(dest)
      const actual=fileInfo(dest);requireValue(actual.sha256===file.sha256&&actual.size===file.size,'恢复副本校验失败：'+file.path,409);sync(dest)
    }
    return {status:'complete',data_dir:join(target,'data'),project_mappings:m.projects.map(p=>({...p,restored_root:join(target,p.relative_root)})),extras:m.extras.map(p=>({...p,restored_path:join(target,p.path),requires_reselect:true}))}
  }catch(error){return {status:'partial',restored:false,target_dir:target,created_files:[join(target,'data','workshop.sqlite'),...m.files.map(file=>join(target,file.path))].filter(path=>existsSync(path)),error:error.message,notes:['恢复未完成，当前管理库未切换；只在全新目标保留已复制内容，原库、原件与备份保留。']}}
}
