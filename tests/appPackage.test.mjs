import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {buildApp} from "../panel-mapper/app/build.mjs";
import {generateCorpus,makePDF,denseGridCases} from "../panel-mapper/bench/corpus.mjs";
const checkout=process.env.PANEL_FOUNDRY_CHECKOUT;
const {openProjectFile,readZip}=await import(pathToFileURL(resolve(checkout,"app/projectFile.ts")).href);
const {resolvedPageGeometry,validateMappingReport}=await import(pathToFileURL(resolve(checkout,"app/projectContract.ts")).href);
function run(cmd,args){return spawnSync(cmd,args,{encoding:"utf8",timeout:120000});}
function ok(r){assert.equal(r.status,0,r.stderr||String(r.error));return r.stdout;}
test("signed standalone macOS package, extracted production engine and editable output",{timeout:240000},async(t)=>{
  const dir=mkdtempSync(join(tmpdir(),"pm-app-"));
  try{
    const {archive}=await buildApp(checkout,join(dir,"build"));
    await assert.rejects(buildApp(checkout,join(dir,"build")),/already exists/);
    const extracted=join(dir,"unpacked");
    ok(run("/usr/bin/ditto",["-x","-k",archive,extracted]));
    const app=join(extracted,"Panel Mapper.app"),binary=join(app,"Contents/MacOS/Panel Mapper");
    ok(run("/usr/bin/codesign",["--verify","--strict",app]));
    assert.deepEqual(readdirSync(app,{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).map(d=>join(d.parentPath??d.path,d.name).slice(app.length+1)).sort(),["Contents/Info.plist","Contents/MacOS/Panel Mapper","Contents/Resources/panel-mapper-contract.js","Contents/_CodeSignature/CodeResources"].sort());
    const manifest=generateCorpus(dir,{stress:true});
    for(const doc of manifest.documents.filter(d=>!d.id.startsWith("special"))){
      const stem=join(dir,doc.id+"-app"),zip=stem+".panel-foundry.zip";
      const data=JSON.parse(ok(run(binary,["--verify-package",join(dir,doc.file),zip])));
      const bytes=readFileSync(zip),opened=await openProjectFile(bytes);
      const report=JSON.parse(readFileSync(stem+".panel-mapper-report.json"));
      validateMappingReport(report);
      assert.deepEqual([...await readZip(bytes)].map(([key])=>key).sort(),["README.txt","project.json"]);
      assert.equal(opened.roughs.size,0);assert.equal(opened.missing.length,0);
      assert.equal(opened.project.pageCount,doc.pageCount);assert.equal(data.pageCount,doc.pageCount);
      assert.equal(data.recoveredPages,0);assert.equal(report.pageCount,doc.pageCount);
      for(const page of data.pages)assert.deepEqual(page.panels.map(p=>p.nativeId),resolvedPageGeometry(opened.project,page.page).panels.map(p=>p.id));
      assert.notEqual(run(binary,["--verify-package",join(dir,doc.file),zip]).status,0);
      assert.deepEqual(readFileSync(zip),bytes);
      t.diagnostic(`${doc.id}: ${data.pageCount} pages, ${data.elapsedMs.toFixed(1)} ms, ${data.peakRSSMiB.toFixed(2)} MiB`);
    }
    // Dense raster panels must make it through the actual native project
    // writer as the intended topology, not merely an equal-count fallback.
    const dense=join(dir,"dense-grid.pdf"),denseZip=join(dir,"dense-grid.panel-foundry.zip");
    writeFileSync(dense,makePDF(denseGridCases,true));
    const result=JSON.parse(ok(run(binary,["--verify-package",dense,denseZip])));
    const project=(await openProjectFile(readFileSync(denseZip))).project;
    assert.equal(project.pageCount,denseGridCases.length);
    for(const [i,[cols,rows]] of [[2,4],[2,3],[3,4]].entries()){
      const grid=project.plans[i+1].grid;
      assert.equal(grid.cols,cols);assert.equal(grid.rows,rows);
      assert.equal(new Set(grid.cells).size,cols*rows);
      assert.equal(resolvedPageGeometry(project,i+1).panels.length,cols*rows);
      assert.notEqual(result.pages[i].method,"fallback");
    }
    assert.equal(resolvedPageGeometry(project,4).panels.length,6);
    const mixed=join(dir,"mixed.panel-foundry.zip");
    const r=run(binary,["--verify-package",join(dir,"special-vector.pdf"),mixed]);
    assert.notEqual(r.status,0);assert.match(r.stderr,/Mixed source page sizes/);assert.ok(!existsSync(mixed));
    const fitted=JSON.parse(ok(run(binary,["--verify-package",join(dir,"special-vector.pdf"),mixed,"--fit-page-sizes"])));
    assert.equal(fitted.pageCount,3);
    assert.equal((await openProjectFile(readFileSync(mixed))).project.pageCount,3);
    const fitReport=JSON.parse(readFileSync(join(dir,"mixed.panel-mapper-report.json")));
    validateMappingReport(fitReport);
    assert.ok(fitReport.issues.some(i=>i.feature==="page size"&&i.category==="source"));
    assert.ok(fitted.pages.some(p=>p.reasonCodes.includes("page_size_fitted_to_dominant_trim")));
  }finally{rmSync(dir,{recursive:true,force:true});}
});
