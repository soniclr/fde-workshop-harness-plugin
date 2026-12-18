import {listReleases,releaseBase} from './release-lib.mjs'
try{
 const argv=process.argv.slice(2)
 if(argv.includes('--help')||argv.includes('-h'))console.log('用法：npm run release:list -- [--release-dir <绝对路径>]\n只读列出固定版本；不会修改安装或数据库。旧手工快照不能作为已校验版本回退。')
 else{
  if(argv.length&&!(argv.length===2&&argv[0]==='--release-dir'&&argv[1]))throw new Error('仅支持 --release-dir <绝对路径>')
  const base=releaseBase(argv[1]),versions=listReleases(base)
  console.log('固定版本库：'+base)
  if(!versions.length)console.log('尚无固定版本；运行 npm run install:app 创建并安装。')
  for(const version of versions)console.log(version.valid?version.id+' · 已校验 · '+JSON.stringify(version.data_schemas)+' · git '+(version.git?.commit||'无')+(version.git?.dirty?'（含未提交修改）':''):version.id+' · 不可回退（旧手工快照或校验失败）：'+version.error)
  console.log('回退：npm run release:rollback -- <版本标识> --data-dir <当前个人库目录> [--data-dir <当前演示库目录>]；只切换代码，不回滚数据。')
 }
}catch(error){console.error(error.message);process.exitCode=1}
