const React=require('react')
const {composingKey}=require('./composer-suggestions.cjs')
const {useLayoutEffect,useRef,useState}=React,h=React.createElement

const styles=`
[data-project-intake]{pointer-events:auto;flex:none;min-width:0;margin:4px auto;width:min(860px,calc(100% - 24px));box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:10px 14px;background:#f2f8f5;border:1px solid #cfe4dc;border-radius:12px;font:13px/1.5 system-ui,sans-serif;color:#162c2c;overflow-wrap:anywhere;max-height:35vh;overflow:auto;overscroll-behavior:contain}
[data-project-intake] .pi-main{flex:1 1 330px;min-width:0}
[data-project-intake] .pi-actions,[data-project-intake] .pi-field{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
[data-project-intake] .pi-field{margin-top:6px}
[data-project-intake] .pi-field span{min-width:52px}
[data-project-intake] .pi-field input{padding:5px 8px;min-width:0;flex:1 1 110px;color:inherit;border-radius:6px;background:white;border:1px solid #c1d7cd;font:inherit}
[data-project-intake] button{border:0;border-radius:7px;color:#08695b;background:transparent;padding:6px;cursor:pointer;font:inherit;line-height:1.5;white-space:normal}
[data-project-intake] button[data-primary]{background:#08695b;color:white;padding:7px 13px;font-weight:600}
[data-project-intake] button:enabled:hover{background:#dceee6}
[data-project-intake] button[data-primary]:enabled:hover{background:#07554a}
[data-project-intake] button:disabled{opacity:.55;cursor:default}
[data-project-intake] :focus-visible{outline:2px solid #08695b;outline-offset:1px}
[data-project-intake] summary{cursor:pointer;color:#08695b}
[data-project-intake] .pi-path{color:#405d57;white-space:pre-wrap;user-select:text}
[data-project-intake] small{font-size:12px;color:#45665d}
[data-project-intake] [role=alert],[data-project-intake] .pi-warning{color:#87470c}
[data-project-intake] .pi-actions{align-self:flex-start;position:sticky;top:0;background:#f2f8f5}
`

const leaf=path=>path.split('/').at(-1)
function ProjectIntake({intake,mode,request,locked,onDismiss,onReady,onBusyChange}){
  const [draft,setDraft]=useState(intake),[editing,setEditing]=useState(!intake.path||(!intake.name&&intake.kind==='create'))
  const [preview,setPreview]=useState(null),[partial,setPartial]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(''),[saved,setSaved]=useState(null)
  const card=useRef(null),pending=useRef(false),mounted=useRef(true),busyChange=useRef(onBusyChange)
  busyChange.current=onBusyChange
  useLayoutEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false;if(pending.current)busyChange.current?.(false)}
  },[])
  useLayoutEffect(()=>{
    if(!preview)return
    const node=card.current,doc=node.ownerDocument
    node.scrollTop=0
    // Keep the review step distinct from the previous click. If the owner is
    // back in the native editor, a late preview must not take focus away.
    if(doc.activeElement===doc.body||node.contains(doc.activeElement))node.querySelector('strong').focus()
  },[preview])
  const create=draft.kind==='create',path=(draft.path||'').trim().replace(/\/+$/,''),name=(draft.name||'').trim()||(!create&&leaf(path))
  const target=create&&path&&name?path+'/'+name:path
  const disabled=!!(locked||busy),existing=preview?.existing_project
  const repair=draft.kind==='repair',guide=create||repair&&draft.guide===true
  const shown=preview?.path||partial?.path||target
  const label=saved?'已登记':existing?'已接入':repair?'待补齐':create?'将新建':'将接入'
  const action=(title,click,primary=false,off=false)=>h('button',{type:'button','data-primary':primary||undefined,onClick:e=>{if(e.detail<=1)click()},disabled:disabled||off},title)

  function dismiss(){
    card.current?.closest('[data-fde-composer-boundary]')?.querySelector('[data-composer-input]')?.focus()
    onDismiss()
  }
  function keyDown(e){
    e.stopPropagation()
    if(disabled||composingKey(e))return
    if(e.key==='Escape'){e.preventDefault();dismiss()}
    if(e.key==='Enter'&&e.repeat)e.preventDefault()
  }

  async function run(stage,fn){
    if(pending.current||locked)return
    pending.current=true;setBusy(stage);setError('');busyChange.current?.(true)
    try {await fn()}
    catch(e){if(mounted.current)setError(e.message||'操作未完成，请稍后重试。')}
    finally{if(mounted.current){setBusy('');busyChange.current?.(false)}pending.current=false}
  }
  function edit(changes){
    setPreview(null);setPartial(null);setError('');setEditing(true);setDraft({...draft,...changes})
  }
  function changeKind(){
    // A creation request names a parent, never use that parent as the project.
    if(create)edit({kind:'connect',path:name&&path?target:''})
    else edit({kind:'create',path:path.slice(0,path.lastIndexOf('/')),name})
  }
  function pick(){
    return run('pick',async()=>{
      const chosen=await request('/ui/choose-path',{kind:'directory'})
      if(mounted.current&&chosen)edit({path:chosen})
    })
  }
  function inspect(){
    return run('preview',async()=>{
      let plan
      try{
        if(create)plan=await request('/api/projects/create-preview',{name,parent_path:path,delivery_endpoint:'待明确',create_parents:true})
        else if(repair)plan=await request('/api/projects/continue-create-preview',{path,delivery_endpoint:'待明确'})
        else plan=await request('/api/preview',{path})
      }catch(e){
        if(!mounted.current)return
        if(create&&e.message?.includes('同名项目目录已经存在')){
          setDraft({kind:'connect',path:target,name});setEditing(false)
          setError('同名文件夹已存在。可以预览接入这个文件夹，或调整位置和名称。')
        }else if(!create&&!repair&&e.message?.includes('项目需要包含')){
          setDraft({kind:'repair',path,name:leaf(path)});setEditing(false)
          setError('这个文件夹缺少项目目录。可以先预览要补齐的内容，已有文件会保留。')
        }else throw e
        return
      }
      if(!mounted.current)return
      if(!plan?.preview_token||!plan.path)throw new Error('预览信息不完整，请重新预览。')
      setEditing(false);setPartial(null);setPreview(plan)
    })
  }
  async function open(id,ask){
    try{if(ask)await onReady(id,{guide:true});else await onReady(id)}
    catch(e){if(mounted.current)setError('项目已登记，打开时遇到问题。'+(e.message||''))}
  }
  function confirm(){
    return run('confirm',async()=>{
      if(saved||existing)return open((saved||existing).id,false)
      if(!preview||preview.can_apply===false)return
      let result
      try{
        const token={preview_token:preview.preview_token}
        result=create?await request('/api/projects/create',token):repair?await request('/api/projects/continue-create',token):await request('/api/connect',{...token,name})
      }catch(e){
        if(mounted.current)setPreview(null)
        throw e
      }
      if(!mounted.current)return
      if(result?.status==='partial'){
        setPreview(null);setPartial(result)
        // If an ancestor failed, there is no project to initialize yet.
        // Re-preview the original creation with the updated list of parents.
        if(!create||result.created?.includes('.'))setDraft({kind:'repair',path:result.path,name:result.name,guide})
        setError(result.message||'创建未完成，已创建的内容会保留。')
        return
      }
      const project=result?.active_project
      if(!project?.id||project.root&&project.root!==preview.path||result.runtime?.mode&&result.runtime.mode!==mode){
        setPreview(null);throw new Error('尚未核实登记结果。请在当前空间核对目标路径后再试。')
      }
      setSaved(project)
      await open(project.id,guide)
    })
  }
  const previewLabel=create?'预览创建':repair?'预览补齐并接入':'预览接入'
  const confirmLabel=existing?'打开已有项目':create?'确认创建并开始对话':repair?(guide?'确认补齐并开始对话':'确认补齐并接入'):'确认接入并打开'
  const entries=preview?.entries||[]
  const newItems=entries.filter(e=>e.status==='create')
  const blocked=preview?.can_apply===false||existing?.archived
  return h('section',{ref:card,'aria-label':'添加项目',onKeyDown:keyDown,'aria-busy':!!busy,'data-project-intake':draft.kind},
    h('style',null,styles),
    h('div',{className:'pi-main'},
      h('strong',{tabIndex:-1},editing?'添加项目':label+'「'+(saved?.name||existing?.name||name)+'」'),
      h('small',{className:mode==='demo'?'pi-warning':''},mode==='demo'?' · 演示空间，创建或补齐会在本机写入真实文件':' · 个人空间'),
      editing?h(React.Fragment,null,
        h('div',{className:'pi-field'},
          h('label',null,h('input',{type:'checkbox',checked:!create,onChange:changeKind,disabled}),'接入已有文件夹')),
        h('label',{className:'pi-field'},h('span',null,'项目名'),h('input',{'aria-label':'项目名',value:draft.name||'',disabled,onChange:e=>edit({name:e.target.value}),placeholder:create?'填写项目名':'默认用文件夹名称'})),
        h('div',{className:'pi-field'},h('span',null,create?'存放位置':'项目目录'),h('input',{'aria-label':create?'存放位置':'项目目录',value:draft.path||'',disabled,onChange:e=>edit({path:e.target.value}),placeholder:create?'选择上级文件夹或粘贴绝对路径':'选择已有项目文件夹'}),action('选择文件夹',pick))
      ):null,
      (!editing||create&&path&&name)?h('div',{className:'pi-path'},editing?'将新建 '+target:shown):null,
      partial?h('div',null,
        partial.created_parents?.map(dir=>h('div',{key:dir},'已新建上级目录 '+dir)),
        '已新增 '+(partial.created||[]).length+' 项，保留 '+(partial.kept||[]).length+' 项。',
        (partial.errors||[]).map((r,i)=>h('div',{key:i,role:'alert'},r.path+' · '+r.error))):null,
      preview&&!saved?h('div',null,
        existing?.archived?h('div',{role:'alert'},'项目已归档。请在项目运营中恢复。'):null,
        preview.missing_parents?.length?h('div',{className:'pi-warning'},'还将新建以下上级目录',preview.missing_parents.map(dir=>h('div',{key:dir,className:'pi-path'},dir))):null,
        !existing?h('details',null,h('summary',null,create||repair?'新增 '+newItems.length+' 项，保留已有文件':'查看目录内容，接入保留原件'),
          entries.map(e=>h('div',{key:e.path||e.name},e.path||e.name,e.reason?' · '+e.reason:''))):null,
        preview.errors?.map((r,i)=>h('div',{key:i,role:'alert'},r.path+' · '+r.error)),
        preview.warnings?.map((w,i)=>h('div',{key:i,className:'pi-warning'},w)),
        guide&&!blocked&&!existing?h('small',null,'确认后，项目助手会先问一个接手问题。'):null
      ):null,
      error?h('div',{role:'alert'},error):null),
    h('div',{className:'pi-actions'},
      saved?action('重新打开项目',confirm,true):preview?(!blocked&&action(busy?'正在打开…':confirmLabel,confirm,true)):action(busy==='preview'?'正在预览…':previewLabel,inspect,true,!path||!name),
      !editing&&!saved?action('调整',()=>edit(repair?{kind:'connect'}:{})):null,
      action(saved?'关闭':'取消',dismiss)))
}
module.exports={ProjectIntake}
