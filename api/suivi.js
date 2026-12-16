'use strict';
/* Suivi des prospects de l'espace équipe : une ligne par personne, pas par dossier.
   Une personne = tout ce qui partage un téléphone ou un e-mail : ses demandes de rappel, ses dossiers pas encore payés,
   et les prospects ajoutés à la main. Pour chacune : un état, une note, une date de rappel et le journal des appels.
   Les dossiers et les demandes de rappel ne sont pas recopiés : seul le suivi est écrit, dans DATA_DIR/suivi/<clé>.json.
   - GET  /api/admin/suivi            la liste (session équipe ou clé de lecture)
   - POST /api/admin/suivi            {cle, etat, note, rappelLe} : note un appel
   - POST /api/admin/suivi/ajouter    {nom, tel, email, projet, note} : prospect ajouté à la main */

const crypto = require('crypto');
const B = require('./base');
const C = require('./comptes');
const D = require('./dossiers');
const {repondre, lireJson, texte, texteLong, CONF} = B;

const ETATS = ['a_appeler', 'sans_reponse', 'en_cours', 'gagne', 'perdu', 'ecarte'];
const CLE_RE = /^[tem][a-z0-9]{6,40}$/;
const tel9 = t => { const n = String(t || '').replace(/\D/g, ''); return n.length >= 9 ? n.slice(-9) : ''; };
const cleMail = m => 'e' + crypto.createHash('sha1').update(m).digest('hex').slice(0, 20);
const jourParis = d => new Date(d).toLocaleDateString('fr-CA', {timeZone: 'Europe/Paris'});
const domaines = () => [...new Set(CONF.admins.map(a => a.split('@')[1]).filter(Boolean))];
// Dossier de l'équipe : adresse de l'équipe, de son domaine, ou adresse « +test ».
const estTest = m => !!m && (CONF.admins.includes(m) || /\+test/.test(m.split('@')[0]) || domaines().includes(m.split('@')[1]));
const paye = c => !!(c.paiements && (c.paiements.solde || (c.paiements.acompte && !c.paiements.acompte.offre && !c.paiements.acompte.gratuit)));

function elements() {
  const L = [];
  for (const f of B.liste('commandes')) {
    if (!/^BP-\w{6}\.json$/.test(f)) continue;
    const c = D.lireCmd(f.slice(0, -5)); if (!c || c.archive) continue;
    const r = D.resume(c);
    L.push({type: 'dossier', ref: c.ref, projet: c.nom, commune: r.commune, date: c.date, prix: c.total, pieces: r.recues, statut: c.statut, paye: paye(c),
      relances: r.relances, nom: D.nomClient(c) || '', tel: c.tel || '', email: String(c.email || '').toLowerCase()});
  }
  for (const f of B.liste('rappels')) {
    if (!/^[\w-]{10,60}\.json$/.test(f)) continue;
    const x = B.lire('rappels', f); if (!x || !x.date) continue;
    const parMail = String(x.tel || '').includes('@'), a = x.reponses || {};
    L.push({type: 'rappel', id: f.slice(0, -5), projet: x.projet || '', commune: String(x.adresse || '').split(',').pop().trim(), adresse: x.adresse || '', date: x.date, motif: x.motif || '',
      abf: a.abf === 'oui', traite: x.traite || null, nom: '', tel: parMail ? '' : x.tel || '', email: parMail ? String(x.tel).toLowerCase() : ''});
  }
  for (const f of B.liste('suivi')) {
    if (!/^m[a-z0-9]{6,40}\.json$/.test(f)) continue;
    const x = B.lire('suivi', f); if (!x || !x.manuel) continue;
    L.push({type: 'manuel', id: f.slice(0, -5), ...x.manuel, email: String(x.manuel.email || '').toLowerCase()});
  }
  return L;
}

// Regroupe par personne : deux éléments qui partagent un téléphone ou un e-mail vont ensemble.
function groupes() {
  const G = [], parCle = new Map();
  for (const e of elements()) {
    const cles = [tel9(e.tel) && 't' + tel9(e.tel), e.email && cleMail(e.email), e.type === 'manuel' && e.id].filter(Boolean);
    if (!cles.length) continue;
    const trouves = [...new Set(cles.map(k => parCle.get(k)).filter(Boolean))];
    let g = trouves[0];
    if (!g) { g = {cles: new Set(), items: []}; G.push(g); }
    for (const autre of trouves.slice(1)) { autre.items.forEach(i => g.items.push(i)); autre.cles.forEach(k => { g.cles.add(k); parCle.set(k, g); }); G.splice(G.indexOf(autre), 1); }
    g.items.push(e); cles.forEach(k => { g.cles.add(k); parCle.set(k, g); });
  }
  return G.map(decrire).filter(Boolean);
}

function decrire(g) {
  const cles = [...g.cles].sort(), cle = cles.find(k => k[0] === 't') || cles.find(k => k[0] === 'e') || cles[0];
  // Le suivi peut avoir été écrit sous une autre clé de la même personne (téléphone donné plus tard) : on prend le plus récent.
  const s = cles.map(k => B.lire('suivi', k + '.json')).filter(x => x && x.maj).sort((a, b) => b.maj.localeCompare(a.maj))[0] || null;
  const items = g.items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const dossiers = items.filter(i => i.type === 'dossier'), ouverts = dossiers.filter(d => !d.paye), rappels = items.filter(i => i.type === 'rappel');
  if (!s && !ouverts.length && !rappels.length && !items.some(i => i.type === 'manuel')) return null; // client qui a tout payé : ce n'est plus un prospect
  const email = (items.find(i => i.email) || {}).email || '', test = items.every(i => i.type === 'dossier' && estTest(i.email));
  let etat = s ? s.etat : 'a_appeler', auto = '';
  if (dossiers.some(d => d.paye) && !ouverts.length) { etat = 'gagne'; auto = 'Dossier payé'; }
  else if (!s && test) { etat = 'ecarte'; auto = 'Dossier de test de l\'équipe'; }
  else if (!s && !ouverts.length && rappels.length && rappels.every(r => r.traite)) { etat = 'ecarte'; auto = 'Demande cochée « traitée » le ' + jourParis(rappels[0].traite.date) + ', sans note'; }
  const rappelLe = s && s.rappelLe || null, auj = jourParis(new Date());
  const du = etat === 'a_appeler' || (['sans_reponse', 'en_cours'].includes(etat) && !!rappelLe && rappelLe <= auj);
  return {cle, nom: (items.find(i => i.nom) || {}).nom || '', tel: (items.find(i => i.tel) || {}).tel || '', email, etat, auto, du, test,
    note: s ? s.note || '' : '', rappelLe, maj: s ? s.maj : null, par: s ? s.par : null, journal: s ? (s.journal || []).slice(-6).reverse() : [],
    depuis: items.length ? items[items.length - 1].date : null, dernier: items.length ? items[0].date : null,
    items: items.map(({nom, tel, email, ...i}) => i)};
}

const compteurs = L => ({faire: L.filter(x => x.du).length, en_cours: L.filter(x => x.etat === 'en_cours').length, sans_reponse: L.filter(x => x.etat === 'sans_reponse').length,
  gagne: L.filter(x => x.etat === 'gagne').length, perdu: L.filter(x => x.etat === 'perdu').length, ecarte: L.filter(x => x.etat === 'ecarte').length, tous: L.length});
const aFaire = () => { try { return groupes().filter(x => x.du).length; } catch (e) { return 0; } };

function lecture(req, res) {
  if (!C.lectureEquipe(req)) return repondre(res, 401, {erreur: 'Connexion équipe requise.'});
  const L = groupes().sort((a, b) => (b.du - a.du) || (b.dernier || '').localeCompare(a.dernier || ''));
  repondre(res, 200, {prospects: L, compteurs: compteurs(L), aujourdhui: jourParis(new Date())});
}

async function noter(req, res) {
  const qui = C.sessionAdmin(req); if (!qui) return repondre(res, 401, {erreur: 'Connexion équipe requise.'});
  const d = await lireJson(req) || {};
  if (!CLE_RE.test(String(d.cle || ''))) return repondre(res, 400, {erreur: 'Prospect inconnu.'});
  const g = groupes().find(x => x.cle === d.cle); if (!g) return repondre(res, 404, {erreur: 'Prospect introuvable.'});
  if (!ETATS.includes(d.etat)) return repondre(res, 400, {erreur: 'État inconnu.'});
  const rappelLe = /^\d{4}-\d{2}-\d{2}$/.test(d.rappelLe || '') && ['sans_reponse', 'en_cours', 'a_appeler'].includes(d.etat) ? d.rappelLe : null;
  const note = texteLong(d.note, 1000), date = new Date().toISOString();
  const s = B.lire('suivi', g.cle + '.json') || {};
  const journal = [...(s.journal || (g.journal || []).slice().reverse()), {date, par: qui, etat: d.etat, note, rappelLe}].slice(-50);
  B.ecrire({...s, etat: d.etat, note: note || s.note || g.note || '', rappelLe, maj: date, par: qui, journal}, 'suivi', g.cle + '.json');
  // Les demandes de rappel de cette personne suivent : traitées dès qu'on a eu quelqu'un ou qu'on abandonne.
  const fini = ['en_cours', 'gagne', 'perdu', 'ecarte'].includes(d.etat);
  for (const i of g.items) if (i.type === 'rappel' && !!i.traite !== fini) {
    const x = B.lire('rappels', i.id + '.json'); if (x) { x.traite = fini ? {date, par: qui} : null; B.ecrire(x, 'rappels', i.id + '.json'); }
  }
  repondre(res, 200, {ok: true});
}

async function ajouter(req, res) {
  const qui = C.sessionAdmin(req); if (!qui) return repondre(res, 401, {erreur: 'Connexion équipe requise.'});
  const d = await lireJson(req) || {};
  const nom = texte(d.nom, 80), tel = texte(d.tel, 24).replace(/[^\d+ .]/g, '').trim(), email = texte(d.email, 120).toLowerCase(), projet = texte(d.projet, 120), note = texteLong(d.note, 1000);
  if (!nom && !tel && !email) return repondre(res, 400, {erreur: 'Donnez au moins un nom, un téléphone ou un e-mail.'});
  if (email && !B.MAIL_RE.test(email)) return repondre(res, 400, {erreur: 'Cette adresse e-mail semble incomplète.'});
  const date = new Date().toISOString(), id = 'm' + B.id(9).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  B.ecrire({manuel: {nom, tel, email, projet, date, par: qui}}, 'suivi', id + '.json');
  if (note) {
    const g = groupes().find(x => x.items.some(i => i.type === 'manuel' && i.id === id));
    if (g) { const s = B.lire('suivi', g.cle + '.json') || {}; B.ecrire({...s, etat: s.etat || 'a_appeler', note, maj: date, par: qui, journal: [...(s.journal || []), {date, par: qui, etat: s.etat || 'a_appeler', note, rappelLe: null}]}, 'suivi', g.cle + '.json'); }
  }
  repondre(res, 200, {ok: true});
}

module.exports = {lecture, noter, ajouter, aFaire, groupes};
