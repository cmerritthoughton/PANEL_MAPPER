// Optional developer file handoff. PM-05 owns unattended processing/UI; this never overwrites.
import {mkdtempSync,writeFileSync,linkSync,unlinkSync,rmSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import vm from "node:vm";

export function loadBundle(code){
  // Same browser script as WKWebView, exercised using Node's web-platform APIs in dev tests.
  const context=vm.createContext({TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,DataView,Map,Set,Date,Blob,Response,DecompressionStream});
  vm.runInContext(Buffer.from(code).toString("utf8"),context);
  return context.PanelMapperExport;
}

export function writeMappedProject(adapter,pages,options,path,when){
  const target=resolve(path);
  if(!target.endsWith(".panel-foundry.zip"))throw new Error("Output must end with .panel-foundry.zip.");
  const report=target.replace(/\.panel-foundry\.zip$/,".panel-mapper-report.json");
  // All canonical validation, render inspection and archive generation happen before touching disk.
  const result=adapter.exportProject(pages,options,when);
  const temp=mkdtempSync(join(dirname(target),".mapper-export-"));
  let reportCreated=false;
  try{
    const zipTemp=join(temp,"project.zip"),reportTemp=join(temp,"report.json");
    writeFileSync(zipTemp,result.archive,{flag:"wx"});writeFileSync(reportTemp,JSON.stringify(result.report,null,2)+"\n",{flag:"wx"});
    // Hard-link publish refuses to replace anything and keeps partial bytes invisible.
    linkSync(reportTemp,report);reportCreated=true;
    linkSync(zipTemp,target);
    return {target,report,result};
  }catch(e){
    if(reportCreated)unlinkSync(report);
    throw e;
  }finally{rmSync(temp,{recursive:true,force:true});}
}
