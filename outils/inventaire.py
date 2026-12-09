#!/usr/bin/env python3
"""Inventaire national : documents d'urbanisme en vigueur et communes couvertes.

Écrit inventaire/couches.txt (couches wfs_du disponibles), inventaire/<couche>.json pour doc_urba et doc_urba_com,
et inventaire/communes.json (code, nom, population, EPCI) depuis geo.api.gouv.fr.
Ne se relance que si inventaire/a_refaire existe ou si le dossier est vide.
"""
import json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
import extraire
from extraire import get, log, GEOPF, RACINE

SORTIE = os.path.join(RACINE, 'inventaire')


def wfs(couche, proprietes=None):
    out, debut = [], 0
    while True:
        q = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': couche,
             'OUTPUTFORMAT': 'application/json', 'COUNT': '5000', 'STARTINDEX': str(debut)}
        if proprietes:
            q['PROPERTYNAME'] = proprietes
        page = get(f'{GEOPF}/wfs/ows?' + urllib.parse.urlencode(q))
        feats = page.get('features', [])
        out += [f.get('properties', {}) for f in feats]
        if len(feats) < 5000:
            return out
        debut += 5000


def main():
    os.makedirs(SORTIE, exist_ok=True)
    marque = os.path.join(SORTIE, 'a_refaire')
    if os.path.exists(os.path.join(SORTIE, 'communes.json')) and not os.path.exists(marque):
        return
    cap = get(f'{GEOPF}/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities', binaire=True).decode('utf-8', 'replace')
    couches = sorted(set(re.findall(r'<(?:wfs:)?Name>(wfs_du:[^<]+)</', cap)))
    open(os.path.join(SORTIE, 'couches.txt'), 'w').write('\n'.join(couches) + '\n')
    log(f'inventaire : {len(couches)} couches wfs_du')
    for c in couches:
        if re.search(r'doc_urba|document', c, re.I):
            try:
                lignes = wfs(c)
                json.dump(lignes, open(os.path.join(SORTIE, c.split(':')[1] + '.json'), 'w', encoding='utf-8'), ensure_ascii=False)
                log(f'inventaire : {c} {len(lignes)} lignes')
            except Exception as e:
                log(f'inventaire : {c} ERREUR {e}')
    communes = get('https://geo.api.gouv.fr/communes?fields=code,nom,population,codeEpci,codeDepartement')
    json.dump(communes, open(os.path.join(SORTIE, 'communes.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    log(f'inventaire : {len(communes)} communes')
    if os.path.exists(marque):
        os.remove(marque)


if __name__ == '__main__':
    try:
        main()
    finally:
        if extraire.journal:
            os.makedirs(SORTIE, exist_ok=True)
            open(os.path.join(SORTIE, 'journal.txt'), 'w', encoding='utf-8').write('\n'.join(extraire.journal) + '\n')
