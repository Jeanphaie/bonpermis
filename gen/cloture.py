"""Le Bon Permis - planches d'une clôture posée sur des limites du terrain, depuis projet.json.
usage : python3 cloture.py <dossier>
projet['cloture'] : cotes (numéros des côtés de la parcelle, dans l'ordre du cadastre), hauteur, muret (hauteur, 0 si aucun),
type ('grillage', 'panneaux', 'mur'), description, teinte, et portail facultatif {largeur, hauteur, description, pos}."""
import json, math, os, sys, textwrap
import numpy as np
from shapely.geometry import Polygon as SP, LineString, box
from planche import Planche, ZONE, ENCRE, GRIS, ROUGE, LW_COUPE, LW_VUE, LW_FIN, LW_TRES_FIN

fr = lambda x, d=2: f'{x:.{d}f}'.replace('.', ',')
VERT = '#2f7d4f'
D = sys.argv[1]
d = json.load(open(os.path.join(D, 'projet.json')))
T = json.load(open(os.path.join(D, 'terrain.json')))
OUT = os.path.join(D, 'sortie'); os.makedirs(OUT, exist_ok=True)
C = d['cloture']
c0 = d['origine_lonlat']; mLat = 111320.0; mLon = 111320.0 * math.cos(math.radians(c0[1]))
M = lambda q: ((q[0] - c0[0]) * mLon, (q[1] - c0[1]) * mLat)
RING = [M(q) for q in T['parcelle']['geometrie']['coordinates'][0][0]]
if len(RING) > 1 and math.dist(RING[0], RING[-1]) < 0.01:
    RING = RING[:-1]
SPARC = SP(RING)
CEN = (SPARC.centroid.x, SPARC.centroid.y)
SEGS = [(RING[k], RING[(k + 1) % len(RING)]) for k in C['cotes'] if 0 <= k < len(RING)]
SEGS = [s for s in SEGS if math.dist(*s) > 0.05]
LIN = sum(math.dist(*s) for s in SEGS)
BATS = [(b, [M(q) for q in b['contour']]) for b in T['batiments']]
VOIS = [[M(q) for q in v['contour']] for v in T['voisines']]
HT, MU = C['hauteur'], C.get('muret') or 0.0
TYPE = C.get('type', 'grillage')
TEINTE = C.get('teinte', '#4b4f55')
PORT = C.get('portail')
SEUL = bool(C.get('seul'))                 # portail seul, sans clôture : pas de tronçon ni de coupe sur la limite
OBJ = 'Portail' if SEUL else 'Clôture'
REGUL = bool(d.get('regularisation'))
ETAT = 'à régulariser' if REGUL else 'en projet'
DP = d.get('dossier') == 'DP'
PFX = 'DPC' if DP else 'PCMI'
CODES_DP = {'PCMI1': 'DPC1', 'PCMI2': 'DPC2', 'PCMI5': 'DPC4', 'PCMI7-8': 'DPC7-8'}
SOUS = {'PCMI1': 'Localisation du terrain dans la commune',
        'PCMI2': f'Portail {ETAT} repéré sur la limite du terrain et prises de vue' if SEUL else f'Clôture {ETAT} repérée sur les limites du terrain, longueurs et prises de vue',
        'PCMI5': f'Aspect du portail {ETAT} : dimensions, matériaux et teintes' if SEUL else f'Aspect de la clôture {ETAT} : hauteur, matériaux et teintes',
        'PCMI7-8': 'Environnement proche et paysage lointain, angles reportés sur le plan de masse'}
PDFS = []


def planche(code, titre, ech):
    return Planche(CODES_DP[code] if DP else code, titre, ech, d, sous_titre=SOUS[code])


def fin(pl, code):
    n = os.path.join(OUT, code); pl.enregistrer(n); PDFS.append(n + '.pdf')


# ------------------------------------------------------------------ plan de situation
def situation():
    pl = planche('PCMI1', 'Plan de situation', 'voir vues')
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


# ------------------------------------------------------------------ plan de masse
def masse():
    fen = d['fenetre']; ech = d.get('echelle_masse', 250); k = 1000.0 / ech
    pl = planche('PCMI2', 'Plan de masse', f'1/{ech}')
    x0, y0, x1, y1 = ZONE
    col = 112
    w, h = (fen[2] - fen[0]) * k, (fen[3] - fen[1]) * k
    ox, oy = x0 + (x1 - x0 - col - w) / 2, y0 + (y1 - y0 - h) / 2 + 3
    P = lambda q: (ox + (q[0] - fen[0]) * k, oy + (q[1] - fen[1]) * k)
    clip = box(ox, oy, ox + w, oy + h)
    pl.rect(ox, oy, w, h, lw=LW_TRES_FIN, ec=GRIS)

    def pol(pts, **kw):
        g = SP([P(q) for q in pts]).buffer(0).intersection(clip)
        for hh in getattr(g, 'geoms', [g]):
            if hh.geom_type == 'Polygon' and not hh.is_empty:
                pl.poly(list(hh.exterior.coords), **kw)

    def lig(pts, **kw):
        g = LineString([P(q) for q in pts]).intersection(clip)
        for hh in getattr(g, 'geoms', [g]):
            if hh.geom_type == 'LineString' and not hh.is_empty:
                pl.ligne(list(hh.coords), **kw)
    for v in VOIS:
        lig(v + v[:1], lw=LW_FIN, c=GRIS)
    pol(RING, fc='#f4f7f1', ec='none', lw=0, z=4)
    lig(RING + RING[:1], lw=LW_COUPE, c=ENCRE, ls=(0, (10, 2.5, 2, 2.5)), z=15)
    for b, pts in BATS:
        pol(pts, fc='#b9bfc6' if b['surParcelle'] else '#e3e5e8', ec=ENCRE if b['surParcelle'] else GRIS, lw=LW_COUPE if b['surParcelle'] else LW_FIN, z=18 if b['surParcelle'] else 9)
    sur = [t for t in BATS if t[0]['surParcelle']]
    if sur:
        cm = SP(max(sur, key=lambda t: t[0]['emprise'])[1]).representative_point()
        pl.texte(*P((cm.x, cm.y)), 'MAISON\nEXISTANTE', 1.7, ha='center', va='center', z=24, bbox=dict(fc='white', ec='none', pad=0.8, alpha=0.9), linespacing=1.4)
    # la clôture : trait rouge épais sur chaque côté choisi, longueur écrite côté terrain
    for a, b in SEGS:
        lig([a, b], lw=LW_COUPE * 3.2, c=ROUGE, z=22)
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        L = math.dist(a, b); ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, ny = -uy, ux
        if (mx + nx - CEN[0]) ** 2 + (my + ny - CEN[1]) ** 2 > (mx - nx - CEN[0]) ** 2 + (my - ny - CEN[1]) ** 2:
            nx, ny = -nx, -ny
        rot = math.degrees(math.atan2(uy, ux)); rot = rot - 180 if rot > 90 else rot + 180 if rot < -90 else rot
        q = P((mx + nx * 2.2 * ech / 250, my + ny * 2.2 * ech / 250))
        if clip.contains(box(q[0] - 1, q[1] - 1, q[0] + 1, q[1] + 1)):
            pl.texte(q[0], q[1], f'{fr(L, 1)} m', 1.9, gras=True, couleur=ROUGE, ha='center', va='center', rot=rot, z=26, bbox=dict(fc='white', ec='none', pad=0.6, alpha=0.9))
    if PORT and PORT.get('pos'):
        q = P(PORT['pos'])
        pl.cercle(q, 2.0, fc='white', ec=ROUGE, lw=LW_COUPE, z=27)
        pl.texte(q[0] + 4, q[1] + 3, f"Portail {fr(PORT['largeur'])} m", 1.8, gras=True, couleur=ROUGE, z=27, bbox=dict(fc='white', ec='none', pad=0.6, alpha=0.9))
    # libellé de la parcelle, dans la partie libre et visible du terrain
    from shapely.ops import polylabel
    libre = SPARC.buffer(-3)
    for b, pts in sur:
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
    pl.nord(ox + w - 10, oy + h - 14)
    pl.barre_echelle(ox, oy - 8, 20 if ech <= 250 else 50, k, pas=5 if ech <= 250 else 10)
    # colonne de droite
    x = x1 - col + 6; y = y1 - 4
    pl.texte(x, y, 'LÉGENDE', 2.2, gras=True); y -= 7
    if SEUL:
        pl.cercle((x + 4.5, y + 1.2), 2.0, fc='white', ec=ROUGE, lw=LW_COUPE)
    else:
        pl.ligne([(x, y + 1.2), (x + 9, y + 1.2)], lw=LW_COUPE * 3.2, c=ROUGE)
    pl.texte(x + 12, y, f'{OBJ} {ETAT}', 1.8); y -= 7
    pl.rect(x, y - 1, 9, 4.5, fc='#b9bfc6', ec=ENCRE, lw=LW_VUE); pl.texte(x + 12, y, 'Construction existante conservée', 1.8); y -= 7
    pl.rect(x, y - 1, 9, 4.5, fc='#e3e5e8', ec=GRIS, lw=LW_VUE); pl.texte(x + 12, y, 'Bâti voisin (IGN BD TOPO)', 1.8); y -= 7
    pl.ligne([(x, y + 1.2), (x + 9, y + 1.2)], lw=LW_COUPE, ls=(0, (10, 2.5, 2, 2.5))); pl.texte(x + 12, y, 'Limite de la parcelle (cadastre)', 1.8); y -= 7
    pl.ligne([(x + 1, y + 1.2), (x + 9, y + 3.2)], lw=LW_FIN, c=VERT); pl.ligne([(x + 1, y + 1.2), (x + 9, y - 0.8)], lw=LW_FIN, c=VERT)
    pl.texte(x + 12, y, 'Prise de vue photographique', 1.8); y -= 11
    pl.texte(x, y, 'LE PORTAIL' if SEUL else 'LA CLÔTURE', 2.2, gras=True); y -= 6
    lignes = [('Terrain', f"{d['surface_terrain']:,} m²".replace(',', ' '))] + ([] if SEUL else [('Longueur totale', f'{fr(LIN, 1)} m'), ('Nombre de côtés clos', str(len(SEGS))), ('Hauteur', f'{fr(HT)} m')])
    if MU:
        lignes.append(('dont muret', f'{fr(MU)} m'))
    if PORT:
        lignes.append(('Portail', f"{fr(PORT['largeur'])} m x {fr(PORT['hauteur'])} m"))
    for a, b in lignes:
        pl.texte(x, y, a, 1.7, couleur=GRIS); pl.texte(x + col - 10, y, b, 1.7, ha='right')
        pl.ligne([(x, y - 1.6), (x + col - 10, y - 1.6)], lw=LW_TRES_FIN, c='#d5d9de'); y -= 5
    y -= 6
    pl.texte(x, y, 'IMPLANTATION', 2.2, gras=True); y -= 6
    notes = [f"{OBJ} posé{'' if SEUL else 'e'} sur la limite du terrain, côté terrain du projet, sans empiéter sur le fonds voisin ni sur la voie.",
             f"Hauteur mesurée depuis le terrain naturel, non modifié : {fr(PORT['hauteur'] if SEUL else HT)} m.",
             d.get('acces') or f"Accès depuis la voie publique ({v['texte']}), inchangé."] + (d.get('hypotheses') or [])
    for t in notes:
        for i, ll in enumerate(textwrap.wrap(t, 70)):
            pl.texte(x if i == 0 else x + 2, y, ('- ' if i == 0 else '') + ll, 1.7); y -= 4.4
        y -= 2
    fin(pl, 'PCMI2')


# ------------------------------------------------------------------ élévation
def troncon(pl, x, y, k, long_m):
    """Un tronçon type de clôture, vu de face : poteaux tous les 2,50 m, muret éventuel, remplissage selon le type."""
    Lmm = long_m * k
    pl.ligne([(x - 8, y), (x + Lmm + 8, y)], lw=LW_COUPE)                                    # terrain naturel
    pl.rect(x - 8, y - 4, Lmm + 16, 4, fc='none', ec='none', lw=0, hatch='////')
    if MU:
        pl.rect(x, y, Lmm, MU * k, fc='#d9dcdf', ec=ENCRE, lw=LW_VUE)
    bas, haut = y + MU * k, y + HT * k
    if TYPE == 'mur':
        pl.rect(x, y, Lmm, HT * k, fc=TEINTE, ec=ENCRE, lw=LW_VUE)
        pl.rect(x - 0.6, haut, Lmm + 1.2, 1.2, fc='#d9dcdf', ec=ENCRE, lw=LW_FIN)                # couvertine
        return
    n = max(1, round(long_m / 2.5))
    pas = Lmm / n
    for i in range(n):
        xa = x + i * pas
        if TYPE == 'panneaux':
            pl.rect(xa + 1.2, bas + 0.8, pas - 2.4, haut - bas - 1.6, fc=TEINTE, ec=ENCRE, lw=LW_FIN)
            yy = bas + 0.8 + 3
            while yy < haut - 1.5:
                pl.ligne([(xa + 1.2, yy), (xa + pas - 1.2, yy)], lw=LW_TRES_FIN, c='#00000055'); yy += 3
        else:                                                                                  # grillage : mailles
            pl.rect(xa + 0.6, bas + 0.5, pas - 1.2, haut - bas - 1.0, fc='none', ec=TEINTE, lw=LW_FIN)
            xx = xa + 0.6 + 2.5
            while xx < xa + pas - 0.6:
                pl.ligne([(xx, bas + 0.5), (xx, haut - 0.5)], lw=LW_TRES_FIN, c=TEINTE); xx += 2.5
            yy = bas + 0.5 + 5
            while yy < haut - 0.5:
                pl.ligne([(xa + 0.6, yy), (xa + pas - 0.6, yy)], lw=LW_TRES_FIN, c=TEINTE); yy += 5
    for i in range(n + 1):
        pl.rect(x + i * pas - 0.6, bas, 1.2, haut - bas + 1, fc=TEINTE, ec=ENCRE, lw=LW_FIN)    # poteaux


def elevation():
    k = 20.0                                                                                # 1/50
    pl = planche('PCMI5', 'Élévation du portail' if SEUL else 'Élévation de la clôture', '1/25' if SEUL else '1/50')
    x0, y0, x1, y1 = ZONE
    long_m = min(7.5, max(2.5, LIN))
    x, y = x0 + 22, y0 + 120
    if not SEUL:
        pl.titre_vue(x, y + HT * k + 26, 'ÉLÉVATION TYPE - VUE DEPUIS LA VOIE OU LE TERRAIN VOISIN', '1/50')
        troncon(pl, x, y, k, long_m)
        xr = x + long_m * k + 12
        pl.cote((xr, y), (xr, y + HT * k), 6, f'{fr(HT)}')
        if MU:
            pl.cote((x - 4, y), (x - 4, y + MU * k), -6, f'{fr(MU)}')
        pl.cote((x, y - 8), (x + long_m * k, y - 8), -4, f'tronçon de {fr(long_m)} m sur {fr(LIN, 1)} m au total')
        pl.niveau(xr + 14, y, '±0,00  terrain naturel'); pl.niveau(xr + 14, y + HT * k, f'+{fr(HT)}  haut de clôture')
    # portail
    yb = y0 + 110 if SEUL else y0 + 30
    if PORT:
        kp = 40.0 if SEUL else k                                                          # portail seul : dessiné au 1/25
        lw_, hp = PORT['largeur'] * kp, PORT['hauteur'] * kp
        pl.titre_vue(x, yb + hp + 16, 'PORTAIL - VUE DEPUIS LA VOIE', '1/25' if SEUL else '1/50')
        pl.ligne([(x - 10, yb), (x + lw_ + 10, yb)], lw=LW_COUPE)
        pl.rect(x - 10, yb - 4, lw_ + 20, 4, fc='none', ec='none', lw=0, hatch='////')
        pt_ = 0.15 * kp
        for xx in (x - pt_, x + lw_):
            pl.rect(xx, yb, pt_, hp + 0.15 * kp, fc='#d9dcdf', ec=ENCRE, lw=LW_VUE)
        vantaux = [x] if PORT.get('coulissant') else [x, x + lw_ / 2]
        lv = lw_ / len(vantaux)
        for xa in vantaux:
            pl.rect(xa + 0.4, yb + 0.05 * kp, lv - 0.8, hp - 0.05 * kp, fc=PORT.get('teinte', TEINTE), ec=ENCRE, lw=LW_VUE)
        pl.cote((x, yb - 8), (x + lw_, yb - 8), -4, f"{fr(PORT['largeur'])}")
        pl.cote((x + lw_ + 14, yb), (x + lw_ + 14, yb + hp), 6, f"{fr(PORT['hauteur'])}")
        pl.niveau(x + lw_ + 30, yb, '±0,00  terrain naturel')
    # coupe de principe et matériaux, colonne de droite
    cx = x1 - 118
    if not SEUL:
        cy = y0 + 120
        pl.titre_vue(cx, cy + HT * k + 26, 'COUPE DE PRINCIPE SUR LA LIMITE', '1/50')
        pl.ligne([(cx, cy), (cx + 90, cy)], lw=LW_COUPE)
        pl.rect(cx, cy - 4, 90, 4, fc='none', ec='none', lw=0, hatch='////')
        if MU:
            pl.rect(cx + 44, cy, 4, MU * k, fc='#d9dcdf', ec=ENCRE, lw=LW_VUE)
        pl.rect(cx + 45.2, cy + MU * k, 1.6, (HT - MU) * k, fc=TEINTE, ec=ENCRE, lw=LW_VUE)
        pl.ligne([(cx + 48, cy - 8), (cx + 48, cy + HT * k + 10)], lw=LW_FIN, c=ROUGE, ls=(0, (10, 2.5, 2, 2.5)))
        pl.texte(cx + 49.5, cy + HT * k + 7, 'limite de propriété', 1.7, couleur=ROUGE)
        pl.texte(cx + 20, cy + 3, 'Terrain du projet', 1.8, ha='center', couleur=GRIS); pl.texte(cx + 70, cy + 3, 'Voie ou terrain voisin', 1.8, ha='center', couleur=GRIS)
        pl.cote((cx + 36, cy), (cx + 36, cy + HT * k), -6, f'{fr(HT)}')
    mx, my = cx, y0 + 78
    pl.texte(mx, my, 'MATÉRIAUX ET TEINTES', 2.2, gras=True); my -= 8
    mats = ([] if SEUL else [(TEINTE, f"Clôture : {C['description']}")]) + ([('#d9dcdf', f"Muret : {C.get('muret_description') or 'maçonnerie enduite'}, {fr(MU)} m")] if MU else []) \
        + ([(PORT.get('teinte', TEINTE), f"Portail : {PORT['description']}")] if PORT else [])
    for fc, t in mats:
        pl.rect(mx, my - 1.2, 7, 4.5, fc=fc, ec=ENCRE, lw=LW_FIN)
        for i, ll in enumerate(textwrap.wrap(t, 62)):
            pl.texte(mx + 10, my, ll, 1.8); my -= 4.6
        my -= 3
    for ll in textwrap.wrap((d.get('hypotheses') or [''])[0], 150):
        pl.texte(x0 + 6, y0 + 3, ll, 1.6, couleur=GRIS)
    fin(pl, 'PCMI5')


# ------------------------------------------------------------------ photographies
def photos():
    pl = planche('PCMI7-8', 'Photographies - environnement proche et lointain', 'sans')
    x0, y0, x1, y1 = ZONE
    lw_ = (x1 - x0 - 16) / 2
    for i, ph in enumerate(d['photos']):
        x = x0 + 4 + i * (lw_ + 8)
        pl.image(os.path.join(D, ph['fichier']), x, y0 + 30, lw_, lw_ * 0.86, mode='contain')
        pl.texte(x, y0 + 30 + lw_ * 0.86 + 5, f"{PFX}{ph['code']} - {ph['titre']}", 2.1, gras=True)
        pl.texte(x, y0 + 24, 'Position et angle de prise de vue : voir plan de masse.', 1.7, couleur=GRIS)
    fin(pl, 'PCMI7-8')


situation(); masse(); elevation(); photos()
json.dump({'lineaire': round(LIN, 2), 'hauteur': HT, 'cotes': len(SEGS)}, open(os.path.join(OUT, 'chiffres.json'), 'w'))
print(json.dumps(json.load(open(os.path.join(OUT, 'chiffres.json')))))
