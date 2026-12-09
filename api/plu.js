'use strict';
/* Fiches PLU par zone : src/plu/<partition>/<zone>.json, et src/plu/<partition>/_document.json (libellés du Géoportail -> fiche).
   trouver(zone) retrouve la fiche qui s'applique au libellé de zone renvoyé par le Géoportail de l'urbanisme (/api/terrain),
   dit comment elle a été trouvée et si elle porte sur le document en vigueur. Les fiches sont des brouillons : l'équipe vérifie.
   GET /api/admin/plu?lon=&lat=  (équipe) : fiche terrain + fiche PLU + règles retenues pour le secteur. */

const B = require('./base');
const {fs, path, repondre} = B;
const DOSSIER = path.join(B.RACINE, 'src', 'plu');
const RELIRE = 60000;
let memo = {t: 0, docs: {}};

// Les fiches changent à chaque push : relues au plus une fois par minute.
function charger() {
  if (Date.now() - memo.t < RELIRE) return memo.docs;
  const docs = {};
  let parts = [];
  try { parts = fs.readdirSync(DOSSIER).filter(p => /^(DU|PSMV)_[\w]+$/.test(p)); } catch { parts = []; }
  for (const p of parts) {
    let fichiers = [];
    try { fichiers = fs.readdirSync(path.join(DOSSIER, p)).filter(f => f.endsWith('.json') && !f.startsWith('_') && !f.includes('@')); } catch { continue; }
    let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(DOSSIER, p, '_document.json'), 'utf8')); } catch {}
    docs[p] = {meta, zones: fichiers.map(f => f.slice(0, -5))};
  }
  memo = {t: Date.now(), docs};
  return docs;
}
function lire(part, zone) {
  try { return JSON.parse(fs.readFileSync(path.join(DOSSIER, part, zone + '.json'), 'utf8')); } catch { return null; }
}
const partitionDe = idurba => 'DU_' + String(idurba || '').split('_')[0].replace(/\W/g, '');
// Chiffres romains des zones AU (IAU = 1AU, IIAU = 2AU) et casse ignorés pour comparer.
const norm = z => String(z || '').replace(/^IIAU/i, '2AU').replace(/^IAU/i, '1AU').toUpperCase().replace(/[^A-Z0-9.]/g, '');

// Règles retenues : celles de la zone, remplacées par celles du secteur quand le règlement en donne.
function reglesEffectives(fiche, secteur) {
  const r = (fiche && fiche.regles) || null;
  if (!r) return null;
  const s = secteur && r.secteurs && r.secteurs[secteur];
  const out = {...r}; delete out.secteurs;
  if (s) { for (const [k, v] of Object.entries(s)) if (k !== 'pages' && v !== undefined) out[k] = v; out.pages = {...(r.pages || {}), ...(s.pages || {})}; }
  out.secteur = s ? secteur : null;
  return out;
}

/* zone : t.zone de /api/terrain ({libelle, document, ...}).
   Sortie : null si pas de zone ; sinon {partition, libelle, fiche|null, fichier, secteur, correspondance, aJour, raison}.
   correspondance : 'document' (affectation vérifiée dans _document.json), 'exacte' (même nom de fichier),
   'approchee' (secteur rattaché à sa zone par le nom : à confirmer). */
// Noms de commune comparés sans accents, casse ni tirets.
const simple = c => String(c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function trouver(zone, commune, insee) {
  if (!zone || !zone.document || !zone.libelle) return null;
  const docs = charger(), part = partitionDe(zone.document), libelle = String(zone.libelle);
  const out = {partition: part, libelle, document: zone.document, fiche: null, fichier: null, secteur: null, correspondance: null, aJour: null, raison: null};
  const doc = docs[part];
  if (!doc) { out.raison = 'Aucune fiche pour ce document d\'urbanisme.'; return out; }
  const aff = doc.meta && doc.meta.affectation;
  if (aff && Object.prototype.hasOwnProperty.call(aff, libelle)) {
    if (!aff[libelle]) { out.raison = `Zone ${libelle} pas encore traitée pour ce document.`; return out; }
    out.fichier = aff[libelle]; out.correspondance = 'document';
    out.secteur = (doc.meta.secteur && doc.meta.secteur[libelle]) || null;
  } else if (doc.zones.includes(libelle)) {
    out.fichier = libelle; out.correspondance = 'exacte';
  } else {
    // Secteur non listé : on le rattache à la zone dont le nom le précède (UBr -> UB, UZc1 -> UZc),
    // seulement si la suite commence par une minuscule ou un chiffre (UBA n'est pas un secteur de UB).
    const n = norm(libelle);
    const cand = doc.zones.filter(z => { const nz = norm(z); if (!nz || !n.startsWith(nz) || n === nz) return false; const reste = libelle.slice(z.length); return reste && /^[a-z0-9.*_-]/.test(reste); })
      .sort((a, b) => b.length - a.length);
    if (cand.length) { out.fichier = cand[0]; out.correspondance = 'approchee'; }
    else if (doc.zones.some(z => norm(z) === n)) { out.fichier = doc.zones.find(z => norm(z) === n); out.correspondance = 'approchee'; }
  }
  if (!out.fichier) { out.raison = `Zone ${libelle} pas encore traitée pour ce document.`; return out; }
  // PLUi aux règles propres à une commune ou à un groupe de communes : variante <zone>@<groupe>.json, le groupe étant donné
  // par _document.json (groupes : {nom: [communes ou codes INSEE]}), ou <zone>@<insee>.json.
  const grp = (doc.meta && doc.meta.groupes) || {};
  const groupes = Object.keys(grp).filter(k => Array.isArray(grp[k]) && grp[k].some(c => (commune && simple(c) === simple(commune)) || (insee && String(c) === String(insee))));
  for (const suffixe of [...groupes, insee && /^\d[\dAB]\d{3}$/.test(String(insee)) ? String(insee) : null]) {
    if (suffixe && lire(part, out.fichier + '@' + suffixe)) { out.fichier = out.fichier + '@' + suffixe; out.varianteCommune = true; break; }
  }
  out.fiche = lire(part, out.fichier);
  if (!out.fiche) { out.raison = 'Fiche illisible.'; out.fichier = null; return out; }
  if (!out.secteur && out.fiche.regles && out.fiche.regles.secteurs && out.fiche.regles.secteurs[libelle]) out.secteur = libelle;
  const idFiche = out.fiche.document && out.fiche.document.idurba;
  out.aJour = idFiche ? String(idFiche).toLowerCase() === String(zone.document).toLowerCase() : null;
  // Secteur porté par le libellé long du polygone (ex. Metz : libellé « UA », libellé long « UAV2 » -> secteur UAV).
  if (doc.meta && (doc.meta.secteur_par_libelle_long || !out.secteur) && zone.libelleLong && out.fiche.regles && out.fiche.regles.secteurs) {
    const ll = String(zone.libelleLong).toUpperCase().replace(/\s+/g, '');
    const cle = Object.keys(out.fiche.regles.secteurs).filter(k => k.length >= 2 && ll.startsWith(k.toUpperCase().replace(/\s+/g, '')) && (ll.length === k.replace(/\s+/g, '').length || !/[a-z0-9]/i.test(ll[k.replace(/\s+/g, '').length]) || /\d/.test(ll[k.replace(/\s+/g, '').length]))).sort((a, b) => b.length - a.length)[0];
    if (cle) out.secteur = cle;
  }
  out.regles = reglesEffectives(out.fiche, out.secteur);
  // Étiquette portée par le libellé long du polygone (ex. Toulouse : « UM4-3 (7-3/4L-30-40) » = HF, H/V, CES, CEPT).
  const et = doc.meta && doc.meta.etiquette;
  if (et && zone.libelleLong && out.regles) {
    const m = String(zone.libelleLong).match(new RegExp(et.motif || '\\(([^)]*)\\)\\s*$'));
    if (m) {
      const vals = m[1].split(et.separateur || '-'), appliquees = {};
      (et.champs || []).forEach((cle, i) => {
        const v = (vals[i] || '').trim().replace(',', '.');
        if (!cle || !v) return;
        if (/^\d+(\.\d+)?$/.test(v)) { out.regles[cle] = +v; appliquees[cle] = +v; if (et.points && et.points[cle]) out.regles[et.points[cle][0]] = et.points[cle][1]; }
        else if (/^NR$/i.test(v)) { out.regles[cle] = null; appliquees[cle] = 'non réglementé'; }
      });
      if (Object.keys(appliquees).length) {
        out.etiquette = {texte: m[1], appliquees};
        if (Array.isArray(out.regles.valeurs_au_plan)) out.regles.valeurs_au_plan = out.regles.valeurs_au_plan.filter(k => !(k in appliquees));
      }
    }
  }
  // PLUi dont les fiches ne valent que pour certaines communes (règles propres à une commune, ou second règlement non lu).
  // communes_par_fiche : {fichier: [communes]} pour une fiche propre à un groupe (zone qui n'existe que dans un second règlement).
  const cpf = doc.meta && doc.meta.communes_par_fiche && doc.meta.communes_par_fiche[out.fichier];
  const cf = Array.isArray(cpf) ? cpf : doc.meta && Array.isArray(doc.meta.communes_fiches) && doc.meta.communes_fiches;
  if (cf && cf.length && commune && !out.varianteCommune && !cf.some(c => simple(c) === simple(commune))) {
    out.horsCommune = true; out.regles = null;
    out.raison = `Fiche rédigée pour ${cf.join(', ')} : à ${commune}, les règles du même PLUi peuvent différer. Lire le règlement.`;
  }
  const d = out.fiche.document || {};
  if (d.gpu_doc_id && d.partition && d.fichier && /^[0-9a-f]{32}$/.test(d.gpu_doc_id)) out.reglement = `/api/terrain/reglement?doc=${d.gpu_doc_id}&part=${encodeURIComponent(d.partition)}&fic=${encodeURIComponent(d.fichier)}&de=1&a=40`;
  return out;
}

// Liste des documents couverts (pour l'espace équipe et les vérifications).
function couverture() {
  const docs = charger();
  return Object.entries(docs).map(([p, d]) => ({partition: p, nom: (d.meta && d.meta.nom) || null, communes: (d.meta && d.meta.communes) || null, idurba: (d.meta && d.meta.idurba) || null,
    fiches: d.zones.length, nonCouvertes: (d.meta && d.meta.non_couvertes) || null})).sort((a, b) => a.partition.localeCompare(b.partition));
}

const communeDe = t => (t && t.parcelle && t.parcelle.commune) || (t && t.commune && t.commune.nom) || null;
const inseeDe = t => (t && t.parcelle && t.parcelle.insee) || (t && t.commune && t.commune.insee) || null;
async function routeEquipe(req, res, url) {
  const C = require('./comptes');
  if (!C.lectureEquipe(req)) return repondre(res, 401, {erreur: 'Connexion équipe requise.'});
  if (url.searchParams.get('liste')) return repondre(res, 200, {documents: couverture()});
  const lon = +url.searchParams.get('lon'), lat = +url.searchParams.get('lat');
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return repondre(res, 400, {erreur: 'Coordonnées invalides.'});
  const t = await require('./terrain').lireTerrain(lon, lat);
  repondre(res, 200, {zone: t.zone || null, commune: t.commune || null, plu: trouver(t.zone, communeDe(t), inseeDe(t))});
}

module.exports = {communeDe, inseeDe, trouver, reglesEffectives, couverture, routeEquipe, partitionDe, _norm: norm, _vider: () => { memo.t = 0; }};
