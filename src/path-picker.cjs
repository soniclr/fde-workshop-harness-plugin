const React=require('react')
const {useEffect,useState,useRef}=React,h=React.createElement
function PathPicker({rpc,options,onDone}) {
  const dialog=useRef(null)
  const [path,setPath]=useState(options.path?.replace(/\/$/,'')||'/'),[listing,setListing]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  async function load(target) {
    setBusy(true);setError('')
    try {const result=await rpc.call('/fde-workshop','locations.list',{path:target,kind:options.kind||'directory',extensions:options.extensions||[]});if(!result?.ok)throw new Error(result?.error?.message||'位置读取失败');setListing(result.value);setPath(result.value.path)}catch(e){setError(e.message)}finally{setBusy(false)}
  }
  useEffect(()=>{dialog.current?.showModal();load(path);return()=>{if(dialog.current?.open)dialog.current.close()}},[])
  const button=(label,onClick,disabled=false)=>h('button',{type:'button',onClick,disabled,style:{font:'inherit',padding:'7px 12px',border:'1px solid #c4cbd8',borderRadius:5,background:'#fff',color:'#2f3e58',cursor:'pointer'}},label)
  return h('dialog',{ref:dialog,'aria-label':'选择本机位置',onCancel:event=>{event.preventDefault();onDone(null)},style:{position:'fixed',inset:0,zIndex:2000,border:0,margin:0,width:'100vw',height:'100vh',maxWidth:'none',maxHeight:'none',boxSizing:'border-box',background:'#172b4965',display:'grid',placeItems:'center',padding:24}},h('section',{'aria-label':'选择位置内容',style:{background:'#fff',color:'#263246',borderRadius:12,width:740,maxWidth:'100%',maxHeight:'88vh',overflow:'auto',padding:24,font:'14px/1.7 system-ui'}},
    h('h2',null,options.kind==='file'?'选择来源文件':'选择文件夹'),
    h('p',null,'只浏览当前明确选择的位置。不会递归扫描或读取文件正文。'),
    h('form',{onSubmit:e=>{e.preventDefault();load(path)},style:{display:'flex',gap:8}},h('input',{'aria-label':'当前目录',value:path,onChange:e=>setPath(e.target.value),style:{flex:1,minWidth:0,padding:8}}),h('button',{type:'submit',disabled:busy},'浏览')),
    error?h('p',{role:'alert',style:{color:'#a13e32'}},error):null,
    listing?h(React.Fragment,null,h('p',null,listing.path),button('上一级',()=>load(listing.parent),busy||listing.parent===listing.path),h('div',{style:{margin:'14px 0',maxHeight:'44vh',overflow:'auto'}},listing.entries.map(entry=>h('div',{key:entry.path,style:{display:'flex',justifyContent:'space-between',gap:10,padding:'8px 0',borderBottom:'1px solid #dfe3eb'}},h('span',null,(entry.type==='directory'?'文件夹 · ':'文件 · ')+entry.name),button(entry.type==='directory'?'打开':'选取',()=>entry.type==='directory'?load(entry.path):onDone(entry.path),busy)))),listing.truncated?h('p',null,'本目录条目较多，仅列出前一部分；可输入更具体的目录。'):null):null,
    h('footer',{style:{display:'flex',gap:10,justifyContent:'flex-end'}},button('取消',()=>onDone(null)),options.kind!=='file'?button('选择当前文件夹',()=>onDone(listing.path),busy||!listing):null)))
}
module.exports={PathPicker}
