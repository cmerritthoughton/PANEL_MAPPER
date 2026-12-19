// PM-04: producer-only mapping. Canonical model, renderer and ZIP are injected from the pinned Creator contract.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const median=values=>{const a=[...values].sort((x,y)=>x-y);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:0;};
const right=r=>r.x+r.w,bottom=r=>r.y+r.h;
const outer=boxes=>({left:Math.min(...boxes.map(r=>r.x)),top:Math.min(...boxes.map(r=>r.y)),
  right:1-Math.max(...boxes.map(right)),bottom:1-Math.max(...boxes.map(bottom))});
const bounds=poly=>{const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};};
const edgeError=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(right(a)-right(b)),Math.abs(bottom(a)-bottom(b)));
const edges=["left","top","right","bottom"];
const roles=new Set(["story","cover","credits","ad","editorial","blank"]);
const EPS=.004; // normalized raster alignment tolerance; exact vectors use same construction pipeline.
const err=(page,message)=>new Error(`Page ${page}: ${message}`);

function preflight(pages,direction,rolesByPage){
  if(!Array.isArray(pages)||!pages.length||pages.length>400)throw new Error("Source must contain 1–400 pages.");
  if(!["ltr","rtl"].includes(direction))throw new Error("Reading direction must be ltr or rtl.");
  if(!rolesByPage||typeof rolesByPage!=="object"||Array.isArray(rolesByPage))throw new Error("Invalid source roles.");
  for(const [key,role] of Object.entries(rolesByPage))if(!/^[1-9]\d*$/.test(key)||+key>pages.length||!roles.has(role))throw new Error("Invalid source role or page.");
  for(const [i,p] of pages.entries()){
    if(!p||p.page!==i+1||!Number.isFinite(p.widthPt)||!Number.isFinite(p.heightPt)||p.widthPt<=0||p.heightPt<=0||p.direction!==direction||![0,90,180,270].includes(p.rotation)||!["framed","blank","unframed"].includes(p.kind)
      ||!Array.isArray(p.panels)||p.panels.length>128||!Array.isArray(p.diagnostics)||p.diagnostics.length>64)
      throw err(i+1,"Invalid recognition observation or mixed reading direction.");
    if((p.kind==="blank"&&p.panels.length!==0)||(p.kind!=="blank"&&!p.panels.length))throw err(i+1,"Invalid panel count for page kind.");
    const ids=new Set();
    for(const [j,r] of p.panels.entries()){
      const b=r?.bounds;
      if(!b||![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.x<0||b.y<0||b.w<=0||b.h<=0||right(b)>1+1e-7||bottom(b)>1+1e-7
        ||typeof r.id!=="string"||!r.id||ids.has(r.id)||r.order!==j+1||typeof r.borderPresent!=="boolean"
        ||!["measured","inferred"].includes(r.geometryStatus)||!["measured","inferred"].includes(r.borderStatus)
        ||!["measured","inferred","unknown"].includes(r.bleedStatus)||!Array.isArray(r.trimEdges)||r.trimEdges.some(e=>!edges.includes(e))
        ||new Set(r.trimEdges).size!==r.trimEdges.length)throw err(i+1,"Invalid panel observation.");
      ids.add(r.id);
    }
    if(!Array.isArray(p.gutters)||p.gutters.length>16384||p.gutters.some(g=>!g||!ids.has(g.from)||!ids.has(g.to)||g.from===g.to||!["x","y"].includes(g.axis)||!Number.isFinite(g.width)||g.width<0||g.width>1))throw err(i+1,"Invalid gutter observation.");
    if(p.role!==undefined&&!roles.has(p.role))throw err(i+1,"Invalid source role.");
  }
}

// Explicit, aspect-preserving fit into the most frequent physical trim.
// The immutable PDF observations remain the source of truth for the report.
// The canonical writer validates the fitted coordinate space, not a falsely
// claimed mixed-size v4 source. Ties use the first encountered size.
function preparePageSizes(pages,policy){
  if(!["strict","fit"].includes(policy))throw new Error("Invalid page size policy.");
  if(policy==="strict")return {pages,adjustments:new Map()};
  const groups=[];
  for(const p of pages){
    let g=groups.find(g=>Math.abs(g.widthPt-p.widthPt)<=.01&&Math.abs(g.heightPt-p.heightPt)<=.01);
    if(!g){g={widthPt:p.widthPt,heightPt:p.heightPt,count:0};groups.push(g);}
    g.count++;
  }
  const target=groups.reduce((a,b)=>b.count>a.count?b:a);
  const adjustments=new Map();
  const fitted=pages.map(p=>{
    if(Math.abs(p.widthPt-target.widthPt)<=.01&&Math.abs(p.heightPt-target.heightPt)<=.01)
      return {...p,widthPt:target.widthPt,heightPt:target.heightPt};
    const scale=Math.min(target.widthPt/p.widthPt,target.heightPt/p.heightPt);
    const sx=p.widthPt*scale/target.widthPt,sy=p.heightPt*scale/target.heightPt;
    const ox=(1-sx)/2,oy=(1-sy)/2;
    const box=b=>({x:ox+b.x*sx,y:oy+b.y*sy,w:b.w*sx,h:b.h*sy});
    const panels=p.panels.map(r=>({...r,bounds:box(r.bounds),
      trimEdges:r.trimEdges.filter(e=>["left","right"].includes(e)?ox<=1e-8:oy<=1e-8)}));
    const gutters=p.gutters.map(g=>({...g,width:g.width*(g.axis==="x"?sx:sy),
      spanStart:(g.axis==="x"?oy:ox)+g.spanStart*(g.axis==="x"?sy:sx),
      spanEnd:(g.axis==="x"?oy:ox)+g.spanEnd*(g.axis==="x"?sy:sx)}));
    const margins=panels.length?{...outer(panels.map(r=>r.bounds)),status:p.margins?.status??"inferred"}:null;
    adjustments.set(p.page,{sourceWidthPt:p.widthPt,sourceHeightPt:p.heightPt,
      targetWidthPt:target.widthPt,targetHeightPt:target.heightPt,scale});
    return {...p,widthPt:target.widthPt,heightPt:target.heightPt,panels,gutters,margins};
  });
  return {pages:fitted,adjustments};
}

function chooseFormat(api,pages,direction){
  const base=api.sourcePageFormat(pages,direction),{width,height}=base.trim;
  // One native book format: choose representative safe and spine margins in physical inches.
  // Exclude blank/unknown unframed extents; do not treat measured trim contact as safe margin.
  const safe=[],inner=[];
  for(const p of pages.filter(p=>p.kind==="framed")){
    const m=outer(p.panels.map(r=>r.bounds)),spine=api.sideOfPage(p.page,direction)==="right"?"left":"right",outside=spine==="left"?"right":"left";
    for(const [e,d] of [["top",height],["bottom",height],[outside,width]])if(m[e]>EPS)safe.push({inches:m[e]*d,weight:1/(d*d)});
    if(m[spine]>EPS)inner.push(m[spine]*width);
  }
  const averageSafe=safe.length?safe.reduce((a,v)=>a+v.inches*v.weight,0)/safe.reduce((a,v)=>a+v.weight,0):0;
  const wantedSafe=clamp(averageSafe,0,3),wantedInner=clamp(inner.length?median(inner):wantedSafe,0,3);
  // If the observed format leaves less than the canonical minimum live area, shrink
  // margins together until formatProblem accepts, rather than alter trim or board.
  for(let i=0;i<=20;i++){
    const f={...base,safe:wantedSafe*(1-i/20),inner:wantedInner*(1-i/20)};
    if(!api.formatProblem(f))return f;
  }
  return base;
}

function axisPlan(rects,axis,fieldStart,fieldLength,trim,scaled){
  const x=axis==="x",start=r=>x?r.x:r.y,end=r=>x?right(r):bottom(r),crossStart=r=>x?r.y:r.x,crossEnd=r=>x?bottom(r):right(r);
  const low=Math.min(...rects.map(start)),high=Math.max(...rects.map(end));
  const raw=[];
  const refs=rects.map((r,i)=>[false,true].map(isEnd=>{
    const side=isEnd?end(r):start(r);
    if(Math.abs(side-(isEnd?high:low))<=EPS)return {outer:isEnd?1:0};
    const neighbors=rects.flatMap((q,j)=>{
      if(j===i||Math.min(crossEnd(r),crossEnd(q))-Math.max(crossStart(r),crossStart(q))<=EPS)return [];
      const other=isEnd?start(q):end(q),gap=isEnd?other-side:side-other;
      return gap>=-EPS?[{center:(side+other)/2,gap:Math.max(0,gap)}]:[];
    }).sort((a,b)=>a.gap-b.gap);
    if(!neighbors.length)return {missing:true};
    const closest=neighbors.filter(q=>q.gap-neighbors[0].gap<=EPS);
    const ref={center:median(closest.map(q=>q.center)),gap:median(closest.map(q=>q.gap))};raw.push(ref);return ref;
  }));
  if(refs.flat().some(r=>r.missing))return null;
  // Coalesce near-identical raster boundaries, without snapping to uniform presets.
  const groups=[];
  for(const ref of raw.sort((a,b)=>a.center-b.center)){
    const prev=groups.at(-1);
    if(prev&&ref.center-prev[0].center<=EPS)prev.push(ref);else groups.push([ref]);
  }
  const base=clamp(median(raw.map(r=>r.gap*trim))||18,8,40);
  const custom=[];
  for(const g of groups){
    const center=median(g.map(r=>r.center)),width=clamp(median(g.map(r=>r.gap*trim)),0,120);
    const sheetCenter=scaled?fieldStart+(center-low)/(high-low)*fieldLength:center*trim;
    const logical=(sheetCenter-fieldStart+base/2)/(fieldLength+base);
    if(!(logical>0&&logical<1))return null;
    for(const r of g)r.logical=logical;
    custom.push({logical,width});
  }
  const intervals=refs.map(pair=>pair.map(r=>r.outer??r.logical));
  return {intervals,base,custom};
}

function construct(api,boxes,format,page,scaled){
  const direction=format.reading,geo=api.sheetGeometry(format);
  // Renderer builds LTR and mirrors RTL; use its same underlying side.
  const outerSide=api.sideOfPage(page,direction),side=direction==="rtl"?(outerSide==="left"?"right":"left"):outerSide;
  const field=geo.field(side),rects=boxes.map(b=>direction==="rtl"?{...b,x:1-right(b)}:b);
  const x=axisPlan(rects,"x",field.x-geo.trimX,field.width,geo.trimW,scaled);
  const y=axisPlan(rects,"y",field.y-geo.trimY,field.height,geo.trimH,scaled);
  if(!x||!y)return {error:"Observed edges do not form a complete editable tiling."};
  const logical=rects.map((_,i)=>({x:x.intervals[i][0],y:y.intervals[i][0],w:x.intervals[i][1]-x.intervals[i][0],h:y.intervals[i][1]-y.intervals[i][0]}));
  const tiling=api.editableTiling(logical);
  if("error" in tiling)return tiling;
  const plan={...api.defaultPlan,...api.tilingPlan(tiling),gutters:{across:x.base,down:y.base}};
  const lines={};
  for(const line of api.gutterLinesOf(api.planLayout(plan))){
    const axis=line.axis==="x"?x:y;
    const match=axis.custom.reduce((best,p)=>!best||Math.abs(p.logical-line.at)<Math.abs(best.logical-line.at)?p:best,null);
    if(match&&Math.abs(match.logical-line.at)<.00025&&Math.abs(match.width-axis.base)>1e-7)lines[line.key]=match.width;
  }
  if(Object.keys(lines).length)plan.gutterLines=lines;
  return {plan};
}

// A count-preserving editable fallback, explicitly diagnostic, for nontilings or native move limits.
// Use a compact rectangular grid with a final row of unequal-width merged cells. Never invent extra panels.
function fallback(api,n){
  if(n===1)return {...api.defaultPlan,grid:{cols:1,rows:1,cells:[1]}};
  const cols=Math.min(24,Math.ceil(Math.sqrt(n))),rows=Math.ceil(n/cols),cells=[];
  let id=1;
  for(let r=0;r<rows;r++){
    const count=Math.min(cols,n-id+1);
    for(let c=0;c<cols;c++)cells.push(id+Math.min(count-1,Math.floor(c*count/cols)));
    id+=count;
  }
  // Zero-width per-line custom gutters preserve positive boxes even at very small formats.
  const plan={...api.defaultPlan,grid:{cols,rows,cells},gutters:{across:8,down:8}};
  const widths=Object.fromEntries(api.gutterLinesOf(api.planLayout(plan)).map(l=>[l.key,0]));
  if(Object.keys(widths).length)plan.gutterLines=widths;
  return plan;
}

function applyStyles(api,project,page,obs){
  const plan=project.plans[page],logical=api.planLayout(plan).panels;
  const dir=project.format.reading;
  const issues=[];
  for(const [i,r] of obs.panels.entries()){
    const p=logical[i];
    if(!p)continue;
    const eligible=[[p.x,"left"],[p.y,"top"],[1-p.x-p.w,"right"],[1-p.y-p.h,"bottom"]]
      .filter(([v])=>Math.abs(v)<1e-5).map(([,e])=>dir==="rtl"&&["left","right"].includes(e)?(e==="left"?"right":"left"):e);
    const observed=r.trimEdges;
    // v4's single bleed boolean extends ALL eligible exterior edges. Do not enable if
    // it would mark an unobserved edge, even if the selected global margin is zero.
    const bleed=observed.length>0&&r.bleedStatus!=="unknown"&&eligible.length===observed.length&&eligible.every(e=>observed.includes(e));
    if(observed.length&&!bleed)issues.push({feature:`panel ${i+1} bleed`,status:"unsupported",reason:"v4 cannot independently extend only the observed trim-contact edges."});
    if(bleed&&r.bleedStatus==="inferred")issues.push({feature:`panel ${i+1} bleed`,status:"inferred",reason:"Trim contact inferred from visible ink, not measured panel boundary."});
    if(!r.borderPresent||bleed)project.composer.panelStyles[`${page}:Custom grid:${p.id}`]={...api.defaultPanelStyle,stroke:r.borderPresent,bleed};
  }
  if(obs.kind==="blank")project.composer.panelStyles[`${page}:Custom grid:1`]={...api.defaultPanelStyle,stroke:false,bleed:false};
  return issues;
}

function inspect(api,project,obs){
  const rendered=api.resolvedPageGeometry(project,obs.page).panels;
  if(rendered.length!==(obs.kind==="blank"?1:obs.panels.length))throw err(obs.page,"Mapped panel count differs from recognition.");
  if(rendered.some(p=>p.polygons.length!==1))throw err(obs.page,"Unexpected nonrectangular renderer geometry.");
  const actual=rendered.map(p=>bounds(p.polygons[0]));
  if(actual.some(b=>![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.w<=0||b.h<=0))throw err(obs.page,"Nonpositive rendered panel size.");
  const errors=obs.panels.map((p,i)=>edgeError(p.bounds,actual[i]));
  return {page:obs.page,actual,ids:rendered.map(p=>p.id),errors,maxError:Math.max(0,...errors)};
}

export function createProjectAdapter(api){
  function map(pages,{title="Mapped comic",direction=pages?.[0]?.direction??"ltr",rolesByPage={},pageSizePolicy="strict",isCancelled=()=>false,onPage=()=>{}}={}){
    if(isCancelled())throw new Error("Mapping cancelled.");
    preflight(pages,direction,rolesByPage);
    const prepared=preparePageSizes(pages,pageSizePolicy);
    pages=prepared.pages;
    const format=chooseFormat(api,pages,direction);
    const project={version:api.PROJECT_VERSION,title:typeof title==="string"&&title.trim()?title.trim():"Mapped comic",
      pageCount:pages.length,format,composer:{...api.defaultComposer,panelStyles:{}},plans:{}};
    const issues=[],measurements=[];
    const add=(page,feature,category,status,reason)=>issues.push({page,feature,category,status,reason});
    for(const obs of pages){
      if(isCancelled())throw new Error("Mapping cancelled.");
      const page=obs.page,boxes=obs.panels.map(p=>p.bounds);
      const adjustment=prepared.adjustments.get(page);
      if(adjustment)add(page,"page size","source","approximate",
        `Original trim ${adjustment.sourceWidthPt} × ${adjustment.sourceHeightPt} pt proportionally fitted and centered in dominant trim ${adjustment.targetWidthPt} × ${adjustment.targetHeightPt} pt (scale ${adjustment.scale.toFixed(6)}); source rotation and index retained.`);
      for(const [i,p] of obs.panels.entries()){
        if(p.geometryStatus==="inferred")add(page,`panel ${i+1} geometry`,"recognition","inferred","Panel extent was inferred rather than measured.");
        if(p.borderStatus==="inferred")add(page,`panel ${i+1} border`,"recognition","inferred","Border presence is inferred rather than measured.");
      }
      for(const code of new Set(obs.diagnostics))if(typeof code==="string"&&/^[a-z0-9_]{1,100}$/.test(code))add(page,"recognition","recognition","inferred",code);
      const role=rolesByPage[page]??obs.role??(obs.kind==="blank"?"blank":"story");
      const nativeRole=role==="cover"?"editorial":role==="story"?undefined:role;
      if(role==="cover")add(page,"role","representation","approximate","Source cover is represented by the native editorial role; no cover page inserted.");
      if(obs.kind==="blank"&&rolesByPage[page]===undefined&&obs.role===undefined)add(page,"role","recognition","inferred","Blank-looking raster; authored role is unknown.");
      if(obs.kind==="unframed")add(page,"unframed region","recognition","inferred","One borderless placeholder; extent and semantic role are uncertain.");
      let options=[];
      if(obs.kind==="framed"){
        for(const scaled of [false,true]){
          const r=construct(api,boxes,format,page,scaled);
          if(r.plan)options.push({plan:r.plan,kind:scaled?"field-relative":"observed"});
        }
      }else options.push({plan:{...api.defaultPlan,grid:{cols:1,rows:1,cells:[1]}},kind:"placeholder"});
      if(!options.length)options=[{plan:fallback(api,Math.max(1,boxes.length)),kind:"fallback"}];
      // Choose the feasible native plan that actually renders nearest to the observations.
      let winner=null;
      for(const option of options){
        project.plans[page]={...option.plan,...(nativeRole?{role:nativeRole}:{})};
        for(const k of Object.keys(project.composer.panelStyles))if(k.startsWith(`${page}:`))delete project.composer.panelStyles[k];
        const styleIssues=applyStyles(api,project,page,obs);
        try{
          const measured=inspect(api,project,obs);
          if(!winner||measured.maxError<winner.measured.maxError-1e-9)winner={...option,plan:project.plans[page],measured,styleIssues,
            styles:Object.fromEntries(Object.entries(project.composer.panelStyles).filter(([k])=>k.startsWith(`${page}:`)))};
        }catch(e){if(option.kind==="fallback")throw e;}
      }
      if(!winner){
        project.plans[page]={...fallback(api,Math.max(1,boxes.length)),...(nativeRole?{role:nativeRole}:{})};
        for(const k of Object.keys(project.composer.panelStyles))if(k.startsWith(`${page}:`))delete project.composer.panelStyles[k];
        const styleIssues=applyStyles(api,project,page,obs);
        winner={plan:project.plans[page],kind:"fallback",measured:inspect(api,project,obs),styleIssues,
          styles:Object.fromEntries(Object.entries(project.composer.panelStyles).filter(([k])=>k.startsWith(`${page}:`)))};
      }
      project.plans[page]=winner.plan;
      for(const k of Object.keys(project.composer.panelStyles))if(k.startsWith(`${page}:`))delete project.composer.panelStyles[k];
      Object.assign(project.composer.panelStyles,winner.styles);
      if(winner.kind==="fallback")add(page,"layout","representation","approximate","Observed rectangles cannot tile the native field within its limits. Preserved panel count and reading order in apportioned editable grid.");
      for(const s of winner.styleIssues)add(page,s.feature,"representation",s.status,s.reason);
      // Record measured normalized changes for every affected panel; the result is renderer-derived,
      // not a claim that internal tiling coordinates themselves are actual printed geometry.
      for(const [i,error] of winner.measured.errors.entries())if(error>.0002)
        add(page,`panel ${i+1} geometry`,"representation","approximate",`Maximum rendered trim-edge deviation ${error.toFixed(6)} (normalized); v4 book margins/gutter or tiling constraints.`);
      if(boxes.length){
        const a=outer(boxes),b=outer(winner.measured.actual),delta=Math.max(...edges.map(e=>Math.abs(a[e]-b[e])));
        if(delta>.0002)add(page,"margins","representation","approximate",`Maximum rendered margin deviation ${delta.toFixed(6)} (normalized); v4 uses book-wide safe/spine margins.`);
      }
      // Separate measured gutter gap differences; geometry errors already cover all edges.
      for(const g of obs.gutters??[]){
        const i=obs.panels.findIndex(p=>p.id===g.from),j=obs.panels.findIndex(p=>p.id===g.to);
        if(i<0||j<0||!["x","y"].includes(g.axis)||!Number.isFinite(g.width))continue;
        const a=winner.measured.actual[i],b=winner.measured.actual[j];
        const actual=g.axis==="x"?b.x-right(a):b.y-bottom(a);
        const delta=Math.abs(actual-g.width);
        if(delta>.0002)add(page,`gutter ${i+1}–${j+1} ${g.axis}`,"representation","approximate",`Measured gap ${g.width.toFixed(6)}, rendered gap ${actual.toFixed(6)} (normalized).`);
      }
      measurements.push({...winner.measured,method:winner.kind});
      onPage(page,pages.length);
    }
    if(isCancelled())throw new Error("Mapping cancelled.");
    const canonical=api.validateMappedProject(project,pages);
    const report=api.validateMappingReport({version:1,pageCount:pages.length,issues});
    return {project:canonical,report,measurements,normalizedSource:pages.map(({page,widthPt,heightPt})=>({page,widthPt,heightPt}))};
  }
  function exportProject(pages,options={},when){
    const {normalizedSource,...mapped}=map(pages,options);
    if(options.isCancelled?.())throw new Error("Mapping cancelled.");
    const archive=api.mappedProjectFile(mapped.project,when,normalizedSource);
    if(options.isCancelled?.())throw new Error("Mapping cancelled.");
    return {...mapped,archive};
  }
  return {map,exportProject};
}
