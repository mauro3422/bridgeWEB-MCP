import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const [distArg,outArg,...extra]=process.argv.slice(2);
if(!distArg||!outArg||extra.length)throw Error("Usage: node scripts/build-portable-bundle.mjs <verified-dist> <new-output-directory>");
const dist=fs.realpathSync(distArg),out=path.resolve(outArg);
if(fs.existsSync(out))throw Error("Output already exists; choose a new directory");
const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"))),lock=JSON.parse(fs.readFileSync(path.join(root,"package-lock.json")));
const read=p=>fs.readFileSync(p);
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
for(const p of [lock,lock.packages[""]])if(p.version!==pkg.version)throw Error("Lock version mismatch");
if(!read(path.join(dist,"config.js")).toString().includes('SERVER_VERSION = "'+pkg.version+'"'))throw Error("Build version mismatch");
const dependency=pkg.dependencies["@mssr/core"];
if(!/^file:vendor\/mssr-core-[\d.]+\+sha\.[a-f0-9]{8}\.tgz$/.test(dependency))throw Error("Expected exact pinned MSSR archive");
const vendor=dependency.slice(5),vendorBytes=read(path.join(root,vendor));
if(!vendor.includes("+sha."+sha(vendorBytes).slice(0,8))||lock.packages["node_modules/@mssr/core"]?.integrity!=="sha512-"+crypto.createHash("sha512").update(vendorBytes).digest("base64"))throw Error("MSSR archive integrity mismatch");
const files=new Map();
function add(rel,bytes){if(files.has(rel))throw Error("Duplicate "+rel);files.set(rel,bytes);}
const allowed=[
 "src/config.ts","src/tools/shared/python_ast_helper.py",
 "scripts/start-portable.mjs","scripts/setup-portable.mjs",
 "scripts/query-bridge-metrics.mjs","scripts/codex-observation-store.mjs","scripts/codex-observation-cohorts.mjs","scripts/codex-native-observation-store.mjs",
 "scripts/storage-growth-baseline.ps1","scripts/windows-admin-cache-cleanup.ps1","scripts/windows-admin-storage-audit.ps1",
 "scripts/blender-viewport-window-capture.ps1","scripts/roblox-studio-window-capture.ps1","scripts/roblox-studio-save.ps1",
 "integrations/images/prepare_chat_preview.py","integrations/images/prepare_reference_pack.py","integrations/images/prepare_character_views.py",
 "integrations/blender/startup.py","integrations/blender/mauro_blender_bridge.py","integrations/blender/setup_character_references.py","integrations/blender/setup_reference_pack.py","integrations/blender/create_review_bundle.py","integrations/blender/create_animation_review.py","integrations/blender/create_focus_review.py",
 "docs/HOST_PROFILE.md","docs/FIRST_PROJECT.md","docs/AGENT_QUICKSTART.md","docs/TOOL_PORTABILITY.md","docs/templates/AGENTS.basic.md","docs/PORTABLE_DISTRIBUTION.md",vendor
];
for(const rel of allowed){const p=path.join(root,rel);if(!fs.lstatSync(p).isFile())throw Error("Not a regular bundled file "+rel);add(rel,read(p));}
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(e.isFile()&&e.name.endsWith(".js"))add("dist/"+path.relative(dist,p).replaceAll("\\","/"),read(p));else throw Error("Unexpected compiled entry "+p);}}
walk(dist);
for(const required of ["dist/index.js","dist/http.js","dist/portable-distribution.js"])if(!files.has(required))throw Error("Missing "+required);
const {toolPortabilityInventory}=await import(pathToFileURL(path.join(dist,"tool-portability.js")).href);
const portable=[...toolPortabilityInventory()].filter(([,meta])=>meta.portable);
if(!portable.length)throw Error("Empty portable catalog");
add("TOOLS.md",Buffer.from("# Portable tool inventory\n\n"+portable.length+" default tools. Query the live catalog and schemas for current contracts. Optional provider tools are not listed here.\n\n"+portable.map(([name,m])=>"- "+name+" ("+m.group+")").join("\n")+"\n"));
add("README.md",Buffer.from("# Bridge MCP — private portable candidate\n\nRead [installation instructions](docs/PORTABLE_DISTRIBUTION.md) before using this bundle.\n"));
const bundlePkg={name:pkg.name,version:pkg.version,type:"module",private:true,license:"UNLICENSED",engines:{node:">=24"},description:"Private portable Bridge MCP candidate",scripts:{"setup:portable":"node scripts/setup-portable.mjs","start:portable":"node scripts/start-portable.mjs"},dependencies:pkg.dependencies,devDependencies:pkg.devDependencies};
delete lock.packages[""].bin;
Object.assign(lock.packages[""],{license:"UNLICENSED",engines:bundlePkg.engines});
add("package.json",Buffer.from(JSON.stringify(bundlePkg,null,2)+"\n"));
add("package-lock.json",Buffer.from(JSON.stringify(lock,null,2)+"\n"));
add("portable-distribution.json",Buffer.from(JSON.stringify({schemaVersion:1,profile:"portable",private:true,version:pkg.version},null,2)+"\n"));
const credential=/(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|sk-proj-[A-Za-z0-9_-]{35,})/;
for(const [rel,bytes] of files)if(!rel.endsWith(".tgz")&&credential.test(bytes.toString("utf8")))throw Error("Possible credential pattern in "+rel);
const entries=[...files].sort(([a],[b])=>a.localeCompare(b)).map(([file,bytes])=>({file,bytes:bytes.length,sha256:sha(bytes)}));
fs.mkdirSync(out);
for(const [rel,bytes] of files){const p=path.join(out,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes,{flag:"wx"});}
fs.writeFileSync(path.join(out,"bundle-manifest.json"),JSON.stringify({schemaVersion:1,version:pkg.version,private:true,profile:"portable",defaultTools:portable.length,files:entries},null,2)+"\n",{flag:"wx"});
for(const e of entries)if(sha(read(path.join(out,e.file)))!==e.sha256)throw Error("Readback mismatch "+e.file);
console.log(JSON.stringify({output:out,version:pkg.version,files:entries.length+1,bytes:entries.reduce((n,e)=>n+e.bytes,0),tools:portable.length,manifestSha256:sha(read(path.join(out,"bundle-manifest.json")))}));
