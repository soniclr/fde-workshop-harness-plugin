/** Local project scaffolds and read-only sources. No database or service dependency. */
import { lstatSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname, basename, join, relative, sep, isAbsolute, extname } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { randomUUID, createHash } from 'node:crypto'

const SOURCE = fileURLToPath(new URL('../', import.meta.url))
const TEMPLATE = fileURLToPath(new URL('../vendor/project-template/project-template.json', import.meta.url))
const FOLDERS = ['00合同','01发票','02需求','03接口文档','04开发情况','05问题处理','06部署实施','07最终交付']
const PROFILE_FILE = '.fde-initialization.json'
const ENDPOINTS = ['待明确','调研成果','合同与方案','一期智能体交付','持续迭代']
const PROFILE_FOLDERS = {'待明确':['02需求'],'调研成果':['02需求','07最终交付'],'合同与方案':['00合同','02需求','07最终交付']}
const DOCUMENTS = ['README.md','AGENTS.md','FDE项目规范.md','02需求/业务问题与范围.md','04开发情况/技术策略与系统设计.md']
const BLOCKED = new Set(['00合同','01发票','node_modules','venv','__pycache__','备份','工作台管理'])
const ROOT_FILES = new Set(['README.md','README.html','AGENTS.md','AGENTS.html','FDE项目规范.md','FDE项目规范.html','项目状态.json','版本关联索引.json'])
const TEXT = new Set(['.md','.txt','.json','.csv','.py','.js','.mjs','.cjs','.ts','.tsx','.jsx','.html','.css','.yaml','.yml','.sql','.log'])
const MAX_FILE = 768 * 1024
const MAX_TREE = 3000
const MAX_DEPTH = 10
const hash = value => createHash('sha256').update(value).digest('hex')
const digest = value => hash(JSON.stringify(value))
const html = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;')
const md = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function check(ok, message, status = 400) { if (!ok) { const error = new Error(message); error.status = status; throw error } }
function stat(path) { try { return lstatSync(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error } }
function identity(path) { const s = stat(path); return s ? { dev:s.dev, ino:s.ino, type:s.isDirectory()?'directory':s.isFile()?'file':'other' } : null }
function inside(root, path) { const rel = relative(root,path); return rel === '' || (rel !== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel)) }
function noLinks(path) {
  let cursor = resolve(path)
  while (true) { const s = stat(cursor); check(!s?.isSymbolicLink(),'路径不能包含符号链接：'+cursor,403); const parent = dirname(cursor); if (parent === cursor) break; cursor = parent }
  return resolve(path)
}
function absolute(raw) { check(typeof raw === 'string' && raw.trim() && raw.length <= 4096 && !raw.includes('\0') && isAbsolute(raw.trim()),'请填写具体项目的绝对路径'); return noLinks(raw.trim()) }
function component(name) { check(typeof name === 'string' && name.trim() && name === name.trim() && name.length <= 100 && !/[\\/\0<>:"|?*\r\n]/.test(name) && !name.startsWith('.') && !/[. ]$/.test(name),'项目名称必须是普通名称，不能包含路径、隐藏名称或特殊字符'); return name }
function allowed(name) { return !name.startsWith('.') && !BLOCKED.has(name) }
function sorted(entries) { return entries.sort((a,b) => Number(!a.isDirectory())-Number(!b.isDirectory()) || a.name.localeCompare(b.name,'zh-CN')) }
function utf8(path, limit) { const s=stat(path); check(s?.isFile(),'位置不是普通文件',404); check(s.size<=limit,'文件超过预览大小，请从本地打开',413); try { return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)) } catch (error) { if (error.code) throw error; check(false,'文件不是有效UTF-8文本') } }

function loadTemplate() {
  noLinks(TEMPLATE)
  const raw = readFileSync(TEMPLATE)
  check(raw.length <= 256*1024,'项目模板过大',409)
  const template = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))
  check(template.format === 'fde-project-template-v1' && /^\d+\.\d+\.\d+$/.test(template.version),'项目模板格式或版本不支持',409)
  check(JSON.stringify(template.directories.map(v=>v.path)) === JSON.stringify(FOLDERS),'项目模板必须保留八个标准目录',409)
  check(JSON.stringify(template.documents.map(v=>v.path)) === JSON.stringify(DOCUMENTS),'项目模板文档清单不支持',409)
  return { template, metadata:{id:template.id,name:template.name,version:template.version,digest:hash(raw),summary:template.summary} }
}

// Immutable scaffolding provenance only: business state remains in SQLite.
function initializationProfile(path, requested) {
  const target=join(path,PROFILE_FILE);noLinks(target)
  const previous=stat(target)
  let saved
  if(previous){
    check(previous.isFile(),'初始化归属快照不是普通文件',409)
    try{saved=JSON.parse(utf8(target,8192))}catch{check(false,'初始化归属快照不可读取，请核对原件后重新预览',409)}
    const profileId=ENDPOINTS.includes(saved?.delivery_endpoint) ? 'fde-delivery-project'+(PROFILE_FOLDERS[saved.delivery_endpoint]?':'+saved.delivery_endpoint:'') : ''
    check(saved?.format==='fde-initialization-profile-v1' && ENDPOINTS.includes(saved.delivery_endpoint) && saved.template_id===profileId && typeof saved.template_version==='string' && /^\d+\.\d+\.\d+$/.test(saved.template_version) && typeof saved.template_digest==='string' && /^[a-f0-9]{64}$/.test(saved.template_digest),'初始化归属快照格式不支持，请保留原件并核对',409)
  }
  check(requested===undefined || ENDPOINTS.includes(requested),'请选择支持的本期交付终点')
  // Unmarked existing projects and callers using the old API keep the original
  // full template. A lightweight project always remembers its original scope.
  return requested ?? saved?.delivery_endpoint
}
function scopedTemplate(template, metadata, endpoint) {
  if(endpoint===undefined)return {template,metadata}
  const folders=PROFILE_FOLDERS[endpoint]
  const full=!folders
  const name=full?metadata.name:endpoint==='待明确'?'FDE 轻量起步项目':endpoint==='调研成果'?'FDE 调研成果项目':'FDE 合同与方案项目'
  const profileMetadata={...metadata,id:full?metadata.id:metadata.id+':'+endpoint,name,delivery_endpoint:endpoint,summary:full?metadata.summary:'只准备本期会用到的资料和成果目录；后续需要时再预览补齐。'}
  if(full)return {template,metadata:profileMetadata}
  const boundaries=endpoint==='待明确'?'先保留业务问题与资料，明确本期交付后再补齐所需目录。':endpoint==='调研成果'?'本期只整理调研结论、来源和待核实问题；开发、运行验证和部署不属于本期。':'本期只整理方案、范围与商务约定；签约、付款与后续开发分别核对。'
  const purposes=endpoint==='待明确'?{
    '02需求':'保存获准资料、业务问题和待核实清单，逐步明确本期要解决什么。'
  }:endpoint==='调研成果'?{
    '02需求':'保存访谈记录、调研资料、问题与来源，区分事实和待核实项。',
    '07最终交付':'保存调研结论、报告与来源引用，以及本人复核和交接依据。'
  }:{
    '00合同':'保存合同、报价与范围约定原件；工作台不自动读取合同正文。',
    '02需求':'保存业务目标、方案范围、商务条件和待决定事项。',
    '07最终交付':'保存经核对的方案、约定成果与交接说明，区分草稿、签约和正式交接。'
  }
  const rules=[
    '管理状态只保存在工作台独立 SQLite；本目录保存项目原件和成果，不另建可写管理 JSON。',
    boundaries,
    '依据本人选定的资料整理事实、建议与未知项；报告草稿、正式确认与实际执行分别留证。',
    '客户批准、合同状态、行动完成和本期收尾由本人核对；助手不代填结论。',
    '已有原件与历史版本保留；后续需要更多目录时先预览，只补缺，不覆盖已有内容。',
    '文档采用 Markdown 正文与 HTML 阅读稿；管理数据与外部原件分别备份。'
  ]
  const versionSection={heading:'初始化归属',paragraphs:['本期交付终点：'+endpoint+'。','模板来源：{{template_id}} / {{template_version}}。','模板SHA256：{{template_digest}}。','初始化归属快照只记录建目录时的选择；项目当前目标、状态与历史以工作台记录为准。']}
  const documents=[
    {path:'README.md',title:'{{project_name}}',sections:[
      {heading:'从这里开始',paragraphs:[boundaries,'先阅读 AGENTS.md，再在工作台说明目标，提供获准资料并核对助手准备的内容。'],bullets:['已有事实和本次变化继续沿原记录保存。','本期完成条件与收尾依据由本人核对，目录创建不代表成果已经完成。']},
      {heading:'本期目录',include:'directories'},versionSection]},
    {path:'AGENTS.md',title:'{{project_name}} · Agent工作约定',sections:[
      {heading:'当前任务',paragraphs:[boundaries,'先阅读 README.md 并查询当前项目记录，只读取本人选定的资料；不扫描其他目录，不发送外部消息，不接入客户凭据或执行部署。']},
      {heading:'保存与核对',include:'workflow_rules'},versionSection]}
  ]
  if(endpoint!=='待明确')documents.push({path:'02需求/业务问题与范围.md',title:'{{project_name}} · 业务问题与范围',sections:[
    {heading:'使用说明',paragraphs:['这份工作稿用于保留已知情况、本期边界和待核实问题。按手头材料填写即可，缺少依据的内容保留待确认；本期完成条件由指定人核对。']},
    {heading:'问题与来源',bullets:['当前业务场景、涉及人员与问题：待补充。','客户原话、来源文件或沟通记录及提供者：待补充。','已有事实、当前做法与可核对的影响：待补充。']},
    {heading:'本期目标与边界',bullets:[endpoint==='调研成果'?'本次要查清的问题与覆盖范围：待确认。':'本次方案目标、包含事项与商务条件：待确认。','暂不涉及的事项、前提与约束：待确认。']},
    {heading:'本期成果与核对方式',bullets:[endpoint==='调研成果'?'需要留下的调研结论、报告与来源依据：待确认。':'方案或合同中约定的成果、适用边界与确认依据：待确认。','由谁核对成果、怎样判断可以交接：待确认。','对外提交或正式签署所需的权限与依据：待确认。']},
    {heading:'未知项与下一步',bullets:['尚未查清的问题与需要补充的资料：待补充。','跟进人员、下一动作与检查节点：待确认。'],paragraphs:['后续在工作台沿当前项目记录事实、待核实问题和下一步；本期成果由指定人核对后，再登记复核与收尾。']}
  ]})
  return {template:{...template,directories:template.directories.filter(d=>folders.includes(d.path)).map(d=>({...d,purpose:purposes[d.path]})),documents,stages:[],workflow_rules:rules},metadata:profileMetadata}
}

// This renders the vendored versioned template with the web product's content
// and escaping rules. Replacement occurs once so project names stay literal.
function render(template, metadata, name) {
  const values = {project_name:name,template_id:metadata.id,template_version:metadata.version,template_digest:metadata.digest}
  const text = value => value.replace(/\{\{(project_name|template_id|template_version|template_digest)\}\}/g, (_,key) => values[key])
  const output = []
  for (const document of template.documents) {
    const markdown=['# '+md(text(document.title)),''], reading=['<h1>'+html(text(document.title))+'</h1>']
    for (const section of document.sections) {
      markdown.push('## '+md(text(section.heading)),'')
      reading.push('<h2>'+html(text(section.heading))+'</h2>')
      for (const paragraph of section.paragraphs || []) { markdown.push(md(text(paragraph)),''); reading.push('<p>'+html(text(paragraph))+'</p>') }
      const bullets=[...(section.bullets || [])]
      if (section.include === 'directories') bullets.push(...template.directories.map(v=>v.path+'：'+v.purpose))
      if (section.include === 'stages') bullets.push(...template.stages.map(v=>v.name+'：'+v.outcome))
      if (section.include === 'workflow_rules') bullets.push(...template.workflow_rules)
      if (bullets.length) { markdown.push(...bullets.map(v=>'- '+md(text(v))),''); reading.push('<ul>'+bullets.map(v=>'<li>'+html(text(v))+'</li>').join('')+'</ul>') }
    }
    output.push([document.path,markdown.join('\n')])
    let rendered='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    rendered+='<title>'+html(text(document.title))+'</title><style>body{font:16px/1.8 system-ui,sans-serif;max-width:960px;margin:40px auto;padding:0 24px;color:#20312f}h1,h2{line-height:1.4;margin-top:2em}</style><body>'
    output.push([document.path.slice(0,-3)+'.html',rendered+reading.join('')+'</body></html>\n'])
  }
  return output
}

function readingCopy(path, relative) {
  const content = utf8(path,1024*1024)
  const title = html(basename(relative,'.md'))
  let body='<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
  body+='<meta name="viewport" content="width=device-width,initial-scale=1">'
  body+='<title>'+title+'</title><style>body{max-width:960px;margin:40px auto;padding:0 24px;font:16px/1.8 system-ui,sans-serif;color:#20312f}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>'
  return {body:body+'<body><pre>'+html(content)+'</pre></body></html>\n',fingerprint:hash(readFileSync(path))}
}

export class ProjectFiles {
  constructor(dataDir) { this.dataDir=absolute(dataDir); this.previews=new Map() }
  root(raw, existing = false, createParents = false) {
    const path=absolute(raw)
    check(path !== homedir() && dirname(path) !== path,'请选择具体项目目录',403)
    check(!inside(SOURCE,path) && !inside(path,SOURCE),'项目目录需与插件源码分开',403)
    check(!inside(this.dataDir,path) && !inside(path,this.dataDir),'项目目录需与数据库、备份分开',403)
    check(!/[/\\]FDEWorkbench(?:[/\\]|$)/i.test(path),'不能初始化原工作台数据库目录',403)
    const s=stat(path)
    check(!s || s.isDirectory(),'项目路径已存在且不是目录',409)
    check(!existing || s?.isDirectory(),'项目目录不存在',404)
    if (!existing) { component(basename(path)); if(!createParents)check(stat(dirname(path))?.isDirectory(),'项目父目录不存在',404) }
    return path
  }
  plan(path, mode, requestedEndpoint, createParents=false) {
    path=this.root(path,false,mode==='create'&&createParents)
    // Bind the preview to the nearest existing ancestor as well as the
    // exact missing components. Never mkdir recursively past a changed plan.
    const missing=[],parent=dirname(path)
    let anchor=parent
    if(mode==='create'&&createParents){
      while(!stat(anchor)){
        component(basename(anchor))
        missing.unshift(anchor)
        anchor=dirname(anchor)
      }
      check(dirname(anchor)!==anchor&&stat(anchor)?.isDirectory(),'请选择具体的项目父目录',403)
    }
    if (mode === 'create') check(!stat(path),'同名项目目录已经存在，请接入已有项目或重新命名',409)
    const endpoint=initializationProfile(path,requestedEndpoint),original=loadTemplate(),{template,metadata}=scopedTemplate(original.template,original.metadata,endpoint),name=basename(path),docs=render(template,metadata,name)
    if(endpoint!==undefined)docs.unshift([PROFILE_FILE,JSON.stringify({format:'fde-initialization-profile-v1',delivery_endpoint:endpoint,template_id:metadata.id,template_version:metadata.version,template_digest:metadata.digest},null,2)+'\n'])
    const entries=[], errors=[], warnings=[], sources={}
    if(stat(join(path,PROFILE_FILE)))sources[PROFILE_FILE]=hash(readFileSync(join(path,PROFILE_FILE)))
    for (const [relative,type] of [...template.directories.map(d=>[d.path,'directory']),...docs.map(([p])=>[p,'file'])]) {
      const target=join(path,...relative.split('/'))
      let status='create', reason='缺少，将新增'
      try { noLinks(target); const s=stat(target); if(s) { check(type==='directory'?s.isDirectory():s.isFile(),'已有位置类型不符',409); status='keep'; reason='已有内容保留' } }
      catch(error) { status='conflict'; reason=error.message; errors.push({path:relative,error:reason}) }
      entries.push({path:relative,type,status,reason})
    }
    const byPath=Object.fromEntries(entries.map(e=>[e.path,e]))
    for (let i=0;i<docs.length;i++) {
      const [relative]=docs[i]
      if (!relative.endsWith('.html')) continue
      const source=relative.slice(0,-5)+'.md'
      if (byPath[relative].status==='create' && byPath[source].status==='keep') {
        try { const copy=readingCopy(join(path,...source.split('/')),source); docs[i]=[relative,copy.body]; sources[source]=copy.fingerprint; byPath[relative].reason='从已有Markdown正文生成原文阅读稿' }
        catch(error) { byPath[relative].status='conflict'; byPath[relative].reason=error.message; errors.push({path:relative,error:error.message}) }
      } else if (byPath[relative].status==='keep' && byPath[source].status==='create') warnings.push(relative+' 已存在并保留；新增正文使用初始化模板，请核对两者一致性。')
    }
    const privatePlan={path,name,mode,parent:dirname(path),parent_identity:identity(dirname(path)),root_identity:identity(path),entries,docs,template:metadata,...(endpoint!==undefined?{delivery_endpoint:endpoint}:{}),folder_purposes:template.directories,workflow_rules:template.workflow_rules,sources,errors,warnings}
    if(missing.length)Object.assign(privatePlan,{missing_parents:missing,anchor_identity:identity(anchor)})
    privatePlan.digest=digest({...privatePlan,dataDir:this.dataDir})
    return privatePlan
  }
  publish(plan) {
    const now=Date.now()
    for (const [token,old] of this.previews) if(old.expires<=now) this.previews.delete(token)
    check(this.previews.size<100,'预览过多，请稍后重试',429)
    const token=randomUUID(), expires=now+10*60*1000
    this.previews.set(token,{...plan,expires})
    return {token,path:plan.path,name:plan.name,entries:plan.entries,template_version:plan.template.version,template:plan.template,...(plan.delivery_endpoint!==undefined?{delivery_endpoint:plan.delivery_endpoint}:{}),folder_purposes:plan.folder_purposes,workflow_rules:plan.workflow_rules,digest:plan.digest,errors:plan.errors,warnings:plan.warnings,can_apply:plan.errors.length===0,expires_at:new Date(expires).toISOString(),...(plan.mode==='create'?{parent:plan.parent}:{}),...(plan.missing_parents?{missing_parents:[...plan.missing_parents]}:{})}
  }
  previewInitialize({path,delivery_endpoint}) { return this.publish(this.plan(path,'initialize',delivery_endpoint)) }
  previewCreate({parent,name,delivery_endpoint,create_parents=false}) {
    const base=absolute(parent)
    if(create_parents===true)check(!parent.split(sep).some(part=>part==='..'||part==='.'),'请使用完整目录，不使用相对路径')
    else check(stat(base)?.isDirectory(),'项目父目录不存在',404)
    check(dirname(base)!==base,'请选择具体的项目父目录',403)
    return this.publish(this.plan(join(base,component(name)),'create',delivery_endpoint,create_parents===true))
  }
  apply({token}, mode) {
    const plan=this.previews.get(token)
    check(plan && plan.expires>Date.now() && plan.mode===mode,'预览已过期或不匹配，请重新预览',409)
    this.previews.delete(token)
    check(!plan.errors.length,'初始化存在冲突，请处理后重新预览',409)
    const current=this.plan(plan.path,mode,plan.delivery_endpoint,!!plan.missing_parents)
    check(current.digest===plan.digest,'预览后目录、正文或模板已变化，请重新预览',409)
    const result={path:plan.path,name:plan.name,...(plan.delivery_endpoint!==undefined?{delivery_endpoint:plan.delivery_endpoint}:{}),created:[],kept:[],errors:[],warnings:plan.warnings,template_version:plan.template.version,status:'unchanged'}
    const fail=(path,error)=>result.errors.push({path,error:error.message})
    if(plan.missing_parents){
      result.created_parents=[]
      for(const dir of plan.missing_parents){
        try {noLinks(dir);mkdirSync(dir,{mode:0o700});result.created_parents.push(dir)}
        catch(error){fail(dir,error);result.status='partial';return result}
      }
    }
    try { noLinks(plan.path); if (mode==='create'||!stat(plan.path)) { mkdirSync(plan.path,{mode:0o700}); result.created.push('.') } }
    catch(error) { fail('.',error); result.status='partial'; return result }
    const bodies=Object.fromEntries(plan.docs)
    for (const entry of plan.entries) {
      const target=join(plan.path,...entry.path.split('/'))
      try {
        noLinks(target)
        const s=stat(target)
        if (s) { check(entry.type==='directory'?s.isDirectory():s.isFile(),'写入时位置发生类型冲突',409); result.kept.push(entry.path); continue }
        if (entry.type==='directory') mkdirSync(target,{mode:0o700})
        else writeFileSync(target,bodies[entry.path],{encoding:'utf8',flag:'wx',mode:0o600})
        result.created.push(entry.path)
      } catch(error) { fail(entry.path,error) }
    }
    result.status=result.errors.length?'partial':result.created.length?'initialized':'unchanged'
    return result
  }
  initialize(input) { return this.apply(input,'initialize') }
  create(input) { return this.apply(input,'create') }
  safe(root, raw, allowRoot = false) {
    root=this.root(root,true)
    check(typeof raw==='string' && raw.length<=4096 && !raw.includes('\\') && !raw.includes('\0') && !isAbsolute(raw),'请填写项目内相对路径',403)
    if (allowRoot && (raw==='' || raw==='.')) return root
    const parts=raw.split('/')
    check(parts.length && parts.every(p=>p && p!=='.' && p!=='..' && allowed(p)),'资料路径未纳入读取范围',403)
    const target=join(root,...parts)
    check(inside(root,target),'资料路径不能越出项目',403)
    noLinks(target)
    check(stat(target),'资料不存在，请核对路径',404)
    return target
  }
  tree(root) {
    root=this.root(root,true)
    const tree=[], warnings=[], stack=[[root,0]]
    let limited=false
    while (stack.length && tree.length<MAX_TREE) {
      const [directory,depth]=stack.pop()
      let entries
      try { noLinks(directory); entries=sorted(readdirSync(directory,{withFileTypes:true})) }
      catch { warnings.push('部分目录无法列出，请核对当前账户的访问范围：'+relative(root,directory).split(sep).join('/')); continue }
      const descend=[]
      for (const entry of entries) {
        if(tree.length>=MAX_TREE) { limited=true; break }
        const target=join(directory,entry.name), path=relative(root,target).split(sep).join('/')
        if(entry.isSymbolicLink()) { warnings.push('跳过符号链接：'+path); continue }
        if(!allowed(entry.name)) continue
        if(depth===0 && !FOLDERS.includes(entry.name) && !ROOT_FILES.has(entry.name)) continue
        if(!entry.isFile() && !entry.isDirectory()) { warnings.push('跳过非普通文件：'+path); continue }
        const type=entry.isDirectory()?'directory':'file'
        tree.push({path,type})
        if(type==='directory') { if(depth<MAX_DEPTH)descend.push([target,depth+1]); else warnings.push('目录深度超过10层，未继续展开：'+path) }
      }
      stack.push(...descend.reverse())
    }
    if(stack.length || limited) warnings.push('目录较多，本次只列出前3000项；请用具体路径关联其余材料。')
    const directories=tree.filter(e=>e.type==='directory').map(e=>e.path), candidates=[]
    const original=loadTemplate(),{template,metadata}=scopedTemplate(original.template,original.metadata,initializationProfile(root)),templateBodies=new Map(render(template,metadata,basename(root)).map(([path,body])=>[path,Buffer.from(body,'utf8')]))
    const isTemplate=path=>{
      const body=templateBodies.get(path)
      if(!body)return false
      try {const target=join(root,...path.split('/'));noLinks(target);const current=stat(target);return current?.isFile() && current.size===body.length && readFileSync(target).equals(body)}catch{return false}
    }
    for (const entry of tree) {
      const parts=entry.path.split('/'), leaf=!directories.some(p=>p.startsWith(entry.path+'/'))
      if(parts[0]==='02需求') {
        if(entry.type==='directory' && parts.length>=2 && leaf)candidates.push({kind:'requirement',path:entry.path,name:parts[1],version:parts.slice(2).join('/')||'待确认版本'})
        else if(entry.type==='file' && parts.length===2)candidates.push({kind:'requirement',path:entry.path,name:basename(parts[1],extname(parts[1])),version:'待确认版本',...(isTemplate(entry.path)?{template_document:true}:{})})
      } else if(parts[0]==='04开发情况' && entry.type==='directory') {
        if(parts.length===2)candidates.push({kind:'iteration',path:entry.path,name:parts[1]})
        else if(parts.length>=3 && leaf)candidates.push({kind:'build',path:entry.path,name:parts.at(-1)})
      }
    }
    return {tree,candidates,warnings}
  }
  file(root, raw) {
    const target=this.safe(root,raw,true), s=stat(target)
    if(s.isDirectory()) {
      const entries=sorted(readdirSync(target,{withFileTypes:true})).filter(e=>allowed(e.name) && !e.isSymbolicLink() && (e.isFile()||e.isDirectory())).slice(0,3000).map(e=>({name:e.name,path:relative(root,join(target,e.name)).split(sep).join('/'),type:e.isDirectory()?'directory':'file'}))
      return {path:raw,type:'directory',entries}
    }
    check(s.isFile(),'位置不是普通文件',415)
    check(TEXT.has(extname(target).toLowerCase()),'仅预览文本类资料，请从本地打开其他文件',415)
    return {path:raw,type:'file',content:utf8(target,MAX_FILE)}
  }
}
