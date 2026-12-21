import {strict as assert} from 'node:assert';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {createDefaultToolRegistry}=await import(pathToFileURL(resolve(process.argv[2]||'dist','tool-registry.js')));
const r=createDefaultToolRegistry();
for(const [name,effect] of Object.entries({sala_registrar:'persist',sala_consultar:'read',mcp_local_gestionar:'mutate',mcp_local_consultar:'read'})){
 const t=r.tools.find(x=>x.name===name);
 assert.equal(t.metadata.mssrLifecycle.effect,effect,name);
 assert.equal(t.annotations.readOnlyHint,effect==='read');
}
await assert.rejects(r.call('bridge_tool_query',{toolName:'sala_registrar',arguments:{}}));
console.log('OK clasificación MSSR de Sala y gestor y rechazo de escritura por consulta.');
process.exit(0);
