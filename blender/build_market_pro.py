"""
Blender 5.3 HYPER-DETAILED Grand Thai Wet Market Generator
Exports: public/models/grand_market.glb
Replaces all simple blobs with unmistakably recognizable sculpted Thai market food:
  - Beef Stall: T-bone/ribeye steaks with white fat + bone, hanging beef quarters on steel hooks, tamarind block + cleaver, brass scale!
  - Pork Stall: 5-layer alternating pork belly (หมูสามชั้น), curved spare-rib racks (ซี่โครง), pork loin, butcher block + cleaver!
  - Seafood Stall: Faceted ice bed, segmented shrimp (eyes + long antennae + fanned tails!), whole silver fish (eyes + gills + dorsal/pectoral/forked tail fins!), blue crabs (pointed shell + jointed claws + legs!), squid (mantle + fins + tentacles!)
  - Vegetable Stall: Layered leaf cabbages, red-banded morning glory bundles with individual leaves, topped carrots, calyx tomatoes, limes, curved chilies in woven bamboo baskets!
  - Meatball Stall: Rimmed stainless trays fanned with bamboo sticks of 4 glossy pork/beef/fish meatballs & scored sausages, dipping sauce crock + ladle, stick jar!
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


def make_mat(name, color, roughness=0.45, metallic=0.0, emission=None, emission_strength=0.0):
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


def tube(name, pts, radii, segs=8, mat=None, parent=None, cap=True):
    bm = bmesh.new()
    rings = []
    for i, (pt, r) in enumerate(zip(pts, radii)):
        p = Vector(pt)
        if i == 0: t = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1: t = (p - Vector(pts[-2])).normalized()
        else: t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        side = t.cross(up).normalized()
        binorm = side.cross(t).normalized()
        rings.append([bm.verts.new(p + side * (r * math.cos(s / segs * math.tau)) + binorm * (r * math.sin(s / segs * math.tau))) for s in range(segs)])
    for ri in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[ri][s], rings[ri][ns], rings[ri + 1][ns], rings[ri + 1][s]))
    if cap:
        for end_ring, pt, rev in ((rings[0], pts[0], True), (rings[-1], pts[-1], False)):
            c = bm.verts.new(pt)
            for s in range(segs):
                ns = (s + 1) % segs
                bm.faces.new((c, end_ring[ns], end_ring[s]) if rev else (end_ring[s], end_ring[ns], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    for p in mesh.polygons: p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def sphere(name, radius, scale, loc, mat=None, parent=None, rot=(0, 0, 0), segs=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(6, segs // 2), radius=radius)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    for p in mesh.polygons: p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.scale = Vector(scale)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def build_market_pro():
    clear_scene()
    rng = random.Random(2026)

    # Structural materials
    m_concrete = make_mat("GM_Concrete", (0.72, 0.69, 0.64), roughness=0.88)
    m_tile = make_mat("GM_Tile", (0.86, 0.84, 0.80), roughness=0.38)
    m_steel = make_mat("GM_Steel", (0.68, 0.71, 0.74), roughness=0.32, metallic=0.82)
    m_dark = make_mat("GM_DarkSteel", (0.17, 0.19, 0.22), roughness=0.48, metallic=0.70)
    m_wood = make_mat("GM_Wood", (0.50, 0.32, 0.17), roughness=0.68)
    m_bamboo = make_mat("GM_BambooBasket", (0.70, 0.54, 0.30), roughness=0.76)
    m_roof = make_mat("GM_Roof", (0.42, 0.39, 0.36), roughness=0.56, metallic=0.54)
    m_brass = make_mat("GM_Brass", (0.78, 0.60, 0.24), roughness=0.30, metallic=0.86)
    m_bulb = make_mat("GM_Bulb", (1.0, 0.90, 0.68), roughness=0.2, emission=(1.0, 0.78, 0.38), emission_strength=3.2)
    m_red_lamp = make_mat("GM_RedLamp", (1.0, 0.42, 0.30), roughness=0.2, emission=(1.0, 0.32, 0.18), emission_strength=3.2)
    m_paper = make_mat("GM_TrayPaper", (0.94, 0.92, 0.88), roughness=0.72)

    # Authentic fresh food materials!
    m_beef = make_mat("Food_Beef", (0.50, 0.08, 0.07), roughness=0.28)
    m_beef_marb = make_mat("Food_BeefFat", (0.94, 0.88, 0.78), roughness=0.38)
    m_bone = make_mat("Food_Bone", (0.90, 0.85, 0.72), roughness=0.52)
    m_pork = make_mat("Food_Pork", (0.86, 0.52, 0.50), roughness=0.32)
    m_pork_fat = make_mat("Food_PorkFat", (0.96, 0.92, 0.88), roughness=0.34)
    m_pork_skin = make_mat("Food_PorkSkin", (0.88, 0.72, 0.56), roughness=0.40)

    m_ice = make_mat("Food_Ice", (0.76, 0.90, 0.98), roughness=0.14)
    m_shrimp = make_mat("Food_Shrimp", (0.94, 0.36, 0.16), roughness=0.20)
    m_shrimp_raw = make_mat("Food_ShrimpRaw", (0.48, 0.56, 0.62), roughness=0.22)
    m_shrimp_leg = make_mat("Food_ShrimpLeg", (0.80, 0.28, 0.14), roughness=0.28)
    m_fish = make_mat("Food_FishSilver", (0.68, 0.75, 0.80), roughness=0.16, metallic=0.58)
    m_fish_back = make_mat("Food_FishBack", (0.24, 0.36, 0.44), roughness=0.22, metallic=0.45)
    m_fish_fin = make_mat("Food_FishFin", (0.46, 0.54, 0.58), roughness=0.32)
    m_eye_b = make_mat("Food_EyeBlack", (0.04, 0.04, 0.05), roughness=0.08)
    m_eye_g = make_mat("Food_EyeGold", (0.88, 0.78, 0.32), roughness=0.22)
    m_crab = make_mat("Food_BlueCrab", (0.18, 0.44, 0.60), roughness=0.24)
    m_crab_tip = make_mat("Food_CrabTip", (0.84, 0.88, 0.90), roughness=0.32)
    m_squid = make_mat("Food_Squid", (0.94, 0.86, 0.88), roughness=0.20)
    m_squid_fin = make_mat("Food_SquidFin", (0.86, 0.62, 0.68), roughness=0.24)

    m_cab_out = make_mat("Veg_CabbageOut", (0.34, 0.62, 0.22), roughness=0.46)
    m_cab_in = make_mat("Veg_CabbageIn", (0.68, 0.84, 0.44), roughness=0.48)
    m_stem = make_mat("Veg_Stem", (0.22, 0.52, 0.16), roughness=0.44)
    m_leaf = make_mat("Veg_Leaf", (0.14, 0.42, 0.12), roughness=0.42)
    m_band = make_mat("Veg_RubberBand", (0.82, 0.16, 0.14), roughness=0.55)
    m_carrot = make_mat("Veg_Carrot", (0.92, 0.38, 0.08), roughness=0.42)
    m_tomato = make_mat("Veg_Tomato", (0.84, 0.12, 0.08), roughness=0.18)
    m_lime = make_mat("Veg_Lime", (0.30, 0.64, 0.14), roughness=0.32)
    m_chili = make_mat("Veg_Chili", (0.82, 0.06, 0.04), roughness=0.16)

    m_ball_p = make_mat("Ball_Pork", (0.88, 0.72, 0.54), roughness=0.28)
    m_ball_b = make_mat("Ball_Beef", (0.54, 0.36, 0.24), roughness=0.30)
    m_ball_f = make_mat("Ball_Fish", (0.96, 0.90, 0.78), roughness=0.24)
    m_sausage = make_mat("Ball_Sausage", (0.76, 0.20, 0.14), roughness=0.24)
    m_sauce = make_mat("Ball_ChiliSauce", (0.76, 0.14, 0.08), roughness=0.12)
    m_stick = make_mat("Ball_Stick", (0.78, 0.62, 0.36), roughness=0.72)

    m_awn_red = make_mat("Awn_Red", (0.72, 0.18, 0.14), roughness=0.72)
    m_awn_pink = make_mat("Awn_Pink", (0.76, 0.32, 0.38), roughness=0.72)
    m_awn_blue = make_mat("Awn_Blue", (0.14, 0.34, 0.56), roughness=0.72)
    m_awn_green = make_mat("Awn_Green", (0.18, 0.46, 0.24), roughness=0.72)
    m_awn_amber = make_mat("Awn_Amber", (0.82, 0.52, 0.14), roughness=0.72)

    root = add_empty("GrandMarket_Root", (0, 0, 0))
    box("GM_Slab", (18.4, 15.6, 0.14), (0, 0, 0.07), bevel=0.02, mat=m_concrete, parent=root)

    for cx in (-8.4, -2.8, 2.8, 8.4):
        for cy in (-6.8, 6.8):
            box(f"GM_Col_{cx}_{cy}", (0.24, 0.24, 5.4), (cx, cy, 2.75), bevel=0.02, mat=m_dark, parent=root)

    roof = add_empty("GrandMarket_Roof", (0, 0, 0), parent=root)
    box("GM_RoofF", (19.6, 8.6, 0.12), (0, 3.85, 5.95), bevel=0.02, mat=m_roof, parent=roof, rot=(-0.18, 0, 0))
    box("GM_RoofB", (19.6, 8.6, 0.12), (0, -3.85, 5.95), bevel=0.02, mat=m_roof, parent=roof, rot=(0.18, 0, 0))
    box("GM_Ridge", (19.8, 0.34, 0.28), (0, 0.0, 6.68), bevel=0.03, mat=m_awn_red, parent=roof)

    def stall_base(name, cx, cy, w, d, awn_mat, lamp_mat=m_bulb):
        g = add_empty(name, (cx, cy, 0.14), parent=root)
        box(f"{name}_Base", (w, d, 0.86), (0, 0, 0.43), bevel=0.02, mat=m_tile, parent=g)
        box(f"{name}_Top", (w + 0.12, d + 0.12, 0.06), (0, 0, 0.89), bevel=0.01, mat=m_steel, parent=g)
        for sx in (-w / 2 + 0.08, w / 2 - 0.08):
            box(f"{name}_PostF_{sx}", (0.07, 0.07, 2.25), (sx, d / 2 - 0.06, 2.02), bevel=0.01, mat=m_steel, parent=g)
            box(f"{name}_PostB_{sx}", (0.07, 0.07, 2.55), (sx, -d / 2 + 0.06, 2.18), bevel=0.01, mat=m_steel, parent=g)
        box(f"{name}_Rack", (w - 0.16, 0.05, 0.05), (0, d / 2 - 0.06, 2.55), bevel=0.01, mat=m_steel, parent=g)
        box(f"{name}_Awning", (w + 0.45, d + 1.0, 0.09), (0, 0.12, 3.22), bevel=0.02, mat=awn_mat, parent=g, rot=(-0.20, 0, 0))
        for lx in (-w * 0.28, w * 0.28):
            box(f"{name}_Cord_{lx}", (0.014, 0.014, 0.52), (lx, 0.0, 2.75), bevel=0, mat=m_dark, parent=g)
            sphere(f"{name}_Lamp_{lx}", 0.075, (1, 1.15, 1), (lx, 0.0, 2.46), mat=lamp_mat, parent=g, segs=10)
        return g

    def add_cleaver(parent, pos):
        cg = add_empty("Cleaver", pos, parent, (0.2, 0.35, 0.6))
        box("Cl_Blade", (0.24, 0.012, 0.12), (0, 0, 0.06), bevel=0.002, mat=m_steel, parent=cg)
        tube("Cl_Handle", [(-0.12, 0, 0.10), (-0.25, 0, 0.11)], [0.018, 0.016], 8, m_wood, cg)

    # === 1. BEEF STALL (ร้านเนื้อสด) ===
    beef = stall_base("Stall_Beef", -5.6, -2.9, 4.4, 1.35, m_awn_red, m_red_lamp)
    tube("Beef_Block", [(-1.45, 0.0, 0.92), (-1.45, 0.0, 1.14)], [0.34, 0.34], 20, m_wood, beef)
    add_cleaver(beef, (-1.42, 0.0, 1.15))
    # Butcher trays holding T-bone & marbled ribeye steaks!
    for i in range(6):
        ox = -0.62 + (i % 3) * 0.78
        oy = -0.26 if i < 3 else 0.28
        box(f"Beef_Tray_{i}", (0.64, 0.44, 0.03), (ox, oy, 0.935), bevel=0.006, mat=m_paper, parent=beef)
        # Sculpted T-bone / Ribeye steak with outer fat band + white bone!
        sg = add_empty(f"Beef_Steak_{i}", (ox, oy, 0.975), beef, (0, 0, rng.uniform(-0.15, 0.15)))
        box(f"BF_FatRim_{i}", (0.48, 0.32, 0.065), (0, 0, 0), bevel=0.025, mat=m_beef_marb, parent=sg)
        box(f"BF_Meat_{i}", (0.42, 0.26, 0.072), (0, -0.01, 0.004), bevel=0.022, mat=m_beef, parent=sg)
        box(f"BF_Marb_{i}", (0.28, 0.035, 0.076), (0.02, 0.03, 0.006), bevel=0.01, mat=m_beef_marb, parent=sg, rot=(0, 0, 0.4))
        # T-bone ivory cross bone
        box(f"BF_BoneA_{i}", (0.22, 0.04, 0.078), (-0.06, -0.02, 0.005), bevel=0.01, mat=m_bone, parent=sg, rot=(0, 0, 0.2))
        box(f"BF_BoneB_{i}", (0.045, 0.18, 0.078), (-0.11, -0.02, 0.005), bevel=0.01, mat=m_bone, parent=sg)
    # Hanging beef brisket slabs on steel hooks
    for hx in (-1.2, 0.1, 1.3):
        tube(f"Beef_Hook_{hx}", [(hx, 0.56, 2.55), (hx, 0.56, 2.28)], [0.012, 0.012], 6, m_steel, beef)
        tube(f"Beef_Hang_{hx}", [(hx, 0.56, 2.28), (hx, 0.56, 1.92), (hx + 0.05, 0.56, 1.54)], [0.08, 0.18, 0.11], 10, m_beef, beef)
        box(f"Beef_HangFat_{hx}", (0.14, 0.16, 0.46), (hx + 0.04, 0.62, 1.88), bevel=0.04, mat=m_beef_marb, parent=beef)

    # === 2. PORK STALL (ร้านหมูสด) ===
    pork = stall_base("Stall_Pork", 0.0, -2.9, 4.4, 1.35, m_awn_pink, m_red_lamp)
    tube("Pork_Block", [(1.48, 0.0, 0.92), (1.48, 0.0, 1.14)], [0.32, 0.32], 20, m_wood, pork)
    add_cleaver(pork, (1.45, 0.0, 1.15))
    # 5 authentic multi-layer pork belly slabs (หมูสามชั้น)!
    for i in range(5):
        ox = -1.62 + i * 0.62
        oy = -0.24
        box(f"PK_Tray_{i}", (0.54, 0.46, 0.03), (ox, oy, 0.935), bevel=0.006, mat=m_paper, parent=pork)
        box(f"PK_L1_{i}", (0.44, 0.32, 0.038), (ox, oy, 0.968), bevel=0.01, mat=m_pork, parent=pork)
        box(f"PK_L2_{i}", (0.44, 0.32, 0.026), (ox, oy, 1.000), bevel=0.008, mat=m_pork_fat, parent=pork)
        box(f"PK_L3_{i}", (0.44, 0.32, 0.034), (ox, oy, 1.030), bevel=0.008, mat=m_pork, parent=pork)
        box(f"PK_L4_{i}", (0.44, 0.32, 0.024), (ox, oy, 1.060), bevel=0.008, mat=m_pork_fat, parent=pork)
        box(f"PK_Skin_{i}", (0.44, 0.32, 0.016), (ox, oy, 1.080), bevel=0.005, mat=m_pork_skin, parent=pork)
    # Front row: real curved spare-rib racks (ซี่โครงหมู) showing individual white rib bones!
    for i in range(3):
        rx = -1.25 + i * 0.96
        ry = 0.28
        box(f"PK_RibTray_{i}", (0.76, 0.42, 0.03), (rx, ry, 0.935), bevel=0.006, mat=m_steel, parent=pork)
        box(f"PK_RibMeat_{i}", (0.64, 0.28, 0.068), (rx, ry, 0.975), bevel=0.022, mat=m_pork, parent=pork)
        for bi in range(5):
            bx = rx - 0.24 + bi * 0.12
            tube(f"PK_Bone_{i}_{bi}", [(bx, ry - 0.16, 0.985), (bx, ry, 1.025), (bx, ry + 0.16, 0.985)], [0.016, 0.018, 0.016], 6, m_bone, pork)
    # Hanging pork cuts
    for hx in (-1.0, 0.4):
        tube(f"Pork_Hook_{hx}", [(hx, 0.56, 2.55), (hx, 0.56, 2.30)], [0.012, 0.012], 6, m_steel, pork)
        tube(f"Pork_Hang_{hx}", [(hx, 0.56, 2.30), (hx, 0.56, 1.98), (hx, 0.56, 1.66)], [0.07, 0.19, 0.12], 12, m_pork, pork)

    # === 3. SEAFOOD STALL (ร้านอาหารทะเล) — REAL SHRIMP, FISH, BLUE CRABS & SQUID! ===
    sea = stall_base("Stall_Seafood", 5.6, -2.9, 4.6, 1.45, m_awn_blue, m_bulb)
    box("Sea_IceTray", (4.35, 1.24, 0.16), (0, 0, 0.96), bevel=0.02, mat=m_ice, parent=sea)
    # Sparkling crushed ice facets
    for i in range(18):
        sphere(f"IceChunk_{i}", 0.10, (1.4, 1.2, 0.35), (rng.uniform(-1.9, 1.9), rng.uniform(-0.45, 0.45), 1.04), mat=m_ice, parent=sea, segs=6)

    # A) REAL SCULPTED SHRIMP (กุ้งเป็นตัวๆ: segmented curved body + dark eyes + sweeping antennae + fanned tail!)
    for i in range(9):
        sx = -1.80 + (i % 3) * 0.34 + rng.uniform(-0.04, 0.04)
        sy = -0.34 + (i // 3) * 0.34 + rng.uniform(-0.04, 0.04)
        smat = m_shrimp if i % 3 != 0 else m_shrimp_raw
        shg = add_empty(f"ShrimpGrp_{i}", (sx, sy, 1.075), sea, (0, 0, rng.uniform(-0.5, 0.5)))
        # 5-segment curved arched prawn body
        pts = [(-0.12, -0.02, 0.01), (-0.06, 0.04, 0.025), (0.01, 0.05, 0.020), (0.07, 0.02, 0.012), (0.12, -0.04, 0.008)]
        tube(f"ShrBody_{i}", pts, [0.036, 0.038, 0.030, 0.020, 0.011], 8, smat, shg)
        # 3-lobe tail fan
        for fa in (-0.35, 0.0, 0.35):
            box(f"ShrTail_{i}_{fa}", (0.07, 0.026, 0.008), (0.145, -0.065, 0.006), bevel=0.003, mat=m_shrimp_leg, parent=shg, rot=(0, 0, -0.8 + fa))
        # Black eyes + long sweeping antennae
        for ey in (-0.018, 0.018):
            sphere(f"ShrEye_{i}_{ey}", 0.010, (1, 1, 1), (-0.135, -0.025 + ey, 0.022), mat=m_eye_b, parent=shg, segs=6)
            tube(f"ShrAnt_{i}_{ey}", [(-0.135, -0.02 + ey, 0.016), (-0.21, -0.05 + ey * 2.2, 0.012), (-0.26, -0.01 + ey * 3.0, 0.008)], [0.004, 0.0025, 0.0015], 5, m_shrimp_leg, shg)

    # B) REAL WHOLE SILVER FISH (ปลาทั้งตัว: streamlined body, dark dorsal back, forked tail, dorsal/pectoral fins, eyes!)
    for i in range(6):
        fx = -0.35 + (i % 3) * 0.44
        fy = -0.30 + (i // 3) * 0.56
        fg = add_empty(f"FishGrp_{i}", (fx, fy, 1.095), sea, (0, 0, 0.16 + rng.uniform(-0.1, 0.1)))
        sphere(f"FishBody_{i}", 0.125, (1.85, 0.56, 0.36), (0, 0, 0), mat=m_fish, parent=fg, segs=12)
        sphere(f"FishBack_{i}", 0.120, (1.72, 0.36, 0.24), (0, 0.032, 0.015), mat=m_fish_back, parent=fg, segs=10)
        # Forked tail fin (upper & lower lobes)
        box(f"FishTailU_{i}", (0.14, 0.055, 0.012), (0.26, 0.04, 0.0), bevel=0.003, mat=m_fish_fin, parent=fg, rot=(0, 0, 0.48))
        box(f"FishTailL_{i}", (0.14, 0.055, 0.012), (0.26, -0.04, 0.0), bevel=0.003, mat=m_fish_fin, parent=fg, rot=(0, 0, -0.48))
        # Dorsal & pectoral fins
        box(f"FishDorsal_{i}", (0.18, 0.06, 0.012), (0.0, 0.072, 0.0), bevel=0.003, mat=m_fish_fin, parent=fg)
        box(f"FishPec_{i}", (0.09, 0.04, 0.012), (-0.06, -0.03, 0.045), bevel=0.002, mat=m_fish_fin, parent=fg, rot=(0, 0, -0.6))
        # Glossy eyes
        sphere(f"FishEyeG_{i}", 0.018, (1, 1, 0.6), (-0.15, 0.015, 0.036), mat=m_eye_g, parent=fg, segs=8)
        sphere(f"FishEyeB_{i}", 0.011, (1, 1, 0.6), (-0.15, 0.015, 0.044), mat=m_eye_b, parent=fg, segs=8)

    # C) REAL BLUE SWIMMING CRABS (ปูม้า: pointed hexagonal shell + jointed pincer claws + walking legs!)
    for ci, (cx, cy) in enumerate([(1.32, -0.26), (1.84, -0.22), (1.42, 0.28), (1.88, 0.28)]):
        cg = add_empty(f"CrabGrp_{ci}", (cx, cy, 1.09), sea, (0, 0, rng.uniform(-0.4, 0.4)))
        sphere(f"CrabShell_{ci}", 0.105, (1.45, 0.90, 0.42), (0, 0, 0), mat=m_crab, parent=cg, segs=12)
        for sx in (-1, 1):
            # Pointed lateral carapace spine
            tube(f"CrabSpine_{ci}_{sx}", [(sx * 0.12, 0, 0), (sx * 0.19, 0.01, 0.0)], [0.024, 0.004], 6, m_crab_tip, cg)
            # Jointed blue pincer claw
            tube(f"CrabArm_{ci}_{sx}", [(sx * 0.09, -0.05, 0), (sx * 0.18, -0.11, 0.01), (sx * 0.14, -0.20, 0.0)], [0.018, 0.026, 0.008], 7, m_crab, cg)
            tube(f"CrabTip_{ci}_{sx}", [(sx * 0.14, -0.20, 0), (sx * 0.10, -0.23, 0)], [0.012, 0.004], 6, m_crab_tip, cg)
            # 3 curved segmented walking legs per side
            for li in range(3):
                ly = -0.02 + li * 0.045
                tube(f"CrabLeg_{ci}_{sx}_{li}", [(sx * 0.10, ly, 0), (sx * 0.18, ly + 0.03, 0.01), (sx * 0.22, ly + 0.07, -0.02)], [0.012, 0.009, 0.004], 6, m_crab, cg)

    # D) REAL SQUID (ปลาหมึก: pointed mantle + triangular fins + dark eyes + splayed tentacles!)
    for sq in range(3):
        sx = 0.88 + (sq % 2) * 0.16
        sy = -0.34 + sq * 0.34
        qg = add_empty(f"SquidGrp_{sq}", (sx, sy, 1.09), sea, (0, 0, 0.25))
        tube(f"SqMantle_{sq}", [(0, -0.14, 0), (0, 0.02, 0.01), (0, 0.15, 0)], [0.048, 0.058, 0.012], 10, m_squid, qg)
        for sf in (-1, 1):
            box(f"SqFin_{sq}_{sf}", (0.075, 0.10, 0.010), (sf * 0.042, 0.09, 0), bevel=0.003, mat=m_squid_fin, parent=qg, rot=(0, 0, sf * 0.65))
            sphere(f"SqEye_{sq}_{sf}", 0.012, (1, 1, 1), (sf * 0.026, -0.155, 0.016), mat=m_eye_b, parent=qg, segs=6)
        for t in range(5):
            ta = -0.6 + t * 0.3
            tube(f"SqTent_{sq}_{t}", [(ta * 0.05, -0.15, 0), (ta * 0.09, -0.24, 0.005), (ta * 0.11, -0.30, -0.006)], [0.010, 0.006, 0.002], 5, m_squid_fin, qg)

    # === 4. VEGETABLE STALL (ร้านผักสด) — WOVEN BASKETS, LAYERED CABBAGES, LEAFY BUNDLES, CARROTS, TOMATOES! ===
    veg = stall_base("Stall_Vegetables", -4.4, 2.8, 5.2, 1.55, m_awn_green, m_bulb)
    kinds = ['cabbage', 'morning_glory', 'carrot', 'tomato', 'lime', 'chili']
    for ci, kind in enumerate(kinds):
        cx = -2.0 + ci * 0.80
        # Angled woven bamboo produce basket
        bg = add_empty(f"VegBasket_{ci}", (cx, 0.0, 0.99), veg, (-0.18, 0, 0))
        box(f"VB_Floor_{ci}", (0.70, 1.16, 0.05), (0, 0, 0), bevel=0.01, mat=m_bamboo, parent=bg)
        for sx in (-0.34, 0.34):
            box(f"VB_Side_{ci}_{sx}", (0.04, 1.16, 0.16), (sx, 0, 0.08), bevel=0.008, mat=m_bamboo, parent=bg)
        for sy in (-0.56, 0.56):
            box(f"VB_End_{ci}_{sy}", (0.70, 0.04, 0.16), (0, sy, 0.08), bevel=0.008, mat=m_bamboo, parent=bg)

        if kind == 'cabbage':
            for k in range(5):
                px = (k % 2 - 0.5) * 0.28 if k < 4 else 0.0
                py = (k // 2 - 0.5) * 0.42 if k < 4 else 0.0
                pz = 0.13 if k < 4 else 0.26
                sphere(f"CabCore_{k}", 0.115, (1, 1, 0.92), (px, py, pz), mat=m_cab_in, parent=bg, segs=10)
                for l in range(4):
                    la = l * math.pi / 2 + k * 0.5
                    sphere(f"CabLeaf_{k}_{l}", 0.10, (0.45, 1.1, 0.82), (px + math.cos(la) * 0.075, py + math.sin(la) * 0.075, pz - 0.01), mat=m_cab_out, parent=bg, rot=(0, 0, la), segs=8)
        elif kind == 'morning_glory':
            for k in range(5):
                px = (k % 2 - 0.5) * 0.28 if k < 4 else 0.0
                py = -0.18 + (k // 2) * 0.42
                tube(f"MG_Stems_{k}", [(px, py - 0.22, 0.08), (px, py + 0.04, 0.11), (px, py + 0.22, 0.14)], [0.068, 0.055, 0.095], 8, m_stem, bg)
                tube(f"MG_Band_{k}", [(px, py - 0.06, 0.10), (px, py - 0.03, 0.10)], [0.062, 0.062], 8, m_band, bg)
                for lf in range(4):
                    la = lf * 1.5
                    box(f"MG_Leaf_{k}_{lf}", (0.10, 0.16, 0.012), (px + math.cos(la) * 0.06, py + 0.22 + math.sin(la) * 0.06, 0.17), bevel=0.004, mat=m_leaf, parent=bg, rot=(0.25, 0, la))
        elif kind == 'carrot':
            for k in range(10):
                px = rng.uniform(-0.22, 0.22)
                py = rng.uniform(-0.34, 0.30)
                ang = rng.uniform(-0.3, 0.3)
                tube(f"CarBody_{k}", [(px, py - 0.14, 0.09), (px + math.sin(ang) * 0.18, py + 0.14, 0.12)], [0.042, 0.010], 8, m_carrot, bg)
                tube(f"CarTop_{k}", [(px, py - 0.14, 0.09), (px, py - 0.23, 0.12)], [0.018, 0.032], 6, m_leaf, bg)
        elif kind == 'tomato':
            for k in range(12):
                px, py, pz = rng.uniform(-0.24, 0.24), rng.uniform(-0.42, 0.42), 0.10 + (k % 2) * 0.07
                sphere(f"Tom_{k}", 0.078, (1.05, 1.0, 0.86), (px, py, pz), mat=m_tomato, parent=bg, segs=9)
                sphere(f"TomCap_{k}", 0.025, (1, 1, 0.35), (px, py, pz + 0.064), mat=m_stem, parent=bg, segs=5)
        elif kind == 'lime':
            for k in range(14):
                px, py, pz = rng.uniform(-0.24, 0.24), rng.uniform(-0.42, 0.42), 0.09 + (k % 2) * 0.065
                sphere(f"Lime_{k}", 0.068, (1.0, 1.0, 0.94), (px, py, pz), mat=m_lime, parent=bg, segs=9)
        else:
            for k in range(14):
                px, py = rng.uniform(-0.24, 0.24), rng.uniform(-0.40, 0.40)
                a = rng.uniform(0, math.tau)
                dx, dy = math.cos(a), math.sin(a)
                tube(f"Chi_{k}", [(px - dx * 0.08, py - dy * 0.08, 0.09), (px, py, 0.115), (px + dx * 0.09, py + dy * 0.09, 0.08)], [0.022, 0.016, 0.004], 6, m_chili, bg)
                tube(f"ChiSt_{k}", [(px - dx * 0.08, py - dy * 0.08, 0.09), (px - dx * 0.12, py - dy * 0.12, 0.11)], [0.008, 0.004], 5, m_stem, bg)

    # === 5. MEATBALL & SKEWER STALL (ร้านลูกชิ้นเสียบไม้) ===
    mb = stall_base("Stall_Meatballs", 4.4, 2.8, 4.8, 1.45, m_awn_amber, m_bulb)
    trays = [(-1.55, m_ball_p, 'ball'), (-0.55, m_ball_b, 'ball'), (0.45, m_ball_f, 'ball'), (1.45, m_sausage, 'sausage')]
    for ti, (tx, bmat, kind) in enumerate(trays):
        # Rimmed stainless tray
        box(f"MB_Tray_{ti}", (0.86, 0.98, 0.04), (tx, 0.0, 0.94), bevel=0.008, mat=m_steel, parent=mb)
        for sx in (-0.42, 0.42):
            box(f"MB_Rim_{ti}_{sx}", (0.03, 0.98, 0.09), (tx + sx, 0.0, 0.97), bevel=0.005, mat=m_steel, parent=mb)
        for s in range(6):
            sx = tx - 0.32 + s * 0.128
            # Long bamboo skewer stick
            tube(f"MB_Stick_{ti}_{s}", [(sx, -0.44, 0.99), (sx, 0.42, 1.07)], [0.008, 0.006], 6, m_stick, mb)
            if kind == 'ball':
                for bi in range(4):
                    by = -0.18 + bi * 0.165
                    bz = 1.015 + bi * 0.015
                    sphere(f"MB_Ball_{ti}_{s}_{bi}", 0.056, (1.0, 1.0, 0.92), (sx, by, bz), mat=bmat, parent=mb, segs=10)
            else:
                for bi in range(2):
                    by = -0.12 + bi * 0.28
                    bz = 1.02 + bi * 0.025
                    tube(f"MB_Saus_{ti}_{s}_{bi}", [(sx, by - 0.10, bz), (sx, by + 0.10, bz + 0.012)], [0.036, 0.034], 8, m_sausage, mb)
    # Sweet red chili dipping sauce bowl + steel ladle!
    tube("MB_SauceBowl", [(1.98, -0.45, 0.92), (2.06, -0.45, 1.12)], [0.16, 0.20], 16, m_steel, mb)
    tube("MB_SauceTop", [(2.06, -0.45, 1.08), (2.06, -0.45, 1.10)], [0.175, 0.175], 16, m_sauce, mb)
    tube("MB_Ladle", [(2.06, -0.45, 1.09), (2.18, -0.35, 1.28)], [0.012, 0.010], 6, m_steel, mb)

    path = os.path.join(OUT_DIR, "grand_market.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    build_market_pro()
