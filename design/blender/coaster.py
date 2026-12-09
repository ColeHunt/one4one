"""The blank beer mat every coaster in the app is printed on: thick pulpboard
warped, nicked and stained from use, lit from above like the wall behind it,
with its own shadow. Rendered on transparency; the print is drawn over it in
the app. The disc fills 80% of the frame so the shadow has room.

    blender -b -P coaster.py -- <out.webp> [size samples]
"""
import math
import os
import random
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
size, samples = (int(a) for a in args[1:3]) if len(args) >= 3 else (1024, 128)

RADIUS = 0.5
THICK = 0.03

scene = common.reset(size, size, samples, transparent=True)
common.ortho_camera(scene, RADIUS * 2 / 0.8)

# ---- the mat, built ring by ring so it can be warped like a used one ----
RINGS, SEGS = 140, 360
CHAMFER = 0.006
GAP = 0.014  # how far the back sits off the wall before warping
# Where the glass sat: matches the stain the app draws (CoasterStain.tsx).
RING_C, RING_R = (0.08, -0.06), 0.40
random.seed(3)
NICKS = [(random.uniform(0, math.tau), random.uniform(0.004, 0.011), random.uniform(0.012, 0.035)) for _ in range(9)]


def smooth(lo, hi, v):
    t = min(1.0, max(0.0, (v - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def ring_distance(x, z):
    return math.hypot(x - RING_C[0], z - RING_C[1]) - RING_R


def lift(x, z):
    """How far this point of the mat has moved toward the viewer."""
    r = math.hypot(x, z) / RADIUS
    theta = math.atan2(z, x)
    d = 0.022 * (x * x - z * z) / (RADIUS * RADIUS) * 0.5          # a shallow saddle from drying unevenly
    d += 0.030 * smooth(0.55, 1.0, r) * max(0.0, math.cos(theta - math.radians(-35))) ** 3  # one edge curling up
    d += 0.010 * smooth(0.7, 1.0, r) * max(0.0, math.cos(theta - math.radians(160))) ** 4
    uneven = 0.25 + 0.75 * (0.5 + 0.5 * math.sin(2 * theta + 0.6)) * (0.6 + 0.4 * math.sin(9 * theta))
    d += 0.0020 * uneven * math.exp(-(ring_distance(x, z) / 0.016) ** 2)  # paper swollen where the wet glass sat
    d -= 0.0010 * smooth(0.0, -0.08, ring_distance(x, z))                  # and pressed slightly inside it
    d += 0.0030 * math.sin(7 * x + 3) * math.sin(6 * z + 1)         # gentle buckling
    return d


def rim_radius(theta):
    """The edge, chewed and dinged in a few places."""
    cut = sum(depth * math.exp(-(((theta - at + math.pi) % math.tau - math.pi) / width) ** 2) for at, depth, width in NICKS)
    return RADIUS - cut + 0.0012 * math.sin(41 * theta) * math.sin(17 * theta + 1)


def wear(x, z):
    """0 = clean board, 1 = fully stained."""
    r = math.hypot(x, z) / RADIUS
    theta = math.atan2(z, x)
    dist = ring_distance(x, z)
    w = 0.42 * smooth(0.72, 1.0, r) * (0.6 + 0.4 * math.sin(3 * theta + 1))   # grubby toward the rim
    w += 0.22 * math.exp(-(dist / 0.007) ** 2) * (0.55 + 0.45 * math.sin(2 * theta + 0.6))  # tide line
    w += 0.06 * smooth(0.0, -0.03, dist)                                       # soaked inside the ring
    w += 0.10 * max(0.0, math.sin(5.3 * x + 1.7) * math.sin(4.1 * z + 0.4)) ** 2      # old damp patches
    return min(1.0, max(0.0, w))


verts, faces, wears = [], [], []


def add(x, y, z, w):
    verts.append((x, y, z))
    wears.append(w)
    return len(verts) - 1


def front_y(x, z):
    return -(GAP + THICK) - lift(x, z)


front = [[add(0, front_y(0, 0), 0, wear(0, 0))] * SEGS]
for i in range(1, RINGS + 1):
    ring = []
    for j in range(SEGS):
        theta = math.tau * j / SEGS
        edge = rim_radius(theta)
        radius = (edge - CHAMFER) * i / RINGS
        x, z = radius * math.cos(theta), radius * math.sin(theta)
        ring.append(add(x, front_y(x, z), z, wear(x, z)))
    front.append(ring)
# Rounded shoulder, cut edge, then the back.
shoulder, back = [], []
for j in range(SEGS):
    theta = math.tau * j / SEGS
    edge = rim_radius(theta)
    x, z = edge * math.cos(theta), edge * math.sin(theta)
    shoulder.append(add(x, front_y(x, z) + CHAMFER * 0.7, z, 0.55))
    back.append(add(x, front_y(x, z) + THICK, z, 0.7))
front.append(shoulder)
front.append(back)
for i in range(len(front) - 1):
    for j in range(SEGS):
        k = (j + 1) % SEGS
        if i == 0:
            faces.append((front[0][0], front[1][j], front[1][k]))
        else:
            faces.append((front[i][j], front[i + 1][j], front[i + 1][k], front[i][k]))
faces.append(tuple(back))

mesh = bpy.data.meshes.new('Mat')
mesh.from_pydata(verts, [], faces)
attr = mesh.color_attributes.new('wear', 'FLOAT_COLOR', 'POINT')
for i, w in enumerate(wears):
    attr.data[i].color = (w, w, w, 1)
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(mesh)
bm.free()
for poly in mesh.polygons:
    poly.use_smooth = True
mat_obj = bpy.data.objects.new('Mat', mesh)
scene.collection.objects.link(mat_obj)

pulp = bpy.data.materials.new('Pulpboard')
pulp.use_nodes = True
nodes, links = pulp.node_tree.nodes, pulp.node_tree.links
bsdf = nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 0.92
coords = nodes.new('ShaderNodeTexCoord').outputs['Object']


def noise(scale, detail):
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    links.new(coords, tex.inputs['Vector'])
    return tex


# Off-white board, a little uneven where the pulp is thicker.
tone = nodes.new('ShaderNodeValToRGB')
tone.color_ramp.elements[0].position = 0.3
tone.color_ramp.elements[0].color = (0.66, 0.57, 0.42, 1)
tone.color_ramp.elements[1].position = 0.75
tone.color_ramp.elements[1].color = (0.80, 0.72, 0.56, 1)
links.new(noise(5.0, 5.0).outputs['Fac'], tone.inputs['Fac'])
# Grime and old rings, painted per vertex above.
stained = nodes.new('ShaderNodeMix')
stained.data_type = 'RGBA'
stained.blend_type = 'MULTIPLY'
stained.inputs['B'].default_value = (0.42, 0.27, 0.13, 1)
wear_attr = nodes.new('ShaderNodeAttribute')
wear_attr.attribute_name = 'wear'
links.new(wear_attr.outputs['Fac'], stained.inputs['Factor'])
links.new(tone.outputs['Color'], stained.inputs['A'])
links.new(stained.outputs['Result'], bsdf.inputs['Base Color'])

# Paper fibre: fine tooth plus a slow, shallow warp from being wet once.
fibre = noise(240.0, 4.0)
warp = noise(3.0, 2.0)
scale = nodes.new('ShaderNodeMath')
scale.operation = 'MULTIPLY'
scale.inputs[1].default_value = 5.0
add = nodes.new('ShaderNodeMath')
add.operation = 'ADD'
links.new(warp.outputs['Fac'], scale.inputs[0])
links.new(fibre.outputs['Fac'], add.inputs[0])
links.new(scale.outputs['Value'], add.inputs[1])
bump = nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.3
bump.inputs['Distance'].default_value = 0.004
links.new(add.outputs['Value'], bump.inputs['Height'])
links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
mesh.materials.append(pulp)

# The wall behind only catches the mat's shadow.
bpy.ops.mesh.primitive_plane_add(size=4)
wall = bpy.context.active_object
wall.rotation_euler = (math.pi / 2, 0, 0)
wall.is_shadow_catcher = True

# Same lamp as the wall: above and in front, so the shadow falls below.
common.area_light(scene, (0, -1.0, 1.7), (math.radians(30), 0, 0), 0.6, 60, (1.0, 0.86, 0.68))
common.area_light(scene, (0, -3.0, 0), (math.radians(90), 0, 0), 3.0, 18, (1.0, 0.92, 0.82))

common.save(scene, out, alpha=True, quality=88)
