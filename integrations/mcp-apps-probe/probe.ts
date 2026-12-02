import { App } from "@modelcontextprotocol/ext-apps/app-with-deps";
const status = document.getElementById("status")!;
const data = document.getElementById("result")!;
const app = new App({name:"MauroPrime Bridge Probe",version:"2.0.0"});
app.ontoolresult = (result) => {
  const content = result.structuredContent as Record<string,unknown> | undefined;
  if (content?.ready === true && content.schema === "bridge-mcp-app-probe-v2") {
    data.textContent = "Datos de la herramienta recibidos.";
    data.dataset.state = "received";
  } else {
    data.textContent = "Resultado recibido sin marcador esperado.";
    data.dataset.state = "unexpected";
  }
};
app.connect().then(() => {
  status.textContent = "MCP Apps conectado.";
  status.dataset.state = "connected";
}).catch((error: unknown) => {
  status.textContent = "Error de inicialización: " + (error instanceof Error ? error.message : String(error));
  status.dataset.state = "error";
});
