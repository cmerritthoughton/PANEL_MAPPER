// Generate a source-only developer review page with no network requests.
// Input/output both stay in the ignored local acceptance folder.
import {readFileSync,writeFileSync,realpathSync} from "node:fs";
import {resolve,relative,dirname,join} from "node:path";
import {validateManifest} from "./accuracy.mjs";
const privateRoot=realpathSync("out/recognition-acceptance");
const file=realpathSync(process.argv[2]??join(privateRoot,"manifest-draft.json"));
if(relative(privateRoot,file).startsWith("..")||dirname(file)!==privateRoot)throw Error("Manifest must be inside local acceptance root.");
const manifest=validateManifest(JSON.parse(readFileSync(file)));
const embedded=JSON.stringify(manifest).replace(/</g,"\\u003c");
const html=String.raw`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Panel Mapper — private annotation review</title>
<style>
*{box-sizing:border-box}body{margin:0;font:15px system-ui;color:#e9e9ef;background:#202228}header{padding:14px 20px;background:#15171b;display:flex;gap:12px;align-items:center;flex-wrap:wrap}button,input,select,textarea{font:inherit;padding:8px;background:#30343b;color:white;border:1px solid #646b77;border-radius:4px}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}button:hover:not(:disabled){background:#474e58}main{display:flex;gap:22px;padding:20px;align-items:flex-start}#viewport{position:relative;flex:1;display:grid;place-items:center;min-width:0}#viewport figure{position:relative;margin:0;max-width:100%;}img{max-height:min(78vh,1000px);height:auto;width:auto;max-width:100%;display:block}canvas{position:absolute;top:0;left:0;width:100%;height:100%;touch-action:none;cursor:crosshair}aside{width:360px;max-width:42%;position:sticky;top:10px}label{display:block;margin:8px 0}p{line-height:1.45}textarea{width:100%;height:80px}#panels{max-height:25vh;overflow:auto}.panel{display:flex;gap:5px;align-items:center;padding:4px;border-bottom:1px solid #444}.panel button{padding:3px 7px}small{color:#bbb}#status{color:#a3dfb9}.warn{color:#f7ce83}
</style>
<header><strong>Private source annotation review</strong><button id="prev">← Previous</button><select id="index"></select><button id="next">Next →</button><button id="save">Download reviewed manifest</button><span id="status"></span></header>
<main><div id="viewport"><figure><img id="source"><canvas id="overlay"></canvas></figure></div><aside>
<h2 id="title"></h2><p class="warn">Draft polygons are estimates, not detector results. Confirm each boundary and order against the source. A click sequence draws a polygon in reading order.</p>
<div><button id="rect">Rectangle</button> <button id="poly">Polygon</button> <button id="finish">Finish polygon</button> <button id="cancel">Cancel draw</button></div>
<p><small>Rectangle: click opposite corners. Polygon: click each corner and finish. Select a panel below to delete or reorder it. Unknown attributes are allowed; use notes to explain ambiguity.</small></p>
<div id="panels"></div><button id="clear">Clear all panels</button>
<label>Geometry <select id="geometry"><option value="annotated">Annotated</option><option value="indeterminate">Indeterminate</option></select></label>
<label>Role <select id="role"><option>story</option><option>cover</option><option>credits</option><option>ad</option><option>editorial</option><option>blank</option></select></label>
<label>Notes / disagreements <textarea id="notes"></textarea></label>
<label>Reviewer <input id="reviewer" placeholder="Your name"></label>
<button id="verify">Confirm this page</button> <button id="draft">Mark draft</button>
<p><small>Download the manifest, then place it beside the draft in the local acceptance folder. No network connection, predictions or source uploads. Do not change the frozen split.</small></p>
</aside></main><script>
const manifest=MANIFEST_TOKEN;
const $=id=>document.getElementById(id), pages=manifest.documents.flatMap(d=>d.pages.map(p=>({d,p}))),canvas=$("overlay"),ctx=canvas.getContext("2d");
let index=0,mode="rect",points=[],selected=-1;
const current=()=>pages[index].p;
for(const [i,{d,p}] of pages.entries()){const option=document.createElement("option");option.value=i;option.textContent=d.id+" · page "+p.page+" · "+p.stratum;$("index").append(option)}
function changed(){const p=current();p.review="draft";delete p.reviewer;delete p.reviewedAt;updateStatus();}
function updateStatus(){$("status").textContent=pages.filter(({p})=>p.review==="verified").length+"/"+pages.length+" confirmed";$("verify").textContent=current().review==="verified"?"Confirmed ✓":"Confirm this page";}
function render(){
 const p=current();canvas.width=canvas.clientWidth*devicePixelRatio;canvas.height=canvas.clientHeight*devicePixelRatio;
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.lineWidth=2*devicePixelRatio;
 function draw(poly,color,label){if(!poly.length)return;ctx.beginPath();poly.forEach(([x,y],i)=>i?ctx.lineTo(x*canvas.width,y*canvas.height):ctx.moveTo(x*canvas.width,y*canvas.height));if(label)ctx.closePath();ctx.strokeStyle=color;ctx.stroke();if(label){ctx.fillStyle=color;ctx.font=(15*devicePixelRatio)+"px system-ui";ctx.fillText(label,poly[0][0]*canvas.width+5,poly[0][1]*canvas.height+16*devicePixelRatio);}}
 p.panels.forEach((r,i)=>draw(r.polygon,i===selected?"#ffcb55":"#00d8ff",String(i+1)));
 draw(points,"#ffcb55",null);
}
function listing(){const p=current(),list=$("panels");list.replaceChildren();
 p.panels.forEach((r,i)=>{const line=document.createElement("div");line.className="panel";const b=document.createElement("button");b.textContent=String(i+1);b.onclick=()=>{selected=i;render()};line.append(b);
 const border=document.createElement("select");for(const [value,label] of [["null","? border"],["true","Framed"],["false","No border"]]){const o=document.createElement("option");o.value=value;o.textContent=label;border.append(o)}border.value=String(r.border);border.onchange=()=>{r.border=JSON.parse(border.value);changed()};line.append(border);
 const trim=document.createElement("button");trim.textContent=r.trimEdges===null?"Trim ?":r.trimEdges.join(",")||"No trim";trim.onclick=()=>{const x=prompt("Trim contact: left,top,right,bottom; blank = none; ? = unknown",r.trimEdges===null?"?":r.trimEdges.join(","));if(x===null)return;const a=x.split(",").map(s=>s.trim()).filter(Boolean);if(x!=="?"&&a.some(e=>!["left","top","right","bottom"].includes(e)))return alert("Invalid trim edge");r.trimEdges=x==="?"?null:[...new Set(a)];changed();listing()};line.append(trim);
 for(const [label,delta] of [["↑",-1],["↓",1],["×",0]]){const k=document.createElement("button");k.textContent=label;k.disabled=delta!==0&&(i+delta<0||i+delta>=p.panels.length);k.onclick=()=>{if(delta===0)p.panels.splice(i,1);else [p.panels[i],p.panels[i+delta]]=[p.panels[i+delta],p.panels[i]];renumber();selected=-1;changed();listing();render()};line.append(k)}
 list.append(line)})}
function renumber(){current().panels.forEach((r,i)=>{r.id="p"+(i+1);r.order=i+1})}
function show(){const {d,p}=pages[index];$("index").value=index;$("title").textContent=d.id+" · page "+p.page;$("source").src=d.id+"/"+p.page+".png";$("notes").value=p.notes??"";$("geometry").value=p.geometry;$("role").value=p.role;$("prev").disabled=index===0;$("next").disabled=index===pages.length-1;points=[];selected=-1;listing();updateStatus();render()}
function add(poly){if(poly.length<3)return;const p=current();p.geometry="annotated";$("geometry").value="annotated";p.panels.push({id:"",order:0,polygon:poly,border:null,trimEdges:null});renumber();points=[];changed();listing();render()}
canvas.onclick=e=>{const rect=canvas.getBoundingClientRect(),p=[(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height].map(v=>Math.max(0,Math.min(1,v)));points.push(p);if(mode==="rect"&&points.length===2){const [a,b]=points,l=Math.min(a[0],b[0]),r=Math.max(a[0],b[0]),t=Math.min(a[1],b[1]),bt=Math.max(a[1],b[1]);if(r-l>.001&&bt-t>.001)add([[l,t],[r,t],[r,bt],[l,bt]]);else points=[]}render()};
$("rect").onclick=()=>{mode="rect";points=[];render()};$("poly").onclick=()=>{mode="poly";points=[];render()};$("finish").onclick=()=>{if(mode==="poly")add(points)};$("cancel").onclick=()=>{points=[];render()};
$("source").onload=render;window.onresize=render;$("prev").onclick=()=>{index--;show()};$("next").onclick=()=>{index++;show()};$("index").onchange=()=>{index=Number($("index").value);show()};
$("clear").onclick=()=>{if(confirm("Remove all polygons for this page?")){current().panels=[];changed();listing();render()}};
$("notes").oninput=()=>{current().notes=$("notes").value;changed()};$("role").onchange=()=>{current().role=$("role").value;changed()};$("geometry").onchange=()=>{if($("geometry").value==="indeterminate"&&current().panels.length){$("geometry").value=current().geometry;return alert("Clear polygons before marking indeterminate.")}current().geometry=$("geometry").value;changed()};
$("draft").onclick=changed;$("verify").onclick=()=>{const name=$("reviewer").value.trim(),p=current();if(!name)return alert("Enter your name.");if(p.geometry==="indeterminate"&&!p.notes.trim())return alert("Explain ambiguity in notes.");if(p.geometry==="annotated"&&p.role==="story"&&!p.panels.length)return alert("Add panels or mark indeterminate.");if(p.panels.some(r=>r.border===null||r.trimEdges===null)&&!confirm("Some attributes are unknown. Confirm this is intentional and documented in notes?"))return;p.review="verified";p.reviewer=name;p.reviewedAt=new Date().toISOString();updateStatus()};
$("save").onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)+"\n"],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="manifest-reviewed.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};show();
</script></html>`.replace("MANIFEST_TOKEN",()=>embedded);
writeFileSync(join(privateRoot,"review.html"),html,{flag:"wx"});console.log("Private review.html generated.");
