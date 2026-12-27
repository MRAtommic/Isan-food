"""
Blender 5.3 Procedural Asset Generator for Krua Isan 3D (ครัวอีสาน)
Generates clean, smooth-shaded, UV-mapped, modular GLB assets into public/models/
Run with:
  blender.exe --background --python blender/build_assets.py
"""
import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "public", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color, roughness=0.65, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission is not None and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def lathe_mesh(name, profile, segments=32, material=None, smooth=True, close_caps=False):
    """Create a radially revolved mesh around the Z axis from [(r, z), ...] profile."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = []
        if r <= 1e-5:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            for i in range(segments):
                ang = (2.0 * math.pi * i) / segments
                v = bm.verts.new((r * math.cos(ang), r * math.sin(ang), z))
                ring.append(v)
            rings.append(ring)

    bm.verts.ensure_lookup_table()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    total_z = max(1e-4, max(z for _, z in profile) - min(z for _, z in profile))
    min_z = min(z for _, z in profile)

    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        v0 = (profile[ri][1] - min_z) / total_z
        v1 = (profile[ri + 1][1] - min_z) / total_z
        if len(r0) == 1 and len(r1) > 1:
            c = r0[0]
            for i in range(segments):
                ni = (i + 1) % segments
                try:
                    f = bm.faces.new((c, r1[ni], r1[i]))
                    for loop in f.loops:
                        loop[uv_layer].uv = (i / segments, v0 if loop.vert == c else v1)
                except ValueError:
                    pass
        elif len(r1) == 1 and len(r0) > 1:
            c = r1[0]
            for i in range(segments):
                ni = (i + 1) % segments
                try:
                    f = bm.faces.new((r0[i], r0[ni], c))
                    for loop in f.loops:
                        loop[uv_layer].uv = (i / segments, v1 if loop.vert == c else v0)
                except ValueError:
                    pass
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                u0 = i / segments
                u1 = (i + 1) / segments
                try:
                    f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
                    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[uv_layer].uv = uv
                except ValueError:
                    pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if material:
        obj.data.materials.append(material)
    return obj


def set_origin_to_point(obj, point):
    mw = obj.matrix_world
    inv = mw.inverted()
    local_pt = inv @ Vector(point)
    for v in obj.data.vertices:
        v.co -= local_pt
    obj.location = Vector(point)


def add_bevel_box(name, size, location, bevel_width=0.012, segments=2, material=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    bmesh.ops.bevel(
        bm,
        geom=bm.edges[:],
        offset=bevel_width,
        segments=segments,
        affect='EDGES',
        clamp_overlap=True,
    )
    # Box projection UV
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * 1.5 + 0.5, co.y * 1.5 + 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * 1.5 + 0.5, co.z * 1.5 + 0.5)
            else:
                loop[uv_layer].uv = (co.x * 1.5 + 0.5, co.z * 1.5 + 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rot, 'XYZ')
    bpy.context.collection.objects.link(obj)
    if material:
        obj.data.materials.append(material)
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


def build_mortar_and_pestle():
    """Hero Isan terracotta clay mortar (ครกดินเผา), wooden pestle (สาก), chopping block, cleaver & bowls."""
    clear_scene()
    mat_clay = make_mat("ClayMortar", (0.58, 0.25, 0.14), roughness=0.72)
    mat_clay_inner = make_mat("ClayMortarInner", (0.46, 0.22, 0.13), roughness=0.58)
    mat_wood_pestle = make_mat("TamarindPestle", (0.48, 0.31, 0.18), roughness=0.52)
    mat_block = make_mat("ChoppingBlock", (0.54, 0.36, 0.21), roughness=0.68)
    mat_celadon = make_mat("CeladonBowl", (0.64, 0.72, 0.62), roughness=0.34)
    mat_cream = make_mat("CeramicCream", (0.87, 0.83, 0.74), roughness=0.36)
    mat_steel = make_mat("CleaverSteel", (0.72, 0.74, 0.76), roughness=0.28, metallic=0.88)
    mat_handle = make_mat("WoodHandle", (0.36, 0.22, 0.12), roughness=0.6)

    # Authentic deep Isan som tam mortar profile (outer flared rim + sturdy footed base + deep inner cavity)
    mortar_profile = [
        (0.0, 0.0),
        (0.115, 0.0),
        (0.122, 0.012),
        (0.112, 0.032),
        (0.105, 0.055),
        (0.125, 0.105),
        (0.155, 0.170),
        (0.178, 0.232),
        (0.194, 0.262),
        (0.190, 0.276),
        (0.174, 0.280),
        (0.160, 0.270),
        (0.145, 0.228),
        (0.118, 0.160),
        (0.088, 0.095),
        (0.052, 0.058),
        (0.0, 0.048),
    ]
    mortar = lathe_mesh("HeroMortar", mortar_profile, segments=48, material=mat_clay)

    # Subtle decorative horizontal wheel rings on mortar waist
    for rz, rr in [(0.11, 0.127), (0.20, 0.166), (0.258, 0.193)]:
        ring_prof = [(rr - 0.004, rz - 0.004), (rr + 0.004, rz), (rr - 0.004, rz + 0.004)]
        ring = lathe_mesh(f"MortarRing_{int(rz*100)}", ring_prof, segments=48, material=mat_clay_inner)
        ring.parent = mortar

    # Authentic lathe-turned wooden pestle (สาก) resting origin at center of grip
    pestle_profile = [
        (0.0, 0.0),
        (0.022, 0.008),
        (0.031, 0.028),
        (0.033, 0.062),
        (0.028, 0.105),
        (0.023, 0.175),
        (0.020, 0.255),
        (0.019, 0.320),
        (0.021, 0.365),
        (0.018, 0.392),
        (0.008, 0.406),
        (0.0, 0.410),
    ]
    pestle = lathe_mesh("HeroPestle", pestle_profile, segments=32, material=mat_wood_pestle)
    pestle.location = Vector((0.02, 0.0, 0.065))
    pestle.rotation_euler = Euler((0.28, -0.34, 0.0), 'XYZ')

    # Round thick tamarind chopping block (เขียงมะขาม)
    block_prof = [
        (0.0, 0.0),
        (0.165, 0.0),
        (0.172, 0.010),
        (0.174, 0.048),
        (0.166, 0.058),
        (0.0, 0.058),
    ]
    block = lathe_mesh("ChoppingBlock", block_prof, segments=40, material=mat_block)
    block.location = Vector((-0.44, 0.02, 0.0))

    # Thai cleaver knife resting on chopping block
    blade = add_bevel_box("CleaverBlade", (0.19, 0.004, 0.085), (-0.42, -0.02, 0.062), bevel_width=0.001, segments=1, material=mat_steel, rot=(math.pi / 2, 0.0, 0.45))
    handle = lathe_mesh("CleaverHandle", [(0.0, 0.0), (0.014, 0.005), (0.016, 0.055), (0.015, 0.11), (0.011, 0.125), (0.0, 0.128)], segments=16, material=mat_handle)
    handle.location = Vector((-0.51, -0.065, 0.062))
    handle.rotation_euler = Euler((0.0, math.pi / 2, 0.45), 'XYZ')

    # Reusable celadon ceramic prep bowl exported as separate object
    bowl_prof = [
        (0.0, 0.0),
        (0.042, 0.0),
        (0.045, 0.008),
        (0.058, 0.020),
        (0.075, 0.042),
        (0.086, 0.064),
        (0.084, 0.069),
        (0.077, 0.067),
        (0.067, 0.045),
        (0.048, 0.022),
        (0.024, 0.011),
        (0.0, 0.009),
    ]
    bowl = lathe_mesh("PrepBowl", bowl_prof, segments=32, material=mat_celadon)
    bowl.location = Vector((0.36, 0.0, 0.0))

    # Serving oval/round celadon plate for Som Tam
    plate_prof = [
        (0.0, 0.0),
        (0.088, 0.0),
        (0.092, 0.007),
        (0.115, 0.016),
        (0.146, 0.028),
        (0.150, 0.033),
        (0.142, 0.035),
        (0.112, 0.022),
        (0.080, 0.010),
        (0.0, 0.008),
    ]
    plate = lathe_mesh("ServingPlate", plate_prof, segments=40, material=mat_cream)
    plate.location = Vector((0.68, 0.0, 0.0))

    export_glb("mortar_station.glb")


def build_charcoal_grill():
    """Authentic Thai terracotta charcoal brazier (เตาอั้งโล่) with grate, glowing charcoal & grilled chicken skewers."""
    clear_scene()
    mat_terra = make_mat("BrazierClay", (0.56, 0.28, 0.16), roughness=0.78)
    mat_rim = make_mat("BrazierZinc", (0.54, 0.52, 0.49), roughness=0.46, metallic=0.65)
    mat_iron = make_mat("GrillIron", (0.14, 0.13, 0.13), roughness=0.52, metallic=0.82)
    mat_coal = make_mat("CharcoalEmber", (0.11, 0.06, 0.04), roughness=0.92, emission=(1.0, 0.26, 0.04), emission_strength=3.2)
    mat_ash = make_mat("CharcoalDark", (0.09, 0.08, 0.08), roughness=0.95)
    mat_chicken = make_mat("GrilledChicken", (0.72, 0.38, 0.16), roughness=0.52)
    mat_bamboo = make_mat("BambooSkewer", (0.76, 0.62, 0.38), roughness=0.75)

    # Outer metal-clad Thai brazier bucket body (เตาอั้งโล่)
    body_prof = [
        (0.0, 0.0),
        (0.205, 0.0),
        (0.215, 0.015),
        (0.235, 0.12),
        (0.270, 0.25),
        (0.295, 0.35),
        (0.305, 0.365),
        (0.290, 0.372),
        (0.255, 0.365),
        (0.238, 0.29),
        (0.205, 0.21),
        (0.175, 0.195),
        (0.0, 0.195),
    ]
    brazier = lathe_mesh("BrazierBody", body_prof, segments=36, material=mat_terra)

    # Galvanized metal reinforcement bands
    for rz, rr in [(0.055, 0.224), (0.20, 0.258), (0.34, 0.296)]:
        band_prof = [(rr - 0.004, rz - 0.016), (rr + 0.005, rz - 0.016), (rr + 0.008, rz + 0.016), (rr - 0.003, rz + 0.016)]
        lathe_mesh(f"BrazierBand_{int(rz*100)}", band_prof, segments=36, material=mat_rim)

    # Rectangular metal grill grate across top
    grate_z = 0.382
    for i in range(-6, 7):
        x = i * 0.044
        if abs(x) < 0.28:
            length = 2 * math.sqrt(max(0.01, 0.29 * 0.29 - x * x))
            add_bevel_box(f"GrateBar_{i}", (0.009, length, 0.009), (x, 0.0, grate_z), bevel_width=0.002, segments=1, material=mat_iron)
    for y in (-0.12, 0.12):
        add_bevel_box(f"GrateCross_{int(y*100)}", (0.56, 0.012, 0.012), (0.0, y, grate_z - 0.006), bevel_width=0.002, segments=1, material=mat_iron)

    # Irregular glowing charcoal chunks inside bowl
    rng = random.Random(42)
    bm = bmesh.new()
    for idx in range(28):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0.02, 0.20)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.255 + rng.uniform(-0.02, 0.04)
        sx = rng.uniform(0.045, 0.085)
        sy = rng.uniform(0.035, 0.065)
        sz = rng.uniform(0.030, 0.055)
        rot = Euler((rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)), 'XYZ').to_matrix().to_4x4()
        mat_xform = Matrix.Translation((cx, cy, cz)) @ rot @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.5, matrix=mat_xform)
    mesh = bpy.data.meshes.new("CharcoalEmbers")
    bm.to_mesh(mesh)
    bm.free()
    coal_obj = bpy.data.objects.new("CharcoalEmbers", mesh)
    coal_obj.data.materials.append(mat_coal)
    bpy.context.collection.objects.link(coal_obj)

    # Extra side ash chunks
    bm2 = bmesh.new()
    for idx in range(14):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0.10, 0.23)
        mat_xform = Matrix.Translation((rad * math.cos(ang), rad * math.sin(ang), 0.265)) @ Matrix.Diagonal((0.05, 0.04, 0.04, 1.0))
        bmesh.ops.create_icosphere(bm2, subdivisions=1, radius=0.5, matrix=mat_xform)
    mesh2 = bpy.data.meshes.new("CharcoalDarkChunks")
    bm2.to_mesh(mesh2)
    bm2.free()
    ash_obj = bpy.data.objects.new("CharcoalDarkChunks", mesh2)
    ash_obj.data.materials.append(mat_ash)
    bpy.context.collection.objects.link(ash_obj)

    # Template grilled chicken leg/skewer (ไก่ย่างไม้) exported cleanly
    # Exported as a separate root group named GrillSkewerTemplate
    skewer_stick = add_bevel_box("GrillSkewerStick", (0.008, 0.34, 0.006), (0.0, 0.0, 0.0), bevel_width=0.002, segments=1, material=mat_bamboo)
    meat = add_bevel_box("GrillSkewerMeat", (0.068, 0.145, 0.036), (0.0, 0.05, 0.008), bevel_width=0.015, segments=3, material=mat_chicken)
    meat.parent = skewer_stick
    skewer_stick.location = Vector((0.46, 0.0, 0.03))

    export_glb("charcoal_grill.glb")


def build_steamer_set():
    """Aluminum steamer pot (หม้อนึ่ง) + conical bamboo basket (หวด) + woven sticky rice basket (กระติบข้าวเหนียว)."""
    clear_scene()
    mat_alu = make_mat("AluminumPot", (0.76, 0.78, 0.80), roughness=0.30, metallic=0.88)
    mat_bamboo = make_mat("WovenBamboo", (0.73, 0.56, 0.32), roughness=0.76)
    mat_bamboo_dark = make_mat("BambooRim", (0.48, 0.34, 0.18), roughness=0.70)
    mat_rice = make_mat("StickyRice", (0.95, 0.93, 0.86), roughness=0.62)

    # Authentic waisted Isan aluminum steamer pot
    pot_prof = [
        (0.0, 0.0),
        (0.145, 0.0),
        (0.165, 0.025),
        (0.178, 0.105),
        (0.132, 0.195),
        (0.118, 0.235),
        (0.145, 0.275),
        (0.175, 0.305),
        (0.168, 0.312),
        (0.142, 0.285),
        (0.110, 0.240),
        (0.0, 0.220),
    ]
    lathe_mesh("SteamerPot", pot_prof, segments=40, material=mat_alu)

    # Conical bamboo steamer basket (หวดนึ่งข้าวเหนียว) sitting inside the pot
    huat_prof = [
        (0.0, 0.215),
        (0.065, 0.235),
        (0.125, 0.305),
        (0.188, 0.395),
        (0.225, 0.465),
        (0.215, 0.472),
        (0.178, 0.398),
        (0.115, 0.310),
        (0.055, 0.242),
        (0.0, 0.228),
    ]
    lathe_mesh("BambooHuat", huat_prof, segments=40, material=mat_bamboo)
    # Dark rim band on top of huat
    rim_prof = [(0.212, 0.456), (0.229, 0.458), (0.229, 0.476), (0.211, 0.474)]
    lathe_mesh("HuatRim", rim_prof, segments=40, material=mat_bamboo_dark)

    # Dome of steaming white sticky rice inside huat
    rice_prof = [(0.0, 0.468), (0.08, 0.460), (0.145, 0.435), (0.192, 0.408), (0.195, 0.395), (0.0, 0.395)]
    lathe_mesh("SteamingRice", rice_prof, segments=32, material=mat_rice)

    # Woven bamboo katip basket (กระติบข้าวเหนียว) placed next to steamer
    katip_base_prof = [
        (0.0, 0.0),
        (0.068, 0.0),
        (0.072, 0.015),
        (0.066, 0.025),
        (0.088, 0.052),
        (0.092, 0.115),
        (0.084, 0.122),
        (0.0, 0.122),
    ]
    katip_lid_prof = [
        (0.0, 0.165),
        (0.052, 0.162),
        (0.088, 0.150),
        (0.097, 0.132),
        (0.098, 0.096),
        (0.090, 0.094),
        (0.090, 0.124),
        (0.0, 0.128),
    ]
    katip = lathe_mesh("KatipBase", katip_base_prof, segments=32, material=mat_bamboo)
    katip.location = Vector((0.35, 0.0, 0.0))
    lid = lathe_mesh("KatipLid", katip_lid_prof, segments=32, material=mat_bamboo_dark)
    lid.location = Vector((0.35, 0.0, 0.0))

    export_glb("steamer_set.glb")


def build_dining_furniture():
    """Teakwood Isan dining table with beveled planks, Pha Khao Ma runner mesh, and wooden stools."""
    clear_scene()
    mat_wood = make_mat("TeakWood", (0.40, 0.25, 0.14), roughness=0.58)
    mat_wood_dark = make_mat("TeakDark", (0.28, 0.17, 0.10), roughness=0.64)
    mat_runner = make_mat("PhaKhaoMa", (0.68, 0.18, 0.16), roughness=0.86)

    # 4 plank tabletop with tiny realistic gaps
    table_h = 0.72
    table_l = 1.44
    table_w = 0.84
    plank_w = table_w / 4.0 - 0.006
    for i in range(4):
        y = -table_w / 2.0 + plank_w / 2.0 + i * (plank_w + 0.008)
        add_bevel_box(f"TablePlank_{i}", (table_l, plank_w, 0.044), (0.0, y, table_h - 0.022), bevel_width=0.007, segments=2, material=mat_wood)

    # Frame apron & sturdy tapered legs
    add_bevel_box("TableApronF", (table_l - 0.16, 0.032, 0.09), (0.0, table_w / 2 - 0.10, table_h - 0.088), bevel_width=0.005, material=mat_wood_dark)
    add_bevel_box("TableApronB", (table_l - 0.16, 0.032, 0.09), (0.0, -table_w / 2 + 0.10, table_h - 0.088), bevel_width=0.005, material=mat_wood_dark)
    add_bevel_box("TableApronL", (0.032, table_w - 0.22, 0.09), (-table_l / 2 + 0.09, 0.0, table_h - 0.088), bevel_width=0.005, material=mat_wood_dark)
    add_bevel_box("TableApronR", (0.032, table_w - 0.22, 0.09), (table_l / 2 - 0.09, 0.0, table_h - 0.088), bevel_width=0.005, material=mat_wood_dark)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_bevel_box(
                f"TableLeg_{sx}_{sy}",
                (0.068, 0.068, table_h - 0.04),
                (sx * (table_l / 2 - 0.095), sy * (table_w / 2 - 0.095), (table_h - 0.04) / 2),
                bevel_width=0.008,
                material=mat_wood_dark,
            )

    # Draped Pha Khao Ma runner cloth along center (slightly arched overhang ends)
    bm = bmesh.new()
    verts_rows = []
    xs = [(-0.84, table_h - 0.18), (-0.75, table_h - 0.04), (-0.72, table_h + 0.006), (0.0, table_h + 0.007), (0.72, table_h + 0.006), (0.75, table_h - 0.04), (0.84, table_h - 0.18)]
    ys = [-0.18, -0.06, 0.06, 0.18]
    for xi, (x, z) in enumerate(xs):
        row = []
        for yi, y in enumerate(ys):
            wave = 0.006 * math.sin(yi * 2.1) if (xi == 0 or xi == len(xs) - 1) else 0.0
            v = bm.verts.new((x + wave, y, z))
            row.append(v)
        verts_rows.append(row)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for xi in range(len(xs) - 1):
        for yi in range(len(ys) - 1):
            f = bm.faces.new((verts_rows[xi][yi], verts_rows[xi + 1][yi], verts_rows[xi + 1][yi + 1], verts_rows[xi][yi + 1]))
            u0, u1 = xi / (len(xs) - 1), (xi + 1) / (len(xs) - 1)
            v0, v1 = yi / (len(ys) - 1), (yi + 1) / (len(ys) - 1)
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("TableRunner")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    runner = bpy.data.objects.new("TableRunner", mesh)
    runner.data.materials.append(mat_runner)
    bpy.context.collection.objects.link(runner)

    # Low wooden stools (two on each side)
    stool_h = 0.44
    for side_idx, sy in enumerate((-0.66, 0.66)):
        for slot_idx, sx in enumerate((-0.34, 0.34)):
            seat = add_bevel_box(f"StoolSeat_{side_idx}_{slot_idx}", (0.34, 0.28, 0.036), (sx, sy, stool_h - 0.018), bevel_width=0.008, material=mat_wood)
            for lx in (-0.12, 0.12):
                for ly in (-0.095, 0.095):
                    leg = add_bevel_box(
                        f"StoolLeg_{side_idx}_{slot_idx}_{lx}_{ly}",
                        (0.036, 0.036, stool_h - 0.03),
                        (sx + lx, sy + ly, (stool_h - 0.03) / 2),
                        bevel_width=0.004,
                        material=mat_wood_dark,
                    )

    export_glb("dining_furniture.glb")


def build_banana_tree():
    """Lush sculpted tropical banana tree (ต้นกล้วย) with arching veined fronds."""
    clear_scene()
    mat_stem = make_mat("BananaStem", (0.34, 0.44, 0.22), roughness=0.68)
    mat_leaf = make_mat("BananaLeaf", (0.20, 0.42, 0.16), roughness=0.44)
    mat_rib = make_mat("BananaRib", (0.38, 0.54, 0.22), roughness=0.50)

    # Gently curved ringed trunk
    stem_prof = [
        (0.0, 0.0),
        (0.16, 0.0),
        (0.14, 0.25),
        (0.115, 0.75),
        (0.095, 1.35),
        (0.082, 1.95),
        (0.068, 2.45),
        (0.042, 2.68),
        (0.0, 2.75),
    ]
    trunk = lathe_mesh("BananaTrunk", stem_prof, segments=20, material=mat_stem)

    # 8 organically arched drooping banana leaves radiating from crown
    leaf_specs = [
        (0.0, 0.42, 1.85, 0.46),
        (0.85, 0.55, 2.05, 0.50),
        (1.62, 0.34, 1.72, 0.44),
        (2.40, 0.62, 2.15, 0.52),
        (3.18, 0.38, 1.90, 0.48),
        (3.98, 0.50, 2.00, 0.46),
        (4.76, 0.68, 1.65, 0.42),
        (5.52, 0.46, 1.95, 0.49),
    ]
    for idx, (az, lift, length, half_w) in enumerate(leaf_specs):
        bm = bmesh.new()
        segs = 12
        rows = []
        for s in range(segs + 1):
            t = s / segs
            # Graceful arching curve upward then drooping down
            x = t * length
            z = math.sin(t * math.pi * 0.72) * (0.55 + lift * 0.65) - (t ** 2.3) * 0.55
            # Natural blade width envelope (tapered base and rounded tip)
            w = half_w * math.sin(min(1.0, max(0.0, (t - 0.12) / 0.88)) * math.pi) ** 0.75
            if t < 0.14:
                w = 0.025 + t * 0.25
            v_left = bm.verts.new((x, w, z - w * 0.16))
            v_mid = bm.verts.new((x, 0.0, z + 0.02))
            v_right = bm.verts.new((x, -w, z - w * 0.16))
            rows.append((v_left, v_mid, v_right, t))
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for s in range(segs):
            l0, m0, r0, t0 = rows[s]
            l1, m1, r1, t1 = rows[s + 1]
            f1 = bm.faces.new((l0, l1, m1, m0))
            for loop, uv in zip(f1.loops, [(t0, 1.0), (t1, 1.0), (t1, 0.5), (t0, 0.5)]):
                loop[uv_layer].uv = uv
            f2 = bm.faces.new((m0, m1, r1, r0))
            for loop, uv in zip(f2.loops, [(t0, 0.5), (t1, 0.5), (t1, 0.0), (t0, 0.0)]):
                loop[uv_layer].uv = uv
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(f"BananaLeaf_{idx}")
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        leaf = bpy.data.objects.new(f"BananaLeaf_{idx}", mesh)
        leaf.location = Vector((0.0, 0.0, 2.38 + (idx % 3) * 0.09))
        leaf.rotation_euler = Euler((0.0, -0.18 - lift * 0.18, az), 'XYZ')
        leaf.data.materials.append(mat_leaf)
        bpy.context.collection.objects.link(leaf)

    export_glb("banana_tree.glb")


def build_clay_jars():
    """Traditional Isan earthenware fermentation jar (ไหปลาร้า) & terracotta planter pot."""
    clear_scene()
    mat_glazed = make_mat("GlazedJarBrown", (0.28, 0.14, 0.08), roughness=0.22)
    mat_clay_rim = make_mat("RawClayRim", (0.55, 0.29, 0.17), roughness=0.72)
    mat_pot = make_mat("TerracottaPot", (0.64, 0.30, 0.18), roughness=0.75)

    # Authentic rounded Isan pla-ra fermentation jar (ไหปลาร้า)
    jar_prof = [
        (0.0, 0.0),
        (0.115, 0.0),
        (0.125, 0.025),
        (0.175, 0.13),
        (0.205, 0.25),
        (0.192, 0.35),
        (0.148, 0.42),
        (0.112, 0.455),
        (0.115, 0.485),
        (0.138, 0.505),
        (0.132, 0.518),
        (0.102, 0.512),
        (0.092, 0.475),
        (0.0, 0.460),
    ]
    lathe_mesh("PlaRaJar", jar_prof, segments=36, material=mat_glazed)
    lid_prof = [(0.0, 0.555), (0.045, 0.552), (0.105, 0.535), (0.132, 0.518), (0.0, 0.518)]
    lathe_mesh("PlaRaLid", lid_prof, segments=32, material=mat_clay_rim)

    # Terracotta planter pot placed off to the side
    pot_prof = [
        (0.0, 0.0),
        (0.13, 0.0),
        (0.155, 0.12),
        (0.195, 0.28),
        (0.215, 0.30),
        (0.218, 0.355),
        (0.192, 0.358),
        (0.175, 0.29),
        (0.0, 0.28),
    ]
    pot = lathe_mesh("TerracottaPlanter", pot_prof, segments=32, material=mat_pot)
    pot.location = Vector((0.55, 0.0, 0.0))

    export_glb("clay_jars.glb")


def build_radio_vintage():
    """Sculpted Vintage Thai Transistor Radio for the kitchen counter."""
    clear_scene()
    m_wood = make_mat("RadioWood", (0.32, 0.17, 0.08), roughness=0.44, metallic=0.05)
    m_cream = make_mat("RadioCream", (0.90, 0.84, 0.72), roughness=0.52)
    m_grille = make_mat("RadioGrille", (0.20, 0.15, 0.11), roughness=0.72, metallic=0.15)
    m_brass = make_mat("RadioBrass", (0.82, 0.64, 0.30), roughness=0.25, metallic=0.88)
    m_chrome = make_mat("RadioChrome", (0.86, 0.88, 0.90), roughness=0.16, metallic=0.94)
    m_dial = make_mat("RadioDialGlow", (1.0, 0.78, 0.32), roughness=0.20, emission=(1.0, 0.74, 0.25), emission_strength=2.6)

    # Smooth beveled wooden cabinet (34cm W x 14cm D x 22cm H)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.34, 0.14, 0.21), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.016, segments=3, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m_body = bpy.data.meshes.new("RadioCabinet")
    bm.to_mesh(m_body); bm.free()
    for p in m_body.polygons: p.use_smooth = True
    body = bpy.data.objects.new("RadioCabinet", m_body)
    body.location = Vector((0, 0, 0.115))
    body.data.materials.append(m_wood)
    bpy.context.collection.objects.link(body)

    # Cream front bezel
    bm_f = bmesh.new()
    bmesh.ops.create_cube(bm_f, size=1.0)
    bmesh.ops.scale(bm_f, vec=(0.30, 0.018, 0.17), verts=bm_f.verts)
    bmesh.ops.bevel(bm_f, geom=list(bm_f.edges), offset=0.006, segments=2, affect='EDGES')
    m_f = bpy.data.meshes.new("RadioFront")
    bm_f.to_mesh(m_f); bm_f.free()
    front = bpy.data.objects.new("RadioFront", m_f)
    front.location = Vector((0, 0.068, 0.115))
    front.data.materials.append(m_cream)
    bpy.context.collection.objects.link(front)

    # Pulsing speaker cone (animated in Three.js when playing!)
    cone = lathe_mesh(
        "RadioSpeakerCone",
        [(0.064, 0.0), (0.062, 0.010), (0.016, 0.004), (0.0, 0.012)],
        segments=28,
        material=m_grille,
        close_caps=True,
    )
    cone.location = Vector((-0.055, 0.075, 0.115))
    cone.rotation_euler = Euler((-math.pi / 2, 0, 0), 'XYZ')

    # Brass speaker trim ring
    bm_r = bmesh.new()
    bmesh.ops.create_circle(bm_r, cap_ends=False, radius=0.068, segments=28)
    m_r = bpy.data.meshes.new("RadioRingMesh")
    bm_r.to_mesh(m_r); bm_r.free()

    # Glowing amber tuning dial window (emissive toggles on/off with radio state!)
    bm_d = bmesh.new()
    bmesh.ops.create_cube(bm_d, size=1.0)
    bmesh.ops.scale(bm_d, vec=(0.105, 0.012, 0.044), verts=bm_d.verts)
    m_d = bpy.data.meshes.new("RadioDialLED")
    bm_d.to_mesh(m_d); bm_d.free()
    dial = bpy.data.objects.new("RadioDialLED", m_d)
    dial.location = Vector((0.078, 0.076, 0.155))
    dial.data.materials.append(m_dial)
    bpy.context.collection.objects.link(dial)

    # Twin brass tuning + volume knobs
    for idx, kz in enumerate((0.105, 0.062)):
        knob = lathe_mesh(
            f"RadioKnob_{idx}",
            [(0.016, 0.0), (0.017, 0.016), (0.013, 0.022), (0.0, 0.022)],
            segments=20,
            material=m_brass,
            close_caps=True,
        )
        knob.location = Vector((0.078, 0.076, kz))
        knob.rotation_euler = Euler((-math.pi / 2, 0, 0), 'XYZ')

    # Telescoping chrome antenna tilted slightly at back right
    ant = lathe_mesh(
        "RadioAntenna",
        [(0.005, 0.0), (0.003, 0.28), (0.006, 0.29), (0.0, 0.295)],
        segments=12,
        material=m_chrome,
        close_caps=True,
    )
    ant.location = Vector((0.135, -0.05, 0.21))
    ant.rotation_euler = Euler((0.08, 0.18, 0), 'XYZ')

    export_glb("radio_vintage.glb")


if __name__ == "__main__":
    build_mortar_and_pestle()
    build_charcoal_grill()
    build_steamer_set()
    build_dining_furniture()
    build_banana_tree()
    build_clay_jars()
    build_radio_vintage()
    print("ALL BLENDER ASSETS BUILT SUCCESSFULLY!")
