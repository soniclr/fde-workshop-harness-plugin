import {runInstall} from './install.mjs'
const argv=process.argv.slice(2)
if(!argv.length||argv.includes('--help')||argv.includes('-h')){
 console.log('用法：npm run release:rollback -- <已校验版本标识> --data-dir <当前个人库目录> [--data-dir <当前演示库目录>] [--profile app|web] [--release-dir <绝对路径>] [--dry-run]\n必须明确当前管理库；仅切换插件版本，不回滚、覆盖或迁移数据。目标不支持当前数据库时停止，请保留当前库并将升级前备份恢复到新目录后核对。')
 if(!argv.length)process.exitCode=1
}else{
 try{process.exitCode=await runInstall(['--rollback','--release',argv[0],...argv.slice(1)])}catch(error){console.error(error.message);process.exitCode=1}
}
