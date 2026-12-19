import test from "node:test";
import assert from "node:assert/strict";
import {assign,polygonIoU,rectangle,scorePage,summarize,fittedPanels,triangles} from "../panel-mapper/bench/accuracy-metrics.mjs";
import {validateManifest} from "../panel-mapper/bench/accuracy.mjs";
const rect=(x,y,w,h)=>({polygon:rectangle({x,y,w,h}),border:true,trimEdges:[]});
test("polygon IoU respects actual concave geometry and winding",()=>{
  const l=[[0,0],[1,0],[1,.5],[.5,.5],[.5,1],[0,1]];
  assert.ok(Math.abs(polygonIoU(l,rectangle({x:0,y:0,w:1,h:1}))-.75)<1e-9);
  assert.equal(polygonIoU(l,[...l].reverse()),1);
  assert.equal(polygonIoU(rect(0,0,.4,.4).polygon,rect(.6,.6,.4,.4).polygon),0);
  assert.throws(()=>triangles([[0,0],[1,1],[0,1],[1,0]]));
});
test("one-to-one assignment maximizes matched cardinality ahead of IoU",()=>{
  assert.deepEqual(assign([[.95,.6],[.55,.1]]).map(({i,j})=>[i,j]),[[0,1],[1,0]]);
  assert.deepEqual(assign([[.8],[.7]]).map(({i,j})=>[i,j]),[[0,0]]);
  assert.deepEqual(assign([[]]),[]);
});
test("count, order, misses, false positives and unknown styles stay separate",()=>{
  const a=rect(.1,.1,.3,.8),b=rect(.5,.1,.3,.8),c=rect(.01,.01,.04,.04);
  const reversed=scorePage([a,b],[b,a]);
  assert.equal(reversed.exactCount,true);assert.equal(reversed.exactOrder,false);
  const missed=scorePage([a,b],[a,c]);
  const result=summarize([missed]);assert.equal(result.tp,1);assert.equal(result.fp,1);assert.equal(result.fn,1);
  assert.equal(result.precision,.5);assert.equal(result.recall,.5);assert.equal(result.gutterMissing,1);
  const unknown=scorePage([{...a,border:null,trimEdges:null}],[a]);
  assert.equal(summarize([unknown]).borderAccuracy,null);assert.equal(summarize([unknown]).trimAccuracy,null);
  assert.equal(summarize([scorePage([],[]) ]).exactOrder,1);
  assert.equal(summarize([]).exactOrder,null);
});
test("proportional page fit adjusts polygons and trim contact",()=>{
  const a={...rect(0,0,1,1),trimEdges:["left","top","right","bottom"]};
  const [b]=fittedPanels([a],{widthPt:100,heightPt:200},{widthPt:200,heightPt:200});
  assert.deepEqual(b.polygon,[[.25,0],[.75,0],[.75,1],[.25,1]]);
  assert.deepEqual(b.trimEdges,["top","bottom"]);
  assert.deepEqual(a.polygon,[[0,0],[1,0],[1,1],[0,1]]);
});
test("truth manifest requires frozen split, explicit ambiguity and reviewer identity",()=>{
  const m={version:1,documents:[{id:"A",pdf:"local.pdf",sha256:"a".repeat(64),pageCount:24,direction:"ltr",pages:Array.from({length:24},(_,i)=>({page:i+1,widthPt:100,heightPt:200,rotation:0,split:i<8?"holdout":"development",scope:"ordinary",stratum:"grid",review:"draft",geometry:"annotated",panels:[{...rect(.1,.1,.8,.8),id:"p1",order:1}]}))}]};
  assert.equal(validateManifest(m),m);
  const p=m.documents[0].pages[0];p.review="verified";assert.throws(()=>validateManifest(m),/reviewer/);
  p.reviewer="reviewer";p.reviewedAt="2026-01-01";assert.equal(validateManifest(m),m);
  p.split="development";assert.throws(()=>validateManifest(m),/one third/);
});
