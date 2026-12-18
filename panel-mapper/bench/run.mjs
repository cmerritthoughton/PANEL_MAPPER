// Run reproducible, offline, local probes; output JSON with measurements, not throughput promises.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { generateCorpus } from "./corpus.mjs";
import { percentile,score } from "./metrics.mjs";

if(process.platform!=="darwin")throw new Error("The native decoder comparison requires macOS and Xcode/Command Line Tools.");
const out=resolve(process.argv[2]??"/tmp/panel-mapper-benchmark");
mkdirSync(out,{recursive:true});
const benchmarkSource=fileURLToPath(new URL("./Probe.swift",import.meta.url));
const probe=join(out,"probe");
function command(cmd,args){
  const r=spawnSync(cmd,args,{encoding:"utf8",maxBuffer:32*1024*1024});
  if(r.status!==0)throw new Error(`${cmd}: ${r.error??r.stderr??r.status}`);
  return r.stdout;
}
command("swiftc",["-O","-module-cache-path",join(out,"module-cache"),"-o",probe,benchmarkSource,"-framework","PDFKit","-framework","CoreGraphics"]);
const manifest=generateCorpus(out,{stress:process.argv.includes("--stress")});
const runs=[];
for(const document of manifest.documents){
  const stress=document.id.startsWith("stress-");
  const modes=stress?[document.encoding==="vector"?"vector":"raster"]:["metadata","vector","raster"];
  for(const decoder of ["core","pdfkit"])for(const mode of modes){
    const reps=stress?1:3,probes=[];
    for(let i=0;i<reps;i++)probes.push(JSON.parse(command(probe,[decoder,mode,join(out,document.file)])));
    const times=probes.flatMap(r=>r.pages.map(p=>p.ms));
    const baseline=probes[0],metrics=score(document,baseline);
    const consistentPages=probes.every(p=>p.pageCount===document.pageCount&&p.pages.length===document.pageCount&&p.pages.every((q,i)=>q.page===i+1));
    const result={document:document.id,decoder,mode,repetitions:reps,pageCount:document.pageCount,consistentPages,
      p50MsPerPage:percentile(times,.5),p95MsPerPage:percentile(times,.95),p50OpenMs:percentile(probes.map(r=>r.openMs),.5),
      peakRSSMiB:Math.max(...probes.map(r=>r.peakRSSBytes))/(1024*1024),
      geometry:mode==="metadata"?{exactPageCount:metrics.exactPageCount,correctDimensions:metrics.correctDimensions}:metrics};
    runs.push(result);
    console.log(`${document.id.padEnd(15)} ${decoder.padEnd(6)} ${mode.padEnd(8)} p50 ${result.p50MsPerPage.toFixed(3)}ms p95 ${result.p95MsPerPage.toFixed(3)}ms peak ${result.peakRSSMiB.toFixed(1)}MiB`);
  }
}
const report={version:1,hardware:{platform:os.platform(),release:os.release(),arch:os.arch(),model:os.cpus()[0]?.model??"unknown",
  logicalCpuCount:os.cpus().length,totalMemoryBytes:os.totalmem(),macOS:command("sw_vers",["-productVersion"]).trim(),swift:command("swift",["--version"]).trim()},
  notes:"Synthetic rectangular cases only; both decoders use the same CoreGraphics scanner/render path after opening. 3 processes per short case, 1 per stress case; page timings exclude document open and fixture generation; max process RSS, includes document and framework overhead. Stress repeats fixture content streams, so not representative of a 250-page illustrated book. IoU matches axis-aligned bounds at >=0.5; border/bleed recognition and actual reading order are not established by this baseline.",
  runs};
writeFileSync(join(out,"report.json"),JSON.stringify(report,null,2)+"\n");
console.log(join(out,"report.json"));
