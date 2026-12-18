const React = require('react')
const {useEffect,useRef,useState} = React
const h = React.createElement

async function request(rpc,method,payload={}) {
  const response=await rpc.call('/fde-workshop',method,payload)
  if(!response?.ok)throw new Error(response?.error?.message || '存储设置未返回有效结果，请重新读取。')
  return response.value
}
const styles={
  overlay:{position:'fixed',inset:0,zIndex:1000,background:'rgba(24,45,34,.38)',display:'flex',alignItems:'center',justifyContent:'center',padding:24,font:'14px/1.7 "PingFang SC",sans-serif',color:'#263247'},
  dialog:{width:760,maxWidth:'100%',maxHeight:'90vh',overflow:'auto',background:'#fff',borderRadius:14,boxShadow:'0 16px 70px #1b233135'},
  header:{padding:'24px 28px 18px',borderBottom:'1px solid #d8dce4',display:'flex',alignItems:'center',justifyContent:'space-between',gap:16},
  body:{padding:'22px 28px'},
  field:{display:'block',margin:'18px 0'},
  input:{boxSizing:'border-box',width:'100%',font:'13px/1.5 ui-monospace,monospace',padding:'11px 12px',border:'1px solid #c5ccd7',borderRadius:6,marginTop:6,color:'#273348',background:'#fff'},
  path:{font:'12px/1.6 ui-monospace,monospace',overflowWrap:'anywhere',margin:'4px 0 14px'},
  small:{fontSize:12,color:'#667081',margin:'5px 0 0'},
  notice:{padding:'13px 16px',background:'#ebeff5',border:'1px solid #d1d9e7',borderRadius:8,margin:'18px 0'},
  error:{padding:'10px 14px',background:'#fff0e8',color:'#963f35',borderRadius:6,margin:'14px 0'},
  footer:{display:'flex',gap:10,justifyContent:'flex-end',flexWrap:'wrap',marginTop:20},
}
function button(label,onClick,{primary=false,disabled=false,...props}={}) {return h('button',{type:'button',onClick,disabled,style:{font:'inherit',padding:'9px 16px',borderRadius:6,border:'1px solid '+(primary?'#2563eb':'#c9d0dd'),background:primary?'#2563eb':'#fff',color:primary?'#fff':'#47556c',cursor:disabled?'wait':'pointer',opacity:disabled ? .55 : 1},...props},label)}
function StorageSettings({rpc,onClose,onApplied,onChoosePath}) {
  const [status,setStatus]=useState(null),[dataDir,setDataDir]=useState(''),[backupDir,setBackupDir]=useState('')
  const [preview,setPreview]=useState(null),[applied,setApplied]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState('')
  const dialog=useRef(null),active=useRef(true),working=useRef(false),handlers=useRef({onClose,busy})
  handlers.current={onClose,busy}
  async function work(action) {
    if(working.current)return
    working.current=true;setBusy(true);setError('')
    try {await action()} catch(error) {if(active.current)setError(error.message)}
    finally {working.current=false;if(active.current)setBusy(false)}
  }
  function reload(reopen=false) {return work(async()=>{
    const value=await request(rpc,reopen?'storage.reload':'storage.status')
    if(!active.current)return
    setStatus(value);setDataDir(value.data_dir || '');setBackupDir(value.backup_dir || '');setPreview(null);setApplied(null)
    if(reopen && status?.available===false && value.available)onApplied?.(value)
  })}
  useEffect(()=>{
    active.current=true
    const previous=document.activeElement
    dialog.current?.focus()
    function keydown(event) {
      if(event.key==='Escape' && !handlers.current.busy){event.preventDefault();handlers.current.onClose()}
      if(event.key==='Tab') {
        const controls=[...dialog.current.querySelectorAll('button,input,[tabindex="0"]')].filter(node=>!node.disabled)
        const first=controls[0],last=controls.at(-1)
        if(!first){event.preventDefault();return}
        if(event.shiftKey && (document.activeElement===first || document.activeElement===dialog.current)){event.preventDefault();last.focus()}
        else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus()}
      }
    }
    document.addEventListener('keydown',keydown)
    reload()
    return ()=>{active.current=false;document.removeEventListener('keydown',keydown);if(previous?.isConnected)previous.focus()}
  },[rpc])
  function edit(setter,value) {setter(value);setPreview(null);setApplied(null);setError('')}
  function makePreview(event) {event?.preventDefault();if(status?.available===false)return;return work(async()=>{
    const value=await request(rpc,'storage.preview',{data_dir:dataDir.trim(),backup_dir:backupDir.trim()})
    if(active.current)setPreview(value)
  })}
  function apply() {return work(async()=>{
    let value
    try {value=await request(rpc,'storage.confirm',{token:preview.token,digest:preview.digest})}
    catch(error) {if(active.current)setPreview(null);throw error}
    if(!active.current)return
    setStatus(value);setDataDir(value.data_dir || preview.data_dir);setBackupDir(value.backup_dir || preview.backup_dir);setPreview(null);setApplied(value)
    onApplied?.(value)
  })}
  return h('div',{style:styles.overlay},h('section',{ref:dialog,role:'dialog','aria-modal':true,'aria-labelledby':'fde-storage-title',tabIndex:-1,style:styles.dialog},
    h('header',{style:styles.header},h('div',null,h('div',{style:{fontSize:11,letterSpacing:2,color:'#6e7d96'}},'PERSONAL STORAGE'),h('h2',{id:'fde-storage-title',style:{margin:'4px 0 0',fontSize:23}},'个人数据与备份位置')),button('关闭',onClose,{disabled:busy,'aria-label':'关闭存储设置'})),
    h('div',{style:styles.body},
      h('p',{style:{margin:'0 0 12px'}},'将个人项目的管理记录保存在指定目录，备份可以放在另一块磁盘。外部项目原件仍在各自的项目目录。'),
      error?h('p',{role:'alert',style:styles.error},error):null,
      !status?h('p',{role:'status'},busy?'正在读取存储位置…':'存储位置读取失败。'):null,
      !status&&!busy?button('重新读取位置',()=>reload(true)):null,
      status?h(React.Fragment,null,
        status.backup_available===false?h('div',{role:'status',style:styles.notice},h('strong',null,'备份位置暂不可用'),h('p',{style:{margin:'5px 0'}},status.backup_error || '请连接备份磁盘，或选择另一备份目录。'),h('p',{style:styles.small},'个人管理数据仍使用当前目录。')):null,
        status.available===false?h('div',{role:'alert',style:styles.error},h('strong',null,'当前个人数据不可用'),h('p',{style:{margin:'5px 0'}},status.error || '请检查原数据目录或磁盘是否可用，再重新读取。'),h('p',{style:styles.small},'插件不会自动改用一个空库。'),button('重新读取位置',()=>reload(true),{disabled:busy})):null,
        applied?h('div',{role:'status',style:styles.notice},h('strong',null,'存储位置已更新'),h('p',null,applied.migrated?'个人管理数据已复制并校验，工作台已切换到新目录。原目录保留。':'后续备份将保存到指定位置。'),h('b',null,'个人数据目录'),h('p',{style:styles.path},dataDir),h('b',null,'备份目录'),h('p',{style:styles.path},backupDir),button('完成',onClose,{primary:true})):h('form',{onSubmit:makePreview},
          h('label',{style:styles.field},h('strong',null,'个人数据目录'),h('input',{'aria-label':'个人数据目录',value:dataDir,readOnly:status.data_dir_locked,disabled:busy,onChange:event=>edit(setDataDir,event.target.value),style:{...styles.input,background:status.data_dir_locked?'#f2f3f6':'#fff'},required:true,spellCheck:false,autoComplete:'off'}),onChoosePath?button('选择数据所在父文件夹',async()=>{try{const path=await onChoosePath({kind:'directory',path:dataDir});if(path)edit(setDataDir,path.replace(/\/$/,'')+'/Workshop个人数据')}catch(e){setError(e.message)}},{disabled:busy||status.data_dir_locked}):null,h('p',{style:styles.small},status.data_dir_locked?'此位置由宿主配置或环境变量指定。修改宿主配置后可调整。':'选择后建议新的“Workshop个人数据”子目录，可修改。更换时复制管理数据库并校验后切换；原目录与项目原件保留。')),
          h('label',{style:styles.field},h('strong',null,'备份目录'),h('input',{'aria-label':'备份目录',value:backupDir,disabled:busy,onChange:event=>edit(setBackupDir,event.target.value),style:styles.input,required:true,spellCheck:false,autoComplete:'off'}),onChoosePath?button('选择备份文件夹',async()=>{try{const path=await onChoosePath({kind:'directory',path:backupDir});if(path)edit(setBackupDir,path)}catch(e){setError(e.message)}},{disabled:busy}):null,h('p',{style:styles.small},'新备份保存到这里。已有备份保留在原位置；外部项目原件需要另外备份。')),
          preview?h('div',{style:styles.notice,'aria-label':'存储变更预览'},h('strong',null,'请核对后应用'),
            h('p',null,preview.migrate?'复制并切换个人管理数据':'个人管理数据目录保持不变'),
            preview.migrate?h(React.Fragment,null,h('b',null,'原数据目录'),h('p',{style:styles.path},preview.current_data_dir),h('b',null,'新数据目录'),h('p',{style:styles.path},preview.data_dir),h('p',null,`${preview.project_count ?? '—'} 个项目，${preview.record_count ?? '—'} 条管理记录。`)):null,
            h('b',null,'后续备份保存到'),h('p',{style:styles.path},preview.backup_dir),
            h('p',{style:styles.small},'迁移会保留数据库中的管理记录、导入留存和输出待办。原目录、历史备份及外部项目原件不会移动或删除。'),
            h('div',{style:styles.footer},button('重新编辑',()=>setPreview(null),{disabled:busy}),button(busy?'正在应用…':'确认并应用',apply,{primary:true,disabled:busy}))):h('div',{style:styles.footer},button('取消',onClose,{disabled:busy}),h('button',{type:'submit',disabled:busy||status.available===false,style:{font:'inherit',padding:'9px 16px',borderRadius:6,border:'1px solid #2563eb',background:'#2563eb',color:'#fff',cursor:busy?'wait':status.available===false?'default':'pointer',opacity:busy||status.available===false ? .55 : 1}},busy?'正在预览…':'预览变更')),
        ),
      ):null,
    ),
  ))
}
module.exports={StorageSettings,request}
