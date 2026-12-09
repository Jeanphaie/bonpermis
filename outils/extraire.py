#!/usr/bin/env python3
"""Extraction des règlements de PLU du Géoportail de l'urbanisme, exécutée par GitHub Actions (branche plu-textes).

Entrée : a_extraire.txt, une ligne par document :
  DU_02408              partition connue
  64122                 code INSEE (PLU communal DU_<insee>, sinon document trouvé au point de la mairie)
  64122 Biarritz        code INSEE et nom (nom utilisé pour géocoder la mairie si besoin)
  # commentaire, ligne ignorée ; ajouter « !refaire » en fin de ligne pour forcer une nouvelle extraction.

Sortie, par document, dans textes/<partition>/ :
  document.json   fiche du document en vigueur (Géoportail), liste des fichiers, fichiers extraits, pages lues par OCR
  zones.json      libellés de zones du Géoportail (WFS zone_urba) : libellé, libellé long, type, nombre de polygones
  <fichier>.txt   texte page par page (« ===== page N ===== », « [OCR] » quand la page était une image) :
                  règlements écrits et OAP. Même découpage que /api/terrain/reglement (pdftotext -layout).
textes/index.json : documents extraits. textes/journal.txt : compte rendu de la dernière exécution (à lire depuis le cloud).
Un document déjà extrait sur le même idurba n'est pas refait."""
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone

GPU = 'https://www.geoportail-urbanisme.gouv.fr/api'
GEOPF = 'https://data.geopf.fr'
CARTO = 'https://apicarto.ign.fr/api'
UA = {'User-Agent': 'bonpermis.fr (extraction des reglements PLU)'}
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, 'textes')
OCR_MAX = int(os.environ.get('OCR_MAX', '600'))   # pages OCR au plus par fichier
journal = []
LISTE = os.environ.get('LISTE', 'a_extraire.txt')
PART, NPARTS = int(os.environ.get('PART', '0')), int(os.environ.get('NPARTS', '1'))
JOURNAL = 'journal.txt' if NPARTS == 1 else ('journal_' + ('' if LISTE == 'a_extraire_paralleles.txt' else LISTE[:-4] + '_') + f'{PART}.txt')


def log(*a):
    ligne = ' '.join(str(x) for x in a)
    print(ligne, flush=True)
    journal.append(ligne)


def get(url, binaire=False, essais=3, delai=120):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=delai) as r:
                b = r.read()
                return b if binaire else json.loads(b.decode('utf-8'))
        except Exception as e:
            if i == essais - 1:
                raise
            time.sleep(5 * (i + 1))


def doc_en_vigueur(part):
    docs = get(f'{GPU}/document?partition={part}')
    tous = docs or []
    docs = [d for d in tous if d.get('effectiveStatus') == 'EN_VIGUEUR'] or [d for d in tous if d.get('status') == 'document.production']
    if not docs and tous:
        log(f'{part} : statuts trouvés {sorted(set((str(d.get("effectiveStatus")), str(d.get("status"))) for d in tous))}, on prend le plus récent publié')
        docs = sorted([d for d in tous if d.get('status') != 'document.deleted'], key=lambda d: str(d.get('updateDate') or d.get('uploadDate') or d.get('publicationDate') or ''), reverse=True)
    if docs:
        return docs[0]
    # Repli : la couche WFS « document » de l'inventaire national (l'API du GPU peut ne lister que des versions archivées).
    inv = os.path.join(RACINE, 'inventaire', 'document.json')
    if os.path.exists(inv):
        cands = [x for x in json.load(open(inv, encoding='utf-8')) if x.get('partition') == part and x.get('gpu_status') == 'production']
        if cands:
            x = max(cands, key=lambda x: str(x.get('gpu_timestamp') or ''))
            log(f'{part} : document pris dans l\'inventaire ({x.get("name")})')
            return {'id': x['gpu_doc_id'], 'originalName': x.get('name'), 'type': x.get('du_type'), 'publicationDate': x.get('gpu_timestamp'), 'grid': {'title': x.get('grid_title')}}
    return None


def partition_par_point(insee, nom):
    q = f'mairie {nom or ""} {insee}'.strip()
    g = get(f'{GEOPF}/geocodage/search?' + urllib.parse.urlencode({'q': q, 'limit': 1, 'citycode': insee}))
    if not g.get('features'):
        g = get(f'{GEOPF}/geocodage/search?' + urllib.parse.urlencode({'q': nom or insee, 'limit': 1, 'type': 'municipality', 'citycode': insee}))
    lon, lat = g['features'][0]['geometry']['coordinates']
    geom = json.dumps({'type': 'Point', 'coordinates': [lon, lat]})
    z = get(f'{CARTO}/gpu/zone-urba?' + urllib.parse.urlencode({'geom': geom}))
    for f in z.get('features', []):
        p = f['properties'].get('partition')
        if p:
            return p
    return None


def zones(part):
    vus, debut = {}, 0
    while True:
        u = (f'{GEOPF}/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=wfs_du:zone_urba&outputFormat=application/json'
             f'&COUNT=5000&STARTINDEX={debut}&PROPERTYNAME=libelle,libelong,typezone,idurba&CQL_FILTER=' + urllib.parse.quote(f"partition='{part}'"))
        j = get(u)
        for f in j.get('features', []):
            p = f['properties']
            k = p.get('libelle')
            v = vus.setdefault(k, {'libelle': k, 'libelong': p.get('libelong'), 'typezone': p.get('typezone'), 'idurba': p.get('idurba'), 'polygones': 0})
            v['polygones'] += 1
        n = len(j.get('features', []))
        if n < 5000:
            break
        debut += 5000
    return sorted(vus.values(), key=lambda v: (v['typezone'] or '', v['libelle'] or ''))


def texte_pdf(pdf, txt, ocr_max=None):
    """pdftotext page par page ; OCR (tesseract, français) pour les pages presque vides."""
    out = subprocess.run(['pdftotext', '-layout', '-enc', 'UTF-8', pdf, '-'], capture_output=True, timeout=1800).stdout.decode('utf-8', 'replace')
    pages = out.split('\f')
    if pages and not pages[-1].strip():
        pages = pages[:-1]
    ocr = []
    for i, p in enumerate(pages):
        if len(re.sub(r'\s', '', p)) < 40 and len(ocr) < (OCR_MAX if ocr_max is None else ocr_max):
            n = i + 1
            try:
                subprocess.run(['pdftoppm', '-f', str(n), '-l', str(n), '-r', '200', '-gray', '-png', '-singlefile', pdf, '/tmp/ocr'], check=True, timeout=120, capture_output=True)
                t = subprocess.run(['tesseract', '/tmp/ocr.png', '-', '-l', 'fra', '--psm', '6'], capture_output=True, timeout=180).stdout.decode('utf-8', 'replace')
                if len(re.sub(r'\s', '', t)) >= 20:
                    pages[i] = '[OCR] ' + t
                    ocr.append(n)
            except Exception:
                pass
    with open(txt, 'w', encoding='utf-8') as f:
        for i, p in enumerate(pages):
            f.write(f'===== page {i + 1} =====\n{p.strip()}\n\n')
    return len(pages), ocr


def communes(part):
    """Communes couvertes : celles de l'intercommunalité (SIREN à 9 chiffres) ou la commune (code INSEE)."""
    code = part.split('_', 1)[1]
    try:
        if re.match(r'^\d{9}$', code):
            return [{'code': c['code'], 'nom': c['nom']} for c in get(f'https://geo.api.gouv.fr/epcis/{code}/communes?fields=nom,code')]
        c = get(f'https://geo.api.gouv.fr/communes/{code}?fields=nom,code')
        return [{'code': c['code'], 'nom': c['nom']}]
    except Exception as e:
        log(f'{part} : communes ERREUR {e}')
        return []


def extraire(part, forcer):
    d = doc_en_vigueur(part)
    if not d:
        log(f'{part} : aucun document en vigueur au Géoportail')
        return None
    rep = os.path.join(SORTIE, part)
    meta_p = os.path.join(rep, 'document.json')
    if not forcer and os.path.exists(meta_p):
        try:
            ancien = json.load(open(meta_p, encoding='utf-8'))
            if ancien.get('idurba') == d.get('originalName') and ancien.get('fichiers_extraits'):
                if not ancien.get('communes'):
                    ancien['communes'] = communes(part)
                    json.dump(ancien, open(meta_p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
                log(f'{part} : déjà extrait ({ancien["idurba"]}), ignoré')
                return ancien
        except Exception:
            pass
    os.makedirs(rep, exist_ok=True)
    fichiers = get(f'{GPU}/document/{d["id"]}/files')
    a_lire = [f for f in fichiers if re.search(r'reglement', f['name'], re.I) and not re.search(r'graphique|zonage|plan', f['name'], re.I)]
    a_lire += [f for f in fichiers if re.search(r'oap|orientation', f['name'] + ' ' + (f.get('title') or ''), re.I)]
    extraits = []
    for f in a_lire:
        nom = f['name']
        url = f'{GEOPF}/annexes/gpu/documents/{part}/{d["id"]}/{urllib.parse.quote(nom)}'
        pdf = '/tmp/doc.pdf'
        try:
            b = get(url, binaire=True, delai=600)
            open(pdf, 'wb').write(b)
            n, ocr = texte_pdf(pdf, os.path.join(rep, nom[:-4] + '.txt'), None if 'regl' in nom.lower() else 20)
            extraits.append({'fichier': nom, 'titre': f.get('title'), 'pages': n, 'pages_ocr': ocr, 'octets': len(b)})
            log(f'{part} : {nom} {n} pages, {len(ocr)} en OCR')
        except Exception as e:
            extraits.append({'fichier': nom, 'titre': f.get('title'), 'erreur': str(e)[:200]})
            log(f'{part} : {nom} ERREUR {e}')
    try:
        z = zones(part)
        json.dump(z, open(os.path.join(rep, 'zones.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception as e:
        z = []
        log(f'{part} : zones ERREUR {e}')
    meta = {'partition': part, 'gpu_doc_id': d['id'], 'idurba': d.get('originalName'), 'type': d.get('type'),
            'publication': d.get('publicationDate'), 'territoire': (d.get('grid') or {}).get('title'),
            'fichiers': [{'nom': f['name'], 'titre': f.get('title'), 'rubrique': f.get('path')} for f in fichiers],
            'fichiers_extraits': extraits, 'communes': communes(part), 'zones_U_AU': sorted({x['libelle'] for x in z if (x['typezone'] or '').startswith(('U', 'AU'))}),
            'extrait_le': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')}
    json.dump(meta, open(meta_p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return meta


def pages_liste(spec):
    out = []
    for morceau in spec.split(','):
        a, _, b = morceau.strip().partition('-')
        if a.isdigit():
            out += list(range(int(a), int(b or a) + 1))
    return out


def imager():
    """a_imager.txt : '<partition> <fichier.pdf> <pages>' (ex. 75,76,131-133). Images couleur des pages (tableaux à cases, schémas)."""
    chemin = os.path.join(RACINE, 'a_imager.txt')
    if not os.path.exists(chemin):
        return
    for l in open(chemin, encoding='utf-8'):
        l = l.strip()
        if not l or l.startswith('#'):
            continue
        try:
            part, fichier, spec = l.split(None, 2)
            meta = json.load(open(os.path.join(SORTIE, part, 'document.json'), encoding='utf-8'))
            dossier = os.path.join(SORTIE, part, 'images')
            os.makedirs(dossier, exist_ok=True)
            base = fichier.rsplit('.', 1)[0]
            manque = [n for n in pages_liste(spec) if not os.path.exists(os.path.join(dossier, f'{base}_p{n:03d}.png'))]
            if not manque:
                continue
            pdf = '/tmp/imager.pdf'
            open(pdf, 'wb').write(get(f'{GEOPF}/annexes/gpu/documents/{part}/{meta["gpu_doc_id"]}/{urllib.parse.quote(fichier)}', binaire=True))
            for n in manque:
                sortie = os.path.join(dossier, f'{base}_p{n:03d}')
                subprocess.run(['pdftoppm', '-f', str(n), '-l', str(n), '-r', '110', '-png', '-singlefile', pdf, sortie], check=True, timeout=120, capture_output=True)
            log(f'{part} : {len(manque)} image(s) de {fichier}')
        except Exception as e:
            log(f'{l} : images ERREUR {e}')


DEBUT = time.time()
BUDGET = int(os.environ.get('BUDGET_MIN', '300')) * 60


def enregistrer(message):
    """Sur GitHub Actions : commit et push au fil de l'eau, pour ne rien perdre si le job s'arrête."""
    if not os.environ.get('GITHUB_ACTIONS'):
        return
    open(os.path.join(SORTIE, JOURNAL), 'w', encoding='utf-8').write('\n'.join(journal) + '\n')
    cmd = f'git add textes inventaire 2>/dev/null; git commit -q -m "{message}" && for i in 1 2 3; do git pull -q --rebase origin plu-textes && git push -q origin HEAD:plu-textes && break; sleep 5; done'
    subprocess.run(['bash', '-c', cmd], capture_output=True, timeout=600)


def main():
    lignes = [l.strip() for l in open(os.path.join(RACINE, LISTE), encoding='utf-8') if l.strip() and not l.lstrip().startswith('#')]
    if NPARTS > 1:
        lignes = [l for i, l in enumerate(lignes) if i % NPARTS == PART]
    os.makedirs(SORTIE, exist_ok=True)
    log(f'Exécution du {datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")} UTC, {len(lignes)} ligne(s)')
    for l in lignes:
        forcer = '!refaire' in l
        l = l.replace('!refaire', '').strip()
        try:
            if re.match(r'^(DU|PSMV)_\w+$', l):
                part = l
            else:
                m = re.match(r'^(\d[\dAB]\d{3})\s*(.*)$', l)
                if not m:
                    log(f'Ligne non comprise : {l}')
                    continue
                insee, nom = m.group(1), m.group(2)
                part = f'DU_{insee}' if doc_en_vigueur(f'DU_{insee}') else partition_par_point(insee, nom)
                if not part:
                    log(f'{l} : pas de document d\'urbanisme trouvé (RNU ou carte communale ?)')
                    continue
                log(f'{l} -> {part}')
            extraire(part, forcer)
            enregistrer(f'Textes PLU : {part}')
            if time.time() - DEBUT > BUDGET:
                log('Budget de temps atteint, la suite au prochain passage')
                break
        except Exception as e:
            log(f'{l} : ERREUR {e}')
    if NPARTS == 1:
        imager()
    index = {}
    for p in sorted(os.listdir(SORTIE)):
        mp = os.path.join(SORTIE, p, 'document.json')
        if os.path.exists(mp):
            m = json.load(open(mp, encoding='utf-8'))
            index[p] = {'idurba': m.get('idurba'), 'territoire': m.get('territoire'), 'extrait_le': m.get('extrait_le'),
                        'fichiers': [f['fichier'] for f in m.get('fichiers_extraits', []) if 'erreur' not in f], 'zones_U_AU': len(m.get('zones_U_AU', []))}
    if NPARTS == 1:
        json.dump(index, open(os.path.join(SORTIE, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    open(os.path.join(SORTIE, JOURNAL), 'w', encoding='utf-8').write('\n'.join(journal) + '\n')


if __name__ == '__main__':
    main()
