import { shapes } from './shapes.js';
import {bodyHitsPolygon} from './collision.js';

const TAU = Math.PI * 2;
export const FIXED_DT = 1 / 60;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleDelta = a => Math.atan2(Math.sin(a), Math.cos(a));
const norm = (x, y, length = 1) => {
  const d = Math.hypot(x, y);
  return d > 0.001 ? { x: x / d * length, y: y / d * length } : { x: 0, y: 0 };
};
export function mouthPolygon(f) {
  const c = Math.cos(f.angle), s = Math.sin(f.angle);
  return shapes.shark.mouth.map(([x,y]) => ({x:f.x+x*c-y*s,y:f.y+x*s+y*c}));
}
export function mouthHits(shark,prey,time=0){
  return bodyHitsPolygon(prey,mouthPolygon(shark),time);
}

// Original homepage parameters: the circle is the inter-school range;
// the larger rectangle is the individual return boundary. They are distinct.
export const RULES = {
  shark: {baseSpeed:60,separation:45,cohesionBase:150,cohesionPerFish:0,rangeScale:.6,vision:420},
  medium:{baseSpeed:50,separation:30,cohesionBase:80,cohesionPerFish:15,rangeScale:.7,vision:200},
  small: {baseSpeed:40,separation:20,cohesionBase:60,cohesionPerFish:8,rangeScale:.9,vision:180}
};
const NORMAL_ANGLE=Math.PI/6;
export const leftAngle=(angle,limit=NORMAL_ANGLE)=>Math.PI+clamp(angleDelta(angle-Math.PI),-limit,limit);
export const INTERACTION={maxRipples:12,rippleLife:2.4,rippleRadius:150,maxAdmissions:3,maxRingFish:40};
export const POPULATION={schoolFish:64,schools:10,sharks:3,solos:32,total:100,soloSpeedCap:60};

export class World {
  constructor({width=1200,height=850,top=270,bottom=700,seed=4217,scenario='ecosystem',ringRate=.035,replenish=scenario==='ecosystem',loose=scenario==='ecosystem'||scenario==='solos'}={}) {
    Object.assign(this,{width,height,top,bottom,scenario,ringRate,replenish,loose});
    this.seed=seed>>>0;this.time=0;this.nextFish=1;this.nextGroup=1;
    this.groups=[];this.solos=[];this.merges=new Map();this.fusionHolds=new Map();this.events=[];this.spawnQueue=[];this.ripples=[];this.nextRipple=1;this.lastRipple=-Infinity;this.populationClock=0;
    this.stats={caught:0,merged:0,blocked:0,born:0,departed:0,rings:0,admissions:0,waterDefenses:0,fusions:0};
    this.targetPreyGroups=7;this.populate();if(this.loose)this.balanceSolos(true);
  }
  random(){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return this.seed/4294967296;}
  between(a,b){return a+(b-a)*this.random();}
  normalInt(min,max,mean,sd){
    let value;do{value=Math.round(mean+sd*Math.sqrt(-2*Math.log(Math.max(1e-9,this.random())))*Math.cos(TAU*this.random()));}while(value<min||value>max);return value;
  }
  nextOrbitWait(){return this.ringRate>0?-Math.log(Math.max(1e-9,1-this.random()))/this.ringRate:Infinity;}
  get fishes(){return [...this.groups.flatMap(g=>g.fish),...this.solos];}
  get schoolCount(){return this.groups.filter(g=>g.type!=='shark'&&g.fish.some(f=>!f.soloKind)).reduce((n,g)=>n+(g.state!=='school'&&g.layerCount?g.layerCount:1),0);}
  rotating(g){return !!g&&!!g.layers&&(g.state==='forming'||g.state==='defending');}
  groupFor(f){return f.groupId==null?null:this.groups.find(g=>g.id===f.groupId);}
  populationStats(){
    const loose=this.fishes.filter(f=>f.soloKind),schools=this.schoolCount;
    return {schools,solos:loose.length,free:this.solos.length,attached:loose.filter(f=>f.groupId!=null).length,
      loner:loose.filter(f=>f.soloKind==='loner').length,home:loose.filter(f=>f.soloKind==='home').length,
      playful:loose.filter(f=>f.soloKind==='playful').length,ratio:schools?loose.length/schools:0};
  }
  addSolo(kind,x,y){
    if(this.fishes.length>=POPULATION.total)return null;
    if(!kind){
      const p=this.populationStats(),n=p.solos+1;
      kind=['loner','home','playful'].sort((a,b)=>((b==='playful'?.5:.25)*n-p[b])-((a==='playful'?.5:.25)*n-p[a]))[0];
    }
    const angle=Math.PI+this.between(-NORMAL_ANGLE,NORMAL_ANGLE),speed=this.between(18,42);
    const f={id:this.nextFish++,type:'small',groupId:null,soloKind:kind,soloMode:'free',x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,angle,
      state:'前进',alive:true,targetId:null,burst:0,cooldown:0,eatCooldown:0,blockCooldown:0,wideRemaining:0,wideCooldown:0,
      flow:0,phase:this.random()*TAU,speedFactor:this.between(.7,1.1),frequency:this.between(.4,.85),
      orbitRadius:0,orbitSpeed:0,orbitSign:1,rippleX:0,rippleY:0,ringCohort:null,playTargetId:null,
      soloTargetSpeed:this.between(16,55),soloDecision:this.between(1,5),soloAngle:angle,homeDetachCooldown:0,retiring:false};
    this.solos.push(f);this.stats.born++;return f;
  }
  balanceSolos(initial=false){
    if(!this.loose)return;
    const p=this.populationStats(),ratio=clamp(2.25+(5-p.schools)*.03+Math.sin(this.time*.09)*.08,2,2.5);
    const upper=Math.floor(2.5*p.schools);
    const target=Math.min(POPULATION.solos,Math.max(2*p.schools,Math.min(upper,Math.round(p.schools*ratio))));this.soloTarget=target;
    let count=0;
    while(this.populationStats().solos<target&&this.fishes.length<POPULATION.total&&(initial||count<2)){
      this.addSolo(null,initial?this.between(this.width*.12,this.width*1.05):this.width+this.between(80,240),this.between(this.top+30,this.bottom-30));count++;
    }
    if(p.solos<=target)for(const f of this.solos)f.retiring=false;
    if(p.solos>upper){
      const excess=Math.max(0,p.solos-upper-this.solos.filter(f=>f.retiring).length);
      const candidates=this.solos.filter(f=>!f.retiring).sort((a,b)=>a.x-b.x);
      for(const f of candidates.slice(0,excess))f.retiring=true;
    }
  }
  attachHome(f,g){
    if(f.soloKind!=='home'||f.groupId!=null||!this.groups.includes(g))return false;
    this.solos=this.solos.filter(p=>p.id!==f.id);f.groupId=g.id;f.homeHostType=g.type;f.soloMode='attached';g.fish.push(f);
    if(this.rotating(g)){this.configureOrbit(f,g,1,g.rootCohort);this.updateLayers(g);}
    this.measure(g);return true;
  }
  detachHome(f,g){
    g.fish=g.fish.filter(p=>p.id!==f.id);f.groupId=null;f.soloMode='free';f.ringCohort=null;f.homeDetachCooldown=2;
    this.solos.push(f);this.measure(g);
  }
  updateHomes(dt){
    for(const g of [...this.groups])if(g.state==='school'){
      this.measure(g);
      for(const f of [...g.fish])if(f.soloKind==='home'&&(Math.abs(f.x-g.x)>g.halfW||Math.abs(f.y-g.y)>g.halfH))this.detachHome(f,g);
    }
    for(const f of [...this.solos])if(f.soloKind==='home'){
      f.homeDetachCooldown=Math.max(0,f.homeDetachCooldown-dt);if(f.homeDetachCooldown>0||f.retiring)continue;
      const host=this.groups.find(g=>g.type!=='shark'&&g.state!=='leaving'&&distance(f,this.rotating(g)?{x:g.ringX,y:g.ringY}:g)<(this.rotating(g)?g.outerRadius:g.radius));
      if(host)this.attachHome(f,host);
    }
  }
  playfulOrbit(f,host,dt){
    f.playChoiceRemaining=Math.max(0,(f.playChoiceRemaining||0)-dt);
    if(f.playPlacementHost!==host.id||f.playChoiceRemaining===0){
      f.playPlacement=this.random()<.45?'outer':'outside';f.playFraction=this.random();
      f.playPlacementHost=host.id;f.playChoiceRemaining=this.between(8,16);
    }
    const inner=host.layers.length>1?host.layers[host.layers.length-2]:host.outerRadius*.55;
    const lo=Math.min(inner+7,host.outerRadius-10),hi=Math.max(lo+2,host.outerRadius-7);
    const target=f.playPlacement==='outer'?Math.sqrt(lo*lo+(hi*hi-lo*lo)*f.playFraction):host.outerRadius+28+f.playFraction*62;
    if(!Number.isFinite(f.playRadius)||f.soloMode!=='companion')f.playRadius=target;
    else f.playRadius+=(target-f.playRadius)*Math.min(1,dt*.65);
    return {radius:f.playRadius+Math.sin(this.time*.4+f.phase)*3,inner:f.playPlacement==='outer'?inner+2:host.outerRadius+16};
  }
  soloMotion(f,all,dt){
    f.soloDecision-=dt;
    if(f.soloDecision<=0){
      f.soloTargetSpeed=this.between(14,f.soloKind==='home'?48:POPULATION.soloSpeedCap);f.soloDecision=this.between(2,6);
      f.soloAngle=f.soloKind==='playful'&&this.random()>.75?this.random()*TAU:Math.PI+this.between(-NORMAL_ANGLE,NORMAL_ANGLE);
    }
    const cap=f.soloKind==='home'?50:POPULATION.soloSpeedCap;
    let vx=Math.cos(f.soloAngle)*f.soloTargetSpeed,vy=Math.sin(f.soloAngle)*f.soloTargetSpeed;
    f.state=f.soloKind==='loner'?'独行':f.soloKind==='home'?'随遇而安':'贪玩探索';
    if(f.soloKind==='playful'&&!f.retiring){
      let host=this.groups.find(g=>g.id===f.playTargetId&&this.rotating(g));
      if(!host){
        if(f.playTargetId!=null)f.boundaryRecovery=8;
        f.playTargetId=null;f.soloMode='free';
        const choices=this.groups.filter(g=>this.rotating(g)).map(g=>({g,w:(g.ringX<f.x?3:1)/(180+distance(f,{x:g.ringX,y:g.ringY}))}));
        let pick=this.random()*choices.reduce((n,p)=>n+p.w,0);
        for(const p of choices){pick-=p.w;if(pick<=0){host=p.g;f.playTargetId=host.id;break;}}
      }
      if(host){
        const dx=f.x-host.ringX,dy=f.y-host.ringY,d=Math.hypot(dx,dy)||1,orbit=this.playfulOrbit(f,host,dt),r=orbit.radius;
        if(d<orbit.inner){
          const v=norm(dx||Math.cos(f.phase),dy||Math.sin(f.phase),f.soloTargetSpeed);vx=v.x;vy=v.y;f.soloMode='seeking';f.state='寻找旋转';
        }else if(d<=host.outerRadius+100){
          f.soloMode='companion';const radial=clamp((r-d)*.6,-24,24),speed=f.soloTargetSpeed;
          vx=-dy/d*host.orbitSign*speed+dx/d*radial;vy=dx/d*host.orbitSign*speed+dy/d*radial;f.state='陪伴旋转';
        }else{const v=norm(host.ringX+dx/d*r-f.x,host.ringY+dy/d*r-f.y,f.soloTargetSpeed);vx=v.x;vy=v.y;f.soloMode='seeking';f.state='寻找旋转';}
      }
    }
    if(f.retiring){vx=-f.soloTargetSpeed;vy=Math.sin(f.phase)*8;f.state='前进';f.soloMode='free';f.playTargetId=null;}
    vx+=(f.rippleX||0)*.22;vy+=(f.rippleY||0)*.22;
    const orbiting=f.soloKind==='playful'&&this.rotating(this.groups.find(g=>g.id===f.playTargetId));
    if(!orbiting){f.boundaryRecovery=Math.max(0,(f.boundaryRecovery||0)-dt);vy+=this.verticalReturn(f)*2.5;}
    for(const p of all)if(p.id!==f.id&&p.type!=='shark'){
      const d=distance(f,p);if(d<20&&d>.01){vx+=(f.x-p.x)/d*(20-d);vy+=(f.y-p.y)/d*(20-d);}
    }
    const desired=Math.min(cap,Math.hypot(vx,vy)),current=Math.hypot(f.vx,f.vy),speed=current+clamp(desired-current,-16*dt,12*dt);
    const v=norm(vx,vy,speed),limit=f.soloKind==='playful'&&!f.retiring?null:NORMAL_ANGLE;
    return this.integrate(f,v.x,v.y,dt,limit,1.6,cap);
  }
  ranges(g){
    const t=RULES[g.type];
    g.radius=(t.cohesionBase+((g.rangeCount??g.fish.length)-1)*t.cohesionPerFish)*t.rangeScale;
    g.halfW=2.8*g.radius;g.halfH=1.2*g.radius;
  }
  addGroup(type,n,x,y){
    const g={id:this.nextGroup++,type,fish:[],rangeCount:n,x,y,vx:0,vy:0,state:'school',shield:false,
      stable:0,ringX:x,ringY:y,ringRadius:90,ringRemaining:0,releaseRemaining:0,
      orbitWait:this.nextOrbitWait(),cooldown:0,age:0,waterHits:new Map(),admissions:0,admissionHolds:new Map()};
    const t=RULES[type],r=(t.cohesionBase+(n-1)*t.cohesionPerFish)*t.rangeScale;
    for(let i=0;i<n;i++){
      const angle=Math.PI+this.between(-NORMAL_ANGLE,NORMAL_ANGLE),speed=t.baseSpeed*this.between(.6,1);
      g.fish.push({id:this.nextFish++,groupId:g.id,type,x:x+this.between(-2.8*r*.6,2.8*r*.6),
        y:y+this.between(-1.2*r*.6,1.2*r*.6),vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,angle,
        state:'巡游',alive:true,targetId:null,burst:0,cooldown:0,eatCooldown:0,blockCooldown:0,
        wideRemaining:0,wideCooldown:0,flow:0,phase:this.random()*TAU,speedFactor:this.between(.78,1.13),
        frequency:this.between(.4,.85),orbitRadius:0,orbitSpeed:0,orbitSign:1,rippleX:0,rippleY:0,ringCohort:0});
    }
    this.stats.born+=n;this.groups.push(g);this.measure(g);return g;
  }
  populate(){
    const w=Math.min(this.width,1150),o=(this.width-w)/2,mid=(this.top+this.bottom)/2;
    if(this.scenario==='ecosystem'||this.scenario==='solos'){
      this.addGroup('small',3,o+w*.5,mid-70);this.addGroup('small',2,o+w*.6,mid-60);
      this.addGroup('small',6,o+w*.8,mid+90);
      this.addGroup('medium',3,o+w*.5,mid+90);this.addGroup('medium',3,o+w*.85,mid-100);
      this.addGroup('shark',1,o+w*.94,mid);
    }else if(this.scenario==='merge'){
      const a=this.addGroup('small',3,o+w*.57,mid),b=this.addGroup('small',2,o+w*.65,mid);
      // This scene isolates a merger; it does not force the random orbit event.
      a.fish.forEach((f,i)=>{f.x=o+w*.57+(i-1)*28;f.y=mid+(i%2?18:-18);});
      b.fish.forEach((f,i)=>{f.x=o+w*.57+75+i*28;f.y=mid+(i?20:-20);});
      this.addGroup('shark',1,o+w*.97,mid+90);
    }else if(this.scenario==='water'){
      this.addGroup('small',7,o+w*.62,mid);this.addGroup('shark',1,o+w*.97,mid);
    }else if(this.scenario==='fusion'){
      const a=this.addGroup('small',6,o+w*.48,mid-10),b=this.addGroup('small',6,o+w*.56,mid+10);
      for(const [g,x,y] of [[a,o+w*.48,mid-10],[b,o+w*.48+85,mid+10]]){
        const dx=x-g.x,dy=y-g.y;for(const f of g.fish){f.x+=dx;f.y+=dy;}this.measure(g);
      }
      this.beginRing(a);this.beginRing(b);
    }else if(this.scenario==='layers'){
      const core=this.addGroup('small',6,o+w*.52,mid);this.beginRing(core);
      this.addGroup('small',3,o+w*.76,mid-65);this.addGroup('medium',3,o+w*.88,mid+75);
      this.addGroup('small',4,o+w*1.05,mid+20);this.addGroup('medium',2,o+w*1.2,mid-80);
    }else if(this.scenario==='medium'){
      this.addGroup('medium',4,o+w*.62,mid);this.addGroup('medium',3,o+w*.78,mid-65);
      this.addGroup('shark',1,o+w*.98,mid);
    }else{
      this.addGroup('small',this.scenario==='four'?4:this.scenario==='orbit'?7:5,o+w*.65,mid);
      if(this.scenario!=='orbit')this.addGroup('shark',1,o+w*.99,mid);
    }
    for(const g of this.groups)this.measure(g);
    if(this.scenario==='solos'){
      const g=this.groups.find(h=>h.type==='small'&&h.fish.length>=5),dx=this.width/2-g.x,dy=mid-g.y;
      for(const f of g.fish){f.x+=dx;f.y+=dy;}this.measure(g);this.beginRing(g);
    }
  }
  measure(g){
    const n=g.fish.length;if(!n)return;
    g.x=g.fish.reduce((s,f)=>s+f.x,0)/n;g.y=g.fish.reduce((s,f)=>s+f.y,0)/n;
    g.vx=g.fish.reduce((s,f)=>s+f.vx,0)/n;g.vy=g.fish.reduce((s,f)=>s+f.vy,0)/n;
    g.spread=Math.max(18,...g.fish.map(f=>distance(f,g)+18));this.ranges(g);
  }
  emit(text,en){this.events.unshift({time:this.time,text,en:en||text});this.events.length=Math.min(10,this.events.length);}
  addRipple(x,y,maxRadius=INTERACTION.rippleRadius){
    if(!Number.isFinite(x)||!Number.isFinite(y)||this.time-this.lastRipple<.08)return false;
    if(x<0||x>this.width||y<this.top||y>this.bottom)return false;
    this.lastRipple=this.time;
    this.ripples.push({id:this.nextRipple++,x,y,age:0,radius:0,maxRadius:clamp(maxRadius,110,220),life:INTERACTION.rippleLife});
    if(this.ripples.length>INTERACTION.maxRipples)this.ripples.shift();return true;
  }
  rippleAt(r,f){
    const dx=f.x-r.x,dy=f.y-r.y,d=Math.hypot(dx,dy);
    if(d<.01||d>r.maxRadius+28)return {x:0,y:0};
    const band=30,contact=Math.max(0,1-Math.abs(d-r.radius)/band);
    const fade=Math.pow(Math.max(0,1-r.age/r.life),1.25);
    const force=105*contact*fade;
    return {x:dx/d*force,y:dy/d*force};
  }
  updateRipples(dt){
    for(const r of this.ripples){r.age+=dt;r.radius=r.maxRadius*Math.min(1,r.age/r.life);}
    this.ripples=this.ripples.filter(r=>r.age<r.life);
    for(const g of this.groups){
      const fronts=new Map();
      for(const f of g.fish){
        f.rippleX=0;f.rippleY=0;if(f.type==='shark')continue;
        for(const r of this.ripples){const force=this.rippleAt(r,f);f.rippleX+=force.x;f.rippleY+=force.y;
          if(force.x>6)fronts.set(r.id,(fronts.get(r.id)||0)+1);
        }
        // Saturation makes repeated clicking useful without unbounded acceleration.
        const capped=norm(f.rippleX,f.rippleY,Math.min(70,Math.hypot(f.rippleX,f.rippleY)));
        f.rippleX=capped.x;f.rippleY=capped.y;
      }
      for(const [id,n] of fronts)if(n>=Math.max(2,Math.ceil(g.fish.length*.28)))g.waterHits.set(id,this.time);
      for(const [id,t] of g.waterHits)if(this.time-t>5.5)g.waterHits.delete(id);
    }
    for(const f of this.solos){
      let x=0,y=0;for(const r of this.ripples){const v=this.rippleAt(r,f);x+=v.x;y+=v.y;}
      const v=norm(x,y,Math.min(70,Math.hypot(x,y)));f.rippleX=v.x;f.rippleY=v.y;
    }
  }
  smallCount(g){return g.fish.filter(f=>f.type==='small').length;}
  orbitRadiusAt(f){return f.orbitRadius+Math.sin(this.time*.3+f.phase)*(f.orbitWobble||0);}
  entryInnerRadius(g){return g.layers.length===1?g.layers[0]*.42:g.layers[g.layers.length-2];}
  redistributeLayers(g){
    const n=g.fish.length,k=g.layerCount,weights=g.layers.map((r,i)=>r*r-(i?g.layers[i-1]**2:0));
    const sum=weights.reduce((a,b)=>a+b,0),quotas=weights.map(w=>Math.max(1,Math.floor(n*w/sum)));
    while(quotas.reduce((a,b)=>a+b,0)<n){
      let best=0;for(let i=1;i<k;i++)if(weights[i]/(quotas[i]+1)>weights[best]/(quotas[best]+1))best=i;
      quotas[best]++;
    }
    while(quotas.reduce((a,b)=>a+b,0)>n){const i=quotas.findIndex(q=>q>1);if(i<0)break;quotas[i]--;}
    // Assign nearby fish first, avoiding long crossings when a new band appears.
    const sorted=[...g.fish].sort((a,b)=>distance(a,{x:g.ringX,y:g.ringY})-distance(b,{x:g.ringX,y:g.ringY}));
    let offset=0;
    for(let lane=0;lane<k;lane++)for(let j=0;j<quotas[lane];j++){
      const f=sorted[offset++];if(!f)continue;f.ringLayer=lane+1;
      f.radiusFraction=(j+this.between(.15,.85))/quotas[lane];
    }
    g.layerCounts=quotas;
  }
  updateLayers(g,dt=0){
    const room=Math.max(105,Math.min(g.ringY-this.top,this.bottom-g.ringY)-18);
    const count=new Set(g.fish.map(f=>f.ringCohort)).size,changed=g.layerCount!==count;
    g.layerCount=count;
    const cost=g.fish.reduce((n,f)=>n+(f.type==='medium'?1.35:1),0);
    const desired=1.3*Math.min(room,Math.sqrt(cost/6)*98+Math.max(0,count-1)*12);
    if(!Number.isFinite(g.outerRadius))g.outerRadius=desired;
    else if(dt)g.outerRadius+=(desired-g.outerRadius)*Math.min(1,dt*.55);
    g.layers=Array.from({length:count},(_,i)=>g.outerRadius*((i+1)/count)**.8);g.ringRadius=g.outerRadius;
    if(changed)this.redistributeLayers(g);
    g.layerCounts=g.layers.map((_,i)=>g.fish.filter(f=>f.ringLayer===i+1).length);
    for(const f of g.fish){
      const lo=f.ringLayer===1?Math.max(19,g.layers[0]*.4):g.layers[f.ringLayer-2]+4;
      const hi=Math.max(lo+2,g.layers[f.ringLayer-1]-5);
      // Area-stratified radial preferences give a band a spread, not one rigid orbit.
      f.targetRadius=Math.sqrt(lo*lo+(hi*hi-lo*lo)*f.radiusFraction);
      if(dt)f.orbitRadius+=(f.targetRadius-f.orbitRadius)*Math.min(1,dt*.7);
    }
  }
  configureOrbit(f,g,layer,cohort){
    f.ringLayer=layer;f.ringCohort=cohort;f.radiusFraction=this.random();
    f.orbitRadius=distance(f,{x:g.ringX,y:g.ringY});f.targetRadius=f.orbitRadius;
    f.orbitSpeed=this.between(.52,.78);f.orbitSign=g.orbitSign;f.orbitWobble=this.between(4,9);
    f.isJoining=cohort!==g.rootCohort;
    f.releaseDelay=0;f.releaseAge=0;
  }
  beginRing(g,reason='random'){
    if(g.type!=='small'||this.smallCount(g)<5||g.state!=='school')return false;
    // Anchor to the actual school position: no snap to a different screen location.
    g.ringX=g.x;g.ringY=g.y;g.state='defending';g.shield=true;g.stable=0;
    g.ringRemaining=this.between(22,30);g.ringMembers=g.fish.length;g.coreCount=g.fish.length;g.rootCohort=g.id;g.fused=false;
    g.outerRadius=undefined;g.layerCount=0;
    g.orbitSign=this.random()<.5?-1:1;g.admissions=0;g.admissionHolds.clear();g.ringStarted=this.time;
    for(const f of g.fish)this.configureOrbit(f,g,1,g.rootCohort);
    this.updateLayers(g);g.waterHits.clear();
    this.stats.rings++;
    if(reason==='water'){this.stats.waterDefenses++;this.emit('连续水波触发旋转防御','Repeated ripples triggered defensive rotation');}
    else this.emit(`${g.fish.length} 只小鱼随机开始旋转`,`${g.fish.length} small fish began spontaneous rotation`);
    return true;
  }
  settled(f,g,loose=false){
    const dx=f.x-g.ringX,dy=f.y-g.ringY,d=Math.hypot(dx,dy)||1;
    const tangent=(-dy*f.vx+dx*f.vy)*f.orbitSign/(d*Math.max(1,Math.hypot(f.vx,f.vy)));
    const single=g.layerCount===1;
    const lane=g.layers?d<=g.layers[(f.ringLayer||1)-1]*(single?1.6:1)+20:true;
    return lane&&Math.abs(d-this.orbitRadiusAt(f))<(single?(loose?48:34):(loose?32:21))&&tangent>(loose?.15:.45);
  }
  ringReady(g,loose=false){
    return this.rotating(g);
  }
  isProtected(g,f){
    if(this.rotating(g))return true;
    if(f.soloKind==='playful'&&f.soloMode==='companion'){
      const host=this.groups.find(h=>h.id===f.playTargetId);
      return this.rotating(host)&&distance(f,{x:host.ringX,y:host.ringY})<=host.outerRadius+140;
    }
    return false;
  }
  dangerNear(g){
    const r=g.outerRadius;
    return this.fishes.some(f=>f.type==='shark'&&(
      distance(f,{x:g.ringX,y:g.ringY})<r+130||
      ((f.x-g.ringX)/(r+440))**2+((f.y-g.ringY)/(r+190))**2<1&&f.x>g.ringX));
  }
  tryAdmission(host,incoming){
    if(host.state==='school'||host.state==='leaving'||host.admissions>=3||incoming.type==='shark'||incoming.state!=='school'||host.id===incoming.id)return false;
    if(host.fish.length+incoming.fish.length>INTERACTION.maxRingFish)return false;
    host.admissions++;this.stats.admissions++;
    const cohort=incoming.id,n=incoming.fish.length;
    for(const f of incoming.fish){
      f.groupId=host.id;this.configureOrbit(f,host,1,cohort);host.fish.push(f);
    }
    incoming.fish=[];this.groups=this.groups.filter(g=>g.id!==incoming.id);
    this.updateLayers(host);
    if(host.fused)host.ringRemaining=host.layerCount*6;
    else if(host.admissions===3){host.ringRemaining=this.between(15,25);host.closedAt=this.time;}
    else host.ringRemaining=Math.min(40,host.ringRemaining+this.between(4,7));
    this.measure(host);host.admissionHolds.delete(incoming.id);
    this.emit(`吸收第 ${host.admissions}/3 群，共 ${host.fish.length} 只`,
      `School admitted ${host.admissions}/3 · ${host.fish.length} fish`);return true;
  }
  updateAdmissions(dt){
    const hosts=this.groups.filter(g=>g.layers&&g.state!=='school'&&g.state!=='leaving');
    for(const host of hosts){
      if(host.admissions>=3)continue;
      for(const candidate of [...this.groups]){
        if(candidate.id===host.id||candidate.type==='shark'||candidate.state!=='school')continue;
        const count=candidate.fish.filter(f=>{
          const d=distance(f,{x:host.ringX,y:host.ringY});return d>this.entryInnerRadius(host)-5&&d<host.outerRadius+38;
        }).length;
        if(count<Math.max(1,Math.ceil(candidate.fish.length*.3))){host.admissionHolds.delete(candidate.id);continue;}
        const hold=(host.admissionHolds.get(candidate.id)||0)+dt;host.admissionHolds.set(candidate.id,hold);
        if(hold>.6&&this.random()<1-Math.exp(-1.1*dt))this.tryAdmission(host,candidate);
        if(host.admissions>=3)break;
      }
    }
  }
  fuseRings(a,b){
    if(a.id===b.id||!this.groups.includes(a)||!this.groups.includes(b)||['school','leaving'].includes(a.state)||['school','leaving'].includes(b.state))return false;
    // Keep the older circle's anchor. Fish retain their positions and velocities.
    for(const f of b.fish){f.groupId=a.id;f.orbitSign=a.orbitSign;f.isJoining=true;f.orbitRadius=distance(f,{x:a.ringX,y:a.ringY});a.fish.push(f);}
    b.fish=[];this.groups=this.groups.filter(g=>g.id!==b.id);
    a.admissions=Math.min(3,a.admissions+b.admissions);a.fused=true;
    this.measure(a);this.updateLayers(a);a.ringRemaining=a.layerCount*6;
    this.stats.fusions++;this.emit(`旋转群融合：${a.layerCount} 群 · ${a.ringRemaining} 秒`,
      `Rotating schools fused: ${a.layerCount} schools · ${a.ringRemaining} seconds`);return true;
  }
  updateFusions(dt){
    const rings=this.groups.filter(g=>g.layers&&!['school','leaving'].includes(g.state));
    const seen=new Set(),used=new Set();
    for(let i=0;i<rings.length;i++)for(let j=i+1;j<rings.length;j++){
      const a=rings[i],b=rings[j],key=`${a.id}:${b.id}`;if(used.has(a.id)||used.has(b.id))continue;
      const d=distance({x:a.ringX,y:a.ringY},{x:b.ringX,y:b.ringY});
      if(d>Math.max(80,Math.min(a.outerRadius,b.outerRadius)*1.25))continue;
      seen.add(key);const hold=(this.fusionHolds.get(key)||0)+dt;this.fusionHolds.set(key,hold);
      if(hold>=.9&&this.fuseRings(a,b)){used.add(a.id);used.add(b.id);}
    }
    for(const key of this.fusionHolds.keys())if(!seen.has(key))this.fusionHolds.delete(key);
  }
  endRing(g){
    if(this.dangerNear(g)){
      g.ringRemaining=1;g.shield=true;
      if(!g.dangerHolding)this.emit('周围仍有大鱼，继续旋转防御','Predators are nearby; rotating defense continues');
      g.dangerHolding=true;return false;
    }
    g.dangerHolding=false;
    g.state='leaving';g.shield=false;g.stable=0;g.releaseRemaining=7;
    for(const f of g.fish){
      f.boundaryRecovery=8;
      // Outer lanes peel away first, each fish at a slightly different time.
      f.releaseDelay=(g.layerCount-(f.ringLayer||1))*Math.min(.65,2/Math.max(1,g.layerCount-1))+this.between(0,1.2);f.releaseAge=0;
      f.departAngle=Math.PI+Math.sin(f.phase)*.25;
    }
    this.emit('旋转逐层散开，恢复前进','Rotation is dispersing in layers; resuming forward motion');
    return true;
  }
  finishRelease(g){
    const cohorts=new Map();
    const homes=g.fish.filter(f=>f.soloKind==='home');
    for(const f of g.fish.filter(f=>!f.soloKind)){const key=`${f.ringCohort}:${f.type}`;if(!cohorts.has(key))cohorts.set(key,[]);cohorts.get(key).push(f);}
    this.groups=this.groups.filter(h=>h.id!==g.id);
    for(const [key,fish] of cohorts){
      const ng={...g,id:this.nextGroup++,type:fish[0].type,fish,state:'school',shield:false,layers:null,
        rangeCount:fish.length,cooldown:this.between(10,20),orbitWait:this.nextOrbitWait(),waterHits:new Map(),admissionHolds:new Map(),admissions:0};
      for(const home of homes.filter(f=>`${f.ringCohort}:${f.homeHostType}`===key)){fish.push(home);home.groupId=ng.id;}
      for(const f of fish){f.groupId=ng.id;f.angle=leftAngle(f.angle);const s=Math.hypot(f.vx,f.vy);f.vx=Math.cos(f.angle)*s;f.vy=Math.sin(f.angle)*s;}
      this.groups.push(ng);this.measure(ng);
    }
    for(const f of homes)if(!this.groups.some(h=>h.fish.includes(f))){f.groupId=null;f.soloMode='free';f.homeDetachCooldown=2;this.solos.push(f);}
  }
  updateGroups(dt){
    for(const g of this.groups){
      this.measure(g);g.age+=dt;g.cooldown=Math.max(0,g.cooldown-dt);
      if(g.type!=='small')continue;
      if(g.state==='leaving'){
        g.releaseRemaining-=dt;
        if(g.releaseRemaining<=0)this.finishRelease(g);
      }else if(g.state!=='school'){
        this.updateLayers(g,dt);
        g.ringRemaining-=dt;
        if(this.smallCount(g)<5||g.ringRemaining<=0)this.endRing(g);
      }else if(this.smallCount(g)>=5&&g.cooldown===0){
        // A Poisson waiting time, independent of predators. Many groups leave without spinning.
        const visible=g.x>150&&g.x<this.width-150&&g.y>this.top+90&&g.y<this.bottom-90;
        if(visible){
          if(g.waterHits.size>=3)this.beginRing(g,'water');
          else {g.orbitWait-=dt;if(g.orbitWait<=0)this.beginRing(g);}
        }
      }
    }
  }
  updateMerges(dt){
    const eligible=this.groups.filter(g=>g.type!=='shark'&&g.state==='school'&&g.cooldown===0);
    const seen=new Set(),used=new Set(),removed=new Set();
    for(let i=0;i<eligible.length;i++)for(let j=i+1;j<eligible.length;j++){
      const a=eligible[i],b=eligible[j],key=`${a.id}:${b.id}`;
      if(a.type!==b.type||a.fish.length+b.fish.length>12||used.has(a.id)||used.has(b.id))continue;
      const touching=a.fish.filter(f=>b.fish.some(p=>distance(f,p)<75)).length;
      if(distance(a,b)>Math.min(180,a.radius+b.radius)||!touching)continue;
      seen.add(key);const hold=(this.merges.get(key)||0)+dt;this.merges.set(key,hold);if(hold<1.2)continue;
      const n=a.fish.length,m=b.fish.length;
      for(const f of b.fish){f.groupId=a.id;a.fish.push(f);}b.fish=[];
      removed.add(b.id);used.add(a.id);used.add(b.id);a.rangeCount=a.fish.length;this.measure(a);
      this.stats.merged++;this.emit(`${n} + ${m} 合群 → ${a.fish.length} 只`,`${n} + ${m} merged into ${a.fish.length} fish`);
    }
    this.groups=this.groups.filter(g=>!removed.has(g.id));
    for(const key of this.merges.keys())if(!seen.has(key))this.merges.delete(key);
  }
  groupFlow(){
    for(const f of this.fishes)f.flow=0;
    for(const g of this.groups){g.circlePushX=0;g.circlePushY=0;}
    const groups=this.groups.filter(g=>g.type!=='shark'&&g.state==='school');
    for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
      const a=groups[i],b=groups[j];if(distance(a,b)>=a.radius+b.radius)continue;
      const front=a.x<b.x?a:b,back=front===a?b:a;
      for(const f of front.fish)f.flow+=RULES[front.type].baseSpeed*.2;
      for(const f of back.fish)f.flow-=RULES[back.type].baseSpeed*.2;
    }
    // Every ordinary school has a range circle, including the predator's circle.
    // Apply bounded accelerations, never positions. Active orbit anchors stay fixed.
    for(let i=0;i<this.groups.length;i++)for(let j=i+1;j<this.groups.length;j++){
      const a=this.groups[i],b=this.groups[j];
      if(a.state==='leaving'||b.state==='leaving'||this.rotating(a)&&this.rotating(b))continue;
      const ca=this.rotating(a)?{x:a.ringX,y:a.ringY}:a,cb=this.rotating(b)?{x:b.ringX,y:b.ringY}:b;
      const ra=this.rotating(a)?a.outerRadius:a.radius,rb=this.rotating(b)?b.outerRadius:b.radius;
      const dx=cb.x-ca.x,dy=cb.y-ca.y,d=Math.hypot(dx,dy),overlap=ra+rb-d;
      if(overlap<=0)continue;
      const nx=d>.001?dx/d:0,ny=d>.001?dy/d:1,force=Math.min(10,overlap*.045);
      a.circlePushX-=nx*force;a.circlePushY-=ny*force;b.circlePushX+=nx*force;b.circlePushY+=ny*force;
    }
    for(const g of this.groups){const v=norm(g.circlePushX,g.circlePushY,Math.min(12,Math.hypot(g.circlePushX,g.circlePushY)));g.circlePushX=v.x;g.circlePushY=v.y;}
  }
  integrate(f,vx,vy,dt,limit=NORMAL_ANGLE,turn=Infinity,cap=90){
    let a=Math.atan2(vy,vx);
    if(Number.isFinite(turn))a=f.angle+clamp(angleDelta(a-f.angle),-turn*dt,turn*dt);
    if(limit!==null)a=leftAngle(a,limit);
    const speed=clamp(Math.hypot(vx,vy),RULES[f.type].baseSpeed*.3,cap);
    return {vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,angle:a};
  }
  verticalReturn(f){
    const blend=(1-Math.min(8,f.boundaryRecovery||0)/8)**2,margin=32;
    if(f.y<this.top+margin)return Math.min(12,(this.top+margin-f.y)*.25+Math.max(0,-f.vy)*.3)*blend;
    if(f.y>this.bottom-margin)return -Math.min(12,(f.y-this.bottom+margin)*.25+Math.max(0,f.vy)*.3)*blend;
    return 0;
  }
  orbitMotion(f,g,all,dt){
    const dx=f.x-g.ringX,dy=f.y-g.ringY,d=Math.hypot(dx,dy)||1;
    const error=this.orbitRadiusAt(f)-d,freedom=Math.max(16,f.orbitRadius*.22);
    const radial=clamp(Math.sign(error)*Math.max(0,Math.abs(error)-freedom)*.55,-24,24)+Math.sin(this.time*.7+f.phase)*5;
    const cap=(f.type==='medium'?76:64)*(1+.07*Math.sin(this.time*.6+f.phase));
    const ts=Math.min(cap*.9,Math.max(28,f.orbitSpeed*this.orbitRadiusAt(f)+10));
    let vx=-dy/d*f.orbitSign*ts+dx/d*radial+(f.rippleX||0)*.18;
    let vy=dx/d*f.orbitSign*ts+dy/d*radial+(f.rippleY||0)*.18;
    for(const p of all)if(p.id!==f.id&&p.groupId===g.id){
      const sep=distance(f,p),space=f.type==='medium'||p.type==='medium'?29:23;
      if(sep<space&&sep>.01){vx+=(f.x-p.x)/sep*(space-sep)*1.05;vy+=(f.y-p.y)/sep*(space-sep)*1.05;}
    }
    const current=Math.hypot(f.vx,f.vy),target=Math.min(cap,Math.hypot(vx,vy));
    const speed=current+clamp(target-current,-18*dt,16*dt);
    const dir=norm(vx,vy,speed);
    return this.integrate(f,dir.x,dir.y,dt,null,1.65,Math.max(cap,current-18*dt));
  }
  motion(f,g,all,dt){
    const t=RULES[f.type];
    for(const k of ['cooldown','burst','eatCooldown','blockCooldown','wideRemaining','wideCooldown'])f[k]=Math.max(0,(f[k]||0)-dt);
    f.state='前进';
    if(g.state==='forming'||g.state==='defending'){
      f.state=this.isProtected(g,f)?'旋转防御':f.isJoining&&!this.settled(f,g,true)?'汇入旋转':'自由旋转';
      return this.orbitMotion(f,g,all,dt);
    }
    if(g.state==='leaving'){
      f.releaseAge+=dt;
      if(f.releaseAge<f.releaseDelay){f.state='等待散开';return this.orbitMotion(f,g,all,dt);}
      const heading=f.angle+clamp(angleDelta(f.departAngle-f.angle),-.85*dt,.85*dt);
      const current=Math.hypot(f.vx,f.vy),target=t.baseSpeed*(.78+.12*Math.sin(f.phase));
      const speed=current+clamp(target-current,-8*dt,8*dt);
      f.state='逐层散开';return {vx:Math.cos(heading)*speed,vy:Math.sin(heading)*speed,angle:heading};
    }
    f.boundaryRecovery=Math.max(0,(f.boundaryRecovery||0)-dt);
    // Keep the original force model and its free interior; no velocity alignment or rigid slots.
    let fx=-1.2+this.between(-.1,.1),fy=this.between(-.15,.15)+Math.sin(this.time*f.frequency+f.phase)*.45;
    for(const p of all)if(p.id!==f.id&&p.groupId===g.id){
      const d=distance(f,p);if(d<t.separation&&d>.01){const force=(t.separation-d)/t.separation*1.8;fx+=(f.x-p.x)/d*force;fy+=(f.y-p.y)/d*force;}
    }
    if(f.type!=='shark'){
      const dx=f.x-g.x,dy=f.y-g.y;
      const blend=.15+.85*(1-(f.boundaryRecovery||0)/8)**2;
      if(Math.abs(dx)>g.halfW)fx-=Math.sign(dx)*(Math.abs(dx)-g.halfW)*.6*blend;
      if(Math.abs(dy)>g.halfH)fy-=Math.sign(dy)*(Math.abs(dy)-g.halfH)*.6*blend;
      if(Math.abs(dx)>g.halfW||Math.abs(dy)>g.halfH)f.state='范围回归';
    }
    fy+=this.verticalReturn(f);
    const circleBlend=.15+.85*(1-(f.boundaryRecovery||0)/8)**2;
    fx+=(g.circlePushX||0)/2.5*circleBlend;fy+=(g.circlePushY||0)/2.5*circleBlend;
    let cap=t.baseSpeed*1.25*f.speedFactor*(1+.06*Math.sin(this.time*.5+f.phase));
    let limit=NORMAL_ANGLE;
    if(f.type==='shark'){
      const shielded=new Set(this.fishes.filter(p=>this.isProtected(this.groupFor(p),p)).map(p=>p.id));
      const canSee=p=>p.x<f.x&&distance(f,p)<420&&Math.abs(angleDelta(Math.atan2(p.y-f.y,p.x-f.x)-f.angle))<Math.PI/6;
      let target=all.find(p=>p.id===f.targetId&&p.alive&&!shielded.has(p.id)&&p.x<f.x&&distance(f,p)<440);
      let best=target?distance(f,target):Infinity;
      for(const p of all)if(p.type!=='shark'&&!shielded.has(p.id)&&canSee(p)){
        const d=distance(f,p);if(d<best*(target?.5:1)){target=p;best=d;}
      }
      f.targetId=target?.id??null;
      if(target&&f.eatCooldown<=0){
        const heading=Math.atan2(target.y-f.y,target.x-f.x),d=distance(f,target);
        if(Math.abs(angleDelta(heading-Math.PI))>NORMAL_ANGLE&&f.wideCooldown===0){f.wideRemaining=.9;f.wideCooldown=4.5;}
        if(f.cooldown===0&&d<200&&this.random()<1-Math.exp(-1.8*dt)){f.burst=1;f.cooldown=6;}
        cap=t.baseSpeed*(f.burst>0?1.6:1.45);
        const lead=Math.min(.45,d/300),desired=norm(target.x+target.vx*lead-f.x,target.y+target.vy*lead-f.y,cap);
        fx+=(desired.x-f.vx)*.28;fy+=(desired.y-f.vy)*.28;f.state=f.burst>0?'突窜':'追逐';
      }else if(f.eatCooldown>0){cap=t.baseSpeed;f.state='捕食后恢复';}
      // Temporary extra tilt decays in <1s. Even at its widest vx is strictly negative.
      limit=NORMAL_ANGLE+(35*Math.PI/180)*clamp(f.wideRemaining/.9,0,1);
      for(const p of this.groups)if(this.rotating(p)&&f.x>p.ringX-p.ringRadius&&distance(f,{x:p.ringX,y:p.ringY})<p.ringRadius+320){
        fy+=(f.y>=p.ringY?1:-1)*42;f.state='绕开防御';f.targetId=null;
      }
    }else{
      let threat=null,d=t.vision;
      for(const s of all)if(s.type==='shark'&&distance(f,s)<d){threat=s;d=distance(f,s);}
      if(threat){
        const away=norm(f.x-threat.x,f.y-threat.y);fx+=away.x*2;fy+=away.y*2;
        if(f.cooldown===0&&d<t.vision*.6&&this.random()<1-Math.exp(-2*dt)){
          f.burst=1.5;f.cooldown=f.type==='small'?5:6;f.dartOffset=this.between(-Math.PI/4,Math.PI/4);
        }
        cap=t.baseSpeed*(f.burst>0?1.4:1.2)*f.speedFactor;
        if(f.burst>0){
          const a=leftAngle(Math.atan2(away.y,away.x)+(f.dartOffset||0));
          fx+=(Math.cos(a)*cap-f.vx)*.65;fy+=(Math.sin(a)*cap-f.vy)*.65;
        }
        f.state=f.burst>0?'突窜':'避让';
      }
      fx+=(f.rippleX||0)/2.5;fy+=(f.rippleY||0)/2.5;
      if(Math.abs(f.rippleX||0)>5){f.state=f.rippleX<0?'水波助推':'水波阻滞';cap=Math.min(t.baseSpeed*1.65,cap+Math.max(0,-f.rippleX)*.35);}
      // Steer early toward an outside lane; never steer non-members toward the core.
      for(const host of this.groups)if(host.id!==g.id&&host.layers&&host.state!=='school'&&host.state!=='leaving'){
        const dx=f.x-host.ringX,dy=f.y-host.ringY,inner=this.entryInnerRadius(host)+12;
        if(dx> -inner&&dx<inner+260&&Math.abs(dy)<inner+45){
          const side=Math.abs(dy)>5?Math.sign(dy):(Math.sin(f.phase)>0?1:-1);
          fy+=side*Math.min(45,(inner+45-Math.abs(dy))*.35);f.state='避开内圈';
        }
      }
    }
    const speed=Math.hypot(f.vx,f.vy)||1;
    return this.integrate(f,f.vx+fx*2.5*dt+f.vx/speed*f.flow*dt,f.vy+fy*2.5*dt+f.vy/speed*f.flow*dt,dt,limit,Infinity,cap);
  }
  scheduleReplacement(){
    if(!this.replenish)return;
    this.spawnQueue.push(this.time,this.time+2);
  }
  resolvePredation(){
    const preyGroups=[...this.groups.filter(g=>g.type!=='shark'),{fish:this.solos}];
    for(const shark of this.fishes.filter(f=>f.type==='shark')){
      if(shark.eatCooldown>0)continue;let caught=false;
      for(const g of preyGroups){
        for(const prey of g.fish){
          if(!prey.alive||distance(shark,prey)>145||!mouthHits(shark,prey,this.time))continue;
          if(this.isProtected(g,prey)){
            if(!shark.blockCooldown){shark.blockCooldown=1;this.stats.blocked++;this.emit('旋转防御阻止捕食','Rotating defense blocked a capture');}continue;
          }
          prey.alive=false;shark.targetId=null;shark.eatCooldown=5;shark.burst=0;
          this.stats.caught++;this.emit(`大鱼捕获一只${prey.type==='small'?'小鱼':'中鱼'}`,`Predator caught a ${prey.type==='small'?'small':'medium'} fish`);caught=true;break;
        }
        if(caught)break;
      }
    }
    for(const g of this.groups){
      const n=g.fish.length;g.fish=g.fish.filter(f=>f.alive);
      if(g.type!=='shark'&&!g.fish.some(f=>!f.soloKind)){
        for(const f of g.fish){f.groupId=null;f.soloMode='free';f.homeDetachCooldown=2;this.solos.push(f);}g.fish=[];
      }
      if(n&&!g.fish.length)this.scheduleReplacement();
    }
    this.groups=this.groups.filter(g=>g.fish.length);
    this.solos=this.solos.filter(f=>f.alive);
  }
  spawnRandomGroup(){
    if(this.groups.reduce((n,g)=>n+g.fish.length,0)>=POPULATION.schoolFish||this.schoolCount>=POPULATION.schools)return;
    const r=this.random();let type=r<.2?'shark':r<.6?'medium':'small';
    if(type==='shark'&&this.fishes.filter(f=>f.type==='shark').length>=3)type='small';
    const n=type==='shark'?1:type==='medium'?this.normalInt(2,4,3,.7):this.normalInt(4,7,5.5,1);
    if(this.groups.reduce((n,g)=>n+g.fish.length,0)+n>POPULATION.schoolFish||this.fishes.length+n>POPULATION.total)return;
    this.addGroup(type,n,this.width+this.between(200,400),this.between(this.top+50,this.bottom-50));
    this.emit('右侧生成新的鱼群','A new school entered from the right');
  }
  departures(){
    const removed=this.groups.filter(g=>g.x< -200&&g.state==='school');
    for(const g of removed){this.stats.departed+=g.fish.length;this.emit('鱼群从左侧消失','A school departed on the left');this.scheduleReplacement();}
    const ids=new Set(removed.map(g=>g.id));this.groups=this.groups.filter(g=>!ids.has(g.id));
    const out=this.solos.filter(f=>f.x< -200||f.x>this.width+500||f.y<this.top-500||f.y>this.bottom+500);
    this.stats.departed+=out.length;const outIds=new Set(out.map(f=>f.id));this.solos=this.solos.filter(f=>!outIds.has(f.id));
    if(this.replenish){
      const due=this.spawnQueue.filter(t=>t<=this.time);this.spawnQueue=this.spawnQueue.filter(t=>t>this.time);
      for(const t of due){
        const preyCount=this.groups.filter(g=>g.type!=='shark').length;
        if(preyCount<this.targetPreyGroups)this.spawnRandomGroup();
        if(preyCount===this.targetPreyGroups)this.targetPreyGroups=this.normalInt(4,10,7,1.8);
      }
    }
    const alive=new Set(this.fishes.map(f=>f.id));for(const f of this.fishes)if(!alive.has(f.targetId))f.targetId=null;
  }
  step(dt=FIXED_DT){
    this.time+=dt;this.updateHomes(dt);this.updateRipples(dt);this.updateMerges(dt);this.updateGroups(dt);this.updateFusions(dt);this.updateAdmissions(dt);this.groupFlow();
    const all=this.fishes.map(f=>({...f})),groups=[...this.groups];
    const updates=[...groups.flatMap(g=>g.fish.map(f=>[f,this.motion(f,g,all,dt)])),...this.solos.map(f=>[f,this.soloMotion(f,all,dt)])];
    for(const [f,v] of updates){
      Object.assign(f,v);
      const group=this.groups.find(g=>g.id===f.groupId);
      if(group?.state==='school'&&f.type!=='shark')for(const host of this.groups){
        if(host.id===group.id||!host.layers||host.state==='school'||host.state==='leaving')continue;
        const r=this.entryInnerRadius(host)+6,dx=f.x-host.ringX,dy=f.y-host.ringY;
        if(Math.hypot(dx,dy)<r)continue; // Already-present fish leave through soft avoidance, never teleport.
        const nx=dx+f.vx*dt,ny=dy+f.vy*dt;
        if(Math.hypot(nx,ny)<r){
          // Limit entry along the existing direction instead of reversing or teleporting.
          let lo=0,hi=1;for(let k=0;k<12;k++){const m=(lo+hi)/2;if(Math.hypot(dx+f.vx*dt*m,dy+f.vy*dt*m)>=r)lo=m;else hi=m;}
          f.vx*=lo;f.vy*=lo;if(f.vx>=0)f.vx=-1e-7;f.state='等待外圈';
        }
      }
      f.x+=f.vx*dt;f.y+=f.vy*dt;
    }
    this.excludePredators();
    for(const g of this.groups){
      this.measure(g);if(g.state==='school'||g.state==='leaving'){g.shield=false;continue;}
      g.shield=true;g.state='defending';
    }
    this.resolvePredation();this.departures();
    this.populationClock+=dt;if(this.populationClock>=1){this.populationClock=0;this.balanceSolos();}
  }
  excludePredators(){
    for(const f of this.fishes.filter(f=>f.type==='shark'))for(const g of this.groups)if(this.rotating(g)){
      const dx=f.x-g.ringX,dy=f.y-g.ringY,r=g.outerRadius+1;
      if(dx*dx+dy*dy<r*r){
        f.x=g.ringX-Math.sqrt(Math.max(0,r*r-dy*dy))-.01;f.vx=-Math.max(1,Math.abs(f.vx));f.angle=leftAngle(Math.atan2(f.vy,f.vx));
        const speed=Math.hypot(f.vx,f.vy);f.vx=Math.cos(f.angle)*speed;f.vy=Math.sin(f.angle)*speed;f.state='绕开防御';
      }
    }
  }
  resize(width,height,top,bottom){
    const sx=width/this.width,sy=(bottom-top)/(this.bottom-this.top);
    for(const f of this.fishes){f.x*=sx;f.y=top+(f.y-this.top)*sy;}
    for(const g of this.groups){g.ringX*=sx;g.ringY=top+(g.ringY-this.top)*sy;g.shield=false;g.stable=0;this.measure(g);}
    Object.assign(this,{width,height,top,bottom});
  }
}
