// Original geometric comic-like test cases, generated locally. No real comic art or dependencies.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { PdfWriter } from "../../fixtures/pdfWriter.ts";

const rect=(x,y,w,h,stroke=true,bleed=false)=>({x,y,w,h,stroke,bleed});
const grid=(cols,rows,m=.08,gx=.035,gy=.045)=>{
  const w=(1-2*m-(cols-1)*gx)/cols,h=(1-2*m-(rows-1)*gy)/rows;
  return Array.from({length:cols*rows},(_,i)=>rect(m+(i%cols)*(w+gx),m+Math.floor(i/cols)*(h+gy),w,h));
};
const page=(id,panels,extra={})=>({id,widthPt:576,heightPt:720,rotation:0,cropOffset:[0,0],role:"story",panels,...extra});
export const cases=[
  page("one-tier",grid(1,1)),
  page("two-tiers",grid(1,2)),
  page("three-tiers",grid(1,3)),
  page("four-grid",grid(2,2)),
  page("six-grid",grid(2,3)),
  page("nine-grid",grid(3,3)),
  page("staggered",[rect(.06,.07,.57,.33),rect(.66,.07,.27,.33),rect(.06,.46,.27,.45),rect(.39,.46,.54,.45)]),
  page("unequal-gutters",[rect(.07,.08,.38,.34),rect(.48,.08,.44,.34),rect(.07,.485,.22,.41),rect(.35,.485,.57,.41)]),
  page("infinite", [rect(.08,.08,.84,.84,false)],{decor:"diagonals"}),
  page("full-bleed",[rect(0,0,1,1,false,true)],{decor:"diagonals"}),
  page("cover",[rect(0,0,1,1,false,true)],{role:"cover",decor:"diagonals"}),
  page("blank",[rect(0,0,1,1,false,false)],{role:"blank",placeholder:true}),
  page("ad-grid",grid(2,1),{role:"ad"}),
  page("internal-art",grid(2,2),{decor:"internal-rectangle"}),
];
// Separate dense-art regression corpus: keep historical fixture page counts stable.
export const denseGridCases=[
  page("dense-two-by-four",grid(2,4,.065,.012,.009),{decor:"dense-art"}),
  page("dense-two-by-three",grid(2,3,.07,.012,.009),{decor:"dense-art"}),
  page("dense-three-by-four",grid(3,4,.07,.014,.012),{decor:"dense-art"}),
  page("dense-variable-tiers",[rect(.07,.07,.42,.25),rect(.51,.07,.42,.25),
    rect(.07,.332,.86,.25),rect(.07,.594,.26,.336),rect(.344,.594,.27,.336),rect(.628,.594,.302,.336)],{decor:"dense-art"}),
];
export const special=[
  page("rotated-cropped",grid(2,3),{rotation:90,cropOffset:[19,31]}),
  page("wide-spread",grid(3,1),{widthPt:1152}),
  page("mixed-size",grid(2,2),{widthPt:500,heightPt:650}),
];
function rotatedPoint(x,y,rot){
  if(rot===90)return [1-y,x];
  if(rot===180)return [1-x,1-y];
  if(rot===270)return [y,1-x];
  return [x,y];
}
function truth(p,index){
  const swap=p.rotation%180!==0;
  return {page:index+1,id:p.id,widthPt:swap?p.heightPt:p.widthPt,heightPt:swap?p.widthPt:p.heightPt,
    rotation:p.rotation,cropOffset:p.cropOffset,role:p.role,panels:p.panels.map((r,i)=>({id:String(i+1),order:i+1,
      polygon:[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]].map(([x,y])=>rotatedPoint(x,y,p.rotation)),
      border:r.stroke,bleed:r.bleed,...(p.placeholder?{placeholder:true}:{})}))};
}
const fmt=n=>Number(n.toFixed(4));
function shapes(p){
  const out=[];
  for(const r of p.panels)if(r.stroke)out.push({kind:"rect",...r});
  if(p.decor==="diagonals"){
    out.push({kind:"line",a:[.18,.25],b:[.78,.75]},{kind:"line",a:[.15,.7],b:[.65,.28]});
  }else if(p.decor==="dense-art"){
    // Original procedural artwork, not copied from a comic: many long
    // horizontal marks, nested boxes, and diagonal strokes inside each frame.
    for(const r of p.panels){
      for(let i=1;i<=43;i++){
        const y=r.y+r.h*(.035+i*.021),a=r.x+r.w*(.05+(i%5)*.015),b=r.x+r.w*(.95-(i%7)*.023);
        out.push({kind:"line",a:[a,y],b:[b,y]});
      }
      out.push({kind:"rect",x:r.x+r.w*.12,y:r.y+r.h*.24,w:r.w*.6,h:r.h*.52});
      out.push({kind:"line",a:[r.x+r.w*.04,r.y+r.h*.06],b:[r.x+r.w*.92,r.y+r.h*.92]});
    }
  }else if(p.decor==="internal-rectangle"){
    const r=p.panels[0];
    // A visible interior rectangle and freeform strokes are deliberate false-positive traps.
    out.push({kind:"rect",x:r.x+r.w*.23,y:r.y+r.h*.22,w:r.w*.43,h:r.h*.43});
    out.push({kind:"line",a:[r.x+.03,r.y+.03],b:[r.x+r.w-.03,r.y+r.h-.04]});
  }
  return out;
}
function vectorStream(p){
  const [ox,oy]=p.cropOffset,W=p.widthPt,H=p.heightPt;
  return ["q","0 G","1.6 w",...shapes(p).map(s=>s.kind==="rect"?
    `${fmt(ox+s.x*W)} ${fmt(oy+(1-s.y-s.h)*H)} ${fmt(s.w*W)} ${fmt(s.h*H)} re S`:
    `${fmt(ox+s.a[0]*W)} ${fmt(oy+(1-s.a[1])*H)} m ${fmt(ox+s.b[0]*W)} ${fmt(oy+(1-s.b[1])*H)} l S`),"Q"].join("\n");
}
function rasterImage(p){
  const W=Math.round(p.widthPt*1.25),H=Math.round(p.heightPt*1.25),buf=Buffer.alloc(W*H,255);
  const mark=(x,y)=>{ for(let j=-1;j<=1;j++) for(let i=-1;i<=1;i++){
    const a=x+i,b=y+j;if(a>=0&&a<W&&b>=0&&b<H)buf[b*W+a]=16;
  }};
  const line=(a,b)=>{
    const x=a[0]*(W-1),y=a[1]*(H-1),dx=b[0]*(W-1)-x,dy=b[1]*(H-1)-y,steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)));
    for(let k=0;k<=steps;k++){const t=steps?k/steps:0;mark(Math.round(x+dx*t),Math.round(y+dy*t));}
  };
  for(const s of shapes(p)){
    if(s.kind==="line")line(s.a,s.b);
    else { const a=[s.x,s.y],b=[s.x+s.w,s.y],c=[s.x+s.w,s.y+s.h],d=[s.x,s.y+s.h];line(a,b);line(b,c);line(c,d);line(d,a); }
  }
  return {W,H,bytes:deflateSync(buf)};
}
export function makePDF(pages,raster=false){
  const writer=new PdfWriter(),catalog=writer.reserve(),tree=writer.reserve(),ids=[];
  const reused=new Map();
  for(const p of pages){
    let existing=reused.get(p);
    if(!existing){
      const [ox,oy]=p.cropOffset;
      let stream,resources="<< >>";
      if(raster){
        const {W,H,bytes}=rasterImage(p);
        const img=writer.add(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${bytes.length} >>`,bytes);
        resources=`<< /XObject << /Im0 ${img} 0 R >> >>`;
        stream=`q ${p.widthPt} 0 0 ${p.heightPt} ${ox} ${oy} cm /Im0 Do Q`;
      }else stream=vectorStream(p);
      const content=writer.add(`<< /Length ${stream.length} >>`,stream);
      existing={resources,content};reused.set(p,existing);
    }
    const [ox,oy]=p.cropOffset, W=p.widthPt,H=p.heightPt;
    ids.push(writer.add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${W+ox*2} ${H+oy*2}] /CropBox [${ox} ${oy} ${W+ox} ${H+oy}] /Rotate ${p.rotation} /Resources ${existing.resources} /Contents ${existing.content} 0 R >>`));
  }
  writer.object(tree,`<< /Type /Pages /Count ${ids.length} /Kids [${ids.map(i=>i+" 0 R").join(" ")}] >>`);
  writer.object(catalog,`<< /Type /Catalog /Pages ${tree} 0 R >>`);
  return writer.finish(catalog,writer.add("<< /Title (Panel Mapper synthetic fixtures) >>"));
}
export function generateCorpus(dir,{stress=false}={}){
  mkdirSync(dir,{recursive:true});
  const sources=[["vector",cases,false],["raster",cases,true],["special-vector",special,false],["special-raster",special,true]];
  if(stress){const pages=Array.from({length:250},(_,i)=>cases[i%cases.length]);sources.push(["stress-vector",pages,false],["stress-raster",pages,true]);}
  const documents=sources.map(([id,pages,raster])=>{
    const file=id+".pdf";writeFileSync(join(dir,file),makePDF(pages,raster));
    return {id,file,encoding:raster?"raster":"vector",pageCount:pages.length,pages:pages.map(truth)};
  });
  const manifest={version:1,coordinateSystem:"rotated CropBox top-left; normalized x/y independent of physical points; clockwise rotation",documents};
  writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest,null,2)+"\n"); return manifest;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw new Error("Usage: node panel-mapper/bench/corpus.mjs <output-directory> [--stress]");
  const manifest=generateCorpus(resolve(process.argv[2]),{stress:process.argv.includes("--stress")});
  console.log(manifest.documents.map(d=>`${d.file}: ${d.pageCount} pages`).join("\n"));
}
