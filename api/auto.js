'use strict';
/* Le Bon Permis - fabrication automatique : des réponses du client à la fiche du générateur (gen/run.py).
   construire(cmd, terrain) rend {projet, notice, cerfa, photos, aVerifier, manques}.
   - manques   : ce qui empêche de fabriquer (le dossier reste à faire à la main ou à compléter par le client) ;
   - aVerifier : ce que le serveur a supposé, à contrôler par l'équipe à la relecture.
   Couvert aujourd'hui : abri de jardin ou annexe simple (rectangle, toit à deux pentes, gen/abri.py) ; clôture sur les limites du terrain et portail (gen/cloture.py) ;
   piscine enterrée rectangulaire sans abri (gen/piscine.py).
   Le photomontage (insertion) et le Cerfa restent à l'équipe : ils ne sont pas fabriqués ici. */

const EXISTANT = {toiture: 'Réfection de la toiture', facade: 'Ravalement de façade', menuiseries: 'Remplacement de menuiseries', solaire: 'Panneaux solaires', velux: 'Fenêtres de toit'};
const COUVERTS = ['abri', 'annexe', 'cloture', 'portail', 'piscine', 'carport', 'pergola', 'terrasse'].concat(Object.keys(EXISTANT));
const PLAN_REQUIS = ['abri', 'annexe', 'cloture', 'portail', 'piscine', 'carport', 'pergola'];      // sans le plan du client, rien ne dit où est l'ouvrage
const txt = (cmd, id) => { const p = (cmd.pieces || []).find(x => x.id === id); return p && p.texte ? String(p.texte).trim() : ''; };
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const arr = (v, n = 10) => Math.round(v * n) / n;
const m2 = v => String(Math.round(v * 100) / 100).replace('.', ',');

// « 2,20 m », « 220 cm », « 2m20 », « 1.60 » -> mètres. Les nombres sans unité au-dessus de 15 sont lus comme des centimètres.
function metres(s) {
  const out = [], t = String(s || '').replace(/(\d)\s*m\s*(\d{2})\b/g, '$1,$2 m');
  const re = /(\d+(?:[.,]\d+)?)\s*(cm|mm|m\b|metres?|mètres?)?/gi; let m;
  while ((m = re.exec(t))) {
    let v = parseFloat(m[1].replace(',', '.')); const u = (m[2] || '').toLowerCase();
    if (u === 'cm' || (!u && v > 15)) v /= 100; else if (u === 'mm') v /= 1000;
    if (v > 0.2 && v < 15) out.push(Math.round(v * 100) / 100);
  }
  return out;
}

const TEINTES = [[/noir|anthracite|ardoise/, '#2e2f32'], [/gris fonce/, '#4b4f55'], [/gris/, '#9aa1a8'], [/blanc|creme|ivoire/, '#e9e7e1'], [/beige|sable|ton pierre/, '#d8ccb4'],
  [/vert/, '#4f6b4a'], [/rouge|tuile|terre cuite|brique/, '#a8553c'], [/marron|brun|chene|noyer|teck/, '#6b4a33'], [/bleu/, '#4a6a8a'],
  [/naturel|bois|pin|sapin|douglas|meleze|cedre/, '#b98f5e']];
const teinte = (s, defaut) => { const t = sansAccent(s); for (const [re, c] of TEINTES) if (re.test(t)) return c; return defaut; };
const phrase = s => { const t = String(s || '').trim().replace(/\s+/g, ' ').replace(/[.;,]+$/, ''); return t ? t[0].toLowerCase() + t.slice(1) : ''; };
const image = (cmd, ids, rang = 0) => (cmd.fichiers || []).filter(x => ids.includes(x.piece) && /^(jpe?g|png|heic|heif|webp)$/i.test(x.type || ''))[rang];

/* Ce qui est commun à tous les projets : repère en mètres centré sur c0 (est vers la droite, nord vers le haut), fenêtre du plan de masse,
   voie, en-tête des planches. `rayon` : demi-encombrement de l'ouvrage autour de c0, pour le garder dans la fenêtre. */
function cadre(cmd, T, c0, rayon, aVerifier) {
  const mLat = 111320, mLon = 111320 * Math.cos(c0[1] * Math.PI / 180);
  const M = q => [(q[0] - c0[0]) * mLon, (q[1] - c0[1]) * mLat];
  let ring = T.parcelle.geometrie.coordinates[0][0].map(M);
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 0.01) ring = ring.slice(0, -1);
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const W = Math.max(...xs) - Math.min(...xs) + 12, H = Math.max(...ys) - Math.min(...ys) + 12;
  // Fenêtre du plan de masse au 1/250 : la parcelle entière si elle tient (70 m x 58 m utiles) ; sinon elle glisse vers le centre de la parcelle,
  // l'ouvrage restant à 8 m au moins du bord.
  const tient = W <= 70 && H <= 58, fw = tient ? Math.max(W, 30) : 70, fh = tient ? Math.max(H, 26) : 58, r = Math.min(rayon + 8, 28);
  const borne = (c, t) => Math.max(r - t / 2, Math.min(t / 2 - r, c));
  const ox = tient ? cx : borne(cx, fw), oy = tient ? cy : borne(cy, fh);
  const fenetre = [ox - fw / 2, oy - fh / 2, ox + fw / 2, oy + fh / 2].map(v => arr(v));
  if (!tient) aVerifier.push('Grande parcelle : toute la parcelle ne figure pas sur le plan de masse au 1/250.');
  // Voie : le côté de la parcelle le plus proche du point de l'adresse ; nom de rue tiré de l'adresse.
  const lieu = cmd.lieu && Number.isFinite(+cmd.lieu.lon) ? M([+cmd.lieu.lon, +cmd.lieu.lat]) : [cx, cy];
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 3) continue;
    const d = Math.hypot(mx - lieu[0], my - lieu[1]);
    if (!best || d < best.d) best = {d, a, b, mx, my, len, k: i};
  }
  const rue = String(cmd.adresse || '').replace(/\b\d{5}\b.*$/, '').replace(/^\s*\d+\s*(bis|ter|b|t)?\s*,?\s*/i, '').trim() || 'Voie publique';
  let voie = {texte: rue, pos: [cx, cy], rot: 0}, dehors = [0, -1];
  if (best) {
    const ux = (best.b[0] - best.a[0]) / best.len, uy = (best.b[1] - best.a[1]) / best.len;
    let nx = -uy, ny = ux; if ((best.mx + nx - cx) ** 2 + (best.my + ny - cy) ** 2 < (best.mx - nx - cx) ** 2 + (best.my - ny - cy) ** 2) { nx = -nx; ny = -ny; }   // vers l'extérieur
    let rot = Math.atan2(uy, ux) * 180 / Math.PI; if (rot > 90) rot -= 180; if (rot < -90) rot += 180;
    voie = {texte: rue, pos: [arr(best.mx + nx * 6), arr(best.my + ny * 6)], rot: Math.round(rot)}; dehors = [nx, ny];
    best.u = [ux, uy];
  }
  aVerifier.push(`Voie supposée du côté de la parcelle le plus proche de l'adresse (« ${rue} ») : vérifier sa position sur le plan de masse.`);
  const dem = (txt(cmd, 'cerfa-nom').split('\n')[0] || cmd.nom_client || '').slice(0, 60) || 'Demandeur';
  const par = [T.parcelle.section, String(T.parcelle.numero || '').replace(/^0+/, '')].filter(Boolean).join(' ');
  const com = (T.commune && T.commune.nom) || T.parcelle.commune || '';
  const zone = T.zone ? `Zone ${T.zone.libelle}${T.zone.document ? ' du document d\'urbanisme' : ''}` : (T.commune && T.commune.rnu ? 'Règlement national d\'urbanisme' : 'Document d\'urbanisme : à préciser');
  const date = new Date().toLocaleDateString('fr-FR', {timeZone: 'Europe/Paris'});
  const dp = cmd.kind !== 'pc';
  const entete = {dossier: dp ? 'DP' : 'PCMI', adresse: cmd.adresse, adresse_public: com, parcelle: par, surface_terrain: Math.round(+T.parcelle.contenance || 0), plu: zone, demandeur: dem, date,
    origine_lonlat: c0, fenetre, voie, regles: {},
    situation: [{fichier: 'images/situation-25000.jpg', titre: 'Situation dans la commune', echelle: '1/25 000', barre: [1000, 25000]},
      {fichier: 'images/situation-5000.jpg', titre: 'Situation dans le quartier', echelle: '1/5 000', barre: [200, 5000]}],
    situation_source: `Fond de plan : Plan IGN (Géoplateforme), consulté le ${date}. Limites : cadastre (apicarto.ign.fr).`};
  return {M, ring, cx, cy, best, dehors, entete, dem, par, com, zone, dp};
}
const fin = aVerifier => {
  aVerifier.push('Règles du PLU non lues : compléter la relecture avec le règlement de la commune.');
  aVerifier.push('Insertion (photomontage) et Cerfa à faire par l\'équipe.');
};
const cerfaVide = dp => ({formulaire: dp ? '16702' : '13406', champs: {}, coches: [], ignorer: true});

// ------------------------------------------------------------------ abri de jardin, annexe
function abri(cmd, T) {
  const manques = [], aVerifier = [];
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), f = plan && plan.plan && (plan.plan.formes || []).find(x => x.t === 'rect');
  if (!f) manques.push('Le client n\'a pas placé sa construction sur le plan.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const ancien = txt(cmd, 'dimensions-et-hauteur');
  // Ancien champ libre (« 3 m x 2 m, 2,20 m de haut ») : seule la mesure suivie de « haut » est une hauteur.
  const hautsAnciens = (ancien.match(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?haut/gi) || []).join(' ; ');
  const hs = metres(txt(cmd, 'abri-hauteurs') || hautsAnciens).filter(v => v >= 1.5 && v <= 6);
  if (!txt(cmd, 'abri-hauteurs') && ancien) aVerifier.push(`Dossier créé avec l'ancien champ libre (« ${ancien.slice(0, 80)} ») : hauteurs et matériaux à contrôler de près.`);
  let egout, faitage;
  if (hs.length >= 2) { egout = Math.min(...hs); faitage = Math.max(...hs); }
  else if (hs.length === 1) { faitage = hs[0]; egout = Math.round((faitage - 0.5) * 100) / 100; aVerifier.push(`Une seule hauteur donnée (${faitage} m) : lue comme la hauteur au plus haut, murs supposés à ${egout} m.`); }
  else manques.push('Hauteurs non données (murs et point le plus haut).');
  if (egout && faitage && faitage - egout < 0.1) { manques.push('Les deux hauteurs sont égales : le toit serait plat, non couvert par la fabrication automatique.'); }
  const toit = txt(cmd, 'abri-toit'), st = sansAccent(toit || ancien);
  if (/plat|toit terrasse|une pente|1 pente|monopente|mono pente|un pan\b|1 pan\b/.test(st)) manques.push(`Toit « ${(toit || ancien).slice(0, 60)} » : seul le toit à deux pentes est fabriqué automatiquement.`);
  if (!toit) aVerifier.push('Toit non décrit : dessiné à deux pentes, bac acier gris.');
  const murs = txt(cmd, 'abri-murs');
  if (!murs) aVerifier.push('Murs non décrits : dessinés en bois.');
  const tp = txt(cmd, 'abri-porte'), dPorte = metres(tp).filter(v => v >= 0.6 && v <= 3.5);
  let porte = {largeur: 0.9, hauteur: 1.9};
  if (dPorte.length >= 2) { const [a, b] = dPorte; porte = (b >= 1.7 && b <= 2.6) ? {largeur: a, hauteur: b} : (a >= 1.7 && a <= 2.6) ? {largeur: b, hauteur: a} : {largeur: Math.min(a, b), hauteur: Math.max(a, b)}; }
  else aVerifier.push('Dimensions de la porte non données : dessinée à 0,90 m x 1,90 m.');
  if (/grand cote|long cote|cote long|longueur|facade/.test(sansAccent(tp))) aVerifier.push('Le client place la porte sur le grand côté : le générateur la dessine sur le pignon. À corriger à la main.');
  if (/fenetre/.test(sansAccent(tp)) && !/pas de fenetre|sans fenetre|aucune fenetre/.test(sansAccent(tp))) aVerifier.push('Le client mentionne une fenêtre : le générateur n\'en dessine pas. À ajouter à la main.');
  let proche = image(cmd, regul ? ['regul-photos', 'endroit'] : ['endroit', 'regul-photos']), loin = image(cmd, ['rue']) || image(cmd, ['rue', 'endroit', 'regul-photos'], 1);
  if (!proche && !loin) manques.push('Aucune photo reçue (la maison vue de la rue, ou l\'endroit des travaux).');
  else if (!proche || !loin || proche === loin) { proche = proche || loin; loin = loin || proche; aVerifier.push('Une seule photo reçue : elle sert de vue proche et de vue lointaine. Demander au client l\'autre vue (endroit des travaux, ou maison vue de la rue).'); }
  if (manques.length) return {manques, aVerifier};

  const c0 = [+f.c[0], +f.c[1]];
  let L = +f.L, l = +f.P, ang = +f.a || 0;
  if (l > L) { [L, l] = [l, L]; ang += 90; }                        // le faîtage suit le grand côté
  while (ang > 90) ang -= 180; while (ang <= -90) ang += 180;
  // Écart entre ce que le client a écrit et ce qu'il a tracé sur le plan
  const ecrits = metres(ancien).filter(v => v >= 1.5);
  if (ecrits.length && !ecrits.some(v => Math.abs(v - L) < 0.3)) aVerifier.push(`Le client a tracé ${m2(L)} m x ${m2(l)} m sur le plan mais écrit « ${ancien.slice(0, 60)} » : le plan est retenu, à confirmer avec lui.`);
  if ((faitage - egout) / (l / 2) > 1.2) aVerifier.push('Pente de toit très forte avec ces hauteurs : vérifier les mesures du client.');
  const K = cadre(cmd, T, c0, Math.hypot(L, l) / 2, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const n = Math.hypot(K.cx, K.cy), dirC = n > 1 ? [K.cx / n, K.cy / n] : [0, -1], dist = Math.max(L, l) / 2 + 7;
  const posP = [arr(dirC[0] * dist), arr(dirC[1] * dist)];
  // vue lointaine : dans la rue, décalée de 6 m le long de la voie pour ne pas recouvrir son nom
  const posL = K.best ? [arr(K.best.mx + K.dehors[0] * 2 + K.best.u[0] * 6), arr(K.best.my + K.dehors[1] * 2 + K.best.u[1] * 6)] : [K.cx, K.cy];
  aVerifier.push('Emplacements des prises de vue supposés (vue proche depuis le centre du terrain, vue lointaine depuis la rue) : à corriger s\'ils sont faux.');
  const nomC = cmd.projet === 'annexe' ? 'Annexe' : 'Abri de jardin';
  const dMurs = phrase(murs) || 'bois', dToit = phrase(toit.replace(/deux pentes|2 pentes|a deux pans|double pente/gi, '').replace(/^[\s,;:]+/, '')) || 'bac acier gris';
  const materiaux = {
    murs: `Murs : ${dMurs}`, portes: `Porte : ${porte.largeur.toFixed(2).replace('.', ',')} m x ${porte.hauteur.toFixed(2).replace('.', ',')} m, même teinte que les murs`,
    couverture: `Couverture : ${dToit}`, rives: 'Rives et bandeaux : même teinte que les murs', soubassement: 'Soubassement : dalle béton',
    teinte_murs: teinte(murs, '#b98f5e'), teinte_toit: teinte(toit.replace(/bois/gi, ''), '#9aa1a8'), plancher: 'Plancher sur dalle béton',
    coupe: [`Murs : ${dMurs}.`, `Charpente bois, couverture : ${dToit}.`, 'Dalle béton.'],
    note: 'Eaux de toiture infiltrées sur la parcelle.'
  };
  const an = regul && txt(cmd, 'regul-date').match(/\b(19|20)\d{2}\b/);
  const projet = Object.assign({}, K.entete, {
    titre: `${nomC}${regul ? ' à régulariser' : ''}`, regularisation: regul,
    abri: Object.assign({nom: nomC, longueur: L, largeur: l, egout, faitage, plancher: 0.1, debord_egout: 0.2, debord_rive: 0.15, angle_deg: ang, porte}, an ? {annee: +an[0]} : {}),
    materiaux, hypotheses: ['Dimensions, hauteurs et matériaux déclarés par le demandeur.'],
    photos: [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: posP, vise: [0, 0]},
      {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain, depuis la voie', pos: posL, vise: [0, 0]}]
  });
  const notice = {
    code: K.dp ? 'Notice' : 'PCMI4', auteur: 'Le Bon Permis', pied: `${K.dem} - ${cmd.adresse}`,
    sous_titre: `${projet.titre} - ${cmd.adresse} - parcelle ${K.par} (${projet.surface_terrain} m²)`,
    blocs: [
      {h: '1. Le terrain', p: [`Terrain de ${projet.surface_terrain} m² situé ${cmd.adresse}, parcelle ${K.par}${K.com ? ', commune de ' + K.com : ''}. ${K.zone}.`]},
      {h: '2. Le projet', p: [`${regul ? 'Régularisation d\'un' : 'Construction d\'un'} ${nomC.toLowerCase()} de ${m2(L)} m x ${m2(l)} m, soit ${m2(L * l)} m² d'emprise au sol, non habitable.`,
        `Hauteur à l'égout : ${m2(egout)} m. Hauteur au faîtage : ${m2(faitage)} m. Toit à deux pentes.`]},
      {h: '3. Matériaux et teintes', p: [`${materiaux.murs}. ${materiaux.couverture}.`]},
      {h: '4. Accès et réseaux', p: ['Accès inchangé depuis la voie publique. Aucun raccordement aux réseaux. Eaux de toiture infiltrées sur la parcelle.']}
    ],
    plu: [], sources: 'Dimensions et matériaux déclarés par le demandeur. Limites et surfaces : cadastre.'
  };
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos: {'proche.jpg': proche.id, 'lointaine.jpg': loin.id}, aVerifier, manques};
}

// ------------------------------------------------------------------ clôture sur les limites du terrain
function cloture(cmd, T) {
  const manques = [], aVerifier = [];
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), cotes = plan && plan.plan && (plan.plan.cotes || []);
  if (!cotes || !cotes.length) manques.push('Le client n\'a pas touché sur le plan les côtés du terrain à clore.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const t = txt(cmd, 'cloture'), s = sansAccent(t);
  if (!t) manques.push('Hauteur, type et couleur de la clôture non donnés.');
  // Hauteur : la mesure suivie de « haut », sinon la plus grande mesure plausible (0,8 à 2,6 m). Muret : la mesure accolée au mot « muret ».
  const mur = (s.match(/muret[^\d]{0,14}(\d+(?:[.,]\d+)?\s*(?:cm|m\b)?)/) || s.match(/(\d+(?:[.,]\d+)?\s*(?:cm|m\b)?)[^\d]{0,10}muret/) || [])[1];
  const muret = mur ? (metres(/[a-z]/.test(mur) ? mur : mur + ' cm')[0] || 0) : 0;
  const hh = metres((t.match(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?haut/gi) || []).join(' ; ')).filter(v => v >= 0.8 && v <= 2.6);
  const tous = metres(t).filter(v => v >= 0.8 && v <= 2.6 && Math.abs(v - muret) > 0.01);
  const hauteur = hh.length ? Math.max(...hh) : tous.length ? Math.max(...tous) : 0;
  if (t && !hauteur) manques.push(`Hauteur de la clôture introuvable dans « ${t.slice(0, 70)} ».`);
  if (t && !hh.length && hauteur) aVerifier.push(`Hauteur lue dans le texte du client : ${m2(hauteur)} m. À confirmer.`);
  if (/haie|vegeta|arbuste|thuya|laurier/.test(s) && !/grillage|panneau|mur|claustra|lame|palissade/.test(s)) manques.push('Haie végétale seule : pas de planche de clôture à fabriquer.');
  const type = /\bmur\b|parpaing|agglo|pierre|brique|beton|gabion/.test(s.replace(/muret/g, '')) ? 'mur' : /panneau|claustra|lame|palissade|occultant|bois|composite|alu|pvc|brise.vue|barreaudage|tole/.test(s) ? 'panneaux' : 'grillage';
  if (t && !/grillage|panneau|claustra|lame|palissade|mur|parpaing|bois|alu|pvc|composite|ganivelle|barreaud/.test(s)) aVerifier.push('Type de clôture non reconnu dans le texte : dessinée en grillage.');
  const p1 = image(cmd, ['rue'], 0), p2 = image(cmd, ['rue'], 1) || image(cmd, ['loin', 'secte-photos'], 0);
  if (!p1) manques.push('Photo de la clôture actuelle vue de la rue manquante.');
  if (manques.length) return {manques, aVerifier};
  if (!p2) aVerifier.push('Une seule photo reçue : elle sert de vue proche et de vue lointaine. Demander au client une vue de plus loin.');
  if (hauteur > 2) aVerifier.push(`Clôture de ${m2(hauteur)} m : beaucoup de règlements limitent la hauteur à 2 m ou moins.`);
  if (muret >= hauteur) return {manques: ['Muret aussi haut que la clôture : texte du client à relire.'], aVerifier};

  // Centre du repère : milieu de la parcelle (les fonds de carte et le plan de masse sont centrés dessus)
  const brut = T.parcelle.geometrie.coordinates[0][0], lo = brut.map(q => q[0]), la = brut.map(q => q[1]);
  const c0 = [(Math.min(...lo) + Math.max(...lo)) / 2, (Math.min(...la) + Math.max(...la)) / 2];
  const K = cadre(cmd, T, c0, 0, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const segs = cotes.filter(k => k >= 0 && k < K.ring.length).map(k => [K.ring[k], K.ring[(k + 1) % K.ring.length]]);
  if (!segs.length) return {manques: ['Les côtés choisis par le client ne correspondent plus au cadastre.'], aVerifier};
  const lin = segs.reduce((a, [p, q]) => a + Math.hypot(q[0] - p[0], q[1] - p[1]), 0);
  // Grande parcelle : plan de masse au 1/500 pour que toute la clôture soit visible
  const xs = K.ring.map(p => p[0]), ys = K.ring.map(p => p[1]), W = Math.max(...xs) - Math.min(...xs) + 16, H = Math.max(...ys) - Math.min(...ys) + 16;
  const grand = W > 70 || H > 58;
  if (grand) {
    K.entete.fenetre = [-Math.max(W, 60) / 2, -Math.max(H, 52) / 2, Math.max(W, 60) / 2, Math.max(H, 52) / 2].map(v => arr(v)); K.entete.echelle_masse = 500;
    const i = aVerifier.findIndex(x => /Grande parcelle/.test(x)); if (i >= 0) aVerifier.splice(i, 1);
  }
  else {            // un peu de rue autour du terrain, pour y placer les prises de vue
    const F = K.entete.fenetre, e2 = Math.max(0, Math.min(6, (70 - (F[2] - F[0])) / 2, (58 - (F[3] - F[1])) / 2));
    K.entete.fenetre = [F[0] - e2, F[1] - e2, F[2] + e2, F[3] + e2].map(v => arr(v));
  }
  if (W > 140 || H > 116) aVerifier.push('Très grande parcelle : elle dépasse du plan de masse au 1/500.');
  // Prises de vue : devant le premier côté clos, de près puis de plus loin
  const [a, b] = segs[0], len = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len; if ((mx + nx - K.cx) ** 2 + (my + ny - K.cy) ** 2 < (mx - nx - K.cx) ** 2 + (my - ny - K.cy) ** 2) { nx = -nx; ny = -ny; }
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, e = grand ? 2 : 1;
  const photos = [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: [arr(mx + nx * 5 * e - ux * len * 0.25), arr(my + ny * 5 * e - uy * len * 0.25)], vise: [arr(mx - ux * len * 0.25), arr(my - uy * len * 0.25)]},
    {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain', pos: [arr(mx + nx * 10 * e + ux * len * 0.3), arr(my + ny * 10 * e + uy * len * 0.3)], vise: [arr(mx), arr(my)]}];
  aVerifier.push('Emplacements des prises de vue supposés (devant le premier côté clos) : à corriger s\'ils sont faux.');
  if (/plus1|plus2/.test(String(cmd.options || ''))) aVerifier.push('Le dossier comprend un autre projet (un portail, par exemple) : il n\'est pas dessiné. À ajouter à la main.');
  if (/portail|portillon/.test(s)) aVerifier.push('Le client parle d\'un portail ou d\'un portillon : il n\'est pas dessiné. À ajouter à la main.');
  const description = phrase(t.replace(/[,;]?\s*\d+(?:[.,]\d+)?\s*m?\s*(?:de\s+long|le\s+long)[^,.;]*/gi, '').replace(/^[\s,;:]+/, '')) || 'grillage';
  const projet = Object.assign({}, K.entete, {
    generateur: 'cloture', titre: `Clôture${regul ? ' à régulariser' : ''}`, regularisation: regul,
    cloture: {cotes, hauteur, muret, type, description, teinte: teinte(t.replace(/muret(\s+(de|en))?\s+\d+(?:[.,]\d+)?\s*(cm|m)?/gi, ''), type === 'mur' ? '#d8ccb4' : '#4b4f55')},
    hypotheses: ['Hauteur, type et teinte déclarés par le demandeur. Longueurs mesurées sur le cadastre.'], photos
  });
  const notice = {
    code: K.dp ? 'Notice' : 'PCMI4', auteur: 'Le Bon Permis', pied: `${K.dem} - ${cmd.adresse}`,
    sous_titre: `${projet.titre} - ${cmd.adresse} - parcelle ${K.par} (${projet.surface_terrain} m²)`,
    blocs: [
      {h: '1. Le terrain', p: [`Terrain de ${projet.surface_terrain} m² situé ${cmd.adresse}, parcelle ${K.par}${K.com ? ', commune de ' + K.com : ''}. ${K.zone}.`]},
      {h: '2. Le projet', p: [`${regul ? 'Régularisation' : 'Pose'} d'une clôture sur ${segs.length} côté${segs.length > 1 ? 's' : ''} du terrain, soit ${m2(arr(lin))} m au total, à l'intérieur de la limite de propriété.`,
        `Hauteur : ${m2(hauteur)} m depuis le terrain naturel${muret ? `, dont un muret de ${m2(muret)} m` : ''}. Le terrain n'est pas modifié.`]},
      {h: '3. Matériaux et teintes', p: [`Clôture : ${description}.`]},
      {h: '4. Accès', p: ['Accès au terrain inchangé.']}
    ],
    plu: [], sources: 'Hauteur, type et teinte déclarés par le demandeur. Limites et longueurs : cadastre.'
  };
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos: {'proche.jpg': p1.id, 'lointaine.jpg': (p2 || p1).id}, aVerifier, manques};
}

// ------------------------------------------------------------------ portail seul, posé sur une limite du terrain
function portail(cmd, T) {
  const manques = [], aVerifier = [];
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), pt = plan && plan.plan && (plan.plan.formes || []).find(x => x.t === 'point');
  if (!pt) manques.push('Le client n\'a pas placé son portail sur le plan.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const t = txt(cmd, 'largeur-et-hauteur'), s = sansAccent(t);
  if (!t) manques.push('Largeur, hauteur et matériau du portail non donnés (ou seulement dans la fiche du modèle : à lire à la main).');
  const lu = re => metres(((t.match(re) || [])[0]) || '')[0];
  const tous = metres(t);
  const largeur = lu(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?(?:large|largeur)/i) || lu(/(?:large|largeur)[^\d]{0,8}\d+(?:[.,]\d+)?\s*(?:cm|m)?/i) || Math.max(0, ...tous.filter(v => v >= 2.5 && v <= 7));
  const hauteur = lu(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?(?:haut|hauteur)/i) || lu(/(?:haut|hauteur)[^\d]{0,8}\d+(?:[.,]\d+)?\s*(?:cm|m)?/i) || Math.max(0, ...tous.filter(v => v >= 0.8 && v < 2.5));
  if (t && !(largeur >= 0.8 && largeur <= 8)) manques.push(`Largeur du portail introuvable dans « ${t.slice(0, 70)} ».`);
  if (t && !(hauteur >= 0.8 && hauteur <= 3)) manques.push(`Hauteur du portail introuvable dans « ${t.slice(0, 70)} ».`);
  const p1 = image(cmd, ['rue'], 0), p2 = image(cmd, ['rue'], 1) || image(cmd, ['loin', 'secte-photos'], 0);
  if (!p1) manques.push('Photo de l\'entrée actuelle vue de la rue manquante.');
  if (manques.length) return {manques, aVerifier};
  if (!p2) aVerifier.push('Une seule photo reçue : elle sert de vue proche et de vue lointaine. Demander au client une vue de plus loin.');
  if (hauteur > 2) aVerifier.push(`Portail de ${m2(hauteur)} m : beaucoup de règlements limitent la hauteur à 2 m ou moins.`);
  const brut = T.parcelle.geometrie.coordinates[0][0], lo = brut.map(q => q[0]), la = brut.map(q => q[1]);
  const c0 = [(Math.min(...lo) + Math.max(...lo)) / 2, (Math.min(...la) + Math.max(...la)) / 2];
  const K = cadre(cmd, T, c0, 0, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const F = K.entete.fenetre, e2 = Math.max(0, Math.min(6, (70 - (F[2] - F[0])) / 2, (58 - (F[3] - F[1])) / 2));
  K.entete.fenetre = [F[0] - e2, F[1] - e2, F[2] + e2, F[3] + e2].map(v => arr(v));
  const pos = K.M([+pt.p[0], +pt.p[1]]).map(v => arr(v));
  // vers l'extérieur du terrain, depuis le portail
  const n = Math.hypot(pos[0] - K.cx, pos[1] - K.cy) || 1, nx = (pos[0] - K.cx) / n, ny = (pos[1] - K.cy) / n;
  const photos = [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: [arr(pos[0] + nx * 5 - ny * 1.5), arr(pos[1] + ny * 5 + nx * 1.5)], vise: pos},
    {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain', pos: [arr(pos[0] + nx * 8 + ny * 7), arr(pos[1] + ny * 8 - nx * 7)], vise: pos}];
  aVerifier.push('Emplacements des prises de vue supposés (devant le portail) : à corriger s\'ils sont faux.');
  const coul = /coulissant/.test(s);
  const description = phrase(t.replace(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?(?:large|largeur|haut|hauteur)\s*[,;]?/gi, '').replace(/^[\s,;:]+/, '')) || (coul ? 'coulissant' : 'deux vantaux');
  const tt = teinte(t, '#4b4f55');
  const projet = Object.assign({}, K.entete, {
    generateur: 'cloture', titre: `Portail${regul ? ' à régulariser' : ''}`, regularisation: regul,
    cloture: {seul: true, cotes: [], hauteur, muret: 0, type: 'panneaux', description, teinte: tt, portail: {largeur, hauteur, description, pos, teinte: tt, coulissant: coul}},
    hypotheses: ['Dimensions, matériau et teinte déclarés par le demandeur.'], photos
  });
  const notice = {
    code: K.dp ? 'Notice' : 'PCMI4', auteur: 'Le Bon Permis', pied: `${K.dem} - ${cmd.adresse}`,
    sous_titre: `${projet.titre} - ${cmd.adresse} - parcelle ${K.par} (${projet.surface_terrain} m²)`,
    blocs: [
      {h: '1. Le terrain', p: [`Terrain de ${projet.surface_terrain} m² situé ${cmd.adresse}, parcelle ${K.par}${K.com ? ', commune de ' + K.com : ''}. ${K.zone}.`]},
      {h: '2. Le projet', p: [`${regul ? 'Régularisation' : 'Pose'} d'un portail de ${m2(largeur)} m de large et ${m2(hauteur)} m de haut${coul ? ', coulissant' : ''}, à l'intérieur de la limite de propriété. Il s'ouvre vers l'intérieur du terrain.`]},
      {h: '3. Matériaux et teintes', p: [`Portail : ${description}.`]},
      {h: '4. Accès', p: ['Accès au terrain par le même endroit qu\'aujourd\'hui, sauf mention contraire du demandeur.']}
    ],
    plu: [], sources: 'Dimensions, matériau et teinte déclarés par le demandeur. Limites : cadastre.'
  };
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos: {'proche.jpg': p1.id, 'lointaine.jpg': (p2 || p1).id}, aVerifier, manques};
}

// ------------------------------------------------------------------ piscine enterrée, rectangulaire, sans abri
function piscine(cmd, T) {
  const manques = [], aVerifier = [];
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), f = plan && plan.plan && (plan.plan.formes || []).find(x => x.t === 'rect');
  if (!f) manques.push('Le client n\'a pas placé son bassin sur le plan.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const t = [txt(cmd, 'dimensions'), txt(cmd, 'enterree')].filter(Boolean).join(', '), s = sansAccent(t), tp = txt(cmd, 'plage'), sp = sansAccent(tp);
  if (!t) manques.push('Dimensions et profondeur du bassin non données.');
  if (/hors.?sol|semi.?enterre|autoport|tubulaire|gonflable/.test(s)) manques.push('Piscine hors-sol ou semi-enterrée : elle demande une élévation, non fabriquée automatiquement.');
  const sansAbri = /sans (abri|couverture)|pas d.abri|aucun abri|ni abri|non couverte/.test(s);
  if (!sansAbri && /abri|dome|veranda|couverte\b/.test(s)) manques.push('Un abri de piscine est mentionné : sa hauteur change le dossier (élévation, voire permis). À faire à la main.');
  if (/rond|ovale|haricot|forme libre|octogon|en l\b|circulaire/.test(s)) manques.push('Bassin non rectangulaire : seul le rectangle est fabriqué automatiquement.');
  const pm = t.match(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?(?:profond\w*|fond)/i) || t.match(/profond\w*[^\d]{0,12}\d+(?:[.,]\d+)?\s*(?:cm|m)?/i);
  let prof = pm ? metres(pm[0]).filter(v => v >= 0.5 && v <= 3.5)[0] : 0;
  if (t && !prof) { prof = 1.5; aVerifier.push('Profondeur non trouvée dans le texte du client : dessinée à 1,50 m. À lui demander.'); }
  let proche = image(cmd, regul ? ['regul-photos', 'endroit'] : ['endroit', 'regul-photos']), loin = image(cmd, ['rue']) || image(cmd, ['rue', 'endroit', 'regul-photos'], 1);
  if (!proche && !loin) manques.push('Aucune photo reçue (la maison vue de la rue, ou l\'endroit des travaux).');
  if (manques.length) return {manques, aVerifier};
  if (!proche || !loin || proche === loin) { proche = proche || loin; loin = loin || proche; aVerifier.push('Une seule photo reçue : elle sert de vue proche et de vue lointaine. Demander au client une photo de l\'endroit du bassin : elle sert aussi à l\'insertion.'); }

  const c0 = [+f.c[0], +f.c[1]];
  let L = +f.L, l = +f.P, ang = +f.a || 0;
  if (l > L) { [L, l] = [l, L]; ang += 90; }
  while (ang > 90) ang -= 180; while (ang <= -90) ang += 180;
  const ecrits = metres(t.replace(pm ? pm[0] : '', '')).filter(v => v >= 2);
  if (ecrits.length && !ecrits.some(v => Math.abs(v - L) < 0.3)) aVerifier.push(`Le client a tracé ${m2(L)} m x ${m2(l)} m sur le plan mais écrit « ${t.slice(0, 60)} » : le plan est retenu, à confirmer avec lui.`);
  const surface = L * l;
  if (surface > 100) aVerifier.push(`Bassin de ${m2(arr(surface))} m² : au-delà de 100 m², vérifier s'il faut un permis de construire plutôt qu'une déclaration.`);
  if (surface <= 10) aVerifier.push(`Bassin de ${m2(arr(surface))} m² : à 10 m² ou moins, vérifier si une déclaration est bien nécessaire (elle l'est en secteur protégé).`);
  // Plage : la mesure suivie de « autour », sinon aucune. Margelles toujours dessinées à 0,30 m.
  const pl = tp.match(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+large\s*)?(?:tout\s+)?autour/i) || (/plage|terrasse/.test(sp) ? tp.match(/(?:plage|terrasse)[^\d]{0,25}\d+(?:[.,]\d+)?\s*(?:cm|m)\b(?!\s*x)/i) : null);
  const plage = pl ? (metres(pl[0]).filter(v => v >= 0.3 && v <= 5)[0] || 0) : 0;
  if (/plage|terrasse/.test(sp) && !plage) aVerifier.push(`Plage décrite (« ${tp.slice(0, 60)} ») mais largeur non comprise : elle n'est pas dessinée. À ajouter à la main.`);
  if (/local|pool.?house|abri/.test(sp) && !/sans local|pas de local/.test(sp)) aVerifier.push('Le client mentionne un local technique : il n\'est pas dessiné. À ajouter à la main (et à compter dans l\'emprise).');
  aVerifier.push('Margelles dessinées à 0,30 m de large, terrain dessiné à plat : à corriger si le client a dit autre chose.');
  const K = cadre(cmd, T, c0, Math.hypot(L, l) / 2 + plage, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  // Le bassin tient-il dans la parcelle, et à quelle distance des limites ?
  const r = ang * Math.PI / 180, coins = [[-L / 2, -l / 2], [L / 2, -l / 2], [L / 2, l / 2], [-L / 2, l / 2]].map(([u, v]) => [u * Math.cos(r) - v * Math.sin(r), u * Math.sin(r) + v * Math.cos(r)]);
  const dans = (p, R) => { let in_ = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) in_ = !in_; } return in_; };
  const dedans = p => dans(p, K.ring);
  const dSeg = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], q = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p[0] - a[0] - q * vx, p[1] - a[1] - q * vy); };
  if (!coins.every(dedans)) return {manques: ['Le bassin tracé par le client dépasse de sa parcelle : emplacement à reprendre avec lui.'], aVerifier};
  for (const b of (T.batiments || []).filter(x => x.surParcelle)) { const R = b.contour.map(K.M); if (coins.some(p => dans(p, R)) || R.some(p => dans(p, coins))) return {manques: ['Le bassin tracé par le client chevauche une construction existante : emplacement à reprendre avec lui.'], aVerifier}; }
  let dmin = Infinity; for (const p of coins) for (let i = 0; i < K.ring.length; i++) dmin = Math.min(dmin, dSeg(p, K.ring[i], K.ring[(i + 1) % K.ring.length]));
  aVerifier.push(`Bassin à ${m2(arr(dmin))} m de la limite la plus proche${dmin < 3 ? ' (moins de 3 m)' : ''} : comparer au recul imposé par le règlement de la commune.`);
  if (plage + 0.3 > dmin) aVerifier.push(`La plage (${m2(plage)} m) et les margelles dépassent la limite de propriété, à ${m2(arr(dmin))} m du bassin : à réduire de ce côté.`);
  // Vue proche : à 7 m du bassin, d'abord vers le centre du terrain, sinon en tournant, jusqu'à tomber dans le jardin (dans la parcelle, hors des constructions).
  const n = Math.hypot(K.cx, K.cy), a0 = n > 1 ? Math.atan2(K.cy, K.cx) : -Math.PI / 2, dist = L / 2 + plage + 7;
  const batis = (T.batiments || []).filter(x => x.surParcelle).map(x => x.contour.map(K.M));
  let posP = null;
  for (const dd of [dist, dist - 3]) for (const da of [0, 45, -45, 90, -90, 135, -135, 180]) {
    const q = [arr(Math.cos(a0 + da * Math.PI / 180) * dd), arr(Math.sin(a0 + da * Math.PI / 180) * dd)];
    if (!posP && dedans(q) && !batis.some(R => dans(q, R))) posP = q;
  }
  posP = posP || [arr(Math.cos(a0) * dist), arr(Math.sin(a0) * dist)];
  const posL = K.best ? [arr(K.best.mx + K.dehors[0] * 2 + K.best.u[0] * 6), arr(K.best.my + K.dehors[1] * 2 + K.best.u[1] * 6)] : [K.cx, K.cy];
  aVerifier.push('Emplacements des prises de vue supposés (vue proche depuis le centre du terrain, vue lointaine depuis la rue) : à corriger s\'ils sont faux.');
  // Revêtement : ce que le client a écrit, sans les mesures ni « enterrée, sans abri »
  const description = phrase(t.replace(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:x|par|sur)\s*\d+(?:[.,]\d+)?\s*(?:cm|m)?/gi, '').replace(pm ? pm[0] : '\u0000', '').replace(/\b(enterr[ée]e?|sans abri|pas d.abri|rectang\w+|non couverte)\b/gi, '').replace(/(\s*[,;]\s*)+/g, ', ').replace(/^[\s,;:]+|[\s,;:]+$/g, '')) || 'revêtement à préciser';
  if (description === 'revêtement à préciser') aVerifier.push('Revêtement du bassin non décrit (liner, coque, carrelage, couleur) : à demander au client.');
  const projet = Object.assign({}, K.entete, {
    generateur: 'piscine', titre: `Piscine enterrée${regul ? ' à régulariser' : ''}`, regularisation: regul,
    piscine: {longueur: L, largeur: l, profondeur: prof, angle_deg: ang, margelle: 0.3, plage, description, plage_description: phrase(tp.replace(/[,;.]?\s*(et\s+)?(un\s+)?local.*$/i, '')) || ''},
    hypotheses: ['Dimensions, profondeur et revêtement déclarés par le demandeur.'],
    photos: [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: posP, vise: [0, 0]},
      {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain, depuis la voie', pos: posL, vise: [0, 0]}]
  });
  const notice = {
    code: K.dp ? 'Notice' : 'PCMI4', auteur: 'Le Bon Permis', pied: `${K.dem} - ${cmd.adresse}`,
    sous_titre: `${projet.titre} - ${cmd.adresse} - parcelle ${K.par} (${projet.surface_terrain} m²)`,
    blocs: [
      {h: '1. Le terrain', p: [`Terrain de ${projet.surface_terrain} m² situé ${cmd.adresse}, parcelle ${K.par}${K.com ? ', commune de ' + K.com : ''}. ${K.zone}.`]},
      {h: '2. Le projet', p: [`${regul ? 'Régularisation d\'une' : 'Construction d\'une'} piscine enterrée de ${m2(L)} m x ${m2(l)} m, soit ${m2(arr(surface))} m² de bassin, profonde de ${m2(prof)} m, non couverte.`,
        `Le bassin se trouve à ${m2(arr(dmin))} m de la limite de propriété la plus proche. Le terrain autour reste à son niveau actuel.`]},
      {h: '3. Matériaux et teintes', p: [`Bassin : ${description}. Margelles de 0,30 m de large${plage ? `, plage de ${m2(plage)} m autour du bassin` : ''}.`]},
      {h: '4. Accès et réseaux', p: ['Accès inchangé depuis la voie publique. Les eaux de vidange ne sont pas rejetées sur la voie publique.']}
    ],
    plu: [], sources: 'Dimensions, profondeur et revêtement déclarés par le demandeur. Limites et distances : cadastre.'
  };
  aVerifier.push('Dispositif de sécurité (barrière, alarme, couverture ou abri) : il est obligatoire pour une piscine enterrée privée, à rappeler au client. La notice n\'en parle pas.');
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos: {'proche.jpg': proche.id, 'lointaine.jpg': loin.id}, aVerifier, manques};
}

// ------------------------------------------------------------------ outils de géométrie (mètres)
const dans = (p, R) => { let in_ = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) in_ = !in_; } return in_; };
const dSeg = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], q = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p[0] - a[0] - q * vx, p[1] - a[1] - q * vy); };
const dLimite = (pts, ring) => { let m = Infinity; for (const p of pts) for (let i = 0; i < ring.length; i++) m = Math.min(m, dSeg(p, ring[i], ring[(i + 1) % ring.length])); return m; };
const batis = (T, K, sauf) => (T.batiments || []).filter(x => x.surParcelle && (sauf == null || x.id !== sauf)).map(x => x.contour.map(K.M));
// Vue proche : à `dist` du centre de l'ouvrage, d'abord vers le centre du terrain, sinon en tournant, jusqu'à tomber dans le jardin.
function vueProche(K, T, dist) {
  const n = Math.hypot(K.cx, K.cy), a0 = n > 1 ? Math.atan2(K.cy, K.cx) : -Math.PI / 2, B = batis(T, K);
  for (const dd of [dist, dist - 3]) for (const da of [0, 45, -45, 90, -90, 135, -135, 180]) {
    const q = [arr(Math.cos(a0 + da * Math.PI / 180) * dd), arr(Math.sin(a0 + da * Math.PI / 180) * dd)];
    if (dans(q, K.ring) && !B.some(R => dans(q, R))) return q;
  }
  return [arr(Math.cos(a0) * dist), arr(Math.sin(a0) * dist)];
}
const vueRue = K => K.best ? [arr(K.best.mx + K.dehors[0] * 2 + K.best.u[0] * 6), arr(K.best.my + K.dehors[1] * 2 + K.best.u[1] * 6)] : [K.cx, K.cy];
// Deux photos : la vue proche et la vue lointaine, prises dans l'ordre des pièces données ; une seule photo sert aux deux, et c'est signalé.
function deuxPhotos(cmd, proches, lointaines, manques, aVerifier) {
  let p = image(cmd, proches), l = image(cmd, lointaines);
  if (p && l && p === l) l = image(cmd, lointaines, 1) || image(cmd, proches, 1) || l;
  if (!p && !l) { manques.push('Aucune photo reçue.'); return null; }
  if (!p || !l || p === l) { p = p || l; l = l || p; aVerifier.push('Une seule photo reçue : elle sert de vue proche et de vue lointaine. Demander l\'autre vue au client.'); }
  return {'proche.jpg': p.id, 'lointaine.jpg': l.id};
}
const centreParcelle = T => { const b = T.parcelle.geometrie.coordinates[0][0], lo = b.map(q => q[0]), la = b.map(q => q[1]); return [(Math.min(...lo) + Math.max(...lo)) / 2, (Math.min(...la) + Math.max(...la)) / 2]; };
const sansMesures = t => phrase(String(t || '').replace(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:x|par|sur)\s*\d+(?:[.,]\d+)?\s*(?:cm|m)?/gi, '').replace(/\d+(?:[.,]\d+)?\s*(?:cm|m)\s*(?:de\s+)?(?:haut\w*|large\w*|long\w*)?/gi, '').replace(/(\s*[,;]\s*)+/g, ', ').replace(/^[\s,;:]+|[\s,;:]+$/g, ''));
const noticeDe = (cmd, K, projet, blocs, sources) => ({code: K.dp ? 'Notice' : 'PCMI4', auteur: 'Le Bon Permis', pied: `${K.dem} - ${cmd.adresse}`,
  sous_titre: `${projet.titre} - ${cmd.adresse} - parcelle ${K.par} (${projet.surface_terrain} m²)`,
  blocs: [{h: '1. Le terrain', p: [`Terrain de ${projet.surface_terrain} m² situé ${cmd.adresse}, parcelle ${K.par}${K.com ? ', commune de ' + K.com : ''}. ${K.zone}.`]}].concat(blocs), plu: [], sources});

// ------------------------------------------------------------------ carport, pergola, abri ou annexe à toit plat ou à une pente
function volume(cmd, T) {
  const manques = [], aVerifier = [], P = cmd.projet, ouvert = P === 'carport' || P === 'pergola';
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), f = plan && plan.plan && (plan.plan.formes || []).find(x => x.t === 'rect' || x.t === 'accole');
  if (!f) manques.push('Le client n\'a pas placé sa construction sur le plan.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const t = [txt(cmd, 'dimensions-et-hauteur'), txt(cmd, 'abri-hauteurs'), txt(cmd, 'abri-toit'), txt(cmd, 'abri-murs')].filter(Boolean).join(', '), s = sansAccent(t);
  if (!t) manques.push((cmd.fichiers || []).some(x => x.piece === 'modele') ? 'Dimensions données seulement par la fiche du modèle : à lire à la main.' : 'Dimensions et hauteur non données.');
  if (manques.length) return {manques, aVerifier};
  const accole = f.t === 'accole';
  let L = +f.L, l = +f.P, c0, ang;
  if (accole) {       // rectangle collé à une façade : centre et orientation recalculés depuis la façade (le côté -largeur/2 est contre le mur)
    const mLat = 111320, mLon = 111320 * Math.cos(f.fa[1] * Math.PI / 180), b = [(f.fb[0] - f.fa[0]) * mLon, (f.fb[1] - f.fa[1]) * mLat], lb = Math.hypot(b[0], b[1]) || 1;
    const u = [b[0] / lb, b[1] / lb], n = [f.s * -u[1], f.s * u[0]], c = [u[0] * (f.d + L / 2) + n[0] * l / 2, u[1] * (f.d + L / 2) + n[1] * l / 2];
    c0 = [f.fa[0] + c[0] / mLon, f.fa[1] + c[1] / mLat]; ang = Math.atan2(f.s * u[1], f.s * u[0]) * 180 / Math.PI;
  } else {
    c0 = [+f.c[0], +f.c[1]]; ang = +f.a || 0;
    if (l > L) { [L, l] = [l, L]; ang += 90; }
    while (ang > 90) ang -= 180; while (ang <= -90) ang += 180;
    if (/fixe|adosse|accole|contre (le|la|un|une) (mur|maison|garage|facade)/.test(s)) aVerifier.push('Le client dit que l\'ouvrage est fixé à une construction : il est dessiné là où il l\'a tracé, sans mur d\'appui. À contrôler.');
  }
  // Hauteurs : les mesures suivies de « haut », sinon celles entre 1,8 et 4,5 m qui ne sont ni la longueur ni la largeur.
  const hh = metres((t.match(/\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:de\s+)?haut/gi) || []).join(' ; ')).filter(v => v >= 1.8 && v <= 6);
  const autres = metres(t).filter(v => v >= 1.8 && v <= 4.5 && Math.abs(v - L) > 0.06 && Math.abs(v - l) > 0.06);
  const hs = [...new Set(hh.length ? hh : autres)];
  if (!hs.length) return {manques: [`Hauteur introuvable dans « ${t.slice(0, 70)} ».`], aVerifier};
  if (!hh.length) aVerifier.push(`Hauteur lue dans le texte du client : ${hs.map(m2).join(' et ')} m. À confirmer.`);
  let haut = Math.max(...hs), bas = hs.length > 1 ? Math.min(...hs) : haut;
  const pente = /une pente|1 pente|monopente|mono pente|un pan\b|1 pan\b|en pente|incline/.test(s);
  if (/deux pentes|2 pentes|double pente|deux pans|2 pans/.test(s)) aVerifier.push('Le client parle d\'un toit à deux pentes : l\'ouvrage est dessiné avec un toit plat ou à une pente. À reprendre à la main si besoin.');
  if (pente && bas === haut) { bas = Math.round((haut - Math.max(0.2, l * 0.06)) * 100) / 100; aVerifier.push(`Toit en pente mais une seule hauteur donnée : point bas supposé à ${m2(bas)} m.`); }
  if (!pente && bas < haut && haut - bas > 1.2) aVerifier.push('Grand écart entre les deux hauteurs : vérifier qu\'elles concernent bien le même ouvrage.');
  if (bas < haut && !accole) aVerifier.push('Sens de la pente supposé (elle descend dans la largeur) : à vérifier avec le client.');
  const photos = deuxPhotos(cmd, P === 'pergola' ? ['facade', 'endroit', 'regul-photos'] : regul ? ['regul-photos', 'endroit'] : ['endroit', 'regul-photos'], ['rue'], manques, aVerifier);
  if (manques.length) return {manques, aVerifier};
  const K = cadre(cmd, T, c0, Math.hypot(L, l) / 2, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const r = ang * Math.PI / 180, coins = [[-L / 2, -l / 2], [L / 2, -l / 2], [L / 2, l / 2], [-L / 2, l / 2]].map(([u, v]) => [u * Math.cos(r) - v * Math.sin(r), u * Math.sin(r) + v * Math.cos(r)]);
  const interieur = coins.map(p => [p[0] * 0.96, p[1] * 0.96]);
  if (!interieur.every(p => dans(p, K.ring))) return {manques: ['L\'ouvrage tracé par le client dépasse de sa parcelle : emplacement à reprendre avec lui.'], aVerifier};
  if (batis(T, K, accole ? f.bat : null).some(R => interieur.some(p => dans(p, R)) || R.some(p => dans(p, coins)))) aVerifier.push('L\'ouvrage tracé touche ou recouvre une construction existante : vérifier l\'emplacement avec le client.');
  const dmin = dLimite(coins, K.ring);
  aVerifier.push(`Ouvrage à ${m2(arr(dmin))} m de la limite la plus proche${dmin < 3 ? ' (moins de 3 m)' : ''} : comparer aux règles d'implantation de la commune.`);
  if (L * l > 20) aVerifier.push(`Emprise de ${m2(arr(L * l))} m² : au-delà de 20 m², vérifier si un permis de construire est nécessaire.`);
  aVerifier.push('Emplacements des prises de vue supposés : à corriger s\'ils sont faux.');
  const nom = {carport: 'Carport', pergola: 'Pergola', annexe: 'Annexe'}[P] || 'Abri de jardin';
  const tToit0 = P === 'pergola' ? (/lame/.test(s) ? 'lames orientables' : /toile|store/.test(s) ? 'toile' : /vitr|verre/.test(s) ? 'vitrage' : /polycarbonate/.test(s) ? 'polycarbonate' : '') : phrase(txt(cmd, 'abri-toit').replace(/toit plat|une pente|monopente/gi, '').replace(/^[\s,;:]+/, ''));
  const COUV = [[/bac acier/, 'bac acier'], [/tuile/, 'tuiles'], [/ardoise/, 'ardoises'], [/polycarbonate/, 'polycarbonate'], [/tole/, 'tôle'], [/membrane|epdm|bitume|shingle/, 'membrane d\'étanchéité'], [/zinc/, 'zinc'], [/vegetalis/, 'toiture végétalisée'], [/photovolta|solaire/, 'panneaux photovoltaïques']];
  const tToit = tToit0 || ((COUV.find(([re]) => re.test(s)) || [])[1] || '');
  const structure = sansMesures((txt(cmd, 'abri-murs') || txt(cmd, 'dimensions-et-hauteur')).replace(/,?\s*toit[^,;.]*/gi, '').replace(/\b(hauteurs?|une pente|monopente|en pente|tuiles?|ardoises?|bac acier|polycarbonate|t[oô]le|toile|lames( orientables)?)\b/gi, '').replace(/(^|,)\s*(et|de|en)\s*(?=,|$)/gi, '$1')).replace(/^(et|de|en)[\s,]+/i, '').replace(/^[\s,]+/, '') || '';
  if (accole) { const R = (T.batiments || []).find(x => x.id === f.bat); if (R && dans(c0, R.contour)) aVerifier.push('L\'ouvrage accolé tombe à l\'intérieur de la construction : côté du mur à vérifier sur le plan du client.'); }
  if (!structure) aVerifier.push('Matériau et couleur non décrits : à demander au client.');
  if (!tToit) aVerifier.push('Couverture non décrite : à demander au client.');
  const tp = txt(cmd, 'abri-porte'), dPorte = metres(tp).filter(v => v >= 0.6 && v <= 3.5);
  const porte = dPorte.length >= 2 ? {largeur: Math.min(...dPorte.slice(0, 2)), hauteur: Math.max(...dPorte.slice(0, 2))} : {largeur: 0.9, hauteur: 1.9};
  if (!ouvert && dPorte.length < 2) aVerifier.push('Dimensions de la porte non données : dessinée à 0,90 m x 1,90 m, sur le grand côté.');
  const titre = `${nom}${regul ? ' à régulariser' : ''}`;
  const projet = Object.assign({}, K.entete, {
    generateur: 'volume', titre, regularisation: regul,
    volume: {nom, longueur: L, largeur: l, haut, bas, angle_deg: arr(ang, 100), ouvert, accole, bat: accole ? f.bat : null, teinte: teinte(structure, ouvert ? '#4b4f55' : '#b98f5e'), teinte_toit: teinte(tToit, '#9aa1a8'),
      structure: structure || 'à préciser', couverture: tToit || 'à préciser', porte},
    hypotheses: ['Dimensions, hauteurs et matériaux déclarés par le demandeur.'],
    photos: [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: vueProche(K, T, Math.max(L, l) / 2 + 7), vise: [0, 0]},
      {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain, depuis la voie', pos: vueRue(K), vise: [0, 0]}]
  });
  const notice = noticeDe(cmd, K, projet, [
    {h: '2. Le projet', p: [`${regul ? 'Régularisation' : 'Construction'} d'${nom === 'Annexe' ? 'une' : 'un'} ${nom.toLowerCase()} de ${m2(L)} m x ${m2(l)} m, soit ${m2(arr(L * l))} m² d'emprise au sol, ${ouvert ? 'ouvert sur ses côtés' : 'non habitable'}${accole ? ', fixé contre la construction existante' : ''}.`,
      haut - bas < 0.03 ? `Hauteur : ${m2(haut)} m. Toit plat.` : `Hauteur : ${m2(haut)} m au plus haut, ${m2(bas)} m au plus bas. Toit à une pente.`, `L'ouvrage se trouve à ${m2(arr(dmin))} m de la limite de propriété la plus proche.`]},
    {h: '3. Matériaux et teintes', p: [`${ouvert ? 'Structure' : 'Murs'} : ${structure || 'à préciser'}. Toit : ${tToit || 'à préciser'}.`]},
    {h: '4. Accès et réseaux', p: ['Accès inchangé depuis la voie publique. Eaux de toiture infiltrées sur la parcelle.']}], 'Dimensions et matériaux déclarés par le demandeur. Limites et distances : cadastre.');
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos, aVerifier, manques};
}

// ------------------------------------------------------------------ terrasse de forme libre
function terrasse(cmd, T) {
  const manques = [], aVerifier = [];
  const t = [txt(cmd, 'ce-que-vous-faites'), txt(cmd, 'dimensions')].filter(Boolean).join(', '), s = sansAccent(t);
  if (!t) manques.push('Travaux non décrits.');
  const autre = /\bclim|pompe a chaleur|\bpac\b|groupe exterieur|\bmur\b|muret|soutenement/.test(s);
  if (t && !/terrasse|deck|platelage|dalle/.test(s)) manques.push(autre ? 'Mur ou climatisation : seule la terrasse est fabriquée automatiquement.' : 'Le texte du client ne parle pas d\'une terrasse : dossier à lire à la main.');
  else if (autre) aVerifier.push('Le client parle aussi d\'un mur ou d\'une climatisation : seuls les plans de la terrasse sont fabriqués.');
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), f = plan && plan.plan && (plan.plan.formes || []).find(x => x.t === 'poly' && (x.pts || []).length >= 3);
  if (!f) manques.push('Le client n\'a pas tracé sa terrasse sur le plan.');
  if (/couverte|toit|pergola|veranda/.test(s) && !/non couverte|sans toit/.test(s)) aVerifier.push('Le client parle d\'une couverture : la terrasse est dessinée non couverte.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const photos = deuxPhotos(cmd, ['facade', 'endroit', 'regul-photos'], ['rue'], manques, aVerifier);
  if (manques.length) return {manques, aVerifier};
  const hm = t.match(/\d+(?:[.,]\d+)?\s*(?:cm|m)\s*(?:au[- ]dessus|de\s+haut|du\s+sol|de\s+hauteur)/i) || t.match(/sur[ée]lev\w*[^\d]{0,18}\d+(?:[.,]\d+)?\s*(?:cm|m)/i) || t.match(/hauteur[^\d]{0,10}\d+(?:[.,]\d+)?\s*(?:cm|m)/i);
  const mh = hm ? (hm[0].match(/\d+(?:[.,]\d+)?\s*(?:cm|m)/) || [''])[0] : '';
  let hauteur = mh ? (/cm/.test(mh) ? parseFloat(mh.replace(',', '.')) / 100 : parseFloat(mh.replace(',', '.'))) : 0;
  if (!(hauteur >= 0 && hauteur <= 4)) hauteur = 0;
  if (!hm && !/plain.pied|niveau du sol|ras du sol|au sol/.test(s)) aVerifier.push('Hauteur de la terrasse au-dessus du sol non trouvée : dessinée de plain-pied. À demander au client.');
  if (hauteur > 0.6) aVerifier.push(`Terrasse à ${m2(hauteur)} m du sol : vérifier le garde-corps et si elle compte dans l'emprise au sol.`);
  const lo = f.pts.map(q => +q[0]), la = f.pts.map(q => +q[1]), c0 = [lo.reduce((a, b) => a + b) / lo.length, la.reduce((a, b) => a + b) / la.length];
  const K0 = {mLon: 111320 * Math.cos(c0[1] * Math.PI / 180)}, brut = f.pts.map(q => [(q[0] - c0[0]) * K0.mLon, (q[1] - c0[1]) * 111320]);
  const rayon = Math.max(...brut.map(p => Math.hypot(p[0], p[1])));
  const K = cadre(cmd, T, c0, rayon, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const pts = brut.map(p => [arr(p[0], 100), arr(p[1], 100)]);
  if (!pts.map(p => [p[0] * 0.96, p[1] * 0.96]).every(p => dans(p, K.ring))) return {manques: ['La terrasse tracée par le client dépasse de sa parcelle : emplacement à reprendre avec lui.'], aVerifier};
  let aire = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; aire += a[0] * b[1] - b[0] * a[1]; } aire = Math.abs(aire) / 2;
  const ecrits = t.match(/(\d+(?:[.,]\d+)?)\s*m?\s*(?:x|par)\s*(\d+(?:[.,]\d+)?)/i);
  if (ecrits) { const e = parseFloat(ecrits[1].replace(',', '.')) * parseFloat(ecrits[2].replace(',', '.')); if (Math.abs(e - aire) > Math.max(2, aire * 0.2)) aVerifier.push(`Le client a tracé ${m2(arr(aire))} m² sur le plan mais écrit ${ecrits[0]} (${m2(arr(e))} m²) : le plan est retenu, à confirmer avec lui.`); }
  const dmin = dLimite(pts, K.ring);
  aVerifier.push(`Terrasse à ${m2(arr(dmin))} m de la limite la plus proche : comparer aux règles d'implantation de la commune.`);
  aVerifier.push('Emplacements des prises de vue supposés : à corriger s\'ils sont faux.');
  const description = sansMesures(txt(cmd, 'dimensions').replace(/terrasse/i, '').replace(/,?\s*(au[- ]dessus|sur[ée]lev)[^,;.]*/gi, '')).replace(/\s+(de|du|en)\s*(?=,|$)/gi, '').replace(/^[\s,]+|[\s,]+$/g, '') || '';
  if (!description) aVerifier.push('Matériau de la terrasse non décrit : à demander au client.');
  const titre = `Terrasse${regul ? ' à régulariser' : ''}`;
  const projet = Object.assign({}, K.entete, {generateur: 'terrasse', titre, regularisation: regul,
    terrasse: {pts, hauteur, description: description || 'revêtement à préciser', teinte: teinte(description, '#b98f5e')},
    hypotheses: ['Forme tracée par le demandeur sur le plan. Hauteur et matériau déclarés par le demandeur.'],
    photos: [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: vueProche(K, T, rayon + 6), vise: [0, 0]},
      {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain, depuis la voie', pos: vueRue(K), vise: [0, 0]}]});
  const notice = noticeDe(cmd, K, projet, [
    {h: '2. Le projet', p: [`${regul ? 'Régularisation' : 'Création'} d'une terrasse non couverte de ${m2(arr(aire))} m², ${hauteur ? `à ${m2(hauteur)} m au-dessus du terrain naturel` : 'de plain-pied'}.`, `Elle se trouve à ${m2(arr(dmin))} m de la limite de propriété la plus proche.`]},
    {h: '3. Matériaux et teintes', p: [`Terrasse : ${description || 'revêtement à préciser'}.`]},
    {h: '4. Accès et réseaux', p: ['Accès inchangé depuis la voie publique. Eaux de pluie infiltrées sur la parcelle.']}], 'Forme, hauteur et matériau déclarés par le demandeur. Limites et distances : cadastre.');
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos, aVerifier, manques};
}

// ------------------------------------------------------------------ travaux sur la construction existante : planches de base seulement
function existant(cmd, T) {
  const manques = [], aVerifier = [], objet = EXISTANT[cmd.projet];
  const IDS = {toiture: ['materiau', 'pente'], facade: ['teinte', 'isolation'], menuiseries: ['liste'], solaire: ['panneaux', 'pose'], velux: ['nombre-et-reference', 'position']}[cmd.projet];
  const rep = (cmd.pieces || []).filter(p => IDS.includes(p.id) && (p.texte || '').trim());
  if (!rep.length) manques.push('Travaux non décrits par le client.');
  const regul = cmd.regul === true || cmd.regul === 'true';
  const photos = deuxPhotos(cmd, ['facade', 'photo-du-pan-de-toit', 'toiture-photos', 'regul-photos', 'endroit'], ['rue'], manques, aVerifier);
  if (manques.length) return {manques, aVerifier};
  const K = cadre(cmd, T, centreParcelle(T), 0, aVerifier);
  if (!K.entete.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const plan = ((cmd.pieces || []).find(p => p.type === 'plan') || {}).plan || {}, sur = (T.batiments || []).filter(b => b.surParcelle);
  const facades = (plan.facades || []).map(x => [K.M(x.a).map(v => arr(v, 100)), K.M(x.b).map(v => arr(v, 100))]);
  let bats = [...new Set([...(plan.bats || []), ...(plan.facades || []).map(x => x.bat)].filter(x => x != null))];
  if (!bats.length && sur.length) { const g = sur.slice().sort((a, b) => (b.emprise || 0) - (a.emprise || 0))[0]; if (g.id != null) bats = [g.id]; aVerifier.push('Le client n\'a pas montré la construction sur le plan : la plus grande construction de la parcelle est retenue.'); }
  if (!sur.length) aVerifier.push('Aucune construction connue sur la parcelle (IGN BD TOPO) : plan de masse à compléter à la main.');
  if (cmd.projet === 'solaire' && /sol\b|au sol|jardin/.test(sansAccent(txt(cmd, 'pose')))) aVerifier.push('Panneaux posés au sol ? Ils ne sont pas dessinés sur le plan de masse : à ajouter à la main.');
  const exterieur = cmd.projet === 'facade' && /exterieur|ite\b/.test(sansAccent(txt(cmd, 'isolation')));
  if (exterieur) aVerifier.push('Isolation par l\'extérieur : l\'épaisseur ajoutée modifie l\'emprise et peut dépasser sur la voie ou le voisin. À traiter à la main.');
  aVerifier.push('Planche des façades ou de la toiture, état actuel et état futur : non fabriquée, à dessiner par l\'équipe à partir des photos.');
  aVerifier.push('Emplacements des prises de vue supposés : à corriger s\'ils sont faux.');
  const c = facades.length ? [(facades[0][0][0] + facades[0][1][0]) / 2, (facades[0][0][1] + facades[0][1][1]) / 2] : [K.cx, K.cy];
  const n = Math.hypot(c[0] - K.cx, c[1] - K.cy) || 1, vers = facades.length ? [(c[0] - K.cx) / n, (c[1] - K.cy) / n] : K.dehors;
  // Vue proche : face à la façade concernée, à 7 m si le terrain le permet, sinon plus près, pour rester dans la parcelle.
  let posP = [arr(c[0] + vers[0] * 3), arr(c[1] + vers[1] * 3)];
  for (const dd of [7, 5, 4]) { const q = [arr(c[0] + vers[0] * dd), arr(c[1] + vers[1] * dd)]; if (dans(q, K.ring)) { posP = q; break; } }
  const titre = `${objet}${regul ? ' à régulariser' : ''}`;
  const court = p => String(p.nom || p.id).replace(/\s*\?.*$/, '').slice(0, 34), val = p => p.texte.trim().replace(/\s+/g, ' ');
  const projet = Object.assign({}, K.entete, {generateur: 'existant', titre, regularisation: regul,
    existant: {objet, bats, facades, sans_emprise: !exterieur, lignes: rep.map(p => [court(p), val(p).slice(0, 44) + (val(p).length > 44 ? '…' : '')]), notes: []},
    hypotheses: ['Travaux décrits par le demandeur.'],
    photos: [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: posP, vise: c.map(v => arr(v))},
      {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain, depuis la voie', pos: vueRue(K), vise: [arr(K.cx), arr(K.cy)]}]});
  const notice = noticeDe(cmd, K, projet, [
    {h: '2. Le projet', p: [`${objet} sur la construction existante.`].concat(exterieur ? [] : ['Ni l\'emprise au sol ni la hauteur de la construction ne changent.'])},
    {h: '3. Description des travaux', p: rep.map(p => `${court(p)} : ${val(p)}${/[.!?]$/.test(val(p)) ? '' : '.'}`)},
    {h: '4. Accès et réseaux', p: ['Accès inchangé depuis la voie publique.']}], 'Travaux décrits par le demandeur. Limites : cadastre. Constructions : IGN BD TOPO.');
  fin(aVerifier);
  return {projet, notice, cerfa: cerfaVide(K.dp), photos, aVerifier, manques};
}

function construire(cmd, T) {
  if (!COUVERTS.includes(cmd.projet)) return {manques: [`Projet « ${cmd.nom} » : la fabrication automatique ne le couvre pas encore.`], aVerifier: []};
  if (!T || !T.parcelle || !T.parcelle.geometrie) return {manques: ['Parcelle introuvable au cadastre pour ce dossier.'], aVerifier: []};
  // Abri ou annexe : toit plat ou à une pente -> volume simple ; sinon toit à deux pentes.
  const toitSimple = /plat|toit terrasse|une pente|1 pente|monopente|mono pente|un pan\b|1 pan\b/.test(sansAccent([txt(cmd, 'abri-toit'), txt(cmd, 'dimensions-et-hauteur')].join(' ')));
  const P = cmd.projet, r = P === 'cloture' ? cloture(cmd, T) : P === 'portail' ? portail(cmd, T) : P === 'piscine' ? piscine(cmd, T) : P === 'terrasse' ? terrasse(cmd, T) : EXISTANT[P] ? existant(cmd, T)
    : (P === 'carport' || P === 'pergola' || toitSimple) ? volume(cmd, T) : abri(cmd, T);
  const pp = (cmd.pieces || []).find(x => x.type === 'plan');
  if (pp && pp.plusTard && !pp.plan && r.manques && r.manques.length) r.manques.unshift(`Le client a demandé qu'on place son projet sur le plan pour lui : l'appeler${cmd.tel ? ' au ' + cmd.tel : ''}.`);
  if (T.parcelle.approchee) r.aVerifier.unshift(`L'adresse tombe sur la rue : la parcelle la plus proche (${T.parcelle.section} ${String(T.parcelle.numero).replace(/^0+/, '')}) a été retenue. Vérifier que c'est bien celle du client.`);
  return r;
}

module.exports = {construire, metres, COUVERTS, PLAN_REQUIS};
