import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {CallToolRequestSchema,ListToolsRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {noticeToolModule} from '../dist/tools/notice-tools.js';
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const salaCli = fileURLToPath(new URL("./sala_mcp.py", import.meta.url));
function salaRequest(mode,args) {
  const input=JSON.stringify(args);
  if (Buffer.byteLength(input)>210000) throw Error("Solicitud Sala demasiado grande");
  return new Promise((resolve,reject)=>{
    const child=execFile("python",["-I","-B","-X","utf8",salaCli,mode],{
      windowsHide:true,timeout:10000,maxBuffer:1024*1024,encoding:"utf8",shell:false
    },(err,out)=>{
      if(err) return reject(Error("Sala CLI no disponible. Verificá el historial antes de reintentar."));
      try {
        const result=JSON.parse(out);
        if(result.error) reject(Error(result.error)); else resolve(result);
      }catch{ reject(Error("Respuesta no válida de Sala")); }
    });
    child.stdin?.on("error",()=>{ /* callback reports process exit */ });
    child.stdin?.end(input);
  });
}


const server=new Server({name:'sala-astra',version:'1.0.0'},{capabilities:{tools:{}}});
const tools=noticeToolModule.tools.filter(t=>['sala_consultar','sala_registrar'].includes(t.name));
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools}));
server.setRequestHandler(CallToolRequestSchema,async req=>{
 const {name,arguments:args}=req.params;
 if(!tools.some(t=>t.name===name))throw Error('Herramienta desconocida');
 let data;
 try {data=await salaRequest(name==='sala_consultar'?'query':'action',args??{});}
 catch(e){data={error:e.message}}
 return {content:[{type:'text',text:JSON.stringify(data)}]};
});
await server.connect(new StdioServerTransport());
