import {shapes} from './shapes.js';
import {bodyPathsWorld,closedFaces} from './geometry.js';
const EPS=1e-8;
const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
function onSegment(p,a,b){return Math.abs(cross(a,b,p))<EPS&&p.x>=Math.min(a.x,b.x)-EPS&&p.x<=Math.max(a.x,b.x)+EPS&&p.y>=Math.min(a.y,b.y)-EPS&&p.y<=Math.max(a.y,b.y)+EPS;}
export function segmentsIntersect(a,b,c,d){
  const abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
  return ((abC>EPS&&abD< -EPS||abC< -EPS&&abD>EPS)&&(cdA>EPS&&cdB< -EPS||cdA< -EPS&&cdB>EPS))||
    onSegment(a,c,d)||onSegment(b,c,d)||onSegment(c,a,b)||onSegment(d,a,b);
}
function pointDistance(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);
}
export function pointInside(p,poly){
  let hit=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];if(onSegment(p,a,b))return true;
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
  }
  return hit;
}
export function bodyHitsPolygon(f,poly,time=0,strokeRadius=.85){
  const paths=bodyPathsWorld(f,time),shape=shapes[f.type];
  for(let p=0;p<paths.length;p++){
    const path=paths[p],edges=shape.close[p]?path.length:path.length-1;
    if(path.some(v=>pointInside(v,poly)))return true;
    for(let i=0;i<edges;i++){
      const a=path[i],b=path[(i+1)%path.length];
      for(let j=0;j<poly.length;j++){
        const c=poly[j],d=poly[(j+1)%poly.length];
        if(segmentsIntersect(a,b,c,d))return true;
        // Match the drawn 1.7-unit body stroke; the mouth polygon is unchanged.
        if(strokeRadius>0&&Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b))<=strokeRadius)return true;
      }
    }
    for(const face of closedFaces[f.type][p]){
      const outline=face.map(i=>path[i]);
      if(poly.some(v=>pointInside(v,outline)))return true;
    }
  }
  return false;
}
