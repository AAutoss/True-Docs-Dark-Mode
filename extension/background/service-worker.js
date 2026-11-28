'use strict';
const DEF_ON=true,DEF_PRE='charcoal',PRESETS=new Set(['charcoal','slate','midnight']),CMD='toggle-dark-mode',DEDUPE_MS=120;
let lastAt=0,lastSrc='',cachedOn=null,lastBadge=null,queue=Promise.resolve();
const rt=chrome.runtime,st=chrome.storage.local,act=chrome.action,cmds=chrome.commands;

async function syncBadge(on){
  const v=Boolean(on);
  if(lastBadge===v)return;
  lastBadge=v;
  await act.setBadgeText({text:v?'':'OFF'});
  if(!v){
    await act.setBadgeBackgroundColor({color:'#474c57'});
    if(typeof act.setBadgeTextColor==='function')await act.setBadgeTextColor({color:'#e6e8ec'});
  }
}

function toggleDarkMode(src){
  const now=Date.now();
  if(src&&lastSrc&&src!==lastSrc&&now-lastAt<DEDUPE_MS){lastSrc='';return Promise.resolve(false);}
  lastAt=now;lastSrc=src||'';
  const run=queue.then(async()=>{
    if(cachedOn===null){const r=await st.get({enabled:DEF_ON});cachedOn=Boolean(r.enabled);}
    const next=!cachedOn;
    cachedOn=next;
    await st.set({enabled:next});
    await syncBadge(next);
    return true;
  });
  queue=run.catch(()=>{});
  return run;
}

rt.onInstalled.addListener(async()=>{
  const s=await st.get(['enabled','preset']),up={};
  if(typeof s.enabled!=='boolean')up.enabled=DEF_ON;
  if(typeof s.preset!=='string'||!PRESETS.has(s.preset))up.preset=DEF_PRE;
  if(Object.keys(up).length)await st.set(up);
  cachedOn=typeof s.enabled==='boolean'?s.enabled:DEF_ON;
  await syncBadge(cachedOn);
});

if(rt.onStartup)rt.onStartup.addListener(async()=>{
  const{enabled}=await st.get({enabled:DEF_ON});
  cachedOn=Boolean(enabled);
  await syncBadge(cachedOn);
});

if(cmds&&cmds.onCommand)cmds.onCommand.addListener(c=>{if(c===CMD)toggleDarkMode('command');});

if(rt.onMessage)rt.onMessage.addListener((msg,sender,send)=>{
  if(!sender||sender.id!==rt.id||!msg||typeof msg!=='object')return false;
  if(msg.type==='gddm:toggle-shortcut'){
    toggleDarkMode('keydown').then(toggled=>send({ok:true,toggled}),()=>send({ok:false}));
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
  if(area!=='local'||!ch.enabled)return;
  cachedOn=Boolean(ch.enabled.newValue);
  syncBadge(cachedOn);
});
