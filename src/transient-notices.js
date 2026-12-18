// Ordinary acknowledgements are temporary; an older success never dismisses a new error.
const tnNotify=notify;
let tnTimer=null,tnGeneration=0,tnDisposed=false;
function tnCancel(){
 tnGeneration++;
 if(tnTimer!==null){window.clearTimeout(tnTimer);tnTimer=null;}
}
notify=function(message,error=false){
 tnCancel();
 if(tnDisposed)return;
 const result=tnNotify(message,error);
 if(error)return result;
 const node=document.getElementById('toast'),generation=tnGeneration;
 if(!node||!node.textContent)return result;
 const shown=node.textContent;
 tnTimer=window.setTimeout(()=>{
  if(tnDisposed||generation!==tnGeneration)return;
  tnTimer=null;
  if(document.getElementById('toast')!==node||!node.isConnected||node.classList.contains('error')||node.textContent!==shown)return;
  node.textContent='';
 },/^已切换/.test(String(message))?2000:3500);
 return result;
};
document.addEventListener('fde-dispose',()=>{tnDisposed=true;tnCancel();});
