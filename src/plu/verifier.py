#!/usr/bin/env python3
"""Vérifie les fiches PLU avant de les pousser : python3 src/plu/verifier.py [DU_xxxx ...]

Erreurs (le site les lirait mal, à corriger avant push) :
  JSON illisible, tiret cadratin, bloc document incomplet, bloc regles mal formé (type, valeur hors bornes),
  _document.json qui affecte un libellé à une fiche absente ou à un secteur absent de regles.secteurs.
Avertissements (à regarder, pas bloquant) :
  fiche sans bloc regles, nombre sans page, fiche sur un autre idurba que _document.json, libellés non couverts.
Code de sortie 1 s'il y a au moins une erreur."""
import json, os, sys

RACINE = os.path.dirname(os.path.abspath(__file__))
NOMBRES = {'emprise_max_pct': (0, 100), 'hauteur_max_m': (1, 80), 'hauteur_egout_max_m': (1, 80), 'annexe_hauteur_max_m': (1, 15),
           'recul_voie_min_m': (0, 100), 'limites_retrait_min_m': (0, 30), 'entre_constructions_min_m': (0, 50),
           'pleine_terre_min_pct': (0, 100), 'cloture_voie_max_m': (0.3, 4), 'cloture_limite_max_m': (0.3, 4),
           'mur_plein_max_m': (0, 4), 'piscine_limite_min_m': (0, 20)}
CHOIX = {'habitation_neuve': {'oui', 'non', 'conditions'}, 'extension_habitation': {'oui', 'non', 'conditions'},
         'toit_plat': {'autorise', 'interdit', 'conditions'}, 'hauteur_point': {'faitage', 'point_haut', 'egout', 'acrotere'}}
TEXTES = {'hauteur_niveaux', 'recul_voie', 'limites', 'pente_toit', 'stationnement_logement', 'emprise_texte', 'hauteur_texte', 'pleine_terre'}
CONNUES = set(NOMBRES) | set(CHOIX) | TEXTES | {'valeurs_au_plan', 'pages', 'secteurs', 'secteur', 'precisions'}


def verifier_regles(r, ou, err, avert):
    if not isinstance(r, dict):
        err.append(f'{ou} : regles n\'est pas un objet'); return
    for k, v in r.items():
        if k not in CONNUES:
            avert.append(f'{ou} : clé inconnue « {k} »')
        if v is None:
            continue
        if k in NOMBRES:
            if not isinstance(v, (int, float)) or isinstance(v, bool):
                err.append(f'{ou} : {k} doit être un nombre ou null ({v!r})')
            elif not NOMBRES[k][0] <= v <= NOMBRES[k][1]:
                err.append(f'{ou} : {k} = {v} hors bornes {NOMBRES[k]}')
            elif not (r.get('pages') or {}).get(k):
                avert.append(f'{ou} : {k} sans page')
        elif k in CHOIX and v not in CHOIX[k]:
            err.append(f'{ou} : {k} = {v!r}, attendu {sorted(CHOIX[k])}')
        elif k in TEXTES and not isinstance(v, str):
            err.append(f'{ou} : {k} doit être un texte')
        elif k == 'valeurs_au_plan' and (not isinstance(v, list) or any(x not in CONNUES or x in ('pages', 'secteurs', 'secteur', 'valeurs_au_plan') for x in v)):
            err.append(f'{ou} : valeurs_au_plan doit lister des clés de regles ({v!r})')
        elif k == 'pages' and not isinstance(v, dict):
            err.append(f'{ou} : pages doit être un objet')
    s = r.get('secteurs')
    if s is not None:
        if not isinstance(s, dict):
            err.append(f'{ou} : secteurs doit être un objet')
        else:
            for nom, sr in s.items():
                if isinstance(sr, dict) and 'secteurs' in sr:
                    err.append(f'{ou} : secteur {nom} imbrique des secteurs')
                verifier_regles({**(sr if isinstance(sr, dict) else {}), 'pages': {**(r.get('pages') or {}), **((sr or {}).get('pages') or {})}}, f'{ou} secteur {nom}', err, avert)


def verifier_partition(part, err, avert):
    d = os.path.join(RACINE, part)
    fiches = {}
    for f in sorted(os.listdir(d)):
        if not f.endswith('.json'):
            continue
        p = os.path.join(d, f)
        txt = open(p, encoding='utf-8').read()
        try:
            j = json.loads(txt)
        except Exception as e:
            err.append(f'{part}/{f} : JSON illisible ({e})'); continue
        if '—' in txt:
            err.append(f'{part}/{f} : tiret cadratin')
        if f.startswith('_'):
            continue
        fiches[f[:-5]] = j
        if '@' in f and not os.path.exists(os.path.join(d, f.split('@')[0] + '.json')):
            avert.append(f'{part}/{f} : variante communale sans fiche de base')
        doc = j.get('document') or {}
        for k in ('partition', 'idurba', 'fichier'):
            if not doc.get(k):
                (err if k == 'partition' else avert).append(f'{part}/{f} : document.{k} manquant')
        if doc.get('partition') and doc['partition'] != part:
            err.append(f'{part}/{f} : document.partition = {doc["partition"]}')
        if 'regles' in j:
            verifier_regles(j['regles'], f'{part}/{f}', err, avert)
        else:
            avert.append(f'{part}/{f} : pas de bloc regles (contrôles automatiques limités)')
    meta_p = os.path.join(d, '_document.json')
    if not os.path.exists(meta_p):
        avert.append(f'{part} : pas de _document.json (rattachement des secteurs par le nom seulement)')
        return len(fiches)
    try:
        meta = json.load(open(meta_p, encoding='utf-8'))
    except Exception:
        return len(fiches)
    aff, sect = meta.get('affectation') or {}, meta.get('secteur') or {}
    for lib, fic in aff.items():
        if fic is None:
            continue
        if fic not in fiches:
            err.append(f'{part} : {lib} affecté à {fic}, fiche absente')
        elif lib in sect and sect[lib] not in ((fiches[fic].get('regles') or {}).get('secteurs') or {}):
            err.append(f'{part} : {lib} -> secteur {sect[lib]} absent de {fic}.regles.secteurs')
    for fic, j in fiches.items():
        idf = (j.get('document') or {}).get('idurba')
        if meta.get('idurba') and idf and str(idf).lower() != str(meta['idurba']).lower():
            avert.append(f'{part}/{fic} : fiche sur {idf}, Géoportail sur {meta["idurba"]}')
    nc = [k for k, v in aff.items() if v is None]
    if nc:
        avert.append(f'{part} : {len(nc)} libellé(s) U/AU sans fiche : {", ".join(nc[:12])}{"..." if len(nc) > 12 else ""}')
    return len(fiches)


def main():
    parts = sys.argv[1:] or sorted(p for p in os.listdir(RACINE) if p.startswith(('DU_', 'PSMV_')) and os.path.isdir(os.path.join(RACINE, p)))
    err, avert, n = [], [], 0
    for p in parts:
        n += verifier_partition(p, err, avert)
    for a in avert:
        print('  avertissement :', a)
    for e in err:
        print('ERREUR :', e)
    print(f'{len(parts)} documents, {n} fiches, {len(err)} erreur(s), {len(avert)} avertissement(s).')
    sys.exit(1 if err else 0)


if __name__ == '__main__':
    main()
