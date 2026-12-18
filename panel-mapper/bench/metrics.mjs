// Deterministic one-to-one greedy IoU matching. Adequate for disjoint straight-sided fixture
// bounds, not a polygon metric for future complex or overlapping layouts.
export function bounds(points){
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}
export function iou(a,b){
  const w=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x));
  const h=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  const intersection=w*h,union=a.w*a.h+b.w*b.h-intersection;
  return union>0?intersection/union:0;
}
function edgeError(a,b){
  return Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.x+a.w-b.x-b.w),Math.abs(a.y+a.h-b.y-b.h));
}
function match(truth,found,threshold=.5){
  const options=truth.flatMap((a,i)=>found.map((b,j)=>({i,j,iou:iou(a,b),edge:edgeError(a,b)}))).filter(p=>p.iou>=threshold)
    .sort((a,b)=>b.iou-a.iou||a.i-b.i||a.j-b.j);
  const seenTrue=new Set(),seenFound=new Set(),pairs=[];
  for(const p of options)if(!seenTrue.has(p.i)&&!seenFound.has(p.j)){
    seenTrue.add(p.i);seenFound.add(p.j);pairs.push(p);
  }
  return pairs;
}
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
export function percentile(xs,p){
  const s=[...xs].sort((a,b)=>a-b);return s.length?s[Math.max(0,Math.ceil(p*s.length)-1)]:null;
}
export function score(document,probe){
  const pages=new Map(probe.pages.map(p=>[p.page,p])), details=[];
  const exactPageCount=probe.pageCount===document.pageCount&&pages.size===document.pageCount&&probe.pages.length===document.pageCount&&document.pages.every(p=>pages.has(p.page));
  let tp=0,fp=0,fn=0,exactCountPages=0,exactOrderPages=0,correctDimensions=0;
  const overlaps=[],errors=[];
  for(const p of document.pages){
    const outcome=pages.get(p.page), truth=p.panels.map(r=>bounds(r.polygon)), found=outcome?.candidates??[], pairs=match(truth,found);
    const correctSize=!!outcome&&Math.abs(p.widthPt-outcome.widthPt)<.01&&Math.abs(p.heightPt-outcome.heightPt)<.01&&p.rotation===outcome.rotation;
    if(correctSize)correctDimensions++;
    if(truth.length===found.length)exactCountPages++;
    if(pairs.length===truth.length&&truth.length===found.length&&pairs.every(x=>x.i===x.j))exactOrderPages++;
    tp+=pairs.length;fp+=found.length-pairs.length;fn+=truth.length-pairs.length;
    overlaps.push(...pairs.map(x=>x.iou));errors.push(...pairs.map(x=>x.edge));
    details.push({page:p.page,id:p.id,expected:truth.length,found:found.length,matched:pairs.length,dimensions:correctSize,meanIoU:mean(pairs.map(x=>x.iou))});
  }
  // Surplus pages must never be ignored.
  for(const p of probe.pages)if(!document.pages.some(t=>t.page===p.page))fp+=p.candidates.length;
  return {exactPageCount,correctDimensions,exactCountPages,exactOrderPages,tp,fp,fn,
    precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,
    matchedMeanIoU:mean(overlaps),matchedMeanMaxEdgeError:mean(errors),matchedP95MaxEdgeError:percentile(errors,.95),details};
}
