(function(){
'use strict';
const DEF_ON=true,DEF_PRE='charcoal',PRESETS=new Set(['charcoal','slate','midnight']);
const DEF_SC=Object.freeze({alt:true,shift:true,ctrl:false,meta:false,code:'KeyD',key:'d'});
let sc=DEF_SC,lastRef=0,lastStAt=0,paintRaf=0,cachedFrame=null,spMap=null;
const handled=new WeakSet(),attached=new WeakSet();
const normPre=v=>(typeof v==='string'&&PRESETS.has(v)?v:DEF_PRE);
function flushPaint(r){
  if(!r)return;
  try{void r.offsetHeight;}catch(_e){}
  if(typeof requestAnimationFrame==='function'){
    if(paintRaf&&typeof cancelAnimationFrame==='function')try{cancelAnimationFrame(paintRaf);}catch(_e){}
    try{paintRaf=requestAnimationFrame(()=>{paintRaf=0;try{void r.offsetHeight;}catch(_e){}});}catch(_e){paintRaf=0;}
  }
}
function applyDom(on,pre){
  const r=document.documentElement;
  if(r){r.dataset.gddmEnabled=on?'1':'0';r.dataset.gddmPreset=normPre(pre);flushPaint(r);}
}
function getSp(){
  if(spMap)return spMap;
  spMap={};
  ('Space: |space|spacebar|\u2423~Comma:,|comma~Period:.|period~Slash:/|slash~Backslash:\\|backslash~'+
  "Semicolon:;|semicolon~Quote:'|quote~BracketLeft:[|bracketleft~BracketRight:]|bracketright~"+
  'Minus:-|minus~Equal:=|equal|equals~Backquote:`|backquote~Tab:tab~Enter:enter|return~'+
  'Escape:escape|esc~Backspace:backspace~Delete:delete|del~Insert:insert|ins~Home:home~End:end~'+
  'PageUp:pageup~PageDown:pagedown~ArrowUp:arrowup|up|\u2191~ArrowDown:arrowdown|down|\u2193~'+
  'ArrowLeft:arrowleft|left|\u2190~ArrowRight:arrowright|right|\u2192').split('~').forEach(function(row){
    const i=row.indexOf(':'),code=row.slice(0,i),al=row.slice(i+1).split('|'),v={code,key:al[0]};
    for(let j=0;j<al.length;j+=1)spMap[al[j]]=v;
  });
  return spMap;
}
function parseKey(t){
  const s=t?t.trim():'';
  if(!s)return null;
  const l=s.toLowerCase();
  if(/^[a-z]$/.test(l))return{code:'Key'+l.toUpperCase(),key:l};
  if(/^[0-9]$/.test(l))return{code:'Digit'+l,key:l};
  if(/^f([1-9]|1[0-9]|2[0-4])$/.test(l))return{code:l.toUpperCase(),key:l};
  return getSp()[l]||null;
}
function parseSc(raw){
  if(typeof raw!=='string'||!raw.trim())return DEF_SC;
  const s={alt:false,shift:false,ctrl:false,meta:false,code:'',key:''},t=raw.trim();
  const toks=t.includes('+')?t.split('+').map(p=>p.trim()).filter(Boolean)
    :Array.from(t.matchAll(/[\u2325\u21E7\u2303\u2318]|[^\s\u2325\u21E7\u2303\u2318]+/g),m=>m[0]);
  for(let i=0;i<toks.length;i+=1){
    const k=toks[i],l=k.toLowerCase();
    if(k==='\u2325'||l==='alt'||l==='option'||l==='opt')s.alt=true;
    else if(k==='\u21E7'||l==='shift')s.shift=true;
    else if(k==='\u2303'||l==='ctrl'||l==='control'||l==='macctrl')s.ctrl=true;
    else if(k==='\u2318'||l==='command'||l==='cmd'||l==='meta'||l==='super')s.meta=true;
    else{const pk=parseKey(k);if(!pk)return DEF_SC;s.code=pk.code;s.key=pk.key;}
  }
  return s.code&&(s.alt||s.shift||s.ctrl||s.meta||/^F\d+$/.test(s.code))?s:DEF_SC;
}
if(typeof chrome==='undefined'||!chrome.storage||!chrome.storage.local)return;
const rt=chrome.runtime,st=chrome.storage.local;
function fallback(){try{st.get({enabled:DEF_ON},it=>{if(!rt||!rt.lastError)st.set({enabled:!Boolean(it&&it.enabled)});});}catch(_e){}}
function trigger(){
  const r=document.documentElement;
  if(r&&Date.now()-lastStAt>=120){
    const cur=r.dataset.gddmEnabled;
    if(cur==='0'||cur==='1'){r.dataset.gddmEnabled=cur==='1'?'0':'1';flushPaint(r);}
  }
  if(rt&&typeof rt.sendMessage==='function'){
    try{
      rt.sendMessage({type:'gddm:toggle-shortcut'},res=>{
        if(rt&&rt.lastError){fallback();return;}
        if(res&&res.ok&&res.toggled===false){
          st.get({enabled:DEF_ON,preset:DEF_PRE},it=>{if(!rt||!rt.lastError)applyDom(Boolean(it&&it.enabled),it&&it.preset);});
        }
      });
      return;
    }catch(_e){}
  }
  fallback();
}
function refresh(){
  const now=Date.now();
  if(now-lastRef<200)return;
  lastRef=now;
  if(!rt||typeof rt.sendMessage!=='function')return;
  try{rt.sendMessage({type:'gddm:get-shortcut'},res=>{if((!rt||!rt.lastError)&&res&&typeof res.shortcut==='string')sc=parseSc(res.shortcut);});}catch(_e){}
}
function onKey(e){
  if(!e||handled.has(e)||e.repeat||e.isComposing||e.keyCode===229)return;
  if(Boolean(e.altKey)!==sc.alt||Boolean(e.shiftKey)!==sc.shift||Boolean(e.ctrlKey)!==sc.ctrl||Boolean(e.metaKey)!==sc.meta)return;
  const kl=typeof e.key==='string'?e.key.toLowerCase():'';
  if((!sc.code||e.code!==sc.code)&&(!sc.key||kl!==sc.key))return;
  handled.add(e);
  if(typeof e.preventDefault==='function')e.preventDefault();
  if(typeof e.stopPropagation==='function')e.stopPropagation();
  trigger();
}
function attach(tgt){
  if(!tgt||attached.has(tgt)||typeof tgt.addEventListener!=='function')return;
  try{tgt.addEventListener('keydown',onKey,true);attached.add(tgt);}catch(_e){}
}
function attachFrames(){
  if(cachedFrame&&cachedFrame.isConnected!==false&&attached.has(cachedFrame.contentWindow))return;
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return;
  try{
    const frames=document.querySelectorAll('iframe.docs-texteventtarget-iframe');
    for(let i=0;i<frames.length;i+=1){
      const f=frames[i];
      try{if(f.contentWindow){attach(f.contentWindow);cachedFrame=f;}if(f.contentDocument)attach(f.contentDocument);}catch(_e){}
    }
  }catch(_e){}
}
st.get({enabled:DEF_ON,preset:DEF_PRE},it=>{
  if(rt&&rt.lastError){applyDom(DEF_ON,DEF_PRE);return;}
  applyDom(Boolean(it.enabled),it.preset);
});
chrome.storage.onChanged.addListener((ch,area)=>{
  if(area!=='local')return;
  const r=document.documentElement;
  if(!r)return;
  let dirty=false;
  if(ch.enabled){lastStAt=Date.now();r.dataset.gddmEnabled=Boolean(ch.enabled.newValue)?'1':'0';dirty=true;}
  if(ch.preset){r.dataset.gddmPreset=normPre(ch.preset.newValue);dirty=true;}
  if(dirty)flushPaint(r);
});
if(typeof window!=='undefined'){
  attach(window);
  if(typeof window.addEventListener==='function'){
    window.addEventListener('load',attachFrames,true);
    window.addEventListener('blur',attachFrames,true);
  }
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('DOMContentLoaded',attachFrames,true);
  document.addEventListener('focusin',attachFrames,true);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
}
attachFrames();
refresh();
})();
