import assert from 'node:assert/strict';
import {World,RULES,INTERACTION,leftAngle,mouthHits,mouthPolygon,POPULATION} from '../assets/ecosystem/engine.js';
import {tr,stateText,groupText,fishLabel} from '../assets/ecosystem/i18n.js';
import {bodyHitsPolygon,segmentsIntersect,pointInside} from '../assets/ecosystem/collision.js';
import {bodyPathsWorld,bodyPathsLocal,closedFaces} from '../assets/ecosystem/geometry.js';
import {shapes} from '../assets/ecosystem/shapes.js';
const pi=Math.PI,delta=a=>Math.atan2(Math.sin(a-pi),Math.cos(a-pi));
export function runTests(){
 const results=[];
 const test=(name,fn)=>{fn();results.push({name,result:'PASS'});};
 const advance=(w,s)=>{for(let i=0;i<s*60;i++)w.step();};
 const empty=(options={})=>{const w=new World({loose:false,ringRate:0,replenish:false,...options});w.groups=[];w.stats={caught:0,merged:0,blocked:0,born:0,departed:0,rings:0,admissions:0,waterDefenses:0,fusions:0};return w;};
 function invariants(w){
  const fish=w.fishes,alive=new Set(fish.map(f=>f.id));assert.equal(alive.size,fish.length);
  assert.equal(w.stats.born,w.stats.caught+w.stats.departed+fish.length,'新生、捕食、离场与存量守恒');
  for(const g of w.groups){for(const f of g.fish){
   assert.equal(f.groupId,g.id);assert.ok([f.x,f.y,f.vx,f.vy].every(Number.isFinite));
   assert.ok(f.targetId===null||alive.has(f.targetId));
   if(g.state==='school'){
    assert.ok(f.vx<0,'常态水平速度必须向左');
    assert.ok(Math.abs(delta(f.angle))<=(f.type==='shark'?65:30)*pi/180+1e-9);
   }
  }if(g.shield){assert.equal(g.type,'small');assert.ok(w.ringReady(g,true));}}
 }
 test('原版分离、范围圈与矩形回归范围参数保留',()=>{
  const w=empty(),g=w.addGroup('small',5,600,480);
  assert.equal(RULES.small.separation,20);assert.equal(RULES.medium.separation,30);assert.equal(RULES.shark.vision,420);
  assert.ok(Math.abs(g.radius-82.8)<1e-9);assert.equal(g.halfW,g.radius*2.8);assert.equal(g.halfH,g.radius*1.2);
  g.fish.pop();w.measure(g);assert.ok(Math.abs(g.radius-82.8)<1e-9,'捕食不会突然缩小原有活动范围');
 });
 test('所有常态鱼连续左移，边界不反弹也不传送',()=>{
  const w=new World({loose:false,ringRate:0,scenario:'ecosystem'});
  for(let i=0;i<3600;i++){const before=new Map(w.fishes.map(f=>[f.id,f.x]));w.step();for(const f of w.fishes)if(before.has(f.id))assert.ok(f.x<before.get(f.id));if(i%60===0)invariants(w);}
 });
 test('超出原矩形范围才加强回归；群内不强制同速',()=>{
  const probe=(offset)=>{
   const w=empty(),g=w.addGroup('small',2,600,480),f=g.fish[0];
   g.x=600;g.y=480;f.x=600+offset;f.y=480;f.vx=-30;f.vy=0;f.angle=pi;
   const other={...g.fish[1],x:600,y:540,vx:-46,vy:0};
   return w.motion(f,g,[{...f},other],1/60);
  };
  const w=empty(),g=w.addGroup('small',2,600,480),mid=probe(0);
  assert.ok(probe(-g.halfW-80).vx>mid.vx,'游到群前太远时减速');
  assert.ok(probe(g.halfW+80).vx<mid.vx,'落在群后太远时加速');
  const speeds=g.fish.map(f=>Math.hypot(f.vx,f.vy));assert.ok(Math.abs(speeds[0]-speeds[1])>1);
 });
 test('鱼群离开左侧被删除，新群从右侧产生且使用新身份',()=>{
  const w=empty(),g=w.addGroup('small',1,-250,480),id=g.fish[0].id;
  w.step();assert.equal(w.fishes.length,0);assert.equal(w.stats.departed,1);
  w.spawnRandomGroup();assert.ok(w.fishes.length);assert.ok(w.fishes.every(f=>f.x>w.width&&f.id!==id));invariants(w);
 });
 test('3＋2 合群不移动或复制个体，不触发补鱼',()=>{
  const w=new World({loose:false,scenario:'merge',ringRate:0}),ids=w.fishes.map(f=>f.id),positions=w.fishes.map(f=>[f.x,f.y]);
  w.updateMerges(1.3);assert.equal(w.stats.merged,1);assert.deepEqual(w.fishes.map(f=>f.id),ids);assert.deepEqual(w.fishes.map(f=>[f.x,f.y]),positions);assert.equal(w.spawnQueue.length,0);invariants(w);
 });
 test('四只即使随机等待结束也不触发旋转',()=>{
  const w=new World({loose:false,scenario:'four',ringRate:10});for(const g of w.groups)g.orbitWait=0;
  for(let i=0;i<1800;i++){w.step();assert.ok(w.groups.every(g=>g.state==='school'&&!g.shield));}assert.equal(w.stats.rings,0);
 });
 test('没有大鱼也能随机旋转；另一随机样本可全程不转',()=>{
  const a=new World({loose:false,scenario:'orbit',seed:84}),b=new World({loose:false,scenario:'orbit',seed:4217});
  advance(a,50);advance(b,50);assert.ok(a.stats.rings>0);assert.equal(b.stats.rings,0);assert.equal(a.stats.caught,0);invariants(a);invariants(b);
 });
 test('旋转圆心固定，个体半径与角速度不同',()=>{
  const w=empty(),g=w.addGroup('small',7,650,480);assert.ok(w.beginRing(g));
  const center=[g.ringX,g.ringY],rs=g.fish.map(f=>f.orbitRadius),ws=g.fish.map(f=>f.orbitSpeed);
  assert.ok(Math.max(...rs)-Math.min(...rs)>10);assert.ok(Math.max(...ws)-Math.min(...ws)>.02);
  for(let i=0;i<300;i++){w.step();assert.deepEqual([g.ringX,g.ringY],center);}assert.ok(g.fish.some(f=>f.vx>0),'旋转是允许向右的例外');
 });
 test('五、六、八只不同半径的鱼都能形成旋转防御',()=>{
  for(const n of [5,6,8]){const w=empty({top:150,bottom:850}),g=w.addGroup('small',n,650,500);w.beginRing(g);let saw=false;for(let i=0;i<600;i++){w.step();saw ||=g.shield;}assert.ok(saw,`${n} 只需要能够成阵`);invariants(w);}
 });
 test('旋转结束后回归常态倾角并继续向左离场',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480);w.beginRing(g);advance(w,45);
  for(const f of w.fishes){assert.ok(f.vx<0);assert.ok(Math.abs(delta(f.angle))<=pi/6+1e-9);}assert.ok(!g.shield);invariants(w);
 });
 test('大鱼追逐可短暂扩大倾角，水平仍向左，随后恢复30度',()=>{
  const w=empty({top:100,bottom:900}),g=w.addGroup('shark',1,850,350),p=w.addGroup('small',1,650,550);
  const s=g.fish[0],f=p.fish[0];Object.assign(s,{x:850,y:350,vx:-50*Math.cos(28*pi/180),vy:50*Math.sin(28*pi/180),angle:pi-28*pi/180,targetId:f.id});Object.assign(f,{x:650,y:550,vx:-25,vy:0,angle:pi});
  w.step();assert.ok(s.wideRemaining>0);let maxTilt=0;for(let i=0;i<80;i++){w.step();assert.ok(s.vx<0);maxTilt=Math.max(maxTilt,Math.abs(delta(s.angle)));}assert.ok(maxTilt>pi/6,'临时倾角需要实际超过30度');assert.equal(s.wideRemaining,0);assert.ok(Math.abs(delta(s.angle))<=pi/6+1e-9);invariants(w);
 });
 test('嘴部接触旋转成员时防御阻止捕食，解除后可正常命中',()=>{
  const w=empty(),g=w.addGroup('small',5,600,480),sg=w.addGroup('shark',1,900,480),s=sg.fish[0];w.beginRing(g);
  g.fish.forEach((f,i)=>{f.orbitRadius=f.targetRadius;const a=i*2*pi/5,r=w.orbitRadiusAt(f);f.x=g.ringX+Math.cos(a)*r;f.y=g.ringY+Math.sin(a)*r;f.vx=-Math.sin(a)*40*f.orbitSign;f.vy=Math.cos(a)*40*f.orbitSign;f.angle=Math.atan2(f.vy,f.vx);});
  g.state='defending';g.shield=true;const prey=g.fish[0];Object.assign(s,{angle:pi,x:0,y:0});const poly=mouthPolygon(s);s.x=prey.x-poly.reduce((a,p)=>a+p.x,0)/3;s.y=prey.y-poly.reduce((a,p)=>a+p.y,0)/3;
  assert.ok(mouthHits(s,prey));w.resolvePredation();assert.equal(w.stats.caught,0);assert.equal(w.stats.blocked,1);
  g.shield=false;g.state='school';w.resolvePredation();assert.equal(w.stats.caught,1);assert.equal(g.fish.length,4);
 });
 test('中鱼独立活动时保持普通前进，不自发旋转',()=>{
  const w=new World({loose:false,scenario:'medium',ringRate:10});advance(w,30);assert.equal(w.stats.rings,0);invariants(w);
 });
 test('固定种子可重现完整生态',()=>{
  const a=new World({loose:false,seed:84}),b=new World({loose:false,seed:84});advance(a,20);advance(b,20);assert.deepEqual(a.fishes,b.fishes);assert.deepEqual(a.stats,b.stats);
 });
 test('多随机样本长期验证：方向、出生死亡守恒、身份、目标和人数预算',()=>{
  for(const seed of [1,84,4217]){const w=new World({loose:false,seed});for(let i=0;i<10800;i++){w.step();if(i%60===0){invariants(w);assert.ok(w.fishes.length<=64);}}assert.ok(w.stats.departed>0);assert.ok(w.stats.born>21);}
 });
 test('横竖屏尺寸变化保留身份和普通左游限制',()=>{
  const w=new World({loose:false,scenario:'orbit',ringRate:0});advance(w,1);const ids=w.fishes.map(f=>f.id);w.resize(1000,2100,600,1600);advance(w,1);assert.deepEqual(w.fishes.map(f=>f.id),ids);invariants(w);
 });

 test('水波由后方助推、前方阻滞，对大鱼不施加作用',()=>{
  const sample=(behind)=>{
   const w=empty(),g=w.addGroup('small',1,600,480),s=w.addGroup('shark',1,950,480),f=g.fish[0];
   Object.assign(f,{x:600,y:480,vx:-30,vy:0,angle:pi});w.addRipple(behind?640:560,480);w.updateRipples(.6);
   assert.equal(s.fish[0].rippleX,0);return f.rippleX;
  };
  assert.ok(sample(true)<0);assert.ok(sample(false)>0);
 });
 test('水波能实际改变前进距离而不让普通鱼掉头',()=>{
  const samples=[];
  for(const direction of ['none','behind','ahead']){
   const w=empty(),g=w.addGroup('small',1,600,480),f=g.fish[0];Object.assign(f,{x:600,y:480,vx:-30,vy:0,angle:pi});
   if(direction!=='none')w.addRipple(direction==='behind'?640:560,480);
   advance(w,1);assert.ok(f.vx<0);samples.push(f.x);
  }
  assert.ok(samples[1]<samples[0],'后方水波令鱼前进更远');assert.ok(samples[2]>samples[0],'前方水波阻碍前进');
 });
 test('水波半径有限、随扩散减弱并在到期后释放',()=>{
  const w=empty();w.addRipple(500,480);const r=w.ripples[0];r.age=.3;r.radius=r.maxRadius*.3/r.life;
  const early=w.rippleAt(r,{x:r.x+r.radius,y:r.y}).x;
  r.age=1.7;r.radius=r.maxRadius*1.7/r.life;const late=w.rippleAt(r,{x:r.x+r.radius,y:r.y}).x;
  assert.ok(early>late&&late>0);assert.equal(w.rippleAt(r,{x:r.x+400,y:r.y}).x,0);
  w.updateRipples(3);assert.equal(w.ripples.length,0);
 });
 test('三次前方水波可触发五只及以上小鱼防御',()=>{
  const w=empty(),g=w.addGroup('small',7,650,480);
  g.fish.forEach((f,i)=>Object.assign(f,{x:650+(i-3)*10,y:480+(i%3-1)*10,vx:-28,vy:0,angle:pi}));w.measure(g);
  for(let i=0;i<600;i++){if(i===0||i===40||i===80)w.addRipple(g.x-50,g.y);w.step();}
  assert.equal(w.stats.waterDefenses,1);assert.ok(g.shield);invariants(w);
 });
 test('四只受到连续水波仍不产生防御',()=>{
  const w=empty(),g=w.addGroup('small',4,650,480);
  g.fish.forEach((f,i)=>Object.assign(f,{x:650+i*6,y:480+i*4,vx:-28,vy:0,angle:pi}));w.measure(g);
  for(let i=0;i<300;i++){if(i%40===0)w.addRipple(g.x-45,g.y);w.step();}
  assert.equal(w.stats.waterDefenses,0);assert.equal(g.state,'school');invariants(w);
 });
 test('吸收小鱼和中鱼不瞬移、不复制，最多接纳三群',()=>{
  const w=empty(),host=w.addGroup('small',6,600,480);w.beginRing(host);const ids=new Set(w.fishes.map(f=>f.id));
  for(let k=0;k<3;k++){
   const incoming=w.addGroup(k===1?'medium':'small',3,780,480);
   const before=incoming.fish.map(f=>[f.id,f.x,f.y]);assert.ok(w.tryAdmission(host,incoming));
   for(const [id,x,y] of before){ids.add(id);const f=host.fish.find(f=>f.id===id);assert.equal(f.x,x);assert.equal(f.y,y);assert.ok(f.ringLayer>=1&&f.ringLayer<=host.layerCount);}
  }
  assert.equal(host.admissions,3);assert.ok(host.ringRemaining>=15&&host.ringRemaining<=25);
  const extra=w.addGroup('medium',2,790,480);assert.ok(!w.tryAdmission(host,extra));
  assert.equal(new Set(host.fish.map(f=>f.id)).size,ids.size);assert.equal(w.spawnQueue.length,0);
  const old=host.outerRadius;advance(w,2);assert.ok(host.outerRadius>old);invariants(w);
 });
 test('达到三次吸收后15—25秒开始散开，保留每条鱼并分回各群',()=>{
  const w=empty({top:100,bottom:900}),host=w.addGroup('small',6,600,480);w.beginRing(host);
  for(let k=0;k<3;k++)w.tryAdmission(host,w.addGroup(k===1?'medium':'small',2,780,480));
  const deadline=host.ringRemaining,ids=w.fishes.map(f=>f.id).sort((a,b)=>a-b);
  advance(w,Math.floor(deadline)-1);assert.ok(host.state!=='leaving');
  advance(w,2);assert.equal(host.state,'leaving');
  const delays=host.fish.map(f=>f.releaseDelay);assert.ok(Math.max(...delays)-Math.min(...delays)>.5);
  advance(w,8);assert.ok(w.groups.every(g=>g.state==='school'));assert.deepEqual(w.fishes.map(f=>f.id).sort((a,b)=>a-b),ids);
  assert.ok(w.groups.some(g=>g.type==='medium'));invariants(w);
 });
 test('旋转速度受限，个体半径增长是渐变且圆心不移动',()=>{
  const w=empty(),g=w.addGroup('small',6,650,480);w.beginRing(g);const center=[g.ringX,g.ringY];
  for(let i=0;i<900;i++){const speeds=new Map(g.fish.map(f=>[f.id,Math.hypot(f.vx,f.vy)]));w.step();
   for(const f of g.fish){const v=Math.hypot(f.vx,f.vy);assert.ok(v<=69);assert.ok(Math.abs(v-speeds.get(f.id))<=18/60+.002);}
   assert.deepEqual([g.ringX,g.ringY],center);
  }
 });
 test('未加入的鱼群不能从外围穿入受保护内侧',()=>{
  const w=empty(),host=w.addGroup('small',6,600,480);w.beginRing(host);host.admissions=3;
  const ext=w.addGroup('medium',3,950,480);ext.fish.forEach((f,i)=>Object.assign(f,{x:930+i*20,y:480+i*5,vx:-45,vy:0,angle:pi}));
  for(let i=0;i<900;i++){w.step();for(const f of ext.fish)assert.ok(Math.hypot(f.x-host.ringX,f.y-host.ringY)>=w.entryInnerRadius(host)+5.9);}
  assert.equal(ext.state,'school');invariants(w);
 });
 test('动态分层演示能吸收新群、倒计时、散开并最终全部离场',()=>{
  const w=new World({loose:false,scenario:'layers',seed:84,ringRate:0});advance(w,100);
  assert.ok(w.stats.admissions>=1&&w.stats.admissions<=3);assert.equal(w.fishes.length,0);invariants(w);
 });
 test('英文状态、事件与详细标注没有混入中文',()=>{
  assert.equal(groupText('school',false),'前进');assert.equal(groupText('school',true),'Move');
  for(const key of ['core','join','outer','remaining','admitted','hint_water','hint_layers'])assert.ok(!/[\u3400-\u9fff]/.test(tr(key,true)));
  const w=new World({loose:false,scenario:'layers',seed:84,ringRate:0});for(let i=0;i<4000;i++){w.step();for(const g of w.groups)for(const f of g.fish)assert.ok(!/[\u3400-\u9fff]/.test(stateText(f.state,true)));for(const event of w.events)assert.ok(!/[\u3400-\u9fff]/.test(event.en));}
 });
 test('密集点击保持波数、鱼数和力的上限',()=>{
  const w=new World({loose:false,seed:84,ringRate:0});for(let i=0;i<3600;i++){
   w.addRipple(600+Math.sin(i)*80,480);w.step();assert.ok(w.ripples.length<=INTERACTION.maxRipples);
   for(const f of w.fishes)assert.ok(Math.hypot(f.rippleX||0,f.rippleY||0)<=70.001);
   if(i%60===0)invariants(w);assert.ok(w.fishes.length<=64);
  }
 });


 test('层数随实际鱼群数从一层增加到四层，每层人数与半径有差异',()=>{
  const w=empty({top:100,bottom:1000}),host=w.addGroup('small',6,650,550);w.beginRing(host);
  assert.equal(host.layers.length,1);
  for(let i=0;i<3;i++){w.tryAdmission(host,w.addGroup(i===1?'medium':'small',5,800,550));assert.equal(host.layers.length,i+2);}
  assert.equal(host.layerCount,4);assert.equal(host.layerCounts.reduce((a,b)=>a+b,0),host.fish.length);
  assert.ok(host.layerCounts[3]>host.layerCounts[0],'外层容纳更多成员');
  for(let layer=1;layer<=4;layer++){
   const rs=host.fish.filter(f=>f.ringLayer===layer).map(f=>f.targetRadius);
   if(rs.length>1)assert.ok(Math.max(...rs)-Math.min(...rs)>1,'同一层不应具有相同半径');
  }invariants(w);
 });
 test('一层允许暂时游出偏好范围，远离时有柔性回归力',()=>{
  const w=empty(),g=w.addGroup('small',6,650,480);w.beginRing(g);
  const f=g.fish[0],r=g.layers[0];Object.assign(f,{x:g.ringX+r+55,y:g.ringY,angle:pi/2,vx:0,vy:42});
  const before=f.x;w.step();assert.ok(f.x>g.ringX+r,'不得硬夹回圈内');assert.ok(Math.abs(f.x-before)<2,'不得瞬移');
  const proposed=w.orbitMotion(f,g,w.fishes,1/60);assert.ok(proposed.vx<0,'外出后逐步向圆心偏转');
 });
 test('旋转提速但限幅，单层存在速度变化且能高于旧版慢速',()=>{
  const w=empty(),g=w.addGroup('small',7,650,480);w.beginRing(g);let max=0,min=Infinity;
  for(let i=0;i<900;i++){w.step();for(const f of g.fish){const v=Math.hypot(f.vx,f.vy);max=Math.max(max,v);min=Math.min(min,v);assert.ok(v<=69);}}
  assert.ok(max>46);assert.ok(max-min>8);
 });
 test('旋转群融合突破普通补充上限，计时为实际鱼群数乘6秒',()=>{
  const w=empty({top:100,bottom:1000}),a=w.addGroup('small',6,560,550),b=w.addGroup('small',6,650,550);w.beginRing(a);w.beginRing(b);
  for(const host of [a,b])for(let i=0;i<3;i++)assert.ok(w.tryAdmission(host,w.addGroup('small',1,800+i*5,550)));
  const ids=w.fishes.map(f=>f.id),positions=w.fishes.map(f=>[f.x,f.y]),center=[a.ringX,a.ringY];
  assert.equal(a.admissions,3);assert.equal(b.admissions,3);assert.ok(w.fuseRings(a,b));
  assert.equal(a.layerCount,8);assert.equal(a.ringRemaining,48);assert.equal(w.stats.fusions,1);
  assert.deepEqual(w.fishes.map(f=>f.id),ids);assert.deepEqual(w.fishes.map(f=>[f.x,f.y]),positions);assert.deepEqual([a.ringX,a.ringY],center);
  assert.ok(!w.tryAdmission(a,w.addGroup('small',1,900,550)),'普通加入仍遵守三次上限');invariants(w);
 });
 test('靠近的旋转群经过短暂接近后自动融合并按群数倒计时',()=>{
  const w=new World({loose:false,scenario:'fusion',seed:84,ringRate:0});advance(w,2);
  assert.equal(w.stats.fusions,1);assert.equal(w.groups.length,1);assert.equal(w.groups[0].layerCount,2);
  assert.ok(w.groups[0].ringRemaining>10&&w.groups[0].ringRemaining<=12);advance(w,45);assert.equal(w.fishes.length,0);invariants(w);
 });
 test('嘴部三角形的原始路径和变换保持不变',()=>{
  const s={x:200,y:300,angle:pi/3},mouth=mouthPolygon(s),original=shapes.shark.mouth;
  mouth.forEach((p,i)=>{assert.equal(p.x,s.x+original[i][0]*Math.cos(s.angle)-original[i][1]*Math.sin(s.angle));assert.equal(p.y,s.y+original[i][0]*Math.sin(s.angle)+original[i][1]*Math.cos(s.angle));});
 });
 const box=(x,y,h=.12)=>[{x:x-h,y:y-h},{x:x+h,y:y-h},{x:x+h,y:y+h},{x:x-h,y:y+h}];
 test('鱼鳍与尾部接触可以命中，即使鱼中心在嘴部外',()=>{
  for(const type of ['small','medium']){
   const f={id:3,type,x:100,y:100,angle:.7,state:'前进'},path=bodyPathsWorld(f,1.2)[0];
   for(const i of [0,5,6]){const region=box(path[i].x,path[i].y);assert.ok(!pointInside({x:f.x,y:f.y},region));assert.ok(bodyHitsPolygon(f,region,1.2));}
  }
 });
 test('线段穿过嘴部而所有原顶点都在嘴外时也能命中',()=>{
  const f={id:2,type:'medium',x:0,y:0,angle:0,state:'前进'},path=bodyPathsWorld(f,0)[0];
  const region=box((path[0].x+path[1].x)/2,(path[0].y+path[1].y)/2,.05);
  assert.ok(path.every(p=>!pointInside(p,region)));assert.ok(bodyHitsPolygon(f,region,0,0));
  assert.ok(segmentsIntersect({x:-2,y:0},{x:2,y:0},{x:0,y:-2},{x:0,y:2}));
 });
 test('嘴部完全处于鱼身封闭区域内也能命中',()=>{
  const f={id:1,type:'small',x:100,y:100,angle:.2,state:'前进'},path=bodyPathsWorld(f,.8)[0];
  for(const indices of [[0,1,2],[0,1,4],[4,5,6]]){
   const x=indices.reduce((s,i)=>s+path[i].x,0)/3,y=indices.reduce((s,i)=>s+path[i].y,0)/3;
   assert.ok(bodyHitsPolygon(f,box(x,y,.03),.8,0));
  }
 });
 test('靠近但未接触鱼身时不因旧圆形近似误判',()=>{
  const f={id:0,type:'small',x:0,y:0,angle:0,state:'前进'};
  assert.ok(!bodyHitsPolygon(f,box(0,14,.1),0));assert.ok(!bodyHitsPolygon(f,box(0,100,.1),0));
 });
 test('绘制与碰撞共用相同全身坐标，包括摆尾与旋转',()=>{
  const f={id:7,type:'medium',x:70,y:80,angle:.9,state:'突窜'},time=2.3,local=bodyPathsLocal(f,time),world=bodyPathsWorld(f,time);
  local.forEach((p,i)=>p.forEach(([x,y],j)=>{assert.equal(world[i][j].x,f.x+x*Math.cos(f.angle)-y*Math.sin(f.angle));assert.equal(world[i][j].y,f.y+x*Math.sin(f.angle)+y*Math.cos(f.angle));}));
  assert.ok(closedFaces.small[0].length>=3);
 });


 test('旋转半径按原始基准放大1.3倍，所有层均可柔性外出',()=>{
  const w=empty({top:100,bottom:1000}),g=w.addGroup('small',6,650,550);w.beginRing(g);
  assert.ok(Math.abs(g.outerRadius-127.4)<1e-8);
  w.tryAdmission(g,w.addGroup('small',4,820,550));advance(w,2);
  const f=g.fish.find(f=>f.ringLayer===2),r=g.outerRadius;
  Object.assign(f,{x:g.ringX+r+55,y:g.ringY,vx:0,vy:42,angle:pi/2});w.step();assert.ok(f.x>g.ringX+r,'多层也不硬夹回圈内');
 });
 test('开始旋转立即防御，不再要求先到达指定层或稳定计时',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480),sg=w.addGroup('shark',1,900,480),s=sg.fish[0],p=g.fish[0];w.beginRing(g);
  Object.assign(s,{angle:pi,x:0,y:0});const poly=mouthPolygon(s);s.x=p.x-poly.reduce((n,p)=>n+p.x,0)/3;s.y=p.y-poly.reduce((n,p)=>n+p.y,0)/3;
  assert.ok(mouthHits(s,p));assert.ok(w.isProtected(g,p));w.resolvePredation();assert.equal(w.stats.caught,0);
 });
 test('大鱼按位置点不能进入旋转圈，并保持向左运动',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480),sg=w.addGroup('shark',1,800,480),s=sg.fish[0];w.beginRing(g);
  Object.assign(s,{x:g.ringX,y:g.ringY});w.excludePredators();assert.ok(Math.hypot(s.x-g.ringX,s.y-g.ringY)>g.outerRadius);assert.ok(s.vx<0);
  for(let i=0;i<300;i++){w.step();if(w.rotating(g))assert.ok(Math.hypot(s.x-g.ringX,s.y-g.ringY)>=g.outerRadius);}
 });
 test('计时结束后检查较大后方区域，有大鱼继续，无大鱼才散开',()=>{
  const w=empty({top:100,bottom:1000}),g=w.addGroup('small',5,650,550),sg=w.addGroup('shark',1,1050,550),s=sg.fish[0];w.beginRing(g);
  Object.assign(s,{x:g.ringX+g.outerRadius+300,y:g.ringY});assert.ok(w.dangerNear(g));assert.equal(w.endRing(g),false);assert.ok(w.rotating(g));
  s.x=g.ringX+g.outerRadius+1000;assert.ok(!w.dangerNear(g));assert.equal(w.endRing(g),true);assert.equal(g.state,'leaving');
 });
 test('零散鱼的初始数量为鱼群数2—2.5倍，分类近似1:1:2',()=>{
  const w=new World({seed:84,loose:true}),p=w.populationStats();
  assert.ok(p.ratio>=2&&p.ratio<=2.5);assert.ok(Math.abs(p.loner-p.solos*.25)<=1);assert.ok(Math.abs(p.home-p.solos*.25)<=1);assert.ok(Math.abs(p.playful-p.solos*.5)<=1);
  assert.ok(w.solos.every(f=>f.groupId===null));assert.equal(p.schools,5);
 });
 test('独行小鱼始终独立，速度随机并不超过普通上限的1.2倍',()=>{
  const w=empty(),g=w.addGroup('small',4,650,480),f=w.addSolo('loner',g.x,g.y),speeds=[];w.loose=false;
  for(let i=0;i<900;i++){w.step();assert.equal(f.groupId,null);assert.ok(Math.hypot(f.vx,f.vy)<=POPULATION.soloSpeedCap+.001);if(i%60===0)speeds.push(Math.hypot(f.vx,f.vy));}
  assert.ok(Math.max(...speeds)-Math.min(...speeds)>5);assert.ok(!w.attachHome(f,g));
 });
 test('寻家小鱼按圆区加入、不追踪，超出普通矩形后重新独立',()=>{
  const w=empty(),g=w.addGroup('medium',4,650,480),f=w.addSolo('home',g.x+g.radius*.7,g.y),before=w.schoolCount;
  w.updateHomes(0);assert.equal(f.groupId,g.id);assert.equal(w.schoolCount,before);assert.ok(!w.solos.includes(f));
  f.x=g.x+g.halfW*4;w.updateHomes(.1);assert.equal(f.groupId,null);assert.ok(w.solos.includes(f));assert.equal(w.schoolCount,before);
  const far=w.addSolo('home',g.x-g.radius-40,g.y);far.soloAngle=pi;const v=w.soloMotion(far,w.fishes,1/60);assert.ok(v.vx<0,'不能主动回头追群');
 });
 test('单独小鱼在矩形里但圆区外不会加入',()=>{
  const w=empty(),g=w.addGroup('small',4,650,480),f=w.addSolo('home',g.x+g.radius*1.5,g.y);
  assert.ok(Math.abs(f.x-g.x)<g.halfW);w.updateHomes(0);assert.equal(f.groupId,null);
 });
 test('寻家小鱼入旋转群不增加层数，并立即受保护',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480);w.beginRing(g);const f=w.addSolo('home',g.ringX,g.ringY),count=g.layerCount;
  w.updateHomes(0);assert.equal(f.groupId,g.id);assert.equal(g.layerCount,count);assert.ok(w.isProtected(g,f));
 });
 test('贪玩小鱼陪转但不入群，可以向右运动且获得防御',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480);w.beginRing(g);const f=w.addSolo('playful',g.ringX,g.ringY+g.outerRadius+45);
  f.playTargetId=g.id;g.orbitSign=-1;f.soloTargetSpeed=45;f.angle=0;f.vx=35;f.vy=0;
  const v=w.soloMotion(f,w.fishes,1/60);assert.ok(v.vx>0);assert.equal(f.groupId,null);assert.equal(f.soloMode,'companion');assert.ok(w.isProtected(null,f));assert.equal(w.schoolCount,1);
  assert.ok(Math.hypot(v.vx,v.vy)<=POPULATION.soloSpeedCap);
 });
 test('贪玩小鱼对等距离左侧旋转目标有更高选择概率',()=>{
  let left=0,right=0;
  for(let seed=1;seed<=80;seed++){
   const w=empty({seed}),a=w.addGroup('small',5,400,480),b=w.addGroup('small',5,900,480);w.beginRing(a);w.beginRing(b);
   a.ringX=400;a.ringY=480;b.ringX=900;b.ringY=480;const f=w.addSolo('playful',650,480);w.soloMotion(f,w.fishes,1/60);
   if(f.playTargetId===a.id)left++;else right++;
  }assert.ok(left>right*1.5);
 });
 test('零散小鱼可以被捕食，陪转的小鱼则不能被捕食',()=>{
  const w=empty(),sg=w.addGroup('shark',1,850,480),s=sg.fish[0],f=w.addSolo('loner',700,480);Object.assign(s,{angle:pi,x:0,y:0});const poly=mouthPolygon(s);s.x=f.x-poly.reduce((n,p)=>n+p.x,0)/3;s.y=f.y-poly.reduce((n,p)=>n+p.y,0)/3;
  assert.ok(mouthHits(s,f));w.resolvePredation();assert.equal(w.stats.caught,1);assert.ok(!w.solos.includes(f));
  const g=w.addGroup('small',5,650,480);w.beginRing(g);const p=w.addSolo('playful',g.ringX,g.ringY+g.outerRadius+40);p.playTargetId=g.id;p.soloMode='companion';
  s.x=p.x-poly.reduce((n,p)=>n+p.x,0)/3;s.y=p.y-poly.reduce((n,p)=>n+p.y,0)/3;s.eatCooldown=0;w.resolvePredation();assert.equal(w.stats.caught,1);assert.ok(w.solos.includes(p));
 });
 test('中鱼群散开后寻家成员不会变成一个新鱼群',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480),m=w.addGroup('medium',3,850,480),f=w.addSolo('home',m.x,m.y);w.attachHome(f,m);w.beginRing(g);w.tryAdmission(g,m);
  const before=w.schoolCount;w.endRing(g);advance(w,8);assert.equal(w.schoolCount,before);assert.ok(w.fishes.includes(f));assert.equal(new Set(w.fishes.map(f=>f.id)).size,w.fishes.length);
 });
 test('含零散小鱼的长期运行保持身份、出生死亡守恒与总量预算',()=>{
  const w=new World({seed:84,loose:true});let inside=0,total=0;
  for(let i=0;i<10800;i++){
   w.step();if(i%60===0){
    const fish=w.fishes,ids=new Set(fish.map(f=>f.id)),p=w.populationStats();assert.equal(ids.size,fish.length);assert.equal(w.stats.born,w.stats.caught+w.stats.departed+fish.length);assert.ok(fish.length<=POPULATION.total);assert.ok(p.schools<=POPULATION.schools);
    for(const f of w.solos){assert.equal(f.groupId,null);assert.ok([f.x,f.y,f.vx,f.vy].every(Number.isFinite));if(f.soloKind==='loner'||f.soloKind==='playful')assert.ok(Math.hypot(f.vx,f.vy)<=POPULATION.soloSpeedCap+.01);}
    for(const g of w.groups)if(w.rotating(g))for(const s of fish.filter(f=>f.type==='shark'))assert.ok(Math.hypot(s.x-g.ringX,s.y-g.ringY)>=g.outerRadius);
    if(p.ratio>=2&&p.ratio<=2.5)inside++;total++;
   }
  }assert.ok(inside/total>.65,'大多数采样时间维持2—2.5倍，出入场允许过渡');
 });


 test('普通鱼在上下软边界附近逐渐回弹，不进行位置夹取',()=>{
  const w=empty(),g=w.addGroup('small',1,650,480),f=g.fish[0];
  Object.assign(f,{x:650,y:w.top+8,vx:-32,vy:-15,angle:Math.atan2(-15,-32)});const before=f.y;
  w.step();assert.ok(Math.abs(f.y-before)<1,'不得瞬移');
  for(let i=0;i<180;i++)w.step();assert.ok(f.vy>0,'上方应自然回转');
  Object.assign(f,{y:w.bottom-8,vy:15,angle:Math.atan2(15,f.vx)});
  for(let i=0;i<180;i++)w.step();assert.ok(f.vy<0,'下方应自然回转');
 });
 test('旋转在标题区域和下方越界时不受普通边界推回',()=>{
  const a=empty({top:300,bottom:700}),b=empty({top:300,bottom:700});
  const ga=a.addGroup('small',5,650,500),gb=b.addGroup('small',5,650,500);a.beginRing(ga);b.beginRing(gb);
  const fa=ga.fish[0],fb=gb.fish[0];Object.assign(fa,{x:600,y:240});Object.assign(fb,{x:600,y:240});
  b.top= -1000;b.bottom=2000;
  const va=a.motion(fa,ga,a.fishes,1/60),vb=b.motion(fb,gb,b.fishes,1/60);assert.deepEqual(va,vb,'旋转速度不应取决于普通上下边界');
 });
 test('散开后边界回归力逐渐恢复，不突然排斥标题区中的鱼',()=>{
  const w=empty(),g=w.addGroup('small',5,650,480);w.beginRing(g);w.endRing(g);w.finishRelease(g);
  const f=w.fishes[0];f.y=w.top-100;f.vy= -10;assert.equal(f.boundaryRecovery,8);
  const early=w.verticalReturn(f);assert.equal(early,0);f.boundaryRecovery=4;const mid=w.verticalReturn(f);f.boundaryRecovery=0;const full=w.verticalReturn(f);
  assert.ok(mid>early&&full>mid&&full<=12);
 });


 test('普通鱼群和大鱼的范围圈重叠后逐渐分开，而不是位置跳变',()=>{
  for(const [ta,tb] of [['small','small'],['small','medium'],['medium','shark'],['shark','shark']]){
   function setup(control){
    const w=empty({top:100,bottom:1000}),a=w.addGroup(ta,ta==='shark'?1:4,650,500),b=w.addGroup(tb,tb==='shark'?1:4,650,535);
    for(const [g,y] of [[a,500],[b,535]]){
     g.cooldown=20;g.fish.forEach((f,i)=>Object.assign(f,{x:650+(i-(g.fish.length-1)/2)*15,y:y+(i%2?3:-3),vx:-35,vy:0,angle:pi,eatCooldown:1000}));w.measure(g);
    }
    if(control)w.groupFlow=function(){for(const f of this.fishes)f.flow=0;for(const g of this.groups){g.circlePushX=0;g.circlePushY=0;}};
    return {w,a,b};
   }
   const active=setup(false),control=setup(true);
   for(let i=0;i<120;i++){
    const before=new Map(active.w.fishes.map(f=>[f.id,{x:f.x,y:f.y}]));active.w.step();control.w.step();
    for(const f of active.w.fishes){const p=before.get(f.id);assert.ok(Math.hypot(f.x-p.x,f.y-p.y)<2,'只施加加速度，不瞬移');assert.ok(f.vx<0);}
   }
   assert.ok(Math.abs(active.b.y-active.a.y)>Math.abs(control.b.y-control.a.y)+2,`${ta}/${tb} 圆应产生实际分离`);
  }
 });
 test('没有重叠的范围圈不施加互斥力，旋转中心仍保持固定',()=>{
  const w=empty({top:100,bottom:1000}),a=w.addGroup('medium',3,250,500),b=w.addGroup('shark',1,1000,500);w.groupFlow();
  assert.equal(a.circlePushX,0);assert.equal(a.circlePushY,0);assert.equal(b.circlePushX,0);assert.equal(b.circlePushY,0);
  const ring=w.addGroup('small',6,650,500);w.beginRing(ring);const center=[ring.ringX,ring.ringY];advance(w,2);assert.deepEqual([ring.ringX,ring.ringY],center);
 });
 test('散鱼目标限制为鱼群数2—2.5倍，退场调度不重复驱逐多余成员',()=>{
  const w=new World({seed:84,loose:true}),p=w.populationStats();assert.ok(p.ratio>=2&&p.ratio<=2.5);
  for(let i=0;i<10;i++)w.addSolo('loner',100+i*10,480);
  w.balanceSolos();const first=w.solos.filter(f=>f.retiring).length;w.balanceSolos();assert.equal(w.solos.filter(f=>f.retiring).length,first,'已安排退场的数量必须扣除');
  assert.ok(w.soloTarget>=w.schoolCount*2&&w.soloTarget<=w.schoolCount*2.5);
 });
 test('详细模式的个体状态只显示一个简短词语',()=>{
  const cases=[{type:'small',state:'前进'},{type:'shark',state:'前进'},{type:'shark',state:'追逐'},{type:'small',state:'水波阻滞'},{type:'small',state:'旋转防御'},{type:'small',state:'陪伴旋转',soloKind:'playful'},{type:'small',state:'随遇而安',soloKind:'home'},{type:'small',state:'前进',soloKind:'loner'}];
  for(const f of cases){assert.ok(fishLabel(f,false).length<=2);assert.ok(fishLabel(f,true).length<=7);assert.ok(!fishLabel(f,false).includes(' · '));}
  assert.equal(fishLabel({type:'shark',state:'突窜'},false),'捕食');assert.equal(fishLabel({type:'small',state:'贪玩探索',soloKind:'playful'},false),'玩耍');
 });


 test('玩耍小鱼随机选择圈外陪转或最外层，选择分布不是固定轨道',()=>{
  let outer=0,outside=0;const radii=[];
  for(let seed=1;seed<=100;seed++){
   const w=empty({seed}),g=w.addGroup('small',6,650,480);w.beginRing(g);const f=w.addSolo('playful',g.ringX+g.outerRadius+40,g.ringY);f.playTargetId=g.id;
   const before=w.schoolCount,layers=g.layerCount,ads=g.admissions,p=w.playfulOrbit(f,g,1/60);
   if(f.playPlacement==='outer'){outer++;radii.push(p.radius/g.outerRadius);assert.ok(p.radius>g.outerRadius*.5&&p.radius<g.outerRadius);}
   else {outside++;assert.ok(p.radius>g.outerRadius);}
   assert.equal(f.groupId,null);assert.equal(w.schoolCount,before);assert.equal(g.layerCount,layers);assert.equal(g.admissions,ads);
  }
  assert.ok(outer>25&&outside>25);assert.ok(Math.max(...radii)-Math.min(...radii)>.15);
 });
 test('最外层玩耍小鱼实际汇入旋转，但保持散鱼身份并受保护',()=>{
  const w=empty(),g=w.addGroup('small',6,650,480);w.beginRing(g);g.ringRemaining=100;
  const f=w.addSolo('playful',g.ringX+g.outerRadius+30,g.ringY);Object.assign(f,{playTargetId:g.id,playPlacementHost:g.id,playPlacement:'outer',playFraction:.5,playChoiceRemaining:100,soloTargetSpeed:42,soloDecision:100});
  const n=g.fish.length;advance(w,15);const d=Math.hypot(f.x-g.ringX,f.y-g.ringY);
  assert.ok(d<g.outerRadius&&d>g.outerRadius*.5);assert.equal(f.groupId,null);assert.ok(w.solos.includes(f));assert.equal(g.fish.length,n);assert.equal(f.soloMode,'companion');assert.ok(w.isProtected(null,f));
  assert.ok(Math.hypot(f.vx,f.vy)<=POPULATION.soloSpeedCap);
 });
 test('多层旋转时玩耍小鱼目标落在最外层，半径选择保持一段时间',()=>{
  const w=empty(),g=w.addGroup('small',6,650,480);w.beginRing(g);for(let i=0;i<3;i++)w.tryAdmission(g,w.addGroup('small',3,820,480));advance(w,2);
  const f=w.addSolo('playful',g.ringX+g.outerRadius+35,g.ringY);Object.assign(f,{playTargetId:g.id,playPlacementHost:g.id,playPlacement:'outer',playFraction:.6,playChoiceRemaining:10});
  const p=w.playfulOrbit(f,g,1/60);assert.ok(p.radius>g.layers[g.layers.length-2]&&p.radius<g.outerRadius);
  const fraction=f.playFraction;for(let i=0;i<60;i++)w.playfulOrbit(f,g,1/60);assert.equal(f.playFraction,fraction);assert.equal(f.playPlacement,'outer');
 });

 return results;
}
export const results=runTests();
console.log(JSON.stringify({behaviorChecks:results.length}));
