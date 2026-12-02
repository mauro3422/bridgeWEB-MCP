import {backupRegistry,verifyBackup,recoverRegistry} from "./backup.mjs";
const [command,...args]=process.argv.slice(2);try{let result;
if(command==="backup"&&args.length===2)result=await backupRegistry(...args);
else if(command==="verify"&&args.length===2)result=(await verifyBackup(...args)).receipt;
else if(command==="recover"&&args.length===3)result=await recoverRegistry(...args);
else throw Error("backup DB NEW_BUNDLE | verify BUNDLE EXPECTED_DB_SHA | recover BUNDLE EXPECTED_DB_SHA NEW_DB");
console.log(JSON.stringify(result,null,2))}catch(e){console.error(e.message);process.exitCode=1}
