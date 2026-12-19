import assert from "node:assert/strict";
import test from "node:test";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {generateCorpus,makePDF,cases,special} from "../panel-mapper/bench/corpus.mjs";
import {PdfWriter} from "../fixtures/pdfWriter.ts";

test("native local decoder acceptance", {skip:process.platform!=="darwin"}, async t=>{
  const dir=mkdtempSync(join(tmpdir(),"mapper-ingestion-"));
  try{
    const binary=join(dir,"ingestion");
    const compile=spawnSync("swiftc",["-O","-module-cache-path",join(dir,"cache"),"-o",binary,
      "panel-mapper/native/PDFIngestion.swift","tests/PDFIngestionHarness.swift"],{encoding:"utf8"});
    assert.equal(compile.status,0,compile.stderr);
    const run=(mode,file)=>spawnSync(binary,[mode,file],{encoding:"utf8",maxBuffer:32*1024*1024});
    const decode=(mode,file)=>{const r=run(mode,file);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
    const corpus=generateCorpus(dir,{stress:true});
    const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
    await t.test("source page index, dimensions, rotation and polygons match all vector/raster/stress truth",()=>{
      for(const doc of corpus.documents){
        const pages=decode("auto",join(dir,doc.file));
        assert.equal(pages.length,doc.pageCount);
        for(const [i,p] of pages.entries()){
          const expected=doc.pages[i];
          assert.equal(p.metadata.page,i+1);near(p.metadata.widthPt,expected.widthPt);near(p.metadata.heightPt,expected.heightPt);
          assert.equal(p.metadata.rotation,expected.rotation);
          if(doc.encoding==="raster"){
            assert.ok(p.vector.externalObjectOperators>0);
            assert.ok(p.rasterWidth<=512&&p.rasterHeight<=512);
            if(expected.role!=="blank"&&expected.panels.some(r=>r.border)) assert.ok(p.darkPixels>0);
          }else{
            const paths=p.vector.paths.filter(r=>r.paint==="stroke"&&r.points.length===5);
            const truth=expected.panels.filter(r=>r.border);
            assert.ok(paths.length>=truth.length);
            for(const [j,region] of truth.entries()){
              // Compare unordered corners (PDF rectangle begins at bottom-left).
              for(const [x,y] of region.polygon)assert.ok(paths[j].points.some(q=>Math.abs(q.x-x)<1e-5&&Math.abs(q.y-y)<1e-5));
            }
          }
        }
      }
    });
    await t.test("all four rotations, nonzero crop offsets, inverse coordinates and physical page sizes",()=>{
      const file=join(dir,"rotations.pdf");
      const variants=[0,90,180,270].map(rotation=>({...special[0],rotation}));
      writeFileSync(file,makePDF(variants));
      const pages=decode("roundtrip",file);
      for(const [i,p] of pages.entries()){
        const r=variants[i],s=r.panels[0];
        assert.equal(p.metadata.rotation,r.rotation);
        assert.deepEqual([p.metadata.widthPt,p.metadata.heightPt],r.rotation%180?[720,576]:[576,720]);
        const transform=(x,y)=>r.rotation===90?[1-y,x]:r.rotation===180?[1-x,1-y]:r.rotation===270?[y,1-x]:[x,y];
        for(const [x,y] of [[s.x,s.y],[s.x+s.w,s.y],[s.x+s.w,s.y+s.h],[s.x,s.y+s.h]].map(([x,y])=>transform(x,y)))
          assert.ok(p.vector.paths[0].points.some(q=>Math.abs(q.x-x)<1e-5&&Math.abs(q.y-y)<1e-5));
      }
    });
    await t.test("graphics transforms, clipping and text metadata remain separate from recognition",()=>{
      const w=new PdfWriter(),catalog=w.reserve(),tree=w.reserve();
      const font=w.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
      const content="q 2 0 0 2 20 30 cm 10 20 40 50 re S Q q 0 0 100 100 re W n 0 0 200 200 re S Q BT /F1 12 Tf 10 10 Td (test) Tj ET";
      const stream=w.add(`<< /Length ${content.length} >>`,content);
      const page=w.add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [-10 -20 210 220] /CropBox [-10 -20 190 180] /UserUnit 2 /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${stream} 0 R >>`);
      w.object(tree,`<< /Type /Pages /Count 1 /Kids [${page} 0 R] >>`); w.object(catalog,`<< /Type /Catalog /Pages ${tree} 0 R >>`);
      const file=join(dir,"transform.pdf");writeFileSync(file,w.finish(catalog,w.add("<< >>")));
      const [p]=decode("auto",file);
      assert.equal(p.vector.textShowOperators,1);assert.equal(p.vector.incomplete,true);
      assert.equal(p.vector.paths[1].clippedOrUncertain,true);assert.ok(p.rasterWidth>0);
      near(p.vector.paths[0].points[0].x,.25);near(p.vector.paths[0].points[0].y,.55);
      near(p.metadata.widthPt,400);near(p.metadata.heightPt,400);
    });
    await t.test("corrupt, missing, encrypted, too many pages and cancellation produce explicit failures",()=>{
      const bad=join(dir,"corrupt.pdf");writeFileSync(bad,"not a PDF");
      const failed=(mode,file,re)=>{const r=run(mode,file);assert.notEqual(r.status,0);assert.match(r.stderr,re);assert.equal(r.stdout,"");};
      failed("auto",bad,/Cannot open PDF/);failed("auto",join(dir,"missing.pdf"),/readable local PDF/);
      const encrypted=join(dir,"locked.pdf"),enc=run("encrypt",encrypted);assert.equal(enc.status,0,enc.stderr);
      failed("auto",encrypted,/Encrypted PDF/);
      const long=join(dir,"too-many.pdf");writeFileSync(long,makePDF(Array(401).fill(cases[0])));
      assert.match(readFileSync("contract/PROJECT_FILE_SPEC.md","utf8"),/1–400/);
      failed("auto",long,/1–400 pages/);failed("cancel",join(dir,"vector.pdf"),/cancelled/);
      failed("cancel-scan",join(dir,"vector.pdf"),/cancelled/);
      failed("invalid-raster",join(dir,"vector.pdf"),/1–2048 pixels/);
      assert.equal(decode("auto",join(dir,"vector.pdf")).length,14);
    });
  }finally{rmSync(dir,{recursive:true,force:true});}
});
