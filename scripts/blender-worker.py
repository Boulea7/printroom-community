"""Isolated Blender worker: read only validated parameters and numeric STL triangles."""
from io import BytesIO
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Euler, Vector

MAX_FACES = 200000
cfg = json.loads(Path("spec.json").read_text())
verts, faces = [], []


def ring(points, z):
    start = len(verts)
    verts.extend((x, y, z) for x, y in points)
    return list(range(start, len(verts)))


def join(a, b):
    for i in range(len(a)):
        faces.append((a[i-1], a[i], b[i], b[i-1]))


def make_box():
    w, d, h, t = (cfg[k] for k in ("width", "depth", "height", "wall"))
    def rect(x, y):
        return [(-x,-y), (x,-y), (x,y), (-x,y)]
    outer = rect(w/2, d/2)
    inner = rect(w/2-t, d/2-t)
    foot, rim = ring(outer, 0), ring(outer, h)
    lip, floor = ring(inner, h), ring(inner, t)
    join(foot, rim)
    join(rim, lip)
    join(lip, floor)
    faces.extend((foot[::-1], floor))


def make_pad():
    r = cfg["diameter"] / 2
    xy = [(r*math.cos(i*math.tau/96), r*math.sin(i*math.tau/96)) for i in range(96)]
    foot, top = ring(xy, 0), ring(xy, cfg["height"])
    join(foot, top)
    faces.extend((foot[::-1], top))


def make_tag():
    w, d, h, r = (cfg["width"], cfg["depth"], cfg["height"], cfg["hole"]/2)
    # Cast rays from the hole center to the rectangle, exactly including corners.
    x0 = -w/2 + r + 2
    corners = [math.atan2(y,x-x0) % math.tau for x in (-w/2,w/2) for y in (-d/2,d/2)]
    angles = corners + [i*math.tau/80 for i in range(80)
                        if all(abs(i*math.tau/80-c)>0.0001 for c in corners)]
    inner, outer = [], []
    for a in sorted(angles):
        x, y = math.cos(a), math.sin(a)
        tx = (w/2-math.copysign(1,x)*x0)/max(abs(x),1e-12)
        ty = d/2/max(abs(y),1e-12)
        length = min(tx,ty)
        outer.append((x0+length*x,length*y))
        inner.append((x0+r*x,r*y))
    foot, top = ring(outer,0), ring(outer,h)
    lip, base = ring(inner,h), ring(inner,0)
    join(foot,top)
    join(top,lip)
    join(lip,base)
    join(base,foot)


def make_edit():
    src = Path("in.stl").read_bytes()
    lookup = {}
    def add(xyz):
        if len(faces)>=MAX_FACES or not all(math.isfinite(v) and abs(v)<=1e5 for v in xyz):
            raise ValueError("Bad geometry")
        face=[]
        for i in (0,3,6):
            p=xyz[i:i+3]
            if p not in lookup:
                lookup[p]=len(verts)
                verts.append(p)
            face.append(lookup[p])
        if len(set(face))==3:
            faces.append(face)
    if len(src)>=84 and len(src)==84+50*struct.unpack_from("<I", src, 80)[0]:
        if (len(src)-84)//50>MAX_FACES:
            raise ValueError("Too many triangles")
        for pos in range(84,len(src),50):
            add(struct.unpack_from("<9f",src,pos+12))
    else:
        triangle=[]
        for line in BytesIO(src):
            if len(line)>4096:
                raise ValueError("Bad STL")
            v=line.strip().split()
            if v and v[0].lower()==b"vertex":
                if len(v)!=4:
                    raise ValueError("Malformed vertex")
                triangle.extend(map(float,v[1:]))
                if len(triangle)==9:
                    add(tuple(triangle))
                    triangle=[]
        if triangle:
            raise ValueError("Incomplete face")


def fit_dimensions(size):
    # Fit to the final axis-aligned bounds, after rotation and any simplification.
    ratios = {}
    for i, key in enumerate(("width", "depth", "height")):
        if key not in cfg:
            continue
        if size[i] <= 1e-5:
            print("FLAT_AXIS", flush=True)
            raise ValueError("Missing dimension")
        factor = cfg[key] / size[i]
        if not 0.01 - 1e-8 <= factor <= 100.0001:
            print("SCALE_RANGE", flush=True)
            raise ValueError("Scale out of range")
        ratios[i] = factor
    default = next(iter(ratios.values())) if len(ratios) == 1 else 1.0
    return Vector(ratios.get(i, default) for i in range(3))


bpy.ops.wm.read_factory_settings(use_empty=True)
{"box":make_box,"pad":make_pad,"tag":make_tag,"edit":make_edit}[cfg["kind"]]()
if not faces:
    raise ValueError("No geometry")
mesh=bpy.data.meshes.new("Part")
mesh.from_pydata(verts, [], faces)
mesh.validate()
mesh.update()
obj=bpy.data.objects.new("Part",mesh)
bpy.context.collection.objects.link(obj)
if cfg["kind"]=="edit":
    rotation=Euler(tuple(map(math.radians,cfg["rotate"])),"XYZ").to_matrix()
    for v in mesh.vertices:
        v.co=(rotation @ v.co)*cfg["scale"]
    mesh.update()
    if cfg.get("faces",MAX_FACES)<len(mesh.polygons):
        mod=obj.modifiers.new("Reduce","DECIMATE")
        mod.ratio=cfg["faces"]/len(mesh.polygons)
        mod.use_collapse_triangulate=True
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mesh=obj.data

mesh.calc_loop_triangles()
lo=Vector(min(v.co[i] for v in mesh.vertices) for i in range(3))
hi=Vector(max(v.co[i] for v in mesh.vertices) for i in range(3))
size = hi - lo
factors = fit_dimensions(size) if cfg["kind"] == "edit" else Vector((1, 1, 1))
if any(n > limit+0.0001 for n,limit in zip(size * factors,(330,320,325))):
    print("OVER_SIZE",flush=True)
    raise ValueError("Out of bounds")
offset=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
count=0
with open("out.stl","wb") as out:
    out.write(b"Printroom".ljust(84,b"\0"))
    for f in mesh.loop_triangles:
        a,b,c=((mesh.vertices[i].co-offset)*factors for i in f.vertices)
        normal=(b-a).cross(c-a)
        if normal.length < 1e-10:
            continue
        normal.normalize()
        out.write(struct.pack("<12fH",*normal,*a,*b,*c,0))
        count+=1
    out.seek(80)
    out.write(struct.pack("<I", count))
