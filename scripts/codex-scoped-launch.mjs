import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createCodexEvidence } from "./codex-scoped-evidence.mjs";

const profiles = Object.freeze({ mssr: ["MSSR"], blender: ["MSSR", "blender-standalone"], bambu: ["MSSR", "bambu-studio"], general: ["MSSR"] });
const safeName = /^[A-Za-z0-9_-]+$/;
// The caller must supply a verified native catalog name; never guess discovery names.
export function exactDiscoveryPrompt(prompt,requiredTool,nativeName){
  if(typeof requiredTool!=="string"||! /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(requiredTool)||typeof nativeName!=="string"||nativeName.length>200||! /^mcp__[A-Za-z0-9_]+__[A-Za-z0-9_]+$/.test(nativeName))throw Error("Exact discovery needs a verified native name and --require-tool");
  const [server,tool]=requiredTool.split("/");
  if(nativeName!==`mcp__${server.replaceAll("-","_")}__${tool}`)throw Error("Exact discovery name does not match required provider/tool");
  return Buffer.concat([Buffer.from(`If discovery is needed, look up only the exact native catalog name ${nativeName} by equality; return at most its one schema. No broad catalog listing. If missing, report unavailable.\n\n`),prompt]);
}
export function inventoryFailure(stage,result,elapsedMs){
  const code=result.error?.code;
  return {stage,reason:code==="ETIMEDOUT"?"timeout":code==="ENOBUFS"?"output-limit":result.error?"spawn-failure":result.signal?"signal":"nonzero-exit",exitCode:Number.isInteger(result.status)?result.status:null,elapsedMs,stdoutBytes:Buffer.byteLength(result.stdout??""),stderrBytes:Buffer.byteLength(result.stderr??"")};
}
function readInventory(entry,args,cwd,stage,timeoutMs=15000){
  const start=Date.now();
  const r=spawnSync(process.execPath,[entry,...args],{cwd,encoding:"utf8",timeout:timeoutMs,maxBuffer:4*1024*1024,windowsHide:true});
  if(r.error||r.status!==0)throw Error("Codex inventory preflight "+JSON.stringify(inventoryFailure(stage,r,Date.now()-start)));
  const elapsedMs=Date.now()-start;
  try{return {inventory:JSON.parse(r.stdout),elapsedMs}}catch{throw Error("Codex inventory preflight "+JSON.stringify({stage,reason:"invalid-json",elapsedMs,stdoutBytes:Buffer.byteLength(r.stdout??""),stderrBytes:Buffer.byteLength(r.stderr??"")}))}
}
export function planLaunch({ profile, providers = [], inventory, fullAccess = false, cwd }) {
  if (!Object.hasOwn(profiles, profile)) throw Error("Unknown profile; choose mssr, blender, bambu or general");
  if (!Array.isArray(inventory) || !inventory.length) throw Error("MCP inventory unavailable");
  if (typeof fullAccess !== "boolean" || !path.isAbsolute(cwd)) throw Error("Explicit access choice and absolute cwd required");
  const active = new Set(), seen = new Set();
  for (const row of inventory) {
    if (typeof row?.name !== "string" || typeof row.enabled !== "boolean" || seen.has(row.name)) throw Error("Invalid MCP inventory");
    seen.add(row.name);
    if (row.enabled) active.add(row.name);
  }
  const keep = new Set([...profiles[profile], ...providers]);
  if (keep.has("MauroPrime_Bridge")) throw Error("Codex-local agents must use native MSSR and direct providers");
  for (const name of keep) if (!active.has(name)) throw Error("Required enabled provider missing: " + name);
  const disabled = profile === "general" ? [] : [...active].filter(name => !keep.has(name)).sort();
  // Refuse ambiguous TOML dotted keys rather than silently leaving an unrelated provider active.
  if (disabled.some(name => !safeName.test(name))) throw Error("Unsupported provider key in inventory; review before launch");
  const retained = [...active].filter(name => !disabled.includes(name)).sort();
  const args = ["-a","on-request","-s",fullAccess?"danger-full-access":"workspace-write","-c","approvals_reviewer=auto_review"];
  if (profile !== "general") {
    args.push("--disable","plugins","--disable","apps");
    for (const name of disabled) args.push("-c","mcp_servers."+name+".enabled=false");
  }
  args.push("exec","-m","gpt-6-luna","--color","never","--json","-C",cwd,"-");
  return { profile, retained, disabled, appsAndPluginsExcluded: profile !== "general", fullAccess, args };
}
function parseArgs(argv) {
  const opts = { providers: [], fullAccess: false, dryRun: false };
  for (let i=0;i<argv.length;i++) {
    const a=argv[i];
    if (a==="--full-access") { opts.fullAccess=true; continue; }
    if (a==="--dry-run") { opts.dryRun=true; continue; }
    if (a==="--summary-only") { opts.summaryOnly=true; continue; }
    if (a==="--record-observation") { opts.recordObservation=true; continue; }
    if (a==="--native-audit") { opts.nativeAudit=true; continue; }
    if (a==="--native-reuse-project-results") { opts.nativeReuseProjectResults=true; continue; }
    if (a==="--native-reuse-admission") { opts.nativeReuseAdmission=true; continue; }
    if (a==="--native-reuse-wait-ms"||a==="--native-reuse-priority") {const key=a.endsWith("wait-ms")?"nativeReuseWaitMs":"nativeReusePriority";if(i+1>=argv.length||opts[key]!==undefined)throw Error("Invalid admission option");opts[key]=argv[++i];continue;}
    if (a==="--record-native-observation") { opts.recordNativeObservation=true; continue; }
    const key={"--profile":"profile","--cwd":"cwd","--prompt-file":"promptFile","--codex-entry":"codexEntry","--provider":"providers","--require-tool":"requiredTool","--expect-call-file":"expectedCallFile","--observation-trace":"observationTrace","--cohort-id":"cohortId","--cohort-variant":"cohortVariant","--cohort-fixture":"cohortFixture","--inventory-timeout-ms":"inventoryTimeoutMs","--exact-discovery-name":"exactDiscoveryName","--native-audit-receipt":"nativeAuditReceipt","--native-reuse-manifest":"nativeReuseManifest","--native-reuse-receipt":"nativeReuseReceipt","--native-reuse-phase":"nativeReusePhase","--native-reuse-checkpoint":"nativeReuseCheckpoint","--native-reuse-cancel-file":"nativeReuseCancelFile","--native-reuse-dependencies":"nativeReuseDependencies"}[a];
    if (!key || i+1===argv.length || argv[i+1].startsWith("--")) throw Error("Invalid or incomplete option: "+a);
    const value=argv[++i];
    if (key==="providers") opts.providers.push(value);
    else if (opts[key]!==undefined) throw Error("Duplicate option: "+a);
    else opts[key]=value;
  }
  if (!opts.profile || !opts.cwd || (!opts.dryRun && !opts.promptFile && !opts.nativeReuseManifest)) throw Error("Usage: --profile mssr|blender|bambu|general --cwd <absolute> [--provider <name>] [--full-access] [--dry-run | --prompt-file <absolute>]");
  return opts;
}
async function main() {
  const opts=parseArgs(process.argv.slice(2));
  const inventoryTimeoutMs=opts.inventoryTimeoutMs===undefined?15000:Number(opts.inventoryTimeoutMs);
  if(!Number.isSafeInteger(inventoryTimeoutMs)||inventoryTimeoutMs<1000||inventoryTimeoutMs>60000)throw Error("Inventory timeout must be 1000..60000 ms");
  if(opts.exactDiscoveryName!==undefined){if(opts.profile==="general")throw Error("Exact discovery guidance requires a scoped profile");exactDiscoveryPrompt(Buffer.alloc(0),opts.requiredTool,opts.exactDiscoveryName);}
  if (opts.observationTrace && !opts.recordObservation&&!opts.recordNativeObservation) throw Error("--observation-trace requires an observation recording mode");
  if(opts.recordNativeObservation&&!opts.nativeAudit)throw Error("--record-native-observation requires --native-audit");
  if (opts.recordObservation && !opts.summaryOnly) throw Error("--record-observation requires --summary-only");
  const cohortRequested=!!(opts.cohortId||opts.cohortVariant||opts.cohortFixture);
  const reuse=!!opts.nativeReuseManifest;
  if(opts.nativeReuseReceipt&&!reuse)throw Error("--native-reuse-receipt requires --native-reuse-manifest");
  if(opts.nativeReuseCancelFile&&!reuse)throw Error("Cancellation control requires native reuse mode");
  if(opts.nativeReuseAdmission&&(!reuse||opts.profile!=="mssr"))throw Error("Resource admission requires native reuse MSSR mode");
  if(!opts.nativeReuseAdmission&&(opts.nativeReuseWaitMs!==undefined||opts.nativeReusePriority!==undefined))throw Error("Queue options require native reuse admission");
  const waitMs=opts.nativeReuseWaitMs===undefined?0:Number(opts.nativeReuseWaitMs),priority=opts.nativeReusePriority??"normal";
  if(!Number.isSafeInteger(waitMs)||waitMs<0||waitMs>120000||!["high","normal","low"].includes(priority))throw Error("Invalid native admission queue options");
  const recoveryRequested=opts.nativeReusePhase!==undefined||opts.nativeReuseCheckpoint!==undefined;
  if(opts.nativeReuseProjectResults&&(!reuse||opts.profile!=="mssr"||recoveryRequested))throw Error("Result projection requires complete MSSR native reuse batch");
  if(opts.nativeReuseDependencies&&(!reuse||opts.profile!=="mssr"||recoveryRequested))throw Error("Dependencies require complete MSSR native reuse batch");
  if(recoveryRequested&&(!reuse||!["prepare","resume"].includes(opts.nativeReusePhase)||!opts.nativeReuseCheckpoint))throw Error("Recovery requires explicit reuse phase and checkpoint");
  if(reuse){
    if(!["mssr","blender","bambu"].includes(opts.profile)||opts.providers.length||opts.fullAccess||!opts.summaryOnly||!opts.codexEntry||opts.nativeAudit||opts.nativeAuditReceipt||opts.promptFile||opts.requiredTool||opts.expectedCallFile||opts.exactDiscoveryName||opts.recordObservation||opts.recordNativeObservation||opts.observationTrace||cohortRequested)throw Error("Native reuse requires exact scoped workspace-write summary mode with explicit CLI and manifest");
    if(!opts.dryRun&&(!opts.nativeReuseReceipt||!path.isAbsolute(opts.nativeReuseReceipt)||fs.existsSync(opts.nativeReuseReceipt)||!fs.statSync(path.dirname(opts.nativeReuseReceipt)).isDirectory()))throw Error("Native reuse requires a new absolute receipt path");
  }
  if(opts.nativeAuditReceipt&&!opts.nativeAudit)throw Error("--native-audit-receipt requires --native-audit");
  if(opts.nativeAudit){
    if(opts.profile==="general"||!opts.fullAccess||!opts.summaryOnly||!opts.requiredTool||!opts.expectedCallFile||!opts.codexEntry||opts.recordObservation||cohortRequested)throw Error("Native audit requires scoped full-access strict summary mode, explicit Codex entry, no exec observations/cohorts");
    if(!opts.nativeAuditReceipt||!path.isAbsolute(opts.nativeAuditReceipt))throw Error("Native audit requires an absolute new receipt path");
    if(fs.existsSync(opts.nativeAuditReceipt)||!fs.statSync(path.dirname(opts.nativeAuditReceipt)).isDirectory())throw Error("Native audit receipt must be a new file in an existing directory");
  }
  if(cohortRequested&&(!opts.recordObservation||!opts.expectedCallFile||!opts.requiredTool||opts.profile==="general"||!opts.cohortId||!["scoped","expanded"].includes(opts.cohortVariant)||!opts.cohortFixture||!path.isAbsolute(opts.cohortFixture)))throw Error("Cohort requires strict observation, scoped profile, id, variant and absolute fixture path");
  if (!path.isAbsolute(opts.cwd)) throw Error("Absolute project cwd required");
  const cwd=fs.realpathSync(opts.cwd);
  if (!fs.statSync(cwd).isDirectory()) throw Error("Project cwd must be a directory");
  const reuseModule=reuse?await import("./codex-native-reuse-runner.mjs"):null;
  const reuseManifest=reuse?reuseModule.readNativeReuseManifest(opts.nativeReuseManifest,cwd):null;
  if(reuse&&reuseManifest.profile!==opts.profile)throw Error("Reuse manifest profile differs from launcher profile");
  const dependencies=opts.nativeReuseDependencies?(await import("./codex-native-dependencies.mjs")).createNativeDependencies({file:opts.nativeReuseDependencies,cwd,manifest:reuseManifest}):null;
  const dependencyEvidence=dependencies?.verify()??null;
  const entry=opts.codexEntry ?? (process.env.APPDATA && path.join(process.env.APPDATA,"npm/node_modules/@openai/codex/bin/codex.js"));
  if (!entry || !path.isAbsolute(entry) || !fs.statSync(entry).isFile()) throw Error("Local Codex CLI entry unavailable");
  // The raw JSON inventory may contain config credentials; never print or persist it.
  if (!Object.hasOwn(profiles, opts.profile)) throw Error("Unknown profile");
  // Enumerate after feature overrides: plugin-injected servers disappear, and
  // overriding their non-configured TOML keys would create invalid transports.
  const scopeFlags=opts.profile==="general"?[]:["--disable","plugins","--disable","apps"];
  const baseInventory=readInventory(entry,[...scopeFlags,"mcp","list","--json"],cwd,"base",inventoryTimeoutMs);
  const plan=planLaunch({...opts,cwd,inventory:baseInventory.inventory});
  // Check the fully layered inventory before starting a model turn.
  const prefix=plan.args.slice(0,plan.args.indexOf("exec"));
  const effectiveInventory=readInventory(entry,[...prefix,"mcp","list","--json"],cwd,"effective",inventoryTimeoutMs);
  const effective=effectiveInventory.inventory;
  const inventoryTiming={baseMs:baseInventory.elapsedMs,effectiveMs:effectiveInventory.elapsedMs,timeoutMs:inventoryTimeoutMs};
  if (!Array.isArray(effective)||effective.some(x=>typeof x?.name!=="string"||typeof x.enabled!=="boolean")) throw Error("Invalid effective MCP inventory");
  const actual=effective.filter(x=>x.enabled).map(x=>x.name).sort();
  if (JSON.stringify(actual)!==JSON.stringify(plan.retained)) throw Error("Effective MCP inventory differs from planned providers; review before launch");
  let expectedCall;
  if (opts.expectedCallFile) {
    if (!opts.requiredTool || !path.isAbsolute(opts.expectedCallFile)) throw Error("Expected call needs --require-tool and an absolute spec path");
    const stat=fs.statSync(opts.expectedCallFile);
    if (!stat.isFile() || stat.size<1 || stat.size>16384) throw Error("Expected call spec must be 1..16384 bytes");
    try { expectedCall=JSON.parse(fs.readFileSync(opts.expectedCallFile,"utf8")); } catch { throw Error("Expected call spec is not JSON"); }
  }
  if (opts.requiredTool) {
    createCodexEvidence({ requiredTool: opts.requiredTool, expectedCall }); // validate syntax and spec before dry-run or launch
    if (!plan.retained.includes(opts.requiredTool.split("/")[0])) throw Error("Required evidence provider is not retained");
  }
  if(opts.nativeAudit||reuse){
    const version=spawnSync(process.execPath,[entry,"--version"],{cwd,encoding:"utf8",timeout:10000,maxBuffer:4096,windowsHide:true});
    if(version.error||version.status!==0||version.stdout.trim()!=="codex-cli 0.171.0")throw Error("Native audit experimental transport is qualified only for Codex CLI 0.171.0");
  }
  if(reuse){
    if(JSON.stringify(actual)!==JSON.stringify(profiles[opts.profile]))throw Error("Reuse effective inventory differs from exact profile");
    const store=recoveryRequested?(await import("./codex-native-recovery-store.mjs")).createNativeRecoveryStore({phase:opts.nativeReusePhase,file:opts.nativeReuseCheckpoint,cwd,entry,plan,manifest:reuseManifest}):null;
    const controller=new AbortController();let cancellationSignal=null;
    const cancel=s=>{if(!cancellationSignal){cancellationSignal=s;controller.abort()}};
    const control=opts.nativeReuseCancelFile?(await import("./codex-native-cancellation.mjs")).createNativeCancellation({file:opts.nativeReuseCancelFile,cwd,onCancel:()=>cancel("control-file")}):null;
    const admission=opts.nativeReuseAdmission?(await import("./codex-native-admission.mjs")).createNativeAdmission({cwd,profile:opts.profile,taskKeys:reuseManifest.tasks.map(x=>x.taskKey),priority,receiptFile:opts.dryRun?null:opts.nativeReuseReceipt,beforeReserve:dependencies?()=>dependencies.verify():null}):null;
    if(opts.dryRun){store?.validate();console.log(JSON.stringify({transport:"app-server-sequential-experimental",profile:opts.profile,taskCount:store?1:reuseManifest.tasks.length,historyMode:store?"cross-process-"+opts.nativeReusePhase:reuseManifest.schema==="codex-native-same-task-v1"?"one-new-persistent-thread-two-turns":"new-persistent-threads",effectiveInventoryVerified:true,providers:actual,inventoryTiming,...(dependencies?{dependencies:dependencyEvidence}:{}),...(admission?{admission:admission.inspect()}: {})}));return}
    let decision=null,fd=null;
    const onInt=()=>cancel("SIGINT"),onTerm=()=>cancel("SIGTERM");
    process.on("SIGINT",onInt);process.on("SIGTERM",onTerm);
    try{
      store?.validate();
      control?.start();
      decision=admission?await admission.wait(waitMs,controller.signal):null;
      if(decision&&decision.status!=="admitted"){console.log(JSON.stringify({status:controller.signal.aborted?"cancelled":"deferred",admission:decision}));process.exitCode=controller.signal.aborted?130:3;return}
      dependencies?.verify();
      fd=fs.openSync(opts.nativeReuseReceipt,"wx");
      const recovery=store?.claim()??null;
      const result=await reuseModule.runNativeReuseBatch({entry,cwd,plan,manifest:reuseManifest,inventoryTiming,signal:controller.signal,recovery,projectResults:opts.nativeReuseProjectResults===true});
      control?.poll();
      if(cancellationSignal){result.cancellationSignal=cancellationSignal;result.status="cancelled";result.failure="cancelled"}
      if(store&&opts.nativeReusePhase==="prepare"&&result.status==="verified"){try{result.recoveryCheckpoint=store.persist(result.preparedCheckpoint)}catch{result.status="unavailable";result.failure="checkpoint-persistence-failed"}}
      delete result.preparedCheckpoint;
      if(dependencies){try{result.dependencies=dependencies.verify()}catch{result.status="unavailable";result.failure="dependency-postflight-unverified";result.dependencies={...dependencyEvidence,status:"unavailable"}}}
      if(admission)result.admission=decision;
      fs.writeFileSync(fd,JSON.stringify(result,null,2));fs.fsyncSync(fd);
      // Release only after durable evidence. Retirement is a separate stdout result.
      if(admission){try{result.admissionRetirement=await admission.retireDurable(result)}catch{result.admissionRetirement={released:false,reason:"manual-reconciliation-required"}}}
      console.log(JSON.stringify(result));
      process.exitCode=cancellationSignal==="SIGINT"||cancellationSignal==="control-file"?130:cancellationSignal==="SIGTERM"?143:result.status==="verified"?0:2;
    }finally{control?.stop();process.off("SIGINT",onInt);process.off("SIGTERM",onTerm);if(fd!==null)fs.closeSync(fd)}
    return;
  }
  if (opts.dryRun) { console.log(JSON.stringify({...plan,transport:opts.nativeAudit?"app-server-persistent-experimental":"exec",effectiveInventoryVerified:true,inventoryTimeoutMs,inventoryTiming,exactDiscoveryName:opts.exactDiscoveryName??null,requiredTool:opts.requiredTool??null,summaryOnly:!!opts.summaryOnly,expectedCallAssertions:expectedCall!==undefined,recordObservation:!!opts.recordObservation})); return; }
  if (!path.isAbsolute(opts.promptFile)) throw Error("Absolute prompt-file path required");
  const stat=fs.statSync(opts.promptFile);
  if (!stat.isFile() || stat.size<1 || stat.size>131072) throw Error("Prompt file must contain 1..131072 bytes");
  const sourcePrompt=fs.readFileSync(opts.promptFile);
  if (!sourcePrompt.toString("utf8").trim()) throw Error("Empty prompt");
  const prompt=opts.exactDiscoveryName===undefined?sourcePrompt:exactDiscoveryPrompt(sourcePrompt,opts.requiredTool,opts.exactDiscoveryName);
  if(prompt.length>131072)throw Error("Composed prompt exceeds 131072 bytes");
  if(opts.nativeAudit){
    const {runNativeAudit}=await import("./codex-native-audit.mjs");
    // Reserve exclusively before any model activity; never overwrite old evidence.
    const nativeStore=opts.recordNativeObservation?await import("./codex-native-observation-store.mjs"):null;
    const nativeMeta=nativeStore?.beginNativeObservation({profile:opts.profile,traceId:opts.observationTrace??null});
    const fd=fs.openSync(opts.nativeAuditReceipt,"wx");
    const controller=new AbortController();let cancellationSignal=null;
    const cancel=signal=>{if(!cancellationSignal){cancellationSignal=signal;controller.abort()}};
    const onInt=()=>cancel("SIGINT"),onTerm=()=>cancel("SIGTERM");
    process.on("SIGINT",onInt);process.on("SIGTERM",onTerm);
    try{
      const result=await runNativeAudit({entry,cwd,plan,prompt,requiredTool:opts.requiredTool,expectedCall,inventoryTiming,signal:controller.signal});
      if(cancellationSignal){result.cancellationSignal=cancellationSignal;result.cancelled=true;result.status="cancelled";result.failure="cancelled"}
      if(nativeMeta){try{result.observation=nativeStore.recordNativeObservation(nativeMeta,result)}catch{result.observation={recorded:false,runId:nativeMeta.runId,error:"native-observation-persistence-failed"}}}
      fs.writeFileSync(fd,JSON.stringify(result,null,2));fs.fsyncSync(fd);
      console.log(JSON.stringify(result));process.exitCode=cancellationSignal==="SIGINT"?130:cancellationSignal==="SIGTERM"?143:result.status==="verified"&&result.sameThread?(result.observation?.recorded===false?3:0):2;
    }finally{process.off("SIGINT",onInt);process.off("SIGTERM",onTerm);fs.closeSync(fd)}
    return;
  }
  const evidence = opts.summaryOnly || opts.requiredTool ? createCodexEvidence({ requiredTool: opts.requiredTool, expectedCall }) : null;
  const observationStore = opts.recordObservation ? await import("./codex-observation-store.mjs") : null;
  const observation = observationStore?.beginCodexObservation({profile:opts.profile,traceId:opts.observationTrace??null});
  let cohortHelper;
  if(cohortRequested){
    cohortHelper=await import("./codex-observation-cohorts.mjs");
    const version=spawnSync(process.execPath,[entry,"--version"],{cwd,encoding:"utf8",timeout:10000,maxBuffer:4096,windowsHide:true});
    if(version.error||version.status!==0)throw Error("Cohort Codex version unavailable");
    observation.cohort=cohortHelper.validateCohort({id:opts.cohortId,variant:opts.cohortVariant,promptSha256:cohortHelper.digest(prompt),fixtureSha256:cohortHelper.fixtureDigest(opts.cohortFixture),specSha256:cohortHelper.digest(JSON.stringify(expectedCall)),cwdSha256:cohortHelper.digest(cwd),cliVersion:version.stdout.trim(),fullAccess:plan.fullAccess,fixtureUnchanged:false,providers:actual});
  }
  const child=spawn(process.execPath,[entry,...plan.args],{cwd,windowsHide:true,stdio:["pipe",evidence?"pipe":"inherit",opts.summaryOnly?"pipe":"inherit"],shell:false});
  if (evidence) child.stdout.on("data",chunk=>{evidence.push(chunk);if(!opts.summaryOnly)process.stdout.write(chunk);});
  if (opts.summaryOnly) child.stderr.on("data",chunk=>evidence.stderr(chunk));
  child.stdin.on("error",()=>{});
  child.stdin.end(prompt);
  await new Promise((resolve,reject)=>{
    child.on("error",reject);
    child.on("close",(code,signal)=>{
      process.exitCode=code??1;
      if (evidence) {
        const receipt=evidence.finish({exitCode:code,signal});
        receipt.inventoryTiming=inventoryTiming;
        if (observationStore && observation) {
          try {
            if(observation.cohort){try{observation.cohort.fixtureUnchanged=cohortHelper.fixtureDigest(opts.cohortFixture)===observation.cohort.fixtureSha256;}catch{observation.cohort.fixtureUnchanged=false;}}
            receipt.observation=observationStore.recordCodexObservation(observation,receipt);
          }
          catch { receipt.observation={recorded:false,runId:observation.runId,error:"observation-persistence-failed"}; if(process.exitCode===0)process.exitCode=3; }
        }
        console.log(JSON.stringify(receipt)); if(!receipt.gatePassed && process.exitCode===0)process.exitCode=2;
      }
      if(signal)console.error("Codex exited by signal: "+signal);resolve();
    });
  });
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(e=>{console.error("Scoped Codex launch: "+e.message);process.exitCode=1;});
}
