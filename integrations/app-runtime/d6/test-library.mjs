import assert from "node:assert/strict";
import fs from "node:fs/promises";import os from "node:os";import path from "node:path";
import {spawnSync} from "node:child_process";import {pathToFileURL,fileURLToPath} from "node:url";
import {catalog,component,example,compose,template,templateNames,upsertApp,validateBytes} from "./library.mjs";
const dist=path.resolve(process.argv[2]||"dist"),{parseAppManifest}=await import(pathToFileURL(path.join(dist,"app-runtime-v2.js")).href),bytes=v=>Buffer.from(JSON.stringify(v));
const cat=catalog(),kinds=cat.componentKinds.map(c=>c.kind);assert.deepEqual(kinds,["text","metric","progress","rows","chart","table","status"]);
const assertParity=v=>assert.deepEqual(parseAppManifest(bytes(v)).value,validateBytes(bytes(v)));
for(const kind of kinds){assert.equal(example(kind).kind,kind);assertParity(compose([{id:"sample",title:"Sample",description:"",components:[example(kind)]}]))}
for(const n of templateNames){const v=template(n);assertParity(v);assert.deepEqual(v,template(n));assert.match(v.apps[0].description,/synthetic/i)}
const changed=template("component-catalog");changed.apps[0].components[0].text="mutated";assert.notEqual(template("component-catalog").apps[0].components[0].text,"mutated");
cat.componentKinds[0].example.text="changed";assert.notEqual(catalog().componentKinds[0].example.text,"changed");
for(const fn of [()=>component("html",{id:"x",title:"X",html:"<script>"}),()=>component("text",{id:"x",title:"X",text:"a",kind:"metric"}),()=>component("metric",{id:"X",title:"X",value:"1"}),()=>component("progress",{id:"x",title:"X",value:101}),()=>component("table",{id:"x",title:"X",columns:[{key:"a",label:"A"}],rows:[{a:1,b:2}]}),()=>component("chart",{id:"x",title:"X",style:"line",points:[{label:"A",value:Infinity}]}),()=>component("text",{id:"x",title:"X",text:"a",action:"shell"}),()=>compose([{id:"a",title:"A",description:"",components:[example("text"),example("text")]}]),()=>template("unknown")])assert.throws(fn);
assert.throws(()=>component("table",{id:"x",title:"X",columns:[{key:"a",label:"A"}],rows:[{a:NaN}]}));
assert.throws(()=>component("text",{id:"x",title:"X",text:"a",action:undefined}));
const base=template("project-review"),candidate=template("experiment-review").apps[0],merged=upsertApp(base,candidate);assertParity(merged);assert.equal(merged.apps.length,2);assert.deepEqual(merged.apps[0],base.apps[0]);assert.equal(base.apps.length,1);assert.throws(()=>upsertApp(base,base.apps[0]),/Explicit/);
const replaced=structuredClone(base.apps[0]);replaced.components[0].value="4";assert.throws(()=>upsertApp(base,replaced,{allowReplace:true,expectedAppId:"wrong"}));assert.equal(upsertApp(base,replaced,{allowReplace:true,expectedAppId:replaced.id}).apps[0].components[0].value,"4");
replaced.components[0]=example("text",replaced.components[0].id);assert.throws(()=>upsertApp(base,replaced,{allowReplace:true,expectedAppId:replaced.id}),/change kind/);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"app-runtime-author-"));
try{const baseFile=path.join(temp,"base.json"),candidateFile=path.join(temp,"candidate.json");await fs.writeFile(baseFile,bytes(base));await fs.writeFile(candidateFile,bytes(template("experiment-review")));const before=await fs.readFile(baseFile),cli=fileURLToPath(new URL("./author.mjs",import.meta.url));
 const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:"utf8",timeout:10000});
 const out=run("merge",baseFile,candidateFile);assert.equal(out.status,0,out.stderr);assert.deepEqual(JSON.parse(out.stdout),merged);assert.deepEqual(await fs.readFile(baseFile),before);
 assert.equal(run("merge",baseFile,baseFile).status,1);assert.equal(run("validate",baseFile).status,0);assert.equal(run("template","unknown").status,1);assert.equal(run("catalog").status,0);
 await fs.writeFile(candidateFile,Buffer.alloc(131073));assert.equal(run("validate",candidateFile).status,1);assert.deepEqual(await fs.readFile(baseFile),before);
}finally{await fs.rm(temp,{recursive:true,force:true})}
console.log("PASS seven kinds, three templates, compiled validator parity, stable IDs, explicit replacements, invalid actions/bounds, read-only CLI");
