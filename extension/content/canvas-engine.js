(function(){
'use strict';
const CE_SYM=Symbol.for('gddm.colorEngine.v1'),V_EN=new Set(['0','1']),V_PR=new Set(['charcoal','slate','midnight','oled']);
const MAX_T=48,MAX_SR=32,MAX_OP=4000;
const EX_SEL='.docs-material-hsv-color-picker,.docs-color-picker,.kix-embeddedobject';
const KIX_SEL='.kix-appview-editor,.kix-rotatingtilemanager,.kix-pageless-content';
const SH_SEL='.navigation-widget,.left-sidebar-container,.docs-material';
const S_BASE=['globalAlpha','globalCompositeOperation','filter','shadowBlur'],S_SH=['shadowColor','shadowOffsetX','shadowOffsetY'];
const S_TXT=['font','textAlign','textBaseline','direction','letterSpacing','wordSpacing'],S_STR=['lineWidth','lineCap','lineJoin','miterLimit','lineDashOffset'];
const ALL_ST=[].concat(S_BASE,S_SH,S_TXT,S_STR,['imageSmoothingEnabled']);
const S_MD=[S_BASE,S_BASE.concat(S_TXT),S_BASE.concat(S_STR),S_BASE.concat(S_TXT,S_STR),S_BASE.concat(['imageSmoothingEnabled'])];
const RST_ST={globalAlpha:1,globalCompositeOperation:'source-over',shadowBlur:0,shadowOffsetX:0,shadowOffsetY:0,shadowColor:'rgba(0, 0, 0, 0)',filter:'none',imageSmoothingEnabled:true,lineDash:[]};
const SIMPLE=['scale','rotate','translate','transform','setTransform','resetTransform'];
const WM=WeakMap,WS=WeakSet,F=x=>typeof x==='function';
function expB(s,x,y){
if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y))return;
if(!s.pb)s.pb=[x,y,x,y];
else{if(x<s.pb[0])s.pb[0]=x;if(y<s.pb[1])s.pb[1]=y;if(x>s.pb[2])s.pb[2]=x;if(y>s.pb[3])s.pb[3]=y;}
}
const PU={
moveTo:(s,a)=>{expB(s,a[0],a[1]);s.cx=s.sx=a[0];s.cy=s.sy=a[1];},
lineTo:(s,a)=>{expB(s,a[0],a[1]);s.cx=a[0];s.cy=a[1];},
rect:(s,a)=>{expB(s,a[0],a[1]);expB(s,a[0]+a[2],a[1]+a[3]);},
roundRect:(s,a)=>{expB(s,a[0],a[1]);expB(s,a[0]+a[2],a[1]+a[3]);},
arc:(s,a)=>{const r=Math.abs(a[2]);expB(s,a[0]-r,a[1]-r);expB(s,a[0]+r,a[1]+r);},
arcTo:(s,a)=>{expB(s,a[0],a[1]);expB(s,a[2],a[3]);s.cx=a[2];s.cy=a[3];},
ellipse:(s,a)=>{const r=Math.max(Math.abs(a[2]),Math.abs(a[3]));expB(s,a[0]-r,a[1]-r);expB(s,a[0]+r,a[1]+r);},
bezierCurveTo:(s,a)=>{expB(s,a[0],a[1]);expB(s,a[2],a[3]);expB(s,a[4],a[5]);s.cx=a[4];s.cy=a[5];},
quadraticCurveTo:(s,a)=>{expB(s,a[0],a[1]);expB(s,a[2],a[3]);s.cx=a[2];s.cy=a[3];}
};
const pProtos=new WM(),pCanv=new WM(),pElems=new WM(),pP2D=new WS(),p2dBox=new WM(),active=new WM();
function installCanvasEngine(env){
const win=env&&env.window!==undefined?env.window:typeof window!=='undefined'?window:globalThis;
const doc=env&&env.document!==undefined?env.document:typeof document!=='undefined'?document:null;
const ce=env&&env.colorEngine!==undefined?env.colorEngine:null;
if(!ce||!F(ce.transformColor))return null;
const gc=(k,g)=>(env&&env[k])||(win&&win[k])||g;
const Ctx2D=gc('CanvasRenderingContext2D',typeof CanvasRenderingContext2D!=='undefined'?CanvasRenderingContext2D:null);
if(Ctx2D&&active.has(Ctx2D.prototype))return active.get(Ctx2D.prototype);
const Off2D=gc('OffscreenCanvasRenderingContext2D',typeof OffscreenCanvasRenderingContext2D!=='undefined'?OffscreenCanvasRenderingContext2D:null);
const HCvs=gc('HTMLCanvasElement',typeof HTMLCanvasElement!=='undefined'?HTMLCanvasElement:null);
const OCvs=gc('OffscreenCanvas',typeof OffscreenCanvas!=='undefined'?OffscreenCanvas:null);
const IBmp=gc('ImageBitmap',typeof ImageBitmap!=='undefined'?ImageBitmap:null);
const MO=gc('MutationObserver',typeof MutationObserver!=='undefined'?MutationObserver:null);
const El=gc('Element',typeof Element!=='undefined'?Element:null);
const CSSSh=gc('CSSStyleSheet',typeof CSSStyleSheet!=='undefined'?CSSStyleSheet:null);
const P2D=gc('Path2D',typeof Path2D!=='undefined'?Path2D:null);
const origGC=HCvs&&HCvs.prototype&&F(HCvs.prototype.getContext)?HCvs.prototype.getContext:null;
let curEn=false,curPre='charcoal',curLp=false,curDi=false,isPr=false,isRep=false;
const ctxSt=new WM(),tLogs=new WM(),kixC=new WM(),cGen=new WM(),tiles=new Set(),okCtx=new WS(),badCtx=new WS();
function mkRef(o){
const C=(win&&F(win.WeakRef)&&win.WeakRef)||(typeof WeakRef==='function'?WeakRef:null);
return C&&o&&(typeof o==='object'||F(o))?new C(o):{deref:()=>o};
}
function syncDom(){
const r=doc&&doc.documentElement;
if(!r){curEn=curLp=curDi=false;curPre='charcoal';return;}
const ga=(a,k)=>(F(r.getAttribute)?r.getAttribute(a):r.dataset&&r.dataset[k]);
const en=ga('data-gddm-enabled','gddmEnabled'),pr=ga('data-gddm-preset','gddmPreset');
curEn=V_EN.has(en)&&en==='1';
curPre=V_PR.has(pr)?pr:'charcoal';
curLp=ga('data-gddm-light-page','gddmLightPage')==='1';
curDi=ga('data-gddm-dim-images','gddmDimImages')==='1';
}
const isDarkActive=()=>curEn&&!isPr,isCvsDark=()=>curEn&&!isPr&&!curLp,isDimImg=()=>curEn&&!isPr&&!curLp&&curDi;
function isKixCanvas(c){
if(!c)return false;
const hit=kixC.get(c);
if(hit!==undefined)return hit;
try{
if(F(c.closest)&&c.closest(EX_SEL)){if(c.isConnected)kixC.set(c,false);return false;}
if(c.classList&&F(c.classList.contains)&&c.classList.contains('kix-canvas-tile-content')){kixC.set(c,true);return true;}
const cn=Boolean(c.isConnected),res=cn&&F(c.closest)&&Boolean(c.closest(KIX_SEL));
if(cn)kixC.set(c,res);
return res;
}catch(_){return false;}
}
const isVol=s=>Boolean(s&&((HCvs&&s instanceof HCvs)||(OCvs&&s instanceof OCvs)||(typeof s.tagName==='string'&&s.tagName.toUpperCase()==='CANVAS')));
function pruneT(){
for(const ref of tiles){
const c=ref.deref();
if(!c){tiles.delete(ref);continue;}
const t=tLogs.get(c);
if(t&&c.isConnected)t.wasConnected=true;
if(t&&t.wasConnected&&!c.isConnected)tiles.delete(ref);
}
while(tiles.size>MAX_T)tiles.delete(tiles.values().next().value);
}
function getLog(c){
let t=tLogs.get(c);
if(!t){t={ops:[],overflow:false,hasVolatileSource:false,wasConnected:Boolean(c.isConnected),initialMatrix:null,ref:mkRef(c),ctxRef:null};tLogs.set(c,t);}
else if(c.isConnected)t.wasConnected=true;
if(!tiles.has(t.ref)){tiles.add(t.ref);if(tiles.size>MAX_T)pruneT();}
return t;
}
function findH(ctx){
if(!ctx||typeof ctx!=='object')return null;
try{let p=Object.getPrototypeOf(ctx);while(p){const h=pProtos.get(p);if(h)return h;p=Object.getPrototypeOf(p);}}catch(_){}
return null;
}
function okRCtx(ctx,h){
if(!ctx||!h)return false;
if(okCtx.has(ctx))return true;
if(badCtx.has(ctx))return false;
try{if(h.o.save&&h.o.restore){h.o.save.call(ctx);h.o.restore.call(ctx);}okCtx.add(ctx);return true;}
catch(_){badCtx.add(ctx);return false;}
}
function capMat(ctx,st){
const c=ctx&&ctx.canvas,g=c?cGen.get(c)||0:0;
if(st&&!st.md&&st.lm&&st.cg===g)return st.lm;
if(!ctx||!F(ctx.getTransform))return null;
try{
const m=ctx.getTransform(),a=m?[m.a||0,m.b||0,m.c||0,m.d||0,m.e||0,m.f||0]:null;
if(st){st.lm=a;st.md=false;st.cg=g;}
return a;
}catch(_){return null;}
}
function clrLog(c,ctx,st){
const t=tLogs.get(c);
if(t){t.ops.length=0;t.overflow=false;t.hasVolatileSource=false;t.initialMatrix=ctx?capMat(ctx,st):null;}
}
function cssSc(ctx,st){
const m=capMat(ctx,st),d=win&&typeof win.devicePixelRatio==='number'&&win.devicePixelRatio>0?win.devicePixelRatio:1;
return m?{sx:(Math.hypot(m[0],m[1])||1)/d,sy:(Math.hypot(m[2],m[3])||1)/d,m}:{sx:1/d,sy:1/d,m:null};
}
function rCov(ctx,st,c,x,y,w,h){
if(!c||!c.width||!c.height)return 0;
const cw=c.width,ch=c.height,ar=cw*ch;
if(ar<=0)return 0;
const m=capMat(ctx,st);let x0,y0,x9,y9;
if(m){
const a=m[0],b=m[1],k=m[2],d=m[3],e=m[4],f=m[5];
const x1=a*x+k*y+e,y1=b*x+d*y+f,x2=x1+a*w,y2=y1+b*w,x3=x1+k*h,y3=y1+d*h,x4=x2+k*h,y4=y2+d*h;
x0=Math.min(x1,x2,x3,x4);x9=Math.max(x1,x2,x3,x4);y0=Math.min(y1,y2,y3,y4);y9=Math.max(y1,y2,y3,y4);
}else{x0=Math.min(x,x+w);x9=Math.max(x,x+w);y0=Math.min(y,y+h);y9=Math.max(y,y+h);}
const cx1=Math.max(0,x0),cy1=Math.max(0,y0),cx2=Math.min(cw,x9),cy2=Math.min(ch,y9);
return cx2<=cx1||cy2<=cy1?0:((cx2-cx1)*(cy2-cy1))/ar;
}
function isDk(raw){if(typeof raw!=='string')return false;const p=ce.parseColor(raw);return Boolean(p&&p.a!==0&&ce.relativeLuminance(p)<0.22);}
function clsD(ctx,st,w,h,raw,mg){
const{sx,sy}=cssSc(ctx,st),cw=Math.abs(w)*sx,ch=Math.abs(h)*sy;
if(Math.min(cw,ch)<=4.5)return'thin-rule';
return Math.max(cw,ch)<=mg&&isDk(raw)?'glyph-shape':'surface';
}
function clsP(ctx,st,raw,pa){
let b=null;
if(pa&&typeof pa==='object'){b=p2dBox.get(pa)||null;if(!b)return isDk(raw)?'glyph-shape':'surface';}
else b=st.pb;
return b?clsD(ctx,st,b[2]-b[0],b[3]-b[1],raw,28):'surface';
}
function isOpq(ctx,raw){
if((typeof ctx.globalAlpha==='number'&&ctx.globalAlpha<0.999)||(ctx.globalCompositeOperation&&ctx.globalCompositeOperation!=='source-over')||typeof raw!=='string')return false;
const p=ce.parseColor(raw);return Boolean(p&&p.a>=0.999);
}
function cpP(ctx,ks,out){for(let i=0;i<ks.length;i++){const k=ks[i],v=ctx[k];if(v!==undefined)out[k]=v;}}
function getDash(ctx,st){
if(st&&st.ds!==undefined)return st.ds;
let d=null;
if(F(ctx.getLineDash)){try{const r=ctx.getLineDash();if(Array.isArray(r)&&r.length>0)d=r;}catch(_){}}
if(st)st.ds=d;
return d;
}
function eqD(a,b){
if(a===b)return true;
if(!a||!b||a.length!==b.length)return false;
for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;
return true;
}
function snapS(ctx,st,md){
const ks=S_MD[md],ls=st&&st.lmd===md?st.ls:null,hd=md===2||md===3,d=hd?getDash(ctx,st):null;
if(ls){
let eq=true;
for(let i=0;i<ks.length;i++){const k=ks[i];if(ctx[k]!==ls[k]){eq=false;break;}}
if(eq){
if(ls.shadowBlur){for(let i=0;i<S_SH.length;i++){const k=S_SH[i];if(ctx[k]!==ls[k]){eq=false;break;}}}
else if(ls.shadowColor!==undefined)eq=false;
}
if(eq&&hd&&!eqD(d,ls.lineDash||null))eq=false;
if(eq)return ls;
}
const sn={};
cpP(ctx,ks,sn);
if(sn.shadowBlur)cpP(ctx,S_SH,sn);
if(d)sn.lineDash=d;
if(st){st.ls=sn;st.lmd=md;}
return sn;
}
function appS(ctx,sn,oLD){
if(!sn)return;
for(let i=0;i<ALL_ST.length;i++){const k=ALL_ST[i];if(sn[k]!==undefined&&ctx[k]!==sn[k]){try{ctx[k]=sn[k];}catch(_){}}}
if(sn.lineDash&&oLD){try{oLD.call(ctx,sn.lineDash);}catch(_){}}
}
function pushOp(t,ctx,st,op){
if(ctx&&(!t.ctxRef||!t.ctxRef.deref())){const h=findH(ctx);if(h&&okRCtx(ctx,h))t.ctxRef=mkRef(ctx);}
if(t.overflow)return;
if(t.ops.length===0&&t.initialMatrix===null)t.initialMatrix=capMat(ctx,st);
if(t.ops.length>=MAX_OP){t.overflow=true;t.ops.length=0;return;}
t.ops.push(op);
}
const rt0={ce,ctxSt,cGen,isCvsDark,isDimImg,gp:()=>curPre,isKix:isKixCanvas,pushOp,clrLog,getLog,isRep:()=>isRep,isOpq,cssSc,capMat,rCov,clsD,clsP,isVol,mkRef,snapS};
function patchP(proto){
if(!proto)return null;
if(pProtos.has(proto)){const ex=pProtos.get(proto);ex.sr(rt0);return ex;}
let rt=rt0;
const mkA=p=>{const d=Object.getOwnPropertyDescriptor(proto,p),fb=new WM();return{g:d&&d.get?d.get:function(){return fb.has(this)?fb.get(this):'#000000';},s:d&&d.set?d.set:function(v){fb.set(this,v);}};};
const fA=mkA('fillStyle'),sA=mkA('strokeStyle');
function gs(ctx){
let s=rt.ctxSt.get(ctx);
const c=ctx&&ctx.canvas,g=c?rt.cGen.get(c)||0:0;
if(!s){
let f='#000000',k='#000000';
try{f=fA.g.call(ctx)||'#000000';}catch(_){}
try{k=sA.g.call(ctx)||'#000000';}catch(_){}
s={fillStyle:f,strokeStyle:k,nf:f,ns:k,sk:[],pb:null,cx:0,cy:0,sx:0,sy:0,hc:false,md:true,lm:null,cg:-1,rg:g,ls:null,lmd:-1,ds:undefined};
rt.ctxSt.set(ctx,s);
}else if(s.rg!==g){
s.fillStyle=s.strokeStyle=s.nf=s.ns='#000000';s.sk.length=0;s.pb=null;s.cx=s.cy=s.sx=s.sy=0;s.hc=false;s.md=true;s.lm=null;s.cg=-1;s.rg=g;s.ls=null;s.lmd=-1;s.ds=null;
}
return s;
}
function wrS(p,ac,nk){
Object.defineProperty(proto,p,{configurable:true,enumerable:true,get:function(){return gs(this)[p];},set:function(v){
const st=gs(this);
if(typeof v==='string'){
if(v===st[p]){if(st[nk]!==v&&(!rt.isCvsDark()||!rt.isKix(this.canvas))){ac.s.call(this,v);st[nk]=v;}return;}
if(rt.ce.parseColor(v)!==null){
st[p]=v;
if(!rt.isCvsDark()||!rt.isKix(this.canvas)){ac.s.call(this,v);st[nk]=v;}
return;
}
ac.s.call(this,v);st[nk]=undefined;
try{if(v.trim().toLowerCase()===String(ac.g.call(this)).toLowerCase()){st[p]=v;st[nk]=v;}}catch(_){}
}else if(v&&typeof v==='object'){ac.s.call(this,v);st[p]=v;st[nk]=v;}
}});
}
wrS('fillStyle',fA,'nf');wrS('strokeStyle',sA,'ns');
const o={};
const ms=['save','restore','reset','setLineDash','beginPath','closePath','clip','clearRect','fillRect','strokeRect','fillText','strokeText','fill','stroke','drawImage','putImageData'].concat(SIMPLE,Object.keys(PU));
for(let i=0;i<ms.length;i++)if(F(proto[ms[i]]))o[ms[i]]=proto[ms[i]];
function withT(ctx,st,kix,isS,raw,role,fn){
const tgt=kix&&rt.isCvsDark()&&typeof raw==='string'?rt.ce.transformColor(raw,role,rt.gp()):raw;
const nk=isS?'ns':'nf';
if(st[nk]!==tgt){(isS?sA.s:fA.s).call(ctx,tgt);st[nk]=tgt;}
return fn();
}
function runD(ctx,st,kix,nm,isS,md,role,raw,args){
if(kix&&!rt.isRep()){const t=rt.getLog(ctx.canvas);if(!t.overflow)rt.pushOp(t,ctx,st,{type:'draw',name:nm,isStroke:isS,role,rawStyle:raw,matrix:rt.capMat(ctx,st),snap:rt.snapS(ctx,st,md),args});}
return withT(ctx,st,kix,isS,raw,role,()=>o[nm].apply(ctx,args));
}
if(o.save)proto.save=function(){const st=gs(this);st.sk.push({f:st.fillStyle,s:st.strokeStyle,c:st.hc,d:st.ds,nf:st.nf,ns:st.ns});st.md=true;if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,st,{type:'call',name:'save',args:[]});return o.save.call(this);};
if(o.restore)proto.restore=function(){const st=gs(this);if(st.sk.length>0){const v=st.sk.pop();st.fillStyle=v.f;st.strokeStyle=v.s;st.hc=v.c;st.ds=v.d;st.nf=v.nf;st.ns=v.ns;}else{st.nf=st.ns=st.ds=undefined;}const r=o.restore.call(this);st.md=true;if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,st,{type:'call',name:'restore',args:[],afterMatrix:rt.capMat(this,st)});return r;};
if(o.reset)proto.reset=function(){const s=gs(this);s.fillStyle=s.strokeStyle=s.nf=s.ns='#000000';s.sk.length=0;s.pb=null;s.cx=s.cy=s.sx=s.sy=0;s.hc=false;s.md=true;s.ls=null;s.lmd=-1;s.ds=null;if(!rt.isRep()&&rt.isKix(this.canvas))rt.clrLog(this.canvas,null,s);return o.reset.call(this);};
for(const nm of SIMPLE){const fn=o[nm];if(fn)proto[nm]=function(...a){const st=gs(this);st.md=true;if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,st,{type:'call',name:nm,args:a});return fn.apply(this,a);};}
if(o.setLineDash)proto.setLineDash=function(seg){const st=gs(this),cp=Array.isArray(seg)?seg.slice():seg;let ok=Array.isArray(cp);if(ok)for(let i=0;i<cp.length;i++)if(typeof cp[i]!=='number'||!Number.isFinite(cp[i])||cp[i]<0){ok=false;break;}if(ok)st.ds=cp.length>0?cp:null;else st.ds=undefined;if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,st,{type:'call',name:'setLineDash',args:[cp]});return o.setLineDash.call(this,seg);};
if(o.beginPath)proto.beginPath=function(){const s=gs(this);s.pb=null;s.cx=s.cy=s.sx=s.sy=0;if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,s,{type:'call',name:'beginPath',args:[]});return o.beginPath.call(this);};
if(o.closePath)proto.closePath=function(){const s=gs(this);s.cx=s.sx;s.cy=s.sy;if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,s,{type:'call',name:'closePath',args:[]});return o.closePath.call(this);};
for(const nm of Object.keys(PU)){const fn=o[nm],u=PU[nm];if(fn)proto[nm]=function(...a){const st=gs(this);u(st,a);if(!rt.isRep()&&rt.isKix(this.canvas))rt.pushOp(rt.getLog(this.canvas),this,st,{type:'call',name:nm,args:a});return fn.apply(this,a);};}
if(o.clip)proto.clip=function(...a){const st=gs(this);st.hc=true;if(!rt.isRep()&&rt.isKix(this.canvas)){const t=rt.getLog(this.canvas);if(!t.overflow)rt.pushOp(t,this,st,{type:'clip',args:a,matrix:rt.capMat(this,st)});}return o.clip.apply(this,a);};
if(o.clearRect)proto.clearRect=function(x,y,w,h){
if(!rt.isRep()&&rt.isKix(this.canvas)){
const st=gs(this);
if(!st.hc&&rt.rCov(this,st,this.canvas,x,y,w,h)>=0.8)rt.clrLog(this.canvas,this,st);
const t=rt.getLog(this.canvas);
if(!t.overflow)rt.pushOp(t,this,st,{type:'call',name:'clearRect',args:[x,y,w,h],matrix:rt.capMat(this,st)});
}
return o.clearRect.call(this,x,y,w,h);
};
if(o.fillRect)proto.fillRect=function(x,y,w,h){
const kix=rt.isKix(this.canvas);
if(!kix)return o.fillRect.call(this,x,y,w,h);
const st=gs(this),raw=st.fillStyle;let role=rt.clsD(this,st,w,h,raw,20),cov=null;
if(role==='surface'&&typeof raw==='string'){const p=rt.ce.parseColor(raw),a=typeof this.globalAlpha==='number'?this.globalAlpha:1;if(p&&p.a*a>0.05&&p.a*a<=0.72){cov=rt.rCov(this,st,this.canvas,x,y,w,h);if(cov<0.8)role='overlay';}}
if(!rt.isRep()&&!st.hc&&rt.isOpq(this,raw)){if(cov===null)cov=rt.rCov(this,st,this.canvas,x,y,w,h);if(cov>=0.98)rt.clrLog(this.canvas,this,st);}
return runD(this,st,kix,'fillRect',false,0,role,raw,[x,y,w,h]);
};
if(o.strokeRect)proto.strokeRect=function(x,y,w,h){const kix=rt.isKix(this.canvas);if(!kix)return o.strokeRect.call(this,x,y,w,h);const st=gs(this);return runD(this,st,kix,'strokeRect',true,2,'stroke',st.strokeStyle,[x,y,w,h]);};
if(o.fillText)proto.fillText=function(){const kix=rt.isKix(this.canvas);if(!kix)return o.fillText.apply(this,arguments);const st=gs(this);return runD(this,st,kix,'fillText',false,1,'text',st.fillStyle,Array.prototype.slice.call(arguments));};
if(o.strokeText)proto.strokeText=function(){const kix=rt.isKix(this.canvas);if(!kix)return o.strokeText.apply(this,arguments);const st=gs(this);return runD(this,st,kix,'strokeText',true,3,'stroke',st.strokeStyle,Array.prototype.slice.call(arguments));};
if(o.fill)proto.fill=function(){const kix=rt.isKix(this.canvas);if(!kix)return o.fill.apply(this,arguments);const st=gs(this),raw=st.fillStyle,pa=arguments.length>0&&arguments[0]&&typeof arguments[0]==='object'?arguments[0]:null;return runD(this,st,kix,'fill',false,0,rt.clsP(this,st,raw,pa),raw,Array.prototype.slice.call(arguments));};
if(o.stroke)proto.stroke=function(){
const kix=rt.isKix(this.canvas);if(!kix)return o.stroke.apply(this,arguments);
const st=gs(this),raw=st.strokeStyle;let role='stroke';
if(typeof raw==='string'){const{sx,sy}=rt.cssSc(this,st),lw=typeof this.lineWidth==='number'?this.lineWidth:1;if(lw*Math.max(sx,sy)>=8){const p=rt.ce.parseColor(raw);if(p&&rt.ce.relativeLuminance(p)>0.45)role='surface';}}
return runD(this,st,kix,'stroke',true,2,role,raw,Array.prototype.slice.call(arguments));
};
if(o.drawImage)proto.drawImage=function(){
const kix=rt.isKix(this.canvas);
if(!kix)return o.drawImage.apply(this,arguments);
const a=Array.prototype.slice.call(arguments);
if(!rt.isRep()){const t=rt.getLog(this.canvas);if(rt.isVol(a[0]))t.hasVolatileSource=true;if(!t.overflow){const st=gs(this);rt.pushOp(t,this,st,{type:'drawImage',sourceRef:rt.mkRef(a[0]),matrix:rt.capMat(this,st),snap:rt.snapS(this,st,4),rest:a.slice(1)});}}
if(rt.isDimImg()){const pv=this.filter;try{this.filter=pv&&pv!=='none'?pv+' brightness(0.86)':'brightness(0.86)';}catch(_){}try{return o.drawImage.apply(this,a);}finally{try{this.filter=pv!==undefined?pv:'none';}catch(_){}}}
return o.drawImage.apply(this,a);
};
if(o.putImageData)proto.putImageData=function(...a){if(!rt.isRep()&&rt.isKix(this.canvas))rt.getLog(this.canvas).hasVolatileSource=true;return o.putImageData.apply(this,a);};
const rec={o,sf:fA.s,ss:sA.s,gs,sr:n=>{rt=n;}};
pProtos.set(proto,rec);return rec;
}
function patchSz(cp){
if(!cp)return;
if(pCanv.has(cp)){pCanv.get(cp).sh(clrLog,cGen);return;}
let cf=clrLog,gm=cGen;pCanv.set(cp,{sh:(f,g)=>{cf=f;gm=g;}});
for(const p of['width','height']){
const d=Object.getOwnPropertyDescriptor(cp,p);
if(d&&F(d.set)){const os=d.set;Object.defineProperty(cp,p,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){gm.set(this,(gm.get(this)||0)+1);cf(this);return os.call(this,v);}});}
}
}
function patchP2D(pp){
if(!pp||pP2D.has(pp))return;
pP2D.add(pp);
const bs=new WM();
for(const nm of Object.keys(PU)){
const ofn=pp[nm],u=PU[nm];if(!F(ofn))continue;
pp[nm]=function(...a){let s=bs.get(this);if(!s){s={pb:null};bs.set(this,s);}u(s,a);if(s.pb)p2dBox.set(this,s.pb);return ofn.apply(this,a);};
}
}
if(Ctx2D)patchP(Ctx2D.prototype);
if(Off2D)patchP(Off2D.prototype);
if(HCvs)patchSz(HCvs.prototype);
if(OCvs)patchSz(OCvs.prototype);
if(P2D)patchP2D(P2D.prototype);
const sRoots=new Set(),trkSR=new WS(),adpSR=new WS();
let shSheet=null,shTxt='';
if(CSSSh){try{shSheet=new CSSSh();}catch(_){shSheet=null;}}
function bShCss(pn){
const ps=ce.PRESETS||{},p=ps[pn]||ps.charcoal;if(!p)return'';
return':host{color-scheme:dark;--gm3-sys-color-surface:'+p.workspace+';--gm3-sys-color-surface-container:'+p.elevated+';--gm3-sys-color-surface-container-low:'+p.workspace+';--gm3-sys-color-surface-container-high:'+p.popup+';--gm3-sys-color-surface-container-highest:'+p.hover+';--gm3-sys-color-on-surface:'+p.primaryText+';--gm3-sys-color-on-surface-variant:'+p.secondaryText+';--gm3-sys-color-outline:'+p.border+';--gm3-sys-color-outline-variant:'+p.border+';--gm3-sys-color-primary:'+p.accent+';--gm3-sys-color-on-primary:#0d1b2a;--gm3-sys-color-secondary-container:#283b56;--gm3-sys-color-on-secondary-container:#c2e7ff;--md-sys-color-surface:'+p.workspace+';--md-sys-color-on-surface:'+p.primaryText+';--md-sys-color-on-surface-variant:'+p.secondaryText+';--md-sys-color-secondary-container:#283b56;--md-sys-color-on-secondary-container:#c2e7ff;background-color:'+p.workspace+';color:'+p.primaryText+';}'+
':host>div:not([aria-selected="true"]):not(.selected):not(.active):not(.tab-pill),:host>section,.tabs-root,[class*="root"]:not([aria-selected="true"]):not(.selected):not(.active),[class*="panel"]:not([aria-selected="true"]):not(.selected):not(.active),.header,.tabs-header,.tab-list,.navigation-tabs,.document-tabs,[role="tablist"],[role="tree"],header,nav,.container,.surface,.wrapper{background-color:'+p.workspace+'!important;color:'+p.primaryText+'!important;border-color:'+p.border+'!important;}'+
'button,[role="tab"],[role="button"],[role="treeitem"],.tab-item,.tab-pill{background-color:transparent;color:'+p.primaryText+'!important;}'+
'button:hover,[role="tab"]:hover,[role="button"]:hover,[role="treeitem"]:hover,.tab-item:hover,.tab-pill:hover{background-color:'+p.hover+'!important;}'+
':host>[aria-selected="true"],:host>.selected,:host>.active,[aria-selected="true"],[aria-current="true"],.selected,.active,[data-active="true"],.tab-item.selected,.tab-pill.active{background-color:#283b56!important;color:#c2e7ff!important;}'+
'[aria-selected="true"] .tab-label,[aria-selected="true"] span,[aria-current="true"] span,.selected span,.active span{color:#c2e7ff!important;}'+
'button svg,[role="button"] svg,[role="tab"] svg,.tab-icon svg,.icon svg{color:'+p.primaryText+';fill:currentColor;}'+
'.docs-icon-img,img.icon{filter:invert(0.88) hue-rotate(180deg) brightness(1.05);}'+
'.hint,.empty-state,.outline-hint,.subtitle,.secondary,p,[class*="hint"],[class*="empty"]{color:'+p.secondaryText+'!important;}';
}
function isShH(h){
if(!h)return false;
try{
if(F(h.closest)&&h.closest(SH_SEL))return true;
const b=doc&&doc.body;
return Boolean(!h.isConnected&&b&&b.classList&&F(b.classList.contains)&&(b.classList.contains('docs-gm')||b.classList.contains('docs-material')));
}catch(_){return false;}
}
function adpSh(sr){
if(!sr)return;
if(!trkSR.has(sr)){
trkSR.add(sr);sRoots.add(mkRef(sr));
if(sRoots.size>MAX_SR){for(const r of sRoots){const s=r.deref();if(!s||!s.host)sRoots.delete(r);}while(sRoots.size>MAX_SR)sRoots.delete(sRoots.values().next().value);}
}
if(!shSheet||adpSR.has(sr))return;
try{const sh=sr.adoptedStyleSheets;if(sh&&typeof sh.length==='number'){adpSR.add(sr);sr.adoptedStyleSheets=Array.prototype.slice.call(sh).concat(shSheet);}}catch(_){}
}
function scanSh(){
if(!doc||!F(doc.querySelectorAll))return;
try{
const cs=doc.querySelectorAll('.navigation-widget,.left-sidebar-container');
for(let i=0;i<cs.length;i++){
const c=cs[i];if(c&&c.shadowRoot)adpSh(c.shadowRoot);
if(c&&F(c.querySelectorAll)){const ks=c.querySelectorAll('*');for(let j=0;j<ks.length;j++)if(ks[j]&&ks[j].shadowRoot)adpSh(ks[j].shadowRoot);}
}
}catch(_){}
}
function updSh(){
const n=isDarkActive()?bShCss(curPre):'';
if(n!==shTxt){shTxt=n;if(shSheet&&F(shSheet.replaceSync)){try{shSheet.replaceSync(n);}catch(_){}}}
}
function patchAS(ep){
if(!ep||!F(ep.attachShadow))return;
const h=(host,sr)=>{if(sr&&isShH(host))adpSh(sr);};
if(pElems.has(ep)){pElems.get(ep).sh(h);return;}
let cur=h;pElems.set(ep,{sh:fn=>{cur=fn;}});
const orig=ep.attachShadow;
ep.attachShadow=function(...a){const sr=orig.apply(this,a);try{cur(this,sr);}catch(_){}return sr;};
}
if(El)patchAS(El.prototype);
const detOk=(c,t)=>c.isConnected||(!(t&&t.wasConnected)&&Boolean(c.classList&&F(c.classList.contains)&&c.classList.contains('kix-canvas-tile-content')));
function resCtx(c,t){
let d=null;try{d=F(c.getContext)?c.getContext('2d'):null;}catch(_){return null;}
if(!d)return null;
const dh=findH(d);if(!dh)return null;
if(okRCtx(d,dh)){t.ctxRef=mkRef(d);return{ctx:d,h:dh};}
const cd=t.ctxRef&&t.ctxRef.deref();
if(cd&&cd!==d){const ch=findH(cd);if(ch&&okRCtx(cd,ch))return{ctx:cd,h:ch};}
if(origGC){let x=null;try{x=origGC.call(c,'2d');}catch(_){x=null;}if(x&&x!==d&&x!==cd){const oh=findH(x);if(oh&&okRCtx(x,oh)){t.ctxRef=mkRef(x);return{ctx:x,h:oh};}}}
return null;
}
function repTile(c){
const t=tLogs.get(c);
if(!t||t.overflow||t.hasVolatileSource||!detOk(c,t))return false;
if(!c.width||!c.height||t.ops.length===0)return true;
const ops=t.ops;
for(let i=0;i<ops.length;i++){if(ops[i].type==='drawImage'){const s=ops[i].sourceRef.deref();if(!s||(IBmp&&s instanceof IBmp&&(!s.width||!s.height)))return false;}}
const res=resCtx(c,t);if(!res)return false;
const{ctx,h}=res,{o,sf,ss,gs}=h,st=gs(ctx),svF=st.fillStyle,svS=st.strokeStyle;
const am=m=>{if(m&&o.setTransform)o.setTransform.call(ctx,m[0],m[1],m[2],m[3],m[4],m[5]);};
isRep=true;let dep=0,sv=false,pSh=false,pDa=false;
try{
if(o.save){o.save.call(ctx);sv=true;}
appS(ctx,RST_ST,o.setLineDash);
if(o.resetTransform)o.resetTransform.call(ctx);else if(o.setTransform)o.setTransform.call(ctx,1,0,0,1,0,0);
if(o.clearRect)o.clearRect.call(ctx,0,0,c.width,c.height);
am(t.initialMatrix);
const dk=isCvsDark(),dm=isDimImg();
for(let i=0;i<ops.length;i++){
const op=ops[i];
if(op.type==='call'){
if(op.name==='restore'){if(dep>0){if(o.restore)o.restore.call(ctx);dep--;pSh=pDa=true;}else am(op.afterMatrix);}
else{if(op.name==='clearRect')am(op.matrix);if(o[op.name])o[op.name].apply(ctx,op.args);if(op.name==='save')dep++;}
}else if(op.type==='clip'){am(op.matrix);if(o.clip)o.clip.apply(ctx,op.args);}
else{
const sn=op.snap;
if(pSh&&(!sn||!sn.shadowBlur)){ctx.shadowBlur=ctx.shadowOffsetX=ctx.shadowOffsetY=0;ctx.shadowColor='rgba(0, 0, 0, 0)';}
if(pDa&&(!sn||!sn.lineDash)&&o.setLineDash)o.setLineDash.call(ctx,[]);
appS(ctx,sn,o.setLineDash);pSh=Boolean(sn&&sn.shadowBlur);pDa=Boolean(sn&&sn.lineDash);am(op.matrix);
if(op.type==='drawImage'){
const s=op.sourceRef.deref();if(!s)return false;
if(dm&&o.drawImage){const pv=ctx.filter;try{ctx.filter=pv&&pv!=='none'?pv+' brightness(0.86)':'brightness(0.86)';}catch(_){}try{o.drawImage.apply(ctx,[s].concat(op.rest));}finally{try{ctx.filter=pv!==undefined?pv:'none';}catch(_){}}}
else if(o.drawImage)o.drawImage.apply(ctx,[s].concat(op.rest));
}else if(op.type==='draw'){
const raw=op.rawStyle,ap=dk&&typeof raw==='string'?ce.transformColor(raw,op.role,curPre):raw,set=op.isStroke?ss:sf;
set.call(ctx,ap);
if(o[op.name])o[op.name].apply(ctx,op.args);
}
}
}
return true;
}catch(_){return false;}finally{
try{while(dep>0&&o.restore){o.restore.call(ctx);dep--;}if(sv&&o.restore)o.restore.call(ctx);}catch(_){}
st.fillStyle=svF;st.strokeStyle=svS;st.nf=svF;st.ns=svS;st.md=true;
try{sf.call(ctx,svF);ss.call(ctx,svS);}catch(_){}
isRep=false;
}
}
function nudge(){
try{
const E=(win&&win.Event)||(typeof Event!=='undefined'?Event:null);if(!E)return;
if(win&&F(win.dispatchEvent))win.dispatchEvent(new E('resize'));
const ed=doc&&F(doc.querySelector)?doc.querySelector('.kix-appview-editor'):null;
if(ed&&F(ed.dispatchEvent))ed.dispatchEvent(new E('scroll'));
}catch(_){}
}
function replayAllActiveTiles(){
pruneT();let fb=false;
for(const r of tiles){const c=r.deref();if(!c||!detOk(c,tLogs.get(c))){tiles.delete(r);continue;}if(!repTile(c))fb=true;}
if(fb)nudge();
}
syncDom();updSh();scanSh();
const onRdy=()=>scanSh();
if(doc&&F(doc.addEventListener)&&doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',onRdy,{once:true});
let obs=null;
if(MO&&doc&&doc.documentElement){
obs=new MO(()=>{
const pe=curEn,pp=curPre,pl=curLp,pd=curDi;syncDom();
if(curEn!==pe||curPre!==pp||curLp!==pl||curDi!==pd){updSh();if(sRoots.size===0)scanSh();replayAllActiveTiles();}
});
obs.observe(doc.documentElement,{attributes:true,attributeFilter:['data-gddm-enabled','data-gddm-preset','data-gddm-light-page','data-gddm-dim-images']});
}
const setPr=n=>{if(n!==isPr){isPr=n;updSh();replayAllActiveTiles();}};
const onBP=()=>setPr(true),onAP=()=>setPr(false),onPM=e=>setPr(Boolean(e&&e.matches));
let pmq=null;
if(win&&F(win.addEventListener)){win.addEventListener('beforeprint',onBP);win.addEventListener('afterprint',onAP);}
if(win&&F(win.matchMedia)){try{pmq=win.matchMedia('print');if(pmq&&F(pmq.addEventListener))pmq.addEventListener('change',onPM);else if(pmq&&F(pmq.addListener))pmq.addListener(onPM);}catch(_){}}
function destroy(){
if(Ctx2D)active.delete(Ctx2D.prototype);
if(obs){obs.disconnect();obs=null;}
if(doc&&F(doc.removeEventListener))doc.removeEventListener('DOMContentLoaded',onRdy);
if(win&&F(win.removeEventListener)){win.removeEventListener('beforeprint',onBP);win.removeEventListener('afterprint',onAP);}
if(pmq){if(F(pmq.removeEventListener))pmq.removeEventListener('change',onPM);else if(F(pmq.removeListener))pmq.removeListener(onPM);}
shTxt='';if(shSheet&&F(shSheet.replaceSync)){try{shSheet.replaceSync('');}catch(_){}}
}
const inst={
isDarkActive,isKixCanvas,replayAllActiveTiles,
getStateForTest:()=>({enabled:curEn,preset:curPre,lightPage:curLp,dimImages:curDi,isPrinting:isPr,activeTileCount:tiles.size,shadowRootCount:sRoots.size}),
getTileLogForTest:c=>tLogs.get(c),
getShadowSheetTextForTest:()=>shTxt,
getShadowSheetForTest:()=>shSheet,
destroy
};
if(Ctx2D)active.set(Ctx2D.prototype,inst);
return inst;
}
const ho=globalThis[CE_SYM];
if(CE_SYM in globalThis)delete globalThis[CE_SYM];
if(typeof module==='object'&&module&&typeof module.exports==='object')module.exports={installCanvasEngine};
else if(ho)installCanvasEngine({window:typeof window!=='undefined'?window:globalThis,document:typeof document!=='undefined'?document:null,colorEngine:ho});
})();
