import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
const code=fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."));
const [target,...flags]=process.argv.slice(2);
const fail=msg=>{throw Error(msg);};
if(!target||flags.some(x=>!["--check","--offline"].includes(x)&&!/^--port=\d+$/.test(x))||new Set(flags).size!==flags.length||flags.filter(x=>x.startsWith("--port=")).length>1)fail("Usage: node scripts/setup-portable.mjs <new-home> [--check] [--offline] [--port=3001]");
if(Number(process.versions.node.split(".")[0])<24)fail("Node.js 24 or newer required");
const port=Number(flags.find(x=>x.startsWith("--port="))?.slice(7)??3001);
if(!Number.isInteger(port)||port<1024||port>65535)fail("Invalid port");
const home=path.resolve(target),parent=fs.realpathSync(path.dirname(home));
const norm=x=>process.platform==="win32"?x.toLowerCase():x;
if(norm(parent)!==norm(path.dirname(home))||fs.existsSync(home))fail("Use a new directory beneath a canonical existing parent");
const rel=path.relative(norm(code),norm(home));
if(!rel||(!rel.startsWith(".."+path.sep)&&rel!==".."&&!path.isAbsolute(rel)))fail("Home must be outside the code directory");
if(fs.existsSync(path.join(code,"node_modules")))fail("Use a fresh extracted bundle without node_modules");
const marker=JSON.parse(fs.readFileSync(path.join(code,"portable-distribution.json"))),manifest=JSON.parse(fs.readFileSync(path.join(code,"bundle-manifest.json")));
if(marker.private!==true||marker.profile!=="portable"||manifest.schemaVersion!==1||manifest.version!==marker.version||manifest.private!==true)fail("Invalid portable bundle");
const expected=new Set(["bundle-manifest.json"]);
for(const item of manifest.files){
 if(typeof item.file!=="string"||item.file.includes("\\")||item.file.split("/").some(p=>!p||p===".."||p===".")||path.isAbsolute(item.file)||item.file.includes(":")||expected.has(item.file))fail("Invalid manifest path");
 expected.add(item.file);
 const file=path.join(code,item.file),stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.size!==item.bytes||norm(fs.realpathSync(file))!==norm(file)||crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")!==item.sha256)fail("Bundle integrity mismatch: "+item.file);
}
function scan(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())scan(p);else if(!e.isFile()||!expected.has(path.relative(code,p).replaceAll("\\","/")))fail("Unexpected bundle entry");}}
scan(code);
const profilePath=path.join(home,"bridge.bridge-profile.json"),workspace=path.join(home,"workspace"),runtime=path.join(home,"runtime");
const result={version:manifest.version,code,profilePath,workspace,runtime,port,verifiedFiles:manifest.files.length,offline:flags.includes("--offline")};
if(flags.includes("--check")){console.log(JSON.stringify({...result,checkOnly:true}));process.exit(0);}
const npmArgs=["ci","--ignore-scripts","--no-audit","--no-fund",...(flags.includes("--offline")?["--offline"]:[])];
const install=process.platform==="win32"?spawnSync(process.env.ComSpec||"cmd.exe",["/d","/s","/c","npm "+npmArgs.join(" ")],{cwd:code,stdio:"inherit",windowsHide:true}):spawnSync("npm",npmArgs,{cwd:code,stdio:"inherit"});
if(install.status!==0)fail("Dependency installation failed; inspect npm output and use a fresh bundle to retry");
fs.mkdirSync(home);fs.mkdirSync(workspace);fs.mkdirSync(runtime);
fs.writeFileSync(profilePath,JSON.stringify({schemaVersion:1,workspaceRoot:workspace,runtimeRoot:runtime,httpPort:port,providers:[],providerSettings:{}},null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({...result,installed:true,profile:"portable"}));
