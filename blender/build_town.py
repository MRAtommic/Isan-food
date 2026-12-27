"""
Blender 5.3 High-Detail Town Buildings & Vehicles Generator for Krua Isan 3D
Blender axis convention: X = left/right (length for vehicles), Y = depth/front-back, Z = UP (height).
Three.js glTF export (export_yup=True) maps Blender (X, Y, Z) -> Three.js (X, Z, -Y).
Exports:
  public/models/town_vehicles.glb  (Vehicle_Sedan, Vehicle_Pickup, Vehicle_Scooter — driving along +X)
  public/models/town_buildings.glb (Building_Supermarket, Building_Electronics, Building_Market — front faces +Y -> Three.js -Z!)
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


def bevel_box(name, size, loc, bevel=0.03, segs=2, mat=None, parent=None, rot=(0, 0, 0)):
    """size = (sx, sy, sz) in Blender Z-up space!"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv].uv = (co.x * 0.4 + 0.5, co.y * 0.4 + 0.5)
            elif ax >= ay:
                loop[uv].uv = (co.y * 0.4 + 0.5, co.z * 0.4 + 0.5)
            else:
                loop[uv].uv = (co.x * 0.4 + 0.5, co.z * 0.4 + 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def add_wheel(name, radius, width, loc, parent, m_tire, m_rim):
    """Wheel axle along Y (rolls forward along +X)."""
    bm = bmesh.new()
    rot_m = Matrix.Rotation(math.pi / 2, 4, 'X')
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=22, radius1=radius, radius2=radius, depth=width, matrix=rot_m)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    tire = bpy.data.objects.new(name, mesh)
    tire.location = Vector(loc)
    tire.data.materials.append(m_tire)
    tire.parent = parent
    bpy.context.collection.objects.link(tire)

    bm2 = bmesh.new()
    bmesh.ops.create_cone(bm2, cap_ends=True, cap_tris=False, segments=14, radius1=radius * 0.58, radius2=radius * 0.58, depth=width + 0.018, matrix=rot_m)
    m2 = bpy.data.meshes.new(f"{name}_Rim")
    bm2.to_mesh(m2)
    bm2.free()
    for p in m2.polygons:
        p.use_smooth = True
    rim = bpy.data.objects.new(f"{name}_Rim", m2)
    rim.data.materials.append(m_rim)
    rim.parent = tire
    bpy.context.collection.objects.link(rim)
    return tire


def build_vehicles():
    """Vehicles drive along +X; Y = width; Z = height UP."""
    clear_scene()
    m_sedan = make_mat("Car_Paint_Sedan", (0.82, 0.80, 0.76), roughness=0.20, metallic=0.55)
    m_pickup = make_mat("Car_Paint_Pickup", (0.18, 0.30, 0.42), roughness=0.22, metallic=0.58)
    m_scooter = make_mat("Scooter_Paint", (0.74, 0.20, 0.14), roughness=0.24, metallic=0.45)
    m_glass = make_mat("Car_Glass", (0.09, 0.13, 0.17), roughness=0.06, metallic=0.25)
    m_tire = make_mat("Tire_Rubber", (0.08, 0.08, 0.08), roughness=0.90)
    m_rim = make_mat("Wheel_Alloy", (0.76, 0.78, 0.80), roughness=0.24, metallic=0.88)
    m_bumper = make_mat("Trim_Dark", (0.12, 0.12, 0.13), roughness=0.58, metallic=0.2)
    m_head = make_mat("Headlight", (1.0, 0.96, 0.82), roughness=0.10, emission=(1.0, 0.92, 0.72), emission_strength=6.0)
    m_tail = make_mat("Taillight", (0.85, 0.08, 0.06), roughness=0.15, emission=(1.0, 0.14, 0.08), emission_strength=4.5)
    m_chrome = make_mat("Chrome", (0.84, 0.85, 0.88), roughness=0.15, metallic=0.95)
    m_seat = make_mat("Scooter_Seat", (0.15, 0.11, 0.09), roughness=0.72)

    # --- 1. Vehicle_Sedan (4.15m L x 1.72m W x 1.46m H) ---
    sedan = add_empty("Vehicle_Sedan", (0, 0, 0))
    bevel_box("Sedan_Chassis", (4.15, 1.72, 0.62), (0.0, 0.0, 0.62), bevel=0.10, segs=3, mat=m_sedan, parent=sedan)
    bevel_box("Sedan_Cabin", (2.15, 1.48, 0.56), (-0.18, 0.0, 1.18), bevel=0.14, segs=3, mat=m_sedan, parent=sedan)
    bevel_box("Sedan_GlassFront", (0.68, 1.38, 0.46), (0.76, 0.0, 1.14), bevel=0.03, segs=1, mat=m_glass, parent=sedan, rot=(0, -0.58, 0))
    bevel_box("Sedan_GlassBack", (0.66, 1.38, 0.46), (-1.12, 0.0, 1.14), bevel=0.03, segs=1, mat=m_glass, parent=sedan, rot=(0, 0.56, 0))
    bevel_box("Sedan_GlassSide", (1.68, 1.51, 0.40), (-0.18, 0.0, 1.18), bevel=0.03, segs=1, mat=m_glass, parent=sedan)
    bevel_box("Sedan_BumperF", (0.18, 1.68, 0.24), (2.06, 0.0, 0.42), bevel=0.04, mat=m_bumper, parent=sedan)
    bevel_box("Sedan_BumperR", (0.18, 1.68, 0.24), (-2.06, 0.0, 0.42), bevel=0.04, mat=m_bumper, parent=sedan)
    bevel_box("Sedan_Grille", (0.06, 0.86, 0.20), (2.07, 0.0, 0.62), bevel=0.02, mat=m_bumper, parent=sedan)
    for sy in (-0.92, 0.92):
        bevel_box(f"Sedan_Mirror_{sy}", (0.14, 0.18, 0.10), (0.62, sy, 0.98), bevel=0.025, mat=m_sedan, parent=sedan)
    for sy in (-0.62, 0.62):
        bevel_box(f"Sedan_HL_{sy}", (0.08, 0.34, 0.14), (2.05, sy, 0.68), bevel=0.02, mat=m_head, parent=sedan)
        bevel_box(f"Sedan_TL_{sy}", (0.08, 0.34, 0.13), (-2.05, sy, 0.72), bevel=0.02, mat=m_tail, parent=sedan)
    for wx, wname in ((1.30, "FL"), (1.30, "FR"), (-1.28, "RL"), (-1.28, "RR")):
        wy = -0.82 if wname.endswith("L") else 0.82
        add_wheel(f"Sedan_Wheel_{wname}", 0.34, 0.22, (wx, wy, 0.34), sedan, m_tire, m_rim)

    # --- 2. Vehicle_Pickup (4.68m L x 1.82m W x 1.70m H) ---
    truck = add_empty("Vehicle_Pickup", (0, 6.0, 0))
    bevel_box("Pickup_Chassis", (4.68, 1.82, 0.68), (0.0, 0.0, 0.70), bevel=0.09, segs=2, mat=m_pickup, parent=truck)
    bevel_box("Pickup_Cab", (1.68, 1.64, 0.72), (0.48, 0.0, 1.34), bevel=0.11, segs=2, mat=m_pickup, parent=truck)
    bevel_box("Pickup_BedFloor", (1.96, 1.56, 0.10), (-1.26, 0.0, 1.02), bevel=0.02, mat=m_bumper, parent=truck)
    bevel_box("Pickup_Windshield", (0.46, 1.50, 0.54), (1.28, 0.0, 1.32), bevel=0.02, mat=m_glass, parent=truck, rot=(0, -0.42, 0))
    bevel_box("Pickup_SideGlass", (1.24, 1.67, 0.46), (0.46, 0.0, 1.34), bevel=0.02, mat=m_glass, parent=truck)
    bevel_box("Pickup_Grille", (0.08, 1.02, 0.30), (2.34, 0.0, 0.72), bevel=0.02, mat=m_chrome, parent=truck)
    bevel_box("Pickup_BumperF", (0.20, 1.84, 0.26), (2.34, 0.0, 0.46), bevel=0.04, mat=m_bumper, parent=truck)
    for sy in (-0.68, 0.68):
        bevel_box(f"Pickup_HL_{sy}", (0.08, 0.34, 0.18), (2.34, sy, 0.78), bevel=0.02, mat=m_head, parent=truck)
        bevel_box(f"Pickup_TL_{sy}", (0.08, 0.18, 0.28), (-2.34, sy, 0.78), bevel=0.02, mat=m_tail, parent=truck)
    for sy in (-0.76, 0.76):
        bevel_box(f"Pickup_Rollbar_{sy}", (0.08, 0.08, 0.62), (-0.42, sy, 1.34), bevel=0.02, mat=m_chrome, parent=truck)
    bevel_box("Pickup_RollbarTop", (0.08, 1.56, 0.08), (-0.42, 0.0, 1.63), bevel=0.02, mat=m_chrome, parent=truck)
    for wx, wname in ((1.48, "FL"), (1.48, "FR"), (-1.45, "RL"), (-1.45, "RR")):
        wy = -0.88 if wname.endswith("L") else 0.88
        add_wheel(f"Pickup_Wheel_{wname}", 0.39, 0.26, (wx, wy, 0.39), truck, m_tire, m_rim)

    # --- 3. Vehicle_Scooter (1.82m L x 0.68m W x 1.12m H) ---
    scoot = add_empty("Vehicle_Scooter", (0, 12.0, 0))
    bevel_box("Scooter_Floor", (0.58, 0.36, 0.08), (0.05, 0.0, 0.32), bevel=0.02, mat=m_bumper, parent=scoot)
    bevel_box("Scooter_RearBody", (0.86, 0.38, 0.30), (-0.38, 0.0, 0.56), bevel=0.08, segs=2, mat=m_scooter, parent=scoot)
    bevel_box("Scooter_Seat", (0.68, 0.28, 0.14), (-0.28, 0.0, 0.78), bevel=0.06, segs=2, mat=m_seat, parent=scoot)
    bevel_box("Scooter_FrontApron", (0.26, 0.40, 0.64), (0.46, 0.0, 0.68), bevel=0.07, segs=2, mat=m_scooter, parent=scoot, rot=(0, -0.24, 0))
    bevel_box("Scooter_HandleCowling", (0.20, 0.32, 0.16), (0.38, 0.0, 1.06), bevel=0.04, mat=m_scooter, parent=scoot)
    bevel_box("Scooter_Handlebar", (0.05, 0.68, 0.05), (0.34, 0.0, 1.06), bevel=0.02, mat=m_chrome, parent=scoot)
    bevel_box("Scooter_Fork", (0.07, 0.20, 0.52), (0.56, 0.0, 0.44), bevel=0.02, mat=m_bumper, parent=scoot, rot=(0, -0.26, 0))
    bevel_box("Scooter_Exhaust", (0.54, 0.09, 0.09), (-0.42, 0.22, 0.30), bevel=0.03, mat=m_chrome, parent=scoot, rot=(0, -0.14, 0))
    bevel_box("Scooter_Headlight", (0.08, 0.20, 0.14), (0.58, 0.0, 0.80), bevel=0.02, mat=m_head, parent=scoot)
    bevel_box("Scooter_Taillight", (0.06, 0.18, 0.10), (-0.81, 0.0, 0.68), bevel=0.02, mat=m_tail, parent=scoot)
    add_wheel("Scooter_Wheel_F", 0.25, 0.09, (0.64, 0.0, 0.25), scoot, m_tire, m_rim)
    add_wheel("Scooter_Wheel_R", 0.25, 0.10, (-0.56, 0.0, 0.25), scoot, m_tire, m_rim)

    path = os.path.join(OUT_DIR, "town_vehicles.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


def build_buildings():
    """Front of each building faces +Y in Blender (-> -Z toward the road in Three.js!).
    size = (X width, Y depth, Z height)."""
    clear_scene()
    m_cream_wall = make_mat("Bldg_CreamWall", (0.87, 0.82, 0.74), roughness=0.82)
    m_slate = make_mat("Bldg_Slate", (0.16, 0.18, 0.22), roughness=0.58, metallic=0.25)
    m_green_brand = make_mat("Supermarket_Green", (0.17, 0.42, 0.28), roughness=0.44)
    m_amber_accent = make_mat("Brand_Amber", (0.86, 0.58, 0.19), roughness=0.38)
    m_terracotta = make_mat("Market_Terracotta", (0.72, 0.28, 0.18), roughness=0.68)
    m_indigo = make_mat("Market_Indigo", (0.18, 0.26, 0.42), roughness=0.72)
    m_sage = make_mat("Market_Sage", (0.34, 0.48, 0.36), roughness=0.72)
    m_teak = make_mat("Arch_Teak", (0.42, 0.26, 0.14), roughness=0.62)
    m_glass = make_mat("Store_Glass", (0.58, 0.74, 0.84), roughness=0.06, metallic=0.22, emission=(0.95, 0.86, 0.68), emission_strength=0.42)
    m_tv_glow = make_mat("TV_Screen", (0.18, 0.42, 0.68), roughness=0.08, emission=(0.35, 0.72, 1.0), emission_strength=2.6)
    m_warm_lit = make_mat("Interior_Warm", (0.98, 0.88, 0.70), roughness=0.70, emission=(1.0, 0.84, 0.58), emission_strength=1.45)
    m_metal = make_mat("Arch_Metal", (0.58, 0.60, 0.62), roughness=0.36, metallic=0.82)
    m_zinc = make_mat("Market_Roof", (0.44, 0.40, 0.38), roughness=0.58, metallic=0.55)
    m_produce_g = make_mat("Produce_Green", (0.30, 0.58, 0.22), roughness=0.65)
    m_produce_o = make_mat("Produce_Orange", (0.86, 0.44, 0.14), roughness=0.58)
    m_produce_r = make_mat("Produce_Red", (0.78, 0.18, 0.14), roughness=0.52)
    m_produce_y = make_mat("Produce_Yellow", (0.90, 0.76, 0.22), roughness=0.55)

    # --- 1. Building_Supermarket ("มาร์เก็ตอีสาน" 10.6m W x 6.8m D x 5.4m H) ---
    sm = add_empty("Building_Supermarket", (-15.0, 0, 0))
    bevel_box("SM_Shell", (10.6, 6.8, 4.9), (0, -0.2, 2.45), bevel=0.06, mat=m_cream_wall, parent=sm)
    bevel_box("SM_Fascia", (10.9, 7.15, 1.25), (0, -0.15, 4.85), bevel=0.06, mat=m_green_brand, parent=sm)
    bevel_box("SM_TrimGold", (10.96, 7.24, 0.16), (0, -0.15, 4.22), bevel=0.02, mat=m_amber_accent, parent=sm)
    bevel_box("SM_Canopy", (10.4, 2.05, 0.24), (0, 3.85, 3.45), bevel=0.04, mat=m_slate, parent=sm)
    bevel_box("SM_CanopyEdge", (10.46, 0.12, 0.12), (0, 4.84, 3.45), bevel=0.02, mat=m_amber_accent, parent=sm)
    for sx in (-3.2, 0.0, 3.2):
        w = 2.85 if sx == 0 else 2.65
        bevel_box(f"SM_Glass_{sx}", (w, 0.08, 2.75), (sx, 3.24, 1.40), bevel=0.02, mat=m_glass, parent=sm)
        bevel_box(f"SM_GlowBack_{sx}", (w - 0.16, 0.12, 2.52), (sx, 3.08, 1.38), bevel=0.0, mat=m_warm_lit, parent=sm)
    for mx in (-4.6, -1.55, 1.55, 4.6):
        bevel_box(f"SM_Mullion_{mx}", (0.16, 0.24, 3.10), (mx, 3.28, 1.55), bevel=0.02, mat=m_slate, parent=sm)
    for ci in range(3):
        cx = 2.8 + ci * 0.62
        bevel_box(f"SM_CartBasket_{ci}", (0.48, 0.72, 0.38), (cx, 4.10, 0.62), bevel=0.02, mat=m_metal, parent=sm)
        bevel_box(f"SM_CartHandle_{ci}", (0.48, 0.06, 0.06), (cx, 3.74, 0.90), bevel=0.01, mat=m_green_brand, parent=sm)
    bevel_box("SM_DisplayTable", (2.2, 0.85, 0.72), (-3.2, 4.08, 0.36), bevel=0.03, mat=m_teak, parent=sm)
    for pi, (ox, pmat) in enumerate([(-3.8, m_produce_g), (-3.2, m_produce_o), (-2.6, m_produce_r)]):
        bevel_box(f"SM_Produce_{pi}", (0.52, 0.68, 0.28), (ox, 4.08, 0.84), bevel=0.05, mat=pmat, parent=sm)
    for ax in (-2.5, 2.5):
        bevel_box(f"SM_AC_{ax}", (1.1, 0.76, 0.82), (ax, -0.8, 5.88), bevel=0.04, mat=m_metal, parent=sm)

    # --- 2. Building_Electronics ("ไทยโฮม & เทค" 8.4m W x 6.4m D x 6.8m H) ---
    el = add_empty("Building_Electronics", (0.0, 0, 0))
    bevel_box("EL_Main", (8.4, 6.4, 6.8), (0, -0.1, 3.40), bevel=0.06, mat=m_slate, parent=el)
    bevel_box("EL_GroundWall", (8.46, 6.5, 3.4), (0, -0.05, 1.70), bevel=0.04, mat=m_cream_wall, parent=el)
    for lx in range(-36, 37, 6):
        bevel_box(f"EL_Louver_{lx}", (0.14, 0.22, 2.55), (lx * 0.1, 3.16, 5.10), bevel=0.02, mat=m_teak, parent=el)
    bevel_box("EL_Balcony", (8.5, 1.15, 0.22), (0, 3.62, 3.55), bevel=0.03, mat=m_slate, parent=el)
    bevel_box("EL_BalconyGlass", (8.2, 0.06, 0.88), (0, 4.12, 4.08), bevel=0.01, mat=m_glass, parent=el)
    bevel_box("EL_WindowL", (2.6, 0.08, 2.45), (-2.35, 3.22, 1.38), bevel=0.02, mat=m_glass, parent=el)
    bevel_box("EL_WindowR", (2.6, 0.08, 2.45), (2.35, 3.22, 1.38), bevel=0.02, mat=m_glass, parent=el)
    bevel_box("EL_Door", (1.65, 0.08, 2.55), (0.0, 3.22, 1.28), bevel=0.02, mat=m_warm_lit, parent=el)
    for tx, tz in ((-2.85, 1.80), (-1.85, 1.80), (-2.35, 0.96)):
        bevel_box(f"EL_TV_{tx}_{tz}", (0.82, 0.06, 0.48), (tx, 3.06, tz), bevel=0.01, mat=m_tv_glow, parent=el)
    bevel_box("EL_Shelf", (2.2, 0.45, 0.08), (2.35, 2.95, 1.20), bevel=0.02, mat=m_teak, parent=el)
    for px in (1.75, 2.35, 2.95):
        bevel_box(f"EL_Pot_{px}", (0.34, 0.34, 0.28), (px, 2.95, 1.40), bevel=0.06, mat=m_metal, parent=el)
    bevel_box("EL_Awning", (8.6, 1.35, 0.20), (0, 3.85, 3.05), bevel=0.03, mat=m_amber_accent, parent=el)

    # --- 3. Building_Market ("ตลาดสดอีสาน" 10.2m W x 7.2m D x 5.0m H) ---
    mk = add_empty("Building_Market", (15.0, 0, 0))
    bevel_box("MK_Slab", (10.2, 7.2, 0.14), (0, 0, 0.07), bevel=0.03, mat=m_cream_wall, parent=mk)
    for cx in (-4.6, 0.0, 4.6):
        for cy in (-3.0, 3.0):
            bevel_box(f"MK_Col_{cx}_{cy}", (0.22, 0.22, 4.2), (cx, cy, 2.15), bevel=0.02, mat=m_teak, parent=mk)
    bevel_box("MK_RoofF", (11.0, 4.4, 0.12), (0, 1.95, 4.45), bevel=0.02, mat=m_zinc, parent=mk, rot=(-0.24, 0, 0))
    bevel_box("MK_RoofB", (11.0, 4.4, 0.12), (0, -1.95, 4.45), bevel=0.02, mat=m_zinc, parent=mk, rot=(0.24, 0, 0))
    bevel_box("MK_Ridge", (11.1, 0.28, 0.22), (0, 0.0, 4.98), bevel=0.04, mat=m_terracotta, parent=mk)

    stall_specs = [
        (-3.2, 1.2, m_terracotta, m_produce_r),
        (-1.1, 1.2, m_indigo, m_produce_o),
        (1.1, 1.2, m_sage, m_produce_g),
        (3.2, 1.2, m_amber_accent, m_produce_y),
    ]
    for si, (sx, sy, awning_mat, prod_mat) in enumerate(stall_specs):
        bevel_box(f"MK_Stall_{si}", (1.82, 1.10, 0.86), (sx, sy, 0.56), bevel=0.03, mat=m_teak, parent=mk)
        for px in (-0.82, 0.82):
            bevel_box(f"MK_StallPost_{si}_{px}", (0.06, 0.06, 1.65), (sx + px, sy - 0.42, 1.80), bevel=0.01, mat=m_teak, parent=mk)
        bevel_box(f"MK_Awning_{si}", (1.92, 1.48, 0.08), (sx, sy + 0.08, 2.58), bevel=0.02, mat=awning_mat, parent=mk, rot=(-0.30, 0, 0))
        for ci, ox in enumerate((-0.52, 0.0, 0.52)):
            bevel_box(f"MK_Crate_{si}_{ci}", (0.46, 0.48, 0.20), (sx + ox, sy + 0.05, 1.08), bevel=0.02, mat=m_teak, parent=mk)
            bevel_box(f"MK_Goods_{si}_{ci}", (0.40, 0.40, 0.22), (sx + ox, sy + 0.05, 1.22), bevel=0.07, mat=prod_mat if ci != 1 else m_produce_g, parent=mk)

    path = os.path.join(OUT_DIR, "town_buildings.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_yup=True,
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


if __name__ == "__main__":
    build_vehicles()
    build_buildings()
    print("ALL TOWN ASSETS BUILT SUCCESSFULLY!")
