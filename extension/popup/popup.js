'use strict';
(function(){
const DEF_ON=true,DEF_PRE='charcoal',PRESETS=new Set(['charcoal','slate','midnight','oled']),MODES=new Set(['on','auto','off']);
const root=document.getElementById('popup-root'),sw=document.getElementById('toggle-switch'),lbl=document.getElementById('status-label'),scEl=document.querySelector('.shortcut'),modeBtns=Array.from(document.querySelectorAll('.mode-btn[data-mode]')),btns=Array.from(document.querySelectorAll('.preset-card[data-preset]')),st=typeof chrome!=='undefined'&&chrome.storage&&chrome.storage.local;
const mql=typeof window!=='undefined'&&typeof window.matchMedia==='function'?window.matchMedia('(prefers-color-scheme: dark)'):null;
const sysDark=()=>Boolean(mql&&mql.matches);
const normPre=v=>(typeof v==='string'&&PRESETS.has(v)?v:DEF_PRE);
const normMode=(m,on)=>(typeof m==='string'&&MODES.has(m)?m:(on===false?'off':'on'));
let cur={enabled:DEF_ON,mode:'on',preset:DEF_PRE};

function render(s){
  const mode=normMode(s.mode,s.enabled),pre=normPre(s.preset);
  const effOn=mode==='auto'?sysDark():(mode==='on');
  cur={enabled:effOn,mode,preset:pre};
  root.dataset.enabled=effOn?'true':'false';
  root.dataset.mode=mode;
  sw.setAttribute('aria-checked',effOn?'true':'false');
  lbl.textContent=mode==='auto'?'AUTO':(effOn?'ON':'OFF');
  for(const b of modeBtns)b.setAttribute('aria-checked',b.dataset.mode===mode?'true':'false');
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

function setMode(mode){
  const m=normMode(mode,cur.enabled),enabled=m==='auto'?sysDark():(m==='on');
  render({enabled,mode:m,preset:cur.preset});
  if(st)st.set({enabled,mode:m});
}

sw.addEventListener('click',()=>setMode(cur.enabled?'off':'on'));
for(const b of modeBtns)b.addEventListener('click',()=>setMode(b.dataset.mode));
for(const b of btns)b.addEventListener('click',()=>{const preset=normPre(b.dataset.preset);render({enabled:cur.enabled,mode:cur.mode,preset});if(st)st.set({preset});});

if(mql){
  const onSys=()=>{if(cur.mode==='auto')render({enabled:sysDark(),mode:'auto',preset:cur.preset});};
  if(typeof mql.addEventListener==='function')mql.addEventListener('change',onSys);
  else if(typeof mql.addListener==='function')mql.addListener(onSys);
}

if(st){
  st.get({enabled:DEF_ON,preset:DEF_PRE,mode:''},it=>render({enabled:Boolean(it.enabled),mode:it.mode,preset:it.preset}));
  if(chrome.storage.onChanged)chrome.storage.onChanged.addListener((ch,area)=>{
    if(area!=='local')return;
    const nextOn=ch.enabled?Boolean(ch.enabled.newValue):cur.enabled;
    const nextMode=ch.mode?ch.mode.newValue:(ch.enabled?(nextOn?'on':'off'):cur.mode);
    const nextPre=ch.preset?ch.preset.newValue:cur.preset;
    render({enabled:nextOn,mode:nextMode,preset:nextPre});
  });
}else render(cur);

if(typeof chrome!=='undefined'&&chrome.commands&&typeof chrome.commands.getAll==='function'){
  try{Promise.resolve(chrome.commands.getAll()).then(cmds=>{const c=Array.isArray(cmds)?cmds.find(e=>e&&e.name==='toggle-dark-mode'):null;if(c&&c.shortcut)renderSc(c.shortcut);},()=>{});}catch(_e){}
}
})();
