"""Build the FUSE product concept in Blender 4.3+ from geometry and procedural shaders.

blender -b -t 4 --factory-startup --python-exit-code 1 -P graphics/blender/block.py
By default writes transparent 3840px, 800px and 480px WebP stills alongside the mesh.
Optional arguments after --: --size 800 --samples 4 --blend /path/to/Block.blend
Use -- --lab-profile --output assets/lab/bench for just the release camera's side view.
The exported glTF is Y-up, 2 x 2 x 0.90, facing +Z. No image maps are required.
"""
import argparse
import math
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector, Quaternion


parser = argparse.ArgumentParser()
parser.add_argument("--size", type=int)
parser.add_argument("--samples", type=int, default=16)
parser.add_argument("--blend", type=Path)
parser.add_argument("--lab-profile", action="store_true")
parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[2] / "assets/models")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
args.output.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def apply(obj, modifier):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def bevel(obj, amount, segments):
    mod = obj.modifiers.new("Soft edges", "BEVEL")
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(40)
    mod.width = amount
    mod.segments = segments
    mod.harden_normals = False
    mod.use_clamp_overlap = amount > .01
    apply(obj, mod)


def finish(obj):
    for face in obj.data.polygons:
        face.use_smooth = True
    mod = obj.modifiers.new("Planar highlights", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    mod.weight = 75
    apply(obj, mod)
    if obj.name == "Tablet":
        # Exactly planar facets around the lettering prevent gradients across
        # the triangles that span large flat areas between adjacent strokes.
        mesh = obj.data
        normals = []
        for loop, normal in zip(mesh.loops, mesh.corner_normals):
            p = mesh.vertices[loop.vertex_index].co
            if p.y < -.44999 or ((abs(p.y + .409) < .00001 or abs(p.y + .416) < .00001) and abs(p.x) < .698 and abs(p.z) < .3):
                normals.append((0, -1, 0))
            elif abs(p.x) > .60 or abs(p.z) > .60 or p.y > -.40:
                closest = Vector([max(-r, min(r, v)) for v, r in zip(p, (.705, .155, .705))])
                normals.append((p - closest).normalized())
            else:
                normals.append(normal.vector.copy())
        mesh.normals_split_custom_set(normals)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(65), island_margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")


def box(name, dimensions, material, radius, segments):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.name = obj.data.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    bevel(obj, radius, segments)
    return obj


def arc(x, z, radius, a, b, segments=18):
    theta = [math.radians(a + (b - a) * i / segments) for i in range(segments + 1)]
    return [(x + radius * math.cos(t), z + radius * math.sin(t)) for t in theta]


def punch(obj, contour, depth):
    """Cut closed profiles from the negative Y face, assigning the inner material."""
    n = len(contour)
    verts = [(x, -.45 + y, z) for y in (-.07, depth) for x, z in contour]
    faces = [tuple(range(n)), tuple(reversed(range(n, 2*n)))]
    for i in range(n):
        j = (i+1) % n
        faces.append((i, j, j+n, i+n))
    mesh = bpy.data.meshes.new("Stamp")
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    for material in obj.data.materials:
        mesh.materials.append(material)
    for face in mesh.polygons:
        face.material_index = 1
    tool = bpy.data.objects.new("Stamp", mesh)
    scene.collection.objects.link(tool)
    boolean = obj.modifiers.new("Die impression", "BOOLEAN")
    boolean.object, boolean.operation, boolean.solver = tool, "DIFFERENCE", "EXACT"
    apply(obj, boolean)
    bpy.data.objects.remove(tool, do_unlink=True)
    bpy.data.meshes.remove(mesh)


def impress(block):
    # Profiles are authored here so the wordmark does not rely on a font.
    f = [(0, 1), (1, 1), (1, .85), (.15, .85), (.15, .575),
         (.98, .575), (.98, .425), (.15, .425), (.15, 0), (0, 0)]
    u = [(0, 1), *arc(.28, .28, .28, 180, 270), *arc(.72, .28, .28, 270, 360),
         (1, 1), (.85, 1), *arc(.72, .28, .13, 0, -90), *arc(.28, .28, .13, -90, -180), (.15, 1)]
    s = [(.98, 1), *arc(.2875, .7125, .2875, 90, 270, 32),
         *arc(.7125, .2875, .1375, 90, -90, 32), (.02, .15), (.02, 0),
         *arc(.7125, .2875, .2875, -90, 90, 32), *arc(.2875, .7125, .1375, -90, -270, 32), (.98, .85)]
    e = f[:-2] + [(.15, .15), (1, .15), (1, 0), (0, 0)]
    for i, glyph in enumerate([f, u, s, e]):
        punch(block, [(-.66 + .34*i + x*.3 + (z-.5)*.066, -.057 + z*.29) for x, z in glyph], .034)
    slot = []
    for x, z, angle in [(.376, .021, 0), (-.376, .021, 90), (-.376, -.021, 180), (.376, -.021, 270)]:
        slot.extend(arc(x, z - .245, .012, angle, angle + 90, 5))
    punch(block, slot, .041)
    mesh = block.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0001)
    bmesh.ops.dissolve_limit(bm, angle_limit=.0001, verts=list(bm.verts), edges=list(bm.edges))
    bm.to_mesh(mesh)
    bm.free()
    bevel(block, .0035, 3)


def material(name, rgb, roughness):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.roughness = roughness
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


powder = material("Powder", (.81, .70, .50), .61)
recess = material("Recess", (.77, .64, .405), .82)
red = material("Vermilion", (.81, .026, .004), .32)
block = box("Tablet", (2, .90, 2), powder, .295, 16)
block.data.materials.append(recess)
impress(block)
finish(block)
stripe = box("Inlay", (.77, .033, .059), red, .0095, 6)
stripe.location = (0, -.432, -.245)
finish(stripe)

# Write the lightweight PBR mesh before attaching the Cycles-only texture networks.
if not args.lab_profile:
    block.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(args.output / "fuse.glb"), export_format="GLB",
                              use_selection=True, export_yup=True, export_texcoords=True,
                              export_normals=True, export_materials="EXPORT")


def microstructure(mat):
    """Two scales of pressed grains, occasional cavities, and fine mineral flecks."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    mat.cycles.emission_sampling = "NONE"
    bsdf.location = (650, 140)
    nodes.get("Material Output").location = (990, 140)
    tint = mat.diffuse_color[:3]

    def node(kind, label, x, y):
        n = nodes.new("ShaderNode" + kind)
        n.label, n.location = label, (x, y)
        return n

    def ramp(label, x, y, source, stops):
        n = node("ValToRGB", label, x, y)
        links.new(source, n.inputs["Fac"])
        elements = n.color_ramp.elements
        elements.remove(elements[1])
        for i, (position, value) in enumerate(stops):
            element = elements[0] if not i else elements.new(position)
            element.position = position
            element.color = (value, value, value, 1)
        return n.outputs["Color"]

    coords = node("TexCoord", "Millimetre-scale details", -1380, 160).outputs["Object"]
    pores = node("TexVoronoi", "Compression pits", -1120, -270)
    pores.inputs["Scale"].default_value = 12
    links.new(coords, pores.inputs["Vector"])
    cavities = ramp("Crater profile", -840, -235, pores.outputs["Distance"],
                    [(0, .36), (.095, .68), (.135, 1.04), (.149, 1.06), (.188, .96)])
    grains = node("TexNoise", "Granular surface", -1120, 170)
    grains.inputs["Scale"].default_value = 72
    grains.inputs["Detail"].default_value = 2.5
    grains.inputs["Roughness"].default_value = .64
    links.new(coords, grains.inputs["Vector"])
    dust = node("TexNoise", "Powder", -1120, 560)
    dust.inputs["Scale"].default_value = 246
    dust.inputs["Detail"].default_value = 1.25
    links.new(coords, dust.inputs["Vector"])
    speckle = ramp("Crystal highlights", -840, 450, grains.outputs["Fac"],
                   [(.18, .58), (.42, .84), (.59, .94), (.665, 1.50), (.714, 2.82)])
    powder_noise = ramp("Fine detail", -840, 105, dust.outputs["Fac"],
                        [(.23, .58), (.5, .93), (.76, 1.47)])

    color = None
    for i, detail in enumerate((speckle, powder_noise, cavities)):
        mix = node("MixRGB", "Albedo", -500 + i*210, 410)
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = .9
        if color:
            links.new(color, mix.inputs[1])
        else:
            mix.inputs[1].default_value = (*tint, 1)
        links.new(detail, mix.inputs[2])
        color = mix.outputs[0]
    links.new(color, bsdf.inputs["Base Color"])

    # Constant fill simulates diffuse powder scatter without noisy indirect paths.
    links.new(color, bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = .56 if mat == recess else .68

    normal = None
    for i, (signal, distance) in enumerate(((cavities, .007), (grains.outputs["Fac"], .0036),
                                           (dust.outputs["Fac"], .0011))):
        bump = node("Bump", "Embossed detail", -350 + i*255, -175)
        bump.inputs["Strength"].default_value = .85
        bump.inputs["Distance"].default_value = distance
        links.new(signal, bump.inputs["Height"])
        if normal:
            links.new(normal, bump.inputs["Normal"])
        normal = bump.outputs["Normal"]
    links.new(normal, bsdf.inputs["Normal"])


microstructure(powder)
microstructure(recess)
red_shader = red.node_tree.nodes["Principled BSDF"]
red_shader.inputs["Emission Color"].default_value = (.58, .014, .002, 1)
red_shader.inputs["Emission Strength"].default_value = .55


def point_at(obj, direction):
    obj.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()


def area(name, position, energy, size, color):
    data = bpy.data.lights.new(name, "AREA")
    data.shape, data.energy, data.size, data.color = "DISK", energy, size, color
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = position
    point_at(obj, position)


area("Key · silk", (-2.5, -4, 5.25), 1060, 3.85, (1, .98, .935))


scene.world = bpy.data.worlds.new("Studio")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
camera_data = bpy.data.cameras.new("Studio · product")
camera_data.type, camera_data.ortho_scale = "ORTHO", 2.49
camera = bpy.data.objects.new(camera_data.name, camera_data)
scene.collection.objects.link(camera)
camera.location = (4.4, -8.85, -3.05)
camera.rotation_mode = "QUATERNION"
camera.rotation_quaternion = ((-camera.location).to_track_quat("-Z", "Y") @
                              Quaternion((0, 0, 1), -.013))
scene.camera = camera

scene.render.engine = "CYCLES"
scene.cycles.samples = args.samples
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = False
scene.cycles.max_bounces = 0
scene.cycles.use_light_tree = True
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = scene.render.resolution_y = args.size or 3840
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 97
if args.lab_profile:
    # View the compact resting on its broad face, nine degrees above the
    # horizontal. Rotate the camera around the model, preserving the relief
    # of the face stamp and the rolled edge visible above the moving die.
    elevation = math.radians(9)
    camera.rotation_quaternion = Quaternion((1, 0, 0), math.pi - elevation)
    camera.location = camera.rotation_quaternion @ Vector((0, 0, 9))
    camera_data.ortho_scale = 2.2
    area("Key · press", (-3, -3, -4), 590, 3, (1, .89, .77))
    area("Rim · furnace", (2, 3, -1), 310, 2.5, (1, .4, .22))
    scene.render.resolution_x, scene.render.resolution_y = 528, 300
    scene.render.image_settings.quality = 88
    scene.render.filepath = str(args.output / "tablet-profile.webp")
    bpy.ops.render.render(write_still=True)
else:
    if args.blend:
        scene.render.filepath = f"//block-{scene.render.resolution_x}.webp"
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend), compress=True)
    for size in ([args.size] if args.size else [3840, 800, 480]):
        scene.render.resolution_x = scene.render.resolution_y = size
        scene.render.image_settings.quality = 84 if size == 480 else 97
        scene.render.filepath = str(args.output / f"block-{size}.webp")
        bpy.ops.render.render(write_still=True)
