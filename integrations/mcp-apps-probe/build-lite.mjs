import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const dir=path.dirname(fileURLToPath(import.meta.url));
const html=fs.readFileSync(path.join(dir,"probe-lite.html"),"utf8");
if(Buffer.byteLength(html)>16*1024)throw Error("Probe diagnostic exceeds 16KiB");
fs.writeFileSync(path.resolve(dir,"../../src/mcp-apps-probe-resource.ts"),"// Generated from integrations/mcp-apps-probe/probe-lite.html\nexport const MCP_APP_PROBE_HTML = "+JSON.stringify(html)+";\n");
console.log("Lightweight probe bytes="+Buffer.byteLength(html));
