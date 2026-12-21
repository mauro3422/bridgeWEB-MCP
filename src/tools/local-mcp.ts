import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readFileSync,realpathSync } from "node:fs";
import { createHash,randomUUID } from "node:crypto";
import { isAbsolute,resolve,dirname,basename,extname } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const root=fileURLToPath(new URL("../../",import.meta.url));
const manifest=resolve(root,"data/mcp-local/servers.json");
const name=z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const toolName=z.string().regex(/^[a-zA-Z0-9_.-]{1,128}$/);
const entry=z.object({id:name,command:z.string(),script:z.string(),sha256:z.string().regex(/^[0-9a-f]{64}$/),
 tools:z.array(toolName).min(1).max(128)}).strict();
type Spec=z.infer<typeof entry>;
function providers():Spec[]{
 const sala={id:"sala",command:process.execPath,script:resolve(root,"scripts/sala-server.mjs"),sha256:"builtin",tools:["sala_consultar","sala_registrar"]};
 try{
   const records=z.array(entry).max(32).parse(JSON.parse(readFileSync(manifest,"utf8")));
   if(new Set(["sala",...records.map(x=>x.id)]).size!==records.length+1)throw Error("Nombre duplicado");
   return [sala,...records];
 } catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [sala];throw Error("Registro MCP local inválido");}
}
function spec(id:string){
 if(id==="sala")return {id,command:process.execPath,script:resolve(root,"scripts/sala-server.mjs"),sha256:"builtin",tools:["sala_consultar","sala_registrar"]};
 const p=providers().find(x=>x.id===id);
 if(!p)throw Error("Servidor no registrado");
 if(!isAbsolute(p.command)||!isAbsolute(p.script)||[p.command,p.script].some(v=>/^[\\/]{2}/.test(v)))throw Error("Se requieren rutas locales absolutas");
 const binary=basename(realpathSync(p.command)).toLowerCase();
 const ext=extname(realpathSync(p.script)).toLowerCase();
 if(!((/^node(\.exe)?$/.test(binary)&&[".js",".cjs",".mjs"].includes(ext))||(/^python(3)?(\.exe)?$/.test(binary)&&ext===".py")))throw Error("Intérprete o script no admitido");
 if(createHash("sha256").update(readFileSync(p.script)).digest("hex")!==p.sha256)throw Error("Cambió el script. Validá su huella local.");
 return p;
}
type Link={client:Client;transport:StdioClientTransport;key:string;generation:string;busy:number;closed:boolean};
const links=new Map<string,Link>();
const starting=new Map<string,Promise<Link>>();
const retiring=new Set<string>();
function describe(id:string){
 const l=links.get(id);
 return {id,estado:retiring.has(id)?"reiniciando":starting.has(id)?"conectando":l&&!l.closed?"conectado":"sin conectar",
  instancia:l?.generation,activas:l?.busy??0};
}
async function connect(p:Spec):Promise<Link>{
 const transport=new StdioClientTransport({command:p.command,args:[p.script],cwd:dirname(p.script),stderr:"ignore",
   env:p.id==="sala"?Object.fromEntries(["BRIDGE_MCP_METRICS_DIR","BRIDGE_MCP_LOGS_DIR"].flatMap(k=>process.env[k]?[[k,process.env[k]!]]:[])):{}});
 const client=new Client({name:"bridge-local",version:"1.0.0"});
 const link={client,transport,key:JSON.stringify(p),generation:randomUUID(),busy:0,closed:false};
 client.onclose=()=>{link.closed=true;if(links.get(p.id)===link)links.delete(p.id)};
 try{
   await client.connect(transport,{timeout:10000});
   if(link.closed)throw Error();
   links.set(p.id,link);return link;
 }catch{await transport.close().catch(()=>{});throw Error("No se pudo iniciar MCP "+p.id);}
}
async function use<T>(p:Spec,call:(client:Client)=>Promise<T>){
 if(retiring.has(p.id))throw Error("Reinicio en curso");
 let pending=starting.get(p.id);
 if(!pending&&!links.has(p.id)){
   pending=connect(p).finally(()=>starting.delete(p.id));starting.set(p.id,pending);
 }
 const l=pending?await pending:links.get(p.id)!;
 if(l.closed||retiring.has(p.id)||l.key!==JSON.stringify(p))throw Error("Configuración cambiada. Reiniciá solo este servidor.");
 l.busy++;
 try{return await call(l.client)}finally{l.busy--}
}
async function catalog(p:Spec){
 return use(p,async c=>{
  const tools=[];let cursor:string|undefined;
  for(let i=0;i<16;i++){
   const r=await c.listTools({cursor},{timeout:7000});
   tools.push(...r.tools.filter(t=>p.tools.includes(t.name)));
   cursor=r.nextCursor;if(!cursor)return {...describe(p.id),tools};
  }
  throw Error("Demasiadas páginas de herramientas");
 });
}
export async function localQuery(args:Record<string,unknown>){
 const a=z.object({servidor:name.optional()}).strict().parse(args);
 if(a.servidor)return catalog(spec(a.servidor));
 const ids=new Set([...providers().map(p=>p.id),...links.keys()]);
 return {servidores:[...ids].map(describe)};
}
async function invoke(p:Spec,tool:string,args:Record<string,unknown>){
 if(!p.tools.includes(tool))throw Error("Herramienta no habilitada para este servidor");
 return use(p,c=>c.callTool({name:tool,arguments:args},undefined,{timeout:30000}));
}
export async function localAction(args:Record<string,unknown>){
 const a=z.object({servidor:name,accion:z.enum(["reiniciar","desconectar","llamar"]),herramienta:toolName.optional(),
   datos:z.record(z.string(),z.unknown()).optional(),confirmar:z.string()}).strict().parse(args);
 const id=a.servidor;
 if(a.accion==="llamar"){
  if(!a.herramienta||a.confirmar!==id+"."+a.herramienta||id==="sala")throw Error("Confirmá servidor.herramienta o usá sala_consultar/sala_registrar");
  return invoke(spec(id),a.herramienta,a.datos??{});
 }
 if(a.confirmar!==id)throw Error("Confirmá el nombre del servidor");
 const p=a.accion==="reiniciar"?spec(id):undefined;
 const l=links.get(id);
 if(retiring.has(id)||starting.has(id)||l?.busy)throw Error("Servidor ocupado. Reintentar cuando termine la llamada.");
 retiring.add(id);
 try{if(l){await l.client.close();links.delete(id)}}finally{retiring.delete(id)}
 return p?catalog(p):describe(id);
}
export async function salaRemote(tool:string,args:Record<string,unknown>){
 const r=await invoke(spec("sala"),tool,args);
 if(r.isError||!Array.isArray(r.content)||typeof r.content[0]?.text!=="string")throw Error("Error del servidor Sala");
 const out=JSON.parse(r.content[0].text);
 if(out.error)throw Error(String(out.error));
 return out;
}
