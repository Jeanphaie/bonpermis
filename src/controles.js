/* Le Bon Permis : contrôles de cohérence d'un dossier (commande, plan du client, textes, terrain, fiche PLU).
   Fichier commun à l'espace équipe (navigateur, window.BPControles) et au service (Node, require).
   Entrée : d = dossier vu par l'équipe, t = fiche terrain (ou null), fiche = fiche PLU de la zone (ou null).
   Sortie : [{niveau: 'bloquant' | 'attention', texte}] */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.BPControles = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  const nb = x => (Math.round(x * 10) / 10).toLocaleString('fr-FR');
  const MOIS = /janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec/gi;
  return function controles(d, t, fiche) {
    const out = [], B = x => out.push({niveau: 'bloquant', texte: x}), A = x => out.push({niveau: 'attention', texte: x});
    const pieces = d.pieces || [], plan = (pieces.find(p => p.type === 'plan' && p.plan) || {}).plan;
    const surf = plan && plan.mesures && plan.mesures.surface, colle = plan && (plan.formes || []).some(f => f.t === 'accole');
    const separe = ['abri', 'annexe', 'carport'].includes(d.projet);
    for (const p of pieces.filter(x => x.type === 'texte' && x.texte)) {
      const m = String(p.texte).match(/(\d+(?:[.,]\d+)?)\s*m?\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i); if (!m) continue;
      const a = parseFloat(m[1].replace(',', '.')) * parseFloat(m[2].replace(',', '.'));
      if (surf && Math.abs(a - surf) > Math.max(3, surf * .2)) B(`« ${p.nom} » donne ${m[0]} soit ${nb(a)} m², le plan donne ${nb(surf)} m². Demander la vraie mesure.`);
      if (!surf && separe && a > 20 && d.kind === 'dp') B(`« ${p.nom} » donne ${nb(a)} m² : au-delà de 20 m², il faut un permis, la commande est une déclaration.`);
      break;
    }
    if (surf && separe && !colle) {
      if (surf > 20 && d.kind === 'dp') B(`Le plan donne ${nb(surf)} m² : construction séparée de plus de 20 m², il faut un permis. La commande est une déclaration : modifier la commande.`);
      if (surf <= 20 && d.kind === 'pc') A(`Le plan donne ${nb(surf)} m² : une déclaration suffit peut-être. La commande est un permis : vérifier et ajuster le prix.`);
    }
    if (d.adresse && !/^\s*\d/.test(d.adresse)) A('Adresse sans numéro : la parcelle retenue est peut-être celle d\'un voisin. Confirmer la parcelle avec le client.');
    const tx = id => ((pieces.find(p => p.id === id) || {}).texte || '').trim();
    if (tx('cerfa-naissance') && !/[a-zà-ü]{3,}/i.test(tx('cerfa-naissance').replace(MOIS, ''))) A('Lieu de naissance absent (demandé par le Cerfa).');
    if (tx('cerfa-adresse') && !/(\+33|0)\s*[1-9](?:[\s.-]*\d{2}){4}/.test(tx('cerfa-adresse'))) A('Téléphone absent de l\'adresse postale (demandé par le Cerfa).');
    if ((d.fichiers || []).some(f => ['rue', 'endroit'].includes(f.piece) && /capture|screenshot|screen shot/i.test(f.nom))) A('Une photo est une capture d\'écran (Street View ?) : préférer une photo prise par le client.');
    if (d.regul === 'true') A('Travaux déjà faits : la prescription de 10 ans ne joue pas si un permis était exigé (L.421-9 5°). Le dossier doit respecter le PLU actuel.');
    if (t && Array.isArray(t.prescriptions)) for (const p of t.prescriptions.filter(x => x.alerte)) B(`Prescription du PLU sur la parcelle : ${p.libelle}. Lire la règle correspondante.`);
    // Fiche PLU : plu = résultat de api/plu.js (trouver), null (pas de zone) ou undefined (non lue : pas de contrôle PLU).
    // Ancienne forme acceptée : la fiche seule.
    let plu = fiche;
    if (plu && !('fiche' in plu) && plu.document) plu = {fiche: plu, regles: plu.regles || null, aJour: null, correspondance: 'exacte'};
    if (t && t.zone && plu !== undefined) {
      if (!plu || !plu.fiche) A(`Zone ${t.zone.libelle} : pas encore de fiche PLU dans la base. Lire le règlement de la zone.`);
      else {
        const f = plu.fiche, r = plu.regles || {}, zn = plu.secteur ? `${f.zone} (secteur ${plu.secteur})` : (f.zone || t.zone.libelle);
        const pg = k => { const p = (r.pages || {})[k]; return Array.isArray(p) && p.length ? `, p.${p.join(', ')}` : ''; };
        const auPlan = k => (r.valeurs_au_plan || []).includes(k);
        if (plu.horsCommune) A(plu.raison);
        if (plu.aJour === false) A(`La fiche PLU porte sur ${f.document && f.document.idurba}, le Géoportail donne ${t.zone.document} : le PLU a changé depuis, relire le règlement.`);
        if (plu.correspondance === 'approchee') A(`Zone ${t.zone.libelle} rattachée à la fiche ${plu.fichier} par son nom : vérifier qu'aucune règle propre au secteur ne s'applique.`);
        const LOGT = ['maison', 'usage'], EXT = ['extension', 'veranda', 'surelevation', 'combles'];
        if (LOGT.includes(d.projet) && r.habitation_neuve === 'non') B(`Zone ${zn} : le règlement n'admet pas de nouveau logement${pg('habitation_neuve')}. Le projet sera refusé tel quel.`);
        if (LOGT.includes(d.projet) && r.habitation_neuve === 'conditions') A(`Zone ${zn} : un nouveau logement n'y est admis que sous conditions. Les lire dans la fiche avant de dessiner.`);
        if (EXT.includes(d.projet) && r.extension_habitation === 'non') B(`Zone ${zn} : l'extension des habitations n'y est pas admise${pg('extension_habitation')}.`);
        if (EXT.includes(d.projet) && r.extension_habitation === 'conditions') A(`Zone ${zn} : l'extension d'une habitation n'y est admise que sous conditions. Les lire dans la fiche.`);
        // Emprise : bâtiments déjà sur la parcelle (BD TOPO) + projet, comparés au plafond. Une prescription chiffrée du Géoportail sur la parcelle passe avant la fiche.
        const presc = t && Array.isArray(t.prescriptions) ? t.prescriptions.map(p => p.libelle + ' ' + (p.texte || '')).find(x => /emprise/i.test(x) && /\d+(?:[.,]\d+)?\s*%/.test(x)) : null;
        const pctPresc = presc ? parseFloat(presc.match(/(\d+(?:[.,]\d+)?)\s*%/)[1].replace(',', '.')) : null;
        // Bloc regles présent : sa valeur fait foi, même null (règle trop conditionnelle pour un chiffre). Sinon, ancien champ de la fiche.
        const pct = pctPresc != null ? pctPresc : plu.regles ? (r.emprise_max_pct != null ? r.emprise_max_pct : null) : (f.emprise && typeof f.emprise.max_pct === 'number' ? f.emprise.max_pct : null);
        const COMPTE = ['abri', 'annexe', 'carport', 'extension', 'veranda', 'garage', 'maison', 'pergola', 'piscine'];
        if (pct != null && t.parcelle && surf && COMPTE.includes(d.projet)) {
          const terrain = t.parcelle.contenance || t.parcelle.surfaceCalculee, bati = (t.batiments || []).filter(b => b.surParcelle).reduce((s, b) => s + b.emprise, 0);
          const max = terrain * pct / 100, tot = bati + surf;
          const src = pctPresc != null ? `prescription du Géoportail sur la parcelle` : `fiche ${zn}${pg('emprise_max_pct')}${auPlan('emprise_max_pct') ? ' ; le plan de zonage peut fixer une autre valeur' : ''}`;
          const txt = `Emprise : ${nb(tot)} m² bâtis avec le projet (${nb(bati)} existants d'après le cadastre) pour ${nb(max)} m² autorisés (${pct} % de ${terrain} m², ${src}).`;
          if (tot > max) (d.projet === 'piscine' || d.projet === 'pergola' || auPlan('emprise_max_pct') ? A : B)(txt + (d.projet === 'piscine' ? ' Vérifier si la piscine compte dans l\'emprise.' : ''));
          else if (tot > max * 0.9) A(txt + ' Moins de 10 % de marge : mesurer l\'existant.');
        }
        // Distance aux limites : seulement quand le projet n'est pas collé à la limite (0 m) et reste sous le retrait minimal.
        const lim = plan && plan.mesures && plan.mesures.limite;
        if (typeof lim === 'number' && lim > 0.05) {
          if (d.projet === 'piscine' && r.piscine_limite_min_m != null && lim < r.piscine_limite_min_m) B(`Piscine à ${nb(lim)} m de la limite : la zone ${zn} demande ${nb(r.piscine_limite_min_m)} m au moins${pg('piscine_limite_min_m')}.`);
          else if (d.projet !== 'piscine' && COMPTE.includes(d.projet) && r.limites_retrait_min_m != null && lim < r.limites_retrait_min_m) A(`Projet à ${nb(lim)} m de la limite. Zone ${zn} : ${r.limites || `retrait de ${nb(r.limites_retrait_min_m)} m au moins`}${pg('limites_retrait_min_m')}. Coller à la limite ou reculer, si le règlement le permet pour ce projet.`);
        }
        if (['cloture', 'portail'].includes(d.projet) && (r.cloture_voie_max_m != null || r.mur_plein_max_m != null)) A(`Zone ${zn} : clôture sur rue ${r.cloture_voie_max_m != null ? nb(r.cloture_voie_max_m) + ' m au plus' : 'non chiffrée'}${r.mur_plein_max_m != null ? ', mur plein ' + nb(r.mur_plein_max_m) + ' m au plus' : ''}${r.cloture_limite_max_m != null ? ', en limite ' + nb(r.cloture_limite_max_m) + ' m' : ''}${pg('cloture_voie_max_m')}. Vérifier les hauteurs du projet.`);
      }
    }
    return out;
  };
});
