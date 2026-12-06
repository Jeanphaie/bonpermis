"""Le Bon Permis - planches de base pour des travaux sur la construction existante (toiture, façade, fenêtres, fenêtres de toit, panneaux solaires) :
plan de situation, plan de masse avec la construction et les façades concernées, photos. Les façades avant / après restent à dessiner par l'équipe.
usage : python3 existant.py <dossier>
projet['existant'] : objet (« Panneaux solaires »), bats (identifiants des constructions concernées), facades ([[a, b]] en mètres), lignes ([[libellé, valeur]]), notes."""
from commun import *

E_ = d['existant']
OBJ = E_.get('objet', 'Travaux')
MARQ = set(E_.get('bats') or [])
FAC = [(tuple(a), tuple(b)) for a, b in (E_.get('facades') or [])]


def masse():
    m = Masse(f'{OBJ} : construction concernée repérée sur le terrain, prises de vue', MARQ)
    for a, b in FAC:
        m.lig([a, b], lw=LW_COUPE * 3.2, c=ROUGE, z=22)
    m.habillage()
    lignes = [('Terrain', f"{d['surface_terrain']:,} m²".replace(',', ' '))] + [tuple(x) for x in (E_.get('lignes') or [])]
    v = d['voie']
    leg = [(dict(fc='#f1c9c4', ec=ROUGE, lw=LW_COUPE), 'Construction concernée par les travaux')] if MARQ else []
    if FAC:
        leg.append((dict(fc=ROUGE, ec=ROUGE, lw=0), 'Façade ou côté du toit concerné'))
    m.colonne(leg, OBJ.upper(), lignes, ['L\'emprise au sol et le volume de la construction ne changent pas.' if E_.get('sans_emprise', True) else 'Voir la notice.',
                                         d.get('acces') or f"Accès depuis la voie publique ({v['texte']}), inchangé."] + (E_.get('notes') or []) + (d.get('hypotheses') or []))
    fin(m.pl, 'PCMI2')


situation(); masse(); photos()
chiffres({'constructions': len(MARQ), 'facades': len(FAC)})
