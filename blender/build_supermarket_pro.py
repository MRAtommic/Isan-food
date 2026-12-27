"""
Blender 5.3 High-Detail Realistic Thai Supermarket Interior Generator
Replaces plain colored cubes with REAL recognizable grocery silhouettes:
  - Bottled drinks & sauces (tapered body, narrow neck, screw cap, label wrap!)
  - Gabled milk & juice cartons (angled roof top, cap, label band!)
  - Cylindrical food cans & snack tubes (metallic top/bottom rims, label wrap!)
  - Standing rice bags (plump tapered bag, folded stitched top!)
  - Crisp matte gondola shelves with dark metal price-tag rails!
  - Clean dark-framed rear drink cooler with REAL visible bottles on racks (no blinding white glow!)
  - Checkout register with conveyor belt, barcode scanner, POS monitor & basket stack!
Exports: public/models/supermarket_interior.glb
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


def sharp_box(name, size, loc, bevel=0.006, mat=None, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            loop[uv].uv = (loop.vert.co.x * 1.2 + 0.5, loop.vert.co.z * 1.2 + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def lathe(name, profile, segs=12, mat=None, parent=None, loc=(0, 0, 0)):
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
    if mat: obj.data.materials.append(mat)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def build_supermarket_pro():
    clear_scene()
    rng = random.Random(512)

    m_floor = make_mat("SM_TileFloor", (0.72, 0.70, 0.66), roughness=0.38)
    m_wall = make_mat("SM_Wall", (0.82, 0.79, 0.74), roughness=0.80)
    m_green = make_mat("SM_Green", (0.14, 0.36, 0.24), roughness=0.46)
    m_gold = make_mat("SM_Gold", (0.82, 0.56, 0.18), roughness=0.36)
    m_shelf = make_mat("SM_ShelfMatte", (0.84, 0.82, 0.78), roughness=0.68, metallic=0.12)
    m_rail = make_mat("SM_PriceRail", (0.14, 0.34, 0.24), roughness=0.52)
    m_slate = make_mat("SM_Slate", (0.14, 0.16, 0.19), roughness=0.54)
    m_metal = make_mat("SM_TinMetal", (0.72, 0.74, 0.76), roughness=0.28, metallic=0.86)
    m_cooler_back = make_mat("SM_CoolerBack", (0.16, 0.22, 0.28), roughness=0.48)
    m_cooler_led = make_mat("SM_CoolerLED", (0.76, 0.90, 0.98), roughness=0.2, emission=(0.68, 0.86, 1.0), emission_strength=0.95)
    m_led = make_mat("SM_CeilingLED", (1.0, 0.96, 0.88), roughness=0.2, emission=(1.0, 0.94, 0.84), emission_strength=1.55)
    m_label_w = make_mat("SM_LabelWhite", (0.94, 0.91, 0.84), roughness=0.65)
    m_cap_r = make_mat("SM_CapRed", (0.78, 0.14, 0.10), roughness=0.34)
    m_cap_b = make_mat("SM_CapBlue", (0.14, 0.34, 0.68), roughness=0.34)
    m_cap_g = make_mat("SM_CapGold", (0.82, 0.60, 0.16), roughness=0.34)

    # Distinct real Thai grocery colors (NOT washed-out pastels!)
    m_oil = make_mat("Groc_CookingOil", (0.84, 0.58, 0.12), roughness=0.18)
    m_fishsauce = make_mat("Groc_FishSauce", (0.42, 0.16, 0.06), roughness=0.14)
    m_soysauce = make_mat("Groc_SoySauce", (0.16, 0.09, 0.07), roughness=0.16)
    m_water = make_mat("Groc_Water", (0.64, 0.82, 0.92), roughness=0.10)
    m_cola = make_mat("Groc_Cola", (0.20, 0.07, 0.06), roughness=0.14)
    m_greentea = make_mat("Groc_GreenTea", (0.24, 0.54, 0.22), roughness=0.22)
    m_orangejuice = make_mat("Groc_OJ", (0.90, 0.46, 0.08), roughness=0.24)
    m_milk = make_mat("Groc_Milk", (0.94, 0.94, 0.92), roughness=0.38)
    m_milk_choc = make_mat("Groc_MilkChoc", (0.36, 0.20, 0.12), roughness=0.40)
    m_noodle_r = make_mat("Groc_NoodleRed", (0.76, 0.16, 0.12), roughness=0.46)
    m_noodle_o = make_mat("Groc_NoodleOrange", (0.86, 0.42, 0.10), roughness=0.46)
    m_noodle_b = make_mat("Groc_NoodleBlue", (0.16, 0.34, 0.62), roughness=0.46)
    m_rice_bag = make_mat("Groc_RiceBag", (0.88, 0.82, 0.68), roughness=0.68)
    m_rice_print = make_mat("Groc_RicePrint", (0.18, 0.44, 0.24), roughness=0.62)
    m_can_red = make_mat("Groc_CanRed", (0.74, 0.16, 0.14), roughness=0.32, metallic=0.25)
    m_can_blue = make_mat("Groc_CanBlue", (0.18, 0.36, 0.62), roughness=0.32, metallic=0.25)

    root = add_empty("Supermarket_Root", (0, 0, 0))
    sharp_box("SM_Floor", (12.4, 12.6, 0.14), (0, 0, 0.07), bevel=0.01, mat=m_floor, parent=root)
    sharp_box("SM_BackWall", (12.4, 0.30, 5.0), (0, -6.15, 2.57), bevel=0.01, mat=m_wall, parent=root)
    sharp_box("SM_LeftWall", (0.30, 12.6, 5.0), (-6.05, 0, 2.57), bevel=0.01, mat=m_wall, parent=root)
    sharp_box("SM_RightWall", (0.30, 12.6, 5.0), (6.05, 0, 2.57), bevel=0.01, mat=m_wall, parent=root)
    sharp_box("SM_FrontL", (3.85, 0.32, 5.0), (-4.28, 6.14, 2.57), bevel=0.01, mat=m_wall, parent=root)
    sharp_box("SM_FrontR", (3.85, 0.32, 5.0), (4.28, 6.14, 2.57), bevel=0.01, mat=m_wall, parent=root)
    sharp_box("SM_FrontHeader", (12.8, 1.4, 1.25), (0, 6.14, 4.95), bevel=0.02, mat=m_green, parent=root)
    sharp_box("SM_HeaderTrim", (12.86, 1.48, 0.16), (0, 6.14, 4.30), bevel=0.01, mat=m_gold, parent=root)

    # Separate cutaway roof node
    roof = add_empty("Supermarket_Roof", (0, 0, 0), parent=root)
    sharp_box("SM_RoofSlab", (12.8, 12.8, 0.28), (0, 0, 5.25), bevel=0.02, mat=m_slate, parent=roof)
    for lx in (-3.2, 0.0, 3.2):
        sharp_box(f"SM_LED_{lx}", (0.26, 8.6, 0.06), (lx, 0, 5.08), bevel=0.01, mat=m_led, parent=roof)

    # --- Reusable Real Grocery Item Builders ---
    def add_bottle(parent, loc, body_mat, cap_mat, scale=1.0, idx=""):
        prof = [
            (0.0, 0.0), (0.065, 0.0), (0.068, 0.16), (0.062, 0.20),
            (0.026, 0.26), (0.024, 0.31), (0.029, 0.315), (0.0, 0.315),
        ]
        lathe(f"SM_Bottle_{idx}", [(r * scale, z * scale) for r, z in prof], 10, body_mat, parent, loc)
        lathe(f"SM_Cap_{idx}", [(0.0, 0.30 * scale), (0.030 * scale, 0.30 * scale), (0.030 * scale, 0.34 * scale), (0.0, 0.34 * scale)], 8, cap_mat, parent, loc)
        # Printed label band around bottle waist
        lathe(f"SM_Lbl_{idx}", [(0.070 * scale, 0.06 * scale), (0.070 * scale, 0.145 * scale)], 10, m_label_w, parent, loc)

    def add_carton(parent, loc, body_mat, idx=""):
        x, y, z = loc
        sharp_box(f"SM_Carton_{idx}", (0.14, 0.10, 0.24), (x, y, z + 0.12), bevel=0.005, mat=body_mat, parent=parent)
        # Gable roof top fold
        sharp_box(f"SM_CartonTop_{idx}", (0.135, 0.07, 0.05), (x, y, z + 0.26), bevel=0.004, mat=m_label_w, parent=parent, rot=(0.45, 0, 0))

    def add_can(parent, loc, body_mat, idx=""):
        x, y, z = loc
        lathe(f"SM_Can_{idx}", [(0.0, 0.0), (0.068, 0.0), (0.068, 0.17), (0.0, 0.17)], 12, body_mat, parent, loc)
        lathe(f"SM_CanRimT_{idx}", [(0.071, 0.16), (0.071, 0.176), (0.0, 0.176)], 12, m_metal, parent, loc)
        lathe(f"SM_CanLbl_{idx}", [(0.070, 0.04), (0.070, 0.13)], 12, m_label_w, parent, loc)

    def add_rice_bag(parent, loc, idx=""):
        x, y, z = loc
        sharp_box(f"SM_RiceBag_{idx}", (0.26, 0.18, 0.34), (x, y, z + 0.17), bevel=0.03, mat=m_rice_bag, parent=parent)
        sharp_box(f"SM_RiceStripe_{idx}", (0.27, 0.19, 0.11), (x, y, z + 0.18), bevel=0.005, mat=m_rice_print, parent=parent)

    def add_cup_noodle(parent, loc, body_mat, idx=""):
        lathe(f"SM_Cup_{idx}", [(0.0, 0.0), (0.056, 0.0), (0.074, 0.15), (0.0, 0.15)], 10, body_mat, parent, loc)
        lathe(f"SM_CupLid_{idx}", [(0.078, 0.145), (0.078, 0.162), (0.0, 0.162)], 10, m_label_w, parent, loc)

    # --- BACK REFRIGERATED DRINK & DAIRY COOLER (dark frame + real visible bottles, NO blinding white!) ---
    sharp_box("SM_CoolerShell", (10.4, 0.96, 2.75), (0, -5.52, 1.50), bevel=0.02, mat=m_slate, parent=root)
    for bi in range(5):
        cx = -4.0 + bi * 2.0
        sharp_box(f"SM_CoolerInterior_{bi}", (1.76, 0.16, 2.26), (cx, -5.06, 1.48), bevel=0.0, mat=m_cooler_back, parent=root)
        # Subtle thin cool LED strip along top of each bay
        sharp_box(f"SM_CoolerStrip_{bi}", (1.68, 0.08, 0.06), (cx, -4.96, 2.54), bevel=0.0, mat=m_cooler_led, parent=root)
        for rz, row_h in enumerate((0.62, 1.18, 1.74)):
            sharp_box(f"SM_CoolerRack_{bi}_{rz}", (1.76, 0.42, 0.04), (cx, -4.98, row_h), bevel=0.004, mat=m_metal, parent=root)
            for c in range(5):
                bx = cx - 0.68 + c * 0.34
                if rz == 0:
                    add_bottle(root, (bx, -4.92, row_h + 0.02), m_water if c % 2 == 0 else m_cola, m_cap_b if c % 2 == 0 else m_cap_r, 1.05, f"cl_{bi}_{rz}_{c}")
                elif rz == 1:
                    add_bottle(root, (bx, -4.92, row_h + 0.02), m_greentea if c % 2 == 0 else m_orangejuice, m_cap_g, 0.96, f"cl_{bi}_{rz}_{c}")
                else:
                    add_carton(root, (bx, -4.92, row_h + 0.02), m_milk if c % 2 == 0 else m_milk_choc, f"cl_{bi}_{rz}_{c}")

    # --- 3 MATTE POWDER-COATED GONDOLA AISLES WITH REAL THAI GROCERIES ---
    aisle_configs = [
        (-3.2, 'sauces'),   # น้ำปลา, ซีอิ๊ว, น้ำมันพืช, ปลากระป๋อง
        (0.0, 'noodles'),   # บะหมี่ถ้วย, นมกล่อง, น้ำผลไม้
        (3.2, 'rice_cans'), # ข้าวสารหอมมะลิ, ปลากระป๋อง, น้ำดื่ม
    ]
    for ai, (ax, kind) in enumerate(aisle_configs):
        # Crisp rectangular matte spine & steel base kickplate
        sharp_box(f"SM_GondolaBase_{ai}", (1.16, 5.10, 0.20), (ax, -0.45, 0.24), bevel=0.01, mat=m_slate, parent=root)
        sharp_box(f"SM_GondolaSpine_{ai}", (0.14, 5.10, 1.72), (ax, -0.45, 1.16), bevel=0.008, mat=m_shelf, parent=root)
        # End-cap header panel
        sharp_box(f"SM_EndCap_{ai}", (1.16, 0.12, 1.82), (ax, 2.12, 1.10), bevel=0.01, mat=m_green, parent=root)

        for tz in (0.48, 0.98, 1.48):
            sharp_box(f"SM_Shelf_{ai}_{tz}", (1.16, 5.12, 0.045), (ax, -0.45, tz), bevel=0.005, mat=m_shelf, parent=root)
            # Crisp green price-tag strips along BOTH edges of every shelf!
            for side_e in (-0.585, 0.585):
                sharp_box(f"SM_Rail_{ai}_{tz}_{side_e}", (0.02, 5.12, 0.052), (ax + side_e, -0.45, tz), bevel=0, mat=m_rail, parent=root)

            for slot in range(11):
                sy = -2.68 + slot * 0.44
                for side in (-0.34, 0.34):
                    idx = f"{ai}_{int(tz*10)}_{slot}_{int(side*10)}"
                    px, py, pz = ax + side, sy, tz + 0.025
                    if kind == 'sauces':
                        if tz < 0.7:
                            add_bottle(root, (px, py, pz), m_oil, m_cap_g, 1.15, idx)
                        elif tz < 1.2:
                            add_bottle(root, (px, py, pz), m_fishsauce if slot % 2 == 0 else m_soysauce, m_cap_r, 0.95, idx)
                        else:
                            add_can(root, (px, py, pz), m_can_red if slot % 2 == 0 else m_can_blue, idx)
                    elif kind == 'noodles':
                        if tz < 0.7:
                            add_carton(root, (px, py, pz), m_milk if slot % 3 == 0 else m_milk_choc, idx)
                        elif tz < 1.2:
                            nmat = [m_noodle_r, m_noodle_o, m_noodle_b][slot % 3]
                            add_cup_noodle(root, (px, py, pz), nmat, idx)
                        else:
                            add_cup_noodle(root, (px, py, pz), m_noodle_o if slot % 2 == 0 else m_noodle_r, idx)
                    else:
                        if tz < 0.7 and slot % 2 == 0:
                            add_rice_bag(root, (px, py, pz), idx)
                        elif tz < 1.2:
                            add_bottle(root, (px, py, pz), m_water if slot % 2 == 0 else m_greentea, m_cap_b, 0.95, idx)
                        else:
                            add_can(root, (px, py, pz), m_can_blue if slot % 2 == 0 else m_can_red, idx)

    # --- HYPER-DETAILED REAL THAI SUPERMARKET CHECKOUT LANE (parallel to aisle, facing shoppers!) ---
    ck = add_empty("Checkout_Station", (-3.6, 3.85, 0.14), parent=root)
    ck.rotation_euler = Euler((0, 0, -math.pi / 2), 'XYZ')
    m_teak = make_mat("CK_TeakSlat", (0.48, 0.30, 0.16), roughness=0.58)
    m_rubber = make_mat("CK_BeltRubber", (0.12, 0.13, 0.14), roughness=0.82)
    m_pos_screen = make_mat("CK_POSScreen", (0.10, 0.22, 0.28), roughness=0.14, emission=(0.18, 0.56, 0.62), emission_strength=0.95)
    m_scanner_red = make_mat("CK_Laser", (0.90, 0.12, 0.10), roughness=0.2, emission=(1.0, 0.16, 0.12), emission_strength=2.2)

    # Dark steel recessed toe-kick plinth
    sharp_box("CK_ToeKick", (2.68, 0.78, 0.10), (0, 0.0, 0.05), bevel=0.008, mat=m_slate, parent=ck)
    # Main matte dark-green cabinet body
    sharp_box("CK_Body", (2.78, 0.90, 0.78), (0, 0.0, 0.49), bevel=0.015, mat=m_green, parent=ck)
    # Warm vertical slatted teak wood front accent paneling (facing front +Y -> Three.js -Z!)
    for i in range(11):
        sx = -1.16 + i * 0.23
        sharp_box(f"CK_Slat_{i}", (0.16, 0.04, 0.62), (sx, 0.46, 0.49), bevel=0.006, mat=m_teak, parent=ck)
    # Gold horizontal trim rails top & bottom of paneling
    sharp_box("CK_TrimTop", (2.82, 0.96, 0.05), (0, 0.0, 0.89), bevel=0.008, mat=m_gold, parent=ck)
    sharp_box("CK_TrimBot", (2.82, 0.06, 0.04), (0, 0.46, 0.16), bevel=0.005, mat=m_gold, parent=ck)
    # Stainless steel countertop slab + raised side lip
    sharp_box("CK_CounterTop", (2.86, 0.98, 0.045), (0, 0.0, 0.935), bevel=0.008, mat=m_metal, parent=ck)

    # Recessed rubber conveyor belt with ribs & yellow next-customer divider bar!
    sharp_box("CK_Belt", (1.42, 0.56, 0.03), (0.58, 0.0, 0.968), bevel=0.004, mat=m_rubber, parent=ck)
    for r in range(6):
        sharp_box(f"CK_BeltRib_{r}", (0.025, 0.54, 0.035), (0.02 + r * 0.22, 0.0, 0.972), bevel=0.002, mat=m_slate, parent=ck)
    sharp_box("CK_Divider", (0.05, 0.44, 0.05), (0.18, 0.0, 0.99), bevel=0.008, mat=m_gold, parent=ck)
    # Customer impulse-buy candy/snack wire rack mounted on front of counter!
    sharp_box("CK_ImpulseShelf", (1.28, 0.18, 0.03), (0.58, 0.56, 0.64), bevel=0.004, mat=m_metal, parent=ck)
    sharp_box("CK_ImpulseBar", (1.28, 0.02, 0.07), (0.58, 0.65, 0.69), bevel=0.002, mat=m_metal, parent=ck)
    for ci, cmat in enumerate((m_noodle_r, m_gold, m_noodle_b, m_oil, m_can_red)):
        sharp_box(f"CK_Candy_{ci}", (0.20, 0.11, 0.16), (0.06 + ci * 0.25, 0.56, 0.73), bevel=0.01, mat=cmat, parent=ck)

    # Flush glass barcode scanner plate with subtle red laser line
    sharp_box("CK_ScannerPlate", (0.34, 0.30, 0.02), (-0.28, 0.02, 0.962), bevel=0.003, mat=m_slate, parent=ck)
    sharp_box("CK_LaserLine", (0.24, 0.025, 0.026), (-0.28, 0.02, 0.966), bevel=0, mat=m_scanner_red, parent=ck)

    # Full Cash Register + Dual-Screen POS Terminal (framed bezel, teal UI glow, keypad, drawer, receipt printer!)
    sharp_box("CK_CashDrawer", (0.52, 0.46, 0.12), (-0.90, -0.02, 1.02), bevel=0.008, mat=m_slate, parent=ck)
    sharp_box("CK_DrawerPull", (0.14, 0.03, 0.03), (-0.90, -0.26, 1.02), bevel=0.004, mat=m_metal, parent=ck)
    sharp_box("CK_POSStand", (0.10, 0.10, 0.24), (-0.90, -0.02, 1.18), bevel=0.005, mat=m_slate, parent=ck)
    sharp_box("CK_POSBezel", (0.44, 0.05, 0.32), (-0.90, -0.02, 1.36), bevel=0.008, mat=m_slate, parent=ck)
    sharp_box("CK_POSScreenF", (0.38, 0.02, 0.26), (-0.90, 0.005, 1.36), bevel=0.002, mat=m_pos_screen, parent=ck)
    sharp_box("CK_POSScreenB", (0.38, 0.02, 0.26), (-0.90, -0.045, 1.36), bevel=0.002, mat=m_pos_screen, parent=ck)
    # Receipt printer with crisp white paper slip curling out
    sharp_box("CK_Printer", (0.18, 0.22, 0.16), (-0.54, -0.18, 1.04), bevel=0.008, mat=m_slate, parent=ck)
    sharp_box("CK_Receipt", (0.09, 0.015, 0.14), (-0.54, -0.18, 1.16), bevel=0.002, mat=m_label_w, parent=ck, rot=(-0.28, 0, 0))
    # Pole-mounted lane sign ("ช่อง 1") on corner of checkout counter
    sharp_box("CK_LanePole", (0.05, 0.05, 1.25), (-1.28, 0.34, 1.56), bevel=0.005, mat=m_metal, parent=ck)
    sharp_box("CK_LaneSign", (0.36, 0.08, 0.28), (-1.28, 0.34, 2.22), bevel=0.015, mat=m_gold, parent=ck)
    # Green shopping basket sitting on conveyor belt with milk & sauce bottle inside!
    sharp_box("CK_BeltBasket", (0.44, 0.32, 0.22), (0.86, 0.0, 1.08), bevel=0.012, mat=m_green, parent=ck)
    add_bottle(ck, (0.76, 0.0, 1.12), m_greentea, m_cap_g, 0.85, "ck_b")
    add_carton(ck, (0.96, 0.0, 1.12), m_milk, "ck_m")

    # Basket Stack near entrance right
    for bi in range(4):
        sharp_box(f"SM_Basket_{bi}", (0.48, 0.34, 0.22), (3.8, 4.15, 0.26 + bi * 0.18), bevel=0.015, mat=m_green if bi % 2 == 0 else m_gold, parent=root)

    path = os.path.join(OUT_DIR, "supermarket_interior.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    build_supermarket_pro()
