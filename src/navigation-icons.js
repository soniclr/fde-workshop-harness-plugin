// Keep new navigation entries aligned with the original line icons.
const niOriginalRender=render;
const niPaths={
 inbox:'M4 4h16v12h-5l-2 3h-2l-2-3H4Z M7 8h10M7 11h7',
 matters:'M8 5h12M8 12h12M8 19h12M3 5h.01M3 12h.01M3 19h.01',
 files:'M3 7V4h6l2 3h10v13H3Z M3 10h18',
 professional:'M8 7V4h8v3M3 7h18v13H3Z M3 12h18M10 11v3h4v-3',
 commercial:'M5 3h14v18l-3-2-4 2-4-2-3 2Z M8 7h8M8 11h8M8 15h4',
 home:'M3 4h7v7H3ZM14 4h7v7h-7ZM3 15h7v6H3ZM14 15h7v6h-7Z',
 activity:'M12 7v5l3 2M4 7V3M4 7h4M4 7a9 9 0 1 1-1 8',
 daily:'M4 4h16v16H4Z M8 8h8M8 12h8M8 16h5',
};
function niDecorate(){
 for(const button of document.querySelectorAll('.sidebar .nav button,.sidebar .dw-nav button[data-dw-view]')){
  const existing=button.querySelector('svg');if(existing){existing.setAttribute('aria-hidden','true');existing.setAttribute('focusable','false');continue;}
  const key=button.dataset.view||button.dataset.mwNav||button.dataset.mwView||button.dataset.prView||button.dataset.cmView||button.dataset.dwView;
  const path=niPaths[key]||niPaths.daily,label=button.textContent.trim();
  if(!label)continue;
  const icon=document.createElement('span');icon.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+path+'"/></svg>';
  const text=document.createElement('span');text.textContent=label;
  button.replaceChildren(icon.firstElementChild,text);
 }
}
render=function(){niOriginalRender();niDecorate();};
