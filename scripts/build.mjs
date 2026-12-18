import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const versionModule='// Generated from package.json by scripts/build.mjs.\nmodule.exports=Object.freeze({version:'+JSON.stringify(manifest.version)+'})\n'
await writeFile(new URL('src/version.cjs',root),versionModule,'utf8')
const baseline = JSON.parse(await readFile(new URL('vendor/web-ui/SOURCE.json', root), 'utf8'))
const assets = {}
for (const name of ['index.html', 'app.js', 'style.css']) {
  const bytes = await readFile(new URL('vendor/web-ui/' + name, root))
  const sha = createHash('sha256').update(bytes).digest('hex')
  if (sha !== baseline.files[name].sha256) throw new Error('原版前端基线已变化，请先核对来源并更新清单：' + name)
  assets[name] = bytes.toString('utf8')
}
const patches = []
function replaceOnce(source, before, after, label) {
  if (!source.includes(before) || source.indexOf(before) !== source.lastIndexOf(before)) throw new Error('复用补丁定位不唯一：' + label)
  patches.push(label)
  return source.replace(before, after)
}
const apiStart = assets['app.js'].indexOf('async function api(path, body){')
const apiEnd = assets['app.js'].indexOf('\nfunction notify(', apiStart)
if (apiStart < 0 || apiEnd < 0) throw new Error('原版 API 函数边界未找到，停止构建。')
let app = assets['app.js'].slice(0, apiStart) + `async function api(path, body){
  const value = await nativeApi(path, body)
  return value?.state || value
}
` + assets['app.js'].slice(apiEnd)
patches.push('仅将原 api() 函数替换为 Harness 内部 RPC 调用')
app = replaceOnce(app, '管理主存：</b>workbench.sqlite3', '管理主存：</b>${h(r.database_name||\'workshop.sqlite\')}', '数据位置显示真实插件数据库名')
app = replaceOnce(app, '备份包含数据库、托管附件和托管项目副本。外部项目原件需另行备份。', '备份包含插件数据库、已保存的输出待办和导入留存，不包含外部项目原件。项目原件需另行备份。', '备份范围与插件实际实现一致')
app = replaceOnce(app, "${h(r.data_root||'读取中')}</p><p><b>管理主存：", "${h(r.data_root||'读取中')}</p><p><b>备份目录：</b>${h(r.backup_dir||'读取中')}</p><p><b>管理主存：", '数据位置弹窗显示实际备份目录')
app = replaceOnce(app, '<button class="outline-button" data-backup>创建并校验备份</button>', '${r.mode===\'demo\'?\'\':\'<button class="outline-button" data-storage-settings>设置数据与备份位置</button> \'}<button class="outline-button" data-backup>创建并校验备份</button>', '个人数据位置弹窗连接原生存储设置')
app = replaceOnce(app, '当前版本未连接模型或生产系统。', 'Harness 可用只读工具查询管理记录；这里不自动运行客户系统，也不替人核对和决定。', '工作方法保留并说明宿主只读工具边界')
app = replaceOnce(app, 'else loadProject().catch(error=>', 'else return loadProject().catch(error=>', '暴露首次读取完成时点供生命周期和交互核验')
// Keep the original form and its untouched fields, while limiting selectable
// versions to the fixed scope of the chosen iteration or build.
const checks = app.split('\n').find(line => line.startsWith('function versionChecks('))
if (!checks) throw new Error('原版需求版本选择器边界未找到。')
app = replaceOnce(app, checks, checks
  .replace('selected=[]){return', 'selected=[],allowed=null){const choices=allowed===null?versions():versions().filter(v=>allowed.includes(v.id));return')
  .replace('versions().length?versions().map', 'choices.length?choices.map'), '范围选择器保留全项目默认，仅按显式固定范围过滤')
app = replaceOnce(app, "versionChecks('requirement_versions',selected.requirementVersions||[])", "versionChecks('requirement_versions',selected.requirementVersions||[],selected.requirementVersions||[])", '构建表单只展示所选迭代范围')
for (const [name,label] of [['openValidation','验证'],['openDelivery','交付']]) {
  const line = app.split('\n').find(line => line.startsWith('function '+name+'('))
  if (!line || !line.includes("versionChecks('requirement_version_ids',b.requirementVersions||[])")) throw new Error('原版'+label+'固定范围选择器未找到。')
  app = replaceOnce(app, line, line.replace("versionChecks('requirement_version_ids',b.requirementVersions||[])", "versionChecks('requirement_version_ids',b.requirementVersions||[],b.requirementVersions||[])"), label+'表单只展示所选构建的固定需求')
}
app = replaceOnce(app,
  "if(event.target.name==='iteration_id'&&event.target.closest('#action-form')?.dataset.type.includes('build')){const i=lists('iterations').find(x=>x.id===event.target.value);dialog.querySelectorAll('[name=\"requirement_versions\"]').forEach(c=>c.checked=(i?.requirementVersions||[]).includes(c.value));}",
  "if(event.target.name==='iteration_id'&&event.target.closest('#action-form')?.dataset.type.includes('build')){const i=lists('iterations').find(x=>x.id===event.target.value),ids=i?.requirementVersions||[],field=dialog.querySelector('.version-checks');if(field)field.outerHTML=versionChecks('requirement_versions',ids,ids);}",
  '切换构建所属迭代时仅刷新固定范围，不清空其他输入')
app = replaceOnce(app,
  "if(event.target.name==='build_id'){const b=builds().find(x=>x.id===event.target.value);dialog.querySelectorAll('[name=\"requirement_version_ids\"]').forEach(c=>c.checked=(b?.requirementVersions||[]).includes(c.value));}",
  "if(event.target.name==='build_id'){const b=builds().find(x=>x.id===event.target.value),ids=b?.requirementVersions||[],field=dialog.querySelector('.version-checks');if(field)field.outerHTML=versionChecks('requirement_version_ids',ids,ids);}",
  '切换验证或交付构建时只刷新该构建的固定范围')
app = replaceOnce(app, "['未运行','未通过','通过'],'未运行'", "['未运行','样例','未通过','部分通过','通过'],'未运行'", '验证结论包含样例和部分通过，保留未运行默认状态')
app = replaceOnce(app, "if(payload.result==='通过'&&!payload.actual_run){formError('请先实际运行并核对原始输出；结果样例不能记录为通过。');return;}", "if(['通过','部分通过'].includes(payload.result)&&!payload.actual_run){formError('请先实际运行并核对原始输出；未运行或结果样例不能记录为通过或部分通过。');return;}", '部分通过与通过均要求先实际运行并核对')
app = replaceOnce(app,"if(payload.status==='已完成'&&(!payload.note||!payload.evidence))","if(f.dataset.type==='update_task'&&payload.status==='已完成'&&(!payload.note||!payload.evidence))",'行动完成证据只校验行动，不误拦迭代范围修订')
app = replaceOnce(app,"if(f.dataset.type==='record_validation'){payload.actual_run=fd.get('actual_run')==='true';","if(['record_validation','complete_validation'].includes(f.dataset.type)){payload.actual_run=fd.get('actual_run')==='true';",'填写原验证计划结果沿用实际运行布尔值与人工核对')
app = replaceOnce(app, '只有这样才能记录为通过。', '只有这样才能记录为部分通过或通过。', '验证运行确认说明覆盖部分通过')
app = replaceOnce(app, "!/未通过/.test(c.result||'')", "!/未通过|部分通过/.test(c.result||'')", '部分通过保留待处理提示色，避免显示为全通过')
app = replaceOnce(app,
  "${taskRows(tasks.filter(t=>!['已完成','取消'].includes(t.status)).slice(0,5))}",
  "${tasks.length&&tasks.every(t=>['已完成','取消'].includes(t.status))?empty('当前没有未完成行动。已完成或取消的记录可在“全部行动”中查看。'):taskRows(tasks.filter(t=>!['已完成','取消'].includes(t.status)).slice(0,5))}",
  '概览区分行动全部完成与从未创建，保留历史入口')
app = replaceOnce(app,"!['已确认','不通过'].includes(d.status)","!['已确认','不通过','已批准','拒绝','撤回'].includes(d.status)",'等待决定按当前有效状态汇总，保留附条件待跟进')
const workflowForms=await readFile(new URL('src/workflow-forms.js',root),'utf8')
const workflowShell=await readFile(new URL('src/workflow-shell.js',root),'utf8')
const workflowJourney=await readFile(new URL('src/workflow-journey.js',root),'utf8')
const dailyWorkspace=await readFile(new URL('src/daily-workspace.js',root),'utf8')
const projectGuidance=await readFile(new URL('src/project-guidance.js',root),'utf8')
const operationsBrief=await readFile(new URL('src/operations-brief.js',root),'utf8')
const projectChat=await readFile(new URL('src/project-chat.js',root),'utf8')
const documentFormat=(await readFile(new URL('src/document-format.js',root),'utf8')).replace(/^export /gm,'')
const operationsDesign=await readFile(new URL('src/operations-design.js',root),'utf8')
const mattersWorkspace=await readFile(new URL('src/matters-workspace.js',root),'utf8')
const matterHandoffs=await readFile(new URL('src/matter-handoffs.js',root),'utf8')
const scheduleWorkspace=await readFile(new URL('src/schedule-workspace.js',root),'utf8')
const periodReviewWorkspace=await readFile(new URL('src/period-review-workspace.js',root),'utf8')
const flowWorkspace=(await Promise.all(['step-sheets','flow-workspace'].map(file=>readFile(new URL('src/'+file+'.js',root),'utf8')))).join('\n')
const flowCss=await readFile(new URL('src/flow-workspace.css',root),'utf8')
const trackingWorkspace=await readFile(new URL('src/tracking-workspace.js',root),'utf8')
app=replaceOnce(app,"['methods','project_management'].includes(view)","['methods','project_management','inbox','review','schedule_all'].includes(view)",'空空间也可查看待处理、周期回顾与日期空状态')
app=replaceOnce(app,'const views={home:globalOverview,','const views={schedule_all:swSchedule,inbox:mwInbox,home:globalOverview,','汇总待处理与日期视图复用原工作区渲染')
app=replaceOnce(app,'const views={overview,tasks,','const views={schedule:swSchedule,commercial:cmCommercial,professional:prProfessional,project_inbox:mwInbox,matters:mwMatters,overview,tasks,','完整项目事项与排期复用原项目渲染')
const journeyWorkspace=await readFile(new URL('src/journey-workspace.js',root),'utf8')
const methodWorkspace=await readFile(new URL('src/method-workspace.js',root),'utf8')
const traceWorkspace=await readFile(new URL('src/trace-workspace.js',root),'utf8')
const professionalWorkspace=await readFile(new URL('src/professional-workspace.js',root),'utf8')
const commercialWorkspace=await readFile(new URL('src/commercial-workspace.js',root),'utf8')
const navigationIcons=await readFile(new URL('src/navigation-icons.js',root),'utf8')
const transientNotices=await readFile(new URL('src/transient-notices.js',root),'utf8')
app=replaceOnce(app,"if(location.protocol==='file:'){",workflowForms+'\n'+workflowShell+'\n'+workflowJourney+'\n'+dailyWorkspace+'\n'+projectGuidance+'\n'+operationsBrief+'\n'+projectChat+'\n'+documentFormat+'\n'+operationsDesign+'\n'+mattersWorkspace+'\n'+matterHandoffs+'\n'+professionalWorkspace+'\n'+methodWorkspace+'\n'+journeyWorkspace+'\n'+traceWorkspace+'\n'+commercialWorkspace+'\n'+navigationIcons+'\n'+transientNotices+'\n'+scheduleWorkspace+'\n'+periodReviewWorkspace+'\n'+trackingWorkspace+'\n'+flowWorkspace+"\nif(location.protocol==='file:'){",'在原始事件与启动之间接入事项办理、引导、项目对话、排期、周期回顾和草稿')
const body = assets['index.html'].match(/<body>([\s\S]*)<\/body>/i)?.[1]
if (!body) throw new Error('原版 body 结构不存在。')
const html = '<meta name="workbench-token" content="harness-managed">' + body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
// The source files above remain byte-for-byte copies. Only their embedding
// selectors are adapted: :root is the shadow host and body is the local frame.
const operationsCss=await readFile(new URL('src/operations-brief.css',root),'utf8')
const mattersWorkspaceCss=await readFile(new URL('src/matters-workspace.css',root),'utf8')
const methodWorkspaceCss=await readFile(new URL('src/method-workspace.css',root),'utf8')
const traceWorkspaceCss=await readFile(new URL('src/trace-workspace.css',root),'utf8')
const professionalWorkspaceCss=await readFile(new URL('src/professional-workspace.css',root),'utf8')
const commercialWorkspaceCss=await readFile(new URL('src/commercial-workspace.css',root),'utf8')
const operationsDesignCss=await readFile(new URL('src/operations-design.css',root),'utf8')
const focusedNavigationCss=await readFile(new URL('src/focused-navigation.css',root),'utf8')
const scheduleCss=await readFile(new URL('src/schedule-workspace.css',root),'utf8')
const periodReviewCss=await readFile(new URL('src/period-review-workspace.css',root),'utf8')
const trackingCss=await readFile(new URL('src/tracking-workspace.css',root),'utf8')
const css = assets['style.css'].replace(/:root\s*\{/g, ':host{').replace(/(^|\})\s*body\s*\{/g, '$1 .fde-web-document{') + `
:host{display:block;height:100%;min-height:0;overflow:hidden;isolation:isolate}
.fde-web-document{height:100%;min-height:0;position:relative;overflow:hidden;contain:layout paint style;background:var(--bg)}
.fde-web-document>.sidebar{position:absolute;top:0;bottom:0;left:0;max-height:100%;z-index:2;overscroll-behavior:contain}
.fde-web-document>.app{height:100%;overflow:auto;overscroll-behavior:contain;min-width:0}
.fde-web-document>dialog{font-family:var(--font);font-size:13px}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
[hidden]{display:none!important}\n.ws-breadcrumb{font-size:12px;color:var(--muted);padding:12px 0;letter-spacing:.02em}
.ws-demo-toolbar,.ws-project-actions{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:0 0 14px;font-size:12px}.ws-demo-toolbar{background:#edf2e7;padding:10px 14px;border:1px solid #dce5d4;border-radius:8px}
.ws-path-tools{display:flex;flex-wrap:wrap;gap:12px;align-items:baseline;font-size:12px}.ws-path-tools details button{display:block;text-align:left;overflow-wrap:anywhere}
.ws-advanced{font-size:12px}.ws-advanced[open]{display:flex;gap:8px;flex-wrap:wrap}
.ws-evidence-overlay{position:sticky;bottom:0;z-index:5;max-height:65vh;overflow:auto;background:#fff;border:2px solid #9bac8c;border-radius:10px;padding:20px;box-shadow:0 -8px 40px #17352322;margin-top:20px}.ws-evidence-overlay pre{white-space:pre-wrap;overflow-wrap:anywhere}.ws-evidence-overlay input,#ws-assistant-prompt,[data-ws-file-search]{width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid #cad5c1;border-radius:5px}
.ws-draft-notice{margin-bottom:16px}.wf-history{padding:10px 0;font-size:12px}.wf-save-result{border-color:#9db58f}.ws-next{margin-bottom:20px}
dialog:has(#workflow-journey-form) .dialog-head{padding:16px 22px 12px}dialog:has(#workflow-journey-form) .dialog-body{padding:12px 22px 18px;line-height:1.65}dialog:has(#workflow-journey-form) .dialog-body>p{margin:4px 0 12px}#workflow-journey-form .form-grid{gap:10px}#workflow-journey-form .form-field{gap:4px}#workflow-journey-form .form-field input,#workflow-journey-form .form-field select,#workflow-journey-form .form-field textarea{padding:7px 9px;line-height:1.5}#workflow-journey-form .form-field textarea{min-height:62px}#workflow-journey-form .check-line{margin:4px 0;line-height:1.6}#workflow-journey-form .wj-context{padding:9px 12px;background:var(--soft);border-radius:6px}#workflow-journey-form p{margin:4px 0}#workflow-journey-form .wj-advanced{margin:2px 0}#workflow-journey-form details>summary{cursor:pointer}
${operationsCss}
.ws-top-project-more{position:relative;font-size:11px;color:var(--muted)}.ws-top-project-more>summary{cursor:pointer;padding:10px 5px;white-space:nowrap}.ws-top-project-more[open]{z-index:8}.ws-top-project-more[open]>button{display:block;position:absolute;right:0;top:35px;background:#fff;min-width:130px;box-shadow:0 4px 15px #17352322}.ws-top-project-more[open]>button+button{top:76px}.ws-next .line-links{margin-top:8px}[aria-invalid=true]{border-color:#a54b3e!important}
${operationsDesignCss}
${mattersWorkspaceCss}
${professionalWorkspaceCss}
${methodWorkspaceCss}
${traceWorkspaceCss}
${commercialWorkspaceCss}
${focusedNavigationCss}
${scheduleCss}
${periodReviewCss}
${trackingCss}
${flowCss}
`
const runtime = `// Generated by scripts/build.mjs from the unmodified vendor/web-ui baseline.
// No runtime eval, iframe or network fetch. See patches for the integration-only changes.
const html = ${JSON.stringify(html)}
const css = ${JSON.stringify(css)}
const patches = ${JSON.stringify(patches)}
function runWeb(document, window, location, FormData, HTMLFormElement, nativeApi, hostBridge) {
${app}
}
function mountWeb(shadow, nativeApi, {onStorageSettings,mode='personal',onContext,onProjectChat,projectPickerInHeader=false} = {}) {
  const ownerDocument = shadow.ownerDocument
  const browser = ownerDocument.defaultView
  const style = ownerDocument.createElement('style')
  style.textContent = css
  const frame = ownerDocument.createElement('div')
  frame.className = 'fde-web-document'
  frame.innerHTML = html
  shadow.replaceChildren(style, frame)
  const listeners = []
  let disposed = false
  const openStorageSettings = event => {
    if (!event.target.closest?.('[data-storage-settings]') || typeof onStorageSettings !== 'function') return
    event.preventDefault()
    event.stopPropagation()
    const dialog = frame.querySelector('dialog')
    if (dialog?.open && typeof dialog.close === 'function') dialog.close()
    onStorageSettings()
  }
  frame.addEventListener('click', openStorageSettings, true)
  listeners.push(() => frame.removeEventListener('click', openStorageSettings, true))
  const doc = {
    querySelector: selector => frame.querySelector(selector),
    querySelectorAll: selector => frame.querySelectorAll(selector),
    getElementById: id => Array.from(frame.querySelectorAll('[id]')).find(node => node.id === id) || null,
    createElement: (...args) => ownerDocument.createElement(...args),
    addEventListener(type, listener, options) {
      frame.addEventListener(type, listener, options)
      listeners.push(() => frame.removeEventListener(type, listener, options))
    },
    removeEventListener: (...args) => frame.removeEventListener(...args),
  }
  const scrolling = { workshopMode:mode,localStorage:browser.localStorage,setTimeout:browser.setTimeout.bind(browser),clearTimeout:browser.clearTimeout.bind(browser),scrollTop:()=>frame.querySelector('.app')?.scrollTop||0,scrollTo(left, top) { const app = frame.querySelector('.app'); if (app && typeof app.scrollTo === 'function') app.scrollTo(left, top); else if (app) { app.scrollLeft = Number(left)||0; app.scrollTop = Number(top)||0 } } }
  const safeApi = async (...args) => { if (disposed) { const error = new Error('工作台已切换，请在当前空间继续。'); error.status = 499; throw error } return nativeApi(...args) }
  const ready = Promise.resolve(runWeb(doc, scrolling, {protocol:'dsh-app:'}, browser.FormData, browser.HTMLFormElement, safeApi,{onContext,onProjectChat,projectPickerInHeader}))
  return {
    ready,
    element: frame,
    dispose() { if (disposed) return; frame.dispatchEvent(new browser.Event('fde-dispose')); disposed = true; for (const stop of listeners) stop(); const dialog = frame.querySelector('dialog'); if (dialog?.open && typeof dialog.close === 'function') dialog.close(); frame.remove(); style.remove() },
  }
}
module.exports = { html, css, patches, mountWeb }
`
await writeFile(new URL('src/web-runtime.cjs', root), runtime, 'utf8')
const source = await readFile(new URL('src/client.cjs', root), 'utf8')
const enhancements = await readFile(new URL('src/enhancements.cjs', root), 'utf8')
const storageSettings = await readFile(new URL('src/storage-settings.cjs', root), 'utf8')
const dataTools=await readFile(new URL('src/data-tools.cjs',root),'utf8')
const pathPicker=await readFile(new URL('src/path-picker.cjs',root),'utf8')
const chatResultCards=await readFile(new URL('src/chat-result-cards.cjs',root),'utf8')
const projectChatPanel=await readFile(new URL('src/project-chat.cjs',root),'utf8')
const composerSuggestions=await readFile(new URL('src/composer-suggestions.cjs',root),'utf8')
const usageGuidePanel=await readFile(new URL('src/usage-guide.cjs',root),'utf8')
const usageGuideData=(await readFile(new URL('src/usage-help.js',root),'utf8')).replace(/^export /gm,'')+'\nmodule.exports={usageHelpContent,usageHelpContext}\n'
await writeFile(new URL('src/usage-guide-data.cjs',root),usageGuideData,'utf8')
const usageHelpPanel=await readFile(new URL('src/usage-help.cjs',root),'utf8')
const agentHome=await readFile(new URL('src/agent-home.cjs',root),'utf8')
const quickIntake=await readFile(new URL('src/quick-intake.cjs',root),'utf8')
const projectIntake=await readFile(new URL('src/project-intake.cjs',root),'utf8')
const modules = { './project-intake.cjs':projectIntake, './quick-intake.cjs':quickIntake, './version.cjs':versionModule, './usage-guide.cjs':usageGuidePanel, './usage-guide-data.cjs':usageGuideData, './usage-help.cjs':usageHelpPanel, './agent-home.cjs':agentHome, './web-runtime.cjs': runtime, './enhancements.cjs': enhancements, './storage-settings.cjs': storageSettings,'./data-tools.cjs':dataTools,'./path-picker.cjs':pathPicker,'./project-chat.cjs':projectChatPanel,'./chat-result-cards.cjs':chatResultCards,'./composer-suggestions.cjs':composerSuggestions }
let factories = ''
for (const [id, code] of Object.entries(modules)) factories += `${JSON.stringify(id)}: (module, exports, require) => {\n${code}\n},\n`
const output = `// Generated by scripts/build.mjs. Source: vendor/web-ui + native integration.
window.__ModuleLoader__.load({
  id: ${JSON.stringify(manifest.name)},
  factory: hostRequire => {
    const factories = {${factories}}
    const cache = {}
    const require = id => {
      if (!factories[id]) return hostRequire(id)
      if (!cache[id]) { const module = cache[id] = {exports:{}}; factories[id](module,module.exports,require) }
      return cache[id].exports
    }
    const module = {exports:{}}
    const exports = module.exports
${source}
    return module.exports
  }
});
`
await mkdir(new URL('lib/', root), { recursive: true })
await writeFile(new URL('lib/client.js', root), output, 'utf8')
console.log('已复用原版完整前端，应用 ' + patches.length + ' 项宿主集成补丁。')
console.log('已构建：' + fileURLToPath(new URL('lib/client.js', root)))
