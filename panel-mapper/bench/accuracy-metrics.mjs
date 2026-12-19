// RA-01: independent truth scoring. All coordinates are displayed trim-normalized.
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const signed=p=>p.reduce((s,a,i)=>s+a[0]*p[(i+1)%p.length][1]-a[1]*p[(i+1)%p.length][0],0)/2;
const area=p=>Math.abs(signed(p));
const eps=1e-10;
const inside=(p,a,b,c)=>cross(a,b,p)>=-eps&&cross(b,c,p)>=-eps&&cross(c,a,p)>=-eps;
export function triangles(poly){
  if(!Array.isArray(poly)||poly.length<3||poly.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<-eps||v>1+eps)))throw Error("Invalid normalized polygon");
  let p=signed(poly)<0?[...poly].reverse():[...poly],out=[];
  // Reject self-crossing polygons, repeated vertices and degenerate edges.
  for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
    if(Math.hypot(p[i][0]-p[j][0],p[i][1]-p[j][1])<eps)throw Error("Repeated polygon vertex");
    if(j===i+1||i===0&&j===p.length-1)continue;
    const a=p[i],b=p[(i+1)%p.length],c=p[j],d=p[(j+1)%p.length];
    if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)throw Error("Self-crossing polygon");
  }
  while(p.length>3){
    const i=p.findIndex((b,i)=>{
      const a=p[(i+p.length-1)%p.length],c=p[(i+1)%p.length];
      return cross(a,b,c)>eps&&!p.some((q,j)=>j!==i&&q!==a&&q!==c&&inside(q,a,b,c));
    });
    if(i<0)throw Error("Non-simple or degenerate polygon");
    out.push([p[(i+p.length-1)%p.length],p[i],p[(i+1)%p.length]]);p.splice(i,1);
  }
  if(area(p)<=eps)throw Error("Degenerate polygon");
  out.push(p);return out;
}
function clip(subject,triangle){
  let result=subject;
  for(let j=0;j<3;j++){
    const a=triangle[j],b=triangle[(j+1)%3],prev=result;result=[];
    for(let i=0;i<prev.length;i++){
      const p=prev[i],q=prev[(i+1)%prev.length],u=cross(a,b,p),v=cross(a,b,q),ip=u>=-eps,iq=v>=-eps;
      if(ip)result.push(p);
      if(ip!==iq){const t=u/(u-v);result.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}
    }
  }
  return result;
}
export function polygonIoU(a,b){
  const A=triangles(a),B=triangles(b);
  const overlap=A.reduce((s,t)=>s+B.reduce((v,u)=>v+area(clip(t,u)),0),0);
  return Math.max(0,Math.min(1,overlap/(area(a)+area(b)-overlap)));
}
export const rectangle=({x,y,w,h})=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const box=p=>[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];
const quantile=(a,q)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),i=(s.length-1)*q;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1);};
const stats=a=>({n:a.length,median:quantile(a,.5),p10:quantile(a,.1),p95:quantile(a,.95),max:a.length?Math.max(...a):null});
const ratio=(a,b)=>b?a/b:null;
// Hungarian assignment: each valid edge gets a cardinality bonus larger than any
// total possible IoU gain. Dummy edges allow misses. Deterministic tie breaking.
export function assign(matrix,threshold=.5){
  const rows=matrix.length,cols=matrix[0]?.length??0,n=Math.max(rows,cols);
  const u=Array(n+1).fill(0),v=[...u],p=[...u],way=[...u];
  const cost=(i,j)=>{const x=matrix[i-1]?.[j-1]??0;return x>=threshold?-(n+1+x):0;};
  for(let i=1;i<=n;i++){
    p[0]=i;let j0=0;const min=Array(n+1).fill(Infinity),used=Array(n+1).fill(false);
    do{
      used[j0]=true;const i0=p[j0];let delta=Infinity,j1=0;
      for(let j=1;j<=n;j++)if(!used[j]){const cur=cost(i0,j)-u[i0]-v[j];if(cur<min[j]){min[j]=cur;way[j]=j0;}if(min[j]<delta){delta=min[j];j1=j;}}
      for(let j=0;j<=n;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else min[j]-=delta;
      j0=j1;
    }while(p[j0]);
    do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0);
  }
  return p.slice(1).flatMap((i,j)=>i&&matrix[i-1]?.[j]>=threshold?[{i:i-1,j,iou:matrix[i-1][j]}]:[]).sort((a,b)=>a.i-b.i);
}
const outer=boxes=>[Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];
function gutters(boxes){
  const result=[];
  for(const [i,a] of boxes.entries())for(const axis of [0,1]){
    const other=1-axis,neighbors=boxes.flatMap((b,j)=>i!==j&&b[axis]>=a[axis+2]-eps&&Math.min(a[other+2],b[other+2])-Math.max(a[other],b[other])>eps?[{i,j,axis,gap:b[axis]-a[axis+2]}]:[]);
    const closest=Math.min(...neighbors.map(n=>n.gap));
    result.push(...neighbors.filter(n=>n.gap<=closest+.004));
  }
  return result;
}
export function scorePage(truth,found){
  const matches=assign(truth.map(t=>found.map(f=>polygonIoU(t.polygon,f.polygon))));
  const A=truth.map(t=>box(t.polygon)),B=found.map(t=>box(t.polygon)),mapped=new Map(matches.map(m=>[m.i,m.j]));
  const edge=matches.flatMap(({i,j})=>A[i].map((x,k)=>Math.abs(x-B[j][k])));
  const margin=A.length&&B.length?outer(A).map((x,k)=>Math.abs(x-outer(B)[k])):[];
  const gaps=gutters(A),predicted=gutters(B),gutter=[];let gutterMissing=0;
  for(const g of gaps){const f=predicted.find(f=>f.i===mapped.get(g.i)&&f.j===mapped.get(g.j)&&f.axis===g.axis);if(f)gutter.push(Math.abs(g.gap-f.gap));else gutterMissing++;}
  const border=matches.flatMap(({i,j})=>typeof truth[i].border==="boolean"?[truth[i].border===found[j].border]:[]);
  const trim=matches.flatMap(({i,j})=>Array.isArray(truth[i].trimEdges)?[Array.isArray(found[j].trimEdges)&&[...truth[i].trimEdges].sort().join() === [...found[j].trimEdges].sort().join()]:[]);
  return {truth:truth.length,found:found.length,matches,exactCount:truth.length===found.length,exactOrder:truth.length===found.length&&matches.length===truth.length&&matches.every(m=>m.i===m.j),edge,margin,gutter,gutterMissing,border,trim};
}
export function summarize(rows){
  const sum=k=>rows.reduce((s,r)=>s+r[k],0),tp=rows.reduce((s,r)=>s+r.matches.length,0),flat=k=>rows.flatMap(r=>r[k]);
  return {pages:rows.length,tp,fp:sum("found")-tp,fn:sum("truth")-tp,precision:ratio(tp,sum("found")),recall:ratio(tp,sum("truth")),
    exactCount:ratio(rows.filter(r=>r.exactCount).length,rows.length),exactOrder:ratio(rows.filter(r=>r.exactOrder).length,rows.length),
    iou:stats(rows.flatMap(r=>r.matches.map(m=>m.iou))),edge:stats(flat("edge")),margin:stats(flat("margin")),gutter:stats(flat("gutter")),gutterMissing:sum("gutterMissing"),
    borderAccuracy:ratio(flat("border").filter(Boolean).length,flat("border").length),trimAccuracy:ratio(flat("trim").filter(Boolean).length,flat("trim").length)};
}
export function fittedPanels(panels,src,target){
  const scale=Math.min(target.widthPt/src.widthPt,target.heightPt/src.heightPt),sx=src.widthPt*scale/target.widthPt,sy=src.heightPt*scale/target.heightPt;
  if(Math.abs(src.widthPt-target.widthPt)<=.01&&Math.abs(src.heightPt-target.heightPt)<=.01)return panels;
  return panels.map(p=>({...p,polygon:p.polygon.map(([x,y])=>[(1-sx)/2+x*sx,(1-sy)/2+y*sy]),trimEdges:p.trimEdges?.filter(e=>["left","right"].includes(e)?1-sx<1e-8:1-sy<1e-8)??null}));
}
