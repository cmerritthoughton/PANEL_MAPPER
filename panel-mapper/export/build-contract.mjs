// Build the pinned upstream executable boundary plus Mapper adapter into one local WebKit script.
// Developer-only dependency on a matching Creator checkout and its installed esbuild.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../../",import.meta.url));
const pin=JSON.parse(readFileSync(new URL("../../contract/executable-upstream.json",import.meta.url)));
const upstream=JSON.parse(readFileSync(new URL("../../contract/upstream.json",import.meta.url)));
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");

export async function buildContract(checkout,output){
  if(!checkout)throw new Error("Set PANEL_FOUNDRY_CHECKOUT to the pinned Creator source checkout.");
  checkout=resolve(checkout);
  if(pin.commit!==upstream.commit)throw new Error("Executable contract pin differs from shared source pin.");
  for(const [f,expected] of Object.entries({...upstream.sha256,...pin.sha256})){
    if(hash(readFileSync(resolve(checkout,f)))!==expected)throw new Error("Pinned Creator dependency drift: "+f);
  }
  const req=createRequire(resolve(checkout,"package.json"));
  const esbuild=createRequire(req.resolve("vite"))("esbuild");
  if(esbuild.version!==pin.esbuild)throw new Error("Expected pinned esbuild "+pin.esbuild);
  const adapter=resolve(root,"panel-mapper/export/adapter.mjs");
  const contents=`
    import * as contract from "./app/projectContract.ts";
    import { defaultPlan, defaultComposer, planLayout } from "./app/project.ts";
    import { sheetGeometry, formatProblem, sideOfPage } from "./app/format.ts";
    import { gutterLinesOf, defaultPanelStyle } from "./app/layouts.ts";
    import { createProjectAdapter } from ${JSON.stringify(adapter)};
    const adapter=createProjectAdapter({...contract,defaultPlan,defaultComposer,planLayout,sheetGeometry,formatProblem,sideOfPage,gutterLinesOf,defaultPanelStyle});
    export const map=adapter.map;
    export const exportProject=adapter.exportProject;
  `;
  const build=await esbuild.build({absWorkingDir:checkout,stdin:{contents,resolveDir:checkout},bundle:true,
    platform:"browser",format:"iife",globalName:"PanelMapperExport",metafile:true,write:false,target:"safari16",legalComments:"inline"});
  const inputs=Object.keys(build.metafile.inputs).filter(f=>f!=="<stdin>"&&resolve(checkout,f)!==adapter).sort();
  if(JSON.stringify(inputs)!==JSON.stringify(Object.keys(pin.sha256).sort()))throw new Error("Bundled upstream inputs differ from pinned dependency closure.");
  const code=build.outputFiles[0].contents;
  if(output){mkdirSync(dirname(resolve(output)),{recursive:true});writeFileSync(output,code);}
  return code;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const output=resolve(process.argv[2]??"dist/panel-mapper-contract.js");
  const code=await buildContract(process.env.PANEL_FOUNDRY_CHECKOUT,output);
  console.log(`Built ${code.length} bytes of local browser JS at ${output}; no Creator application assets or source art.`);
}
