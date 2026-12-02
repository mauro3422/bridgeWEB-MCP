// Operator CLI: JSON stdout. No automatic writes; init/publish only with explicit command.
import {openSync,readSync,fstatSync,closeSync} from "node:fs";
import {parseCatalog,canonical,sha,MAX_BYTES} from "./catalog.mjs";
import {initializeRegistry,createRegistry} from "./registry.mjs";
function boundedFile(filename){const fd=openSync(filename,"r");try{const st=fstatSync(fd);if(!st.isFile()||st.size>MAX_BYTES)throw Error("Catalog file limit");const bytes=Buffer.alloc(MAX_BYTES+1);let used=0;while(used<bytes.length){const n=readSync(fd,bytes,used,bytes.length-used,used);if(!n)break;used+=n}if(used>MAX_BYTES)throw Error("Catalog file limit");return bytes.subarray(0,used)}finally{closeSync(fd)}}
const [command,...args]=process.argv.slice(2);
function count(...allowed){if(!allowed.includes(args.length))throw Error("Incorrect number of arguments")}
try{let result;switch(command){
 case "validate":{count(1);const catalog=parseCatalog(boundedFile(args[0]));result={catalog,contentSha256:sha(canonical(catalog))};break}
 case "init":count(2);result=initializeRegistry(args[0],boundedFile(args[1]));break;
 case "publish":count(3);result=createRegistry(args[0]).publish(boundedFile(args[1]),args[2]);break;
 case "list":count(1);result=createRegistry(args[0]).list();break;
 case "open":count(3);result=createRegistry(args[0]).open(args[1],args[2]);break;
 case "history":count(1);result=createRegistry(args[0]).history();break;
 case "export":count(1,2);result=createRegistry(args[0]).exportVersion(args[1]);break;
 default:throw Error("Commands: validate FILE | init DB FILE | publish DB FILE EXPECTED_REVISION | list DB | open DB APP FORM | history DB | export DB [REVISION]");
 }console.log(JSON.stringify(result,null,2))}catch(e){console.error(e.message);process.exitCode=1}
