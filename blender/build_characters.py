"""
Blender 5.3 Detailed Stylized-Realistic Character Generator for Krua Isan 3D
Exports: public/models/character_human.glb
Proper anatomical proportions, sculpted face (nose, brow, chin, jaw, cheeks, ears, lips),
3 layered hairstyles (Hair_Short, Hair_Bun, Hair_Bandana), tailored collared shirt with
sleeves & folds, wrapped apron with ties & pocket, Pha Khao Ma waist sash, tapered trousers,
sculpted hands with thumb & curled fingers, and real sandals/shoes.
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


def make_mat(name, color, roughness=0.6, metallic=0.0, subsurface=0.0):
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
        if subsurface > 0 and "Subsurface Weight" in bsdf.inputs:
            bsdf.inputs["Subsurface Weight"].default_value = subsurface
    return mat


def loft_rings(name, ring_points_list, material=None, close_top=False, close_bottom=False, parent=None, uv_scale=(1.0, 1.0)):
    """Loft a smooth anatomical mesh from a list of rings; each ring is [(x, y, z), ...] of equal length."""
    bm = bmesh.new()
    rings = []
    n_seg = len(ring_points_list[0])
    for rp in ring_points_list:
        rings.append([bm.verts.new(p) for p in rp])
    uv_layer = bm.loops.layers.uv.new("UVMap")
    n_rings = len(rings)
    for ri in range(n_rings - 1):
        v0 = (ri / max(1, n_rings - 1)) * uv_scale[1]
        v1 = ((ri + 1) / max(1, n_rings - 1)) * uv_scale[1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            u0 = (i / n_seg) * uv_scale[0]
            u1 = ((i + 1) / n_seg) * uv_scale[0]
            f = bm.faces.new((rings[ri][i], rings[ri][ni], rings[ri + 1][ni], rings[ri + 1][i]))
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv

    if close_bottom:
        c = sum((v.co for v in rings[0]), Vector()) / n_seg
        cv = bm.verts.new(c)
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm.faces.new((cv, rings[0][ni], rings[0][i]))

    if close_top:
        c = sum((v.co for v in rings[-1]), Vector()) / n_seg
        cv = bm.verts.new(c)
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm.faces.new((rings[-1][i], rings[-1][ni], cv))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if material:
        obj.data.materials.append(material)
    if parent:
        obj.parent = parent
    return obj


def ellipse_ring(cx, cy, cz, rx, ry, segs=20, deform_fn=None):
    pts = []
    for i in range(segs):
        a = (i / segs) * math.tau
        x = cx + rx * math.cos(a)
        y = cy + ry * math.sin(a)
        z = cz
        if deform_fn:
            x, y, z = deform_fn(a, x, y, z)
        pts.append((x, y, z))
    return pts


def add_empty(name, loc=(0, 0, 0), parent=None):
    emp = bpy.data.objects.new(name, None)
    emp.location = Vector(loc)
    bpy.context.collection.objects.link(emp)
    if parent:
        emp.parent = parent
    return emp


def build_character():
    """Blender Z-up; character faces -Y (so in Three.js Y-up it faces +Z!)."""
    clear_scene()

    mat_skin = make_mat("Char_Skin", (0.82, 0.62, 0.46), roughness=0.52, subsurface=0.18)
    mat_shirt = make_mat("Char_Shirt", (0.92, 0.89, 0.83), roughness=0.80)
    mat_pants = make_mat("Char_Pants", (0.16, 0.14, 0.13), roughness=0.86)
    mat_apron = make_mat("Char_Apron", (0.68, 0.22, 0.15), roughness=0.82)
    mat_sash = make_mat("Char_Sash", (0.58, 0.14, 0.12), roughness=0.88)
    mat_hair = make_mat("Char_Hair", (0.09, 0.06, 0.05), roughness=0.46)
    mat_shoe = make_mat("Char_Shoe", (0.20, 0.12, 0.08), roughness=0.55)
    mat_sole = make_mat("Char_Sole", (0.72, 0.68, 0.62), roughness=0.80)
    mat_eye_w = make_mat("Char_EyeWhite", (0.94, 0.92, 0.89), roughness=0.18)
    mat_iris = make_mat("Char_Iris", (0.11, 0.07, 0.04), roughness=0.10)
    mat_lips = make_mat("Char_Lips", (0.66, 0.34, 0.29), roughness=0.42)
    mat_mouth_dark = make_mat("Char_MouthDark", (0.18, 0.05, 0.06), roughness=0.78)
    mat_teeth = make_mat("Char_Teeth", (0.91, 0.89, 0.84), roughness=0.28)
    mat_bandana = make_mat("Char_Bandana", (0.72, 0.20, 0.15), roughness=0.84)

    root = add_empty("CharRoot", (0, 0, 0))
    body = add_empty("CharBody", (0, 0, 0.88), parent=root)

    # --- 1. ANATOMICAL TORSO (Tailored linen shirt with shoulders, chest, waist, collar) ---
    # Local to CharBody (origin at hip/waist line Z = 0.88m world)
    torso_specs = [
        # (z, rx, ry, cy, chest_bump, back_curve)
        (-0.10, 0.152, 0.108, 0.008, 0.00, 0.00),  # lower hip hem
        (0.00,  0.145, 0.102, 0.004, 0.00, 0.00),  # waist
        (0.11,  0.150, 0.106, 0.000, 0.005, 0.00), # lower ribs
        (0.24,  0.172, 0.118, -0.006, 0.014, 0.006), # chest
        (0.35,  0.188, 0.112, -0.002, 0.010, 0.004), # upper chest / deltoid base
        (0.42,  0.168, 0.096, 0.004, 0.00, 0.00),  # trapezius / collar line
        (0.46,  0.078, 0.068, 0.006, 0.00, 0.00),  # shirt collar opening
    ]
    torso_rings = []
    for z, rx, ry, cy, cb, bc in torso_specs:
        def def_torso(a, x, y, zz, cb=cb, bc=bc):
            # Subtle fabric ripple + front chest shape (-Y is front)
            front = max(0.0, -math.sin(a))
            back = max(0.0, math.sin(a))
            y -= front * cb
            y += back * bc
            x *= 1.0 + 0.025 * math.sin(a * 5.0 + zz * 8.0)
            return x, y, zz
        torso_rings.append(ellipse_ring(0, cy, z, rx, ry, 24, def_torso))
    loft_rings("TorsoShirt", torso_rings, mat_shirt, close_top=True, close_bottom=True, parent=body)

    # Folded shirt collar rim
    collar_rings = [
        ellipse_ring(0, 0.006, 0.435, 0.078, 0.070, 20),
        ellipse_ring(0, 0.004, 0.465, 0.088, 0.078, 20),
        ellipse_ring(0, 0.006, 0.478, 0.072, 0.064, 20),
    ]
    loft_rings("ShirtCollar", collar_rings, mat_shirt, close_top=False, close_bottom=False, parent=body)

    # Slender anatomical neck
    neck_rings = [
        ellipse_ring(0, 0.006, 0.43, 0.056, 0.052, 18),
        ellipse_ring(0, 0.003, 0.50, 0.049, 0.047, 18),
        ellipse_ring(0, 0.000, 0.56, 0.052, 0.050, 18),
    ]
    loft_rings("Neck", neck_rings, mat_skin, close_top=True, close_bottom=False, parent=body)

    # --- 2. SCULPTED HEAD & FACE (Jawline, chin, cheekbones, nose bridge, brow, ears, eyes, lips) ---
    head = add_empty("HeadGroup", (0, -0.005, 0.555), parent=body)
    head_specs = [
        # (z, rx, ry, cy, chin_pull, cheek_push, brow_push)
        (0.00, 0.042, 0.048, 0.008, 0.024, 0.000, 0.000),  # chin bottom
        (0.03, 0.064, 0.074, 0.000, 0.028, 0.004, 0.000),  # jaw / lower cheek
        (0.075, 0.082, 0.092, -0.004, 0.012, 0.009, 0.000), # lips / mid jaw
        (0.115, 0.092, 0.102, -0.004, 0.002, 0.012, 0.000), # cheekbones / nose base
        (0.155, 0.093, 0.104, 0.000, 0.000, 0.004, 0.007), # eye / brow ridge
        (0.195, 0.091, 0.101, 0.005, 0.000, 0.000, 0.002), # forehead
        (0.232, 0.076, 0.086, 0.010, 0.000, 0.000, 0.000), # upper cranium
        (0.256, 0.042, 0.048, 0.012, 0.000, 0.000, 0.000), # crown
    ]
    head_rings = []
    for z, rx, ry, cy, chin, cheek, brow in head_specs:
        def def_head(a, x, y, zz, chin=chin, cheek=cheek, brow=brow):
            front = max(0.0, -math.sin(a))
            # Sharpen chin/front jaw
            y -= (front ** 2.2) * chin
            # Subtle cheekbone fullness at ~40 deg from front
            side_front = max(0.0, -math.sin(a)) * abs(math.cos(a))
            x += (1 if x >= 0 else -1) * side_front * cheek
            # Subtle brow ridge
            y -= (front ** 3.0) * brow
            return x, y, zz
        head_rings.append(ellipse_ring(0, cy, z, rx, ry, 28, def_head))
    loft_rings("HeadMesh", head_rings, mat_skin, close_top=True, close_bottom=True, parent=head)

    # Sculpted nose bridge & tip
    nose_rings = [
        ellipse_ring(0, -0.102, 0.148, 0.010, 0.006, 12),
        ellipse_ring(0, -0.114, 0.122, 0.013, 0.011, 12),
        ellipse_ring(0, -0.120, 0.104, 0.015, 0.014, 12),
        ellipse_ring(0, -0.106, 0.095, 0.013, 0.009, 12),
    ]
    loft_rings("Nose", nose_rings, mat_skin, close_top=True, close_bottom=True, parent=head)

    # Sculpted ears (left & right)
    for sx in (-1, 1):
        ear_rings = [
            ellipse_ring(sx * 0.092, 0.008, 0.100, 0.011, 0.016, 12),
            ellipse_ring(sx * 0.098, 0.010, 0.128, 0.012, 0.022, 12),
            ellipse_ring(sx * 0.093, 0.012, 0.152, 0.009, 0.014, 12),
        ]
        loft_rings(f"Ear_{sx}", ear_rings, mat_skin, close_top=True, close_bottom=True, parent=head)

    # Glossy eyes (sclera + dark iris) + arched eyebrows + warm sculpted lips
    for sx in (-1, 1):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=14, v_segments=10, radius=0.0145)
        m_e = bpy.data.meshes.new(f"EyeWhite_{sx}")
        bm_e.to_mesh(m_e); bm_e.free()
        for p in m_e.polygons: p.use_smooth = True
        o_e = bpy.data.objects.new(f"EyeWhite_{sx}", m_e)
        o_e.location = Vector((sx * 0.034, -0.096, 0.144))
        o_e.scale = Vector((1.12, 0.68, 0.85))
        o_e.data.materials.append(mat_eye_w)
        o_e.parent = head
        bpy.context.collection.objects.link(o_e)

        bm_i = bmesh.new()
        bmesh.ops.create_uvsphere(bm_i, u_segments=12, v_segments=8, radius=0.0095)
        m_i = bpy.data.meshes.new(f"EyeIris_{sx}")
        bm_i.to_mesh(m_i); bm_i.free()
        for p in m_i.polygons: p.use_smooth = True
        o_i = bpy.data.objects.new(f"EyeIris_{sx}", m_i)
        o_i.location = Vector((sx * 0.034, -0.104, 0.144))
        o_i.scale = Vector((1.0, 0.48, 1.0))
        o_i.data.materials.append(mat_iris)
        o_i.parent = head
        bpy.context.collection.objects.link(o_i)

        # Soft natural upper eyelid centered cleanly around its own pivot (for crisp eye blinks!)
        lid_pivot = add_empty(f"EyelidPivot_{sx}", (sx * 0.034, -0.102, 0.153), parent=head)
        lid_rings = [
            ellipse_ring(-sx * 0.017, 0.002, -0.001, 0.004, 0.004, 8),
            ellipse_ring(0.0, -0.006, 0.002, 0.009, 0.008, 10),
            ellipse_ring(sx * 0.016, 0.005, -0.002, 0.004, 0.004, 8),
        ]
        loft_rings(f"Eyelid_{sx}", lid_rings, mat_skin, close_top=True, close_bottom=True, parent=lid_pivot)

        # Curved eyebrow arc
        brow_rings = [
            ellipse_ring(sx * 0.017, -0.102, 0.164, 0.005, 0.005, 8),
            ellipse_ring(sx * 0.035, -0.104, 0.169, 0.006, 0.005, 8),
            ellipse_ring(sx * 0.052, -0.094, 0.163, 0.004, 0.004, 8),
        ]
        loft_rings(f"Eyebrow_{sx}", brow_rings, mat_hair, close_top=True, close_bottom=True, parent=head)

    # Articulated speaking mouth (UpperLip + pivoted MouthCavity & Teeth + LowerLipPivot/LowerLip)
    upper_lip_rings = [
        ellipse_ring(-0.022, -0.096, 0.0725, 0.004, 0.0045, 8),
        ellipse_ring(-0.008, -0.106, 0.0735, 0.006, 0.0055, 8),
        ellipse_ring(0.0, -0.107, 0.0720, 0.006, 0.0055, 8),
        ellipse_ring(0.008, -0.106, 0.0735, 0.006, 0.0055, 8),
        ellipse_ring(0.022, -0.096, 0.0725, 0.004, 0.0045, 8),
    ]
    loft_rings("UpperLip", upper_lip_rings, mat_lips, close_top=True, close_bottom=True, parent=head)

    cavity_pivot = add_empty("MouthCavityPivot", (0.0, -0.100, 0.068), parent=head)
    cavity_rings = [
        ellipse_ring(-0.017, 0.003, -0.001, 0.003, 0.003, 8),
        ellipse_ring(0.0, -0.002, -0.001, 0.006, 0.0055, 10),
        ellipse_ring(0.017, 0.003, -0.001, 0.003, 0.003, 8),
    ]
    loft_rings("MouthCavity", cavity_rings, mat_mouth_dark, close_top=True, close_bottom=True, parent=cavity_pivot)

    teeth_pivot = add_empty("MouthTeethPivot", (0.0, -0.102, 0.0705), parent=head)
    teeth_rings = [
        ellipse_ring(-0.013, 0.003, 0.0, 0.002, 0.002, 6),
        ellipse_ring(0.0, -0.002, 0.0, 0.0035, 0.003, 8),
        ellipse_ring(0.013, 0.003, 0.0, 0.002, 0.002, 6),
    ]
    loft_rings("MouthTeeth", teeth_rings, mat_teeth, close_top=True, close_bottom=True, parent=teeth_pivot)

    lower_lip_pivot = add_empty("LowerLipPivot", (0.0, -0.088, 0.069), parent=head)
    lower_lip_rings = [
        ellipse_ring(-0.021, -0.008, 0.0025, 0.004, 0.0042, 8),
        ellipse_ring(0.0, -0.019, -0.0035, 0.007, 0.0062, 10),
        ellipse_ring(0.021, -0.008, 0.0025, 0.004, 0.0042, 8),
    ]
    loft_rings("LowerLip", lower_lip_rings, mat_lips, close_top=True, close_bottom=True, parent=lower_lip_pivot)

    # --- 3. LAYERED REALISTIC HAIRSTYLES (Toggleable in Three.js!) ---
    # Variant A: Short swept modern Thai hair crop
    hair_short = add_empty("Hair_Short", (0, 0, 0), parent=head)
    hs_rings = [
        ellipse_ring(0, 0.028, 0.118, 0.095, 0.092, 22),
        ellipse_ring(0, 0.016, 0.168, 0.104, 0.110, 22),
        ellipse_ring(0, 0.006, 0.214, 0.100, 0.108, 22),
        ellipse_ring(0, 0.008, 0.252, 0.074, 0.082, 22),
        ellipse_ring(0, 0.012, 0.270, 0.032, 0.038, 22),
    ]
    loft_rings("HairShortCap", hs_rings, mat_hair, close_top=True, close_bottom=True, parent=hair_short)
    # Sculpted swept front bangs locks
    for i in range(5):
        lx = -0.056 + i * 0.028
        lock_rings = [
            ellipse_ring(lx, -0.065, 0.228, 0.018, 0.014, 8),
            ellipse_ring(lx + 0.008, -0.098, 0.202, 0.020, 0.016, 8),
            ellipse_ring(lx + 0.014, -0.104, 0.174 + (i % 2) * 0.010, 0.010, 0.008, 8),
        ]
        loft_rings(f"HairBang_{i}", lock_rings, mat_hair, close_top=True, close_bottom=True, parent=hair_short)

    # Variant B: Traditional neat low bun (for Pa Bua, Nong Kaew, female diners)
    hair_bun = add_empty("Hair_Bun", (0, 0, 0), parent=head)
    hb_rings = [
        ellipse_ring(0, 0.022, 0.118, 0.097, 0.096, 22),
        ellipse_ring(0, 0.014, 0.168, 0.103, 0.110, 22),
        ellipse_ring(0, 0.006, 0.214, 0.099, 0.108, 22),
        ellipse_ring(0, 0.010, 0.250, 0.072, 0.080, 22),
    ]
    loft_rings("HairBunCap", hb_rings, mat_hair, close_top=True, close_bottom=True, parent=hair_bun)
    bm_bun = bmesh.new()
    bmesh.ops.create_uvsphere(bm_bun, u_segments=16, v_segments=12, radius=0.052)
    m_bun = bpy.data.meshes.new("HairBunSphere")
    bm_bun.to_mesh(m_bun); bm_bun.free()
    for p in m_bun.polygons: p.use_smooth = True
    o_bun = bpy.data.objects.new("HairBunSphere", m_bun)
    o_bun.location = Vector((0, 0.108, 0.218))
    o_bun.scale = Vector((1.16, 0.96, 1.08))
    o_bun.data.materials.append(mat_hair)
    o_bun.parent = hair_bun
    bpy.context.collection.objects.link(o_bun)
    # Soft side-swept hair strands so Hair_Bun has graceful feminine framing from the front
    for sx in (-1, 1):
        side_rings = [
            ellipse_ring(sx * 0.088, -0.032, 0.195, 0.015, 0.024, 10),
            ellipse_ring(sx * 0.094, -0.048, 0.155, 0.014, 0.022, 10),
            ellipse_ring(sx * 0.086, -0.034, 0.112, 0.009, 0.014, 10),
        ]
        loft_rings(f"HairBunSide_{sx}", side_rings, mat_hair, close_top=True, close_bottom=True, parent=hair_bun)

    # Variant C: Rolled Pha Khao Ma chef bandana headscarf
    bandana = add_empty("Hair_Bandana", (0, 0, 0), parent=head)
    bd_rings = [
        ellipse_ring(0, 0.004, 0.184, 0.097, 0.107, 24),
        ellipse_ring(0, 0.004, 0.205, 0.103, 0.113, 24),
        ellipse_ring(0, 0.008, 0.224, 0.097, 0.106, 24),
    ]
    loft_rings("ChefBandana", bd_rings, mat_bandana, close_top=False, close_bottom=False, parent=bandana)

    # Variant D: Chin-length layered Bob haircut (Hair_Bob)
    hair_bob = add_empty("Hair_Bob", (0, 0, 0), parent=head)
    bob_rings = [
        ellipse_ring(0, 0.025, 0.065, 0.106, 0.096, 24),
        ellipse_ring(0, 0.018, 0.130, 0.112, 0.106, 24),
        ellipse_ring(0, 0.010, 0.188, 0.108, 0.112, 24),
        ellipse_ring(0, 0.008, 0.240, 0.088, 0.098, 24),
        ellipse_ring(0, 0.012, 0.268, 0.042, 0.048, 24),
    ]
    loft_rings("HairBobCap", bob_rings, mat_hair, close_top=True, close_bottom=False, parent=hair_bob)
    for i in range(4):
        lx = -0.045 + i * 0.030
        b_rings = [
            ellipse_ring(lx, -0.068, 0.226, 0.018, 0.014, 8),
            ellipse_ring(lx, -0.102, 0.194, 0.018, 0.014, 8),
            ellipse_ring(lx, -0.106, 0.168, 0.010, 0.008, 8),
        ]
        loft_rings(f"HairBobBang_{i}", b_rings, mat_hair, close_top=True, close_bottom=True, parent=hair_bob)

    # Variant E: Authentic Thai woven bamboo Ngob sun hat (Hair_NgobHat)
    m_hat = make_mat("Char_StrawHat", (0.78, 0.62, 0.34), roughness=0.78)
    m_hat_band = make_mat("Char_HatBand", (0.62, 0.18, 0.14), roughness=0.84)
    ngob = add_empty("Hair_NgobHat", (0, 0, 0), parent=head)
    ng_rings = [
        ellipse_ring(0, 0.008, 0.192, 0.215, 0.225, 28),
        ellipse_ring(0, 0.008, 0.222, 0.155, 0.162, 28),
        ellipse_ring(0, 0.008, 0.265, 0.105, 0.112, 28),
        ellipse_ring(0, 0.008, 0.305, 0.055, 0.060, 28),
        ellipse_ring(0, 0.008, 0.320, 0.012, 0.012, 28),
    ]
    loft_rings("NgobStraw", ng_rings, m_hat, close_top=True, close_bottom=False, parent=ngob)
    ng_band = [
        ellipse_ring(0, 0.008, 0.220, 0.158, 0.165, 24),
        ellipse_ring(0, 0.008, 0.242, 0.132, 0.138, 24),
    ]
    loft_rings("NgobBand", ng_band, m_hat_band, close_top=False, close_bottom=False, parent=ngob)

    # Variant F: Street Cap (Hair_Cap) — cleanly perched above eyebrows with zero clipping
    m_cap = make_mat("Char_StreetCap", (0.18, 0.28, 0.44), roughness=0.68)
    cap = add_empty("Hair_Cap", (0, 0, 0), parent=head)
    cap_rings = [
        ellipse_ring(0, 0.008, 0.194, 0.104, 0.114, 24),
        ellipse_ring(0, 0.008, 0.236, 0.100, 0.110, 24),
        ellipse_ring(0, 0.010, 0.270, 0.070, 0.078, 24),
        ellipse_ring(0, 0.012, 0.284, 0.026, 0.030, 24),
    ]
    loft_rings("StreetCapCrown", cap_rings, m_cap, close_top=True, close_bottom=False, parent=cap)
    visor_rings = [
        ellipse_ring(0, -0.104, 0.196, 0.092, 0.014, 16),
        ellipse_ring(0, -0.172, 0.185, 0.074, 0.010, 16),
    ]
    loft_rings("StreetCapVisor", visor_rings, m_cap, close_top=True, close_bottom=True, parent=cap)

    # --- ACCESSORIES FOR UNIQUE SILHOUETTES & PERSONALITIES ---
    # Open hollow thin wire-rim eyeglasses so eyes remain clearly expressive inside!
    m_glass_frame = make_mat("Char_GlassFrame", (0.16, 0.13, 0.11), roughness=0.22, metallic=0.65)
    glasses = add_empty("Acc_Glasses", (0, 0, 0), parent=head)
    for sx in (-1, 1):
        # 14-segment thin hollow ring oriented in XZ plane facing front (-Y)
        rim_mesh = bpy.data.meshes.new(f"GlassRim_{sx}")
        bm_g = bmesh.new()
        n_ring = 16
        n_tube = 6
        R = 0.021
        r = 0.0024
        cx, cy, cz = sx * 0.034, -0.114, 0.144
        rings_g = []
        for i in range(n_ring):
            th = (i / n_ring) * math.tau
            px = cx + R * math.cos(th)
            pz = cz + R * math.sin(th)
            nx = math.cos(th)
            nz = math.sin(th)
            ring_v = []
            for j in range(n_tube):
                ph = (j / n_tube) * math.tau
                vx = px + r * math.cos(ph) * nx
                vy = cy + r * math.sin(ph)
                vz = pz + r * math.cos(ph) * nz
                ring_v.append(bm_g.verts.new((vx, vy, vz)))
            rings_g.append(ring_v)
        for i in range(n_ring):
            ni = (i + 1) % n_ring
            for j in range(n_tube):
                nj = (j + 1) % n_tube
                bm_g.faces.new((rings_g[i][j], rings_g[ni][j], rings_g[ni][nj], rings_g[i][nj]))
        bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
        bm_g.to_mesh(rim_mesh); bm_g.free()
        for p in rim_mesh.polygons: p.use_smooth = True
        o_rim = bpy.data.objects.new(f"GlassRim_{sx}", rim_mesh)
        o_rim.data.materials.append(m_glass_frame)
        o_rim.parent = glasses
        bpy.context.collection.objects.link(o_rim)

        # Side temple arm from outer lens to ear
        arm_rings = [
            ellipse_ring(sx * 0.055, -0.112, 0.146, 0.0025, 0.0025, 6),
            ellipse_ring(sx * 0.090, -0.020, 0.148, 0.0025, 0.0025, 6),
        ]
        loft_rings(f"GlassArm_{sx}", arm_rings, m_glass_frame, close_top=True, close_bottom=True, parent=glasses)

    bridge = [
        ellipse_ring(-0.014, -0.114, 0.146, 0.0028, 0.0028, 6),
        ellipse_ring(0.014, -0.114, 0.146, 0.0028, 0.0028, 6),
    ]
    loft_rings("GlassBridge", bridge, m_glass_frame, close_top=True, close_bottom=True, parent=glasses)

    mustache = add_empty("Acc_Mustache", (0, 0, 0), parent=head)
    stache_rings = [
        ellipse_ring(-0.034, -0.094, 0.082, 0.004, 0.005, 8),
        ellipse_ring(-0.015, -0.109, 0.088, 0.007, 0.007, 8),
        ellipse_ring(0.0, -0.113, 0.089, 0.008, 0.007, 8),
        ellipse_ring(0.015, -0.109, 0.088, 0.007, 0.007, 8),
        ellipse_ring(0.034, -0.094, 0.082, 0.004, 0.005, 8),
    ]
    loft_rings("MustacheMesh", stache_rings, mat_hair, close_top=True, close_bottom=True, parent=mustache)

    # Cotton shoulder sling bag (for shoppers!)
    m_bag = make_mat("Char_CanvasBag", (0.76, 0.66, 0.50), roughness=0.86)
    bag_grp = add_empty("Acc_CrossbodyBag", (0, 0, 0), parent=body)
    bag_rings = [
        ellipse_ring(0.19, 0.01, -0.12, 0.035, 0.11, 14),
        ellipse_ring(0.20, 0.01, 0.02, 0.038, 0.11, 14),
        ellipse_ring(0.18, 0.01, 0.08, 0.032, 0.10, 14),
    ]
    loft_rings("BagPouch", bag_rings, m_bag, close_top=True, close_bottom=True, parent=bag_grp)
    strap_rings = [
        ellipse_ring(0.17, 0.0, 0.06, 0.014, 0.024, 10),
        ellipse_ring(0.0, -0.108, 0.24, 0.016, 0.014, 10),
        ellipse_ring(-0.12, -0.04, 0.42, 0.018, 0.024, 10),
    ]
    loft_rings("BagStrap", strap_rings, m_bag, close_top=True, close_bottom=True, parent=bag_grp)

    # Neck scarf (for Auntie Bua & vendors)
    scarf_grp = add_empty("Acc_NeckScarf", (0, 0, 0), parent=body)
    scarf_rings = [
        ellipse_ring(0, 0.002, 0.415, 0.098, 0.086, 20),
        ellipse_ring(0, 0.002, 0.455, 0.086, 0.078, 20),
        ellipse_ring(0, 0.002, 0.482, 0.072, 0.066, 20),
    ]
    loft_rings("ScarfCollar", scarf_rings, mat_sash, close_top=False, close_bottom=False, parent=scarf_grp)

    # --- 4. TAILORED WAIST APRON & PHA KHAO MA SASH ---
    apron_grp = add_empty("ApronGroup", (0, 0, 0), parent=body)
    apron_rings = [
        # Half-wrapped front bib skirt
        [(0.155 * math.cos(a), 0.112 * math.sin(a) - 0.012, -0.34) for a in [math.pi * (1.02 + 0.96 * i / 12) for i in range(13)]],
        [(0.152 * math.cos(a), 0.110 * math.sin(a) - 0.010, -0.14) for a in [math.pi * (1.02 + 0.96 * i / 12) for i in range(13)]],
        [(0.148 * math.cos(a), 0.106 * math.sin(a) - 0.008, 0.02) for a in [math.pi * (1.02 + 0.96 * i / 12) for i in range(13)]],
    ]
    # Build curved apron panel cleanly
    bm_a = bmesh.new()
    rows_a = [[bm_a.verts.new(p) for p in r] for r in apron_rings]
    uv_a = bm_a.loops.layers.uv.new("UVMap")
    for ri in range(len(rows_a) - 1):
        for ci in range(len(rows_a[0]) - 1):
            f = bm_a.faces.new((rows_a[ri][ci], rows_a[ri][ci + 1], rows_a[ri + 1][ci + 1], rows_a[ri + 1][ci]))
            for loop, uv in zip(f.loops, [(ci / 12, ri / 2), ((ci + 1) / 12, ri / 2), ((ci + 1) / 12, (ri + 1) / 2), (ci / 12, (ri + 1) / 2)]):
                loop[uv_a].uv = uv
    bmesh.ops.solidify(bm_a, geom=bm_a.faces[:], thickness=0.010)
    bmesh.ops.recalc_face_normals(bm_a, faces=bm_a.faces)
    m_a = bpy.data.meshes.new("ApronSkirt")
    bm_a.to_mesh(m_a); bm_a.free()
    for p in m_a.polygons: p.use_smooth = True
    o_a = bpy.data.objects.new("ApronSkirt", m_a)
    o_a.data.materials.append(mat_apron)
    o_a.parent = apron_grp
    bpy.context.collection.objects.link(o_a)

    # Chest bib + waist sash band
    sash_rings = [
        ellipse_ring(0, 0.002, -0.025, 0.156, 0.114, 24),
        ellipse_ring(0, 0.002, 0.015, 0.159, 0.116, 24),
        ellipse_ring(0, 0.002, 0.055, 0.154, 0.112, 24),
    ]
    loft_rings("WaistSash", sash_rings, mat_sash, close_top=False, close_bottom=False, parent=apron_grp)

    # --- 5. ANATOMICAL ARMS WITH ROLLED SLEEVES & SCULPTED HANDS ---
    for sx, side_name in ((-1, "Left"), (1, "Right")):
        arm = add_empty(f"{side_name}Arm", (sx * 0.205, 0.002, 0.345), parent=body)
        # Rolled short linen sleeve
        sleeve_rings = [
            ellipse_ring(0, 0, 0.02, 0.062, 0.062, 16),
            ellipse_ring(sx * 0.022, 0, -0.08, 0.064, 0.064, 16),
            ellipse_ring(sx * 0.032, 0, -0.15, 0.060, 0.060, 16),
        ]
        loft_rings(f"{side_name}Sleeve", sleeve_rings, mat_shirt, close_top=True, close_bottom=True, parent=arm)

        # Skin arm tapering smoothly past elbow to wrist
        skin_arm_rings = [
            ellipse_ring(sx * 0.030, 0.0, -0.13, 0.048, 0.046, 16),
            ellipse_ring(sx * 0.038, -0.008, -0.25, 0.043, 0.041, 16), # elbow
            ellipse_ring(sx * 0.044, -0.022, -0.37, 0.038, 0.036, 16), # forearm
            ellipse_ring(sx * 0.046, -0.030, -0.47, 0.029, 0.026, 16), # wrist
        ]
        loft_rings(f"{side_name}Forearm", skin_arm_rings, mat_skin, close_top=True, close_bottom=True, parent=arm)

        # Contoured hand palm + thumb
        palm_rings = [
            ellipse_ring(sx * 0.046, -0.030, -0.47, 0.028, 0.020, 14),
            ellipse_ring(sx * 0.047, -0.036, -0.525, 0.034, 0.017, 14),
            ellipse_ring(sx * 0.046, -0.046, -0.575, 0.026, 0.013, 14), # gently curled fingers
        ]
        loft_rings(f"{side_name}Hand", palm_rings, mat_skin, close_top=True, close_bottom=True, parent=arm)

        thumb_rings = [
            ellipse_ring(sx * 0.022, -0.042, -0.495, 0.011, 0.010, 8),
            ellipse_ring(sx * 0.014, -0.058, -0.528, 0.009, 0.008, 8),
        ]
        loft_rings(f"{side_name}Thumb", thumb_rings, mat_skin, close_top=True, close_bottom=True, parent=arm)

    # --- 6. ANATOMICAL LEGS, TROUSERS & SCULPTED SANDALS/SHOES ---
    for sx, side_name in ((-1, "Left"), (1, "Right")):
        leg = add_empty(f"{side_name}Leg", (sx * 0.095, 0.004, -0.04), parent=body)
        pants_rings = [
            ellipse_ring(0, 0, 0.02, 0.088, 0.090, 18),   # upper thigh
            ellipse_ring(0, 0, -0.22, 0.078, 0.080, 18), # mid thigh
            ellipse_ring(0, -0.006, -0.42, 0.066, 0.068, 18), # knee
            ellipse_ring(0, 0.004, -0.59, 0.064, 0.066, 18), # calf
            ellipse_ring(0, 0.000, -0.73, 0.052, 0.054, 18), # ankle cuff
        ]
        loft_rings(f"{side_name}Pants", pants_rings, mat_pants, close_top=True, close_bottom=True, parent=leg)

        # Exposed ankle
        ankle_rings = [
            ellipse_ring(0, 0, -0.72, 0.036, 0.038, 14),
            ellipse_ring(0, 0, -0.79, 0.034, 0.036, 14),
        ]
        loft_rings(f"{side_name}Ankle", ankle_rings, mat_skin, close_top=True, close_bottom=True, parent=leg)

        # Contoured casual shoe/sandal (sole + upper)
        shoe_rings = [
            ellipse_ring(0, -0.045, -0.84, 0.052, 0.115, 16),
            ellipse_ring(0, -0.040, -0.818, 0.052, 0.112, 16),
        ]
        loft_rings(f"{side_name}ShoeSole", shoe_rings, mat_sole, close_top=True, close_bottom=True, parent=leg)

        upper_rings = [
            ellipse_ring(0, -0.040, -0.818, 0.050, 0.108, 16),
            ellipse_ring(0, -0.025, -0.785, 0.044, 0.088, 16),
            ellipse_ring(0, -0.008, -0.768, 0.036, 0.046, 16),
        ]
        loft_rings(f"{side_name}ShoeUpper", upper_rings, mat_shoe, close_top=True, close_bottom=True, parent=leg)

    path = os.path.join(OUT_DIR, "character_human.glb")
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


if __name__ == "__main__":
    build_character()
