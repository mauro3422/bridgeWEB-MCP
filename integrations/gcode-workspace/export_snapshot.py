"""G01 candidate export using Bambu provider's canonical parser. No printer access."""
import argparse, hashlib, json, math, pathlib, sys
P=argparse.ArgumentParser()
P.add_argument("source",type=pathlib.Path)
P.add_argument("output",type=pathlib.Path)
P.add_argument("--provider",type=pathlib.Path,required=True)
P.add_argument("--plate",type=int,default=1)
P.add_argument("--min-z",type=float)
P.add_argument("--max-z",type=float)
a=P.parse_args()
if not 1<=a.plate<=50: P.error("invalid plate")
if any(v is not None and not math.isfinite(v) for v in (a.min_z,a.max_z)): P.error("nonfinite Z")
if a.min_z is not None and a.max_z is not None and a.min_z>a.max_z: P.error("inverted Z")
out=a.output.resolve()
allowed=(pathlib.Path(__file__).resolve().parents[2]/".mssr"/"runtime"/"gcode-workspace").resolve()
if not out.is_relative_to(allowed) or out.suffix!=".json": P.error("output must be candidate runtime JSON")
sys.path.insert(0,str(a.provider.resolve(strict=True)))
from bambu_slice import load_gcode,parse_gcode
data=load_gcode(a.source,a.plate)
info,layers=parse_gcode(data,include_tags=True)
rows=[]; heights=[]
for z,segments in sorted(layers.items()):
    if a.min_z is not None and z<a.min_z or a.max_z is not None and z>a.max_z: continue
    if not segments: continue
    li=len(heights); heights.append(z)
    for x,y,xx,yy,e,tool,feature,width in segments:
        if len(rows)>=50000: P.error("over 50,000 segments; narrow Z range; no sampling")
        if not all(math.isfinite(v) for v in (x,y,xx,yy,z,e)): P.error("nonfinite segment")
        rows.append([x,y,xx,yy,li,e,tool,str(feature or "unlabeled"),width])
if not rows: P.error("no extrusion in selected range")
p={"schema":"gcode-workspace-v1","name":a.source.name,"sourceSha256":data["sourceSha256"],"plate":a.plate,"heights":heights,"segments":rows,"scope":{"minZ":a.min_z,"maxZ":a.max_z},"semantics":"extrusion centerlines; nominal Z; no travel or line-index guarantee"}
raw=json.dumps(p,ensure_ascii=True,allow_nan=False,separators=(",",":")).encode()
out.parent.mkdir(parents=True,exist_ok=True)
with out.open("xb") as f: f.write(raw)
print(json.dumps({"path":str(out),"segments":len(rows),"layers":len(heights),"sourceSha256":data["sourceSha256"],"snapshotSha256":hashlib.sha256(raw).hexdigest()}))
