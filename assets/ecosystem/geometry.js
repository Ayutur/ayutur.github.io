import {shapes} from './shapes.js';

// Drawing and collision use exactly the same flexed body paths.
export function bodyPathsLocal(f,time=0){
  const state=f.state||'',beat=Math.sin(time*(state.includes('突窜')||state.includes('避让')?13:7)+(f.id||0))*2.2;
  return shapes[f.type].paths.map(path=>path.map(([x,y])=>[x,y+beat*Math.max(0,-x)/(f.type==='shark'?95:35)]));
}
export function bodyPathsWorld(f,time=0){
  const c=Math.cos(f.angle),s=Math.sin(f.angle);
  return bodyPathsLocal(f,time).map(path=>path.map(([x,y])=>({x:f.x+x*c-y*s,y:f.y+x*s+y*c})));
}

// The source drawings contain closed triangles inside otherwise open polylines.
// Recover those faces once; do not fill an artificial convex hull around the fish.
export const closedFaces=Object.fromEntries(Object.entries(shapes).map(([type,shape])=>[
  type,shape.paths.map((path,p)=>{
    const loops=[],seen=new Map();
    for(let i=0;i<path.length;i++){
      const key=path[i].join(',');
      // Keep earlier edges: the last connector may close the central body face.
      for(const start of seen.get(key)||[])if(i-start>=3)loops.push(Array.from({length:i-start},(_,j)=>start+j));
      if(!seen.has(key))seen.set(key,[]);seen.get(key).push(i);
    }
    if(shape.close[p]&&path.length>=3)loops.push(path.map((_,i)=>i));
    return loops;
  })
]));
