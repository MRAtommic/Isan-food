"""
Blender 5.3 Hyper-Detailed Walk-In Electronics & Kitchenware Store ("ไทยโฮม & เทค")
Exports: public/models/electronics_interior.glb
Wide open 3.4m front entrance, translucent glass display windows (NO blinding white glow!),
Smart TVs, soundbars, tower speakers, laptop/monitor desk, rice cookers, blenders, microwaves,
stainless pots, frying pans, clay/stone mortars, wooden display islands, and checkout counter!
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "public", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.45, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission and emission_strength > 0:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        if alpha < 1.0:
            mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else 'HASHED'
            bsdf.inputs["Alpha"].default_value = alpha
    return mat


def add_empty(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0)):
    emp = bpy.data.objects.new(name, None)
    emp.location = Vector(loc)
    emp.rotation_euler = Euler(rot, 'XYZ')
    bpy.context.collection.objects.link(emp)
    if parent:
        emp.parent = parent
    return emp


def box(name, size, loc, bevel=0.008, mat=None, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    for p in mesh.polygons: p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def lathe(name, profile, segs=18, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(i / segs * math.tau), r * math.sin(i / segs * math.tau), z)) for i in range(segs)])
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[0], r1[ni], r1[i]))
        elif len(r1) == 1 and len(r0) > 1:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[0]))
        else:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    for p in mesh.polygons: p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def build_electronics_interior():
    clear_scene()

    m_floor = make_mat("EL_FloorTile", (0.28, 0.27, 0.26), roughness=0.36)
    m_wall = make_mat("EL_WallWarm", (0.85, 0.81, 0.74), roughness=0.78)
    m_slate = make_mat("EL_Slate", (0.14, 0.16, 0.19), roughness=0.48, metallic=0.25)
    m_teak = make_mat("EL_Teak", (0.46, 0.28, 0.15), roughness=0.58)
    m_steel = make_mat("EL_Steel", (0.76, 0.78, 0.81), roughness=0.24, metallic=0.88)
    m_copper = make_mat("EL_Copper", (0.78, 0.44, 0.20), roughness=0.28, metallic=0.84)
    m_clay = make_mat("EL_Clay", (0.58, 0.26, 0.15), roughness=0.68)
    m_stone = make_mat("EL_Stone", (0.36, 0.37, 0.38), roughness=0.48)
    m_amber = make_mat("EL_Amber", (0.84, 0.56, 0.18), roughness=0.36)
    m_glass_clear = make_mat("EL_ClearGlass", (0.58, 0.76, 0.86), roughness=0.06, metallic=0.1, alpha=0.22)
    m_tv_ocean = make_mat("EL_TVOcean", (0.12, 0.38, 0.56), roughness=0.12, emission=(0.16, 0.46, 0.72), emission_strength=1.15)
    m_tv_sunset = make_mat("EL_TVSunset", (0.56, 0.28, 0.14), roughness=0.12, emission=(0.76, 0.36, 0.16), emission_strength=1.15)
    m_white_app = make_mat("EL_WhiteAppliance", (0.92, 0.90, 0.86), roughness=0.32)
    m_red_app = make_mat("EL_RedAppliance", (0.74, 0.18, 0.14), roughness=0.30)
    m_nonstick = make_mat("EL_Nonstick", (0.10, 0.10, 0.11), roughness=0.38, metallic=0.4)
    m_led_warm = make_mat("EL_LEDWarm", (1.0, 0.90, 0.70), roughness=0.2, emission=(1.0, 0.86, 0.62), emission_strength=2.2)

    root = add_empty("Electronics_Root", (0, 0, 0))
    # 9.6m W x 11.4m D dark charcoal porcelain showroom floor
    box("EL_Floor", (9.6, 11.4, 0.14), (0, 0, 0.07), bevel=0.01, mat=m_floor, parent=root)

    # Perimeter walls (WIDE open doorway at front +Y: X in [-1.75, +1.75]!)
    box("EL_BackWall", (9.6, 0.28, 3.6), (0, -5.56, 1.87), bevel=0.01, mat=m_wall, parent=root)
    box("EL_LeftWall", (0.28, 11.4, 3.6), (-4.66, 0, 1.87), bevel=0.01, mat=m_wall, parent=root)
    box("EL_RightWall", (0.28, 11.4, 3.6), (4.66, 0, 1.87), bevel=0.01, mat=m_wall, parent=root)
    # Front framing piers + translucent storefront windows (lets you see right inside!)
    box("EL_FrontBaseL", (3.0, 0.28, 0.55), (-3.3, 5.56, 0.41), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontBaseR", (3.0, 0.28, 0.55), (3.3, 5.56, 0.41), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontTopL", (3.0, 0.28, 0.72), (-3.3, 5.56, 3.30), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontTopR", (3.0, 0.28, 0.72), (3.3, 5.56, 3.30), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontPillarsL", (0.22, 0.30, 3.6), (-4.66, 5.56, 1.87), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontPillarsC1", (0.18, 0.30, 3.6), (-1.82, 5.56, 1.87), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontPillarsC2", (0.18, 0.30, 3.6), (1.82, 5.56, 1.87), bevel=0.01, mat=m_slate, parent=root)
    box("EL_FrontPillarsR", (0.22, 0.30, 3.6), (4.66, 5.56, 1.87), bevel=0.01, mat=m_slate, parent=root)
    box("EL_DoorHeader", (3.8, 0.32, 0.78), (0, 5.56, 3.28), bevel=0.01, mat=m_slate, parent=root)
    box("EL_WinL", (2.68, 0.04, 2.25), (-3.24, 5.56, 1.80), bevel=0, mat=m_glass_clear, parent=root)
    box("EL_WinR", (2.68, 0.04, 2.25), (3.24, 5.56, 1.80), bevel=0, mat=m_glass_clear, parent=root)
    # Awning overhang above entrance
    box("EL_Awning", (9.8, 1.35, 0.18), (0, 6.24, 3.20), bevel=0.02, mat=m_amber, parent=root)

    # Separate 2nd-story & ceiling cutaway node (hides cleanly when player walks inside!)
    upper = add_empty("Electronics_UpperCutaway", (0, 0, 0), parent=root)
    box("EL_2ndStoryBox", (9.6, 11.4, 3.2), (0, 0, 5.25), bevel=0.03, mat=m_slate, parent=upper)
    for lx in range(-40, 41, 6):
        box(f"EL_Louver_{lx}", (0.14, 0.20, 2.45), (lx * 0.1, 5.66, 5.30), bevel=0.01, mat=m_teak, parent=upper)
    box("EL_Balcony", (9.7, 1.15, 0.20), (0, 6.18, 3.70), bevel=0.02, mat=m_slate, parent=upper)
    box("EL_BalconyGlass", (9.4, 0.05, 0.85), (0, 6.68, 4.20), bevel=0, mat=m_glass_clear, parent=upper)

    # === 1. LEFT WALL: SMART TV & HI-FI AUDIO WALL ===
    box("EL_TVFeatureWall", (0.16, 7.6, 2.8), (-4.42, -0.5, 1.54), bevel=0.01, mat=m_teak, parent=root)
    box("EL_MediaCredenza", (0.68, 7.6, 0.62), (-4.14, -0.5, 0.45), bevel=0.02, mat=m_slate, parent=root)
    for ti, (ty, tz, tw, th, scr) in enumerate([
        (-2.6, 1.98, 1.85, 1.05, m_tv_ocean),
        (0.0, 2.02, 2.10, 1.18, m_tv_sunset),
        (2.4, 1.98, 1.75, 1.00, m_tv_ocean),
    ]):
        box(f"EL_TVBezel_{ti}", (0.06, tw, th), (-4.30, ty, tz), bevel=0.01, mat=m_slate, parent=root)
        box(f"EL_TVScr_{ti}", (0.02, tw - 0.08, th - 0.08), (-4.26, ty, tz), bevel=0, mat=scr, parent=root)
        # Sleek soundbar underneath each TV
        box(f"EL_Soundbar_{ti}", (0.12, tw * 0.72, 0.11), (-4.12, ty, 0.84), bevel=0.015, mat=m_slate, parent=root)
    # Hi-Fi tower speakers with copper woofer cones!
    for sy in (-3.9, 3.6):
        box(f"EL_TowerSpk_{sy}", (0.36, 0.36, 1.32), (-4.12, sy, 0.80), bevel=0.02, mat=m_slate, parent=root)
        for wz in (0.58, 0.92, 1.24):
            lathe(f"EL_Woofer_{sy}_{wz}", [(0.0, 0.0), (0.11, 0.0), (0.09, 0.03), (0.0, 0.015)], 14, m_copper, root, (-3.93, sy, wz), (0, math.pi / 2, 0))

    # === 2. RIGHT WALL: KITCHEN APPLIANCE SHELVES (Rice Cookers, Blenders, Microwaves!) ===
    box("EL_AppUnit", (0.76, 7.8, 2.40), (4.12, -0.5, 1.34), bevel=0.02, mat=m_slate, parent=root)
    for sz in (0.85, 1.50, 2.15):
        box(f"EL_AppShelf_{sz}", (0.74, 7.6, 0.05), (4.06, -0.5, sz), bevel=0.005, mat=m_teak, parent=root)
    # Row 1 (0.88m): Microwaves with dark glass doors & digital panels
    for mi in range(5):
        my = -3.4 + mi * 1.55
        box(f"EL_MicroBody_{mi}", (0.44, 0.68, 0.40), (4.04, my, 1.08), bevel=0.015, mat=m_steel if mi % 2 == 0 else m_slate, parent=root)
        box(f"EL_MicroDoor_{mi}", (0.03, 0.44, 0.28), (3.81, my + 0.07, 1.08), bevel=0.005, mat=m_nonstick, parent=root)
        box(f"EL_MicroLED_{mi}", (0.03, 0.12, 0.08), (3.81, my - 0.22, 1.16), bevel=0, mat=m_tv_ocean, parent=root)
    # Row 2 (1.53m): Electric Rice Cookers (หม้อหุงข้าว!)
    for ri in range(6):
        ry = -3.6 + ri * 1.35
        rmat = m_white_app if ri % 2 == 0 else m_red_app
        lathe(f"EL_RiceCooker_{ri}", [(0.0, 0.0), (0.16, 0.0), (0.18, 0.08), (0.18, 0.24), (0.14, 0.28), (0.0, 0.29)], 16, rmat, root, (4.02, ry, 1.53))
        box(f"EL_RCBtn_{ri}", (0.05, 0.08, 0.05), (3.84, ry, 1.63), bevel=0.008, mat=m_steel, parent=root)
    # Row 3 (2.18m): Blenders (เครื่องปั่น!) with motor base & clear pitcher
    for bi in range(6):
        by = -3.6 + bi * 1.35
        lathe(f"EL_BlendBase_{bi}", [(0.0, 0.0), (0.11, 0.0), (0.095, 0.14), (0.0, 0.14)], 12, m_slate if bi % 2 == 0 else m_red_app, root, (4.02, by, 2.18))
        lathe(f"EL_BlendJar_{bi}", [(0.0, 0.14), (0.085, 0.15), (0.105, 0.36), (0.0, 0.36)], 12, m_glass_clear, root, (4.02, by, 2.18))
        lathe(f"EL_BlendLid_{bi}", [(0.11, 0.35), (0.11, 0.38), (0.0, 0.38)], 12, m_slate, root, (4.02, by, 2.18))

    # === 3. CENTER ISLAND: COOKWARE, POTS, WOKS & MORTARS (เครื่องครัว!) ===
    box("EL_IslandBase", (2.4, 5.2, 0.86), (-0.2, -0.8, 0.57), bevel=0.02, mat=m_teak, parent=root)
    box("EL_IslandTop", (2.56, 5.36, 0.06), (-0.2, -0.8, 1.02), bevel=0.015, mat=m_steel, parent=root)
    # Stainless Steel Stockpots (หม้อต้ม) with lids & handles!
    for pi in range(4):
        py = -2.8 + pi * 0.95
        lathe(f"EL_Pot_{pi}", [(0.0, 0.0), (0.18, 0.0), (0.19, 0.24), (0.20, 0.25), (0.16, 0.28), (0.0, 0.30)], 18, m_steel, root, (-0.75, py, 1.05))
        lathe(f"EL_PotKnob_{pi}", [(0.0, 0.30), (0.035, 0.30), (0.035, 0.33), (0.0, 0.33)], 10, m_slate, root, (-0.75, py, 1.05))
    # Non-stick Woks & Frying Pans with long handles!
    for wi in range(4):
        wy = -2.8 + wi * 0.95
        lathe(f"EL_Wok_{wi}", [(0.0, 0.0), (0.11, 0.01), (0.22, 0.09), (0.23, 0.10), (0.20, 0.095), (0.10, 0.02), (0.0, 0.015)], 18, m_nonstick, root, (0.35, wy, 1.05))
        box(f"EL_WokHandle_{wi}", (0.28, 0.04, 0.03), (0.66, wy, 1.15), bevel=0.008, mat=m_teak, parent=root, rot=(0, -0.22, 0))
    # Display Ang Sila Stone & Terracotta Mortars on front end of island!
    for mi, (mx, mmat) in enumerate([(-0.65, m_stone), (0.25, m_clay)]):
        lathe(f"EL_MortarDisp_{mi}", [(0.0, 0.0), (0.12, 0.0), (0.16, 0.16), (0.19, 0.26), (0.16, 0.27), (0.10, 0.14), (0.0, 0.06)], 20, mmat, root, (mx, 1.28, 1.05))

    # === 4. SERVICE / CASHIER COUNTER AT BACK-RIGHT ===
    box("EL_Desk", (2.6, 0.88, 0.96), (1.8, -4.1, 0.62), bevel=0.02, mat=m_slate, parent=root)
    box("EL_DeskTop", (2.68, 0.96, 0.05), (1.8, -4.1, 1.12), bevel=0.01, mat=m_teak, parent=root)
    box("EL_Monitor", (0.48, 0.05, 0.32), (1.8, -3.9, 1.38), bevel=0.008, mat=m_tv_ocean, parent=root)

    path = os.path.join(OUT_DIR, "electronics_interior.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    build_electronics_interior()
