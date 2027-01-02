(function(){
'use strict';
const MAX_C=512,MAX_P=256,F=Object.freeze;
const PRESETS=F({
charcoal:F({workspace:'#131417',page:'#1e1f22',elevated:'#25272c',popup:'#2b2d33',hover:'#32353d',border:'#3a3e47',primaryText:'#e6e8ec',secondaryText:'#9aa0a6',accent:'#8ab4f8'}),
slate:F({workspace:'#0f141b',page:'#181e27',elevated:'#1f2733',popup:'#26303f',hover:'#2d394b',border:'#364459',primaryText:'#e4eaf2',secondaryText:'#96a3b6',accent:'#7cb3ff'}),
midnight:F({workspace:'#0a0b0d',page:'#131418',elevated:'#1b1d23',popup:'#22252d',hover:'#2a2e38',border:'#323744',primaryText:'#eceef2',secondaryText:'#989ea8',accent:'#8ab4f8'}),
oled:F({workspace:'#000000',page:'#000000',elevated:'#101114',popup:'#181a1f',hover:'#23262e',border:'#262933',primaryText:'#eef0f4',secondaryText:'#989ea8',accent:'#8ab4f8'})
});
const ND='aliceblue:f0f8ff|antiquewhite:faebd7|aqua:00ffff|aquamarine:7fffd4|azure:f0ffff|beige:f5f5dc|bisque:ffe4c4|black:000000|blanchedalmond:ffebcd|blue:0000ff|blueviolet:8a2be2|brown:a52a2a|burlywood:deb887|cadetblue:5f9ea0|chartreuse:7fff00|chocolate:d2691e|coral:ff7f50|cornflowerblue:6495ed|cornsilk:fff8dc|crimson:dc143c|cyan:00ffff|darkblue:00008b|darkcyan:008b8b|darkgoldenrod:b8860b|darkgray:a9a9a9|darkgreen:006400|darkgrey:a9a9a9|darkkhaki:bdb76b|darkmagenta:8b008b|darkolivegreen:556b2f|darkorange:ff8c00|darkorchid:9932cc|darkred:8b0000|darksalmon:e9967a|darkseagreen:8fbc8f|darkslateblue:483d8b|darkslategray:2f4f4f|darkslategrey:2f4f4f|darkturquoise:00ced1|darkviolet:9400d3|deeppink:ff1493|deepskyblue:00bfff|dimgray:696969|dimgrey:696969|dodgerblue:1e90ff|firebrick:b22222|floralwhite:fffaf0|forestgreen:228b22|fuchsia:ff00ff|gainsboro:dcdcdc|ghostwhite:f8f8ff|gold:ffd700|goldenrod:daa520|gray:808080|green:008000|greenyellow:adff2f|grey:808080|honeydew:f0fff0|hotpink:ff69b4|indianred:cd5c5c|indigo:4b0082|ivory:fffff0|khaki:f0e68c|lavender:e6e6fa|lavenderblush:fff0f5|lawngreen:7cfc00|lemonchiffon:fffacd|lightblue:add8e6|lightcoral:f08080|lightcyan:e0ffff|lightgoldenrodyellow:fafad2|lightgray:d3d3d3|lightgreen:90ee90|lightgrey:d3d3d3|lightpink:ffb6c1|lightsalmon:ffa07a|lightseagreen:20b2aa|lightskyblue:87cefa|lightslategray:778899|lightslategrey:778899|lightsteelblue:b0c4de|lightyellow:ffffe0|lime:00ff00|limegreen:32cd32|linen:faf0e6|magenta:ff00ff|maroon:800000|mediumaquamarine:66cdaa|mediumblue:0000cd|mediumorchid:ba55d3|mediumpurple:9370db|mediumseagreen:3cb371|mediumslateblue:7b68ee|mediumspringgreen:00fa9a|mediumturquoise:48d1cc|mediumvioletred:c71585|midnightblue:191970|mintcream:f5fffa|mistyrose:ffe4e1|moccasin:ffe4b5|navajowhite:ffdead|navy:000080|oldlace:fdf5e6|olive:808000|olivedrab:6b8e23|orange:ffa500|orangered:ff4500|orchid:da70d6|palegoldenrod:eee8aa|palegreen:98fb98|paleturquoise:afeeee|palevioletred:db7093|papayawhip:ffefd5|peachpuff:ffdab9|peru:cd853f|pink:ffc0cb|plum:dda0dd|powderblue:b0e0e6|purple:800080|rebeccapurple:663399|red:ff0000|rosybrown:bc8f8f|royalblue:4169e1|saddlebrown:8b4513|salmon:fa8072|sandybrown:f4a460|seagreen:2e8b57|seashell:fff5ee|sienna:a0522d|silver:c0c0c0|skyblue:87ceeb|slateblue:6a5acd|slategray:708090|slategrey:708090|snow:fffafa|springgreen:00ff7f|steelblue:4682b4|tan:d2b48c|teal:008080|thistle:d8bfd8|tomato:ff6347|turquoise:40e0d0|violet:ee82ee|wheat:f5deb3|white:ffffff|whitesmoke:f5f5f5|yellow:ffff00|yellowgreen:9acd32';
let nc=null;
function getNC(lo){
if(lo==='transparent')return{r:0,g:0,b:0,a:0};
if(!nc){nc=Object.create(null);const e=ND.split('|');for(let i=0;i<e.length;i++){const x=e[i].indexOf(':');nc[e[i].slice(0,x)]=parseInt(e[i].slice(x+1),16);}}
const v=nc[lo];
return v!==undefined?{r:(v>>16)&255,g:(v>>8)&255,b:v&255,a:1}:null;
}
const LUT=new Float64Array(256);
for(let i=0;i<256;i++){const c=i/255;LUT[i]=c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);}
const HEX=/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i,FN=/^(rgba?|hsla?)\(\s*(.+?)\s*\)$/i,NUM=/^[+-]?(?:\d+\.?\d*|\.\d+)$/,PCT=/^([+-]?(?:\d+\.?\d*|\.\d+))%$/,HUE=/^([+-]?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/i;
const cache=new Map(),pCache=new Map(),cl=(v,a,b)=>(v<a?a:v>b?b:v),R=Math.round;
function pA(s){if(s===undefined)return 1;const t=s.trim(),m=PCT.exec(t);return m?cl(parseFloat(m[1])/100,0,1):NUM.test(t)?cl(parseFloat(t),0,1):null;}
function pCh(s){const t=s.trim(),m=PCT.exec(t);return m?R(cl(parseFloat(m[1])/100*255,0,255)):NUM.test(t)?R(cl(parseFloat(t),0,255)):null;}
function pH(s){const m=HUE.exec(s.trim());if(!m)return null;const v=parseFloat(m[1]),u=(m[2]||'deg').toLowerCase(),d=u==='deg'?v:u==='rad'?v*180/Math.PI:u==='grad'?v*0.9:v*360;return((d%360)+360)%360;}
function pP(s){const t=s.trim(),m=PCT.exec(t);return m?cl(parseFloat(m[1])/100,0,1):NUM.test(t)?cl(parseFloat(t)/100,0,1):null;}
function splitA(b){
if(b.indexOf(',')!==-1){if(b.indexOf('/')!==-1)return null;const p=b.split(',').map(s=>s.trim());return(p.length!==3&&p.length!==4)||p.some(x=>!x)?null:{c:p.slice(0,3),a:p[3]};}
const sp=b.split('/');if(sp.length>2)return null;
const c=sp[0].trim().split(/\s+/);if(c.length!==3||!c[0])return null;
const a=sp.length===2?sp[1].trim():undefined;
return a===''?null:{c,a};
}
function h2r(h,s,l){
const c=(1-Math.abs(2*l-1))*s,hp=h/60,x=c*(1-Math.abs(hp%2-1)),m=l-c/2;
let r=0,g=0,b=0;
if(hp<1){r=c;g=x;}else if(hp<2){r=x;g=c;}else if(hp<3){g=c;b=x;}else if(hp<4){g=x;b=c;}else if(hp<5){r=x;b=c;}else{r=c;b=x;}
return{r:R(cl((r+m)*255,0,255)),g:R(cl((g+m)*255,0,255)),b:R(cl((b+m)*255,0,255))};
}
function r2h(r,g,b){
const rn=r/255,gn=g/255,bn=b/255,mx=Math.max(rn,gn,bn),mn=Math.min(rn,gn,bn),d=mx-mn,l=(mx+mn)/2;
if(d===0)return{h:0,s:0,l};
const s=l>0.5?d/(2-mx-mn):d/(mx+mn),h=mx===rn?(gn-bn)/d+(gn<bn?6:0):mx===gn?(bn-rn)/d+2:(rn-gn)/d+4;
return{h:(h*60+360)%360,s,l};
}
function parseColor(raw){
if(typeof raw!=='string')return null;
const hit=pCache.get(raw);
if(hit!==undefined)return hit;
const s=raw.trim();if(!s)return null;
let out=null;
if(s.charCodeAt(0)===35){
const m=HEX.exec(s);
if(m){const h=m[1];out=h.length<=4?{r:parseInt(h[0]+h[0],16),g:parseInt(h[1]+h[1],16),b:parseInt(h[2]+h[2],16),a:h.length===4?parseInt(h[3]+h[3],16)/255:1}:{r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16),a:h.length===8?parseInt(h.slice(6,8),16)/255:1};}
}else if(s.indexOf('(')!==-1){
const m=FN.exec(s);
if(m){
const fn=m[1].toLowerCase(),ag=splitA(m[2]);
if(ag){
const a=pA(ag.a);
if(a!==null){
if(fn==='rgb'||fn==='rgba'){const r=pCh(ag.c[0]),g=pCh(ag.c[1]),b=pCh(ag.c[2]);if(r!==null&&g!==null&&b!==null)out={r,g,b,a};}
else{const h=pH(ag.c[0]),st=pP(ag.c[1]),l=pP(ag.c[2]);if(h!==null&&st!==null&&l!==null){const o=h2r(h,st,l);out={r:o.r,g:o.g,b:o.b,a};}}
}
}
}
}else out=getNC(s.toLowerCase());
if(out)F(out);
if(pCache.size>=MAX_P)pCache.delete(pCache.keys().next().value);
pCache.set(raw,out);
return out;
}
function toLin(ch){if(ch>=0&&ch<=255&&(ch|0)===ch)return LUT[ch];const c=cl(ch/255,0,1);return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);}
function relativeLuminance(c){const o=typeof c==='string'?parseColor(c):c;return o?0.2126*toLin(o.r)+0.7152*toLin(o.g)+0.0722*toLin(o.b):0;}
function contrastRatio(a,b){const y1=relativeLuminance(a),y2=relativeLuminance(b);return((y1>y2?y1:y2)+0.05)/((y1>y2?y2:y1)+0.05);}
const h2=n=>{const v=cl(R(n),0,255);return(v<16?'0':'')+v.toString(16);};
function fmt(r,g,b,a){const rr=cl(R(r),0,255),gg=cl(R(g),0,255),bb=cl(R(b),0,255);return a>=0.9999?'#'+h2(rr)+h2(gg)+h2(bb):'rgba('+rr+', '+gg+', '+bb+', '+R(cl(a,0,1)*10000)/10000+')';}
const lerp=(a,b,t)=>{const k=cl(t,0,1);return{r:R(a.r+(b.r-a.r)*k),g:R(a.g+(b.g-a.g)*k),b:R(a.b+(b.b-a.b)*k)};};
const PR={};
for(const n of Object.keys(PRESETS)){const p=PRESETS[n];PR[n]={p:parseColor(p.page),e:parseColor(p.elevated),t:parseColor(p.primaryText)};}
const C=(r,g,b)=>({r,g,b}),LW=C(238,240,244),MH=C(196,200,208),MM=C(154,160,166),ML=C(122,128,138),WH=C(98,104,115),WL=C(79,84,95),OB=C(16,17,20),TR=C(166,172,184),SK=C(196,201,212),RL=C(72,77,87),EC=C(66,72,84),SD=C(34,37,43),SL=C(56,60,70),OS=C(148,174,214),OH=C(138,180,248);
const isNeu=(p,hsl)=>Math.max(p.r,p.g,p.b)-Math.min(p.r,p.g,p.b)<=11||hsl.s<0.12;
function bsl(h,s,lo,hi,tc,fx,fg){
let best=h2r(h,s,fg?hi:lo);
for(let i=0;i<16;i++){const mid=(lo+hi)*0.5,cd=h2r(h,s,mid),ok=fg?contrastRatio(cd,fx)>=tc:contrastRatio(fx,cd)>=tc;if(ok){best=cd;if(fg)hi=mid;else lo=mid;}else if(fg)lo=mid;else hi=mid;}
return best;
}
function txTxt(p,pr){
const y=relativeLuminance(p),hsl=r2h(p.r,p.g,p.b);
if(isNeu(p,hsl)){
if(y<0.04)return pr.t;
if(y<0.45)return y<=0.184?lerp(MH,MM,(y-0.04)/0.144):lerp(MM,ML,(y-0.184)/0.266);
return y<=0.84?lerp(WH,WL,(y-0.45)/0.39):LW;
}
return bsl(hsl.h,Math.min(hsl.s,0.78),0.28,0.92,cl(6.8-y*1.4,5.5,7.5),pr.p,true);
}
function txSurf(p,pr){
const y=relativeLuminance(p),hsl=r2h(p.r,p.g,p.b);
if(isNeu(p,hsl)){
if(y>=0.97)return pr.p;
if(y>=0.45){const ec=Math.max(pr.e.r,pr.e.g,pr.e.b)-Math.min(pr.e.r,pr.e.g,pr.e.b);return lerp(ec>14?C(34,39,48):pr.e,ec>14?C(62,68,78):EC,(0.97-y)/0.52);}
return y<0.03?OB:lerp(SD,SL,(y-0.03)/0.42);
}
const ts=Math.min(hsl.s,0.62);
if(hsl.h>=195&&hsl.h<=235&&y>0.50&&hsl.s>=0.15){const ss=cl(hsl.s,0.42,0.68),cd=h2r(hsl.h,ss,0.27);return contrastRatio(pr.t,cd)>=7.0?cd:bsl(hsl.h,ss,0.14,0.27,7.0,pr.t,false);}
if(y>0.25){const dl=cl(0.28-(y-0.25)*0.08,0.20,0.28),cd=h2r(hsl.h,ts,dl);return contrastRatio(pr.t,cd)>=7.2?cd:bsl(hsl.h,ts,0.10,dl,7.2,pr.t,false);}
const clL=cl(hsl.l,0.18,0.28),cd=h2r(hsl.h,ts,clL);
return contrastRatio(pr.t,cd)>=7.0?cd:bsl(hsl.h,ts,0.10,clL,7.0,pr.t,false);
}
function txRule(p,role,pr){
const y=relativeLuminance(p),hsl=r2h(p.r,p.g,p.b),dk=role==='thin-rule'?TR:SK;
if(isNeu(p,hsl))return y<0.08?dk:y>0.50?RL:lerp(dk,RL,(y-0.08)/0.42);
return bsl(hsl.h,Math.min(hsl.s,0.80),0.34,0.90,5.6,pr.p,true);
}
function txOv(p){
const y=relativeLuminance(p),hsl=r2h(p.r,p.g,p.b);
if(isNeu(p,hsl))return y<0.20?{rgb:OS,a:cl(Math.max(p.a,0.28),0.28,0.44)}:{rgb:OH,a:cl(p.a,0.28,0.40)};
return{rgb:h2r(hsl.h,cl(hsl.s,0.55,0.80),0.62),a:cl(p.a,0.30,0.44)};
}
function transformColor(raw,role,pre){
if(typeof raw!=='string')return raw;
const vp=Object.prototype.hasOwnProperty.call(PRESETS,pre)?pre:'charcoal';
const vr=role==='text'||role==='surface'||role==='thin-rule'||role==='stroke'||role==='glyph-shape'||role==='overlay'?role:'surface';
const key=vp+'|'+vr+'|'+raw,hit=cache.get(key);
if(hit!==undefined)return hit;
const p=parseColor(raw);if(!p)return raw;
let res;
if(p.a===0)res=raw;
else{
const pr=PR[vp];let o,a=p.a;
if(vr==='overlay'){const r=txOv(p);o=r.rgb;a=r.a;}
else if(vr==='text'||vr==='glyph-shape')o=txTxt(p,pr);
else if(vr==='thin-rule'||vr==='stroke')o=txRule(p,vr,pr);
else o=txSurf(p,pr);
res=fmt(o.r,o.g,o.b,a);
}
if(cache.size>=MAX_C)cache.delete(cache.keys().next().value);
cache.set(key,res);
return res;
}
const api=F({PRESETS,parseColor,transformColor,relativeLuminance,contrastRatio,clearCache:()=>{cache.clear();pCache.clear();}});
if(typeof module==='object'&&module&&typeof module.exports==='object')module.exports=api;
else globalThis[Symbol.for('gddm.colorEngine.v1')]=api;
})();
