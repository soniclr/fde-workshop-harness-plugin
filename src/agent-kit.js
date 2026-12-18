import {readFileSync} from 'node:fs'

const root=new URL('../',import.meta.url)
const manifestFile='agent-kit/manifest.json'
const fail=message=>{throw new Error('FDE Agent 能力包不完整：'+message)}
const read=(path,base=root)=>{
  if(typeof path!=='string'||!path||path.startsWith('/')||path.split('/').some(part=>!part||part==='.'||part==='..')||!/^[\w./-]+$/.test(path))fail('无效的包内路径')
  try{const content=readFileSync(new URL(path,base),'utf8');if(!content.trim())fail(path+' 为空');return content}
  catch(error){throw new Error('FDE Agent 能力包无法读取 '+path,{cause:error})}
}
const manifest=JSON.parse(read(manifestFile))
if(manifest.schema_version!==1||!Array.isArray(manifest.skills)||!manifest.skills.length||!Array.isArray(manifest.tools)||!manifest.tools.length)fail('能力清单格式无效')
const unique=(rows,key)=>{if(new Set(rows.map(row=>row[key])).size!==rows.length||rows.some(row=>typeof row[key]!=='string'||!row[key]))fail('清单存在重复或缺失的 '+key)}
unique(manifest.skills,'name');unique(manifest.tools,'key');unique(manifest.tools,'name')
const references=Object.fromEntries(Object.entries(manifest.references).map(([name,path])=>[name,read(path).trim()]))
const skills=new Map(manifest.skills.map(entry=>{
  if(!Array.isArray(entry.scopes)||!entry.scopes.length||entry.scopes.some(scope=>!['project','workspace'].includes(scope)))fail(entry.name+' 的会话范围无效')
  const content=read(entry.file),match=/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(content)
  if(!match)fail(entry.file+' 缺少 Skill 元信息或正文')
  const name=/^name: (.+)$/m.exec(match[1])?.[1],description=/^description: (.+)$/m.exec(match[1])?.[1]
  if(name!==entry.name||!description?.trim())fail(entry.file+' 的名称或说明无效')
  return [name,{name,description,template:match[2].trim(),scopes:entry.scopes}]
}))
for(const tool of manifest.tools){
  if(!/^fde_[a-z_]+$/.test(tool.name)||!Array.isArray(tool.scopes)||!tool.scopes.length||tool.scopes.some(scope=>!['host','project','workspace'].includes(scope)))fail(tool.name+' 的工具清单无效')
  read(tool.module)
}
for(const path of manifest.resources)read(path)

/** Instructions and their referenced resources are resolved inside the installed package. */
export function agentSkill(name,variables={}){
  const skill=skills.get(name)
  if(!skill)fail('未知技能 '+name)
  const slots={...references,...variables}
  const content=skill.template.replace(/\{\{([a-z_]+)\}\}/g,(_match,key)=>{
    if(typeof slots[key]!=='string')fail(name+' 缺少指令变量 '+key)
    return slots[key]
  })
  return {name:skill.name,description:skill.description,content,source:'FDE Workshop 插件内置',invocation:{modelInvocable:true,userInvocable:true}}
}
export function agentReference(name){if(!Object.hasOwn(references,name))fail('未知指令资料 '+name);return references[name]}
export function toolName(key){const tool=manifest.tools.find(tool=>tool.key===key);if(!tool)fail('未知工具 '+key);return tool.name}
export function toolNames(group){return Object.freeze(Object.fromEntries(manifest.tools.filter(tool=>tool.key.startsWith(group+'.')).map(tool=>[tool.key.slice(group.length+1),tool.name])))}
export function registerAgentSkills(agentCtx,scope,variables={}){
  const registry=agentCtx.get?.('skills')
  if(!registry?.register)return
  for(const skill of skills.values())if(skill.scopes.includes(scope))registry.register(agentSkill(skill.name,variables))
}
export function validateAgentKit(){
  // Validate every template even if this process has not opened that kind of chat yet.
  for(const name of skills.keys())agentSkill(name,{profile_name:'项目助手',profile_description:'项目角色',candidate_contract:'以当前角色的动态字段契约为准。'})
  return {skills:manifest.skills.map(({name,file,scopes})=>({name,file,scopes:[...scopes]})),tools:manifest.tools.map(tool=>({...tool,scopes:[...tool.scopes]})),files:[manifestFile,...manifest.skills.map(skill=>skill.file),...Object.values(manifest.references),...new Set(manifest.tools.map(tool=>tool.module)),...manifest.resources]}
}
