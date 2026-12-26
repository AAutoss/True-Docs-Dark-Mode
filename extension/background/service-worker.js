'use strict';
const DEF_ON=true,DEF_PRE='charcoal',PRESETS=new Set(['charcoal','slate','midnight','oled']),MODES=new Set(['on','auto','off']),CMD='toggle-dark-mode',DEDUPE_MS=120;
let lastAt=0,lastSrc='',cachedOn=null,cachedMode=null,lastBadge=null,queue=Promise.resolve();
const rt=chrome.runtime,st=chrome.storage.local,act=chrome.action,cmds=chrome.commands;
const normMode=(m,on)=>(typeof m==='string'&&MODES.has(m)?m:(on===false?'off':'on'));

async function syncBadge(mode,on){
  const m=normMode(mode,on),key=m==='auto'?'AUTO':(m==='on'?'':'OFF');
  if(lastBadge===key)return;
  lastBadge=key;
  await act.setBadgeText({text:key});
  if(key==='OFF'){
    await act.setBadgeBackgroundColor({color:'#474c57'});
    if(typeof act.setBadgeTextColor==='function')await act.setBadgeTextColor({color:'#e6e8ec'});
  }else if(key==='AUTO'){
    await act.setBadgeBackgroundColor({color:'#283b56'});
    if(typeof act.setBadgeTextColor==='function')await act.setBadgeTextColor({color:'#d3e3fd'});
  }
}

function toggleDarkMode(src,effOn){
  const now=Date.now();
  if(src&&lastSrc&&src!==lastSrc&&now-lastAt<DEDUPE_MS){lastSrc='';return Promise.resolve(false);}
  lastAt=now;lastSrc=src||'';
  const run=queue.then(async()=>{
    if(cachedOn===null||cachedMode===null){
      const r=await st.get({enabled:DEF_ON,mode:''});
      cachedOn=Boolean(r.enabled);
      cachedMode=normMode(r.mode,cachedOn);
    }
    const base=cachedMode==='auto'&&typeof effOn==='boolean'?effOn:cachedOn;
    const next=!base;
    cachedOn=next;
    cachedMode=next?'on':'off';
    await st.set({enabled:next,mode:cachedMode});
    await syncBadge(cachedMode,next);
    return true;
  });
  queue=run.catch(()=>{});
  return run;
}

rt.onInstalled.addListener(async()=>{
  const s=await st.get(['enabled','preset','mode']),up={};
  if(typeof s.enabled!=='boolean')up.enabled=DEF_ON;
  if(typeof s.preset!=='string'||!PRESETS.has(s.preset))up.preset=DEF_PRE;
  const effOn=typeof s.enabled==='boolean'?s.enabled:DEF_ON;
  const effMode=normMode(s.mode,effOn);
  if(typeof s.mode!=='string'||!MODES.has(s.mode))up.mode=effMode;
  if(Object.keys(up).length)await st.set(up);
  cachedOn=effOn;cachedMode=effMode;
  await syncBadge(cachedMode,cachedOn);
});

if(rt.onStartup)rt.onStartup.addListener(async()=>{
  const s=await st.get({enabled:DEF_ON,mode:''});
  cachedOn=Boolean(s.enabled);
  cachedMode=normMode(s.mode,cachedOn);
  await syncBadge(cachedMode,cachedOn);
});

if(cmds&&cmds.onCommand)cmds.onCommand.addListener(c=>{if(c===CMD)toggleDarkMode('command');});

if(rt.onMessage)rt.onMessage.addListener((msg,sender,send)=>{
  if(!sender||sender.id!==rt.id||!msg||typeof msg!=='object')return false;
  if(msg.type==='gddm:toggle-shortcut'){
    toggleDarkMode('keydown',typeof msg.effectiveOn==='boolean'?msg.effectiveOn:undefined).then(toggled=>send({ok:true,toggled}),()=>send({ok:false}));
    return true;
  }
  if(msg.type==='gddm:get-shortcut'){
    if(!cmds||typeof cmds.getAll!=='function'){send({shortcut:''});return false;}
    Promise.resolve(cmds.getAll()).then(
      list=>{const c=Array.isArray(list)?list.find(e=>e&&e.name===CMD):null;send({shortcut:c&&c.shortcut?c.shortcut:''});},
      ()=>send({shortcut:''})
    );
    return true;
  }
  return false;
});

chrome.storage.onChanged.addListener((ch,area)=>{
  if(area!=='local'||(!ch.enabled&&!ch.mode))return;
  if(ch.enabled)cachedOn=Boolean(ch.enabled.newValue);
  if(ch.mode){
    cachedMode=normMode(ch.mode.newValue,cachedOn);
    if(cachedMode==='on')cachedOn=true;
    else if(cachedMode==='off')cachedOn=false;
  }else if(cachedMode===null||cachedMode!=='auto')cachedMode=cachedOn?'on':'off';
  syncBadge(cachedMode,cachedOn);
});
