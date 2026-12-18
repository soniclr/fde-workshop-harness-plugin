import {existsSync,readFileSync,statSync,realpathSync} from 'node:fs'
import {spawnSync,spawn} from 'node:child_process'
import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {releaseBase,planRelease,createRelease,resolveRelease,packageSchemas,packageFeatures,assertDataCompatibility,knownDataDirectories,verifyRelease,recordInstallation} from './release-lib.mjs'

const sourceRoot=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const help=`用法：node scripts/install.mjs [--profile desktop|app|web] [--dry-run]
默认复制代码、模板、Skills 和锁定的生产依赖到独立固定版本，再通过官方 dsh plugin 安装。
正式安装与只读检查均拒绝未提交源码及由未提交源码生成的固定版本；请先完成构建并提交修改。
--dev-link             显式链接开发目录，供开发调试使用
--release <版本标识>   安装已校验固定版本（不重建）；必须明确 --data-dir
--release-dir <绝对路径> 指定固定版本库；默认独立用户数据目录下 releases
--data-dir <绝对路径>  当前管理库目录，可重复指定个人/演示库；只读兼容核对
--dry-run              只检查和显示，不创建版本、安装依赖或修改 Harness
DSH_HOME 可指定隔离的 Harness 数据目录。回退不撤销数据库升级，不覆盖数据或项目原件。`
const requireValue=(argv,index,name)=>{const value=argv[index+1];if(!value||value.startsWith('--'))throw new Error(name+' 后面需要参数');return value}
function parseArgs(argv){
 const options={profile:'desktop',dryRun:false,devLink:false,release:null,base:undefined,dataDirectories:[],rollback:false}
 for(let index=0;index<argv.length;index++){
  const argument=argv[index]
  if(argument==='--profile')options.profile=requireValue(argv,index++,argument)
  else if(argument==='--release-dir')options.base=requireValue(argv,index++,argument)
  else if(argument==='--release')options.release=requireValue(argv,index++,argument)
  else if(argument==='--data-dir')options.dataDirectories.push(requireValue(argv,index++,argument))
  else if(argument==='--dry-run')options.dryRun=true
  else if(argument==='--dev-link')options.devLink=true
  else if(argument==='--rollback')options.rollback=true
  else if(argument==='--help'||argument==='-h')return {...options,help:true}
  else throw new Error('不支持的参数：'+argument)
 }
 if(!['desktop','app','web'].includes(options.profile))throw new Error('仅支持 desktop、app 或 web profile')
 if(options.profile==='app')options.profile='desktop'
 if(options.devLink&&(options.release||options.rollback))throw new Error('--dev-link 不能与固定版本选择或回退共用')
 if(options.rollback&&!options.release)throw new Error('回退需要明确固定版本标识')
 return options
}
function installedPackage(dshHome,profile){
 const path=join(dshHome,'profiles',profile,'node_modules','fde-workshop-harness')
 if(!existsSync(join(path,'package.json')))return null
 const pkg=JSON.parse(readFileSync(join(path,'package.json'),'utf8'))
 let releaseId=null
 if(existsSync(join(path,'RELEASE.json'))){const meta=JSON.parse(readFileSync(join(path,'RELEASE.json'),'utf8'));releaseId=meta.id||null}
 return {schemas:packageSchemas(pkg),features:packageFeatures(pkg),releaseId}
}
function assertStableRelease(metadata,subject){
 if(metadata.git?.dirty===true)throw new Error(subject+'由未提交源码生成或仍含未提交修改，已停止正式安装；请从完成构建并提交的源码发布新版本，现有副本与 App 安装保持不变。开发调试请显式使用 --dev-link。')
}
export async function runInstall(argv=process.argv.slice(2)){
 const options=parseArgs(argv)
 if(options.help){console.log(help);return 0}
 const [major,minor]=process.versions.node.split('.').map(Number)
 if(major<24||major===24&&minor<9)throw new Error('需要 Node.js 24.9.0 或以上')
 const base=releaseBase(options.base)
 // Planning is read-only. A dry run must never run npm ci or touch an installed profile.
 const plan=options.release?null:planRelease(sourceRoot)
 const chosen=options.release?resolveRelease(base,options.release):{path:options.devLink?sourceRoot:join(base,plan.id),metadata:{id:plan.id,version:plan.package.version,data_schemas:plan.data_schemas,data_features:plan.data_features}}
 if(!options.devLink){
  assertStableRelease(plan||chosen.metadata,options.release?'所选固定版本':'发布源码')
  if(!options.release&&existsSync(join(sourceRoot,'RELEASE.json')))assertStableRelease(verifyRelease(sourceRoot),'发布来源固定版本')
  if(!options.release&&existsSync(chosen.path)){chosen.metadata=verifyRelease(chosen.path);assertStableRelease(chosen.metadata,'已存在的同内容固定版本')}
 }
 const validationRoot=options.release?chosen.path:sourceRoot
 const {validateAgentKit}=await import(pathToFileURL(join(validationRoot,'src','agent-kit.js')).href)
 const kit=validateAgentKit()
 // Host version is diagnostic information only. Runtime APIs are checked by the
 // plugin itself; a different or unavailable version string must not block use.
 const version=spawnSync('dsh',['--version'],{encoding:'utf8',shell:false,timeout:10000,maxBuffer:65536})
 if(version.error?.code==='ENOENT')throw new Error('找不到 dsh 命令。请先在 DeepSeek Harness 中安装命令行入口。',{cause:version.error})
 const harnessVersion=version.status===0?version.stdout.trim().slice(0,120):null
 const envHome=process.env.DSH_HOME?.trim()
 const dshHome=resolve(envHome?envHome==='~'?homedir():envHome.startsWith('~/')?join(homedir(),envHome.slice(2)):envHome:join(homedir(),'.dsh'))
 if(options.profile==='desktop'&&(!existsSync(join(dshHome,'profiles','desktop','package.json'))||!statSync(join(dshHome,'profiles','desktop','package.json')).isFile()))throw new Error('尚未初始化 desktop profile，请先打开一次 DeepSeek Harness App；隔离测试请使用 --profile web')
 const previous=installedPackage(dshHome,options.profile)
 const decreases=previous&&(Object.entries(previous.schemas).some(([key,value])=>value>(chosen.metadata.data_schemas[key]||0))||Object.entries(previous.features).some(([key,value])=>value>(chosen.metadata.data_features?.[key]||0)))
 if((options.release||options.rollback||decreases)&&!options.dataDirectories.length)throw new Error('选择旧版本或回退前必须用 --data-dir 明确当前个人与演示数据目录（可重复指定）；数据库不会自动回退')
 const data=assertDataCompatibility(chosen.metadata,[...new Set([...knownDataDirectories(),...options.dataDirectories])],{requireExplicit:!!options.release||options.rollback||!!decreases})
 console.log('Harness '+(harnessVersion||'未提供版本号')+' · profile '+options.profile+' · Harness 数据根目录 '+dshHome)
 console.log((options.devLink?'开发链接（后续开发修改会直接影响 App）：':'固定版本：')+chosen.path)
 console.log('随包安装 '+kit.skills.length+' 个 Skills 与 '+kit.tools.length+' 个工具；无需逐项安装。')
 if(data.length)console.log('已只读核对 '+data.length+' 个管理库；安装不移动或回滚数据库及项目原件。')
 const args=['plugin','--profile',options.profile,'add','link:'+chosen.path]
 console.log('命令参数：'+JSON.stringify(['dsh',...args]))
 if(options.dryRun){console.log('只读检查完成；没有创建发布目录、安装依赖或修改 Harness。');return 0}
 if(!options.devLink&&!options.release){const built=createRelease(sourceRoot,base,{expectedDigest:plan.source_digest});chosen.metadata=built.metadata;console.log(built.reused?'已复用完整性校验通过的固定版本。':'已生成并校验独立固定版本（含锁定生产依赖）。')}
 if(!options.devLink)assertStableRelease(verifyRelease(chosen.path),'即将安装的固定版本')
 const child=spawn('dsh',args,{cwd:chosen.path,stdio:'inherit',shell:false})
 const code=await new Promise((resolveExit,reject)=>{child.once('error',reject);child.once('exit',(value,signal)=>resolveExit(signal?1:value??1))})
 if(code!==0){console.error('官方安装器未成功；固定版本保留，可修复原因后重试。');return code}
 if(!options.devLink){verifyRelease(chosen.path);recordInstallation(base,options.profile,chosen.metadata,previous?.releaseId,{harnessVersion})}
 console.log(options.profile==='desktop'?'已安装。请重新打开 DeepSeek Harness App。':'已安装。使用同一 DSH_HOME 运行 dsh web。')
 console.log(options.devLink?'当前使用开发目录链接。':'App 已使用固定目录；移动或修改开发工程不会改变此发布版本。')
 return 0
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 try{process.exitCode=await runInstall()}catch(error){console.error(error.message);process.exitCode=1}
}
