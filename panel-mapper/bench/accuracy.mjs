// RA-01 local-only baseline. Never prints book paths, page-level results or holdout scores.
import {mkdirSync,readFileSync,writeFileSync,realpathSync,existsSync} from "node:fs";
import {resolve,dirname,join,relative,isAbsolute} from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import os from "node:os";
import {compileRecognition,recognize} from "./recognition.mjs";
import {buildContract} from "../export/build-contract.mjs";
import {loadBundle} from "../export/local-output.mjs";
import {rectangle,triangles,scorePage,summarize,fittedPanels} from "./accuracy-metrics.mjs";
import {percentile} from "./metrics.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
const privateRoot=resolve(root,"out/recognition-acceptance");
const hash=b=>createHash("sha256").update(b).digest("hex");
const requirePrivate=path=>{
  const r=relative(privateRoot,resolve(path));
  if(!r||r.startsWith("..")||isAbsolute(r))throw Error("Use a child of out/recognition-acceptance.");
  // Ensure existing parents cannot redirect private data through symlinks.
  let p=resolve(path);while(!existsSync(p))p=dirname(p);
  const resolved=relative(realpathSync(privateRoot),realpathSync(p));
  if(resolved.startsWith("..")||isAbsolute(resolved))throw Error("Private path escapes local output root.");
  return resolve(path);
};
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
export function validateManifest(m){
  assert(m.version===1&&Array.isArray(m.documents)&&m.documents.length>0,"Invalid truth version/documents");
  const ids=new Set(),all=[];
  for(const d of m.documents){
    assert(/^[A-Za-z0-9_-]+$/.test(d.id)&&!ids.has(d.id)&&typeof d.pdf==="string"&&/^[a-f0-9]{64}$/.test(d.sha256)&&Number.isInteger(d.pageCount)&&d.pageCount>0&&["ltr","rtl"].includes(d.direction),"Invalid document identity");
    ids.add(d.id);const pages=new Set();
    for(const p of d.pages){
      assert(Number.isInteger(p.page)&&p.page>=1&&p.page<=d.pageCount&&!pages.has(p.page)&&["development","holdout"].includes(p.split)&&["ordinary","complex","non-story"].includes(p.scope)&&typeof p.stratum==="string"&&["draft","verified"].includes(p.review)&&["annotated","indeterminate"].includes(p.geometry)&&[0,90,180,270].includes(p.rotation)&&p.widthPt>0&&p.heightPt>0,"Invalid selected page");
      pages.add(p.page);all.push(p);
      assert(Array.isArray(p.panels)&&p.panels.length<=128,"Invalid panel list");
      if(p.review==="verified")assert(typeof p.reviewer==="string"&&p.reviewer.trim()&&p.reviewedAt,"Verified page must identify reviewer and date");
      if(p.geometry==="indeterminate")assert(p.panels.length===0&&p.notes,"Indeterminate page must explain ambiguity");
      const names=new Set();
      for(const [i,t] of p.panels.entries()){
        assert(typeof t.id==="string"&&!names.has(t.id)&&t.order===i+1&&[true,false,null].includes(t.border)&&(t.trimEdges===null||Array.isArray(t.trimEdges)&&new Set(t.trimEdges).size===t.trimEdges.length&&t.trimEdges.every(e=>["left","top","right","bottom"].includes(e))),"Invalid panel annotation");
        names.add(t.id);triangles(t.polygon);
      }
    }
  }
  assert(all.length>=20&&all.length<=30&&all.filter(p=>p.split==="holdout").length>=Math.ceil(all.length/3),"Sample must contain 20–30 pages and at least one third holdout");
  return m;
}
const selection=m=>m.documents.map(d=>({id:d.id,sha256:d.sha256,pageCount:d.pageCount,direction:d.direction,pages:d.pages.map(p=>({page:p.page,split:p.split,stratum:p.stratum,scope:p.scope,widthPt:p.widthPt,heightPt:p.heightPt,rotation:p.rotation}))}));
const sourceFinger=()=>hash(Buffer.concat(["panel-mapper/native/PDFIngestion.swift","panel-mapper/native/PanelRecognition.swift","panel-mapper/export/adapter.mjs","contract/executable-upstream.json"].map(p=>readFileSync(join(root,p)))));
const toPanels=p=>p.panels.map(r=>({polygon:rectangle(r.bounds),border:r.borderPresent,trimEdges:r.bleedStatus==="unknown"?null:r.trimEdges}));
const perf=r=>({p50RecognitionMs:percentile(r.recognitionMs,.5),p95RecognitionMs:percentile(r.recognitionMs,.95),elapsedMs:r.elapsedMs,peakRSSMiB:r.peakRSSMiB,retryCount:r.rasterPasses?.reduce((n,p)=>n+Math.max(0,p.length-1),0)??null});
function aggregate(rows){
  const groups={};
  for(const split of ["development","holdout"])for(const scope of ["ordinary","all"]){
    const q=rows.filter(r=>r.split===split&&(scope==="all"||r.scope===scope));
    groups[split+"/"+scope]={selected:q.length,verified:q.filter(r=>r.review==="verified").length,indeterminate:q.filter(r=>r.geometry==="indeterminate").length,
      ...Object.fromEntries(["verified","draft"].map(review=>[review,{detector:summarize(q.filter(r=>r.review===review&&r.detector).map(r=>r.detector)),rendered:summarize(q.filter(r=>r.review===review&&r.rendered).map(r=>r.rendered))}]))};
  }
  return groups;
}
export async function run(manifestPath,output,revision,capturePath){
  assert(/^[0-9a-f]{40}$/.test(revision),"Supply the candidate git commit SHA");
  mkdirSync(privateRoot,{recursive:true});
  manifestPath=requirePrivate(manifestPath);output=requirePrivate(output);
  assert(!existsSync(output),"Output directory already exists; choose a new run directory");
  const bytes=readFileSync(manifestPath),m=validateManifest(JSON.parse(bytes)),selectionHash=hash(JSON.stringify(selection(m)));
  let capture;
  if(capturePath){
    capture=JSON.parse(readFileSync(requirePrivate(capturePath)));
    assert(capture.selectionHash===selectionHash&&capture.revision===revision,"Capture does not match frozen selection/revision");
  }else{
    mkdirSync(output,{recursive:false});
    const binary=compileRecognition(output),api=loadBundle(await buildContract(process.env.PANEL_FOUNDRY_CHECKOUT));
    capture={version:1,revision,sourceFingerprint:sourceFinger(),selectionHash,hardware:{model:os.cpus()[0]?.model,arch:os.arch(),release:os.release()},configuration:{pageSizePolicy:"fit",threshold:.5},runs:[]};
    for(const d of m.documents){
      const pdf=resolve(dirname(manifestPath),d.pdf);
      assert(hash(readFileSync(pdf))===d.sha256,"Source hash changed");
      const r=recognize(binary,pdf,d.direction);
      assert(r.pages.length===d.pageCount&&r.pages.every((p,i)=>p.page===i+1),"Source page count or sequence differs");
      const map=api.exportProject(r.pages,{direction:d.direction,pageSizePolicy:"fit"},new Date("2000-01-01T00:00:00Z"));
      assert(hash(readFileSync(pdf))===d.sha256,"Source changed during evaluation");
      capture.runs.push({id:d.id,recognition:r,measurements:map.measurements,report:map.report,
        format:map.project.format});
      // Physical trim target comes from source majority (same .01pt grouping/tie as export).
      const sizes=[];
      for(const p of r.pages){let g=sizes.find(v=>Math.abs(v.widthPt-p.widthPt)<=.01&&Math.abs(v.heightPt-p.heightPt)<=.01);if(!g){g={widthPt:p.widthPt,heightPt:p.heightPt,n:0};sizes.push(g);}g.n++;}
      capture.runs.at(-1).target=sizes.reduce((a,b)=>b.n>a.n?b:a);
    }
    writeFileSync(join(output,"capture.json"),JSON.stringify(capture,null,2)+"\n",{flag:"wx"});
  }
  if(capturePath)mkdirSync(output,{recursive:false});
  const rows=[],mappingRows=[],performance=[],diagnostics={};
  for(const d of m.documents){
    assert(hash(readFileSync(resolve(dirname(manifestPath),d.pdf)))===d.sha256,"Source hash changed");
    const c=capture.runs.find(r=>r.id===d.id);assert(c,"Capture missing document");
    const r=c.recognition;
    assert(r.pages.length===d.pageCount&&r.pages.every((p,i)=>p.page===i+1)&&c.measurements.length===d.pageCount&&c.measurements.every((p,i)=>p.page===i+1),"Captured sequence differs");
    performance.push({id:d.id,pageCount:r.pages.length,...perf(r)});
    for(const p of r.pages){
      for(const code of new Set(p.diagnostics))diagnostics[code]=(diagnostics[code]??0)+1;
      if(p.kind==="unframed")diagnostics.unframed=(diagnostics.unframed??0)+1;
      const measurement=c.measurements[p.page-1],found=fittedPanels(toPanels(p),p,c.target);
      if(measurement.method==="fallback")diagnostics.substituteLayout=(diagnostics.substituteLayout??0)+1;
      // Canonical adapter's measurements are taken from resolvedPageGeometry, not logical grid.
      if(p.kind!=="blank")mappingRows.push(scorePage(found.map(x=>({...x,border:null,trimEdges:null})),measurement.actual.map(b=>({polygon:rectangle(b)}))));
    }
    for(const t of d.pages){
      const p=r.pages[t.page-1],measurement=c.measurements[t.page-1];
      assert(Math.abs(t.widthPt-p.widthPt)<.01&&Math.abs(t.heightPt-p.heightPt)<.01&&t.rotation===p.rotation,"Source dimensions/rotation differ");
      const row={document:d.id,page:t.page,split:t.split,stratum:t.stratum,scope:t.scope,review:t.review,geometry:t.geometry,method:measurement.method};
      if(t.geometry==="annotated"){
        row.detector=scorePage(t.panels,toPanels(p));
        row.rendered=scorePage(fittedPanels(t.panels,p,c.target).map(x=>({...x,border:null,trimEdges:null})),measurement.actual.map(b=>({polygon:rectangle(b)})));
      }
      rows.push(row);
    }
  }
  const report={version:1,revision,sourceFingerprint:capture.sourceFingerprint,manifestHash:hash(bytes),selectionHash,hardware:capture.hardware,configuration:capture.configuration,
    qualification:rows.every(r=>r.review==="verified")?"reviewed benchmark; owner targets still required":"DRAFT — no real-book qualification or accuracy claim",selected:rows.length,verified:rows.filter(r=>r.review==="verified").length,
    performance,diagnostics,mapping:summarize(mappingRows),groups:aggregate(rows),
    strata:Object.fromEntries([...new Set(rows.map(r=>r.stratum))].map(s=>[s,aggregate(rows.filter(r=>r.stratum===s))])),details:rows};
  writeFileSync(join(output,"report.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(`Local baseline saved: ${report.selected} selected; ${report.verified} verified. ${report.qualification}`);
  return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [manifest,output,revision,capture]=process.argv.slice(2);
  if(!manifest||!output||!revision)throw Error("Usage: accuracy manifest.json new-output-dir candidate-SHA [existing-capture.json]");
  await run(manifest,output,revision,capture);
}
