import assert from "node:assert/strict";
import test from "node:test";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {generateCorpus,makePDF,denseGridCases,cases as cleanCases} from "../panel-mapper/bench/corpus.mjs";
import {iou} from "../panel-mapper/bench/metrics.mjs";
import {compileRecognition,recognize,evaluate,expectedOrder} from "../panel-mapper/bench/recognition.mjs";
import {PdfWriter} from "../fixtures/pdfWriter.ts";

function rawPDF(contents){
  const w=new PdfWriter(),catalog=w.reserve(),tree=w.reserve(),pages=[];
  for(const content of contents){
    const stream=w.add(`<< /Length ${content.length} >>`,content);
    pages.push(w.add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 576 720] /Resources << >> /Contents ${stream} 0 R >>`));
  }
  w.object(tree,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(p=>p+" 0 R").join(" ")}] >>`);
  w.object(catalog,`<< /Type /Catalog /Pages ${tree} 0 R >>`);
  return w.finish(catalog,w.add("<< >>"));
}
test("production panel recognizer", {skip:process.platform!=="darwin"},async t=>{
  const dir=mkdtempSync(join(tmpdir(),"mapper-recognition-"));
  try{
    const binary=compileRecognition(dir),corpus=generateCorpus(dir,{stress:true});
    const run=(doc,direction="ltr")=>recognize(binary,join(dir,doc.file),direction);
    await t.test("all clean rectilinear vector/raster/stress cases achieve exact counts, order and per-panel IoU ≥ .95",()=>{
      for(const d of corpus.documents){
        const result=run(d),m=evaluate(d,result);
        assert.equal(m.pageCount,d.pageCount,d.id);assert.equal(m.dimensions,d.pageCount,d.id);
        assert.equal(m.exactCount,m.clean,d.id);assert.equal(m.exactOrder,m.clean,d.id);
        assert.ok(m.minIoU>=.95,`${d.id}: ${m.minIoU}`);
        assert.equal(m.precision,1,d.id);assert.equal(m.recall,1,d.id);
        for(const [i,p] of result.pages.entries()){
          assert.equal(p.page,i+1);assert.deepEqual(p.panels.map(r=>r.order),p.panels.map((_,j)=>j+1));
          if(d.pages[i].panels.every(r=>r.border)){
            assert.ok(p.panels.every(r=>r.borderPresent&&r.geometryStatus==="measured"));
            assert.equal(p.margins.status,"measured");
          }
          if(d.encoding==="raster")assert.ok(p.rasterUsed);
        }
      }
    });
    await t.test("displayed LTR/RTL, unequal gutters, measured margins and deterministic evidence",()=>{
      for(const d of corpus.documents.slice(0,4)){
        const ltr=run(d),rtl=run(d,"rtl");
        assert.deepEqual(run(d).pages,ltr.pages);
        const m=evaluate(d,rtl,"rtl");assert.equal(m.exactOrder,m.clean,d.id);
        for(const [i,truth] of d.pages.entries()){
          const p=ltr.pages[i],q=rtl.pages[i];
          if(!truth.panels.every(r=>r.border))continue;
          assert.ok(expectedOrder(truth).every((r,j)=>iou(r,p.panels[j].bounds)>=.95));
          assert.ok(expectedOrder(truth,"rtl").every((r,j)=>iou(r,q.panels[j].bounds)>=.95));
          const bounds=expectedOrder(truth);
          assert.ok(Math.abs(p.margins.left-Math.min(...bounds.map(r=>r.x)))<.005);
          assert.ok(Math.abs(p.margins.bottom-(1-Math.max(...bounds.map(r=>r.y+r.h))))<.005);
          if(truth.id==="unequal-gutters"){
            const gx=p.gutters.filter(g=>g.axis==="x").map(g=>g.width);
            for(const expected of [.03,.06])assert.ok(gx.some(x=>Math.abs(x-expected)<.005),JSON.stringify(gx));
            assert.ok(p.gutters.some(g=>g.axis==="y"&&Math.abs(g.width-.065)<.005));
          }
        }
      }
    });
    await t.test("original ambiguous fixtures retain pages without claiming geometry or ink that is not visible",()=>{
      for(const d of corpus.documents.slice(0,2)){
        const {pages}=run(d);
        for(const id of ["infinite","full-bleed","cover"]){
          const p=pages[d.pages.findIndex(r=>r.id===id)];
          assert.equal(p.kind,"unframed");assert.equal(p.panels.length,1);
          const [r]=p.panels;assert.equal(r.geometryStatus,"inferred");assert.equal(r.borderPresent,false);
          assert.equal(r.bleedStatus,"unknown");assert.deepEqual(r.trimEdges,[]);
          assert.ok(p.diagnostics.includes("unframed_extent_and_edge_contact_uncertain"));
        }
        const blank=pages[d.pages.findIndex(r=>r.id==="blank")];
        assert.equal(blank.kind,"blank");assert.deepEqual(blank.panels,[]);
        const art=pages[d.pages.findIndex(r=>r.id==="internal-art")];
        assert.equal(art.panels.length,4);assert.ok(art.diagnostics.includes("nested_rectangle_suppressed_inset_not_supported"));
      }
    });
    await t.test("true edge contact independent of border, explicit closed lines, transformed and clipped paths",()=>{
      const f=join(dir,"edge.pdf");
      writeFileSync(f,rawPDF([
        "0 g 0 0 220 720 re f", // unframed, ink visibly reaches left/top/bottom
        "0 G 2 w 0 100 400 500 re S", // framed, left trim contact
        "0 G 2 w 60 600 m 500 600 l 500 120 l 60 120 l h S",
        "q 2 0 0 2 20 30 cm 0 G 1 w 20 20 200 250 re S Q",
        "q 50 50 100 100 re W n 0 G 2 w 0 0 400 600 re S Q",
        "0 G 2 w 60 100 m 500 100 500 600 60 600 c h S"
      ]));
      const p=recognize(binary,f).pages;
      assert.equal(p[0].kind,"unframed");assert.equal(p[0].panels[0].borderPresent,false);
      assert.equal(p[0].panels[0].bleedStatus,"inferred");assert.deepEqual(p[0].panels[0].trimEdges,["left","top","bottom"]);
      assert.equal(p[1].panels[0].borderPresent,true);assert.equal(p[1].panels[0].bleedStatus,"measured");assert.deepEqual(p[1].panels[0].trimEdges,["left"]);
      assert.equal(p[2].panels[0].evidence,"vector");
      assert.equal(p[3].panels[0].evidence,"vector");
      assert.ok(p[4].rasterUsed);assert.ok(p[4].diagnostics.includes("incomplete_vector_evidence"));
      assert.equal(p[5].kind,"unframed");assert.ok(p[5].rasterUsed);
    });
    await t.test("dense artwork does not displace narrow framed gutters, including 2 × 4 grids",()=>{
      const f=join(dir,"dense-grid.pdf");writeFileSync(f,makePDF(denseGridCases,true));
      for(const direction of ["ltr","rtl"]){
        const {pages}=recognize(binary,f,direction);
        for(const [i,truth] of denseGridCases.entries()){
          const observed=pages[i];assert.equal(observed.panels.length,truth.panels.length,truth.id);
          const expected=[...truth.panels].sort((a,b)=>Math.abs(a.y-b.y)>1e-5?a.y-b.y:direction==="ltr"?a.x-b.x:b.x-a.x);
          for(const [j,p] of expected.entries())assert.ok(iou(p,observed.panels[j].bounds)>=.95,truth.id+" panel "+j);
          assert.ok(observed.panels.every(p=>p.borderPresent));
        }
      }
    });
    await t.test("explicit raster scales preserve displayed coordinates, rotation, and pixel bounds",()=>{
      const f=join(dir,"scaled.pdf");
      const cases=[{...cleanCases[3]},{...cleanCases[4],rotation:90,cropOffset:[19,31]}];
      writeFileSync(f,makePDF(cases,true));
      const base=recognize(binary,f,"ltr",["baseline"]);
      for(const [mode,factor] of [["scale150",1.5],["scale200",2]]){
        const r=recognize(binary,f,"ltr",[mode]);
        for(const [i,p] of r.pages.entries()){
          const q=base.pages[i],pass=r.rasterPasses[i][0],old=base.rasterPasses[i][0];
          assert.equal(p.rotation,q.rotation);assert.equal(p.widthPt,q.widthPt);assert.equal(p.heightPt,q.heightPt);
          assert.ok(Math.abs(pass.width-old.width*factor)<=1);assert.ok(Math.abs(pass.height-old.height*factor)<=1);
          assert.ok(Math.max(pass.width,pass.height)<=2048);
          assert.equal(p.panels.length,q.panels.length);
          for(const [j,panel] of p.panels.entries())assert.ok(iou(panel.bounds,q.panels[j].bounds)>=.95,mode);
        }
      }
      const active=recognize(binary,f);
      assert.deepEqual(active.pages,base.pages,"uniform grids need no retry");
      assert.ok(active.rasterPasses.every(p=>p.length===1));
      const selected=recognize(binary,f,"ltr",["scale150","--pages=2"]);
      assert.deepEqual(selected.pages.map(p=>p.page),[2]);
      assert.equal(selected.rasterPasses.length,1);
      const invalid=spawnSync(binary,["ltr",f,"--pages=99"],{encoding:"utf8"});
      assert.notEqual(invalid.status,0);
    });
    await t.test("refinement accepts only independently corroborated cuts and rejects lost cells",()=>{
      const r=spawnSync(binary,["--test-refinement"],{encoding:"utf8"});
      assert.equal(r.status,0,r.stderr);assert.equal(r.stdout.trim(),"ok");
    });
    await t.test("candidate/line limits and cancellation finish without claiming a completed job",()=>{
      const f=join(dir,"dense.pdf");
      // 561 disjoint tiny line rectangles plus dozens of larger, overlapping rectangles.
      const content=["0 G .8 w",...Array.from({length:561},(_,i)=>`${i%33*17} ${Math.floor(i/33)*40} 12 25 re S`),
        ...Array.from({length:520},(_,i)=>`${i%40} ${i%35} ${300+i%31} ${350+i%37} re S`)].join("\n");
      writeFileSync(f,rawPDF([content]));
      const [p]=recognize(binary,f).pages;
      assert.ok(p.panels.length<=128);assert.ok(p.diagnostics.some(d=>d.includes("limit")));
      const r=spawnSync(binary,["ltr",join(dir,"raster.pdf"),"cancel"],{encoding:"utf8",timeout:10000});
      assert.notEqual(r.status,0);assert.match(r.stderr,/cancelled/i);assert.equal(r.stdout,"");
    });
  }finally{rmSync(dir,{recursive:true,force:true});}
});
