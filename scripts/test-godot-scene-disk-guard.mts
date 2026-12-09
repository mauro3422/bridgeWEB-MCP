import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { assertGodotSceneDiskWriteAllowed } from "../src/tools/godot-tools.ts";

const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"godot-disk-guard-"));
const root=path.join(tmp,"project");
await fs.mkdir(root);
const scene=path.join(root,"work.tscn");
const other=path.join(root,"other.tscn");
const outside=path.join(tmp,"outside.tscn");
await fs.writeFile(path.join(root,"project.godot"),"config_version=5\n");
for(const f of [scene,other,outside])await fs.writeFile(f,"original");
let open=["res://work.tscn"],unsaved=[],active=false,connected=true,correct=true,unknown=false;
const server=http.createServer(async(req,res)=>{
  res.setHeader("content-type","application/json");
  if(req.url==="/health"){res.end(JSON.stringify({server:"godot-mcp-server"}));return;}
  let body="";for await(const chunk of req)body+=chunk;
  const {name,target}=JSON.parse(body);
  let data;
  if(name==="get_godot_status"){
    if(!target){data={editor_count:connected?1:0,instances:connected?[{project_path:root,editor_instance_id:"fixture"}]:[]};res.end(JSON.stringify({content:[{type:"text",text:JSON.stringify(data)}]}));return;}
    assert.equal(target.projectPath,await fs.realpath(root));
    data={connected,project_path:correct?root:tmp,editor_instance_id:"fixture",editor_sync_state:unknown?null:{active}};
  }else{
    assert.equal(target.editorInstanceId,"fixture");
    data={open_scenes:open,unsaved_scenes:unsaved};
  }
  res.end(JSON.stringify({content:[{type:"text",text:JSON.stringify(data)}]}));
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const port=server.address().port;
const blocked=/godot-scene-disk-write-blocked/;
let checks=0;
try {
  await assert.rejects(assertGodotSceneDiskWriteAllowed(scene,port),blocked);checks++;
  await assertGodotSceneDiskWriteAllowed(other,port);checks++;
  open=[];unsaved=["res://work.tscn"];
  await assert.rejects(assertGodotSceneDiskWriteAllowed(scene,port),blocked);checks++;
  unsaved=[];active=true;
  await assert.rejects(assertGodotSceneDiskWriteAllowed(other,port),blocked);checks++;
  active=false;unknown=true;
  await assert.rejects(assertGodotSceneDiskWriteAllowed(other,port),blocked);checks++;
  unknown=false;connected=false;
  await assert.rejects(assertGodotSceneDiskWriteAllowed(scene,port),blocked);checks++;
  connected=true;correct=false;
  await assert.rejects(assertGodotSceneDiskWriteAllowed(scene,port),blocked);checks++;
  correct=true;
  await assertGodotSceneDiskWriteAllowed(scene,port);checks++;
  await assertGodotSceneDiskWriteAllowed(outside,port);checks++;
  await assertGodotSceneDiskWriteAllowed(path.join(root,"new.tscn"),port);checks++;
  await assert.rejects(assertGodotSceneDiskWriteAllowed(path.join(root,"project.godot"),port),/godot-config-disk-write-blocked/);checks++;
  connected=false;await assertGodotSceneDiskWriteAllowed(path.join(root,"project.godot"),port);checks++;connected=true;
  await new Promise(resolve=>server.close(resolve));
  await assert.rejects(assertGodotSceneDiskWriteAllowed(scene,port),blocked);checks++;
  assert.equal(await fs.readFile(scene,"utf8"),"original");checks++;
  console.log("GODOT_SCENE_DISK_GUARD "+checks+"/"+checks);
} finally {
  if(server.listening)await new Promise(resolve=>server.close(resolve));
  await fs.rm(tmp,{recursive:true,force:true});
}
