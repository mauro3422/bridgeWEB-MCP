import fs from "node:fs";
import crypto from "node:crypto";
const read=name=>fs.readFileSync(new URL(name,import.meta.url),"utf8");
const release=JSON.parse(read("./stable-release.json"));
const html=read("./viewer.html"),decoder=read("./recover-evidence.py");
const digest=s=>crypto.createHash("sha256").update(s,"utf8").digest("hex");
if(release.schema!==1||!/^\d+\.\d+\.\d+$/.test(release.version)||!/^ui:\/\/mauroprime\/media-viewer\/v[1-9]\d*\.html$/.test(release.resourceUri))throw Error("Invalid stable release manifest");
if(Buffer.byteLength(html)>64*1024||Buffer.byteLength(html)!==release.htmlBytes||digest(html)!==release.htmlSha256)throw Error("Stable HTML differs from release manifest; review and use a fresh resource URI for changed bytes");
if(release.archive.retiredUris.includes(release.resourceUri))throw Error("Retired cache key cannot be reused");
const generated=[
 ["../../src/media-viewer-resource.ts","// Generated from integrations/media-viewer/viewer.html\nexport const MEDIA_VIEWER_URI = "+JSON.stringify(release.resourceUri)+";\nexport const MEDIA_VIEWER_HTML = "+JSON.stringify(html)+";\n"],
 ["../../src/media-evidence-decoder.ts","// Generated from integrations/media-viewer/recover-evidence.py\nexport const MEDIA_EVIDENCE_DECODER = "+JSON.stringify(decoder)+";\n"]
];
for(const [name,content] of generated){const target=new URL(name,import.meta.url);const old=fs.existsSync(target)?fs.readFileSync(target,"utf8"):null;if(old===content)continue;if(process.argv.includes("--check"))throw Error("Stale generated file: "+name);fs.writeFileSync(target,content)}
console.log("Media Viewer "+release.version+" bundle verified: "+Buffer.byteLength(html)+" bytes");
