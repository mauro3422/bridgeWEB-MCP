import fs from "node:fs";import path from "node:path";import {spawnSync} from "node:child_process";import {randomUUID} from "node:crypto";
const root=process.cwd(),dir=path.join(root,".mssr","runtime","media-viewer-regression-"+randomUUID()),dist=path.join(dir,"dist");
fs.mkdirSync(dir,{recursive:true});
function run(file,args=[]){const r=spawnSync(process.execPath,[file,...args],{cwd:root,stdio:"inherit",windowsHide:true,timeout:180000});if(r.error)throw r.error;if(r.status!==0)throw Error("Regression failed: "+file+" exit "+r.status)}
try{run("integrations/media-viewer/test-stable.mjs");run("integrations/media-viewer/test-viewer.mjs");run("node_modules/typescript/bin/tsc",["--outDir",dist]);run("integrations/media-viewer/test-browser.mjs");run("scripts/test-media-viewer-isolated.mjs",[dist]);run("scripts/test-media-evidence.mjs",[dist]);console.log("Media Viewer regression contract PASS")}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100})}
