"""Shared setup for the one4one renders. Run the scene scripts, not this."""
import bpy


def reset(width, height, samples, transparent=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('World')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.05, 0.035, 0.025, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
    scene.world = world
    return scene


def ortho_camera(scene, scale, y=-6.0):
    cam = bpy.data.cameras.new('Camera')
    cam.type = 'ORTHO'
    cam.ortho_scale = scale
    obj = bpy.data.objects.new('Camera', cam)
    obj.location = (0, y, 0)
    obj.rotation_euler = (1.5707963, 0, 0)  # look along +Y at the wall
    scene.collection.objects.link(obj)
    scene.camera = obj
    return obj


def area_light(scene, location, rotation, size, power, color):
    light = bpy.data.lights.new('Key', 'AREA')
    light.size = size
    light.energy = power
    light.color = color
    obj = bpy.data.objects.new('Key', light)
    obj.location = location
    obj.rotation_euler = rotation
    scene.collection.objects.link(obj)
    return obj


def save(scene, path, fmt='WEBP', quality=82, alpha=False):
    scene.render.image_settings.file_format = fmt
    scene.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'
    scene.render.image_settings.quality = quality
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
