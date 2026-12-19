// Separate production detector benchmark. Historical decoder probe remains unchanged.
import {spawnSync} from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import os from "node:os";
import {generateCorpus} from "./corpus.mjs";
import {bounds,iou,percentile} from "./metrics.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
export function compileRecognition(dir){
  const binary=join(dir,"recognition");
  const r=spawnSync("swiftc",["-O","-module-cache-path",join(dir,"cache"),"-o",binary,
    "panel-mapper/native/PDFIngestion.swift","panel-mapper/native/PanelRecognition.swift","panel-mapper/bench/RecognitionProbe.swift"],
    {cwd:root,encoding:"utf8",timeout:120000});
  if(r.status!==0)throw new Error(r.stderr||String(r.error));
  return binary;
}
export function recognize(binary,file,direction="ltr",options=[]){
  const r=spawnSync(binary,[direction,file,...options],{encoding:"utf8",maxBuffer:32*1024*1024,timeout:120000});
  if(r.status!==0)throw new Error(r.stderr||String(r.error));
  return JSON.parse(r.stdout);
}
// Fixture order is authored in the unrotated coordinate space. Reorder truth
// in displayed orientation for the rotated grid using its known uniform tiers.
export function expectedOrder(page,direction="ltr"){
  return page.panels.filter(p=>!p.placeholder).map(p=>bounds(p.polygon)).sort((a,b)=>
    Math.abs(a.y-b.y)>1e-5?a.y-b.y:direction==="ltr"?a.x-b.x:b.x-a.x);
}
export function evaluate(doc,result,direction="ltr"){
  let clean=0,exactCount=0,exactOrder=0,minIoU=1,sumIoU=0,matched=0,tp=0,fp=0,fn=0;
  let fallback=0,blank=0,dimensions=0,edgeErrorMax=0;
  for(const [i,t] of doc.pages.entries()){
    const p=result.pages[i];
    if(!p)continue;
    if(p.page===t.page&&p.widthPt===t.widthPt&&p.heightPt===t.heightPt&&p.rotation===t.rotation)dimensions++;
    if(p.kind==="blank")blank++;
    if(p.kind==="unframed")fallback++;
    if(!t.panels.every(r=>r.border))continue;
    clean++;
    const truth=expectedOrder(t,direction),found=p.panels.map(r=>r.bounds);
    const pairs=truth.flatMap((a,i)=>found.map((b,j)=>({i,j,v:iou(a,b)}))).filter(p=>p.v>=.5)
      .sort((a,b)=>b.v-a.v||a.i-b.i||a.j-b.j);
    const seenT=new Set(),seenF=new Set();
    for(const pair of pairs){
      if(seenT.has(pair.i)||seenF.has(pair.j))continue;
      seenT.add(pair.i);seenF.add(pair.j);minIoU=Math.min(minIoU,pair.v);sumIoU+=pair.v;matched++;
      const a=truth[pair.i],b=found[pair.j];
      edgeErrorMax=Math.max(edgeErrorMax,Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.x+a.w-b.x-b.w),Math.abs(a.y+a.h-b.y-b.h));
    }
    tp+=seenT.size;fp+=found.length-seenF.size;fn+=truth.length-seenT.size;
    if(found.length===truth.length)exactCount++;
    if(found.length===truth.length&&truth.every((r,j)=>iou(r,found[j])>=.5))exactOrder++;
  }
  return {pageCount:result.pages.length,dimensions,clean,exactCount,exactOrder,matched,minIoU:matched?minIoU:null,
    meanIoU:matched?sumIoU/matched:null,maxNormalizedEdgeError:edgeErrorMax,precision:tp+fp?tp/(tp+fp):null,
    recall:tp+fn?tp/(tp+fn):null,blank,fallback,rasterPages:result.pages.filter(p=>p.rasterUsed).length,
    p50RecognitionMs:percentile(result.recognitionMs,.5),p95RecognitionMs:percentile(result.recognitionMs,.95),
    elapsedMs:result.elapsedMs,peakRSSMiB:result.peakRSSMiB};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.platform!=="darwin")throw new Error("Native recognition benchmark requires macOS.");
  const dir=resolve(process.argv[2]??"/tmp/panel-mapper-recognition");mkdirSync(dir,{recursive:true});
  const binary=compileRecognition(dir),manifest=generateCorpus(dir,{stress:process.argv.includes("--stress")});
  const runs=manifest.documents.map(doc=>({document:doc.id,encoding:doc.encoding,...evaluate(doc,recognize(binary,join(dir,doc.file)))}));
  const report={version:1,hardware:{platform:os.platform(),release:os.release(),model:os.cpus()[0]?.model,arch:os.arch()},
    notes:"Production detector, single local execution per document, clean rectilinear cases only for geometry metrics. Blank and ambiguous unframed cases reported separately. Rotation order is in displayed space. Recognition time excludes PDF ingestion; elapsed includes open/scan/recognition. Peak RSS is whole process.",runs};
  writeFileSync(join(dir,"recognition-report.json"),JSON.stringify(report,null,2)+"\n");console.table(runs);
}
