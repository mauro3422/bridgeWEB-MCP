import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { isIP } from "node:net";

const codeRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const keysByProvider={
  blender:["BRIDGE_BLENDER_EXE","BRIDGE_BLENDER_MCP_ROOT"],
  godot:[],
  roblox:["ROBLOX_STUDIO_MCP_EXE"],
  bambu:["BRIDGE_BAMBU_MCP_SERVER_PATH"],
  "tablet-whiteboard":["TABLET_WHITEBOARD_URL"],
  contentnotes:["BRIDGE_CONTENTNOTES_EXE","BRIDGE_CONTENTNOTES_WORKSPACE"],
  "remote-node":["BRIDGE_REMOTE_NODES_FILE"]
};
const optionalByProvider={bambu:["BRIDGE_BAMBU_MCP_PYTHON"]};
const osKeys=new Set(["PATH","PATHEXT","SYSTEMROOT","WINDIR","COMSPEC","TEMP","TMP","TMPDIR","HOME","USERPROFILE","HOMEDRIVE","HOMEPATH","APPDATA","LOCALAPPDATA","PROGRAMDATA","PROGRAMFILES","PROGRAMFILES(X86)","PROGRAMW6432","PROCESSOR_ARCHITECTURE","NUMBER_OF_PROCESSORS","OS","LANG","LC_ALL","TZ"]);
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
function exact(x,keys,label){
  if(!obj(x)||Object.keys(x).some(k=>!keys.includes(k)))throw Error("Invalid "+label+" fields");
}
const norm=p=>process.platform==="win32"?p.toLowerCase():p;
function within(root,target){const rel=path.relative(norm(root),norm(target));return rel===""||(!rel.startsWith(".."+path.sep)&&rel!==".."&&!path.isAbsolute(rel));}
function existingDir(value,label){
  if(typeof value!=="string"||!path.isAbsolute(value)||value.includes(path.delimiter))throw Error(label+" must be one absolute directory");
  const resolved=path.resolve(value), real=fs.realpathSync(resolved);
  if(norm(real)!==norm(resolved)||!fs.statSync(real).isDirectory())throw Error(label+" must be a canonical existing directory");
  return real;
}
export function buildLaunchPlan(profile, profileFile, transport, inherited=process.env, installRoot=codeRoot){
  exact(profile,["schemaVersion","workspaceRoot","runtimeRoot","httpPort","providers","providerSettings"],"profile");
  if(profile.schemaVersion!==1)throw Error("Unsupported profile version");
  if(!["http","stdio"].includes(transport))throw Error("Expected http or stdio");
  const workspace=existingDir(profile.workspaceRoot,"workspaceRoot");
  const runtime=existingDir(profile.runtimeRoot,"runtimeRoot");
  const install=existingDir(installRoot,"codeRoot");
  if([workspace, runtime].some(p=>path.parse(p).root===p))throw Error("Drive/filesystem roots are not permitted");
  if(within(workspace,runtime)||within(runtime,workspace)||within(workspace,install)||within(install,workspace)||within(runtime,install)||within(install,runtime))throw Error("Workspace, runtime and code directories must be separate");
  const profilePath=fs.realpathSync(profileFile);
  if(within(workspace,profilePath)||within(runtime,profilePath))throw Error("Profile must be outside tool-accessible roots");
  const port=profile.httpPort??3001;
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid HTTP port");
  const providers=profile.providers??[];
  if(!Array.isArray(providers)||providers.some(p=>typeof p!=="string"||!Object.hasOwn(keysByProvider,p)))throw Error("Unknown optional provider");
  const selected=[...new Set(providers)].sort();
  const required=selected.flatMap(p=>keysByProvider[p]);
  const settings=profile.providerSettings??{};
  exact(settings,[...required,...selected.flatMap(p=>optionalByProvider[p]??[])],"providerSettings");
  for(const k of required)if(typeof settings[k]!=="string"||!settings[k].trim())throw Error("Missing provider setting: "+k);
  for(const [k,v] of Object.entries(settings)){
    if(typeof v!=="string"||!v.trim()||v.includes("\0"))throw Error("Invalid provider setting: "+k);
    if(k==="TABLET_WHITEBOARD_URL"){
      const u=new URL(v);
      const h=u.hostname.replace(/^\[|\]$/g,"");
      const privateHost=h==="localhost"||h==="::1"||(isIP(h)===4&&(/^(127|10)\./.test(h)||/^192\.168\./.test(h)||/^172\.(1[6-9]|2[0-9]|3[01])\./.test(h)));
      if(u.protocol!=="http:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||!privateHost)throw Error("Expected private HTTP origin");
    }else if(!(k==="BRIDGE_BAMBU_MCP_PYTHON"&&v==="python")&&!path.isAbsolute(v))throw Error(k+" must be absolute");
  }
  if(settings.BRIDGE_BAMBU_MCP_SERVER_PATH&&path.extname(settings.BRIDGE_BAMBU_MCP_SERVER_PATH).toLowerCase()!==".py")throw Error("Bambu entry must be a .py file");
  const env=Object.fromEntries(Object.entries(inherited).filter(([k,v])=>osKeys.has(k.toUpperCase())&&typeof v==="string"));
  Object.assign(env,settings,{
    BRIDGE_MCP_TOOL_PROFILE:"portable",BRIDGE_MCP_PROVIDERS:selected.join(","),
    BRIDGE_MCP_HTTP_HOST:"127.0.0.1",BRIDGE_MCP_HTTP_PORT:String(port),BRIDGE_MCP_HTTP_ALLOW_REMOTE:"0",
    BRIDGE_MCP_ALLOWED_ROOTS:[workspace,runtime].join(path.delimiter),BRIDGE_MCP_READONLY_ROOTS:"",
    BRIDGE_MCP_PATH_POLICY_DISABLED:"0",BRIDGE_MCP_CODE_ROOT:install,BRIDGE_MCP_PROJECT_ROOT:runtime,
    BRIDGE_MCP_METRICS_DIR:path.join(runtime,"data"),BRIDGE_MCP_LOG_DIR:path.join(runtime,"logs"),
    BRIDGE_MCP_BINARY_UPLOAD_DIR:path.join(runtime,"data","uploads"),
    BRIDGE_GCODE_SNAPSHOT_ROOT:path.join(runtime,"data","gcode-snapshots"),
    BRIDGE_MCP_PROJECT_HEALTH_ROOT:workspace,BRIDGE_MCP_PROJECT_SITUATION_ROOT:workspace,MSSR_WORKSPACE_ROOT:workspace,MSSR_STATE_ROOT:path.join(runtime,"data","mssr-state"),
    BRIDGE_MCP_DISABLE_GLOBAL_SKILL_MAINTENANCE:"1",CODEX_HOME:path.join(runtime,"codex")
  });
  return {env,cwd:runtime,entry:path.join(install,"dist",transport==="http"?"http.js":"index.js"),profile:"portable",providers:selected,workspace,runtime,port};
}
function main(){
  const [file,transport="stdio",flag,...rest]=process.argv.slice(2);
  if(!file||rest.length||(flag!==undefined&&flag!=="--check"))throw Error("Usage: node scripts/start-portable.mjs <profile.json> [stdio|http] [--check]");
  const profilePath=path.resolve(file);
  const stat=fs.statSync(profilePath);
  if(!stat.isFile()||stat.size>65536)throw Error("Invalid profile file");
  const plan=buildLaunchPlan(JSON.parse(fs.readFileSync(profilePath,"utf8")),profilePath,transport);
  if(!fs.statSync(plan.entry).isFile())throw Error("Build Bridge before launching");
  if(flag==="--check"){
    console.log(JSON.stringify({ok:true,profile:plan.profile,providers:plan.providers,transport,workspace:plan.workspace,runtime:plan.runtime,port:plan.port,providerReadiness:"not-probed"}));
    return;
  }
  const child=spawn(process.execPath,[plan.entry],{cwd:plan.cwd,env:plan.env,stdio:"inherit",windowsHide:true});
  child.on("error",()=>{console.error("Bridge launch failed");process.exitCode=1});
  child.on("exit",(code,signal)=>{process.exitCode=code??(signal?1:0)});
  for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>child.kill(signal));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  try{main()}catch(error){console.error(error instanceof Error?error.message:"Profile launch failed");process.exitCode=1}
}
