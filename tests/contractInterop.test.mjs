import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { cases, special } from "../panel-mapper/bench/corpus.mjs";
import { generateCorpus } from "../panel-mapper/bench/corpus.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const checkout = process.env.PANEL_FOUNDRY_CHECKOUT;
if (!checkout) throw new Error("Set PANEL_FOUNDRY_CHECKOUT to the matching Creator source checkout (see contract/README.md).");
const pin=JSON.parse(readFileSync(new URL("../contract/upstream.json",import.meta.url),"utf8"));
test("pinned shared source and fixture preflight agree with Creator",async()=>{
  for(const [path,expected] of Object.entries(pin.sha256)){
    const actual=createHash("sha256").update(readFileSync(resolve(checkout,path))).digest("hex");
    assert.equal(actual,expected,"Creator contract snapshot drift: "+path);
  }
  const {sourcePageFormat}=await import(pathToFileURL(resolve(checkout,"app/projectContract.ts")).href);
  const dir=mkdtempSync(resolve(tmpdir(),"mapper-interop-"));
  try{
    const m=generateCorpus(dir,{stress:false});
    const vector=m.documents[0];
    assert.equal(sourcePageFormat(vector.pages).trim.width,8);
    assert.throws(()=>sourcePageFormat(m.documents[2].pages),/Mixed source page sizes/);
    assert.deepEqual(sourcePageFormat([{page:1,widthPt:1152,heightPt:720}]).trim,{width:16,height:10});
  }finally{rmSync(dir,{recursive:true,force:true});}
});
