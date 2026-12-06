"""Le Bon Permis - planches d'un ouvrage simple à toit plat ou à une pente : carport, pergola (ouverts, sur poteaux), abri ou annexe (fermés).
usage : python3 volume.py <dossier>
projet['volume'] : nom, longueur (le long de la façade pour un ouvrage accolé), largeur, haut, bas (égal à haut si le toit est plat ; la pente descend
dans la largeur, du côté maison vers l'extérieur), angle_deg, ouvert, accole, bat (identifiant de la construction d'appui), teinte, teinte_toit,
structure, couverture (descriptions), porte {largeur, hauteur} pour un ouvrage fermé."""
from commun import *

V = d['volume']
L, l, HA, BA = V['longueur'], V['largeur'], V['haut'], V.get('bas') or V['haut']
OUV, ACC = bool(V.get('ouvert')), bool(V.get('accole'))
TE, TT = V.get('teinte', '#4b4f55'), V.get('teinte_toit', '#9aa1a8')
NOM = V.get('nom', 'Construction')
PLAT = HA - BA < 0.03
ETAT = 'à régulariser' if REGUL else 'en projet'
ang = math.radians(V.get('angle_deg', 0)); ca, sa = math.cos(ang), math.sin(ang)
loc = lambda u, v: (u * ca - v * sa, u * sa + v * ca)
COINS = [loc(-L / 2, -l / 2), loc(L / 2, -l / 2), loc(L / 2, l / 2), loc(-L / 2, l / 2)]
SV = SP(COINS)
DIST, DMAISON = distances(SV, V.get('bat') if ACC else None)
EP_T, PO = 0.15, 0.12                                   # épaisseur du toit, section des poteaux


def masse():
    m = Masse(f'{NOM} {ETAT} : dimensions, distances aux limites, prises de vue')
    m.pol(COINS, fc=TT if OUV else TE, ec=ROUGE, lw=LW_COUPE, z=21, hatch='//' if OUV else None, alpha=0.75)
    a, b, c, e = [m.P(q) for q in COINS]
    m.pl.cote(c, e, -4, fr(L), z=26); m.pl.cote(b, c, -4, fr(l), z=26)
    pa, pb = m.P(loc(0, -l / 2 - 2.5)), m.P(loc(0, l / 2 + 2.5))
    m.pl.ligne([pa, pb], lw=LW_FIN, c=ENCRE, ls=(0, (8, 2, 1.5, 2)), z=25)
    for q in (pa, pb):
        m.pl.texte(q[0], q[1], 'A', 2.2, gras=True, ha='center', va='center', z=27, bbox=dict(fc='white', ec='none', pad=0.5))
    m.cotes_distances(SV, DIST, DMAISON, V.get('bat') if ACC else None)
    m.habillage(SV)
    lignes = [('Terrain', f"{d['surface_terrain']:,} m²".replace(',', ' ')), ('Dimensions', f'{fr(L)} m x {fr(l)} m'), ('Emprise au sol', f'{fr(L * l, 1)} m²'),
              ('Hauteur', f'{fr(HA)} m' if PLAT else f'{fr(BA)} m à {fr(HA)} m'), ('Limite la plus proche', f'{fr(DIST[0][0])} m')]
    if len(DIST) > 1:
        lignes.append(('Deuxième limite', f'{fr(DIST[1][0])} m'))
    if ACC:
        lignes.append(('Appui', 'contre la construction existante'))
    elif DMAISON is not None:
        lignes.append(('Distance à la maison', f'{fr(DMAISON)} m'))
    v = d['voie']
    m.colonne([(dict(fc=TT if OUV else TE, ec=ROUGE, lw=LW_COUPE, hatch='//' if OUV else None), f'{NOM} {ETAT}')], NOM.upper(), lignes,
              [('Ouvrage ouvert, sur poteaux.' if OUV else 'Ouvrage fermé, non habitable.') + (' Fixé contre la construction existante.' if ACC else ''),
               'Distances mesurées depuis le bord de l\'ouvrage jusqu\'aux limites du cadastre.',
               d.get('acces') or f"Accès depuis la voie publique ({v['texte']}), inchangé."] + (d.get('hypotheses') or []))
    fin(m.pl, 'PCMI2')


def profil(pl, X, Y, k, en_coupe):
    """Vue dans la largeur : le toit descend de HA (côté maison, à gauche) à BA."""
    sol(pl, X - 14 - (10 if ACC else 0), X + l * k + 14, Y)
    if ACC:                                                              # mur de la construction existante
        pl.rect(X - 6, Y, 6, (HA + 1.2) * k, fc='#b9bfc6', ec=ENCRE, lw=LW_COUPE, hatch='xx')
        pl.texte(X - 8, Y + (HA + 1.2) * k + 2, 'construction existante', 1.6, ha='center', couleur=GRIS)
    toit = [(X - (0 if ACC else 0.15 * k), Y + HA * k), (X + l * k + 0.15 * k, Y + BA * k), (X + l * k + 0.15 * k, Y + (BA - EP_T) * k), (X - (0 if ACC else 0.15 * k), Y + (HA - EP_T) * k)]
    if OUV:
        for xa, h in ([] if ACC else [(X, HA)]) + [(X + l * k - PO * k, BA)]:
            pl.rect(xa, Y, PO * k, (h - EP_T) * k, fc=TE, ec=ENCRE, lw=LW_COUPE if en_coupe else LW_VUE)
    else:
        mur = [(X, Y), (X + l * k, Y), (X + l * k, Y + (BA - EP_T) * k), (X, Y + (HA - EP_T) * k)]
        if en_coupe:
            pl.poly(mur, fc='none', ec=ENCRE, lw=LW_COUPE)
            pl.rect(X, Y, l * k, 0.1 * k, fc='#d9dcdf', ec=ENCRE, lw=LW_VUE)
            pl.texte(X + l * k / 2, Y + 0.1 * k + 3, 'dalle', 1.6, ha='center', couleur=GRIS)
        else:
            pl.poly(mur, fc=TE, ec=ENCRE, lw=LW_VUE)
    pl.poly(toit, fc=TT, ec=ENCRE, lw=LW_COUPE if en_coupe else LW_VUE)
    xr = X + l * k + 12
    pl.cote((xr, Y), (xr, Y + BA * k), 6, fr(BA))
    if not PLAT:
        pl.cote((X - (20 if ACC else 10), Y), (X - (20 if ACC else 10), Y + HA * k), -6, fr(HA))
    pl.cote((X, Y - 8), (X + l * k, Y - 8), -4, fr(l))
    pl.niveau(xr + 16, Y, '±0,00  terrain naturel')
    pl.niveau(xr + 16, Y + HA * k, f'+{fr(HA)}  point le plus haut')


def face(pl, X, Y, k):
    """Vue dans la longueur, depuis le côté bas du toit."""
    sol(pl, X - 14, X + L * k + 14, Y)
    if ACC:
        pl.rect(X - 10, Y, L * k + 20, (HA + 1.2) * k, fc='#eceef0', ec=GRIS, lw=LW_FIN, z=6)
        pl.texte(X + L * k / 2, Y + (HA + 1.2) * k + 2, 'façade de la construction existante, en arrière-plan', 1.6, ha='center', couleur=GRIS)
    if OUV:
        n = 2 if L <= 5.2 else 3
        for i in range(n):
            xa = X + i * (L - PO) * k / (n - 1)
            pl.rect(xa, Y, PO * k, (BA - EP_T) * k, fc=TE, ec=ENCRE, lw=LW_VUE)
    else:
        pl.rect(X, Y, L * k, (BA - EP_T) * k, fc=TE, ec=ENCRE, lw=LW_VUE)
        po = V.get('porte') or {'largeur': 0.9, 'hauteur': 1.9}
        pl.rect(X + (L - po['largeur']) * k / 2, Y, po['largeur'] * k, min(po['hauteur'], BA - EP_T - 0.05) * k, fc='none', ec=ENCRE, lw=LW_VUE)
    if not PLAT:                                                         # le pan de toit qui remonte vers le fond
        pl.rect(X - 0.15 * k, Y + BA * k, L * k + 0.3 * k, (HA - BA) * k, fc=TT, ec=ENCRE, lw=LW_FIN, alpha=0.55)
    pl.rect(X - 0.15 * k, Y + (BA - EP_T) * k, L * k + 0.3 * k, EP_T * k, fc=TT, ec=ENCRE, lw=LW_VUE)
    pl.cote((X, Y - 8), (X + L * k, Y - 8), -4, fr(L))
    xr = X + L * k + 12
    pl.cote((xr, Y), (xr, Y + HA * k), 6, fr(HA))


def notes_mat():
    mats = [(TE, ('Poteaux et structure : ' if OUV else 'Murs : ') + (V.get('structure') or 'à préciser')), (TT, 'Toit : ' + (V.get('couverture') or 'à préciser'))]
    return mats


def coupe():
    k = 20.0 if max(l, HA) <= 7 else 10.0; ech = '1/50' if k == 20.0 else '1/100'
    pl = planche('PCMI3', 'Plan en coupe', ech, f'Coupe en travers de la construction {ETAT} : hauteurs depuis le terrain naturel')
    x0, y0, x1, y1 = ZONE
    X, Y = x0 + 60, y0 + 90
    pl.titre_vue(X - 30, Y + (HA + 1.2) * k + 22, 'COUPE AA', ech)
    profil(pl, X, Y, k, True)
    mx, my = x1 - 112, y1 - 20
    pl.texte(mx, my, NOM.upper(), 2.2, gras=True); my -= 7
    my = tableau(pl, mx, my, [('Dimensions', f'{fr(L)} m x {fr(l)} m'), ('Emprise au sol', f'{fr(L * l, 1)} m²'), ('Hauteur au plus haut', f'{fr(HA)} m'), ('Hauteur au plus bas', f'{fr(BA)} m'),
                              ('Toit', 'plat' if PLAT else f'une pente, {fr((HA - BA) / l * 100, 0)} %'), ('Limite la plus proche', f'{fr(DIST[0][0])} m')], 100) - 8
    liste(pl, mx, my, ['Terrain dessiné à plat, au niveau actuel du jardin. Il n\'est pas modifié.'] + (d.get('hypotheses') or []), 66, GRIS)
    fin(pl, 'PCMI3')


def facades():
    k = 20.0 if L + l <= 13 and HA <= 4.5 else 10.0; ech = '1/50' if k == 20.0 else '1/100'
    pl = planche('PCMI5', 'Plan des façades et toitures', ech, f'Aspect extérieur de la construction {ETAT}, matériaux et teintes')
    x0, y0, x1, y1 = ZONE
    X, Y = x0 + 30, y0 + 120
    pl.titre_vue(X, Y + (HA + 1.2) * k + 16, 'FAÇADE PRINCIPALE (GRAND CÔTÉ)', ech)
    face(pl, X, Y, k)
    X2 = X + L * k + 70
    pl.titre_vue(X2 - 10, Y + (HA + 1.2) * k + 16, 'FAÇADE LATÉRALE', ech)
    profil(pl, X2, Y, k, False)
    materiaux(pl, x0 + 30, y0 + 70, notes_mat(), 110)
    for ll in textwrap.wrap((d.get('hypotheses') or [''])[0], 150):
        pl.texte(x0 + 6, y0 + 3, ll, 1.6, couleur=GRIS)
    fin(pl, 'PCMI5')


situation(); masse(); coupe(); facades(); photos()
chiffres({'emprise': round(L * l, 2), 'haut': HA, 'bas': BA, 'limite_proche': round(DIST[0][0], 2), 'maison': round(DMAISON, 2) if DMAISON is not None else None})
