"""Le Bon Permis - planches d'une terrasse de forme libre, depuis projet.json.
usage : python3 terrasse.py <dossier>
projet['terrasse'] : pts (angles en mètres, repère du dossier), hauteur au-dessus du sol (0 : de plain-pied), description, teinte."""
from commun import *

Tr = d['terrasse']
PTS = [tuple(p) for p in Tr['pts']]
ST = SP(PTS).buffer(0)
H = Tr.get('hauteur') or 0.0
TE = Tr.get('teinte', '#b98f5e')
ETAT = 'à régulariser' if REGUL else 'en projet'
DIST, _ = distances(ST)
ACC = any(ST.distance(SP(p).buffer(0)) < 0.3 for _, p in SUR)
mrr = list(ST.minimum_rotated_rectangle.exterior.coords)
COTES = sorted([math.dist(mrr[0], mrr[1]), math.dist(mrr[1], mrr[2])])
PROF, LONG = COTES


def masse():
    m = Masse(f'Terrasse {ETAT} : surface, dimensions, distances aux limites, prises de vue')
    m.pol(PTS, fc=TE, ec=ROUGE, lw=LW_COUPE, z=21, alpha=0.8)
    n = len(PTS)
    sens = 1 if SP(PTS).exterior.is_ccw else -1
    for i in range(n):
        a, b = PTS[i], PTS[(i + 1) % n]
        if math.dist(a, b) >= 1.0 and not any(LineString([a, b]).distance(SP(p).buffer(0)) < 0.2 for _, p in SUR):
            m.pl.cote(m.P(a), m.P(b), -3.5 * sens, fr(math.dist(a, b)), z=26)
    m.cotes_distances(ST, DIST, None)
    m.habillage(ST)
    lignes = [('Terrain', f"{d['surface_terrain']:,} m²".replace(',', ' ')), ('Surface de la terrasse', f'{fr(ST.area, 1)} m²'), ('Plus grandes dimensions', f'{fr(LONG)} m x {fr(PROF)} m'),
              ('Hauteur au-dessus du sol', f'{fr(H)} m' if H else 'de plain-pied'), ('Limite la plus proche', f'{fr(DIST[0][0])} m')]
    v = d['voie']
    m.colonne([(dict(fc=TE, ec=ROUGE, lw=LW_COUPE), f'Terrasse {ETAT}')], 'LA TERRASSE', lignes,
              [('Terrasse contre la construction existante.' if ACC else 'Terrasse détachée de la construction existante.') + ' Non couverte.',
               'Distances mesurées depuis le bord de la terrasse jusqu\'aux limites du cadastre.',
               d.get('acces') or f"Accès depuis la voie publique ({v['texte']}), inchangé."] + (d.get('hypotheses') or []))
    fin(m.pl, 'PCMI2')


def coupe():
    k = 20.0 if PROF <= 9 else 10.0; ech = '1/50' if k == 20.0 else '1/100'
    pl = planche('PCMI3', 'Plan en coupe', ech, f'Coupe en travers de la terrasse {ETAT} : hauteur au-dessus du terrain naturel')
    x0, y0, x1, y1 = ZONE
    X, Y = x0 + 60, y0 + 120
    pl.titre_vue(X - 30, Y + 60, 'COUPE DE PRINCIPE', ech)
    sol(pl, X - 14 - (10 if ACC else 0), X + PROF * k + 20, Y)
    if ACC:
        pl.rect(X - 6, Y, 6, 2.6 * k, fc='#b9bfc6', ec=ENCRE, lw=LW_COUPE, hatch='xx')
        pl.texte(X - 8, Y + 2.6 * k + 2, 'construction existante', 1.6, ha='center', couleur=GRIS)
    ep = 0.05 if H >= 0.1 else 0.04
    top = max(H, ep)
    pl.rect(X, Y + (top - ep) * k, PROF * k, ep * k, fc=TE, ec=ENCRE, lw=LW_COUPE)
    if H >= 0.15:                                                        # structure porteuse sous le platelage
        n = max(2, round(PROF / 1.5) + 1)
        for i in range(n):
            xa = X + i * (PROF - 0.1) * k / (n - 1)
            pl.rect(xa, Y, 0.1 * k, (top - ep) * k, fc='#d9dcdf', ec=ENCRE, lw=LW_VUE)
    xr = X + PROF * k + 10
    if H >= 0.05:
        pl.cote((xr, Y), (xr, Y + top * k), 6, fr(H))
    pl.cote((X, Y - 8), (X + PROF * k, Y - 8), -4, fr(PROF))
    pl.niveau(xr + 16, Y, '±0,00  terrain naturel, inchangé')
    pl.niveau(xr + 16, Y + top * k + 6, f'+{fr(H)}  dessus de la terrasse' if H else 'terrasse de plain-pied')
    mx, my = x1 - 112, y1 - 20
    pl.texte(mx, my, 'LA TERRASSE', 2.2, gras=True); my -= 7
    my = tableau(pl, mx, my, [('Surface', f'{fr(ST.area, 1)} m²'), ('Hauteur au-dessus du sol', f'{fr(H)} m' if H else 'de plain-pied'), ('Limite la plus proche', f'{fr(DIST[0][0])} m')], 100) - 8
    my = materiaux(pl, mx, my, [(TE, f"Terrasse : {Tr.get('description') or 'revêtement à préciser'}")]) - 4
    liste(pl, mx, my, ['Coupe de principe. Terrain dessiné à plat, au niveau actuel du jardin.'] + (d.get('hypotheses') or []), 66, GRIS)
    fin(pl, 'PCMI3')


situation(); masse(); coupe(); photos()
chiffres({'surface': round(ST.area, 2), 'hauteur': H, 'limite_proche': round(DIST[0][0], 2)})
