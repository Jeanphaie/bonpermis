'use strict';
/* Le Bon Permis - fabrication automatique : des réponses du client à la fiche du générateur (gen/run.py).
   construire(cmd, terrain) rend {projet, notice, cerfa, photos, aVerifier, manques}.
   - manques   : ce qui empêche de fabriquer (le dossier reste à faire à la main ou à compléter par le client) ;
   - aVerifier : ce que le serveur a supposé, à contrôler par l'équipe à la relecture.
   Couvert aujourd'hui : abri de jardin ou annexe simple, rectangle, toit à deux pentes (gen/abri.py).
   Le photomontage (insertion) et le Cerfa restent à l'équipe : la planche d'insertion n'est pas fabriquée ici. */

const COUVERTS = ['abri', 'annexe'];
const txt = (cmd, id) => { const p = (cmd.pieces || []).find(x => x.id === id); return p && p.texte ? String(p.texte).trim() : ''; };
const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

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

function construire(cmd, T) {
  const manques = [], aVerifier = [];
  if (!COUVERTS.includes(cmd.projet)) return {manques: [`Projet « ${cmd.nom} » : la fabrication automatique ne le couvre pas encore.`], aVerifier};
  if (!T || !T.parcelle || !T.parcelle.geometrie) return {manques: ['Parcelle introuvable au cadastre pour ce dossier.'], aVerifier};
  const plan = (cmd.pieces || []).find(p => p.type === 'plan'), f = plan && plan.plan && (plan.plan.formes || []).find(x => x.t === 'rect');
  if (!f) manques.push('Le client n\'a pas placé sa construction sur le plan.');
  const regul = cmd.regul === true || cmd.regul === 'true';

  // ---- hauteurs, toit, murs, porte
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
  if (manques.length) return {manques, aVerifier};

  // ---- géométrie : repère en mètres centré sur la construction, est vers la droite, nord vers le haut
  const c0 = [+f.c[0], +f.c[1]], mLat = 111320, mLon = 111320 * Math.cos(c0[1] * Math.PI / 180);
  const M = q => [(q[0] - c0[0]) * mLon, (q[1] - c0[1]) * mLat];
  let L = +f.L, l = +f.P, ang = +f.a || 0;
  if (l > L) { [L, l] = [l, L]; ang += 90; }                        // le faîtage suit le grand côté
  while (ang > 90) ang -= 180; while (ang <= -90) ang += 180;
  if (faitage > egout && (faitage - egout) / (l / 2) > 1.2) aVerifier.push('Pente de toit très forte avec ces hauteurs : vérifier les mesures du client.');
  const ring = T.parcelle.geometrie.coordinates[0][0].map(M);
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const W = Math.max(...xs) - Math.min(...xs) + 12, H = Math.max(...ys) - Math.min(...ys) + 12;
  // Fenêtre du plan de masse au 1/250 : la parcelle entière si elle tient (70 m x 58 m utiles), sinon centrée sur la construction.
  // Grande parcelle : la fenêtre glisse vers le centre de la parcelle autant que possible, la construction restant à 8 m au moins du bord.
  const tient = W <= 70 && H <= 58, fw = tient ? Math.max(W, 30) : 70, fh = tient ? Math.max(H, 26) : 58, r = Math.hypot(L, l) / 2 + 8;
  const borne = (c, t) => Math.max(r - t / 2, Math.min(t / 2 - r, c));
  const ox = tient ? cx : borne(cx, fw), oy = tient ? cy : borne(cy, fh);
  const fenetre = [ox - fw / 2, oy - fh / 2, ox + fw / 2, oy + fh / 2].map(v => Math.round(v * 10) / 10);
  if (!tient) aVerifier.push('Grande parcelle : le plan de masse est centré sur la construction, toute la parcelle n\'y figure pas.');
  // Voie : le côté de la parcelle le plus proche du point de l'adresse ; nom de rue tiré de l'adresse.
  const lieu = cmd.lieu && Number.isFinite(+cmd.lieu.lon) ? M([+cmd.lieu.lon, +cmd.lieu.lat]) : [cx, cy];
  let best = null;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i], b = ring[i + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 3) continue;
    const d = Math.hypot(mx - lieu[0], my - lieu[1]);
    if (!best || d < best.d) best = {d, a, b, mx, my, len};
  }
  const rue = String(cmd.adresse || '').replace(/\b\d{5}\b.*$/, '').replace(/^\s*\d+\s*(bis|ter|b|t)?\s*,?\s*/i, '').trim() || 'Voie publique';
  let voie = {texte: rue, pos: [cx, cy], rot: 0};
  if (best) {
    const ux = (best.b[0] - best.a[0]) / best.len, uy = (best.b[1] - best.a[1]) / best.len;
    let nx = -uy, ny = ux; if ((best.mx + nx - cx) ** 2 + (best.my + ny - cy) ** 2 < (best.mx - nx - cx) ** 2 + (best.my - ny - cy) ** 2) { nx = -nx; ny = -ny; }   // vers l'extérieur
    let rot = Math.atan2(uy, ux) * 180 / Math.PI; if (rot > 90) rot -= 180; if (rot < -90) rot += 180;
    voie = {texte: rue, pos: [Math.round((best.mx + nx * 4) * 10) / 10, Math.round((best.my + ny * 4) * 10) / 10], rot: Math.round(rot)};
  }
  aVerifier.push(`Voie supposée du côté de la parcelle le plus proche de l'adresse (« ${rue} ») : vérifier sa position sur le plan de masse.`);

  // ---- photos : la première image de chaque pièce ; positions de prise de vue supposées
  const image = ids => (cmd.fichiers || []).find(x => ids.includes(x.piece) && /^(jpe?g|png|heic|heif|webp)$/i.test(x.type || ''));
  const proche = image(regul ? ['regul-photos', 'endroit'] : ['endroit', 'regul-photos']), loin = image(['rue']);
  if (!proche) manques.push('Photo de l\'endroit des travaux manquante.');
  if (!loin) manques.push('Photo de la maison vue de la rue manquante.');
  if (manques.length) return {manques, aVerifier};
  const dirC = Math.hypot(cx, cy) > 1 ? [cx / Math.hypot(cx, cy), cy / Math.hypot(cx, cy)] : [0, -1];
  const dist = Math.max(L, l) / 2 + 7;
  const posP = [Math.round(dirC[0] * dist * 10) / 10, Math.round(dirC[1] * dist * 10) / 10];
  const posL = best ? [Math.round((best.mx + (voie.pos[0] - best.mx) * 0.5) * 10) / 10, Math.round((best.my + (voie.pos[1] - best.my) * 0.5) * 10) / 10] : [cx, cy];
  aVerifier.push('Emplacements des prises de vue supposés (vue proche depuis le centre du terrain, vue lointaine depuis la rue) : à corriger s\'ils sont faux.');

  // ---- textes
  const nomC = cmd.projet === 'annexe' ? 'Annexe' : 'Abri de jardin';
  const emprise = Math.round(L * l * 100) / 100;
  const dMurs = phrase(murs) || 'bois', dToit = phrase(toit.replace(/deux pentes|2 pentes|a deux pans|double pente/gi, '').replace(/^[\s,;:]+/, '')) || 'bac acier gris';
  const materiaux = {
    murs: `Murs : ${dMurs}`, portes: `Porte : ${porte.largeur.toFixed(2).replace('.', ',')} m x ${porte.hauteur.toFixed(2).replace('.', ',')} m, même teinte que les murs`,
    couverture: `Couverture : ${dToit}`, rives: 'Rives et bandeaux : même teinte que les murs', soubassement: 'Soubassement : dalle béton',
    teinte_murs: teinte(murs, '#b98f5e'), teinte_toit: teinte(toit.replace(/bois/gi, ''), '#9aa1a8'), plancher: 'Plancher sur dalle béton',
    coupe: [`Murs : ${dMurs}.`, `Charpente bois, couverture : ${dToit}.`, 'Dalle béton.'],
    note: 'Eaux de toiture infiltrées sur la parcelle.'
  };
  const dem = (txt(cmd, 'cerfa-nom').split('\n')[0] || cmd.nom_client || '').slice(0, 60) || 'Demandeur';
  const par = [T.parcelle.section, String(T.parcelle.numero || '').replace(/^0+/, '')].filter(Boolean).join(' ');
  const com = (T.commune && T.commune.nom) || T.parcelle.commune || '';
  const zone = T.zone ? `Zone ${T.zone.libelle}${T.zone.document ? ' du document d\'urbanisme' : ''}` : (T.commune && T.commune.rnu ? 'Règlement national d\'urbanisme' : 'Document d\'urbanisme : à préciser');
  const date = new Date().toLocaleDateString('fr-FR', {timeZone: 'Europe/Paris'});
  const dp = cmd.kind !== 'pc';
  const hyp = ['Dimensions, hauteurs et matériaux déclarés par le demandeur.'];
  const projet = {
    dossier: dp ? 'DP' : 'PCMI', titre: `${nomC}${regul ? ' à régulariser' : ''}`, adresse: cmd.adresse, adresse_public: com, parcelle: par,
    surface_terrain: Math.round(+T.parcelle.contenance || 0), plu: zone, demandeur: dem, date,
    origine_lonlat: c0, fenetre, voie, regularisation: regul,
    abri: Object.assign({nom: nomC, longueur: L, largeur: l, egout, faitage, plancher: 0.1, debord_egout: 0.2, debord_rive: 0.15, angle_deg: ang, porte}, regul && /\b(19|20)\d{2}\b/.test(txt(cmd, 'regul-date')) ? {annee: +txt(cmd, 'regul-date').match(/\b(19|20)\d{2}\b/)[0]} : {}),
    materiaux, hypotheses: hyp, regles: {},
    situation: [{fichier: 'images/situation-25000.jpg', titre: 'Situation dans la commune', echelle: '1/25 000', barre: [1000, 25000]},
      {fichier: 'images/situation-5000.jpg', titre: 'Situation dans le quartier', echelle: '1/5 000', barre: [200, 5000]}],
    situation_source: `Fond de plan : Plan IGN (Géoplateforme), consulté le ${date}. Limites : cadastre (apicarto.ign.fr).`,
    photos: [{code: '7', fichier: 'images/proche.jpg', titre: 'Environnement proche', pos: posP, vise: [0, 0]},
      {code: '8', fichier: 'images/lointaine.jpg', titre: 'Paysage lointain, depuis la voie', pos: posL, vise: [0, 0]}]
  };
  if (!projet.surface_terrain) return {manques: ['Surface de la parcelle absente du cadastre.'], aVerifier};
  const m2 = v => String(Math.round(v * 100) / 100).replace('.', ',');
  const notice = {
    code: dp ? 'Notice' : 'PCMI4', auteur: 'Le Bon Permis', pied: `${dem} - ${cmd.adresse}`,
    sous_titre: `${projet.titre} - ${cmd.adresse} - parcelle ${par} (${projet.surface_terrain} m²)`,
    blocs: [
      {h: '1. Le terrain', p: [`Terrain de ${projet.surface_terrain} m² situé ${cmd.adresse}, parcelle ${par}${com ? ', commune de ' + com : ''}. ${zone}.`]},
      {h: '2. Le projet', p: [`${regul ? 'Régularisation d\'un' : 'Construction d\'un'} ${nomC.toLowerCase()} de ${m2(L)} m x ${m2(l)} m, soit ${m2(emprise)} m² d'emprise au sol, non habitable.`,
        `Hauteur à l'égout : ${m2(egout)} m. Hauteur au faîtage : ${m2(faitage)} m. Toit à deux pentes.`]},
      {h: '3. Matériaux et teintes', p: [`${materiaux.murs}. ${materiaux.couverture}.`]},
      {h: '4. Accès et réseaux', p: ['Accès inchangé depuis la voie publique. Aucun raccordement aux réseaux. Eaux de toiture infiltrées sur la parcelle.']}
    ],
    plu: [], sources: 'Dimensions et matériaux déclarés par le demandeur. Limites et surfaces : cadastre.'
  };
  aVerifier.push('Règles du PLU non lues : compléter la relecture avec le règlement de la commune (emprise, implantation, hauteur, aspect).');
  aVerifier.push('Insertion (photomontage) et Cerfa à faire par l\'équipe.');
  return {projet, notice, cerfa: {formulaire: dp ? '13703' : '13406', champs: {}, coches: [], ignorer: true}, photos: {'proche.jpg': proche.id, 'lointaine.jpg': loin.id}, aVerifier, manques};
}

module.exports = {construire, metres, COUVERTS};
