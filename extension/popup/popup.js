'use strict';
(function(){
const DEF_ON=true,DEF_PRE='charcoal',PRESETS=new Set(['charcoal','slate','midnight']);
const root=document.getElementById('popup-root'),sw=document.getElementById('toggle-switch'),lbl=document.getElementById('status-label'),scEl=document.querySelector('.shortcut'),btns=Array.from(document.querySelectorAll('.preset-card[data-preset]')),st=typeof chrome!=='undefined'&&chrome.storage&&chrome.storage.local;
let cur={enabled:DEF_ON,preset:DEF_PRE};
const norm=v=>(typeof v==='string'&&PRESETS.has(v)?v:DEF_PRE);
function render(s){
  const on=Boolean(s.enabled),pre=norm(s.preset);
  cur={enabled:on,preset:pre};
  root.dataset.enabled=on?'true':'false';
  sw.setAttribute('aria-checked',on?'true':'false');
  lbl.textContent=on?'ON':'OFF';
  for(const b of btns)b.setAttribute('aria-checked',b.dataset.preset===pre?'true':'false');
}
function renderSc(sc){
  if(!scEl||typeof sc!=='string'||!sc.trim())return;
  const t=sc.trim(),parts=t.includes('+')?t.split('+').map(p=>p.trim()).filter(Boolean):Array.from(t.matchAll(/[\u2325\u21E7\u2303\u2318]|[^\s\u2325\u21E7\u2303\u2318]+/g),m=>m[0]);
  if(!parts.length)return;
  scEl.replaceChildren();
  parts.forEach((p,i)=>{
    if(i>0){const sp=document.createElement('span');sp.className='kbd-plus';sp.textContent='+';scEl.appendChild(sp);}
    const k=document.createElement('kbd');k.textContent=p;scEl.appendChild(k);
  });
}
sw.addEventListener('click',()=>{const enabled=!cur.enabled;render({enabled,preset:cur.preset});if(st)st.set({enabled});});
for(const b of btns)b.addEventListener('click',()=>{const preset=norm(b.dataset.preset);render({enabled:cur.enabled,preset});if(st)st.set({preset});});
if(st){
  st.get({enabled:DEF_ON,preset:DEF_PRE},it=>render({enabled:Boolean(it.enabled),preset:norm(it.preset)}));
  if(chrome.storage.onChanged)chrome.storage.onChanged.addListener((ch,area)=>{if(area==='local')render({enabled:ch.enabled?Boolean(ch.enabled.newValue):cur.enabled,preset:ch.preset?norm(ch.preset.newValue):cur.preset});});
}else render(cur);
if(typeof chrome!=='undefined'&&chrome.commands&&typeof chrome.commands.getAll==='function'){
  try{Promise.resolve(chrome.commands.getAll()).then(cmds=>{const c=Array.isArray(cmds)?cmds.find(e=>e&&e.name==='toggle-dark-mode'):null;if(c&&c.shortcut)renderSc(c.shortcut);},()=>{});}catch(_e){}
}
})();
