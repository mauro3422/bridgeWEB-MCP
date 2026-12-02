"""Bounded evidence crops from an already verified presentation snapshot."""
import hashlib
import io
import json
import math
import sys
import warnings
from pathlib import Path
from PIL import Image, ImageOps

MAX_PIXELS = 16_000_000
MAX_BYTES = 224 * 1024
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
warnings.simplefilter("error", Image.DecompressionBombWarning)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def bounds(mark, w, h):
    points = mark["points"]
    xs, ys = [p[0]*w for p in points], [p[1]*h for p in points]
    # Rectangles are exact, other marks include surrounding visual context.
    pad = 0 if mark["kind"] == "rect" else max(16, min(128, round(min(w,h)*0.08)))
    x = min(w-1, max(0, math.floor(min(xs))-pad))
    y = min(h-1, max(0, math.floor(min(ys))-pad))
    r = min(w, max(x+1, math.ceil(max(xs))+pad))
    b = min(h, max(y+1, math.ceil(max(ys))+pad))
    return x,y,r,b

def encode(image):
    image = image.copy()
    image.thumbnail((768,768), Image.Resampling.LANCZOS)
    for _ in range(20):
        buf = io.BytesIO()
        image.save(buf, format="PNG", optimize=True)
        data = buf.getvalue()
        if len(data) <= MAX_BYTES:
            return image.size, data
        size = tuple(max(1, int(v*0.75)) for v in image.size)
        if size == image.size:
            break
        image = image.resize(size, Image.Resampling.LANCZOS)
    raise ValueError("Unable to fit crop byte cap")

def main():
    root = Path(sys.argv[1])
    req = json.loads((root/"request.json").read_text(encoding="utf-8"))
    data = (root/"source.bin").read_bytes()
    if not 0 < len(data) <= 2*1024*1024 or digest(data) != req["sha256"]:
        raise ValueError("Source digest mismatch")
    marks = req["marks"]
    if not 1 <= len(marks) <= 8:
        raise ValueError("Invalid mark count")
    with Image.open(io.BytesIO(data)) as src:
        if src.format not in ("PNG","JPEG","WEBP") or getattr(src,"n_frames",1)!=1 or src.width*src.height>MAX_PIXELS:
            raise ValueError("Unsupported animated or oversized source")
        oriented=ImageOps.exif_transpose(src)
        if oriented.size!=(req["width"],req["height"]):
            raise ValueError("Decoded source dimensions do not match presentation")
        image=oriented.convert("RGBA")
    w,h=image.size
    out=[]
    for i,mark in enumerate(marks):
        x,y,r,b=bounds(mark,w,h)
        size,png=encode(image.crop((x,y,r,b)))
        (root/f"crop-{i}.png").write_bytes(png)
        out.append(dict(markId=mark["id"],kind=mark["kind"],pixelBounds=dict(x=x,y=y,width=r-x,height=b-y),width=size[0],height=size[1],resized=size!=(r-x,b-y),bytes=len(png),sha256=digest(png)))
    (root/"result.json").write_text(json.dumps(out,separators=(",",":")),encoding="utf-8")

if __name__=="__main__":
    main()
