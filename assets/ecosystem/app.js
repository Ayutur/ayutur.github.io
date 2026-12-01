import {World,FIXED_DT,mouthPolygon} from './engine.js';
import {shapes} from './shapes.js';
import {bodyPathsLocal} from './geometry.js';
import {tr,fishLabel,groupText,layerText} from './i18n.js';

const canvas=document.getElementById('fish-canvas'),ctx=canvas.getContext('2d');
const header=document.querySelector('.header-area'),navbar=document.querySelector('.navbar');
const WORLD_WIDTH=Math.max(1600,innerWidth);
let world,scale=1,mode=0,accumulator=0,last=0;
let width=innerWidth,height=innerHeight,cameraX=0,cameraY=0,topPx=0,bottomPx=0;
const english=()=>document.body.classList.contains('lang-en');
const t=key=>tr(key,english());
function measure(){
  width=innerWidth;height=innerHeight;
  topPx=Math.max(navbar.getBoundingClientRect().bottom+12,header.getBoundingClientRect().bottom+16);
  bottomPx=Math.max(topPx+40,height-28);
  scale=Math.min(1,Math.max(.72,width/1200));
  cameraX=(WORLD_WIDTH-width/scale)/2;cameraY=590-(topPx+bottomPx)/2/scale;
  return {width:WORLD_WIDTH,height:1000,top:cameraY+topPx/scale,bottom:cameraY+bottomPx/scale};
}
function resize(){
  const bounds=measure(),dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr*scale,0,0,dpr*scale,-cameraX*dpr*scale,-cameraY*dpr*scale);
  if(world){
    world.top=bounds.top;world.bottom=bounds.bottom;
    for(const f of world.fishes)if(!world.rotating(world.groupFor(f))&&(f.y<world.top||f.y>world.bottom))f.boundaryRecovery=Math.max(4,f.boundaryRecovery||0);
  }
  draw();
}
function text(str,x,y,color,size=14) {
  ctx.fillStyle=color;ctx.font=`${size}px system-ui,sans-serif`;ctx.fillText(str,x,y);
}
function line(a,b,color,dash=[]) {
  ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);
}
function circle(x,y,r,color,dash=[]) {
  ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
}
function visible(f,margin=60){return f.x>=cameraX-margin&&f.x<=cameraX+width/scale+margin&&f.y>=cameraY-margin&&f.y<=cameraY+height/scale+margin;}
function drawFish(f,color) {
  const shape=shapes[f.type];
  ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.angle);ctx.strokeStyle=color;
  ctx.lineWidth=f.type==='shark'?1.6:1.7;ctx.lineCap='round';ctx.lineJoin='round';
  bodyPathsLocal(f,world.time).forEach((path,i)=>{
    ctx.beginPath();path.forEach(([x,y],j)=>{
      j?ctx.lineTo(x,y):ctx.moveTo(x,y);
    });if(shape.close[i])ctx.closePath();ctx.stroke();
  });ctx.restore();
}
function draw() {
  if(!world)return;
  ctx.clearRect(cameraX,cameraY,width/scale,height/scale);
  if(!document.getElementById('panel-home').classList.contains('active'))return;
  const dark=document.body.classList.contains('dark');
  const ink=dark?'#ddd':'#333',aux=dark?'#9fb4c9':'#526b83',accent=dark?'#76d7c4':'#147d72';
  ctx.lineWidth=1;
  if(mode>=1)for(const wave of world.ripples){
    if(!visible(wave,wave.radius+20))continue;
    ctx.save();ctx.globalAlpha=Math.max(0,1-wave.age/wave.life)*.75;
    circle(wave.x,wave.y,wave.radius,accent);
    if(mode===2)text(t('wave'),wave.x+wave.radius+5,wave.y,accent);
    ctx.restore();
  }
  if(mode>=1)for(const g of world.groups) {
    if(!visible(world.rotating(g)?{x:g.ringX,y:g.ringY}:g,Math.max(g.outerRadius||0,g.halfW||0)))continue;
    circle(g.x,g.y,g.radius,aux,[5,5]);
    for(const f of g.fish)line(g,f,aux);
    ctx.fillStyle=ink;ctx.beginPath();ctx.arc(g.x,g.y,3,0,Math.PI*2);ctx.fill();
    if(g.state!=='school') {
      for(const [i,r] of (g.layers||[]).entries()){
        circle(g.ringX,g.ringY,r,accent,i===g.layers.length-1?[6,7]:[2,6]);
        if(mode===2)text(`${layerText(i,g.layers.length,english())} · ${g.layerCounts?.[i]??0}`,g.ringX+r+5,g.ringY+16*i,accent);
      }
      ctx.fillStyle=accent;ctx.beginPath();ctx.arc(g.ringX,g.ringY,3,0,Math.PI*2);ctx.fill();
      if(mode===2){
        text(g.shield?t('activeDefense'):g.state==='leaving'?t('leaving'):t('notYet'),g.ringX-g.ringRadius,g.ringY-g.ringRadius-32,accent);
        text(`${t('cohorts')} ${g.layerCount} · ${g.fused?t('fused'):t('admitted')+' '+g.admissions+'/3'} · ${t('remaining')} ${Math.ceil(Math.max(0,g.ringRemaining))}s`,g.ringX-g.ringRadius,g.ringY-g.ringRadius-12,accent);
      }
    }
  }
  if(mode>=1)for(const key of world.merges.keys()) {
    const [a,b]=key.split(':').map(Number),ga=world.groups.find(g=>g.id===a),gb=world.groups.find(g=>g.id===b);
    if(ga&&gb){line(ga,gb,accent,[3,6]);if(mode===2)text(t('merging'), (ga.x+gb.x)/2,(ga.y+gb.y)/2,accent);}
  }
  if(mode===2)for(const g of world.groups) {
    // These are the original return boundaries, not a new tight bounding box.
    ctx.strokeStyle=aux;ctx.setLineDash([6,5]);
    if(g.type!=='shark'&&g.state==='school')ctx.strokeRect(g.x-g.halfW,g.y-g.halfH,g.halfW*2,g.halfH*2);
    ctx.setLineDash([]);
    text(`${g.type==='shark'?'S':g.type==='medium'?'M':'F'}:${g.fish.length} · ${groupText(g.state,english())}`,g.x-40,g.y-g.radius-12,ink,16);
    for(const f of g.fish)if(f.type==='shark') {
      ctx.save();ctx.globalAlpha=.4;ctx.strokeStyle=aux;ctx.setLineDash([4,5]);
      ctx.beginPath();ctx.moveTo(f.x,f.y);ctx.arc(f.x,f.y,420,f.angle-Math.PI/6,f.angle+Math.PI/6);ctx.closePath();ctx.stroke();ctx.restore();
      const p=world.fishes.find(p=>p.id===f.targetId);
      if(p)line(f,p,'#d89050',[3,6]);
    }
  }
  for(const f of world.fishes)if(visible(f))drawFish(f,ink);
  if(mode===2)for(const f of world.fishes) {
    if(!visible(f))continue;
    const len=Math.hypot(f.vx,f.vy)*.4,end={x:f.x+Math.cos(f.angle)*len,y:f.y+Math.sin(f.angle)*len};
    line(f,end,dark?'#e7a888':'#b45635');
    line(end,{x:end.x-8*Math.cos(f.angle-.4),y:end.y-8*Math.sin(f.angle-.4)},ink);
    line(end,{x:end.x-8*Math.cos(f.angle+.4),y:end.y-8*Math.sin(f.angle+.4)},ink);
    text(fishLabel(f,english()),f.x+12,f.y+28,ink);
    if(f.type==='shark') {
      const poly=mouthPolygon(f);ctx.fillStyle='rgba(220,80,65,.3)';ctx.beginPath();poly.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fill();
    }
  }
  if(mode===2)text(`${t('caught')} ${world.stats.caught} · ${t('merged')} ${world.stats.merged} · ${t('blocked')} ${world.stats.blocked} · ${world.time.toFixed(1)}s`,cameraX+16/scale,cameraY+(bottomPx-8)/scale,ink,16);
}
function updateLanguage(){
  const button=document.getElementById('debugToggle');
  button.setAttribute('aria-label',t(['clean','schools','details'][mode])+': '+t('switchMode'));
  button.title='/ '+t('clean')+' · - '+t('schools')+' · = '+t('details');
  document.documentElement.lang=english()?'en':'zh-CN';
  document.getElementById('backToTop').setAttribute('aria-label',english()?'Back to top':'返回顶部');
  draw();
}
function tick(now){
  const elapsed=last?Math.min(.1,(now-last)/1000):0;last=now;
  if(!document.hidden&&document.getElementById('panel-home').classList.contains('active')){
    accumulator+=elapsed;
    while(accumulator>=FIXED_DT){world.step();accumulator-=FIXED_DT;}
  }else accumulator=0;
  draw();requestAnimationFrame(tick);
}
document.getElementById('debugToggle').addEventListener('click',()=>{
  mode=(mode+1)%3;document.getElementById('debugToggle').textContent=['/','-','='][mode];updateLanguage();
});
document.addEventListener('visibilitychange',()=>{last=0;accumulator=0;});
let pointerStart=null;
const controlSelector='button,a,select,input,label,nav';
document.addEventListener('pointerdown',event=>{
  pointerStart=null;
  if(event.button!==0||event.isPrimary===false||event.target.closest(controlSelector))return;
  pointerStart={id:event.pointerId,x:event.clientX,y:event.clientY};
},{passive:true});
document.addEventListener('pointerup',event=>{
  const start=pointerStart;pointerStart=null;
  if(!start||start.id!==event.pointerId||Math.hypot(event.clientX-start.x,event.clientY-start.y)>12||event.target.closest(controlSelector))return;
  if(!document.getElementById('panel-home').classList.contains('active'))return;
  if(event.clientY<topPx||event.clientY>bottomPx)return;
  if(world.addRipple(event.clientX/scale+cameraX,event.clientY/scale+cameraY,Math.max(110,Math.min(220,140/scale))))draw();
},{passive:true});
document.addEventListener('pointercancel',()=>pointerStart=null,{passive:true});
new MutationObserver(updateLanguage).observe(document.body,{attributes:true,attributeFilter:['class']});
window.addEventListener('resize',resize);
new ResizeObserver(resize).observe(header);
world=new World({...measure(),scenario:'ecosystem',seed:crypto.getRandomValues(new Uint32Array(1))[0]});
resize();updateLanguage();requestAnimationFrame(tick);
// Read-only module export for maintenance checks; no controls are added to the page.
export const homepage={snapshot:()=>JSON.parse(JSON.stringify({time:world.time,stats:world.stats,groups:world.groups,solos:world.solos,ripples:world.ripples,population:world.populationStats(),bounds:{top:world.top,bottom:world.bottom},camera:{x:cameraX,y:cameraY,scale}})),get mode(){return mode;}};
