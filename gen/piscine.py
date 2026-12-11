"""Le Bon Permis - planches d'une piscine enterrée rectangulaire, sans abri, depuis projet.json.
usage : python3 piscine.py <dossier>
projet['piscine'] : longueur, largeur, profondeur, angle_deg, margelle (largeur, m), plage (largeur autour du bassin, 0 si aucune),
description (revêtement), plage_description. Le bassin est centré sur l'origine du repère (le point placé par le client)."""
import json, math, os, sys, textwrap
import numpy as np
from shapely.geometry import Polygon as SP, LineString, box
from shapely.ops import nearest_points, polylabel
from planche import Planche, ZONE, ENCRE, GRIS, ROUGE, LW_COUPE, LW_VUE, LW_FIN, LW_TRES_FIN

fr = lambda x, d=2: f'{x:.{d}f}'.replace('.', ',')
VERT, EAU, BETON = '#2f7d4f', '#a9d6ea', '#d9dcdf'
D = sys.argv[1]
d = json.load(open(os.path.join(D, 'projet.json')))
T = json.load(open(os.path.join(D, 'terrain.json')))
OUT = os.path.join(D, 'sortie'); os.makedirs(OUT, exist_ok=True)
B = d['piscine']
L, l, PR = B['longueur'], B['largeur'], B['profondeur']
MG, PLG = B.get('margelle', 0.3), B.get('plage') or 0.0
TM = B.get('teinte_margelle', '#d8ccb4')
c0 = d['origine_lonlat']; mLat = 111320.0; mLon = 111320.0 * math.cos(math.radians(c0[1]))
M = lambda q: ((q[0] - c0[0]) * mLon, (q[1] - c0[1]) * mLat)
ang = math.radians(B.get('angle_deg', 0)); ca, sa = math.cos(ang), math.sin(ang)
loc = lambda u, v: (u * ca - v * sa, u * sa + v * ca)
rect = lambda e: [loc(-L / 2 - e, -l / 2 - e), loc(L / 2 + e, -l / 2 - e), loc(L / 2 + e, l / 2 + e), loc(-L / 2 - e, l / 2 + e)]
RING = [M(q) for q in T['parcelle']['geometrie']['coordinates'][0][0]]
if len(RING) > 1 and math.dist(RING[0], RING[-1]) < 0.01:
    RING = RING[:-1]
SPARC = SP(RING)
SBA = SP(rect(0))
BATS = [(b, [M(q) for q in b['contour']]) for b in T['batiments']]
VOIS = [[M(q) for q in v['contour']] for v in T['voisines']]
SEGS = [(RING[i], RING[(i + 1) % len(RING)]) for i in range(len(RING))]
DIST = sorted([(SBA.distance(LineString(s)), s) for s in SEGS if math.dist(*s) > 1], key=lambda t: t[0])
SUR = [t for t in BATS if t[0]['surParcelle']]
DMAISON = min([SBA.distance(SP(p).buffer(0)) for _, p in SUR], default=None)
SURF = L * l
DEHORS = not SPARC.buffer(0.05).contains(SBA)
REGUL = bool(d.get('regularisation'))
ETAT = 'à régulariser' if REGUL else 'en projet'
DP = d.get('dossier') == 'DP'
PFX = 'DPC' if DP else 'PCMI'
CODES_DP = {'PCMI1': 'DPC1', 'PCMI2': 'DPC2', 'PCMI3': 'DPC3', 'PCMI7-8': 'DPC7-8'}
SOUS = {'PCMI1': 'Localisation du terrain dans la commune',
        'PCMI2': f'Bassin {ETAT} coté, distances aux limites et à la maison' + (', prises de vue' if d.get('photos') else ''),
        'PCMI3': f'Coupe en travers du bassin {ETAT} : profondeur, margelles, terrain naturel',
        'PCMI7-8': 'Environnement proche et paysage lointain, angles reportés sur le plan de masse'}


def planche(code, titre, ech):
    return Planche(CODES_DP[code] if DP else code, titre, ech, d, sous_titre=SOUS[code])


def fin(pl, code):
    pl.enregistrer(os.path.join(OUT, code))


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
    if SUR:
        cm = SP(max(SUR, key=lambda t: t[0]['emprise'])[1]).representative_point()
        pl.texte(*P((cm.x, cm.y)), 'MAISON\nEXISTANTE', 1.7, ha='center', va='center', z=24, bbox=dict(fc='white', ec='none', pad=0.8, alpha=0.9), linespacing=1.4)
    # le bassin : plage, margelles, eau
    if PLG:
        pol(rect(PLG), fc='#e9dfcd', ec=GRIS, lw=LW_FIN, z=19)
    pol(rect(MG), fc=TM, ec=ENCRE, lw=LW_FIN, z=20)
    pol(rect(0), fc=EAU, ec=ROUGE, lw=LW_COUPE, z=21)
    a, b, c, e = [P(q) for q in rect(0)]
    pl.cote(a, b, -(MG + PLG) * k - 4, fr(L), z=26)
    pl.cote(b, c, -(MG + PLG) * k - 4, fr(l), z=26)
    # trait de coupe AA, en travers du bassin
    pa, pb = P(loc(0, -l / 2 - PLG - MG - 2.5)), P(loc(0, l / 2 + PLG + MG + 2.5))
    pl.ligne([pa, pb], lw=LW_FIN, c=ENCRE, ls=(0, (8, 2, 1.5, 2)), z=25)
    for q in (pa, pb):
        pl.texte(q[0], q[1], 'A', 2.2, gras=True, ha='center', va='center', z=27, bbox=dict(fc='white', ec='none', pad=0.5))
    # distances aux deux limites les plus proches et à la maison
    for dist, s in DIST[:2]:
        p1, p2 = nearest_points(SBA, LineString(s))
        if dist > 0.3:
            pl.cote(P((p1.x, p1.y)), P((p2.x, p2.y)), 0, fr(dist), c=ROUGE, z=26)
    if SUR and DMAISON and DMAISON > 0.3:
        mm = min(SUR, key=lambda t: SBA.distance(SP(t[1]).buffer(0)))
        p1, p2 = nearest_points(SBA, SP(mm[1]).buffer(0))
        pl.cote(P((p1.x, p1.y)), P((p2.x, p2.y)), 0, fr(DMAISON), c=GRIS, z=26)
    libre = SPARC.buffer(-3).difference(SP(rect(PLG + MG + 4)))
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
    pl.nord(ox + w - 10, oy + h - 14)
    pl.barre_echelle(ox, oy - 8, 20 if ech <= 250 else 50, k, pas=5 if ech <= 250 else 10)
    x = x1 - col + 6; y = y1 - 4
    pl.texte(x, y, 'LÉGENDE', 2.2, gras=True); y -= 7
    pl.rect(x, y - 1, 9, 4.5, fc=EAU, ec=ROUGE, lw=LW_COUPE); pl.texte(x + 12, y, f'Bassin {ETAT}', 1.8); y -= 7
    pl.rect(x, y - 1, 9, 4.5, fc=TM, ec=ENCRE, lw=LW_FIN); pl.texte(x + 12, y, 'Margelles' + (' et plage' if PLG else ''), 1.8); y -= 7
    pl.rect(x, y - 1, 9, 4.5, fc='#b9bfc6', ec=ENCRE, lw=LW_VUE); pl.texte(x + 12, y, 'Construction existante conservée', 1.8); y -= 7
    pl.rect(x, y - 1, 9, 4.5, fc='#e3e5e8', ec=GRIS, lw=LW_VUE); pl.texte(x + 12, y, 'Bâti voisin (IGN BD TOPO)', 1.8); y -= 7
    pl.ligne([(x, y + 1.2), (x + 9, y + 1.2)], lw=LW_COUPE, ls=(0, (10, 2.5, 2, 2.5))); pl.texte(x + 12, y, 'Limite de la parcelle (cadastre)', 1.8); y -= 7
    if d.get('photos'):
        pl.ligne([(x + 1, y + 1.2), (x + 9, y + 3.2)], lw=LW_FIN, c=VERT); pl.ligne([(x + 1, y + 1.2), (x + 9, y - 0.8)], lw=LW_FIN, c=VERT)
        pl.texte(x + 12, y, 'Prise de vue photographique', 1.8); y -= 7
    y -= 4
    pl.texte(x, y, 'LE BASSIN', 2.2, gras=True); y -= 6
    lignes = [('Terrain', f"{d['surface_terrain']:,} m²".replace(',', ' ')), ('Dimensions du bassin', f'{fr(L)} m x {fr(l)} m'), ('Surface du bassin', f'{fr(SURF, 1)} m²'),
              ('Profondeur', f'{fr(PR)} m'), ('Limite la plus proche', f'{fr(DIST[0][0])} m')]
    if len(DIST) > 1:
        lignes.append(('Deuxième limite', f'{fr(DIST[1][0])} m'))
    if DMAISON is not None:
        lignes.append(('Distance à la maison', f'{fr(DMAISON)} m'))
    for a_, b_ in lignes:
        pl.texte(x, y, a_, 1.7, couleur=GRIS); pl.texte(x + col - 10, y, b_, 1.7, ha='right')
        pl.ligne([(x, y - 1.6), (x + col - 10, y - 1.6)], lw=LW_TRES_FIN, c='#d5d9de'); y -= 5
    y -= 6
    pl.texte(x, y, 'IMPLANTATION', 2.2, gras=True); y -= 6
    notes = ['Bassin enterré, non couvert. Le terrain autour du bassin reste à son niveau actuel.',
             'Distances mesurées depuis le bord de l\'eau jusqu\'aux limites du cadastre.',
             d.get('acces') or f"Accès depuis la voie publique ({v['texte']}), inchangé."] + (d.get('hypotheses') or [])
    for t in notes:
        for i, ll in enumerate(textwrap.wrap(t, 70)):
            pl.texte(x if i == 0 else x + 2, y, ('- ' if i == 0 else '') + ll, 1.7); y -= 4.4
        y -= 2
    fin(pl, 'PCMI2')


def coupe():
    k = 20.0 if l + 2 * (PLG + MG) <= 11 else 10.0
    ech = '1/50' if k == 20.0 else '1/100'
    pl = planche('PCMI3', 'Plan en coupe', ech)
    x0, y0, x1, y1 = ZONE
    lim = min(DIST[0][0], 4.0)                                     # limite de propriété figurée si elle est à moins de 4 m, sinon terrain courant
    marge = max(3.0, PLG + MG + 1.5)
    larg = (l + 2 * marge) * k
    X = x0 + (x1 - x0 - 120 - larg) / 2 + marge * k; Y = y0 + 150
    ep, rad = 0.25, 0.25
    pl.titre_vue(X - marge * k, Y + 40, 'COUPE AA - EN TRAVERS DU BASSIN', ech)
    # terrain naturel de part et d'autre, fouille
    pl.ligne([(X - marge * k, Y), (X - ep * k, Y)], lw=LW_COUPE); pl.ligne([(X + (l + ep) * k, Y), (X + (l + marge) * k, Y)], lw=LW_COUPE)
    pl.rect(X - marge * k, Y - 4, (marge - ep) * k, 4, fc='none', ec='none', lw=0, hatch='////')
    pl.rect(X + (l + ep) * k, Y - 4, (marge - ep) * k, 4, fc='none', ec='none', lw=0, hatch='////')
    # structure : parois et radier
    pl.rect(X - ep * k, Y - (PR + rad) * k, ep * k, (PR + rad) * k, fc=BETON, ec=ENCRE, lw=LW_COUPE, hatch='...')
    pl.rect(X + l * k, Y - (PR + rad) * k, ep * k, (PR + rad) * k, fc=BETON, ec=ENCRE, lw=LW_COUPE, hatch='...')
    pl.rect(X, Y - (PR + rad) * k, l * k, rad * k, fc=BETON, ec=ENCRE, lw=LW_COUPE, hatch='...')
    # eau, 10 cm sous la margelle
    pl.rect(X, Y - PR * k, l * k, (PR - 0.1) * k, fc=EAU, ec='none', lw=0, z=8)
    pl.ligne([(X, Y - 0.1 * k), (X + l * k, Y - 0.1 * k)], lw=LW_FIN, c='#3f88a8')
    pl.texte(X + l * k / 2, Y - 0.1 * k - 5, "niveau de l'eau", 1.7, ha='center', couleur='#3f88a8')
    # margelles et plage
    for xa, sens in ((X, -1), (X + l * k, 1)):
        xm = xa - MG * k if sens < 0 else xa
        pl.rect(xm - (0.04 * k if sens > 0 else 0) * 0, Y, MG * k, 0.04 * k, fc=TM, ec=ENCRE, lw=LW_VUE)
        if PLG:
            xp = xm - PLG * k if sens < 0 else xm + MG * k
            pl.rect(xp, Y, PLG * k, 0.03 * k, fc='#e9dfcd', ec=ENCRE, lw=LW_FIN)
    pl.cote((X, Y - (PR + rad) * k - 8), (X + l * k, Y - (PR + rad) * k - 8), -4, fr(l))
    pl.cote((X + l * k + ep * k + 10, Y - PR * k), (X + l * k + ep * k + 10, Y), 6, fr(PR))
    pl.niveau(X + (l + marge) * k + 4, Y, '±0,00  terrain naturel, inchangé')
    pl.niveau(X + l * k / 2 - 6, Y - PR * k, f'-{fr(PR)}  fond du bassin')
    pl.texte(X - MG * k / 2, Y + 4, 'margelle', 1.6, ha='center', couleur=GRIS)
    if PLG:
        pl.texte(X + (l + MG + PLG / 2) * k, Y + 4, 'plage', 1.6, ha='center', couleur=GRIS)
    # colonne de droite
    mx, my = x1 - 112, y1 - 20
    pl.texte(mx, my, 'LE BASSIN', 2.2, gras=True); my -= 7
    for a_, b_ in [('Dimensions', f'{fr(L)} m x {fr(l)} m'), ('Surface', f'{fr(SURF, 1)} m²'), ('Profondeur', f'{fr(PR)} m'), ('Hauteur au-dessus du sol', '0 m (bassin enterré)'),
                   ('Limite la plus proche', f'{fr(DIST[0][0])} m')]:
        pl.texte(mx, my, a_, 1.7, couleur=GRIS); pl.texte(mx + 100, my, b_, 1.7, ha='right')
        pl.ligne([(mx, my - 1.6), (mx + 100, my - 1.6)], lw=LW_TRES_FIN, c='#d5d9de'); my -= 5
    my -= 8
    pl.texte(mx, my, 'MATÉRIAUX ET TEINTES', 2.2, gras=True); my -= 8
    mats = [(EAU, f"Bassin : {B.get('description') or 'revêtement à préciser'}"), (TM, f"Margelles : {B.get('margelle_description') or 'pierre ton clair'}, {fr(MG)} m de large")] \
        + ([('#e9dfcd', f"Plage : {B.get('plage_description') or 'autour du bassin'}, {fr(PLG)} m de large")] if PLG else [])
    for fc, t in mats:
        pl.rect(mx, my - 1.2, 7, 4.5, fc=fc, ec=ENCRE, lw=LW_FIN)
        for ll in textwrap.wrap(t, 58):
            pl.texte(mx + 10, my, ll, 1.8); my -= 4.6
        my -= 3
    my -= 4
    for t in ['Coupe de principe : épaisseurs des parois et du fond données à titre indicatif, à arrêter par le constructeur.', 'Terrain dessiné à plat, au niveau actuel du jardin.'] + (d.get('hypotheses') or []):
        for i, ll in enumerate(textwrap.wrap(t, 66)):
            pl.texte(mx if i == 0 else mx + 2, my, ('- ' if i == 0 else '') + ll, 1.7, couleur=GRIS); my -= 4.4
        my -= 2
    fin(pl, 'PCMI3')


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


situation(); masse(); coupe()
if d.get('photos'):                                                 # sans photo : pas de planche DPC7-8 (projet non visible depuis l'espace public, R.431-36)
    photos()
ch = {'surface_bassin': round(SURF, 2), 'profondeur': PR, 'limite_proche': round(DIST[0][0], 2), 'limite_2': round(DIST[1][0], 2) if len(DIST) > 1 else None,
      'maison': round(DMAISON, 2) if DMAISON is not None else None, 'hors_parcelle': DEHORS}
json.dump(ch, open(os.path.join(OUT, 'chiffres.json'), 'w'))
print(json.dumps(ch))
