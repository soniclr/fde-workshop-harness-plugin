import {existsSync,lstatSync,readdirSync} from 'node:fs'
import {dirname,extname,isAbsolute,resolve,join} from 'node:path'
import {noLinks,requireValue} from './store.js'

/** Explicit, single-directory picker. Never scans descendants or reads file bytes. */
export function listLocations({path,kind='directory',extensions=[],limit=300}={}) {
  requireValue(typeof path==='string' && path.length<=4096 && !path.includes('\0') && isAbsolute(path),'请选择当前要浏览的绝对目录')
  requireValue(['directory','file'].includes(kind),'位置选择类型不正确')
  requireValue(Array.isArray(extensions) && extensions.length<=20 && extensions.every(x=>typeof x==='string' && /^\.[a-z0-9]{1,12}$/i.test(x)),'文件类型筛选不正确')
  requireValue(Number.isInteger(limit) && limit>0 && limit<=500,'目录列表数量不正确')
  const current=noLinks(resolve(path))
  requireValue(existsSync(current) && lstatSync(current).isDirectory(),'此位置不是可浏览的文件夹',404)
  const allowed=new Set(extensions.map(x=>x.toLowerCase()))
  const source=readdirSync(current,{withFileTypes:true}).filter(e=>!e.name.startsWith('.') && !e.isSymbolicLink() && (e.isDirectory() || kind==='file' && e.isFile() && (!allowed.size || allowed.has(extname(e.name).toLowerCase())))).sort((a,b)=>Number(!a.isDirectory())-Number(!b.isDirectory()) || a.name.localeCompare(b.name,'zh-CN'))
  return {path:current,parent:dirname(current),kind,entries:source.slice(0,limit).map(e=>({name:e.name,path:join(current,e.name),type:e.isDirectory()?'directory':'file'})),truncated:source.length>limit,notice:'只列出当前明确选择的目录；没有递归扫描，也没有读取文件正文。'}
}
