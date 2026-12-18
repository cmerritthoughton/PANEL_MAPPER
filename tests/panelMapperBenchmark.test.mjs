import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cases, special, generateCorpus, makePDF } from "../panel-mapper/bench/corpus.mjs";
import { bounds, iou, percentile, score } from "../panel-mapper/bench/metrics.mjs";

test("synthetic corpus has exactly one truth page per PDF page, normalized borders and original roles",()=>{
  const dir=mkdtempSync(join(tmpdir(),"mapper-corpus-test-"));
  try{
    const m=generateCorpus(dir,{stress:true});
    assert.equal(m.documents.length,6);
    assert.deepEqual(m.documents.map(d=>d.pageCount),[14,14,3,3,250,250]);
    for(const d of m.documents){
      const bytes=readFileSync(join(dir,d.file));
      assert.equal(bytes.subarray(0,8).toString(),"%PDF-1.4");
      assert.match(bytes.toString("latin1"),new RegExp("/Type /Pages /Count "+d.pageCount+" /Kids"));
      assert.equal((bytes.toString("latin1").match(/\/Type \/Page \/Parent/g)??[]).length,d.pageCount);
      assert.deepEqual(d.pages.map(p=>p.page),Array.from({length:d.pageCount},(_,i)=>i+1));
      for(const p of d.pages){
        assert.deepEqual(p.panels.map(r=>r.order),p.panels.map((_,i)=>i+1));
        assert.deepEqual(p.panels.map(r=>r.id),p.panels.map((_,i)=>String(i+1)));
        for(const r of p.panels){
          assert.equal(r.polygon.length,4); assert.equal(typeof r.border,"boolean");assert.equal(typeof r.bleed,"boolean");
          assert.ok(r.polygon.every(pt=>pt.every(x=>Number.isFinite(x)&&x>=-1e-8&&x<=1+1e-8)));
        }
      }
    }
    const vector=m.documents[0],raster=m.documents[1];
    assert.deepEqual(vector.pages,raster.pages);
    assert.equal(vector.pages.find(p=>p.id==="blank").panels[0].placeholder,true);
    assert.equal(vector.pages.find(p=>p.id==="infinite").panels[0].border,false);
    assert.equal(vector.pages.find(p=>p.id==="infinite").panels[0].bleed,false);
    assert.equal(vector.pages.find(p=>p.id==="full-bleed").panels[0].bleed,true);
    assert.equal(vector.pages.find(p=>p.id==="cover").role,"cover");
    const rotated=m.documents[2].pages[0];
    assert.deepEqual([rotated.widthPt,rotated.heightPt,rotated.rotation],[720,576,90]);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test("vector fixture is deterministic, raster fixture contains image not vector panel operators",()=>{
  assert.deepEqual(makePDF(cases),makePDF(cases));
  const vector=Buffer.from(makePDF([cases[3]])).toString("latin1"),raster=Buffer.from(makePDF([cases[3]],true)).toString("latin1");
  assert.match(vector,/ re S/);assert.match(raster,/\/Subtype \/Image/);assert.doesNotMatch(raster,/ re S/);
  const specials=Buffer.from(makePDF(special)).toString("latin1");
  assert.match(specials,/\/CropBox \[19 31 595 751\] \/Rotate 90/);
});

test("metric matching distinguishes duplicate boxes, misses and incorrect dimensions without inflating recall",()=>{
  const r={x:.1,y:.1,w:.8,h:.8};
  assert.equal(iou(r,r),1);assert.equal(iou(r,{x:0,y:0,w:.05,h:.05}),0);
  assert.equal(percentile([4,1,2,3],.5),2);assert.equal(percentile([4,1,2,3],.95),4);
  const p={page:1,id:"test",widthPt:576,heightPt:720,rotation:0,panels:[{polygon:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]]}]};
  assert.ok(Math.abs(bounds(p.panels[0].polygon).w-.8)<1e-9);
  const doc={pageCount:1,pages:[p]};
  const s=score(doc,{pageCount:1,pages:[{page:1,widthPt:576,heightPt:720,rotation:0,candidates:[r,r]}]});
  assert.equal(s.tp,1);assert.equal(s.fp,1);assert.equal(s.fn,0);
  assert.equal(s.precision,.5);assert.equal(s.recall,1);assert.equal(s.exactCountPages,0);
  const miss=score(doc,{pageCount:0,pages:[]});assert.equal(miss.fn,1);assert.equal(miss.recall,0);assert.equal(miss.exactPageCount,false);
});
