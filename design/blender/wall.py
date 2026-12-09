"""The pub wall behind the coaster: old hand-made brick, chipped and sooty, with
sloppy lime mortar, lit
by bare bulbs hanging just above the top of the frame.

    blender -b -P wall.py -- <out.webp> [width height samples]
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
width, height, samples = (int(a) for a in args[1:4]) if len(args) >= 4 else (1600, 1400, 96)

WALL_W = 5.2
WALL_H = WALL_W * height / width
BRICK = (0.200, 0.090, 0.060)  # width, depth, height
GAP = 0.012

scene = common.reset(width, height, samples)
common.ortho_camera(scene, WALL_W)
random.seed(7)


def noise(nodes, links, coords, scale, detail=4.0):
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    links.new(coords, tex.inputs['Vector'])
    return tex


def brick_material():
    mat = bpy.data.materials.new('Brick')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.96
    world = nodes.new('ShaderNodeNewGeometry').outputs['Position']

    # Each brick gets its own fired colour...
    info = nodes.new('ShaderNodeObjectInfo')
    ramp = nodes.new('ShaderNodeValToRGB')
    stops = [(0.0, (0.014, 0.011, 0.010)), (0.07, (0.045, 0.018, 0.012)), (0.2, (0.150, 0.045, 0.020)),
             (0.45, (0.215, 0.068, 0.026)), (0.7, (0.175, 0.060, 0.028)), (0.9, (0.260, 0.095, 0.038)),
             (1.0, (0.120, 0.050, 0.030))]
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = stops[0][0], (*stops[0][1], 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = stops[-1][0], (*stops[-1][1], 1)
    for pos, col in stops[1:-1]:
        el = ramp.color_ramp.elements.new(pos)
        el.color = (*col, 1)
    links.new(info.outputs['Random'], ramp.inputs['Fac'])

    # ...mottled with soot and wear across its face.
    blotch = noise(nodes, links, world, 14.0, 6.0)
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 0.75
    shade = nodes.new('ShaderNodeValToRGB')
    shade.color_ramp.elements[0].position = 0.32
    shade.color_ramp.elements[0].color = (0.22, 0.20, 0.19, 1)
    shade.color_ramp.elements[1].position = 0.7
    shade.color_ramp.elements[1].color = (1, 1, 1, 1)
    links.new(blotch.outputs['Fac'], shade.inputs['Fac'])
    links.new(ramp.outputs['Color'], mix.inputs['A'])
    links.new(shade.outputs['Color'], mix.inputs['B'])
    # Decades of smoke in broad patches, and pale salt bloom in a few.
    soot = noise(nodes, links, world, 1.6, 5.0)
    soot_ramp = nodes.new('ShaderNodeValToRGB')
    soot_ramp.color_ramp.elements[0].position = 0.38
    soot_ramp.color_ramp.elements[0].color = (0.16, 0.15, 0.15, 1)
    soot_ramp.color_ramp.elements[1].position = 0.62
    soot_ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    links.new(soot.outputs['Fac'], soot_ramp.inputs['Fac'])
    sooted = nodes.new('ShaderNodeMix')
    sooted.data_type = 'RGBA'
    sooted.blend_type = 'MULTIPLY'
    sooted.inputs['Factor'].default_value = 0.45
    links.new(mix.outputs['Result'], sooted.inputs['A'])
    links.new(soot_ramp.outputs['Color'], sooted.inputs['B'])
    # Soot gathers along the edges and in the joints.
    occl = nodes.new('ShaderNodeAmbientOcclusion')
    occl.inputs['Distance'].default_value = 0.03
    edge = nodes.new('ShaderNodeValToRGB')
    edge.color_ramp.elements[0].position = 0.55
    edge.color_ramp.elements[0].color = (0.10, 0.09, 0.09, 1)
    edge.color_ramp.elements[1].position = 0.92
    edge.color_ramp.elements[1].color = (1, 1, 1, 1)
    links.new(occl.outputs['AO'], edge.inputs['Fac'])
    edged = nodes.new('ShaderNodeMix')
    edged.data_type = 'RGBA'
    edged.blend_type = 'MULTIPLY'
    edged.inputs['Factor'].default_value = 0.9
    links.new(sooted.outputs['Result'], edged.inputs['A'])
    links.new(edge.outputs['Color'], edged.inputs['B'])
    salt = noise(nodes, links, world, 9.0, 8.0)
    salt_ramp = nodes.new('ShaderNodeValToRGB')
    salt_ramp.color_ramp.elements[0].position = 0.64
    salt_ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    salt_ramp.color_ramp.elements[1].position = 0.78
    salt_ramp.color_ramp.elements[1].color = (0.3, 0.3, 0.3, 1)
    links.new(salt.outputs['Fac'], salt_ramp.inputs['Fac'])
    salted = nodes.new('ShaderNodeMix')
    salted.data_type = 'RGBA'
    salted.inputs['B'].default_value = (0.30, 0.26, 0.22, 1)
    links.new(salt_ramp.outputs['Color'], salted.inputs['Factor'])
    links.new(edged.outputs['Result'], salted.inputs['A'])
    links.new(salted.outputs['Result'], bsdf.inputs['Base Color'])

    # Pitted, sandy surface.
    coarse = noise(nodes, links, world, 55.0, 8.0)
    fine = noise(nodes, links, world, 420.0, 3.0)
    add = nodes.new('ShaderNodeMath')
    add.operation = 'ADD'
    scale = nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = 0.35
    links.new(fine.outputs['Fac'], scale.inputs[0])
    links.new(coarse.outputs['Fac'], add.inputs[0])
    links.new(scale.outputs['Value'], add.inputs[1])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.55
    bump.inputs['Distance'].default_value = 0.004
    links.new(add.outputs['Value'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def mortar_material():
    mat = bpy.data.materials.new('Mortar')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    dirt = noise(nodes, links, nodes.new('ShaderNodeNewGeometry').outputs['Position'], 6.0, 6.0)
    lime = nodes.new('ShaderNodeValToRGB')
    lime.color_ramp.elements[0].position = 0.35
    lime.color_ramp.elements[0].color = (0.012, 0.011, 0.010, 1)
    lime.color_ramp.elements[1].position = 0.7
    lime.color_ramp.elements[1].color = (0.060, 0.052, 0.045, 1)
    links.new(dirt.outputs['Fac'], lime.inputs['Fac'])
    links.new(lime.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.95
    world = nodes.new('ShaderNodeNewGeometry').outputs['Position']
    grit = noise(nodes, links, world, 260.0, 4.0)
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.8
    bump.inputs['Distance'].default_value = 0.003
    links.new(grit.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def clouds(name, scale, depth=3, contrast=1.0):
    tex = bpy.data.textures.new(name, 'CLOUDS')
    tex.noise_scale = scale
    tex.noise_depth = depth
    tex.contrast = contrast
    return tex


def displace(obj, tex, strength, mid):
    mod = obj.modifiers.new(tex.name, 'DISPLACE')
    mod.texture = tex
    mod.texture_coords = 'GLOBAL'  # so no two bricks wear the same way
    mod.strength = strength
    mod.mid_level = mid


PITS = clouds('Pits', 0.012, 4)
CHIPS = clouds('Chips', 0.055, 2, 2.6)
SLUMP = clouds('Slump', 0.16, 1)

# One brick mesh shared by every brick, pre-cut so it can be chewed up.
bpy.ops.mesh.primitive_cube_add(size=1)
proto = bpy.context.active_object
proto.scale = BRICK
bpy.ops.object.transform_apply(scale=True)
mesh = proto.data
bm = bmesh.new()
bm.from_mesh(mesh)
for axis, cuts in ((0, 11), (1, 2), (2, 3)):
    along = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[axis]) > 1e-6]
    bmesh.ops.subdivide_edges(bm, edges=along, cuts=cuts, use_grid_fill=True)
bm.to_mesh(mesh)
bm.free()
for poly in mesh.polygons:
    poly.use_smooth = True
mesh.materials.append(brick_material())
bpy.data.objects.remove(proto)

pitch_z = BRICK[2] + GAP
rows = int(WALL_H / pitch_z) + 3
for row in range(rows):
    z = (row - rows / 2) * pitch_z
    x = -WALL_W / 2 - random.uniform(0.02, 0.2)
    while x < WALL_W / 2 + 0.1:
        # Hand-made stock: no two the same length, the odd half-brick, and
        # courses that wander a little.
        length = BRICK[0] * (0.48 if random.random() < 0.05 else random.uniform(0.95, 1.07))
        gap = GAP * random.uniform(0.8, 1.3)
        brick = bpy.data.objects.new('Brick', mesh)
        # Most sit near flush; some have sunk back or been knocked proud.
        depth = random.choice((0, 0, 0, 0, 0, 0, 0.008, -0.006, 0.014)) + random.uniform(-0.004, 0.004)
        brick.location = (x + length / 2, -BRICK[1] / 2 + depth, z + random.uniform(-0.004, 0.004))
        brick.scale = (length / BRICK[0], 1, random.uniform(0.94, 1.02))
        brick.rotation_euler = (random.uniform(-0.02, 0.02), random.uniform(-0.01, 0.01), random.uniform(-0.01, 0.01))
        bevel = brick.modifiers.new('Bevel', 'BEVEL')
        bevel.width = random.uniform(0.003, 0.009)
        bevel.segments = 2
        bevel.limit_method = 'ANGLE'
        sub = brick.modifiers.new('Subdivide', 'SUBSURF')
        sub.subdivision_type = 'SIMPLE'
        sub.levels = sub.render_levels = 1
        displace(brick, CHIPS, random.choice((0.004, 0.005, 0.007, 0.012)), 0.8)   # bites out of corners and edges
        displace(brick, PITS, 0.0022, 0.5)                          # a pitted, sandy face
        displace(brick, SLUMP, 0.004, 0.5)                          # faces that were never flat
        scene.collection.objects.link(brick)
        x += length + gap

# Lime mortar slapped in by hand: bulging out of some joints, raked out of others.
bpy.ops.mesh.primitive_grid_add(x_subdivisions=700, y_subdivisions=620, size=1)
mortar = bpy.context.active_object
mortar.scale = (WALL_W * 1.2, WALL_H * 1.2, 1)
mortar.rotation_euler = (math.pi / 2, 0, 0)
mortar.location = (0, -0.012, 0)
bpy.ops.object.transform_apply(scale=True, rotation=True)
bpy.ops.object.shade_smooth()
displace(mortar, clouds('MortarLumps', 0.03, 3), 0.012, 0.5)
displace(mortar, clouds('MortarGrit', 0.006, 2), 0.003, 0.5)
mortar.data.materials.append(mortar_material())

# Three bare bulbs hang in front of the wall near the top. They're hidden
# from the camera: all you see is the pool of light each throws on the brick.
top = WALL_H / 2
for x in (-WALL_W * 0.34, 0, WALL_W * 0.34):
    bulb = bpy.data.lights.new('Bulb', 'POINT')
    bulb.energy = 150
    bulb.color = (1.0, 0.66, 0.36)
    bulb.shadow_soft_size = 0.04
    obj = bpy.data.objects.new('Bulb', bulb)
    obj.location = (x, -0.75, top - 0.45)
    obj.visible_camera = False  # the glow on the wall is all you see
    scene.collection.objects.link(obj)
# A little warm bounce from the room so the far bricks don't go black.
common.area_light(scene, (0, -3.0, 0), (math.radians(90), 0, 0), 4.0, 70, (1.0, 0.80, 0.60))

common.save(scene, out)
