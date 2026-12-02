import fs from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {catalog,template,templateNames,example,compose,upsertApp,validateBytes} from "./library.mjs";
const usage="node author.mjs <catalog|templates|example KIND|template NAME|validate FILE|merge BASE APP_MANIFEST [--replace APP_ID]>";
async function bounded(file){const h=await fs.open(file,"r");try{const s=await h.stat();if(!s.isFile()||s.size>131072)throw Error("Manifest size/type");const b=Buffer.alloc(131073);let n=0;while(n<b.length){const r=await h.read(b,n,b.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead}return validateBytes(b.subarray(0,n))}finally{await h.close()}}
async function main(){
 const [cmd,...args]=process.argv.slice(2);let out;
 if(cmd==="catalog"&&!args.length)out=catalog();
 else if(cmd==="templates"&&!args.length)out=templateNames;
 else if(cmd==="example"&&args.length===1)out=example(args[0]);
 else if(cmd==="template"&&args.length===1)out=template(args[0]);
 else if(cmd==="validate"&&args.length===1)out=await bounded(args[0]);
 else if(cmd==="merge"&&(args.length===2||(args.length===4&&args[2]==="--replace"))){
  const base=await bounded(args[0]),candidate=await bounded(args[1]);if(candidate.apps.length!==1)throw Error("Candidate must contain exactly one app");
  out=upsertApp(base,candidate.apps[0],args.length===4?{allowReplace:true,expectedAppId:args[3]}:{});
 }else throw Error(usage);
 console.log(JSON.stringify(out,null,2));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1});
