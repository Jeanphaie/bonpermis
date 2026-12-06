'use strict';
/* Le terrain d'une adresse, à partir des données publiques gratuites de l'IGN (Géoplateforme et API Carto).
   - GET /api/terrain/adresses?q=...      suggestions d'adresses (Base Adresse Nationale)
   - GET /api/terrain?lon=..&lat=..        parcelle, bâtiments (hauteur à la gouttière), zone du PLU,
                                            secteur protégé (monuments historiques AC1, sites AC2, SPR AC4), commune au RNU
   Chaque source est interrogée séparément : si l'une ne répond pas, le reste est renvoyé et « erreurs » le signale.
   Les données publiques ne sont pas exhaustives (servitudes absentes du Géoportail de l'urbanisme dans certaines communes) :
   l'absence de protection n'est jamais présentée comme une certitude. */

const B = require('./base');
const {fs, path, repondre, journal} = B;

// Prescriptions du PLU qui changent ce qu'on peut construire : signalées en tête dans la fiche de l'équipe.
const ALERTES_PLU = /nappe|inond|submersion|bois[ée]s? class|EBC|continuit|trame|zone humide|recul|retrait|alignement|patrimo|paysag|risque|incendie|al[ée]a|inconstructib|non aedificandi|emplacement r[ée]serv|lisi[èe]re|cours d.eau/i;
const GEOPF = 'https://data.geopf.fr', CARTO = 'https://apicarto.ign.fr/api', GEORISQUES = 'https://www.georisques.gouv.fr/api/v1';
const DELAI = 9000, DUREE_CACHE = 7 * 86400000;
const cache = new Map();

const IGNORES = ['radon', 'pollutionSols'];
const PROTECTIONS = {
  ac1: 'Monument historique ou ses abords',
  ac2: 'Site inscrit ou classé',
  ac4: 'Site patrimonial remarquable'
};

// Les noms du Géoportail de l'urbanisme arrivent parfois mal encodés (« SacrÃ©-CÅur »).
function reparer(s) {
  s = String(s || '');
  if (!/[ÃÅÂ]/.test(s)) return s;
  try { const r = Buffer.from(s, 'latin1').toString('utf8'); return r.includes('�') ? s : r; } catch { return s; }
}

async function lireUrl(url) {
  const r = await fetch(url, {signal: AbortSignal.timeout(DELAI), headers: {'User-Agent': 'bonpermis.fr (service terrain)', Accept: 'application/json'}});
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// ---------- géométrie (degrés, petites distances : projection locale en mètres) ----------
const R = 6378137;
function versMetres(origine) {
  const k = Math.cos(origine[1] * Math.PI / 180);
  return p => [(p[0] - origine[0]) * Math.PI / 180 * R * k, (p[1] - origine[1]) * Math.PI / 180 * R];
}
function anneaux(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates[0]];
  if (geom.type === 'MultiPolygon') return geom.coordinates.map(p => p[0]);
  return [];
}
const plat = ring => ring.map(c => [c[0], c[1]]);
function dedans(pt, ring) {
  let ok = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
function aire(ring, m) { let s = 0; const q = ring.map(m); for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += (q[j][0] + q[i][0]) * (q[j][1] - q[i][1]); return Math.abs(s / 2); }
function centre(ring) { let x = 0, y = 0; const n = ring.length - (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? 1 : 0); for (let i = 0; i < n; i++) { x += ring[i][0]; y += ring[i][1]; } return [x / n, y / n]; }
function boite(rings) {
  let a = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) for (const [x, y] of r) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)];
  return a;
}

// ---------- adresses ----------
async function adresses(req, res, url) {
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 200);
  if (q.length < 3) return repondre(res, 200, {adresses: []});
  if (B.trop('adr:' + B.ip(req), 300)) return repondre(res, 429, {erreur: 'Trop de demandes.'});
  try {
    const j = await lireUrl(`${GEOPF}/geocodage/search?q=${encodeURIComponent(q)}&limit=6&autocomplete=1`);
    const out = (j.features || []).filter(f => f.geometry && f.geometry.coordinates).map(f => ({
      label: f.properties.label, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
      insee: f.properties.citycode, type: f.properties.type,
      rue: f.properties.name, ville: [f.properties.postcode, f.properties.city].filter(Boolean).join(' ')
    }));
    repondre(res, 200, {adresses: out}, {'Cache-Control': 'public, max-age=3600'});
  } catch (e) {
    journal('terrain adresses', e.message);
    repondre(res, 502, {erreur: 'La recherche d\'adresse ne répond pas pour le moment.', adresses: []});
  }
}

// ---------- terrain ----------
async function analyserTerrain(lon, lat) {
  const pt = encodeURIComponent(JSON.stringify({type: 'Point', coordinates: [lon, lat]}));
  const erreurs = [];
  const essai = async (nom, f) => { try { return await f(); } catch (e) { erreurs.push(nom); journal('terrain', nom, e.message); return null; } };

  const [parc, zone, sup, ris] = await Promise.all([
    essai('cadastre', () => lireUrl(`${CARTO}/cadastre/parcelle?geom=${pt}`)),
    essai('plu', () => lireUrl(`${CARTO}/gpu/zone-urba?geom=${pt}`)),
    essai('servitudes', () => lireUrl(`${CARTO}/gpu/assiette-sup-s?geom=${pt}`)),
    essai('risques', () => lireUrl(`${GEORISQUES}/resultats_rapport_risque?latlon=${lon},${lat}`))
  ]);

  const out = {point: [lon, lat], parcelle: null, batiments: [], zone: null, commune: null, protections: [], erreurs};
  const m = versMetres([lon, lat]);

  let fp = parc && (parc.features || [])[0];
  // Le point de l'adresse tombe parfois sur la rue : on retient alors la parcelle la plus proche, à 15 m au plus, et on le signale.
  let approchee = false;
  if (!fp && parc) {
    const dLa = 15 / 111320, mLo = 111320 * Math.cos(lat * Math.PI / 180), dLo = 15 / mLo;
    const carre = encodeURIComponent(JSON.stringify({type: 'Polygon', coordinates: [[[lon - dLo, lat - dLa], [lon + dLo, lat - dLa], [lon + dLo, lat + dLa], [lon - dLo, lat + dLa], [lon - dLo, lat - dLa]]]}));
    const pres = await essai('cadastre', () => lireUrl(`${CARTO}/cadastre/parcelle?geom=${carre}&_limit=30`));
    const distance = g => {
      let best = Infinity; const rings = !g ? [] : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.coordinates;
      for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
        const ax = (r[i][0] - lon) * mLo, ay = (r[i][1] - lat) * 111320, bx = (r[i + 1][0] - lon) * mLo, by = (r[i + 1][1] - lat) * 111320;
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
      return best;
    };
    const proches = ((pres && pres.features) || []).map(x => ({x, d: distance(x.geometry)})).filter(o => o.d <= 15).sort((p, q) => p.d - q.d);
    if (proches.length) { fp = proches[0].x; approchee = true; }
  }
  let ringsParcelle = [];
  if (fp) {
    const p = fp.properties;
    ringsParcelle = anneaux(fp.geometry).map(plat);
    out.parcelle = {
      idu: p.idu, section: p.section, numero: p.numero, commune: p.nom_com, insee: p.code_insee,
      contenance: p.contenance, geometrie: fp.geometry && {type: fp.geometry.type, coordinates: fp.geometry.coordinates},
      surfaceCalculee: Math.round(ringsParcelle.reduce((s, r) => s + aire(r, m), 0))
    };
    if (approchee) out.parcelle.approchee = true;
  }

  // Bâtiments autour de la parcelle (ou du point), avec une marge de 15 m pour voir les voisins.
  const b = ringsParcelle.length ? boite(ringsParcelle) : [lon, lat, lon, lat];
  const dLat = 15 / 111320, dLon = 15 / (111320 * Math.cos(lat * Math.PI / 180));
  const bbox = [b[1] - dLat, b[0] - dLon, b[3] + dLat, b[2] + dLon].map(v => v.toFixed(7)).join(',');
  const insee = out.parcelle ? out.parcelle.insee : null;
  // Parcelles voisines (fond de plan de masse) : celles qui touchent la boîte élargie.
  const bx = [b[0] - dLon, b[1] - dLat, b[2] + dLon, b[3] + dLat];
  const poly = encodeURIComponent(JSON.stringify({type: 'Polygon', coordinates: [[[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]], [bx[0], bx[1]]]]}));
  // Prescriptions et informations du PLU qui touchent la parcelle (nappe, zone inondable, EBC, trame verte, reculs...).
  // Elles ne se voient pas dans la zone seule et font refuser des dossiers : lues sur toute la parcelle, pas sur le point.
  const gParc = fp && fp.geometry ? encodeURIComponent(JSON.stringify(fp.geometry)) : pt;
  const [bati, muni, vois, ...presc] = await Promise.all([
    essai('batiments', () => lireUrl(`${GEOPF}/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&outputFormat=application/json&COUNT=200&BBOX=${bbox},urn:ogc:def:crs:EPSG::4326`)),
    insee ? essai('commune', () => lireUrl(`${CARTO}/gpu/municipality?insee=${encodeURIComponent(insee)}`)) : null,
    essai('voisines', () => lireUrl(`${CARTO}/cadastre/parcelle?geom=${poly}&_limit=60`)),
    ...['prescription-surf', 'prescription-lin', 'prescription-pct', 'info-surf'].map(c => essai('plu-' + c, () => lireUrl(`${CARTO}/gpu/${c}?geom=${gParc}`)))
  ]);
  out.prescriptions = [];
  const vusP = new Set();
  presc.forEach((r, i) => {
    for (const f of (r && r.features) || []) {
      const p = f.properties || {}, libelle = reparer(p.libelle) || '';
      if (!libelle || vusP.has(libelle)) continue; vusP.add(libelle);
      const info = i === 3;
      out.prescriptions.push({libelle, texte: reparer(p.txt) || '', type: (info ? p.typeinf : p.typepsc) || '', information: info,
        alerte: !info && ALERTES_PLU.test(libelle + ' ' + (p.txt || ''))});
    }
  });
  out.prescriptions.sort((a, b) => b.alerte - a.alerte || a.information - b.information);
  out.voisines = [];
  for (const f of (vois && vois.features) || []) {
    if (out.parcelle && f.properties && f.properties.idu === out.parcelle.idu) continue;
    const rs = anneaux(f.geometry).map(plat); if (!rs.length) continue;
    out.voisines.push({numero: f.properties && f.properties.numero ? String(f.properties.numero).replace(/^0+/, '') : '', contour: rs[0]});
  }

  for (const f of (bati && bati.features) || []) {
    const rs = anneaux(f.geometry).map(plat); if (!rs.length) continue;
    const p = f.properties || {};
    if (p.etat_de_l_objet && p.etat_de_l_objet !== 'En service') continue;
    const c = centre(rs[0]);
    out.batiments.push({
      id: p.cleabs || f.id, contour: rs[0],
      surParcelle: ringsParcelle.some(r => dedans(c, r)),
      emprise: Math.round(rs.reduce((s, r) => s + aire(r, m), 0)),
      hauteur: typeof p.hauteur === 'number' ? p.hauteur : null,
      etages: typeof p.nombre_d_etages === 'number' ? p.nombre_d_etages : null,
      usage: p.usage_1 || null, logements: p.nombre_de_logements || 0, leger: !!p.construction_legere
    });
  }

  const fz = zone && (zone.features || [])[0];
  if (fz) {
    const z = fz.properties;
    out.zone = {libelle: z.libelle, libelleLong: reparer(z.libelong), type: z.typezone, document: z.idurba || null, reglement: z.nomfic || null, dateValidite: z.datvalid || null};
  }
  const fm = muni && (muni.features || [])[0];
  if (fm) out.commune = {nom: fm.properties.name, insee: fm.properties.insee, rnu: !!fm.properties.is_rnu, littoral: !!fm.properties.is_coastline};

  const vus = new Set();
  for (const f of (sup && sup.features) || []) {
    const p = f.properties || {}, t = String(p.suptype || '').toLowerCase();
    if (!PROTECTIONS[t]) continue;
    const nom = reparer(p.nomsuplitt) || reparer(p.nomass);
    const cle = t + nom;
    if (vus.has(cle)) continue; vus.add(cle);
    out.protections.push({type: t, libelle: PROTECTIONS[t], nom, detail: p.typeass || ''});
  }
  // Le bâtiment lui-même classé passe avant ses abords, puis par type.
  out.protections.sort((a, c) => (c.detail === 'Monument historique') - (a.detail === 'Monument historique') || a.type.localeCompare(c.type));
  // Risques (Géorisques) : seulement ceux établis à l'adresse et utiles au dossier (zone inondable, argiles, séisme fort…).
  if (ris) {
    out.risques = [];
    const groupes = [ris.risquesNaturels || {}, ris.risquesTechnologiques || {}];
    for (const g of groupes) for (const [code, r] of Object.entries(g)) {
      const st = String((r && r.libelleStatutAdresse) || '');
      if (!r || !r.present || !/^Risque Existant/i.test(st)) continue;
      if (IGNORES.includes(code)) continue;
      if (/faible/i.test(st) && ['seisme', 'retraitGonflementArgile'].includes(code)) continue;
      out.risques.push({code, libelle: String(r.libelle || '').replace(/\bforet\b/, 'forêt'), niveau: st.replace(/^Risque Existant\s*-?\s*/i, '') || null, detail: r.specifique || null});
    }
    out.georisques = ris.url || null;
  } else out.risques = null;
  out.secteurProtege = out.protections.length ? true : (erreurs.includes('servitudes') ? null : false);
  out.date = new Date().toISOString();
  return out;
}

function cheminCache(cle) { return B.chemin('terrain', 'v4-' + cle.replace(/[^\d.,-]/g, '_') + '.json'); }
// Fiche terrain avec cache (mémoire puis disque). Sert à la route publique et au brief de l'équipe.
async function lireTerrain(lon, lat) {
  const cle = lon.toFixed(5) + ',' + lat.toFixed(5);
  const c = cache.get(cle);
  if (c && Date.now() - c.t < DUREE_CACHE) return c.v;
  try { const st = fs.statSync(cheminCache(cle)); if (Date.now() - st.mtimeMs < DUREE_CACHE) { const v = JSON.parse(fs.readFileSync(cheminCache(cle), 'utf8')); cache.set(cle, {t: st.mtimeMs, v}); return v; } } catch {}
  const v = await analyserTerrain(+lon.toFixed(6), +lat.toFixed(6));
  if (!v.erreurs.length && v.parcelle) {
    cache.set(cle, {t: Date.now(), v});
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    try { fs.mkdirSync(path.dirname(cheminCache(cle)), {recursive: true}); fs.writeFileSync(cheminCache(cle), JSON.stringify(v)); } catch {}
  }
  return v;
}
async function terrain(req, res, url) {
  const lon = +url.searchParams.get('lon'), lat = +url.searchParams.get('lat');
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) return repondre(res, 400, {erreur: 'Coordonnées invalides.'});
  if (B.trop('terrain:' + B.ip(req), 120)) return repondre(res, 429, {erreur: 'Trop de demandes. Réessayez dans quelques minutes.'});
  repondre(res, 200, await lireTerrain(lon, lat));
}

// ---------- fonds de plan (tuiles IGN relayées par bonpermis.fr : la page n'appelle que son propre site) ----------
const COUCHES = {
  ortho: {layer: 'ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg', ext: 'jpg', max: 20},
  plan: {layer: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', format: 'image/png', ext: 'png', max: 19}
};
async function tuile(req, res, url) {
  const c = COUCHES[url.searchParams.get('c')], z = +url.searchParams.get('z'), x = +url.searchParams.get('x'), y = +url.searchParams.get('y');
  if (!c || !Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 12 || z > c.max || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return repondre(res, 400, {erreur: 'Tuile invalide.'});
  const f = B.chemin('tuiles', url.searchParams.get('c'), String(z), String(x), y + '.' + c.ext);
  const envoyer = b => { res.writeHead(200, {'Content-Type': c.format, 'Content-Length': b.length, 'Cache-Control': 'public, max-age=2592000', 'X-Content-Type-Options': 'nosniff'}); res.end(b); };
  try { const st = fs.statSync(f); if (Date.now() - st.mtimeMs < 90 * 86400000) return envoyer(fs.readFileSync(f)); } catch {}
  if (B.trop('tuile:' + B.ip(req), 3000)) return repondre(res, 429, {erreur: 'Trop de demandes.'});
  try {
    const r = await fetch(`${GEOPF}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${c.layer}&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=${encodeURIComponent(c.format)}`, {signal: AbortSignal.timeout(DELAI), headers: {'User-Agent': 'bonpermis.fr (service terrain)'}});
    if (!r.ok || !String(r.headers.get('content-type') || '').startsWith('image/')) return repondre(res, 404, {erreur: 'Tuile indisponible.'});
    const b = Buffer.from(await r.arrayBuffer());
    try { fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, b); } catch {}
    envoyer(b);
  } catch (e) { journal('terrain tuile', e.message); repondre(res, 502, {erreur: 'Fond de plan indisponible.'}); }
}

// ---------- règlement du PLU (Géoportail de l'urbanisme) : texte des pages demandées, pour préparer les fiches zone ----------
// GET /api/terrain/reglement?doc=<gpu_doc_id>&part=<partition>&fic=<fichier.pdf>&de=118&a=140
// Seuls les PDF du Géoportail de l'urbanisme sont acceptés ; le fichier est gardé 30 jours ; 40 pages au plus par appel.
const {execFile} = require('child_process');
async function reglement(req, res, url) {
  const doc = url.searchParams.get('doc') || '', part = url.searchParams.get('part') || '', fic = (url.searchParams.get('fic') || '').replace(/#.*$/, '');
  const de = Math.max(1, +url.searchParams.get('de') || 1), a = Math.min(de + 39, +url.searchParams.get('a') || de + 19);
  if (!/^[0-9a-f]{32}$/.test(doc) || !/^(DU|PSMV)_[0-9A-Za-z]{3,20}$/.test(part) || !/^[\w.-]{5,120}\.pdf$/i.test(fic)) return repondre(res, 400, {erreur: 'Document invalide.'});
  if (B.trop('reglement:' + B.ip(req), 200)) return repondre(res, 429, {erreur: 'Trop de demandes.'});
  const f = B.chemin('plu', doc, fic);
  try {
    let ok = false; try { ok = Date.now() - fs.statSync(f).mtimeMs < 30 * 86400000; } catch {}
    if (!ok) {
      const r = await fetch(`${GEOPF}/annexes/gpu/documents/${part}/${doc}/${encodeURIComponent(fic)}`, {signal: AbortSignal.timeout(60000), headers: {'User-Agent': 'bonpermis.fr (service terrain)'}});
      if (!r.ok) return repondre(res, 404, {erreur: 'Règlement introuvable sur le Géoportail de l\'urbanisme.'});
      const b = Buffer.from(await r.arrayBuffer()); if (b.length > 150 * 1048576) return repondre(res, 413, {erreur: 'Fichier trop lourd.'});
      fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, b);
    }
    const texte = await new Promise((ok, ko) => execFile('pdftotext', ['-layout', '-enc', 'UTF-8', '-f', String(de), '-l', String(a), f, '-'], {timeout: 60000, maxBuffer: 20 * 1048576}, (e, out) => e ? ko(e) : ok(out)));
    const pages = texte.split('\f').map((p, i) => `===== page ${de + i} =====\n${p.trim()}`).filter(p => !/=====\n$/.test(p));
    res.writeHead(200, {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(pages.join('\n\n'));
  } catch (e) { journal('terrain reglement', e.message); repondre(res, 502, {erreur: 'Lecture du règlement impossible.'}); }
}

module.exports = {reglement, tuile, adresses, terrain, lireTerrain, analyserTerrain, reparer, _geo: {dedans, aire, versMetres, centre}};
