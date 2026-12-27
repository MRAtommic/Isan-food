"""
Blender 5.3 Grand Thai Wet Market & Walk-In Supermarket Interior Generator
Exports:
  public/models/grand_market.glb         (Huge open-air market + 5 ultra-detailed stalls: Beef, Pork, Seafood, Veg, Meatballs!)
  public/models/supermarket_interior.glb (Walk-in supermarket shell + aisles + stocked shelves + coolers + checkout!)
Blender Z-up: X = width, Y = depth (front faces +Y -> Three.js -Z), Z = height UP.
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


def make_mat(name, color, roughness=0.55, metallic=0.0, emission=None, emission_strength=0.0):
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


def add_empty(name, loc=(0, 0, 0), parent=None):
    emp = bpy.data.objects.new(name, None)
    emp.location = Vector(loc)
    bpy.context.collection.objects.link(emp)
    if parent:
        emp.parent = parent
    return emp


def box(name, size, loc, bevel=0.015, mat=None, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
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


def tube(name, pts, radii, segs=8, mat=None, parent=None):
    bm = bmesh.new()
    rings = []
    for i, (pt, r) in enumerate(zip(pts, radii)):
        p = Vector(pt)
        if i == 0: t = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1: t = (p - Vector(pts[-2])).normalized()
        else: t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        side = t.cross(up).normalized()
        binorm = side.cross(t).normalized()
        rings.append([bm.verts.new(p + side * (r * math.cos(s / segs * math.tau)) + binorm * (r * math.sin(s / segs * math.tau))) for s in range(segs)])
    for ri in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[ri][s], rings[ri][ns], rings[ri + 1][ns], rings[ri + 1][s]))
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


def build_grand_market():
    """HUGE open-air Thai wet market pavilion (18.4m W x 15.6m D) with 5 ultra-detailed themed stalls!"""
    clear_scene()
    rng = random.Random(909)

    m_concrete = make_mat("MK_Concrete", (0.76, 0.72, 0.66), roughness=0.88)
    m_tile = make_mat("MK_StallTile", (0.90, 0.88, 0.84), roughness=0.32)
    m_steel = make_mat("MK_Steel", (0.72, 0.75, 0.78), roughness=0.28, metallic=0.86)
    m_dark_steel = make_mat("MK_DarkSteel", (0.18, 0.20, 0.23), roughness=0.46, metallic=0.72)
    m_wood = make_mat("MK_Wood", (0.48, 0.30, 0.16), roughness=0.68)
    m_roof = make_mat("MK_Roof", (0.42, 0.39, 0.36), roughness=0.55, metallic=0.58)
    m_bulb = make_mat("MK_Bulb", (1.0, 0.90, 0.68), roughness=0.2, emission=(1.0, 0.76, 0.36), emission_strength=4.5)
    m_red_lamp = make_mat("MK_ButcherLamp", (1.0, 0.38, 0.28), roughness=0.2, emission=(1.0, 0.30, 0.18), emission_strength=4.8)

    # Food realism materials!
    m_beef = make_mat("Food_Beef", (0.52, 0.09, 0.08), roughness=0.30)
    m_beef_fat = make_mat("Food_BeefFat", (0.92, 0.84, 0.72), roughness=0.42)
    m_pork = make_mat("Food_Pork", (0.88, 0.56, 0.54), roughness=0.34)
    m_pork_fat = make_mat("Food_PorkFat", (0.96, 0.90, 0.86), roughness=0.36)
    m_pork_skin = make_mat("Food_PorkSkin", (0.90, 0.74, 0.60), roughness=0.44)
    m_ice = make_mat("Food_Ice", (0.82, 0.93, 0.98), roughness=0.14)
    m_shrimp = make_mat("Food_Shrimp", (0.92, 0.38, 0.20), roughness=0.24)
    m_shrimp_raw = make_mat("Food_ShrimpRaw", (0.56, 0.60, 0.64), roughness=0.26)
    m_fish = make_mat("Food_Fish", (0.64, 0.70, 0.74), roughness=0.18, metallic=0.45)
    m_fish_fin = make_mat("Food_FishFin", (0.40, 0.46, 0.50), roughness=0.35)
    m_crab_blue = make_mat("Food_BlueCrab", (0.20, 0.42, 0.56), roughness=0.28)
    m_squid = make_mat("Food_Squid", (0.92, 0.86, 0.88), roughness=0.22)
    m_leaf_g = make_mat("Veg_Leaf", (0.18, 0.50, 0.16), roughness=0.48)
    m_cabbage = make_mat("Veg_Cabbage", (0.48, 0.74, 0.34), roughness=0.52)
    m_carrot = make_mat("Veg_Carrot", (0.90, 0.40, 0.10), roughness=0.46)
    m_tomato = make_mat("Veg_Tomato", (0.82, 0.14, 0.10), roughness=0.20)
    m_lime = make_mat("Veg_Lime", (0.34, 0.66, 0.16), roughness=0.36)
    m_chili = make_mat("Veg_Chili", (0.82, 0.08, 0.06), roughness=0.18)
    m_ball_pork = make_mat("Ball_Pork", (0.88, 0.72, 0.56), roughness=0.32)
    m_ball_beef = make_mat("Ball_Beef", (0.58, 0.42, 0.30), roughness=0.36)
    m_ball_fish = make_mat("Ball_Fish", (0.95, 0.90, 0.78), roughness=0.28)
    m_sausage = make_mat("Ball_Sausage", (0.76, 0.24, 0.18), roughness=0.30)
    m_skewer = make_mat("Ball_Skewer", (0.76, 0.60, 0.34), roughness=0.72)

    m_awn_red = make_mat("Awn_Red", (0.74, 0.19, 0.15), roughness=0.72)
    m_awn_pink = make_mat("Awn_Pink", (0.78, 0.34, 0.38), roughness=0.72)
    m_awn_blue = make_mat("Awn_Blue", (0.16, 0.36, 0.58), roughness=0.72)
    m_awn_green = make_mat("Awn_Green", (0.20, 0.48, 0.26), roughness=0.72)
    m_awn_amber = make_mat("Awn_Amber", (0.84, 0.56, 0.16), roughness=0.72)

    root = add_empty("GrandMarket_Root", (0, 0, 0))
    # Huge concrete floor slab (18.4m x 15.6m)
    box("GM_Slab", (18.4, 15.6, 0.14), (0, 0, 0.07), bevel=0.03, mat=m_concrete, parent=root)

    # Tall airy steel truss pavilion columns (NO walls so you can walk right through!)
    for cx in (-8.4, -2.8, 2.8, 8.4):
        for cy in (-6.8, 6.8):
            box(f"GM_Col_{cx}_{cy}", (0.24, 0.24, 5.4), (cx, cy, 2.75), bevel=0.02, mat=m_dark_steel, parent=root)

    # High pitched corrugated pavilion roof (kept high at Z=5.3..6.8m for clear walk-in view!)
    roof_grp = add_empty("GrandMarket_Roof", (0, 0, 0), parent=root)
    box("GM_RoofF", (19.6, 8.6, 0.12), (0, 3.85, 5.95), bevel=0.02, mat=m_roof, parent=roof_grp, rot=(-0.18, 0, 0))
    box("GM_RoofB", (19.6, 8.6, 0.12), (0, -3.85, 5.95), bevel=0.02, mat=m_roof, parent=roof_grp, rot=(0.18, 0, 0))
    box("GM_Ridge", (19.8, 0.34, 0.28), (0, 0.0, 6.68), bevel=0.03, mat=m_awn_red, parent=roof_grp)

    def make_stall_base(name, cx, cy, w, d, awn_mat, lamp_mat=m_bulb):
        g = add_empty(name, (cx, cy, 0.14), parent=root)
        # Tiled base counter + stainless top edge
        box(f"{name}_Base", (w, d, 0.86), (0, 0, 0.43), bevel=0.03, mat=m_tile, parent=g)
        box(f"{name}_Top", (w + 0.12, d + 0.12, 0.06), (0, 0, 0.89), bevel=0.015, mat=m_steel, parent=g)
        # Corner posts + sloped canopy awning + hanging rack bar
        for sx in (-w / 2 + 0.08, w / 2 - 0.08):
            box(f"{name}_PostF_{sx}", (0.07, 0.07, 2.25), (sx, d / 2 - 0.06, 2.02), bevel=0.01, mat=m_steel, parent=g)
            box(f"{name}_PostB_{sx}", (0.07, 0.07, 2.55), (sx, -d / 2 + 0.06, 2.18), bevel=0.01, mat=m_steel, parent=g)
        box(f"{name}_Rack", (w - 0.16, 0.05, 0.05), (0, d / 2 - 0.06, 2.55), bevel=0.01, mat=m_steel, parent=g)
        box(f"{name}_Awning", (w + 0.45, d + 1.0, 0.09), (0, 0.12, 3.22), bevel=0.02, mat=awn_mat, parent=g, rot=(-0.20, 0, 0))
        # Hanging bright market bulbs over stall
        for lx in (-w * 0.26, w * 0.26):
            box(f"{name}_Cord_{lx}", (0.015, 0.015, 0.52), (lx, 0.0, 2.75), bevel=0, mat=m_dark_steel, parent=g)
            sphere(f"{name}_Lamp_{lx}", 0.085, (1, 1.15, 1), (lx, 0.0, 2.46), mat=lamp_mat, parent=g, segs=10)
        return g

    # === 1. BEEF STALL (ร้านเนื้อ) — back-left ===
    beef = make_stall_base("Stall_Beef", -5.6, -2.9, 4.4, 1.35, m_awn_red, m_red_lamp)
    # Round tamarind butcher block on counter
    tube("Beef_Block", [(-1.3, 0.0, 0.92), (-1.3, 0.0, 1.12)], [0.34, 0.34], 18, m_wood, beef)
    # Detailed marble-red beef steaks, brisket slabs & chunks!
    for i in range(9):
        ox = -0.55 + (i % 5) * 0.54
        oy = -0.25 if i < 5 else 0.26
        slab = box(f"Beef_Cut_{i}", (0.42, 0.32, 0.11 + rng.uniform(0, 0.05)), (ox, oy, 0.99), bevel=0.035, mat=m_beef, parent=beef, rot=(0, 0, rng.uniform(-0.18, 0.18)))
        # Marbled pale fat rim strip
        box(f"Beef_Fat_{i}", (0.40, 0.07, 0.04), (ox, oy + 0.11, 1.03), bevel=0.01, mat=m_beef_fat, parent=beef)
    # Hanging beef brisket quarters from overhead steel rack!
    for hx in (-1.2, 0.0, 1.1):
        box(f"Beef_Hook_{hx}", (0.02, 0.02, 0.28), (hx, 0.55, 2.42), bevel=0, mat=m_steel, parent=beef)
        tube(f"Beef_Hang_{hx}", [(hx, 0.55, 2.28), (hx, 0.55, 1.88), (hx + 0.05, 0.55, 1.56)], [0.10, 0.18, 0.12], 10, m_beef, beef)
        box(f"Beef_HangFat_{hx}", (0.14, 0.14, 0.28), (hx + 0.04, 0.59, 1.88), bevel=0.04, mat=m_beef_fat, parent=beef)

    # === 2. PORK STALL (ร้านหมู) — back-center ===
    pork = make_stall_base("Stall_Pork", 0.0, -2.9, 4.4, 1.35, m_awn_pink, m_red_lamp)
    # Layered pork belly strips (หมูสามชั้น) showing pink meat + white fat + golden skin!
    for i in range(6):
        ox = -1.6 + i * 0.58
        oy = -0.18
        box(f"Pork_BellyMeat_{i}", (0.44, 0.34, 0.07), (ox, oy, 0.96), bevel=0.02, mat=m_pork, parent=pork)
        box(f"Pork_BellyFat_{i}", (0.44, 0.34, 0.04), (ox, oy, 1.015), bevel=0.015, mat=m_pork_fat, parent=pork)
        box(f"Pork_BellyMeat2_{i}", (0.44, 0.34, 0.045), (ox, oy, 1.058), bevel=0.015, mat=m_pork, parent=pork)
        box(f"Pork_BellySkin_{i}", (0.44, 0.34, 0.02), (ox, oy, 1.09), bevel=0.008, mat=m_pork_skin, parent=pork)
    # Front row: pork rib racks & rounded shoulder cuts
    for i in range(5):
        ox = -1.35 + i * 0.66
        sphere(f"Pork_Cut_{i}", 0.16, (1.35, 0.92, 0.62), (ox, 0.30, 0.99), mat=m_pork, parent=pork, segs=12)
        if i % 2 == 0:
            for r in range(3):
                box(f"Pork_Rib_{i}_{r}", (0.04, 0.24, 0.03), (ox - 0.08 + r * 0.08, 0.30, 1.07), bevel=0.008, mat=m_pork_fat, parent=pork)
    # Hanging pork ham cuts
    for hx in (-0.9, 0.7):
        tube(f"Pork_Hang_{hx}", [(hx, 0.55, 2.38), (hx, 0.55, 1.98), (hx, 0.55, 1.66)], [0.07, 0.19, 0.13], 12, m_pork, pork)

    # === 3. SEAFOOD STALL (ร้านอาหารทะเล) — back-right ===
    sea = make_stall_base("Stall_Seafood", 5.6, -2.9, 4.6, 1.45, m_awn_blue, m_bulb)
    # Gleaming crushed ICE BED tray!
    box("Sea_IceTray", (4.35, 1.24, 0.16), (0, 0, 0.96), bevel=0.03, mat=m_ice, parent=sea)
    # 1) REAL SCULPTED SHRIMP (กุ้งเป็นตัวๆ with curved segmented tail + tail fan!)
    for i in range(10):
        sx = -1.75 + (i % 5) * 0.22 + rng.uniform(-0.04, 0.04)
        sy = -0.22 + (i // 5) * 0.36 + rng.uniform(-0.05, 0.05)
        sh_mat = m_shrimp if i % 3 != 0 else m_shrimp_raw
        pts = [(sx - 0.11, sy, 1.07), (sx - 0.02, sy + 0.05, 1.09), (sx + 0.08, sy + 0.02, 1.07), (sx + 0.13, sy - 0.05, 1.06)]
        tube(f"Shrimp_{i}", pts, [0.040, 0.036, 0.024, 0.012], 8, sh_mat, sea)
        # Tail fan
        box(f"ShrimpTail_{i}", (0.06, 0.08, 0.014), (sx + 0.15, sy - 0.08, 1.06), bevel=0.004, mat=sh_mat, parent=sea, rot=(0, 0, -0.7))
    # 2) REAL WHOLE SILVER FISH (ปลาทั้งตัว with arched body & forked tail fin!)
    for i in range(6):
        fx = -0.25 + (i % 3) * 0.42
        fy = -0.24 + (i // 3) * 0.44
        sphere(f"FishBody_{i}", 0.14, (1.75, 0.62, 0.42), (fx, fy, 1.09), mat=m_fish, parent=sea, rot=(0, 0, 0.22), segs=12)
        # Tail fin
        box(f"FishTail_{i}", (0.14, 0.18, 0.02), (fx + 0.26, fy + 0.06, 1.09), bevel=0.005, mat=m_fish_fin, parent=sea, rot=(0, 0, 0.22))
        # Dorsal fin
        box(f"FishFin_{i}", (0.20, 0.02, 0.09), (fx, fy + 0.04, 1.15), bevel=0.004, mat=m_fish_fin, parent=sea, rot=(0.25, 0, 0.22))
    # 3) REAL BLUE SWIMMING CRABS (ปูม้า with carapace, pincer claws & legs!)
    for ci, (cx, cy) in enumerate([(1.28, -0.22), (1.78, -0.18), (1.42, 0.28), (1.84, 0.26)]):
        sphere(f"SeaCrab_{ci}", 0.11, (1.35, 0.92, 0.48), (cx, cy, 1.10), mat=m_crab_blue, parent=sea, segs=12)
        for sx in (-1, 1):
            tube(f"SeaCrabClaw_{ci}_{sx}", [(cx + sx * 0.12, cy - 0.05, 1.10), (cx + sx * 0.22, cy - 0.14, 1.12), (cx + sx * 0.18, cy - 0.22, 1.10)], [0.022, 0.036, 0.015], 7, m_crab_blue, sea)
    # 4) Squid tubes piled beside fish
    for sq in range(4):
        sx = 0.85 + (sq % 2) * 0.18
        sy = -0.16 + (sq // 2) * 0.34
        tube(f"Squid_{sq}", [(sx, sy - 0.14, 1.08), (sx, sy, 1.10), (sx, sy + 0.14, 1.08)], [0.045, 0.052, 0.014], 9, m_squid, sea)

    # === 4. VEGETABLE STALL (ร้านผักสด) — front-left ===
    veg = make_stall_base("Stall_Vegetables", -4.4, 2.8, 5.2, 1.55, m_awn_green, m_bulb)
    crates = [(-1.9, m_cabbage, 'cabbage'), (-1.1, m_leaf_g, 'leaf'), (-0.3, m_carrot, 'carrot'), (0.5, m_tomato, 'tomato'), (1.3, m_lime, 'lime'), (2.0, m_chili, 'chili')]
    for ci, (cx, cmat, kind) in enumerate(crates):
        box(f"VegCrate_{ci}", (0.70, 1.18, 0.22), (cx, 0.0, 0.99), bevel=0.02, mat=m_wood, parent=veg, rot=(-0.18, 0, 0))
        if kind == 'cabbage':
            for k in range(4):
                sphere(f"Cab_{k}", 0.14, (1, 1, 0.92), (cx + (k % 2 - 0.5) * 0.26, (k // 2 - 0.5) * 0.36, 1.14), mat=m_cabbage, parent=veg, segs=10)
        elif kind == 'leaf':
            for k in range(6):
                tube(f"LeafBundle_{k}", [(cx + (k % 2 - 0.5) * 0.24, -0.35 + (k // 2) * 0.32, 1.10), (cx + (k % 2 - 0.5) * 0.24, -0.05 + (k // 2) * 0.32, 1.17)], [0.075, 0.10], 8, m_leaf_g, veg)
        elif kind == 'carrot':
            for k in range(8):
                tube(f"Carrot_{k}", [(cx + rng.uniform(-0.2, 0.2), -0.3 + (k % 4) * 0.2, 1.11), (cx + rng.uniform(-0.2, 0.2), -0.05 + (k % 4) * 0.2, 1.14)], [0.045, 0.015], 7, m_carrot, veg)
        else:
            for k in range(10):
                sphere(f"VegBit_{ci}_{k}", 0.085 if kind != 'chili' else 0.052, (1.1, 1.0, 0.88), (cx + rng.uniform(-0.24, 0.24), rng.uniform(-0.38, 0.38), 1.12 + rng.uniform(0, 0.06)), mat=cmat, parent=veg, segs=8)

    # === 5. MEATBALL & SKEWER STALL (ร้านลูกชิ้น) — front-right ===
    mb = make_stall_base("Stall_Meatballs", 4.4, 2.8, 4.8, 1.45, m_awn_amber, m_bulb)
    # Stainless display trays holding ROWS of skewered Thai meatballs (ลูกชิ้นเสียบไม้!)
    for ti, (tx, bmat) in enumerate([(-1.5, m_ball_pork), (-0.5, m_ball_beef), (0.5, m_ball_fish), (1.5, m_sausage)]):
        box(f"MB_Tray_{ti}", (0.86, 0.96, 0.10), (tx, 0.0, 0.96), bevel=0.02, mat=m_steel, parent=mb)
        for s in range(5):
            sx = tx - 0.30 + s * 0.15
            # Bamboo skewer stick
            tube(f"MB_Stick_{ti}_{s}", [(sx, -0.38, 1.05), (sx, 0.38, 1.08)], [0.008, 0.008], 6, m_skewer, mb)
            # 4 authentic round meatballs or sausage pieces threaded on each stick!
            for bi in range(4):
                by = -0.22 + bi * 0.145
                sphere(f"MB_Ball_{ti}_{s}_{bi}", 0.056 if ti < 3 else 0.048, (1.0, 1.0 if ti < 3 else 1.45, 0.95), (sx, by, 1.085), mat=bmat, parent=mb, segs=9)

    path = os.path.join(OUT_DIR, "grand_market.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


def build_supermarket_interior():
    """Walk-in Thai Supermarket (12.4m W x 12.6m D x 5.2m H) with OPEN sliding doors, 3 stocked aisles, coolers & checkout!"""
    clear_scene()
    rng = random.Random(404)

    m_floor = make_mat("SM_TileFloor", (0.86, 0.84, 0.79), roughness=0.22)
    m_wall = make_mat("SM_Wall", (0.91, 0.89, 0.84), roughness=0.72)
    m_green = make_mat("SM_Green", (0.16, 0.42, 0.27), roughness=0.40)
    m_gold = make_mat("SM_Gold", (0.88, 0.62, 0.20), roughness=0.34)
    m_shelf = make_mat("SM_ShelfMetal", (0.78, 0.80, 0.82), roughness=0.36, metallic=0.68)
    m_slate = make_mat("SM_Slate", (0.16, 0.18, 0.22), roughness=0.52)
    m_cooler = make_mat("SM_CoolerGlow", (0.72, 0.90, 0.98), roughness=0.14, emission=(0.68, 0.88, 1.0), emission_strength=2.2)
    m_led = make_mat("SM_CeilingLED", (1.0, 0.97, 0.90), roughness=0.15, emission=(1.0, 0.96, 0.88), emission_strength=3.6)

    pack_mats = [
        make_mat("Pack_Red", (0.80, 0.20, 0.16), roughness=0.42),
        make_mat("Pack_Blue", (0.18, 0.38, 0.70), roughness=0.42),
        make_mat("Pack_Yellow", (0.92, 0.72, 0.18), roughness=0.42),
        make_mat("Pack_Green", (0.24, 0.56, 0.26), roughness=0.42),
        make_mat("Pack_Orange", (0.88, 0.44, 0.14), roughness=0.42),
        make_mat("Pack_Cream", (0.92, 0.86, 0.74), roughness=0.46),
    ]

    root = add_empty("Supermarket_Root", (0, 0, 0))
    # Glossy bright terrazzo floor
    box("SM_Floor", (12.4, 12.6, 0.14), (0, 0, 0.07), bevel=0.02, mat=m_floor, parent=root)

    # Back wall & left/right side walls (front has a WIDE 4.6m OPEN WALK-IN ENTRANCE!)
    box("SM_BackWall", (12.4, 0.30, 5.0), (0, -6.15, 2.57), bevel=0.02, mat=m_wall, parent=root)
    box("SM_LeftWall", (0.30, 12.6, 5.0), (-6.05, 0, 2.57), bevel=0.02, mat=m_wall, parent=root)
    box("SM_RightWall", (0.30, 12.6, 5.0), (6.05, 0, 2.57), bevel=0.02, mat=m_wall, parent=root)
    # Front framing piers leaving HUGE open doorway center X in [-2.3, +2.3]!
    box("SM_FrontL", (3.85, 0.32, 5.0), (-4.28, 6.14, 2.57), bevel=0.02, mat=m_wall, parent=root)
    box("SM_FrontR", (3.85, 0.32, 5.0), (4.28, 6.14, 2.57), bevel=0.02, mat=m_wall, parent=root)
    box("SM_FrontHeader", (12.8, 1.4, 1.25), (0, 6.14, 4.95), bevel=0.04, mat=m_green, parent=root)
    box("SM_HeaderTrim", (12.86, 1.48, 0.16), (0, 6.14, 4.30), bevel=0.02, mat=m_gold, parent=root)

    # Separate Roof node so Three.js can hide/fade roof smoothly when player walks INSIDE!
    roof = add_empty("Supermarket_Roof", (0, 0, 0), parent=root)
    box("SM_RoofSlab", (12.8, 12.8, 0.28), (0, 0, 5.25), bevel=0.04, mat=m_slate, parent=roof)
    for lx in (-3.2, 0.0, 3.2):
        box(f"SM_LED_{lx}", (0.34, 8.6, 0.08), (lx, 0, 5.08), bevel=0.01, mat=m_led, parent=roof)

    # Back Refrigerated Drink & Dairy Cooler Wall (glowing crisp cool blue-white!)
    box("SM_CoolerFrame", (10.4, 0.95, 2.85), (0, -5.45, 1.56), bevel=0.04, mat=m_slate, parent=root)
    for i in range(5):
        cx = -4.0 + i * 2.0
        box(f"SM_CoolerGlow_{i}", (1.76, 0.14, 2.32), (cx, -4.96, 1.58), bevel=0.02, mat=m_cooler, parent=root)
        # Rows of drink bottles/cartons visible inside cooler!
        for r in range(3):
            for c in range(4):
                box(f"SM_Drink_{i}_{r}_{c}", (0.28, 0.18, 0.42), (cx - 0.56 + c * 0.37, -5.06, 0.92 + r * 0.64), bevel=0.02, mat=pack_mats[(i + r + c) % len(pack_mats)], parent=root)

    # 3 Double-sided Gondola Product Aisles stacked with colorful Thai groceries!
    for ai, ax in enumerate((-3.2, 0.0, 3.2)):
        box(f"SM_AisleSpine_{ai}", (0.68, 5.2, 1.82), (ax, -0.45, 1.05), bevel=0.02, mat=m_shelf, parent=root)
        for tier_z in (0.58, 1.06, 1.54):
            box(f"SM_Shelf_{ai}_{tier_z}", (1.12, 5.24, 0.05), (ax, -0.45, tier_z), bevel=0.01, mat=m_shelf, parent=root)
            for slot in range(10):
                sy = -2.75 + slot * 0.52
                for side in (-0.34, 0.34):
                    box(
                        f"SM_Prod_{ai}_{tier_z}_{slot}_{side}",
                        (0.28, 0.34, 0.30 + rng.uniform(-0.04, 0.06)),
                        (ax + side, sy, tier_z + 0.18),
                        bevel=0.02,
                        mat=pack_mats[rng.randint(0, len(pack_mats) - 1)],
                        parent=root,
                    )

    # Checkout Counter Zone right inside front-left doorway!
    box("SM_Checkout", (2.6, 0.88, 0.96), (-3.6, 3.85, 0.62), bevel=0.03, mat=m_green, parent=root)
    box("SM_Belt", (1.6, 0.62, 0.08), (-3.3, 3.85, 1.12), bevel=0.01, mat=m_slate, parent=root)
    box("SM_POS", (0.36, 0.12, 0.34), (-4.4, 3.85, 1.32), bevel=0.02, mat=m_cooler, parent=root)

    # Shopping Basket Stack near entrance right
    for bi in range(4):
        box(f"SM_Basket_{bi}", (0.48, 0.34, 0.24), (3.8, 4.15, 0.28 + bi * 0.18), bevel=0.02, mat=m_green if bi % 2 == 0 else m_gold, parent=root)

    path = os.path.join(OUT_DIR, "supermarket_interior.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    build_grand_market()
    build_supermarket_interior()
    print("ALL INTERIORS BUILT SUCCESSFULLY!")
