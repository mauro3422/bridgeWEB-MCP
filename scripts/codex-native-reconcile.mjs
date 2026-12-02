// Manual, one-slot reconciliation. Inspection is read-only; --apply is explicit.
import fs from "node:fs";
import path from "node:path";
import {reconcileNativeAdmission} from "./codex-native-admission.mjs";
try{
 const opts={};for(let i=2;i<process.argv.length;i++){const a=process.argv[i];if(a==="--apply"){if(opts.apply)throw Error("duplicate-option");opts.apply=true;continue}const k={"--cwd":"cwd","--run-id":"runId","--receipt":"receipt"}[a];if(!k||opts[k]!==undefined||i+1>=process.argv.length||process.argv[i+1].startsWith("--"))throw Error("invalid-option");opts[k]=process.argv[++i]}
 if(!opts.cwd||!path.isAbsolute(opts.cwd)||!opts.runId||!opts.receipt||!path.isAbsolute(opts.receipt))throw Error("Usage: --cwd <absolute owner> --run-id <uuid> --receipt <absolute json> [--apply]");
 const result=reconcileNativeAdmission({...opts,cwd:fs.realpathSync(opts.cwd),apply:opts.apply===true});
 console.log(JSON.stringify(result));process.exitCode=["eligible","released"].includes(result.status)?0:3;
}catch(e){console.error(e.message);process.exitCode=1}
