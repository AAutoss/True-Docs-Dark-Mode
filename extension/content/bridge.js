(function(){
'use strict';
const DEF_ON=true,DEF_PRE='charcoal',PRESETS=new Set(['charcoal','slate','midnight','oled']),MODES=new Set(['on','auto','off']);
const DEF_SC=Object.freeze({alt:true,shift:true,ctrl:false,meta:false,code:'KeyD',key:'d'});
let sc=DEF_SC,lastRef=0,cachedFrame=null,spMap=null,curMode='on',curOn=DEF_ON,curPre=DEF_PRE,curLp=false,curDi=false,sysMql=null,autoTimer=null,lastEff=null;
const handled=new WeakSet(),attached=new WeakSet();
const normPre=v=>(typeof v==='string'&&PRESETS.has(v)?v:DEF_PRE);
const normMode=(m,on)=>(typeof m==='string'&&MODES.has(m)?m:(on===false?'off':'on'));
function sysDark(){
try{if(typeof window!=='undefined'&&typeof window.matchMedia==='function')return Boolean(window.matchMedia('(prefers-color-scheme: dark)').matches);}catch(_e){}
return Boolean(sysMql&&sysMql.matches);
}
function stopAutoTimer(){if(autoTimer&&typeof clearInterval==='function'){clearInterval(autoTimer);autoTimer=null;}}
function syncAutoTimer(){
const need=curMode==='auto'&&(typeof document==='undefined'||document.visibilityState!=='hidden');
if(need&&!autoTimer&&typeof setInterval==='function'){autoTimer=setInterval(onSysChange,1000);}
else if(!need)stopAutoTimer();
}
function applyDom(mode,on,pre,syncAuto,lp,di){
curOn=Boolean(on);
curMode=normMode(mode,curOn);
curPre=normPre(pre);
if(lp!==undefined)curLp=Boolean(lp);
if(di!==undefined)curDi=Boolean(di);
const eff=curMode==='auto'?sysDark():(curMode==='on');
lastEff=eff;
const r=document.documentElement;
if(r){r.dataset.gddmEnabled=eff?'1':'0';r.dataset.gddmPreset=curPre;r.dataset.gddmLightPage=curLp?'1':'0';r.dataset.gddmDimImages=curDi?'1':'0';}
if(syncAuto&&curMode==='auto'&&eff!==curOn){curOn=eff;try{st.set({enabled:eff,mode:'auto'});}catch(_e){}}
syncAutoTimer();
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
function fallback(){
try{
st.get({enabled:DEF_ON,mode:''},it=>{
if(rt&&rt.lastError)return;
const eff=normMode(it&&it.mode,it&&it.enabled)==='auto'?sysDark():Boolean(it&&it.enabled);
const next=!eff;
st.set({enabled:next,mode:next?'on':'off'});
});
}catch(_e){}
}
function trigger(){
const eff=curMode==='auto'?sysDark():(curMode==='on');
if(rt&&typeof rt.sendMessage==='function'){try{rt.sendMessage({type:'gddm:toggle-shortcut',effectiveOn:eff},()=>{if(rt&&rt.lastError)fallback();});return;}catch(_e){}}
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
function onSysChange(){
if(curMode!=='auto')return;
const eff=sysDark();
if(eff!==lastEff||eff!==curOn)applyDom('auto',curOn,curPre,true);
}
if(typeof window!=='undefined'&&typeof window.matchMedia==='function'){
try{
sysMql=window.matchMedia('(prefers-color-scheme: dark)');
if(sysMql&&typeof sysMql.addEventListener==='function')sysMql.addEventListener('change',onSysChange);
else if(sysMql&&typeof sysMql.addListener==='function')sysMql.addListener(onSysChange);
}catch(_e){}
}
st.get({enabled:DEF_ON,preset:DEF_PRE,mode:'',lightPage:false,dimImages:false},it=>{
if(rt&&rt.lastError){applyDom('on',DEF_ON,DEF_PRE,false,false,false);return;}
applyDom(it.mode,Boolean(it.enabled),it.preset,true,Boolean(it.lightPage),Boolean(it.dimImages));
});
chrome.storage.onChanged.addListener((ch,area)=>{
if(area!=='local')return;
const nextOn=ch.enabled?Boolean(ch.enabled.newValue):curOn;
const nextPre=ch.preset?ch.preset.newValue:curPre;
const nextMode=ch.mode?ch.mode.newValue:(ch.enabled?(nextOn?'on':'off'):curMode);
const nextLp=ch.lightPage?Boolean(ch.lightPage.newValue):curLp;
const nextDi=ch.dimImages?Boolean(ch.dimImages.newValue):curDi;
if(ch.enabled||ch.mode||ch.preset||ch.lightPage||ch.dimImages)applyDom(nextMode,nextOn,nextPre,false,nextLp,nextDi);
});
if(typeof window!=='undefined'){
attach(window);
if(typeof window.addEventListener==='function'){
window.addEventListener('load',attachFrames,true);
window.addEventListener('blur',attachFrames,true);
window.addEventListener('focus',onSysChange,true);
window.addEventListener('pageshow',()=>{onSysChange();syncAutoTimer();},true);
window.addEventListener('pagehide',stopAutoTimer,true);
}
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
document.addEventListener('DOMContentLoaded',attachFrames,true);
document.addEventListener('focusin',attachFrames,true);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){refresh();onSysChange();}syncAutoTimer();});
}
attachFrames();
refresh();
})();
