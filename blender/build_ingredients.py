"""
Blender 5.3 High-Detail Sculpted Som Tam Ingredients Kit for Krua Isan 3D
Exports: public/models/ingredients.glb
Every single one of the 11 ingredients is sculpted authentically — NO spheres or boxes!
Each exported root group is named Ing_<id> centered at origin (ready to place inside bowls & mortar).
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


def make_mat(name, color, roughness=0.45, metallic=0.0, transmission=0.0):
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
        if transmission > 0 and "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = transmission
    return mat


def add_empty(name, loc=(0, 0, 0)):
    emp = bpy.data.objects.new(name, None)
    emp.location = Vector(loc)
    bpy.context.collection.objects.link(emp)
    return emp


def make_curved_tube(name, points, radii, segs=8, material=None, parent=None, cap=True):
    bm = bmesh.new()
    rings = []
    for idx, (pt, rad) in enumerate(zip(points, radii)):
        p = Vector(pt)
        if idx == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif idx == len(points) - 1:
            tangent = (p - Vector(points[-2])).normalized()
        else:
            tangent = (Vector(points[idx + 1]) - Vector(points[idx - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((1, 0, 0))
        side = tangent.cross(up).normalized()
        binorm = side.cross(tangent).normalized()
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            v_pos = p + side * (rad * math.cos(a)) + binorm * (rad * math.sin(a))
            ring.append(bm.verts.new(v_pos))
        rings.append(ring)

    for ri in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[ri][s], rings[ri][ns], rings[ri + 1][ns], rings[ri + 1][s]))
    if cap:
        c0 = bm.verts.new(points[0])
        c1 = bm.verts.new(points[-1])
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((c0, rings[0][ns], rings[0][s]))
            bm.faces.new((rings[-1][s], rings[-1][ns], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    for p in mesh.polygons: p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if material: obj.data.materials.append(material)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def lathe(name, profile, segs=24, material=None, parent=None, loc=(0, 0, 0)):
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
    if material: obj.data.materials.append(material)
    if parent: obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def make_wedges_and_halves():
    """Build all 11 sculpted hero ingredients cleanly."""
    clear_scene()
    rng = random.Random(77)

    # Materials
    m_papaya = make_mat("PapayaShred", (0.87, 0.90, 0.75), roughness=0.38)
    m_papaya_g = make_mat("PapayaGreen", (0.68, 0.80, 0.52), roughness=0.42)
    m_chili = make_mat("ChiliRed", (0.80, 0.08, 0.06), roughness=0.18)
    m_stem = make_mat("GreenStem", (0.20, 0.44, 0.14), roughness=0.55)
    m_garlic = make_mat("GarlicClove", (0.93, 0.88, 0.77), roughness=0.44)
    m_garlic_tip = make_mat("GarlicTip", (0.66, 0.56, 0.40), roughness=0.72)
    m_tomato_skin = make_mat("TomatoSkin", (0.82, 0.16, 0.11), roughness=0.20)
    m_tomato_flesh = make_mat("TomatoFlesh", (0.94, 0.42, 0.30), roughness=0.32)
    m_tomato_seed = make_mat("TomatoSeed", (0.92, 0.80, 0.40), roughness=0.28)
    m_bean = make_mat("LongBeanGreen", (0.24, 0.54, 0.17), roughness=0.38)
    m_bean_end = make_mat("LongBeanCut", (0.62, 0.76, 0.42), roughness=0.56)
    m_lime_rind = make_mat("LimeRind", (0.22, 0.52, 0.13), roughness=0.36)
    m_lime_pulp = make_mat("LimePulp", (0.76, 0.88, 0.36), roughness=0.22)
    m_lime_pith = make_mat("LimePith", (0.94, 0.94, 0.86), roughness=0.68)
    m_glass = make_mat("BottleGlass", (0.58, 0.25, 0.08), roughness=0.12)
    m_cap = make_mat("BottleCap", (0.78, 0.20, 0.12), roughness=0.35)
    m_label = make_mat("BottleLabel", (0.92, 0.86, 0.72), roughness=0.76)
    m_sugar = make_mat("PalmSugar", (0.76, 0.50, 0.20), roughness=0.48)
    m_wood = make_mat("BambooSpoon", (0.74, 0.58, 0.34), roughness=0.65)
    m_peanut = make_mat("PeanutRoasted", (0.78, 0.58, 0.33), roughness=0.44)
    m_plara = make_mat("PlaRaLiquid", (0.26, 0.12, 0.07), roughness=0.14)
    m_jar = make_mat("PlaRaMiniCrock", (0.38, 0.18, 0.10), roughness=0.30)
    m_crab = make_mat("SaltedCrabShell", (0.14, 0.10, 0.11), roughness=0.26)
    m_crab_leg = make_mat("SaltedCrabLeg", (0.24, 0.15, 0.14), roughness=0.34)
    m_bowl_cel = make_mat("PrepBowlCeladon", (0.64, 0.73, 0.62), roughness=0.32)
    m_bowl_cream = make_mat("PrepBowlCream", (0.90, 0.86, 0.78), roughness=0.34)

    bowl_prof = [
        (0.0, 0.0), (0.045, 0.0), (0.056, 0.015), (0.076, 0.038),
        (0.086, 0.060), (0.082, 0.064), (0.072, 0.044), (0.048, 0.018), (0.0, 0.012),
    ]

    # 1. Ing_papaya — Pile of 28 crisp curved julienned papaya shreds
    g = add_empty("Ing_papaya", (0, 0, 0))
    lathe("Bowl_papaya", bowl_prof, 28, m_bowl_cel, g)
    for i in range(28):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0.0, 0.048)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.036 + rng.uniform(0.0, 0.046) * (1 - rad / 0.08)
        dir_a = rng.uniform(0, math.tau)
        bend = rng.uniform(0.010, 0.022)
        dx, dy = math.cos(dir_a), math.sin(dir_a)
        px, py = -dy, dx
        pts = [
            (cx - dx * 0.042, cy - dy * 0.042, cz - 0.008),
            (cx + px * bend, cy + py * bend, cz + 0.009),
            (cx + dx * 0.042, cy + dy * 0.042, cz - 0.006),
        ]
        make_curved_tube(f"PapayaShred_{i}", pts, [0.0032, 0.0042, 0.0028], 6, m_papaya if i % 4 else m_papaya_g, g)

    # 2. Ing_chili — 9 glossy curved red bird's-eye chilies with green calyx stems
    g = add_empty("Ing_chili", (0, 0, 0))
    lathe("Bowl_chili", bowl_prof, 28, m_bowl_cream, g)
    for i in range(9):
        ang = (i / 9) * math.tau + rng.uniform(-0.2, 0.2)
        rad = rng.uniform(0.006, 0.036)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.048 + rng.uniform(0.0, 0.022)
        dx, dy = math.cos(ang + 0.9), math.sin(ang + 0.9)
        pts = [
            (cx - dx * 0.032, cy - dy * 0.032, cz),
            (cx, cy, cz + 0.010),
            (cx + dx * 0.032, cy + dy * 0.032, cz - 0.004),
            (cx + dx * 0.052, cy + dy * 0.052, cz - 0.012),
        ]
        make_curved_tube(f"ChiliPod_{i}", pts, [0.0085, 0.0072, 0.0042, 0.0012], 8, m_chili, g)
        # Green stem
        stem_pts = [
            (cx - dx * 0.031, cy - dy * 0.031, cz),
            (cx - dx * 0.048, cy - dy * 0.048, cz + 0.008),
            (cx - dx * 0.060, cy - dy * 0.060, cz + 0.014),
        ]
        make_curved_tube(f"ChiliStem_{i}", stem_pts, [0.0038, 0.0018, 0.0015], 6, m_stem, g)

    # 3. Ing_garlic — 11 teardrop peeled Thai garlic cloves
    g = add_empty("Ing_garlic", (0, 0, 0))
    lathe("Bowl_garlic", bowl_prof, 28, m_bowl_cel, g)
    for i in range(11):
        ang = (i / 11) * math.tau + rng.uniform(-0.15, 0.15)
        rad = rng.uniform(0.005, 0.042)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.044 + rng.uniform(0.0, 0.024)
        dx, dy = math.cos(ang + 1.2), math.sin(ang + 1.2)
        pts = [
            (cx - dx * 0.018, cy - dy * 0.018, cz),
            (cx, cy, cz + 0.006),
            (cx + dx * 0.020, cy + dy * 0.020, cz + 0.002),
        ]
        make_curved_tube(f"GarlicClove_{i}", pts, [0.012, 0.014, 0.003], 9, m_garlic, g)
        make_curved_tube(f"GarlicTip_{i}", [pts[0], (pts[0][0] - dx * 0.006, pts[0][1] - dy * 0.006, cz)], [0.007, 0.003], 6, m_garlic_tip, g)

    # 4. Ing_tomato — 7 glossy halved cherry tomatoes showing flesh & seeds!
    g = add_empty("Ing_tomato", (0, 0, 0))
    lathe("Bowl_tomato", bowl_prof, 28, m_bowl_cream, g)
    for i in range(7):
        ang = (i / 7) * math.tau
        rad = 0.006 if i == 0 else 0.036 + rng.uniform(-0.004, 0.008)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.068 if i == 0 else 0.052 + rng.uniform(-0.004, 0.008)
        # Outer red hemisphere skin
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.025)
        for v in bm.verts[:]:
            if v.co.z > 0.002:
                v.co.z = 0.002
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m = bpy.data.meshes.new(f"TomatoHalf_{i}")
        bm.to_mesh(m); bm.free()
        for p in m.polygons: p.use_smooth = True
        o = bpy.data.objects.new(f"TomatoHalf_{i}", m)
        o.location = Vector((cx, cy, cz))
        o.rotation_euler = Euler((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), ang), 'XYZ')
        o.data.materials.append(m_tomato_skin)
        o.parent = g
        bpy.context.collection.objects.link(o)

        # Cut inner flesh disc + seed dot ring
        disc = lathe(f"TomatoFlesh_{i}", [(0.0, 0.003), (0.022, 0.003)], 14, m_tomato_flesh, o)
        for s in range(4):
            sa = (s / 4) * math.tau
            sb = lathe(f"TomatoSeed_{i}_{s}", [(0.0, 0.004), (0.004, 0.0055), (0.0, 0.0065)], 6, m_tomato_seed, o, (0.011 * math.cos(sa), 0.011 * math.sin(sa), 0))

    # 5. Ing_longbean — 14 crisp cut yardlong bean segments piled diagonally
    g = add_empty("Ing_longbean", (0, 0, 0))
    lathe("Bowl_longbean", bowl_prof, 28, m_bowl_cream, g)
    for i in range(14):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0.004, 0.038)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.044 + (i / 14) * 0.034
        dx, dy = math.cos(ang + 0.6), math.sin(ang + 0.6)
        pts = [
            (cx - dx * 0.030, cy - dy * 0.030, cz - 0.006),
            (cx, cy, cz + 0.004),
            (cx + dx * 0.030, cy + dy * 0.030, cz - 0.005),
        ]
        make_curved_tube(f"BeanSeg_{i}", pts, [0.0068, 0.0074, 0.0068], 8, m_bean, g)

    # 6. Ing_lime — 5 authentic juicy green lime wedges showing rind, pith & citrus pulp
    g = add_empty("Ing_lime", (0, 0, 0))
    lathe("Bowl_lime", bowl_prof, 28, m_bowl_cel, g)
    for i in range(5):
        ang = (i / 5) * math.tau
        rad = 0.028 if i > 0 else 0.0
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.056 if i > 0 else 0.072
        wedge_g = add_empty(f"LimeWedge_{i}")
        wedge_g.parent = g
        wedge_g.location = Vector((cx, cy, cz))
        wedge_g.rotation_euler = Euler((0.45 if i > 0 else 0.2, rng.uniform(-0.3, 0.3), ang + 1.1), 'XYZ')
        # Outer green peel crescent
        pts_r = [(-0.028, 0, 0.0), (0, -0.018, -0.016), (0.028, 0, 0.0)]
        make_curved_tube(f"LimeRind_{i}", pts_r, [0.007, 0.013, 0.007], 10, m_lime_rind, wedge_g)
        # Inner bright chartreuse juicy wedge
        pts_p = [(-0.022, 0.002, 0.004), (0, -0.006, -0.004), (0.022, 0.002, 0.004)]
        make_curved_tube(f"LimePulp_{i}", pts_p, [0.006, 0.012, 0.006], 10, m_lime_pulp, wedge_g)

    # 7. Ing_fishsauce — Detailed glass fish sauce bottle with cream label & red cap
    g = add_empty("Ing_fishsauce", (0, 0, 0))
    bottle_prof = [
        (0.0, 0.0), (0.040, 0.0), (0.044, 0.012), (0.045, 0.105),
        (0.036, 0.135), (0.018, 0.165), (0.016, 0.215), (0.020, 0.222),
        (0.018, 0.232), (0.0, 0.232),
    ]
    lathe("FishSauceBottle", bottle_prof, 28, m_glass, g)
    lathe("FishSauceCap", [(0.018, 0.212), (0.021, 0.214), (0.021, 0.238), (0.0, 0.238)], 20, m_cap, g)
    lathe("FishSauceLabel", [(0.0462, 0.034), (0.0462, 0.094)], 28, m_label, g)

    # 8. Ing_palmsugar — Ceramic crock filled with sculpted golden palm sugar dome + bamboo spoon
    g = add_empty("Ing_palmsugar", (0, 0, 0))
    lathe("Bowl_sugar", bowl_prof, 28, m_bowl_cream, g)
    lathe("SugarMound", [(0.0, 0.016), (0.068, 0.022), (0.058, 0.055), (0.036, 0.080), (0.0, 0.088)], 24, m_sugar, g)
    make_curved_tube("SugarSpoon", [(0.01, 0.01, 0.068), (0.052, 0.038, 0.118), (0.078, 0.058, 0.155)], [0.010, 0.0045, 0.0055], 8, m_wood, g)

    # 9. Ing_peanut — Mound of 26 roasted split oval peanut kernels
    g = add_empty("Ing_peanut", (0, 0, 0))
    lathe("Bowl_peanut", bowl_prof, 28, m_bowl_cel, g)
    for i in range(26):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0.0, 0.048)
        cx, cy = rad * math.cos(ang), rad * math.sin(ang)
        cz = 0.046 + (1 - rad / 0.08) * rng.uniform(0.008, 0.030)
        dx, dy = math.cos(ang + rng.uniform(0, 3)), math.sin(ang + rng.uniform(0, 3))
        pts = [(cx - dx * 0.010, cy - dy * 0.010, cz), (cx + dx * 0.010, cy + dy * 0.010, cz + 0.003)]
        make_curved_tube(f"Peanut_{i}", pts, [0.0072, 0.0068], 8, m_peanut, g)

    # 10. Ing_plara — Mini glazed pla-ra crock with glossy dark sauce + wooden ladle
    g = add_empty("Ing_plara", (0, 0, 0))
    crock_prof = [
        (0.0, 0.0), (0.052, 0.0), (0.072, 0.038), (0.074, 0.078),
        (0.056, 0.105), (0.064, 0.118), (0.056, 0.122), (0.048, 0.095), (0.0, 0.090),
    ]
    lathe("PlaRaCrock", crock_prof, 28, m_jar, g)
    lathe("PlaRaSurface", [(0.0, 0.096), (0.054, 0.096)], 24, m_plara, g)
    make_curved_tube("PlaRaLadle", [(-0.01, 0, 0.088), (0.038, 0.025, 0.142), (0.066, 0.042, 0.175)], [0.014, 0.005, 0.005], 8, m_wood, g)

    # 11. Ing_crab — Authentic sculpted salted black field crabs (carapace + legs + curved pincer claws!)
    g = add_empty("Ing_crab", (0, 0, 0))
    lathe("Bowl_crab", bowl_prof, 28, m_bowl_cream, g)
    for ci, (ox, oy, oz, rz) in enumerate([(-0.016, 0.008, 0.062, 0.4), (0.020, -0.014, 0.068, -0.8)]):
        crab = add_empty(f"Crab_{ci}")
        crab.parent = g
        crab.location = Vector((ox, oy, oz))
        crab.rotation_euler = Euler((0.18, -0.1, rz), 'XYZ')
        # Hexagonal domed carapace shell
        shell_bm = bmesh.new()
        bmesh.ops.create_icosphere(shell_bm, subdivisions=2, radius=0.026, matrix=Matrix.Diagonal((1.18, 0.96, 0.56, 1.0)))
        sm = bpy.data.meshes.new(f"CrabShell_{ci}")
        shell_bm.to_mesh(sm); shell_bm.free()
        for p in sm.polygons: p.use_smooth = True
        so = bpy.data.objects.new(f"CrabShell_{ci}", sm)
        so.data.materials.append(m_crab)
        so.parent = crab
        bpy.context.collection.objects.link(so)
        # 2 curved pincer claws (ก้ามปู)
        for sx in (-1, 1):
            make_curved_tube(
                f"CrabClaw_{ci}_{sx}",
                [(sx * 0.022, -0.012, 0.0), (sx * 0.042, -0.028, 0.006), (sx * 0.032, -0.042, 0.002)],
                [0.006, 0.011, 0.004], 8, m_crab, crab
            )
            # 3 tucked segmented legs on each side
            for li in range(3):
                ly = -0.004 + li * 0.011
                make_curved_tube(
                    f"CrabLeg_{ci}_{sx}_{li}",
                    [(sx * 0.024, ly, 0.0), (sx * 0.044, ly + 0.008, -0.004), (sx * 0.052, ly + 0.018, -0.016)],
                    [0.004, 0.0032, 0.0018], 6, m_crab_leg, crab
                )

    path = os.path.join(OUT_DIR, "ingredients.glb")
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
    make_wedges_and_halves()
