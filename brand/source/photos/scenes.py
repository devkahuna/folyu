"""Folyu's photographs. Every object is modelled here from the logo's own geometry, then lit and rendered with Blender (as a Python module).
   python3 scenes.py <scene> <light> <out.png> <width> <height> <samples> [band]
   scenes: before after key tray stamp receipt      light: desk (deep green, evening lamp) or sun (white paper, low sun)"""
import sys, math, os
sys.path.insert(0, os.environ.get('BPY', ''))  # where Blender's Python module is, if it isn't installed the usual way
import bpy, numpy as np
from mathutils import Vector, Matrix
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity

HERE = os.path.dirname(os.path.abspath(__file__)); WORK = HERE + '/work'; SHEETS = WORK + '/sheets/'  # made by sheets.py and export-dial.mjs, not in git
scene_name, light, out, W, H, SPP = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6])
rng = np.random.default_rng(11)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = bpy.context.collection
def lin(h): h = h.lstrip('#'); return tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))) + (1,)

# ---------- materials ----------
def mat(name, color, rough=.5, metal=0., aniso=0., coat=0., tex=None, bump=0., scale=60., radial=False, uneven=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .25
    if aniso:
        b.inputs['Anisotropic'].default_value = aniso
        if radial: t = n.new('ShaderNodeTangent'); t.direction_type = 'RADIAL'; t.axis = 'Z'; l.new(t.outputs[0], b.inputs['Tangent'])
    if tex: i = n.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(tex, check_existing=True); i.extension = 'EXTEND'; u = n.new('ShaderNodeUVMap'); l.new(u.outputs[0], i.inputs[0]); l.new(i.outputs[0], b.inputs['Base Color'])
    if uneven:
        c = n.new('ShaderNodeTexCoord'); z = n.new('ShaderNodeTexNoise'); z.inputs['Scale'].default_value = 5; z.inputs['Detail'].default_value = 6; r = n.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = rough - uneven; r.inputs['To Max'].default_value = rough + uneven; l.new(c.outputs['Object'], z.inputs[0]); l.new(z.outputs[0], r.inputs[0]); l.new(r.outputs[0], b.inputs['Roughness'])
    if bump:
        c = n.new('ShaderNodeTexCoord'); z = n.new('ShaderNodeTexNoise'); z.inputs['Scale'].default_value = scale; z.inputs['Detail'].default_value = 4; u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .01; l.new(c.outputs['Object'], z.inputs[0]); l.new(z.outputs[0], u.inputs['Height']); l.new(u.outputs[0], b.inputs['Normal'])
    return m
DESK = light == 'desk'
BODY = '#B4C8A6' if DESK else '#2F6322'
METAL = lambda: mat('metal', BODY, .3, .92 if DESK else .82, uneven=.05, coat=.12)
FACE = lambda: mat('face', BODY, .3, .92 if DESK else .82, aniso=.82, radial=True, coat=.12)
INLAY = lambda: mat('inlay', '#14260D' if DESK else '#F6F3EA', .7)
PAPER = lambda t=None, n='p': mat('paper' + n, '#FBF9F2', .82, tex=t, bump=.06, scale=240)

# ---------- geometry ----------
def obj(name, v, f, m, uv=None, sharp=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], f)
    if uv is not None:
        lay = me.uv_layers.new(name='UVMap'); idx = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', idx); lay.data.foreach_set('uv', np.asarray(uv)[idx].ravel())
    o = bpy.data.objects.new(name, me); C.objects.link(o); me.materials.append(m)
    if smooth: me.shade_smooth()
    if sharp: me.set_sharp_from_angle(angle=math.radians(sharp))
    return o
def put(o, at=(0, 0, 0), rot=0, s=1, tilt=(0, 0)): o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Rotation(math.radians(tilt[0]), 4, 'X') @ Matrix.Rotation(math.radians(tilt[1]), 4, 'Y') @ Matrix.Scale(s, 4) @ o.matrix_world; return o
def plate(name, poly, depth, m, bevel=.03, z=0):
    """A flat shape with thickness and softened edges."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = max(0, depth / 2 - bevel); cu.bevel_depth = bevel; cu.bevel_resolution = 5; cu.offset = -bevel
    for g in (poly.geoms if hasattr(poly, 'geoms') else [poly]):
        for ring in [g.exterior, *g.interiors]:
            p = list(ring.coords)[:-1]; sp = cu.splines.new('POLY'); sp.points.add(len(p) - 1); sp.use_cyclic_u = True
            for q, (x, y) in zip(sp.points, p): q.co = (x, y, 0, 1)
    o = bpy.data.objects.new(name, cu); C.objects.link(o); cu.materials.append(m); o.location.z = z + depth / 2; bpy.context.view_layer.update(); return o
def rrect(w, h, r): return box(-w / 2 + r, -h / 2 + r, w / 2 - r, h / 2 - r).buffer(r, quad_segs=24)
def capsule(r0, r1, h, deg): return affinity.rotate(box(-1e-4, r0 + h, 1e-4, r1 - h).buffer(h, quad_segs=24), -deg, origin=(0, 0))
def lathe(name, prof, m, seg=160, sharp=28):
    v = [(r * math.cos(a), r * math.sin(a), z) for r, z in prof for a in np.linspace(0, 2 * math.pi, seg, endpoint=False)]; f = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(len(prof) - 1) for i in range(seg)]
    return obj(name, v, f, m, sharp=sharp)

def dial(at, s=.55, deg=30, rot=0):
    """The same knob the web pages draw, read from dial.obj."""
    parts, V, cur = [], [], None
    for ln in open(WORK + '/dial.obj'):
        if ln[0] == 'o': cur = [ln.split()[1], []]; parts.append(cur)
        elif ln[0] == 'v': V.append([float(x) for x in ln.split()[1:]])
        elif ln[0] == 'f': cur[1].append([int(x) - 1 for x in ln.split()[1:]])
    V = np.array(V); mm = {'wall': METAL(), 'shoulder': METAL(), 'face': FACE(), 'inlay': INLAY()}
    for name, fs in parts:
        fs = np.array(fs); ids, inv = np.unique(fs, return_inverse=True); p = V[ids]; q, back = np.unique(np.round(p, 4), axis=0, return_inverse=True); f = back.reshape(-1)[inv.reshape(-1)].reshape(-1, 3); f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        put(obj('dial-' + name, q, f.tolist(), mm[name], sharp=26), at, rot - deg, s)

def sheet(tex, at, rot=0, w=2.6, curl=.03, crease=0., n=90, seed=1, tag='p', lift=(1, 1, 1, 1)):
    """One page. curl lifts the corners, crease gives it the folds of a page that was thrown away and opened again."""
    h = w * 1600 / 1240; r = np.random.default_rng(seed); u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, int(n * 1.29))); x, y = (u - .5) * w, (v - .5) * h; z = np.zeros_like(x)
    for (cx, cy), k in zip(((0, 0), (1, 0), (1, 1), (0, 1)), lift): d = np.hypot(u - cx, (v - cy) * 1.29); z += curl * k * np.clip(1 - d / .62, 0, 1) ** 2.2
    if crease:
        for _ in range(46): a = r.uniform(0, math.pi); d = r.uniform(-1.5, 1.5); q = x * math.cos(a) + y * math.sin(a) - d; z += crease * r.choice([-1, 1]) * np.abs(q) * np.exp(-np.abs(q) * r.uniform(.4, 1.6)) * r.uniform(.4, 1)
        z -= z.min(); z = np.minimum(z, .5)
    m = x.shape[1]; k = x.shape[0]; f = [(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i) for j in range(k - 1) for i in range(m - 1)]
    o = obj('sheet', np.c_[x.ravel(), y.ravel(), z.ravel()], f, PAPER(tex, tag), uv=np.c_[u.ravel(), v.ravel()], sharp=14 if crease else None)
    s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness = .008; s.offset = 1; return put(o, at, rot)

def ball(at, r=.55, seed=3, squash=.86):
    """A crumpled page: a sphere folded in on itself along random planes, which is what a fist does to paper."""
    import bmesh
    g = np.random.default_rng(seed); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1); p = np.array([v.co for v in bm.verts]); f = [[v.index for v in t.verts] for t in bm.faces]; bm.free()
    for k in range(150):
        n = g.normal(size=3); n /= np.linalg.norm(n); far = (p @ n).max(); d = far * (1 - g.uniform(.05, .3) * (1 if k < 60 else .5)); e = np.maximum(0, p @ n - d); p -= 1.75 * e[:, None] * n
    p -= p.mean(0); p /= np.abs(p).max(); p[:, 2] *= squash; p *= r; p[:, 2] -= p[:, 2].min()
    return put(obj('ball', p, f, PAPER(None, 'b'), sharp=20), at, g.uniform(0, 360))

def pencil(at, rot, L=3.9):
    r = .092; hexa = [(r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 6, endpoint=False) + math.pi / 6]
    P = Polygon(hexa).buffer(-.012).buffer(.012, quad_segs=6); ring = list(P.exterior.coords)[:-1]; n = len(ring)
    v = [(0, x, y) for x, y in ring] + [(L, x, y) for x, y in ring]; f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1]]
    a = obj('pencil', v, f, mat('lacquer', '#2C6617' if not DESK else '#171E15', .22, coat=.6), sharp=30)
    k = 48; cone = [(L + t * .42, (r * 1.02 * (1 - t) + .02 * t) * math.cos(q), (r * 1.02 * (1 - t) + .02 * t) * math.sin(q)) for t in (0, 1) for q in np.linspace(0, 2 * math.pi, k, endpoint=False)]
    b = obj('wood', cone, [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], mat('wood', '#D9BC8E', .7))
    tip = [(L + .30 + t * .16, (.0405 * (1 - t) + .004 * t) * math.cos(q), (.0405 * (1 - t) + .004 * t) * math.sin(q)) for t in (0, 1) for q in np.linspace(0, 2 * math.pi, k, endpoint=False)]
    c = obj('lead', tip, [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], mat('lead', '#2a2b29', .35, .3))
    for o in (a, b, c): put(o, (at[0], at[1], r * .87), rot)

# ---------- desk, light, camera ----------
def ground(): 
    if DESK: m = mat('desk', '#1B3A17', .62, bump=.14, scale=34, coat=.0, uneven=.08)
    else: m = mat('desk', '#EFEDE6', .9, bump=.05, scale=90)
    obj('ground', [(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], m, smooth=False)
def area(at, to, size, power, color='#ffffff', sy=None, vis=True):
    d = bpy.data.lights.new('a', 'AREA'); d.energy = power; d.color = lin(color)[:3]; d.shape = 'RECTANGLE'; d.size = size; d.size_y = sy or size; o = bpy.data.objects.new('a', d); C.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o
def sun(az, el, power, color, soft):
    d = bpy.data.lights.new('s', 'SUN'); d.energy = power; d.color = lin(color)[:3]; d.angle = math.radians(soft); o = bpy.data.objects.new('s', d); C.objects.link(o); a, e = math.radians(az), math.radians(el); o.rotation_euler = Vector((-math.cos(e) * math.cos(a), -math.cos(e) * math.sin(a), -math.sin(e))).to_track_quat('-Z', 'Y').to_euler()
def world(color, k): w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = lin(color); b.inputs[1].default_value = k
def lights(az=140, el=34):
    if DESK: world('#9db594', .3); area((-6.5, 6.5, 8), (0, 0, 0), 3.4, 1850, '#fffaf4'); area((7, 3, 6), (0, 0, 0), 5, 170, '#e6f4e0'); area((0, 9, 3.2), (0, 0, 0), 9, 260, '#ffffff', 1.4)
    else: world('#ffffff', .62); sun(az, el, 3.5, '#fff6e8', 2.4); area((7, 5, 6), (0, 0, 0), 5, 120, '#ffffff'); area((0, 9, 3), (0, 0, 0), 9, 110, '#ffffff', 1.4)
def camera(to, dist, el, az=-90, lens=70, f=None, focus=None):
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); C.objects.link(o); a, e = math.radians(az), math.radians(el); o.location = Vector(to) + dist * Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))); o.rotation_euler = (Vector(to) - o.location).to_track_quat('-Z', 'Y').to_euler(); S.camera = o
    if f: c.dof.use_dof = True; c.dof.aperture_fstop = f; c.dof.focus_distance = (Vector(focus or to) - o.location).length

T = lambda n: SHEETS + n + '.png'
def before():
    sheet(T('draft'), (-.45, .1, .01), 6, crease=.05, curl=.05, seed=5, tag='d'); sheet(T('scrap'), (-3.75, .75, 0), -17, crease=.12, curl=.1, seed=9, tag='s'); sheet(T('scrap'), (3.75, 1.15, 0), 27, crease=.13, curl=.1, seed=14, tag='s2')
    for x, y, r, k in ((3.05, -1.75, .62, 3), (-2.45, -1.95, .55, 8), (4.75, -1.25, .48, 12), (-5.0, -1.45, .6, 17), (1.7, 2.35, .5, 23), (-2.0, 2.6, .46, 31), (6.0, .35, .55, 37), (-6.15, 1.0, .5, 41)): ball((x, y, 0), r, k)
    pencil((1.4, .95), -76, 2.45)
    camera((0, .02, 0), 17.6, 66, lens=72)
def after():
    for k, n in enumerate(('final', 'firm', 'follow', 'nudge')): sheet(T(n), (-.45 + rng.normal(0, .012), .1 + rng.normal(0, .012), .012 * k), rng.normal(0, .5), curl=.004, tag=n, n=30)
    sheet(T('list'), (-.45, .1, .05), 0, curl=.02, tag='l', lift=(.3, 1, .5, .3), n=60); dial((-.45, -.92, .062), .56); pencil((1.62, -1.55), 90, 2.5)
    camera((0, .02, 0), 17.6, 66, lens=72)
def key():
    shaft = box(.7, -.165, 3.45, .165).buffer(-.05).buffer(.05); teeth = unary_union([box(2.5, -.6, 2.77, 0), box(2.96, -.49, 3.24, 0), box(2.5, -.36, 3.24, 0)]).buffer(-.03).buffer(.03)
    k = plate('key', unary_union([shaft, teeth]), .2, METAL(), .035); r = plate('collar', unary_union([box(.98, -.26, 1.14, .26), box(1.27, -.22, 1.38, .22)]).buffer(.03), .27, METAL(), .03, -.035); at = (-1.1, .78, .02)
    for o in (k, r): put(o, (at[0], at[1], .07), -36)
    dial(at, .98)
    camera((.12, .02, .1), 12.4, 52, lens=72, f=5.6, focus=(-.6, .4, .1))
def tray():
    m = METAL(); a, b = rrect(3.2, 4.0, .3), rrect(3.05, 3.85, .23); plate('base', a, .07, m, .02); plate('wall', a.difference(b), .5, m, .03, .03)
    for k in range(5): sheet(T('list' if k == 4 else ('final', 'firm', 'follow', 'nudge')[k]), (rng.normal(0, .02), rng.normal(0, .03), .09 + .05 * k), rng.normal(0, .9) if k < 4 else -2.2, curl=.05, tag=str(k), n=50)
    dial((.42, -.95, .32), .52)
    camera((0, -.12, .1), 12.4, 54, az=-74, lens=70, f=6.3, focus=(-.3, .6, .3))
def stamp():
    sheet(T('stamped'), (-.35, .6, 0), 8, w=3.5, curl=.03, tag='t'); m = METAL(); at = Vector((1.2, -1.42, .012)); base = plate('rubber', rrect(2.05, .92, .14), .1, mat('rubber', '#171E15', .7), .02); body = plate('body', rrect(2.12, .99, .17), .3, m, .06, .09)
    neck = lathe('neck', [(.62, .37), (.6, .4), (.42, .46), (.27, .6), (.215, .82), (.23, 1.0), (.33, 1.12), (.5, 1.17)], m)
    for o in (base, body, neck): put(o, at, 9)
    dial(at + Vector((0, 0, 1.16)), .6)
    camera((.47, -.88, .3), 14.2, 46, az=-82, lens=74, f=5.6, focus=(.7, -.9, .8))
def receipt():
    w, L, n = 1.9, 5.4, 220; s = np.linspace(0, 1, n); x, z, a = [0.], [0.], 0; up = lambda t: 5.4 * max(0, t - .77) ** 1.35 * 8
    for i in range(1, n): t = s[i]; a = up(t); x.append(x[-1] + L / n * math.cos(a)); z.append(z[-1] + L / n * math.sin(a))
    zz = 26; v, uv, f = [], [], []
    for i in range(n):
        for j in range(zz + 1): e = (.045 * (j % 2)) if i == 0 else 0; v.append(((j / zz - .5) * w, x[i] - 2.35 - e, z[i] + .012)); uv.append((j / zz, s[i]))
    f = [(i * (zz + 1) + j, i * (zz + 1) + j + 1, (i + 1) * (zz + 1) + j + 1, (i + 1) * (zz + 1) + j) for i in range(n - 1) for j in range(zz)]
    o = obj('receipt', v, f, PAPER(T('receipt'), 'r'), uv=uv); o.modifiers.new('t', 'SOLIDIFY').thickness = .008; put(o, (-.1, -.05, 0), 14); dial((.62, -1.72, .02), .5)
    camera((0, -.1, .3), 12.2, 52, az=-86, lens=72, f=6.3, focus=(0, -.4, .1))

ground(); lights(*({'key': (150, 36), 'tray': (140, 31), 'stamp': (128, 35), 'receipt': (112, 23)}.get(scene_name, (140, 34)))); globals()[scene_name]()
S.render.engine = 'CYCLES'; c = S.cycles; c.device = 'CPU'; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = 6; c.diffuse_bounces = 3; c.glossy_bounces = 4; c.sample_clamp_indirect = 6; c.caustics_reflective = False; c.denoising_quality = 'BALANCED'; c.use_auto_tile = True; c.tile_size = 1024
S.view_settings.view_transform = 'Khronos PBR Neutral'; S.view_settings.look = 'None'; S.render.resolution_x, S.render.resolution_y = W, H; S.render.filepath = out; S.render.image_settings.file_format = 'PNG'; S.render.threads_mode = 'AUTO'
if len(sys.argv) > 7:  # render a vertical band only, "0.0:0.52", so big pictures fit in little memory. join.py puts the bands together.
    a, b = map(float, sys.argv[7].split(':')); S.render.use_border = S.render.use_crop_to_border = True; S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = a, b, 0, 1
bpy.ops.render.render(write_still=True)
