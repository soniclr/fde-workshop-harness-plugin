import { existsSync, lstatSync, mkdirSync, readFileSync, openSync, writeFileSync, fsyncSync, closeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { noLinks, requireValue } from './store.js'
export function component(value) {
  requireValue(typeof value==='string' && value.trim() && value.length<=500 && !value.includes('\0'),'请填写有效的业务名称')
  const original=value.trim()
  const reserved=new Set(['00合同','01发票','node_modules','venv','__pycache__','备份','工作台管理'])
  const cleaned=original.replace(/[\\/:<>"|?*\x00-\x1f]/g,'-').replace(/^[. ]+|[. ]+$/g,'').slice(0,90)||'未命名事项'
  const needsSuffix=cleaned!==original || reserved.has(cleaned) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(cleaned)
  return needsSuffix?cleaned+'-'+createHash('sha256').update(original).digest('hex').slice(0,10):cleaned
}
export function readingHtml(title,markdown) {
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>body{max-width:960px;margin:48px auto;padding:0 24px;font:16px/1.8 system-ui;color:#20312f}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style><body><pre>'+escape(markdown)+'</pre></body></html>\n'
}
export function documentPlan(type,project,record,details,versions) {
  const names=(ids=[])=>ids.map(id=> { const v=versions.find(v=>v.id===id); return '- '+(v?.requirement_name||'需求')+' · '+(v?.name||id)+'；来源：'+(v?.path||'待关联原件') }).join('\n')
  const name=component(record.name)
  let path,content
  if(type==='project.note') {
    const context=typeof project.context==='string'?JSON.parse(project.context):project.context||{}
    const folder=['待明确','调研成果','合同与方案'].includes(context.delivery_endpoint)?'02需求':'04开发情况'
    path=`${folder}/推进记录/${component(record.id)}/推进记录.md`
    content=`# 推进记录\n\n${record.note}\n\n本条保存本人登记的推进情况，不自动改变需求、行动、决定、验证、部署或交付状态。\n`
  } else if(['decision.progress','deployment.progress','delivery.progress','version.confirm'].includes(type)) {
    const event=type==='version.confirm'?record.confirmation:record
    const sequence=type==='version.confirm'?(record.confirmation_history||[]).length:(record.history||[]).length
    const key=createHash('sha256').update(record.id).digest('hex').slice(0,12)+'-'+String(sequence).padStart(4,'0')
    if(type==='version.confirm')path=`02需求/${component(details.requirement_name)}/${name}/确认记录/${key}.md`
    else {
      const folder=type==='decision.progress'?'02需求/决定记录':type==='deployment.progress'?'06部署实施/部署记录':'07最终交付/交付记录'
      path=`${folder}/${name}/进展记录/${key}.md`
    }
    const inferred=details.build && details.previous && !Array.isArray(details.previous.requirement_version_ids) && !Array.isArray(details.previous.requirementVersions)?'原记录未单独登记需求范围，本次沿用其原固定构建的需求版本；历史原件保持原样。\n\n':''
    const fixed=details.build?`固定构建：${details.build.name}\n\n## 固定需求范围\n\n${names(record.requirement_version_ids)}\n\n${inferred}`:type==='version.confirm'||type==='decision.progress'?'':'尚未固定构建与需求范围；本次仅更新准备情况，不代表实际部署、提交或客户确认。\n\n'
    content=`# ${type==='version.confirm'?details.requirement_name+'｜'+record.name:record.name}｜第${sequence}次${type==='version.confirm'?'确认':'进展'}\n\n原记录：${record.original_path||'未关联原件'}\n\n上次记录：${details.previous?.path||'未关联原件'}\n\n此前状态：${details.previous?.status||'待确认'}\n\n当前状态：${record.status}\n\n${fixed}范围：${event.scope||record.scope||'沿用固定构建范围'}\n\n决定人：${event.decider||record.decider||'待确认'}\n\n环境：${record.environment||'待确认'}\n\n## 本次依据\n\n${event.evidence||record.evidence||'待补充。'}\n\n## 本次说明\n\n${event.note||record.note||'未补充。'}\n\n历史原件保留；此记录不执行外部批准、发布或交付。\n`
  } else if(type==='requirement.add'||type==='requirement.version') {
    const reqName=component(details.requirement_name)
    path=`02需求/${reqName}/${name}/需求说明.md`
    content=`# ${details.requirement_name}｜${record.name}\n\n状态：${record.status||'待确认'}\n\n## 业务问题与本版范围\n\n${record.summary||'待补充。'}\n\n## 验收条件与确认来源\n\n待核对；新建文档不代表客户已确认。\n`
  } else if(type==='iteration.add'||type==='iteration.revise') {
    path=`04开发情况/${name}/${component(String(record.scopeVersion))}/迭代说明.md`
    content=`# ${record.name}｜范围${record.scopeVersion}\n\n## 本轮实现范围\n\n${record.scope}\n\n## 关联需求\n\n${names(record.requirement_version_ids)}\n\n## 排除项与剩余工作\n\n${record.remaining||'待补充。'}\n\n当前为计划；构建、验证、批准与部署分别记录。\n`
  } else if(type==='build.add') {
    const iteration=details.iteration
    const baseline=[iteration,...(iteration.scope_history||[])].find(scope=>String(scope.scopeVersion)===String(record.iterationScopeVersion))||iteration
    let base=`04开发情况/${component(iteration.name)}/${component(String(record.iterationScopeVersion))}`
    if(baseline.path) {
      validOutputPath(baseline.path)
      const source=join(project.root,baseline.path); noLinks(source)
      requireValue(existsSync(source)||details.planned_paths?.includes(baseline.path),'关联的迭代资料不存在，请恢复资料或重新核对迭代位置后再登记构建',409)
      const sourceType=existsSync(source)?lstatSync(source):{isFile:()=>true,isDirectory:()=>false}
      requireValue(sourceType.isFile() || sourceType.isDirectory(),'关联的迭代资料不是普通文件或目录',409)
      base=sourceType.isFile()?dirname(baseline.path):baseline.path
    }
    path=`${base}/${name}/实现记录.md`
    content=`# ${iteration.name}｜${record.name}\n\n## 本次实现与修改\n\n${record.summary||'待补充。'}\n\n## 固定需求基线\n\n${names(record.requirement_version_ids)}\n\n迭代范围版本：${record.iterationScopeVersion}\n\n代码或制品位置、启动方法与实际验证证据：待补充。登记版本不等于程序已运行。\n`
  } else if(type==='validation.add'||type==='validation.complete') {
    const completed=type==='validation.complete'
    const key=createHash('sha256').update(record.id).digest('hex').slice(0,12)+'-'+String((record.history||[]).length).padStart(4,'0')
    path=completed?`05问题处理/验证记录/${name}/结果记录/${key}.md`:`05问题处理/验证记录/${name}/验证记录.md`
    const prior=completed?`原验证计划：${record.original_path||details.previous?.path||'未关联原件'}\n\n上次记录：${details.previous?.path||'未关联原件'}\n\n此前状态：${details.previous?.status||'未运行'}\n\n`:''
    content=`# ${record.name}\n\n${prior}结论：${record.status}\n\n已实际运行并核对：${record.actual_run?'是':'未确认'}\n\n构建：${details.build.name}\n\n环境：${record.environment||'待确认'}\n\n资料版本：${record.dataVersion||'待确认'}\n\n配置版本：${record.configVersion||'待确认'}\n\n## 固定需求范围\n\n${names(record.requirement_version_ids)}\n\n## 证据\n\n${record.evidence||'待取得。'}\n\n## 判断与下一步\n\n${record.result}\n\n${record.note||'待补充。'}\n`
    if(record.sample_id)content+='\n## 固定样本 '+record.sample_id+'\n\n输入：'+record.sample_input+'\n\n预期：'+record.expected_output+'\n\n实测：'+(record.actual_run?record.actual_output:'未运行')+'\n'
    if(record.source_validation_id)content+='\n复测关联：'+record.source_validation_id+'\n'
  } else if(type==='decision.add') {
    path=`02需求/决定记录/${name}/决定记录.md`
    content=`# ${record.name}\n\n状态：${record.status}\n\n范围：${record.scope}\n\n确认人：${record.decider||'待确认'}\n\n依据：${record.evidence||'待取得'}\n\n本记录不执行批准或外部操作，只保存已知决定。\n`
  } else if(type==='deployment.add'||type==='delivery.add') {
    path=type==='deployment.add'?`06部署实施/部署记录/${name}/部署记录.md`:`07最终交付/交付记录/${name}/交付清单.md`
    content=`# ${record.name}\n\n状态：${record.status}\n\n固定构建：${details.build.name}\n\n环境：${record.environment||'不适用'}\n\n## 固定需求范围\n\n${names(record.requirement_version_ids)}\n\n## 证据\n\n${record.evidence||'待取得。'}\n\n登记记录不代替实际部署、交付或客户确认。\n`
  } else throw new Error('该操作不生成业务文档')
  if(/^(deployment|delivery)\.(add|progress)$/.test(type)){
    for(const [key,label] of Object.entries({approval:'部署许可',rollback:'回退办法',support_owner:'异常接手人',receiver:'接收人',receipt_conditions:'签收条件',acceptance:'验收结论',accepted_by:'验收人',acceptance_evidence:'验收依据'}))
      if(record[key])content+='\n'+label+'：'+record[key]+'\n'
  }
  if(record.evidence_path)content+='\n## 原始输出\n\n项目内文件：'+record.evidence_path+'\n\n文件关联仅供核对原件，仍需本人判断其是否支持当前结论。\n'
  validOutputPath(path)
  const docs=[{path,content},{path:path.replace(/\.md$/,'.html'),content:readingHtml(record.name,content)}]
  noLinks(project.root)
  for(const doc of docs) { const target=join(project.root,doc.path); noLinks(target); requireValue(!existsSync(target),'同名业务文件已存在，不能覆盖，请关联已有资料或使用新版本名称',409) }
  return {path,docs}
}
export function writeOutputs(root,docs) {
  const result={created:[],kept:[],errors:[]}
  for(const doc of docs)try {
    noLinks(root); requireValue(existsSync(root) && lstatSync(root).isDirectory(),'项目目录不可用')
    validOutputPath(doc.path)
    const target=join(root,doc.path); noLinks(target)
    requireValue(doc.encoding===undefined||doc.encoding==='base64','输出编码不受支持')
    const bytes=Buffer.from(doc.content,doc.encoding==='base64'?'base64':'utf8')
    if(doc.encoding==='base64')requireValue(bytes.toString('base64')===doc.content,'输出快照编码不完整')
    if(existsSync(target)) { requireValue(lstatSync(target).isFile() && readFileSync(target).equals(bytes),'同名位置已有不同内容，未覆盖'); result.kept.push(doc.path); continue }
    mkdirSync(dirname(target),{recursive:true}); noLinks(target)
    let fd
    try { fd=openSync(target,'wx',0o600); writeFileSync(fd,bytes); fsyncSync(fd) } finally { if(fd!==undefined)closeSync(fd) }
    result.created.push(doc.path)
  } catch(error) { result.errors.push({path:doc.path,error:error.message}); break }
  return result
}
function validOutputPath(path) {
  const blocked=new Set(['00合同','01发票','node_modules','venv','__pycache__','备份','工作台管理'])
  requireValue(typeof path==='string' && !path.includes('\\') && !path.includes('\0') && ['02需求','04开发情况','05问题处理','06部署实施','07最终交付'].includes(path.split('/')[0]) && path.split('/').every(p=>p && p!=='.' && p!=='..' && !p.startsWith('.') && !blocked.has(p)),'文件输出路径不在获准业务目录内',403)
}
