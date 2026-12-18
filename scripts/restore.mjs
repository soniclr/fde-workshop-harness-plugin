import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, mkdirSync, existsSync, chmodSync, readFileSync, constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { noLinks, requireValue, validateDatabase } from '../src/store.js'

export function restore(source,target,expectedHash) {
  requireValue(isAbsolute(source) && isAbsolute(target),'请使用绝对备份路径与全新目标目录')
  const backup=noLinks(resolve(source)), directory=noLinks(resolve(target))
  requireValue(!existsSync(directory),'恢复目标必须是不存在的全新目录，不能覆盖现有数据',409)
  const sha256=createHash('sha256').update(readFileSync(backup)).digest('hex')
  if(expectedHash)requireValue(sha256===expectedHash,'备份校验值不匹配',409)
  const candidate=new DatabaseSync(backup,{readOnly:true})
  try { validateDatabase(candidate) } finally { candidate.close() }
  mkdirSync(directory,{recursive:true,mode:0o700})
  const dest=join(directory,'workshop.sqlite')
  copyFileSync(backup,dest,constants.COPYFILE_EXCL)
  if(process.platform!=='win32')chmodSync(dest,0o600)
  return {path:dest,sha256}
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [source,target,hash]=process.argv.slice(2)
  if(!source || !target) { console.error('用法: node scripts/restore.mjs /绝对路径/备份.sqlite /全新数据目录 [sha256]'); process.exitCode=1 }
  else try { console.log(JSON.stringify(restore(source,target,hash),null,2)) } catch(error) { console.error(error.message); process.exitCode=1 }
}
