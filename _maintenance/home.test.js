// Control and geometry checks with a mocked DOM/Canvas. No browser screenshot is implied.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {World} from '../assets/ecosystem/engine.js';

const view={name:'desktop',w:1200,h:900,header:300,nav:60};
const listeners={},mutations=[],nodes=new Map();let resizeHandler,en=true,dark=false,clipCalls=0,arcs=0,drawn=[];
const context=new Proxy({}, {get:(t,k)=>{
 if(k==='clip')return ()=>clipCalls++;
 if(k==='arc')return ()=>arcs++;
 if(k==='translate')return (x,y)=>drawn.push({x,y});
 return t[k]??(()=>{});
},set:(t,k,v)=>{t[k]=v;return true;}});
const allowed=new Set(['fish-canvas','panel-home','debugToggle','backToTop']);
function get(id){
 assert.ok(allowed.has(id),'主页不应再访问实验控件：'+id);
 if(!nodes.has(id))nodes.set(id,{textContent:'',title:'',handlers:{},attrs:{},classList:{contains:()=>true},getContext:()=>context,
  addEventListener(type,fn){this.handlers[type]=fn;},setAttribute(k,v){this.attrs[k]=v;}});
 return nodes.get(id);
}
const header={getBoundingClientRect:()=>({bottom:view.header})},nav={getBoundingClientRect:()=>({bottom:view.nav})};
const doc={hidden:false,documentElement:{lang:'en'},body:{classList:{contains:key=>key==='lang-en'?en:key==='dark'?dark:false}},getElementById:get,
 querySelector(selector){assert.ok(selector==='.header-area'||selector==='.navbar');return selector==='.header-area'?header:nav;},
 addEventListener(type,fn){listeners[type]=fn;}};
globalThis.__homeFrames=[];
Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
Object.assign(globalThis,{document:doc,innerWidth:view.w,innerHeight:view.h,devicePixelRatio:2,
 window:{addEventListener(type,fn){if(type==='resize')resizeHandler=fn;}},
 ResizeObserver:class{observe(){}},MutationObserver:class{constructor(fn){mutations.push(fn);}observe(){}},
 requestAnimationFrame:fn=>globalThis.__homeFrames.push(fn)});
const original=World.prototype.populate;
World.prototype.populate=function(){
 const g=this.addGroup('small',5,this.width/2,(this.top+this.bottom)/2);this.beginRing(g);
 Object.assign(g.fish[0],{x:this.width/2,y:this.top-42});
 Object.assign(g.fish[1],{x:this.width/2+25,y:this.bottom+14});
 Object.assign(g.fish[2],{x:this.width/2+50,y:this.bottom+2000});
};
let runtime;
try{runtime=(await import('../assets/ecosystem/app.js')).homepage;}finally{World.prototype.populate=original;}
const initial=runtime.snapshot(),fish=initial.groups[0].fish;
assert.equal(clipCalls,0,'画布不得按活动区域裁切');
assert.ok(drawn.some(p=>p.x===fish[0].x&&p.y===fish[0].y),'标题区域中的旋转鱼必须绘制');
assert.ok(drawn.some(p=>p.x===fish[1].x&&p.y===fish[1].y),'活动底线下仍在窗口内的鱼必须绘制');
assert.ok(!drawn.some(p=>p.x===fish[2].x&&p.y===fish[2].y),'仅浏览器窗口外才跳过绘制');
assert.equal(window.ecoLab,undefined,'正式主页没有实验板接口');
export const results=[];
for(const next of [{name:'desktop',w:1200,h:900,header:300,nav:60},{name:'portrait',w:390,h:844,header:315,nav:110},{name:'landscape',w:844,h:390,header:128,nav:58}]){
 const before=runtime.snapshot().groups.flatMap(g=>g.fish).map(f=>[f.id,f.x,f.y]);
 Object.assign(view,next);globalThis.innerWidth=view.w;globalThis.innerHeight=view.h;resizeHandler();
 let snap=runtime.snapshot();assert.deepEqual(snap.groups.flatMap(g=>g.fish).map(f=>[f.id,f.x,f.y]),before);
 assert.ok(Math.abs((snap.bounds.top-snap.camera.y)*snap.camera.scale-(view.header+16))<1e-7);
 assert.ok(Math.abs((snap.bounds.bottom-snap.camera.y)*snap.camera.scale-(view.h-28))<1e-7);
 while(runtime.mode!==0)get('debugToggle').handlers.click();
 const x=view.w/2,y=(view.header+16+view.h-28)/2,target={closest:()=>null};
 const count=snap.ripples.length;arcs=0;
 // Advance the timestamp between views so the click throttle has elapsed.
 globalThis.__homeFrames.shift()(Date.now());globalThis.__homeFrames.shift()(Date.now()+100);
 listeners.pointerdown({button:0,isPrimary:true,pointerId:1,clientX:x,clientY:y,target});
 listeners.pointerup({pointerId:1,clientX:x,clientY:y,target});
 assert.ok(runtime.snapshot().ripples.length>=count);assert.equal(arcs,0);
 get('debugToggle').handlers.click();assert.equal(runtime.mode,1);assert.ok(arcs>0);
 get('debugToggle').handlers.click();assert.equal(runtime.mode,2);
 const time=runtime.snapshot().time;en=false;mutations.forEach(fn=>fn());assert.equal(doc.documentElement.lang,'zh-CN');assert.equal(runtime.snapshot().time,time);
 en=true;dark=true;mutations.forEach(fn=>fn());assert.equal(doc.documentElement.lang,'en');assert.equal(clipCalls,0);
 results.push({viewport:view.name,noExperimentControls:true,noActivityClip:true,physicsBoundsFollowHeader:true,resizePreservesFish:true,modeCycle:true,bilingual:true,method:'Mock DOM/Canvas only; visual composition not verified'});
}
console.log(JSON.stringify({homepageChecks:results.length}));
