"""Small UML drawing toolkit: writes SVG in the style of the RAD figures and renders PNG with headless Chromium."""
import html, math, os, subprocess, tempfile
from PIL import Image, ImageChops

INK = '#2c3e5c'
HEAD = '#e6ecf4'
SOFT = '#f4f7fb'
TXT = '#1f2d3d'
GREY = '#5b6675'
FONT = "Inter, 'Segoe UI', Arial, sans-serif"
# Chromium or Chrome that renders the SVG to PNG, e.g. the one installed by `npx playwright install chromium`
CHROME = os.environ.get('PLMS_CHROME', os.path.join(os.path.expanduser('~'), 'AppData', 'Local', 'ms-playwright',
                                                    'chromium-1254', 'chrome-win64', 'chrome.exe'))

LINE = 17      # height of a text line in a compartment
PAD = 6        # vertical padding of a compartment


def esc(s):
    return html.escape(str(s), quote=True)


class Box:
    def __init__(self, x, y, w, h):
        self.x, self.y, self.w, self.h = x, y, w, h

    def pt(self, side, t=0.5):
        x, y, w, h = self.x, self.y, self.w, self.h
        if side == 'n': return (x + w * t, y)
        if side == 's': return (x + w * t, y + h)
        if side == 'w': return (x, y + h * t)
        if side == 'e': return (x + w, y + h * t)
        if side == 'c': return (x + w / 2, y + h / 2)
        raise ValueError(side)

    @property
    def cx(self): return self.x + self.w / 2

    @property
    def cy(self): return self.y + self.h / 2

    @property
    def r(self): return self.x + self.w

    @property
    def b(self): return self.y + self.h


class Diagram:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.back = []   # packages, frames (drawn first)
        self.mid = []    # edges
        self.front = []  # boxes
        self.top = []    # labels above everything
        self.boxes = {}

    # ---------------------------------------------------------------- text
    def text(self, x, y, s, size=13, anchor='start', weight='normal', italic=False, color=TXT, layer=None, family=None):
        st = 'font-style:italic;' if italic else ''
        (layer if layer is not None else self.top).append(
            f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" text-anchor="{anchor}" font-weight="{weight}" '
            f'fill="{color}" style="{st}" font-family="{family or FONT}">{esc(s)}</text>')

    def label(self, x, y, s, size=12, anchor='middle', color=GREY, italic=True, bg=True):
        """Edge label with a white background so that it stays readable over lines."""
        if bg:
            w = text_width(s, size) + 6
            xx = x - w / 2 if anchor == 'middle' else (x - 3 if anchor == 'start' else x - w + 3)
            self.top.append(f'<rect x="{xx:.1f}" y="{y - size + 1:.1f}" width="{w:.1f}" height="{size + 4}" fill="white" opacity="0.92"/>')
        self.text(x, y, s, size=size, anchor=anchor, italic=italic, color=color)

    # ---------------------------------------------------------------- class
    def cls(self, key, x, y, w, name, attrs=(), ops=(), stereo=None, abstract=False, fill=HEAD, ops_only=False,
            name_size=14, compact=False):
        """UML class: name compartment, attribute compartment, operation compartment (empty ones are drawn small)."""
        head_h = 30 + (14 if stereo else 0)
        a_h = (len(attrs) * LINE + 2 * PAD) if attrs else (0 if compact else 10)
        o_h = (len(ops) * LINE + 2 * PAD) if ops else (0 if compact else 10)
        if ops_only:
            a_h = 0
        h = head_h + a_h + o_h
        g = self.front
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="white" stroke="{INK}" stroke-width="1.6"/>')
        g.append(f'<path d="M{x + 3},{y} h{w - 6} a3,3 0 0 1 3,3 v{head_h - 3} h{-w} v{-(head_h - 3)} a3,3 0 0 1 3,-3 z" fill="{fill}"/>')
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="none" stroke="{INK}" stroke-width="1.6"/>')
        ty = y + 20
        if stereo:
            self.text(x + w / 2, y + 15, f'«{stereo}»', size=11, anchor='middle', color=GREY, layer=g)
            ty = y + 33
        self.text(x + w / 2, ty, name, size=name_size, anchor='middle', weight='bold', italic=abstract, layer=g)
        yy = y + head_h
        if not ops_only:
            g.append(f'<line x1="{x}" y1="{yy}" x2="{x + w}" y2="{yy}" stroke="{INK}" stroke-width="1.2"/>')
            for i, a in enumerate(attrs):
                self.text(x + 8, yy + PAD + 13 + i * LINE, a, size=12.5, layer=g)
            yy += a_h
        if ops or not compact:
            g.append(f'<line x1="{x}" y1="{yy}" x2="{x + w}" y2="{yy}" stroke="{INK}" stroke-width="1.2"/>')
        for i, o in enumerate(ops):
            self.text(x + 8, yy + PAD + 13 + i * LINE, o, size=12.5, layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def simple(self, key, x, y, w, name, stereo=None, h=None, fill=HEAD, italic=False, size=13.5, sub=None):
        """A class shown only with its name (details in another figure)."""
        h = h or (34 + (13 if stereo else 0) + (15 if sub else 0))
        g = self.front
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="{fill}" stroke="{INK}" stroke-width="1.6"/>')
        cy = y + h / 2 + 5
        if stereo:
            self.text(x + w / 2, y + 15, f'«{stereo}»', size=11, anchor='middle', color=GREY, layer=g)
            cy = y + 33 if not sub else y + 31
        elif sub:
            cy = y + 20
        self.text(x + w / 2, cy, name, size=size, anchor='middle', weight='bold', italic=italic, layer=g)
        if sub:
            self.text(x + w / 2, cy + 15, sub, size=11, anchor='middle', color=GREY, layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    # ---------------------------------------------------------------- package
    def pkg(self, key, x, y, w, h, name, stereo=None, fill=SOFT, tab_w=None, size=13.5, name_inside=False):
        full = f'«{stereo}» {name}' if (stereo and not name_inside) else name
        tab_w = tab_w or max(90, text_width(full, 12 if stereo else size) * 1.1 + 22)
        tab_h = 22
        g = self.back
        g.append(f'<path d="M{x},{y + tab_h} v{-tab_h} h{tab_w} v{tab_h}" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>')
        g.append(f'<rect x="{x}" y="{y + tab_h}" width="{w}" height="{h - tab_h}" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>')
        if name_inside:
            if stereo:
                self.text(x + 10, y + tab_h + 16, f'«{stereo}»', size=11, color=GREY, layer=g)
            self.text(x + 10, y + tab_h + (32 if stereo else 18), name, size=size, weight='bold', layer=g)
        else:
            if stereo:
                self.text(x + 8, y + 15, f'«{stereo}» {name}', size=12, weight='bold', layer=g)
            else:
                self.text(x + 8, y + 16, name, size=size, weight='bold', layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def small_pkg(self, key, x, y, w, name, sub=None, fill='white', h=None, size=13):
        """Package shown as a tab + body with the name in the body."""
        h = h or (44 if not sub else 58)
        tab_w = min(w * 0.45, 60)
        g = self.front
        g.append(f'<path d="M{x},{y + 10} v-10 h{tab_w} v10" fill="{HEAD}" stroke="{INK}" stroke-width="1.4"/>')
        g.append(f'<rect x="{x}" y="{y + 10}" width="{w}" height="{h - 10}" fill="{fill}" stroke="{INK}" stroke-width="1.4"/>')
        self.text(x + w / 2, y + 10 + (h - 10) / 2 + (5 if not sub else -2), name, size=size, anchor='middle', weight='bold', layer=g)
        if sub:
            self.text(x + w / 2, y + 10 + (h - 10) / 2 + 14, sub, size=10.5, anchor='middle', color=GREY, layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    # ---------------------------------------------------------------- deployment
    def node(self, key, x, y, w, h, name, stereo=None, depth=12, fill='white', size=13.5):
        g = self.back
        d = depth
        g.append(f'<path d="M{x},{y} l{d},{-d} h{w} v{h} l{-d},{d}" fill="{HEAD}" stroke="{INK}" stroke-width="1.5"/>')
        g.append(f'<path d="M{x + w},{y} l{d},{-d}" fill="none" stroke="{INK}" stroke-width="1.5"/>')
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>')
        yy = y + 17
        if stereo:
            for s in stereo if isinstance(stereo, (list, tuple)) else [stereo]:
                self.text(x + w / 2, yy, f'«{s}»', size=11, anchor='middle', color=GREY, layer=g)
                yy += 14
        self.text(x + w / 2, yy + 1, name, size=size, anchor='middle', weight='bold', layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def artifact(self, key, x, y, w, name, sub=None, h=None, stereo='artifact'):
        h = h or (40 if not sub else 54)
        g = self.front
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="white" stroke="{INK}" stroke-width="1.4"/>')
        ix, iy = x + w - 20, y + 6
        g.append(f'<path d="M{ix},{iy} h8 l4,4 v12 h-12 z M{ix + 8},{iy} v4 h4" fill="none" stroke="{INK}" stroke-width="1"/>')
        self.text(x + w / 2 - 6, y + 15, f'«{stereo}»', size=10.5, anchor='middle', color=GREY, layer=g)
        self.text(x + w / 2 - 6, y + 31, name, size=12.5, anchor='middle', weight='bold', layer=g)
        if sub:
            self.text(x + w / 2 - 6, y + 46, sub, size=10.5, anchor='middle', color=GREY, layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def component(self, key, x, y, w, h, name, sub=None, stereo='component', fill='white', size=13, back=False):
        g = self.back if back else self.front
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>')
        ix, iy = x + w - 22, y + 7
        g.append(f'<rect x="{ix}" y="{iy}" width="14" height="16" fill="white" stroke="{INK}" stroke-width="1"/>')
        g.append(f'<rect x="{ix - 4}" y="{iy + 3}" width="8" height="3.5" fill="white" stroke="{INK}" stroke-width="1"/>')
        g.append(f'<rect x="{ix - 4}" y="{iy + 9.5}" width="8" height="3.5" fill="white" stroke="{INK}" stroke-width="1"/>')
        yy = y + 18
        if stereo:
            self.text(x + 10, yy, f'«{stereo}»', size=10.5, color=GREY, layer=g)
            yy += 16
        self.text(x + 10, yy, name, size=size, weight='bold', layer=g)
        if sub:
            for i, s in enumerate(sub if isinstance(sub, (list, tuple)) else [sub]):
                self.text(x + 10, yy + 16 + i * 15, s, size=11, color=GREY, layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def lollipop(self, x, y, dx, dy, name, label_pos='above'):
        """Provided interface: a line from (x,y) by (dx,dy) ending in a circle."""
        ex, ey = x + dx, y + dy
        self.mid.append(f'<line x1="{x}" y1="{y}" x2="{ex}" y2="{ey}" stroke="{INK}" stroke-width="1.4"/>')
        self.front.append(f'<circle cx="{ex}" cy="{ey}" r="7" fill="white" stroke="{INK}" stroke-width="1.4"/>')
        if label_pos == 'above':
            self.label(ex, ey - 12, name, size=11.5, italic=False, color=TXT)
        elif label_pos == 'below':
            self.label(ex, ey + 22, name, size=11.5, italic=False, color=TXT)
        elif label_pos == 'right':
            self.label(ex + 12, ey + 4, name, size=11.5, italic=False, color=TXT, anchor='start')
        else:
            self.label(ex - 12, ey + 4, name, size=11.5, italic=False, color=TXT, anchor='end')
        return (ex, ey)

    def socket(self, x, y, dx, dy, toward):
        """Required interface: a line ending in a half circle that opens toward the provided ball."""
        ex, ey = x + dx, y + dy
        self.mid.append(f'<line x1="{x}" y1="{y}" x2="{ex}" y2="{ey}" stroke="{INK}" stroke-width="1.4"/>')
        ang = math.atan2(toward[1] - ey, toward[0] - ex)
        r = 11
        a1, a2 = ang - math.pi / 2, ang + math.pi / 2
        cx, cy = ex + math.cos(ang) * r, ey + math.sin(ang) * r
        p1 = (cx + r * math.cos(a1 + math.pi), cy + r * math.sin(a1 + math.pi))
        p2 = (cx + r * math.cos(a2 + math.pi), cy + r * math.sin(a2 + math.pi))
        self.front.append(f'<path d="M{p1[0]:.1f},{p1[1]:.1f} A{r},{r} 0 0 0 {p2[0]:.1f},{p2[1]:.1f}" fill="none" stroke="{INK}" stroke-width="1.4"/>')

    # ---------------------------------------------------------------- other shapes
    def note(self, x, y, w, lines, size=11.5, h=None):
        h = h or (len(lines) * 15 + 14)
        g = self.front
        g.append(f'<path d="M{x},{y} h{w - 12} l12,12 v{h - 12} h{-w} z" fill="#fffbea" stroke="{INK}" stroke-width="1.2"/>')
        g.append(f'<path d="M{x + w - 12},{y} v12 h12" fill="none" stroke="{INK}" stroke-width="1.2"/>')
        for i, l in enumerate(lines):
            self.text(x + 8, y + 18 + i * 15, l, size=size, layer=g)
        return Box(x, y, w, h)

    def frame(self, x, y, w, h, title):
        g = self.back
        tw = text_width(title, 12.5) + 22
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="{INK}" stroke-width="1.4"/>')
        g.append(f'<path d="M{x},{y + 22} h{tw - 8} l8,-8 v-14" fill="white" stroke="{INK}" stroke-width="1.2"/>')
        self.text(x + 7, y + 16, title, size=12.5, weight='bold', layer=g)

    def rect(self, x, y, w, h, fill='white', stroke=INK, dash=False, rx=0, layer='back', sw=1.3):
        d = ' stroke-dasharray="6 4"' if dash else ''
        (self.back if layer == 'back' else self.front).append(
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    # ---------------------------------------------------------------- edges
    def edge(self, pts, kind='assoc', label=None, lpos=None, m1=None, m2=None, m1pos=None, m2pos=None, lab_anchor='middle',
             dashed=None, color=INK):
        """kind: assoc | nav (open arrow at end) | dep (dashed, open arrow) | gen (hollow triangle) | real (dashed,
        hollow triangle) | comp (filled diamond at start) | aggr (hollow diamond at start) | msg."""
        if dashed is None:
            dashed = kind in ('dep', 'real')
        d = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts)
        dash = ' stroke-dasharray="7 5"' if dashed else ''
        self.mid.append(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="1.4"{dash}/>')
        (x1, y1), (x2, y2) = pts[-2], pts[-1]
        ang = math.atan2(y2 - y1, x2 - x1)
        if kind in ('nav', 'dep', 'compnav'):
            self._open_arrow(x2, y2, ang, color)
        if kind in ('gen', 'real'):
            self._triangle(x2, y2, ang)
        if kind in ('comp', 'aggr', 'compnav'):
            (sx, sy), (nx, ny) = pts[0], pts[1]
            self._diamond(sx, sy, math.atan2(sy - ny, sx - nx), filled=kind in ('comp', 'compnav'))
        if label:
            if lpos is None:
                # middle of the longest segment
                best = max(range(len(pts) - 1), key=lambda i: math.dist(pts[i], pts[i + 1]))
                (ax, ay), (bx, by) = pts[best], pts[best + 1]
                lpos = ((ax + bx) / 2, (ay + by) / 2 - 5)
            self.label(lpos[0], lpos[1], label, anchor=lab_anchor)
        if m1:
            self.label(*(m1pos or self._mpos(pts[0], pts[1])), m1, italic=False, color=TXT, size=12)
        if m2:
            self.label(*(m2pos or self._mpos(pts[-1], pts[-2])), m2, italic=False, color=TXT, size=12)

    def _mpos(self, p, q):
        ang = math.atan2(q[1] - p[1], q[0] - p[0])
        x = p[0] + math.cos(ang) * 16 - math.sin(ang) * 11
        y = p[1] + math.sin(ang) * 16 + math.cos(ang) * 11 + 4
        return (x, y)

    def _open_arrow(self, x, y, ang, color=INK):
        L, a = 12, 0.42
        p1 = (x - L * math.cos(ang - a), y - L * math.sin(ang - a))
        p2 = (x - L * math.cos(ang + a), y - L * math.sin(ang + a))
        self.mid.append(f'<path d="M{p1[0]:.1f},{p1[1]:.1f} L{x:.1f},{y:.1f} L{p2[0]:.1f},{p2[1]:.1f}" fill="none" stroke="{color}" stroke-width="1.4"/>')

    def _filled_arrow(self, x, y, ang):
        L, a = 11, 0.38
        p1 = (x - L * math.cos(ang - a), y - L * math.sin(ang - a))
        p2 = (x - L * math.cos(ang + a), y - L * math.sin(ang + a))
        self.mid.append(f'<path d="M{p1[0]:.1f},{p1[1]:.1f} L{x:.1f},{y:.1f} L{p2[0]:.1f},{p2[1]:.1f} z" fill="{INK}" stroke="{INK}" stroke-width="1"/>')

    def _triangle(self, x, y, ang):
        L, a = 15, 0.48
        p1 = (x - L * math.cos(ang - a), y - L * math.sin(ang - a))
        p2 = (x - L * math.cos(ang + a), y - L * math.sin(ang + a))
        self.top.append(f'<path d="M{p1[0]:.1f},{p1[1]:.1f} L{x:.1f},{y:.1f} L{p2[0]:.1f},{p2[1]:.1f} z" fill="white" stroke="{INK}" stroke-width="1.4"/>')

    def _diamond(self, x, y, ang, filled):
        L, W = 20, 7
        bx, by = x - L * math.cos(ang), y - L * math.sin(ang)
        mx, my = x - L / 2 * math.cos(ang), y - L / 2 * math.sin(ang)
        px, py = -math.sin(ang) * W, math.cos(ang) * W
        self.top.append(f'<path d="M{x:.1f},{y:.1f} L{mx + px:.1f},{my + py:.1f} L{bx:.1f},{by:.1f} L{mx - px:.1f},{my - py:.1f} z" '
                        f'fill="{INK if filled else "white"}" stroke="{INK}" stroke-width="1.3"/>')

    # ---------------------------------------------------------------- behaviour diagrams
    def state(self, key, x, y, w, h, name, body=None, fill=HEAD):
        g = self.front
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>')
        if body:
            g.append(f'<line x1="{x}" y1="{y + 26}" x2="{x + w}" y2="{y + 26}" stroke="{INK}" stroke-width="1"/>')
            self.text(x + w / 2, y + 18, name, size=13, anchor='middle', weight='bold', layer=g)
            for i, l in enumerate(body):
                self.text(x + 8, y + 42 + i * 15, l, size=11.5, layer=g)
        else:
            self.text(x + w / 2, y + h / 2 + 5, name, size=13, anchor='middle', weight='bold', layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def initial(self, key, x, y):
        self.front.append(f'<circle cx="{x}" cy="{y}" r="8" fill="{INK}"/>')
        b = Box(x - 8, y - 8, 16, 16)
        self.boxes[key] = b
        return b

    def final(self, key, x, y):
        self.front.append(f'<circle cx="{x}" cy="{y}" r="10" fill="white" stroke="{INK}" stroke-width="1.5"/>')
        self.front.append(f'<circle cx="{x}" cy="{y}" r="6" fill="{INK}"/>')
        b = Box(x - 10, y - 10, 20, 20)
        self.boxes[key] = b
        return b

    def decision(self, key, x, y, r=14):
        self.front.append(f'<path d="M{x},{y - r} L{x + r},{y} L{x},{y + r} L{x - r},{y} z" fill="white" stroke="{INK}" stroke-width="1.4"/>')
        b = Box(x - r, y - r, 2 * r, 2 * r)
        self.boxes[key] = b
        return b

    def bar(self, key, x, y, w, h=6, vertical=False):
        if vertical:
            self.front.append(f'<rect x="{x}" y="{y}" width="{h}" height="{w}" fill="{INK}"/>')
            b = Box(x, y, h, w)
        else:
            self.front.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{INK}"/>')
            b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def action(self, key, x, y, w, h, lines, fill='white'):
        lines = lines if isinstance(lines, (list, tuple)) else [lines]
        g = self.front
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>')
        y0 = y + h / 2 - (len(lines) - 1) * 7.5 + 4.5
        for i, l in enumerate(lines):
            self.text(x + w / 2, y0 + i * 15, l, size=12.5, anchor='middle', layer=g)
        b = Box(x, y, w, h)
        self.boxes[key] = b
        return b

    def flow(self, pts, label=None, lpos=None, anchor='middle'):
        d = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts)
        self.mid.append(f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="1.4"/>')
        (x1, y1), (x2, y2) = pts[-2], pts[-1]
        self._open_arrow(x2, y2, math.atan2(y2 - y1, x2 - x1))
        if label:
            if lpos is None:
                best = max(range(len(pts) - 1), key=lambda i: math.dist(pts[i], pts[i + 1]))
                (ax, ay), (bx, by) = pts[best], pts[best + 1]
                lpos = ((ax + bx) / 2, (ay + by) / 2 - 5)
            self.label(lpos[0], lpos[1], label, anchor=anchor, italic=False, color=TXT, size=11.5)

    def actor(self, key, x, y, name, size=12.5):
        g = self.front
        s = INK
        g.append(f'<circle cx="{x}" cy="{y + 9}" r="9" fill="white" stroke="{s}" stroke-width="1.5"/>')
        g.append(f'<path d="M{x},{y + 18} v22 M{x - 15},{y + 26} h30 M{x},{y + 40} l-12,18 M{x},{y + 40} l12,18" fill="none" stroke="{s}" stroke-width="1.5"/>')
        self.text(x, y + 74, name, size=size, anchor='middle', weight='bold', layer=g)
        b = Box(x - 18, y, 36, 62)
        self.boxes[key] = b
        return b

    def usecase(self, key, cx, cy, rx, ry, lines):
        lines = lines if isinstance(lines, (list, tuple)) else [lines]
        g = self.front
        g.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{HEAD}" stroke="{INK}" stroke-width="1.5"/>')
        y0 = cy - (len(lines) - 1) * 7.5 + 4.5
        for i, l in enumerate(lines):
            self.text(cx, y0 + i * 15, l, size=12.5, anchor='middle', layer=g)
        b = Box(cx - rx, cy - ry, 2 * rx, 2 * ry)
        self.boxes[key] = b
        return b

    # ---------------------------------------------------------------- sequence diagrams
    def lifeline(self, key, x, y, w, name, bottom, stereo=None, actor=False):
        if actor:
            self.actor(key + '_a', x, y - 6, name)
            top = y + 74
        else:
            h = 40 if not stereo else 48
            self.simple(key + '_h', x - w / 2, y, w, name, stereo=stereo, h=h, size=12.5)
            top = y + h
        self.mid.append(f'<line x1="{x}" y1="{top}" x2="{x}" y2="{bottom}" stroke="{INK}" stroke-width="1.2" stroke-dasharray="6 5"/>')
        self.boxes[key] = Box(x, top, 0, bottom - top)
        return x

    def activation(self, x, y1, y2, offset=0):
        self.__dict__.setdefault('_bars', []).append((x, y1, y2, offset))
        self.front.append(f'<rect x="{x - 6 + offset}" y="{y1}" width="12" height="{y2 - y1}" fill="{HEAD}" stroke="{INK}" stroke-width="1.2"/>')

    def msg(self, x1, x2, y, text, reply=False, async_=False):
        """Drawn by finish_sequence(), when all activation bars are known."""
        self.__dict__.setdefault('_msgs', []).append((x1, x2, y, text, reply, async_))

    def finish_sequence(self):
        """Draws the messages; they start and end at the edge of an activation bar, not in its middle."""
        def edge_x(x, y, side):
            for bx, y1, y2, off in self.__dict__.get('_bars', []):
                if bx == x and y1 <= y <= y2:
                    return x + off + 6 * side
            return x
        for x1, x2, y, text, reply, async_ in self.__dict__.get('_msgs', []):
            side = 1 if x2 > x1 else -1
            a, b = edge_x(x1, y, side), edge_x(x2, y, -side)
            dash = ' stroke-dasharray="6 4"' if reply else ''
            self.mid.append(f'<line x1="{a}" y1="{y}" x2="{b}" y2="{y}" stroke="{INK}" stroke-width="1.3"{dash}/>')
            (self._open_arrow if reply or async_ else self._filled_arrow)(b, y, 0 if side > 0 else math.pi)
            if text:
                self.label((a + b) / 2, y - 6, text, size=11.5, italic=False, color=TXT)

    def selfmsg(self, x, y, text, h=22, w=28):
        self.mid.append(f'<path d="M{x},{y} h{w} v{h} h{-w + 6}" fill="none" stroke="{INK}" stroke-width="1.3"/>')
        self._filled_arrow(x, y + h, math.pi)
        self.label(x + w + 6, y + h / 2 + 4, text, size=11.5, italic=False, color=TXT, anchor='start')

    def fragment(self, x, y, w, h, op, guard=None, divider=None, guard2=None):
        g = self.back
        g.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="{INK}" stroke-width="1.2"/>')
        tw = text_width(op, 12) + 18
        g.append(f'<path d="M{x},{y + 20} h{tw - 7} l7,-7 v-13" fill="white" stroke="{INK}" stroke-width="1.1"/>')
        self.text(x + 6, y + 15, op, size=12, weight='bold', layer=g)
        if guard:
            self.text(x + tw + 8, y + 15, guard, size=11.5, color=TXT, layer=g)
        if divider:
            g.append(f'<line x1="{x}" y1="{divider}" x2="{x + w}" y2="{divider}" stroke="{INK}" stroke-width="1.1" stroke-dasharray="6 4"/>')
            if guard2:
                self.text(x + 8, divider + 15, guard2, size=11.5, color=TXT, layer=g)

    # ---------------------------------------------------------------- output
    def svg(self):
        body = '\n'.join(self.back + self.mid + self.front + self.top)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}">'
                f'<rect width="100%" height="100%" fill="white"/>{body}</svg>')

    def render(self, path, scale=2, crop=True):
        svg = self.svg()
        with open(path.replace('.png', '.svg'), 'w', encoding='utf8') as f:
            f.write(svg)
        page = (f'<!doctype html><html><head><meta charset="utf-8"><style>html,body{{margin:0;padding:0;background:#fff}}'
                f'</style></head><body>{svg}</body></html>')
        tmp = os.path.join(tempfile.gettempdir(), 'uml_render.html')
        with open(tmp, 'w', encoding='utf8') as f:
            f.write(page)
        out = os.path.abspath(path)
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--force-device-scale-factor={scale}',
                        f'--window-size={self.w},{self.h}', '--default-background-color=ffffffff',
                        f'--screenshot={out}', 'file:///' + tmp.replace('\\', '/')], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
        if crop:
            im = Image.open(out).convert('RGB')
            bg = Image.new('RGB', im.size, (255, 255, 255))
            bbox = ImageChops.difference(im, bg).getbbox()
            if bbox:
                m = 12 * scale
                bbox = (max(0, bbox[0] - m), max(0, bbox[1] - m), min(im.width, bbox[2] + m), min(im.height, bbox[3] + m))
                im = im.crop(bbox)
            im.save(out)
        return out


_W = {}


def text_width(s, size=13):
    """Rough width of a text in the diagram font."""
    w = 0
    for ch in str(s):
        if ch in 'il.,:;|!\'': w += 0.30
        elif ch in 'fjtrI()[] ': w += 0.36
        elif ch in 'mwMW': w += 0.86
        elif ch.isupper(): w += 0.66
        elif ch.isdigit(): w += 0.58
        else: w += 0.54
    return w * size
