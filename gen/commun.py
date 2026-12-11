"""Le Bon Permis - ce qui est commun aux générateurs de planches : lecture du dossier, plan de situation, fond du plan de masse, photos.
Utilisé par volume.py, terrasse.py et existant.py (abri.py, cloture.py et piscine.py gardent leur propre copie)."""
import json, math, os, sys, textwrap
import numpy as np
from shapely.geometry import Polygon as SP, LineString, box
from shapely.ops import nearest_points, polylabel
from planche import Planche, ZONE, ENCRE, GRIS, ROUGE, LW_COUPE, LW_VUE, LW_FIN, LW_TRES_FIN

fr = lambda x, d=2: f'{x:.{d}f}'.replace('.', ',')
VERT = '#2f7d4f'
D = sys.argv[1]
d = json.load(open(os.path.join(D, 'projet.json')))
T = json.load(open(os.path.join(D, 'terrain.json')))
OUT = os.path.join(D, 'sortie'); os.makedirs(OUT, exist_ok=True)
c0 = d['origine_lonlat']; mLat = 111320.0; mLon = 111320.0 * math.cos(math.radians(c0[1]))
M = lambda q: ((q[0] - c0[0]) * mLon, (q[1] - c0[1]) * mLat)
RING = [M(q) for q in T['parcelle']['geometrie']['coordinates'][0][0]]
if len(RING) > 1 and math.dist(RING[0], RING[-1]) < 0.01:
    RING = RING[:-1]
SPARC = SP(RING)
BATS = [(b, [M(q) for q in b['contour']]) for b in T['batiments']]
VOIS = [[M(q) for q in v['contour']] for v in T['voisines']]
SUR = [t for t in BATS if t[0]['surParcelle']]
SEGS = [(RING[i], RING[(i + 1) % len(RING)]) for i in range(len(RING))]
REGUL = bool(d.get('regularisation'))
DP = d.get('dossier') == 'DP'
PFX = 'DPC' if DP else 'PCMI'
CODES_DP = {'PCMI1': 'DPC1', 'PCMI2': 'DPC2', 'PCMI3': 'DPC3', 'PCMI5': 'DPC4', 'PCMI7-8': 'DPC7-8'}


def planche(code, titre, ech, sous=''):
    return Planche(CODES_DP[code] if DP else code, titre, ech, d, sous_titre=sous)


def fin(pl, code):
    pl.enregistrer(os.path.join(OUT, code))


def distances(forme, sauf=None):
    """Distances de l'ouvrage aux côtés de la parcelle (triées) et à la construction existante la plus proche (None s'il n'y en a pas)."""
    dist = sorted([(forme.distance(LineString(s)), s) for s in SEGS if math.dist(*s) > 1], key=lambda t: t[0])
    autres = [SP(p).buffer(0) for b, p in SUR if sauf is None or b.get('id') != sauf]
    return dist, (min([forme.distance(g) for g in autres]) if autres else None)


def situation():
    pl = planche('PCMI1', 'Plan de situation', 'voir vues', 'Localisation du terrain dans la commune')
    x0, y0, x1, y1 = ZONE
    h = y1 - y0 - 30
    for s, (x, w) in zip(d['situation'], [(x0 + 4, 190), (x0 + 206, 150)]):
        pl.image(os.path.join(D, s['fichier']), x, y0 + 14, w, h)
        px, py = x + w / 2, y0 + 14 + h / 2
        pl.cercle((px, py), 5, ec=ROUGE, lw=LW_COUPE * 1.4, z=30)
        pl.texte(px + 7, py + 4, 'Terrain du projet', 2.2, gras=True, couleur=ROUGE, z=30, bbox=dict(fc='white', ec='none', pad=1.2, alpha=0.85))
        pl.titre_vue(x, y0 + 14 + h + 6, s['titre'], s['echelle'])
        metres, den = s['barre']
        pl.barre_echelle(x, y0 + 6, metres, 1000.0 / den, pas=metres / 5)
        pl.nord(x + w - 8, y0 + 14 + h - 12)
    pl.texte(x0 + 4, y0 + 1, d['situation_source'], 1.6, couleur=GRIS)
    fin(pl, 'PCMI1')


class Masse:
    """Fond du plan de masse : terrain, constructions, voisins. L'ouvrage est dessiné par l'appelant avec pol / lig / P."""
    COL = 112

    def __init__(self, sous, marques=()):
        fen = self.fen = d['fenetre']; self.ech = d.get('echelle_masse', 250); k = self.k = 1000.0 / self.ech
        pl = self.pl = planche('PCMI2', 'Plan de masse', f'1/{self.ech}', sous)
        x0, y0, x1, y1 = ZONE
        self.w, self.h = (fen[2] - fen[0]) * k, (fen[3] - fen[1]) * k
        self.ox, self.oy = x0 + (x1 - x0 - self.COL - self.w) / 2, y0 + (y1 - y0 - self.h) / 2 + 3
        self.clip = box(self.ox, self.oy, self.ox + self.w, self.oy + self.h)
        pl.rect(self.ox, self.oy, self.w, self.h, lw=LW_TRES_FIN, ec=GRIS)
        for v in VOIS:
            self.lig(v + v[:1], lw=LW_FIN, c=GRIS)
        self.pol(RING, fc='#f4f7f1', ec='none', lw=0, z=4)
        self.lig(RING + RING[:1], lw=LW_COUPE, c=ENCRE, ls=(0, (10, 2.5, 2, 2.5)), z=15)
        for b, pts in BATS:
            m = b['surParcelle'] and b.get('id') in marques
            self.pol(pts, fc='#f1c9c4' if m else '#b9bfc6' if b['surParcelle'] else '#e3e5e8', ec=ROUGE if m else ENCRE if b['surParcelle'] else GRIS,
                     lw=LW_COUPE if b['surParcelle'] else LW_FIN, z=18 if b['surParcelle'] else 9)
        if SUR:
            cm = SP(max(SUR, key=lambda t: t[0]['emprise'])[1]).representative_point()
            pl.texte(*self.P((cm.x, cm.y)), 'MAISON\nEXISTANTE', 1.7, ha='center', va='center', z=24, bbox=dict(fc='white', ec='none', pad=0.8, alpha=0.9), linespacing=1.4)

    def P(self, q):
        return (self.ox + (q[0] - self.fen[0]) * self.k, self.oy + (q[1] - self.fen[1]) * self.k)

    def pol(self, pts, **kw):
        g = SP([self.P(q) for q in pts]).buffer(0).intersection(self.clip)
        for hh in getattr(g, 'geoms', [g]):
            if hh.geom_type == 'Polygon' and not hh.is_empty:
                self.pl.poly(list(hh.exterior.coords), **kw)

    def lig(self, pts, **kw):
        g = LineString([self.P(q) for q in pts]).intersection(self.clip)
        for hh in getattr(g, 'geoms', [g]):
            if hh.geom_type == 'LineString' and not hh.is_empty:
                self.pl.ligne(list(hh.coords), **kw)

    def cotes_distances(self, forme, dist, dmaison, sauf=None):
        for dd, s in dist[:2]:
            p1, p2 = nearest_points(forme, LineString(s))
            if dd > 0.3:
                self.pl.cote(self.P((p1.x, p1.y)), self.P((p2.x, p2.y)), 0, fr(dd), c=ROUGE, z=26)
        autres = [SP(p).buffer(0) for b, p in SUR if sauf is None or b.get('id') != sauf]
        if autres and dmaison and dmaison > 0.3:
            p1, p2 = nearest_points(forme, min(autres, key=lambda g: forme.distance(g)))
            self.pl.cote(self.P((p1.x, p1.y)), self.P((p2.x, p2.y)), 0, fr(dmaison), c=GRIS, z=26)

    def habillage(self, eviter=None):
        """Libellé de la parcelle, nom de la voie, prises de vue, nord, barre d'échelle."""
        pl, P, fen, clip = self.pl, self.P, self.fen, self.clip
        libre = SPARC.buffer(-3)
        if eviter is not None:
            libre = libre.difference(eviter.buffer(4))
        for _, pts in SUR:
            libre = libre.difference(SP(pts).buffer(3))
        vue = libre.intersection(box(fen[0] + 6, fen[1] + 5, fen[2] - 6, fen[3] - 5))
        libre = vue if not vue.is_empty else libre
        if not libre.is_empty:
            if libre.geom_type != 'Polygon':
                libre = max(libre.geoms, key=lambda g: g.area)
            cp = polylabel(libre, 0.2)
            pl.texte(*P((cp.x, cp.y)), f"PARCELLE {d['parcelle']}\n{d['surface_terrain']:,} m²".replace(',', ' '), 2.1, gras=True, couleur=GRIS, ha='center', va='center', z=14, linespacing=1.4)
        v = d['voie']
        if clip.contains(box(P(v['pos'])[0] - 1, P(v['pos'])[1] - 1, P(v['pos'])[0] + 1, P(v['pos'])[1] + 1)):
            pl.texte(*P(v['pos']), v['texte'], 2.0, couleur=GRIS, ha='center', va='center', rot=v.get('rot', 0), z=14)
        for ph in d['photos']:
            S, V = np.array(P(ph['pos'])), np.array(P(ph['vise']))
            if np.linalg.norm(V - S) < 1e-6 or not clip.contains(box(S[0] - 1, S[1] - 1, S[0] + 1, S[1] + 1)):
                continue
            dv = (V - S) / np.linalg.norm(V - S)
            for sgn in (-1, 1):
                an = math.radians(22 * sgn); R = np.array([[math.cos(an), -math.sin(an)], [math.sin(an), math.cos(an)]])
                pl.ligne([S, S + R @ dv * 14], lw=LW_FIN, c=VERT, z=28)
            pl.cercle(S, 1.2, fc=VERT, ec='none', lw=0, z=28)
            pl.texte(S[0] - dv[0] * 6, S[1] - dv[1] * 6, PFX + ph['code'], 1.9, gras=True, couleur=VERT, ha='center', va='center', z=28, bbox=dict(fc='white', ec='none', pad=0.6))
        pl.nord(self.ox + self.w - 10, self.oy + self.h - 14)
        pl.barre_echelle(self.ox, self.oy - 8, 20 if self.ech <= 250 else 50, self.k, pas=5 if self.ech <= 250 else 10)

    def colonne(self, legende, titre, lignes, notes):
        """Colonne de droite : légende propre à l'ouvrage [(dessin, texte)], puis légende commune, tableau de chiffres, notes."""
        pl = self.pl; x0, y0, x1, y1 = ZONE; col = self.COL
        x = x1 - col + 6; y = y1 - 4
        pl.texte(x, y, 'LÉGENDE', 2.2, gras=True); y -= 7
        for kw, t in legende:
            pl.rect(x, y - 1, 9, 4.5, **kw); pl.texte(x + 12, y, t, 1.8); y -= 7
        pl.rect(x, y - 1, 9, 4.5, fc='#b9bfc6', ec=ENCRE, lw=LW_VUE); pl.texte(x + 12, y, 'Construction existante conservée', 1.8); y -= 7
        pl.rect(x, y - 1, 9, 4.5, fc='#e3e5e8', ec=GRIS, lw=LW_VUE); pl.texte(x + 12, y, 'Bâti voisin (IGN BD TOPO)', 1.8); y -= 7
        pl.ligne([(x, y + 1.2), (x + 9, y + 1.2)], lw=LW_COUPE, ls=(0, (10, 2.5, 2, 2.5))); pl.texte(x + 12, y, 'Limite de la parcelle (cadastre)', 1.8); y -= 7
        pl.ligne([(x + 1, y + 1.2), (x + 9, y + 3.2)], lw=LW_FIN, c=VERT); pl.ligne([(x + 1, y + 1.2), (x + 9, y - 0.8)], lw=LW_FIN, c=VERT)
        pl.texte(x + 12, y, 'Prise de vue photographique', 1.8); y -= 11
        pl.texte(x, y, titre, 2.2, gras=True); y -= 6
        y = tableau(pl, x, y, lignes, col - 10) - 6
        pl.texte(x, y, 'IMPLANTATION', 2.2, gras=True); y -= 6
        liste(pl, x, y, notes, 70)


def tableau(pl, x, y, lignes, larg):
    for a, b in lignes:
        pl.texte(x, y, a, 1.7, couleur=GRIS); pl.texte(x + larg, y, b, 1.7, ha='right')
        pl.ligne([(x, y - 1.6), (x + larg, y - 1.6)], lw=LW_TRES_FIN, c='#d5d9de'); y -= 5
    return y


def liste(pl, x, y, notes, larg, couleur=ENCRE):
    for t in notes:
        for i, ll in enumerate(textwrap.wrap(t, larg)):
            pl.texte(x if i == 0 else x + 2, y, ('- ' if i == 0 else '') + ll, 1.7, couleur=couleur); y -= 4.4
        y -= 2
    return y


def materiaux(pl, x, y, mats, larg=58):
    pl.texte(x, y, 'MATÉRIAUX ET TEINTES', 2.2, gras=True); y -= 8
    for fc, t in mats:
        pl.rect(x, y - 1.2, 7, 4.5, fc=fc, ec=ENCRE, lw=LW_FIN)
        for ll in textwrap.wrap(t, larg):
            pl.texte(x + 10, y, ll, 1.8); y -= 4.6
        y -= 3
    return y


def sol(pl, xa, xb, y):
    pl.ligne([(xa, y), (xb, y)], lw=LW_COUPE)
    pl.rect(xa, y - 4, xb - xa, 4, fc='none', ec='none', lw=0, hatch='////')


def photos():
    pl = planche('PCMI7-8', 'Photographies - environnement proche et lointain', 'sans', 'Environnement proche et paysage lointain, angles reportés sur le plan de masse')
    x0, y0, x1, y1 = ZONE
    lw_ = (x1 - x0 - 16) / 2
    for i, ph in enumerate(d['photos']):
        x = x0 + 4 + i * (lw_ + 8)
        pl.image(os.path.join(D, ph['fichier']), x, y0 + 30, lw_, lw_ * 0.86, mode='contain')
        pl.texte(x, y0 + 30 + lw_ * 0.86 + 5, f"{PFX}{ph['code']} - {ph['titre']}", 2.1, gras=True)
        pl.texte(x, y0 + 24, 'Position et angle de prise de vue : voir plan de masse.', 1.7, couleur=GRIS)
    fin(pl, 'PCMI7-8')


def chiffres(ch):
    json.dump(ch, open(os.path.join(OUT, 'chiffres.json'), 'w'))
    print(json.dumps(ch))
