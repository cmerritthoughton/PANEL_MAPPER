// RA-02: development-only raster experiment. Never analyzes held-out page images.
import {readFileSync,writeFileSync,mkdirSync,realpathSync} from "node:fs";
import {resolve,relative,dirname,join} from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {compileRecognition} from "./recognition.mjs";
import {validateManifest} from "./accuracy.mjs";
import {rectangle,scorePage,summarize} from "./accuracy-metrics.mjs";
import {percentile} from "./metrics.mjs";
const root=realpathSync("out/recognition-acceptance");
const manifestPath=realpathSync(process.argv[2]??join(root,"manifest-source-reviewed.json"));
const out=resolve(process.argv[3]??join(root,"resolution-experiment"));
if(relative(root,manifestPath).startsWith("..")||relative(root,out).startsWith("..")||realpathSync(dirname(out))!==root)throw Error("Use local acceptance directory");
const manifest=validateManifest(JSON.parse(readFileSync(manifestPath)));
const modes=process.argv.slice(4).length?process.argv.slice(4):["baseline","scale150","scale200"];
if(modes.some(m=>!["baseline","scale150","scale200","adaptive"].includes(m)))throw Error("Invalid experiment mode");
mkdirSync(out);
const binary=compileRecognition(out),runs=[];
for(const mode of modes){
  const rows=[],times=[],bookTimes=[],peak=[],pixels=[],retries=[],diagnostics={};
  for(const d of manifest.documents){
    const chosen=d.pages.filter(p=>p.split==="development");
    if(chosen.some(p=>p.review!=="verified"||p.geometry!=="annotated"))throw Error("Development truth requires source review");
    const pdf=resolve(dirname(manifestPath),d.pdf);
    if(createHash("sha256").update(readFileSync(pdf)).digest("hex")!==d.sha256)throw Error("Source hash changed");
    if(!chosen.length)continue;
    const args=[d.direction,pdf,mode,"--pages="+chosen.map(p=>p.page).join(",")];
    const run=spawnSync(binary,args,{encoding:"utf8",maxBuffer:16*1024*1024,timeout:120000});
    if(run.status!==0)throw Error(run.stderr||"Native benchmark failed");
    const r=JSON.parse(run.stdout);
    if(r.pages.length!==chosen.length||r.pages.some(p=>!chosen.some(t=>t.page===p.page)))throw Error("Unexpected selected pages");
    times.push(...r.recognitionMs);bookTimes.push(r.elapsedMs);peak.push(r.peakRSSMiB);
    for(const [i,p] of r.pages.entries()){
      const t=chosen.find(t=>t.page===p.page);
      if(t.widthPt!==p.widthPt||t.heightPt!==p.heightPt||t.rotation!==p.rotation)throw Error("Source geometry changed");
      const observed=p.panels.map(x=>({polygon:rectangle(x.bounds),border:x.borderPresent,trimEdges:x.bleedStatus==="unknown"?null:x.trimEdges}));
      rows.push({document:d.id,page:p.page,scope:t.scope,diagnostics:p.diagnostics,passes:r.rasterPasses[i],score:scorePage(t.panels,observed)});
      pixels.push(...r.rasterPasses[i].map(v=>v.width*v.height));retries.push(Math.max(0,r.rasterPasses[i].length-1));
      for(const c of new Set(p.diagnostics))diagnostics[c]=(diagnostics[c]??0)+1;
    }
  }
  const summary={mode,ordinary:summarize(rows.filter(r=>r.scope==="ordinary").map(r=>r.score)),all:summarize(rows.map(r=>r.score)),
    p50Ms:percentile(times,.5),p95Ms:percentile(times,.95),scanAndRecognitionMs:bookTimes.reduce((a,b)=>a+b,0),
    peakRSSMiB:Math.max(...peak),rasterPasses:pixels.length,maxRasterPixels:Math.max(0,...pixels),retryCount:retries.reduce((a,b)=>a+b,0),diagnostics};
  runs.push({...summary,details:rows});
  console.log(JSON.stringify({mode,ordinary:{precision:summary.ordinary.precision,recall:summary.ordinary.recall,order:summary.ordinary.exactOrder,median:summary.ordinary.iou.median,p10:summary.ordinary.iou.p10},all:{precision:summary.all.precision,recall:summary.all.recall,order:summary.all.exactOrder},p50Ms:summary.p50Ms,p95Ms:summary.p95Ms,peakRSSMiB:summary.peakRSSMiB,rasterPasses:summary.rasterPasses,maxRasterPixels:summary.maxRasterPixels,retries:summary.retryCount}));
}
writeFileSync(join(out,"report.json"),JSON.stringify({version:1,runs},null,2)+"\n",{flag:"wx"});
