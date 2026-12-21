"""Optional asset rebuild: blender -b -t 4 -P scripts/reel.py (Blender 5).
Generate two neutral renders per winding. The dashboard uses these to shade any filament color.
"""

import math
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.render.image_settings.compression = 95
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.render.resolution_x, scene.render.resolution_y = 520, 500
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("Studio")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.38, 0.39, 0.41, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.56


def plastic(name, value, rough=0.39):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*value, 1)
    p.inputs["Roughness"].default_value = rough
    return m


ivory = plastic("PE", (0.77, 0.778, 0.795))
inner = plastic("Collar", (0.38, 0.38, 0.395))
card = plastic("Cardboard", (0.37, 0.264, 0.163), 0.85)
wire = plastic("Filament", (0.8, 0.8, 0.8), 0.34)
mat = wire.node_tree.nodes.get("Principled BSDF")
mat.inputs["Specular IOR Level"].default_value = 0.3


def mesh(name, verts, faces, material, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(material)
    if bevel:
        b = obj.modifiers.new("Rounded", "BEVEL")
        b.width = bevel
        b.segments = 3
        obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    return obj


def lathe(name, profile, material, b=0):
    N = 160
    verts = [(x, r * cos(2 * pi * i / N), r * sin(2 * pi * i / N)) for r, x in profile for i in range(N)]
    faces = []
    for i in range(N):
        k = (i + 1) % N
        for j in range(len(profile)):
            a = j * N
            c = ((j + 1) % len(profile)) * N
            faces.append((a + i, a + k, c + k, c + i))
    return mesh(name, verts, faces, material, b)


def ring(name, r, R, x, w, m, b=0.003):
    return lathe(name, [(R, x - w / 2), (R, x + w / 2), (r, x + w / 2), (r, x - w / 2)], m, b)


def faceplate(name, x, thickness, material, bevel):
    # Even-odd closed splines make actual through-holes without booleans.
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = thickness / 2
    curve.bevel_depth = bevel
    curve.bevel_resolution = 1
    obj = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(obj)
    curve.materials.append(material)
    obj.location.x = x
    obj.rotation_euler = (pi / 2, 0, pi / 2)

    def ellipse(y, z, r, n=12, extension=0):
        path = curve.splines.new("POLY")
        path.points.add(n - 1)
        path.use_cyclic_u = True
        for i, point in enumerate(path.points):
            a = 2 * pi * (i + 0.5) / n
            shift = extension if cos(a) > 0 else -extension
            point.co = (y + shift + r * cos(a), z + r * sin(a), 0, 1)

    return ellipse


def block(name, position, halfsize, material, angle=0, bevel=0.001):
    bpy.ops.mesh.primitive_cube_add(location=position, rotation=(angle, 0, 0))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = [2 * d for d in halfsize]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    mod = obj.modifiers.new("Soft edge", "BEVEL")
    mod.width = bevel
    mod.segments = 3


def flange(x):
    cut = faceplate("Flange", x, 0.010, ivory, 0.0012)
    cut(0, 0, 0.996, 192)
    cut(0, 0, 0.272, 128)
    for i in range(-20, 21):
        for j in range(-20, 21):
            y, z = i * 0.046, j * 0.046
            r = math.hypot(y, z)
            if not 0.454 < r < 0.923:
                continue
            if y < -0.43 and abs(z) < 0.115:
                continue
            if abs(y) < 0.24 and 0.66 < z < 0.76:
                continue
            radius = min(0.016, 0.007 + 0.14 * min(0.923 - r, r - 0.454))
            cut(y, z, radius)
    for side in (-1, 1):
        for offset in (-0.15, 0.15):
            cut(offset, side * 0.944, 0.021, 24)
    ring("Flange", 0.986, 1, x, 0.044, ivory, 0.004)
    ring("Flange", 0.272, 0.282, x, 0.036, ivory, 0.002)


def gauge():
    # Neutral graduated label. The inventory UI supplies material and weight.
    for x, r, m in [(0.336, 0.10, inner), (0.339, 0.095, paper)]:
        faceplate("Flange", x, 0.003, m, 0.001)(-0.71, 0, r, 48, 0.132)
    block("Flange", (0.344, -0.88, 0.027), (0.002, 0.031, 0.031), wire)
    for i in range(17):
        h = 0.022 if i % 4 == 0 else 0.011
        block("Flange", (0.343, -0.883 + i * 0.021, -0.072 + h), (0.001, 0.002, h), ink)
    bpy.ops.object.text_add(location=(0.343, -0.821, 0.002), rotation=(pi / 2, 0, pi / 2))
    obj = bpy.context.object
    obj.name = "Flange print"
    obj.data.body = "FILAMENT"
    obj.data.size = 0.068
    obj.data.offset = 0.001
    obj.data.materials.append(ink)
    for i in range(-2, 3):
        block(
            "Flange",
            (0.336, 0.036 * i, 0.708),
            (0.002, 0.011, 0.020 + (0.015 if i == 0 else 0)),
            ivory,
            0.35,
            0.002,
        )


def winding():
    # Axial turns and alternating side layers meet at a rounded shoulder.
    profile = [(0.445, -0.313), (0.905, -0.313)]
    for j in range(36):
        for k in range(10):
            t = k / 10
            height = 0.009 * math.sqrt(4 * t * (1 - t)) + 0.00095 * sin(j * 2.1)
            profile.append((0.905 + height, -0.313 + 0.626 * (j + t) / 36))
    profile.append((0.905, 0.313))
    for j in range(26):
        for k in range(10):
            t = k / 10
            profile.append((0.905 - 0.46 * (j + t) / 26, 0.313 + 0.008 * math.sqrt(4 * t * (1 - t))))
    profile.append((0.445, 0.313))
    lathe("Winding", profile, wire)


def refill():
    ring("Refill", 0.417, 0.445, 0, 0.65, card)
    for r in (0.423, 0.431, 0.439):
        ring("Refill", r, r + 0.001, 0, 0.652, edge, 0.0004)
    for j in range(4):
        a = j * pi / 2 + 0.71

        def strip(x, r, w, d, t, m=tape, a=a):
            block("Refill", (x, r * cos(a), r * sin(a)), (w, d, t), m, a, min(w, d, 0.004) * 0.8)

        strip(0, 0.919, 0.328, 0.004, 0.05)
        strip(0, 0.413, 0.328, 0.004, 0.05)
        for side in (-1, 1):
            strip(side * 0.325, 0.665, 0.004, 0.258, 0.05)
        for i in range(5):
            strip(0.331, 0.485 + i * 0.089, 0.001, 0.035, 0.006, warning)
            strip(-0.253 + i * 0.122, 0.925, 0.045, 0.001, 0.006, warning)
    # Unbranded circular tag.
    for x, radius, material in [(0.326, 0.064, inner), (0.331, 0.055, paper), (0.334, 0.033, inner)]:
        faceplate("Refill", x, 0.004, material, 0.001)(-0.054, 0.523, radius, 48)


paper = plastic("Paper", (0.89, 0.886, 0.873), 0.66)
ink = plastic("Graphite", (0.015, 0.019, 0.025))
edge = plastic("Cut paper", (0.21, 0.13, 0.08))
warning = plastic("Tape marker", (0.65, 0.028, 0.009))
tape = plastic("Clear tape", (0.87, 0.87, 0.86), 0.24)
tape.node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 0.23

ring("Flange", 0.272, 0.445, 0, 0.64, inner)
ring("Flange", 0.265, 0.274, 0, 0.044, ivory)
for side in (1, -1):
    flange(side * 0.328)
gauge()
winding()
refill()


def aim(o, at=(0, 0, 0)):
    o.rotation_euler = (Vector(at) - o.location).to_track_quat("-Z", "Y").to_euler()


bpy.ops.object.camera_add(location=(5.9, -7.5, 2.95))
camera = bpy.context.object
camera.data.type = "ORTHO"
camera.data.ortho_scale = 2.26
scene.camera = camera
aim(camera)
for loc, size, energy in [
    ((-2, -4, 5), 3.6, 490),
    ((4, -2, 2), 3, 172),
    ((1, 4, 4), 2.8, 405),
    ((0, -4, -1), 4, 22),
]:
    bpy.ops.object.light_add(type="AREA", location=loc)
    light = bpy.context.object
    light.data.shape = "DISK"
    light.data.energy = energy
    light.data.size = size
    aim(light)
for kind in ["spool", "refill"]:
    for o in scene.objects:
        if o.name.startswith("Flange"):
            o.hide_render = kind == "refill"
        if o.name.startswith("Refill"):
            o.hide_render = kind == "spool"
    for tone, c in [("white", 0.83), ("black", 0.003)]:
        mat.inputs["Base Color"].default_value = (c, c, c, 1)
        scene.render.filepath = str(
            Path(__file__).resolve().parents[1] / "public" / f"{kind}-{tone}.png"
        )
        bpy.ops.render.render(write_still=True)
