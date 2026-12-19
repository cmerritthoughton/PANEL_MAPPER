// Developer-only build. Produces a separate, locally ad-hoc signed .app, without touching Creator.
import {spawnSync} from "node:child_process";
import {mkdirSync,rmSync,existsSync,mkdtempSync,copyFileSync,renameSync} from "node:fs";
import {resolve,join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {buildContract} from "../export/build-contract.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
function run(command,args){
  const r=spawnSync(command,args,{cwd:root,encoding:"utf8",timeout:120000});
  if(r.status!==0)throw new Error(r.stderr||r.stdout||String(r.error));
  return r.stdout;
}
export async function buildApp(checkout,dir){
  if(process.platform!=="darwin")throw new Error("macOS required.");
  const arch=process.arch==="arm64"?"arm64":process.arch==="x64"?"x86_64":null;
  if(!arch)throw new Error("Unsupported host architecture.");
  dir=resolve(dir);mkdirSync(dir,{recursive:true});
  const target=join(dir,"Panel Mapper.app"),archive=join(dir,"Panel Mapper-macOS-"+arch+".zip");
  if(existsSync(target)||existsSync(archive))throw new Error("Package already exists. Choose a new output directory.");
  const staging=mkdtempSync(join(dir,".panel-mapper-build-"));
  try{
    const app=join(staging,"Panel Mapper.app"),contents=join(app,"Contents"),resources=join(contents,"Resources"),macos=join(contents,"MacOS");
    mkdirSync(resources,{recursive:true});mkdirSync(macos,{recursive:true});
    copyFileSync(join(root,"panel-mapper/app/Info.plist"),join(contents,"Info.plist"));
    await buildContract(checkout,join(resources,"panel-mapper-contract.js"));
    run("swiftc",["-O","-target",arch+"-apple-macosx13.0","-module-cache-path",join(staging,"cache"),
      "-o",join(macos,"Panel Mapper"),"panel-mapper/native/PDFIngestion.swift","panel-mapper/native/PanelRecognition.swift",
      "panel-mapper/engine/Conversion.swift","panel-mapper/app/MapperSession.swift","panel-mapper/app/MapperView.swift","panel-mapper/app/AppMain.swift"]);
    run("/usr/bin/plutil",["-lint",join(contents,"Info.plist")]);
    run("/usr/bin/codesign",["--force","--sign","-","--timestamp=none",app]);
    run("/usr/bin/codesign",["--verify","--strict",app]);
    const zip=join(staging,"Panel Mapper.zip");
    run("/usr/bin/ditto",["-c","-k","--keepParent",app,zip]);
    // Recheck immediately before publication; do not replace an existing package.
    if(existsSync(target)||existsSync(archive))throw new Error("Package destination already exists.");
    renameSync(app,target);
    try{renameSync(zip,archive);}catch(e){rmSync(target,{recursive:true,force:true});throw e;}
    return {app:target,archive,binary:join(target,"Contents/MacOS/Panel Mapper"),arch};
  }finally{rmSync(staging,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await buildApp(process.env.PANEL_FOUNDRY_CHECKOUT,process.argv[2]??"dist");
  console.log(result.app+"\n"+result.archive);
}
