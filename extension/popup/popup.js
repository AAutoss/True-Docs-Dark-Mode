'use strict';
(function(){
const DEF_ON=true,DEF_PRE='charcoal',DEF_LANG='auto',PRESETS=new Set(['charcoal','slate','midnight','oled']),MODES=new Set(['on','auto','off']),LANGS=new Set(['auto','en','es','pt_BR','fr','de','ja','ko','zh_CN','zh_TW','th']),SC_URL='chrome://extensions/shortcuts';
const root=document.getElementById('popup-root'),sw=document.getElementById('toggle-switch'),lbl=document.getElementById('status-label'),scEl=document.getElementById('shortcut-btn')||document.querySelector('.shortcut'),lpBtn=document.getElementById('opt-light-page'),diBtn=document.getElementById('opt-dim-images'),langSel=document.getElementById('lang-select'),modeBtns=Array.from(document.querySelectorAll('.mode-btn[data-mode]')),btns=Array.from(document.querySelectorAll('.preset-card[data-preset]')),st=typeof chrome!=='undefined'&&chrome.storage&&chrome.storage.local,rt=typeof chrome!=='undefined'&&chrome.runtime,i18n=typeof chrome!=='undefined'&&chrome.i18n&&typeof chrome.i18n.getMessage==='function'?chrome.i18n:null;
const mql=typeof window!=='undefined'&&typeof window.matchMedia==='function'?window.matchMedia('(prefers-color-scheme: dark)'):null;
const sysDark=()=>{try{if(typeof window!=='undefined'&&typeof window.matchMedia==='function')return Boolean(window.matchMedia('(prefers-color-scheme: dark)').matches);}catch(_e){}return Boolean(mql&&mql.matches);};
const normPre=v=>(typeof v==='string'&&PRESETS.has(v)?v:DEF_PRE);
const normMode=(m,on)=>(typeof m==='string'&&MODES.has(m)?m:(on===false?'off':'on'));
const normLang=v=>(typeof v==='string'&&LANGS.has(v)?v:DEF_LANG);
let cur={enabled:DEF_ON,mode:'on',preset:DEF_PRE,lightPage:false,dimImages:false,lang:DEF_LANG},curSc='Alt+Shift+D',copyTimer=null,dict=null,langReq=0;
const cache=Object.create(null);
function t(k,fb){
if(dict&&dict[k]&&typeof dict[k].message==='string'&&dict[k].message)return dict[k].message;
if(i18n){const v=i18n.getMessage(k);if(v)return v;}
return fb;
}
function applyLocale(lang){
const code=normLang(lang);
if(code==='auto'){
const ui=i18n&&typeof i18n.getUILanguage==='function'?i18n.getUILanguage():'en';
if(ui)document.documentElement.lang=ui;
const dir=i18n?i18n.getMessage('@@bidi_dir'):'ltr';
if(dir==='rtl'||dir==='ltr')document.documentElement.dir=dir;
}else{
document.documentElement.lang=code.replace('_','-');
document.documentElement.dir='ltr';
}
document.title=t('extName',document.title);
for(const el of document.querySelectorAll('[data-i18n]')){const v=t(el.dataset.i18n,'');if(v)el.textContent=v;}
for(const el of document.querySelectorAll('[data-i18n-aria]')){const v=t(el.dataset.i18nAria,'');if(v)el.setAttribute('aria-label',v);}
for(const el of document.querySelectorAll('[data-i18n-title]')){const v=t(el.dataset.i18nTitle,'');if(v)el.title=v;}
lbl.textContent=cur.mode==='auto'?t('stAuto','AUTO'):(cur.enabled?t('stOn','ON'):t('stOff','OFF'));
}
function loadLocale(lang){
const code=normLang(lang),req=++langReq;
cur.lang=code;
if(langSel&&langSel.value!==code)langSel.value=code;
if(code==='auto'||!rt||typeof rt.getURL!=='function'){dict=null;applyLocale('auto');return;}
if(cache[code]){dict=cache[code];applyLocale(code);return;}
fetch(rt.getURL('_locales/'+code+'/messages.json')).then(r=>r.ok?r.json():null).then(j=>{
if(req!==langReq)return;
if(j&&typeof j==='object'){cache[code]=j;dict=j;applyLocale(code);}
},()=>{if(req===langReq){dict=null;applyLocale('auto');}});
}
function render(s){
const mode=normMode(s.mode,s.enabled),pre=normPre(s.preset),lang=s.lang!==undefined?normLang(s.lang):cur.lang;
const lp=Boolean(s.lightPage),di=Boolean(s.dimImages);
const effOn=mode==='auto'?sysDark():(mode==='on');
const langChanged=lang!==cur.lang;
cur={enabled:effOn,mode,preset:pre,lightPage:lp,dimImages:di,lang};
root.dataset.enabled=effOn?'true':'false';
root.dataset.mode=mode;
root.dataset.lightPage=lp?'true':'false';
sw.setAttribute('aria-checked',effOn?'true':'false');
lbl.textContent=mode==='auto'?t('stAuto','AUTO'):(effOn?t('stOn','ON'):t('stOff','OFF'));
for(const b of modeBtns)b.setAttribute('aria-checked',b.dataset.mode===mode?'true':'false');
for(const b of btns)b.setAttribute('aria-checked',b.dataset.preset===pre?'true':'false');
if(lpBtn)lpBtn.setAttribute('aria-checked',lp?'true':'false');
if(diBtn)diBtn.setAttribute('aria-checked',di?'true':'false');
if(langSel&&langSel.value!==lang)langSel.value=lang;
if(langChanged)loadLocale(lang);
}
function renderSc(sc){
if(!scEl||typeof sc!=='string'||!sc.trim())return;
curSc=sc.trim();
const parts=curSc.includes('+')?curSc.split('+').map(p=>p.trim()).filter(Boolean):Array.from(curSc.matchAll(/[\u2325\u21E7\u2303\u2318]|[^\s\u2325\u21E7\u2303\u2318]+/g),m=>m[0]);
if(!parts.length)return;
scEl.replaceChildren();
parts.forEach((p,i)=>{
if(i>0){const sp=document.createElement('span');sp.className='kbd-plus';sp.textContent='+';scEl.appendChild(sp);}
const k=document.createElement('kbd');k.textContent=p;scEl.appendChild(k);
});
}
function showCopied(){
if(!scEl)return;
if(copyTimer)clearTimeout(copyTimer);
const msg=document.createElement('span');
msg.className='shortcut-copied';
msg.textContent=t('scCopied','Copied URL!');
scEl.replaceChildren(msg);
copyTimer=setTimeout(()=>{copyTimer=null;renderSc(curSc);},1400);
}
function setMode(mode){
const m=normMode(mode,cur.enabled),enabled=m==='auto'?sysDark():(m==='on');
render({enabled,mode:m,preset:cur.preset,lightPage:cur.lightPage,dimImages:cur.dimImages,lang:cur.lang});
if(st)st.set({enabled,mode:m});
}
sw.addEventListener('click',()=>setMode(cur.enabled?'off':'on'));
for(const b of modeBtns)b.addEventListener('click',()=>setMode(b.dataset.mode));
for(const b of btns)b.addEventListener('click',()=>{const preset=normPre(b.dataset.preset);render({enabled:cur.enabled,mode:cur.mode,preset,lightPage:cur.lightPage,dimImages:cur.dimImages,lang:cur.lang});if(st)st.set({preset});});
if(lpBtn)lpBtn.addEventListener('click',()=>{const lightPage=!cur.lightPage;render({enabled:cur.enabled,mode:cur.mode,preset:cur.preset,lightPage,dimImages:cur.dimImages,lang:cur.lang});if(st)st.set({lightPage});});
if(diBtn)diBtn.addEventListener('click',()=>{const dimImages=!cur.dimImages;render({enabled:cur.enabled,mode:cur.mode,preset:cur.preset,lightPage:cur.lightPage,dimImages,lang:cur.lang});if(st)st.set({dimImages});});
if(langSel)langSel.addEventListener('change',()=>{const lang=normLang(langSel.value);loadLocale(lang);if(st)st.set({lang});});
function copyFallback(){
let ta=null,ok=false;
try{
ta=document.createElement('textarea');
ta.value=SC_URL;
ta.setAttribute('readonly','');
ta.style.position='fixed';
ta.style.opacity='0';
document.body.appendChild(ta);
ta.select();
ok=typeof document.execCommand==='function'&&document.execCommand('copy');
}catch(_e){}finally{if(ta&&ta.parentNode)ta.remove();}
if(ok)showCopied();
}
if(scEl)scEl.addEventListener('click',()=>{
if(typeof navigator!=='undefined'&&navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
try{Promise.resolve(navigator.clipboard.writeText(SC_URL)).then(showCopied,copyFallback);return;}catch(_e){}
}
copyFallback();
});
if(mql){
const onSys=()=>{if(cur.mode==='auto')render({enabled:sysDark(),mode:'auto',preset:cur.preset,lightPage:cur.lightPage,dimImages:cur.dimImages,lang:cur.lang});};
if(typeof mql.addEventListener==='function')mql.addEventListener('change',onSys);
else if(typeof mql.addListener==='function')mql.addListener(onSys);
}
applyLocale(DEF_LANG);
if(st){
st.get({enabled:DEF_ON,preset:DEF_PRE,mode:'',lightPage:false,dimImages:false,lang:DEF_LANG},it=>render({enabled:Boolean(it.enabled),mode:it.mode,preset:it.preset,lightPage:Boolean(it.lightPage),dimImages:Boolean(it.dimImages),lang:it.lang}));
if(chrome.storage.onChanged)chrome.storage.onChanged.addListener((ch,area)=>{
if(area!=='local')return;
const nextOn=ch.enabled?Boolean(ch.enabled.newValue):cur.enabled;
const nextMode=ch.mode?ch.mode.newValue:(ch.enabled?(nextOn?'on':'off'):cur.mode);
const nextPre=ch.preset?ch.preset.newValue:cur.preset;
const nextLp=ch.lightPage?Boolean(ch.lightPage.newValue):cur.lightPage;
const nextDi=ch.dimImages?Boolean(ch.dimImages.newValue):cur.dimImages;
const nextLang=ch.lang?ch.lang.newValue:cur.lang;
render({enabled:nextOn,mode:nextMode,preset:nextPre,lightPage:nextLp,dimImages:nextDi,lang:nextLang});
});
}else render(cur);
if(typeof chrome!=='undefined'&&chrome.commands&&typeof chrome.commands.getAll==='function'){
try{Promise.resolve(chrome.commands.getAll()).then(cmds=>{const c=Array.isArray(cmds)?cmds.find(e=>e&&e.name==='toggle-dark-mode'):null;if(c&&c.shortcut)renderSc(c.shortcut);},()=>{});}catch(_e){}
}
})();
