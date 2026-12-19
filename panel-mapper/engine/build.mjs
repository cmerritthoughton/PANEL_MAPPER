// Developer build only. The resulting executable and adjacent verified contract JS run without Node.
import {spawnSync} from "node:child_process";
import {mkdirSync,rmSync} from "node:fs";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
import {buildContract} from "../export/build-contract.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
export async function buildNative(checkout,dir,{testHooks=false}={}){
  if(process.platform!=="darwin")throw new Error("Panel Mapper's first native runtime requires macOS.");
  dir=resolve(dir);mkdirSync(dir,{recursive:true});
  const binary=join(dir,"panel-mapper"),contract=join(dir,"panel-mapper-contract.js");
  // Fail closed: do not leave a previous build masquerading as a successful new one.
  rmSync(binary,{force:true});
  await buildContract(checkout,contract);
  const result=spawnSync("swiftc",["-O",...(testHooks?["-D","MAPPER_TESTING"]:[]),
    "-module-cache-path",join(dir,"module-cache"),"-o",binary,
    "panel-mapper/native/PDFIngestion.swift","panel-mapper/native/PanelRecognition.swift",
    "panel-mapper/engine/Conversion.swift","panel-mapper/engine/CLI.swift"],{cwd:root,encoding:"utf8",timeout:120000});
  if(result.status!==0)throw new Error(result.stderr||String(result.error));
  return {binary,contract};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await buildNative(process.env.PANEL_FOUNDRY_CHECKOUT,process.argv[2]??"dist");
  console.log(result.binary);
}
