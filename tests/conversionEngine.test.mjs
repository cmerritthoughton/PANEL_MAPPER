import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {buildNative} from "../panel-mapper/engine/build.mjs";
import {generateCorpus,makePDF,special} from "../panel-mapper/bench/corpus.mjs";
const checkout=process.env.PANEL_FOUNDRY_CHECKOUT;
const {openProjectFile,readZip}=await import(pathToFileURL(resolve(checkout,"app/projectFile.ts")).href);
const {resolvedPageGeometry,validateMappingReport}=await import(pathToFileURL(resolve(checkout,"app/projectContract.ts")).href);

test("native unattended conversion engine",{timeout:240000},async(t)=>{
  const dir=mkdtempSync(join(tmpdir(),"pm-convert-"));
  try {
    const {binary}=await buildNative(checkout,join(dir,"build"),{testHooks:true});
    const manifest=generateCorpus(dir,{stress:true});
    function paths(name){return [join(dir,name+".panel-foundry.zip"),join(dir,name+".panel-mapper-report.json"),join(dir,name+".panel-mapper-summary.json")];}
    function run(file,name,args=[]){
      return spawnSync(binary,[join(dir,file),paths(name)[0],...args],{encoding:"utf8",timeout:120000,maxBuffer:16*1024*1024});
    }
    function progress(stderr){return stderr.split("\n").filter(line=>line.startsWith("{")).map(JSON.parse);}
    function absent(name){for(const p of paths(name))assert.ok(!existsSync(p),p);assert.ok(!readdirSync(dir).some(f=>f.startsWith(".mapper-export-")));}
    async function inspect(file,name,args=[]){
      const start=performance.now();
      const r=run(file,name,args),wallMs=performance.now()-start;
      assert.equal(r.status,0,r.stderr||String(r.error));
      const [zip,reportPath,summaryPath]=paths(name);
      const summary=JSON.parse(readFileSync(summaryPath)),report=JSON.parse(readFileSync(reportPath));
      assert.deepEqual(JSON.parse(r.stdout),summary);
      validateMappingReport(report);
      const archive=readFileSync(zip);
      assert.deepEqual([...await readZip(archive)].map(([k])=>k).sort(),["README.txt","project.json"]);
      const opened=await openProjectFile(archive);
      assert.equal(opened.roughs.size,0);assert.equal(opened.missing.length,0);
      assert.equal(opened.project.pageCount,summary.pageCount);assert.equal(report.pageCount,summary.pageCount);
      assert.equal(Object.keys(opened.project.plans).length,summary.pageCount);
      for(const [i,p] of summary.pages.entries()){
        assert.equal(p.page,i+1);
        const actual=resolvedPageGeometry(opened.project,p.page).panels;
        assert.deepEqual(p.panels.map(q=>q.nativeId),actual.map(q=>q.id));
        assert.deepEqual(p.panels.map(q=>q.order),actual.map(q=>q.order));
        assert.ok(p.reasonCodes.every(q=>/^[a-z0-9_]+$/.test(q)));
      }
      assert.equal(summary.opportunities.reduce((sum,o)=>sum+o.occurrences,0),report.issues.length);
      assert.ok(summary.elapsedMs>0&&summary.peakRSSMiB>0);
      assert.ok(!JSON.stringify(summary).includes(dir));
      const events=progress(r.stderr);
      for(const phase of ["recognition","mapping"]){
        assert.deepEqual(events.filter(e=>e.phase===phase).map(e=>e.completed),Array.from({length:summary.pageCount+1},(_,i)=>i));
        assert.ok(events.filter(e=>e.phase===phase).every(e=>e.total===summary.pageCount));
      }
      assert.deepEqual(events.at(-1),{phase:"complete",completed:summary.pageCount,total:summary.pageCount});
      assert.ok(!readdirSync(dir).some(f=>f.startsWith(".mapper-export-")));
      return {summary,report,project:opened.project,archive,wallMs};
    }
    const results=[];
    for(const doc of manifest.documents.filter(d=>!d.id.startsWith("special"))){
      const res=await inspect(doc.file,doc.id);
      assert.equal(res.summary.pageCount,doc.pageCount);
      assert.equal(res.summary.recoveredPages,0);
      for(const [i,p] of doc.pages.entries()){
        if(p.panels.every(q=>q.border)){
          assert.equal(res.summary.pages[i].panels.length,p.panels.length);
          assert.deepEqual(res.summary.pages[i].panels.map(q=>q.sourceId),p.panels.map(q=>"p"+q.id));
        }
      }
      results.push(res.summary);
      t.diagnostic(doc.id+": "+res.summary.pageCount+" pages, "+res.summary.elapsedMs.toFixed(1)+" ms, "+res.summary.peakRSSMiB.toFixed(2)+" MiB peak RSS; "+res.wallMs.toFixed(1)+" ms wall");
    }
    const rtl=await inspect("vector.pdf","rtl",["--direction","rtl","--title","画面 — Café 🚀"]);
    assert.equal(rtl.project.format.reading,"rtl");assert.equal(rtl.project.title,"画面 — Café 🚀");
    for(const [i,p] of special.slice(0,2).entries()){
      const file="individual-"+i+".pdf";writeFileSync(join(dir,file),makePDF([p]));
      const res=await inspect(file,"individual-"+i);
      assert.equal(res.summary.pageCount,1);
    }
    const failure=await inspect("vector.pdf","recovered",["--test-fail-page","3"]);
    assert.equal(failure.summary.recoveredPages,1);assert.equal(failure.summary.pages[2].status,"recovered");
    assert.equal(failure.summary.pages[2].panels.length,1);
    assert.equal(failure.summary.pages[2].panels[0].sourceId,undefined);
    assert.equal(failure.summary.pages[2].panels[0].bleedStatus,"unknown");
    assert.equal(failure.summary.pages[2].maximumNormalizedEdgeError,undefined);
    assert.ok(resolvedPageGeometry(failure.project,3).panels[0].infinite);
    assert.ok(failure.report.issues.some(i=>i.page===3&&i.reason==="page_recognition_failed_placeholder"));
    assert.deepEqual(failure.summary.pages.filter(p=>p.page!==3).map(p=>p.panels.map(i=>i.sourceId)),
      results[0].pages.filter(p=>p.page!==3).map(p=>p.panels.map(i=>i.sourceId)));
    for(const [name,flag] of [["cancel-recognition","--test-cancel-page"],["cancel-mapping","--test-cancel-mapping-page"]]){
      const cancelled=run("vector.pdf",name,[flag,"2"]);
      assert.equal(cancelled.status,130,cancelled.stderr);
      assert.equal(cancelled.stdout,"");assert.ok(!progress(cancelled.stderr).some(e=>e.phase==="complete"));absent(name);
    }
    // Real process interruption, not only test-hook cancellation.
    const name="cancel-signal";
    const child=spawn(binary,[join(dir,"stress-raster.pdf"),paths(name)[0]]);
    const signalResult=await new Promise((resolve,reject)=>{
      let stderr="",stdout="",sent=false;
      const timer=setTimeout(()=>{child.kill("SIGKILL");reject(new Error("Signal test timed out"));},20000);
      child.on("error",e=>{clearTimeout(timer);reject(e);});
      child.stdout.on("data",d=>stdout+=d);
      child.stderr.on("data",d=>{stderr+=d;if(!sent&&progress(stderr.slice(0,stderr.lastIndexOf("\n")+1)).some(e=>e.phase==="recognition"&&e.completed===1)){sent=true;child.kill("SIGINT");}});
      child.on("close",(code)=>{clearTimeout(timer);resolve({code,stderr,stdout,sent});});
    });
    assert.ok(signalResult.sent);assert.equal(signalResult.code,130,signalResult.stderr);
    assert.equal(signalResult.stdout,"");absent(name);
    for(const [file,name,pattern] of [["special-vector.pdf","mixed",/Mixed source page sizes/],["absent.pdf","missing",/readable local PDF/]]){
      const r=run(file,name);assert.equal(r.status,1);assert.match(r.stderr,pattern);absent(name);
    }
    const fit=await inspect("special-vector.pdf","mixed-fit",["--page-sizes","fit"]);
    assert.equal(fit.project.pageCount,3);
    assert.ok(fit.report.issues.some(i=>i.feature==="page size"&&i.category==="source"&&i.status==="approximate"));
    assert.ok(fit.summary.pages.some(p=>p.reasonCodes.includes("page_size_fitted_to_dominant_trim")));
    for(const i of [0,1,2]){
      const name="collision-"+i,p=paths(name);writeFileSync(p[i],"existing");
      const r=run("vector.pdf",name);assert.equal(r.status,1);assert.equal(readFileSync(p[i],"utf8"),"existing");
      p.forEach((path,j)=>{if(i!==j)assert.ok(!existsSync(path));});rmSync(p[i]);
    }
    // Inject a late collision at each publication destination after preflight.
    // Previously published sidecars must roll back; the colliding file remains.
    for(const i of [0,1,2]){
      const name="late-collision-"+i,p=paths(name);
      const r=run("vector.pdf",name,["--test-create-collision",p[i]]);
      assert.equal(r.status,1,r.stderr);
      assert.equal(readFileSync(p[i],"utf8"),"late collision");
      p.forEach((path,j)=>{if(i!==j)assert.ok(!existsSync(path));});rmSync(p[i]);
      absent(name);
    }
    const again=run("vector.pdf","vector");assert.equal(again.status,1);
    assert.ok(existsSync(paths("vector")[0]));
  } finally{rmSync(dir,{recursive:true,force:true});}
});
