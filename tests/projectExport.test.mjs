import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {buildContract} from "../panel-mapper/export/build-contract.mjs";
import {loadBundle,writeMappedProject} from "../panel-mapper/export/local-output.mjs";
import {generateCorpus,makePDF,special} from "../panel-mapper/bench/corpus.mjs";
import {compileRecognition,recognize} from "../panel-mapper/bench/recognition.mjs";

const checkout=process.env.PANEL_FOUNDRY_CHECKOUT;
const importer=f=>import(pathToFileURL(resolve(checkout,"app",f)).href);
const adapter=loadBundle(await buildContract(checkout));
const {openProjectFile,projectFile,readZip}=await importer("projectFile.ts");
const {resolvedPageGeometry,validateMappingReport}=await importer("projectContract.ts");
const {setPageGrid}=await importer("project.ts");
const json=x=>JSON.parse(JSON.stringify(x));
const when=new Date("2026-01-01T00:00:00Z");
const bounds=poly=>{const x=Math.min(...poly.map(p=>p[0])),y=Math.min(...poly.map(p=>p[1]));return {x,y,w:Math.max(...poly.map(p=>p[0]))-x,h:Math.max(...poly.map(p=>p[1]))-y};};
function panel(b,i,style={}){
  return {id:"p"+(i+1),order:i+1,bounds:b,borderPresent:true,borderStatus:"measured",geometryStatus:"measured",bleedStatus:"measured",trimEdges:[],...style};
}
function observation(page,panels,kind="framed",direction="ltr"){
  return {page,kind,direction,widthPt:576,heightPt:720,rotation:0,panels,gutters:[],diagnostics:[]};
}
async function verify(result,pages){
  const entries=await readZip(result.archive);
  assert.deepEqual([...entries.keys()].sort(),["README.txt","project.json"]);
  const opened=await openProjectFile(result.archive);
  assert.equal(opened.roughs.size,0);assert.equal(opened.missing.length,0);
  assert.deepEqual(opened.project,json(result.project));
  assert.equal(opened.project.pageCount,pages.length);
  assert.deepEqual(opened.project.format.trim,{width:pages[0].widthPt/72,height:pages[0].heightPt/72});
  validateMappingReport(json(result.report));
  for(const [i,p] of pages.entries()){
    const actual=resolvedPageGeometry(opened.project,p.page).panels.map(p=>bounds(p.polygons[0]));
    assert.deepEqual(actual,json(result.measurements[i].actual));
    assert.equal(actual.length,Math.max(1,p.panels.length));
    for(const [j,b] of actual.entries()){
      assert.ok(b.w>0&&b.h>0);
      if(result.measurements[i].errors[j]>.0002)assert.ok(result.report.issues.some(k=>k.page===p.page&&k.feature==="panel "+(j+1)+" geometry"));
    }
  }
  return opened.project;
}
const polygons=JSON.parse(readFileSync(new URL("../contract/examples/golden.geometry.json",import.meta.url)));
const golden=[
  observation(1,polygons.map((p,i)=>panel(bounds(p),i))),
  observation(2,[panel({x:.0625,y:.05,w:.875,h:.9},0,{borderPresent:false})],"unframed"),
  observation(3,[panel({x:0,y:0,w:1,h:1},0,{trimEdges:["left","right","top","bottom"]})]),
  observation(4,[],"blank"),
  observation(5,[panel({x:0,y:0,w:1,h:1},0,{borderPresent:false,trimEdges:["left","right","top","bottom"]})],"unframed")
];

test("golden unequal grid, independent border/bleed flags, native import/edit/save",async()=>{
  const result=adapter.exportProject(golden,{title:"Golden layout",rolesByPage:{3:"cover",4:"blank"}},when);
  const project=await verify(result,golden);
  assert.ok(result.measurements.every(m=>m.maxError<.0002),JSON.stringify(result.measurements));
  const styles=project.composer.panelStyles;
  assert.equal(styles["2:Custom grid:1"].stroke,false);
  assert.equal(styles["2:Custom grid:1"].bleed,false);
  assert.equal(styles["3:Custom grid:1"].stroke,true);
  assert.equal(styles["3:Custom grid:1"].bleed,true);
  assert.equal(styles["5:Custom grid:1"].stroke,false);
  assert.equal(styles["5:Custom grid:1"].bleed,true);
  assert.equal(project.plans[3].role,"editorial");
  assert.equal(project.plans[4].role,"blank");
  const changed=setPageGrid(project,1,{cols:2,rows:1,cells:[1,2]});
  const saved=await openProjectFile(projectFile(changed,new Map(),when));
  assert.deepEqual(saved.project,changed);
  assert.equal(resolvedPageGeometry(saved.project,1).panels.length,2);
  assert.deepEqual(resolvedPageGeometry(saved.project,2),resolvedPageGeometry(project,2));
});

test("unsupported tiling and partial bleed are explicit; output cannot overwrite",async()=>{
  const pages=[observation(1,[panel({x:.1,y:.1,w:.2,h:.2},0),panel({x:.6,y:.6,w:.2,h:.2},1)]),
    observation(2,[panel({x:0,y:.1,w:.8,h:.8},0,{trimEdges:["left"]})])];
  const result=adapter.exportProject(pages,{},when);
  await verify(result,pages);
  assert.equal(result.measurements[0].method,"fallback");
  assert.ok(result.report.issues.some(i=>i.page===2&&i.status==="unsupported"));
  const dir=mkdtempSync(join(tmpdir(),"pm-export-output-"));
  try {
    const target=join(dir,"book.panel-foundry.zip"),report=join(dir,"book.panel-mapper-report.json");
    const malformed=json(pages);malformed[0].panels[0].bounds.w=-1;
    assert.throws(()=>writeMappedProject(adapter,malformed,{},target,when),/Invalid panel/);
    assert.ok(!existsSync(target)&&!existsSync(report));
    writeFileSync(target,"existing");
    assert.throws(()=>writeMappedProject(adapter,pages,{},target,when));
    assert.equal(readFileSync(target,"utf8"),"existing");assert.ok(!existsSync(report));
    rmSync(target);writeFileSync(report,"existing report");
    assert.throws(()=>writeMappedProject(adapter,pages,{},target,when));
    assert.ok(!existsSync(target));assert.equal(readFileSync(report,"utf8"),"existing report");
    rmSync(report);
    writeMappedProject(adapter,pages,{},target,when);
    assert.deepEqual(readFileSync(target),Buffer.from(result.archive));
    assert.throws(()=>writeMappedProject(adapter,malformed,{},target,when));
    assert.deepEqual(readFileSync(target),Buffer.from(result.archive));
    assert.deepEqual(JSON.parse(readFileSync(report,"utf8")),json(result.report));
  } finally{rmSync(dir,{recursive:true,force:true});}
});

test("mixed sizes fit proportionally into dominant trim only when explicitly enabled",async()=>{
  const pages=[
    {...observation(1,[panel({x:0,y:0,w:1,h:1},0,{trimEdges:["left","right","top","bottom"]})]),widthPt:800,heightPt:600,rotation:180},
    observation(2,[panel({x:.1,y:.1,w:.8,h:.8},0)]),
    observation(3,[panel({x:.1,y:.1,w:.8,h:.8},0)])
  ];
  const original=json(pages);
  assert.throws(()=>adapter.exportProject(pages,{},when),/Mixed source page sizes/);
  const fitted=adapter.exportProject(pages,{pageSizePolicy:"fit"},when);
  assert.deepEqual(pages,original);
  assert.equal(fitted.project.pageCount,3);
  assert.deepEqual(json(fitted.project.format.trim),{width:8,height:10});
  const report=json(fitted.report);validateMappingReport(report);
  const adjustments=report.issues.filter(i=>i.feature==="page size");
  assert.equal(adjustments.length,1);assert.equal(adjustments[0].page,1);
  assert.match(adjustments[0].reason,/800 × 600 pt.*576 × 720 pt.*0.720000/);
  assert.ok(report.issues.some(i=>i.page===1&&i.feature.includes("bleed")&&i.status==="unsupported"));
  const opened=await openProjectFile(fitted.archive);
  assert.equal(opened.project.pageCount,3);assert.equal(opened.roughs.size,0);
  assert.deepEqual([...await readZip(fitted.archive)].map(([k])=>k).sort(),["README.txt","project.json"]);
  assert.ok([1,2,3].every(p=>resolvedPageGeometry(opened.project,p).panels.length===1));
  // The first outlier cannot choose the format; a genuine tie uses first.
  const tied=adapter.exportProject(pages.slice(0,2),{pageSizePolicy:"fit"},when);
  assert.deepEqual(json(tied.project.format.trim),{width:800/72,height:600/72});
  // Uniform input remains exactly the same project under either policy.
  const uniform=[observation(1,[panel({x:.1,y:.1,w:.8,h:.8},0)])];
  assert.deepEqual(json(adapter.exportProject(uniform,{},when).project),json(adapter.exportProject(uniform,{pageSizePolicy:"fit"},when).project));
  assert.throws(()=>adapter.exportProject([{...uniform[0],widthPt:-1}],{pageSizePolicy:"fit"},when),/Invalid recognition/);
});

test("whole synthetic books: vector, raster, RTL, 250 pages, rotated/wide, mixed-size rejection",{timeout:240000},async(t)=>{
  const dir=mkdtempSync(join(tmpdir(),"pm-export-corpus-"));
  try {
    const manifest=generateCorpus(dir,{stress:true}),binary=compileRecognition(dir);
    const inputs=[...manifest.documents.filter(d=>!d.id.startsWith("special")).map(d=>[d.id,d.file,"ltr"]),["rtl","vector.pdf","rtl"]];
    for(const [i,p] of special.slice(0,2).entries()){
      const file="individual-"+i+".pdf";writeFileSync(join(dir,file),makePDF([p]));inputs.push([file,file,"ltr"]);
    }
    for(const [name,file,direction] of inputs){
      const pages=recognize(binary,join(dir,file),direction).pages;
      const start=performance.now(),result=adapter.exportProject(pages,{direction},when);
      const ms=performance.now()-start;
      await verify(result,pages);
      const framed=result.measurements.filter((m,i)=>pages[i].kind==="framed");
      const max=Math.max(...framed.map(m=>m.maxError));
      t.diagnostic(name+": "+pages.length+" pages; "+ms.toFixed(0)+" ms export; framed max error "+max.toFixed(6)+"; "+result.archive.length+" bytes");
      assert.ok(framed.every(m=>m.method!=="fallback"),name);
      assert.ok(max<.05,name+" "+max);
    }
    const mixed=recognize(binary,join(dir,"special-vector.pdf")).pages;
    assert.throws(()=>adapter.exportProject(mixed),/Mixed source page sizes/);
  } finally{rmSync(dir,{recursive:true,force:true});}
});
