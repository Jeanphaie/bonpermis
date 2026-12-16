/* Espace équipe : connexion par code e-mail, liste des dossiers, dossier avec liseuse, pièces, livrables, messages. */
(() => {
  const el = document.getElementById('admin');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const euro = n => (+n).toLocaleString('fr-FR', {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2}) + ' €';
  const court = d => d ? new Date(d).toLocaleString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '';
  const jour = d => d ? new Date(d).toLocaleDateString('fr-FR', {weekday: 'short', day: 'numeric', month: 'short'}) : '';
  const mo = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const api = async (m, u, corps) => {
    const r = await fetch('/api/admin' + u, {method: m, headers: corps ? {'Content-Type': 'application/json'} : {}, body: corps ? JSON.stringify(corps) : undefined, credentials: 'same-origin'});
    return {ok: r.ok, s: r.status, j: await r.json().catch(() => ({}))};
  };
  const ST = {brouillon: 'Non payé', elements: 'Attente client', verification: 'À vérifier', preparation: 'En préparation', apercu: 'Aperçu envoyé', corrections: 'Corrections', livre: 'Livré'};
  const STC = {elements: 'elements', verification: 'verification', preparation: 'preparation', apercu: 'apercu', corrections: 'corrections', livre: 'livre'};
  const EP = {manquant: 'Manquant', a_verifier: 'À vérifier', valide: 'Validé', a_refaire: 'À refaire'};
  const CODES = ['CERFA', 'DPC1', 'DPC2', 'DPC3', 'DPC4', 'DPC5', 'DPC6', 'DPC7', 'DPC8', 'DPC11', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PC7', 'PC8', 'NOTICE', 'AUTRE'];
  const NOMS = {CERFA: 'Formulaire', DPC1: 'Plan de situation', DPC2: 'Plan de masse', DPC3: 'Plan en coupe', DPC4: 'Plan des façades et toitures', DPC5: 'Représentation de l\'aspect extérieur', DPC6: 'Insertion dans l\'environnement', DPC7: 'Photo environnement proche', DPC8: 'Photo paysage lointain', DPC11: 'Notice', DP1: 'Plan de situation', DP2: 'Plan de masse', DP3: 'Plan en coupe', DP4: 'Plan des façades et toitures', DP5: 'Représentation de l\'aspect extérieur', DP6: 'Insertion dans l\'environnement', DP7: 'Photo environnement proche', DP8: 'Photo paysage lointain', DP11: 'Notice', PC1: 'Plan de situation', PC2: 'Plan de masse', PC3: 'Plan en coupe', PC4: 'Notice descriptive', PC5: 'Plan des façades et toitures', PC6: 'Insertion dans l\'environnement', PC7: 'Photo environnement proche', PC8: 'Photo paysage lointain', NOTICE: 'Notice descriptive', AUTRE: 'Document'};
  let tri = {col: 'date', sens: -1};
  let filtre = 'tous', recherche = '', liste = null, d = null, sel = null, zoom = 1, rot = 0;

  // ---------- connexion ----------
  function connexion(etape, email) {
    el.innerHTML = `<div class="esp"><div class="wrap" style="max-width:420px"><h1>Espace équipe</h1>
      <form id="f" class="carte" style="margin-top:18px" novalidate>
        ${etape === 'code' ? `<p style="margin:0 0 6px">Code envoyé à <b>${esc(email)}</b>.</p><label class="field"><span>Code à 6 chiffres</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>`
          : '<label class="field"><span>E-mail de l\'équipe</span><input name="email" type="email" autocomplete="email" required></label>'}
        <p class="form-err" role="alert" hidden></p>
        <button class="btn blue-btn" type="submit" style="width:100%;margin-top:14px">${etape === 'code' ? 'Se connecter' : 'Recevoir un code'}</button>
        ${etape === 'code' ? '<button class="lien" type="button" data-r style="margin-top:12px">Changer d\'e-mail ou renvoyer un code</button>' : ''}
      </form></div></div>`;
    const f = el.querySelector('#f'), err = f.querySelector('.form-err');
    (f.code || f.email).focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); err.hidden = true;
      if (etape === 'code') {
        const r = await api('POST', '/connexion', {email, code: f.code.value});
        if (!r.ok) { err.textContent = r.j.erreur || 'Erreur.'; err.hidden = false; return; }
        route();
      } else {
        const m = f.email.value.trim(); if (!m) return;
        await api('POST', '/code', {email: m}); connexion('code', m);
      }
    });
    const rr = f.querySelector('[data-r]'); if (rr) rr.addEventListener('click', () => connexion());
  }

  function cadre(contenu, actif) {
    return `<div class="bo"><nav class="bo-nav" aria-label="Équipe">
      <a href="#bord" class="${actif === 'bord' ? 'on' : ''}">Tableau de bord</a>
      <a href="#" class="${actif === 'liste' ? 'on' : ''}">Dossiers</a>
      <a href="#suivi" class="${actif === 'suivi' ? 'on' : ''}">Suivi des prospects</a>
      <a href="#clients" class="${actif === 'clients' ? 'on' : ''}">Clients</a>
      <a href="#plans" class="${actif === 'plans' ? 'on' : ''}">Plans vendus</a>
      <a href="#visites" class="${actif === 'visites' ? 'on' : ''}">Visites</a>
      <a href="#promos" class="${actif === 'promos' ? 'on' : ''}">Codes promo</a>
      <a href="#relances" class="${actif === 'relances' ? 'on' : ''}">Relances</a>
      <a href="#mails" class="${actif === 'mails' ? 'on' : ''}">E-mails envoyés</a>
      <a href="#cles" class="${actif === 'cles' ? 'on' : ''}">Accès par clé</a>
      <a href="https://dashboard.stripe.com/payments" target="_blank" rel="noopener">Paiements (Stripe)</a>
      <button type="button" data-out>Se déconnecter</button></nav>
      <main class="bo-main">${contenu}</main></div>`;
  }
  const brancherCadre = () => el.querySelector('[data-out]').addEventListener('click', async () => { await api('POST', '/deconnexion'); location.hash = ''; route(); });

  // ---------- liste ----------
  async function vueListe() {
    const r = await api('GET', '/dossiers');
    if (r.s === 401) return connexion();
    if (!r.ok) { el.innerHTML = '<p class="form-err" style="margin:40px">Le service ne répond pas.</p>'; return; }
    liste = r.j; dessinerListe();
  }
  function dessinerListe() {
    const k = liste.compteurs;
    const actif = x => !x.archive && x.statut !== 'brouillon';
    const F = {tous: actif, nonpayes: x => !x.archive && x.statut === 'brouillon', archives: x => x.archive, attente: x => actif(x) && x.statut === 'elements', verifier: x => actif(x) && ['verification', 'corrections'].includes(x.statut), preparation: x => actif(x) && x.statut === 'preparation', retard: x => actif(x) && x.retard, livres: x => actif(x) && x.statut === 'livre'};
    const rq = recherche.toLowerCase();
    const ORDRE = {elements: 1, verification: 2, corrections: 3, preparation: 4, apercu: 5, livre: 6, brouillon: 0};
    const CLE = {ref: x => x.ref, client: x => String(x.client || '').toLowerCase(), commune: x => String(x.commune || '').toLowerCase(), pieces: x => x.recues.sur ? x.recues.n / x.recues.sur : 0, statut: x => ORDRE[x.statut] || 0, echeance: x => x.echeance || '9999', paiement: x => x.total, date: x => x.date || ''};
    const cmp = (a, b) => { const u = CLE[tri.col](a), v = CLE[tri.col](b); return (u < v ? -1 : u > v ? 1 : 0) * tri.sens; };
    const TH = (col, lib) => `<th><button type="button" class="th-tri" data-tri="${col}" aria-label="Trier par ${lib.toLowerCase()}">${lib}${tri.col === col ? (tri.sens > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
    const L = liste.dossiers.filter(F[filtre]).sort(cmp).filter(x => !rq || [x.ref, x.client, x.email, x.commune, x.nom].join(' ').toLowerCase().includes(rq));
    const ech = liste.mailsEchec || [];
    const alerteMails = ech.length ? `<p class="carte" style="margin:0 0 14px;font-size:14px;border-color:#B42318;background:#FFF5F5"><b style="font-weight:500;color:#8A1C1C">${ech.length} e-mail${ech.length > 1 ? 's' : ''} en échec ces dernières 48 h.</b> ${ech.slice(0, 3).map(m => esc(m.sujet) + ' (' + esc(m.a) + ')').join(' · ')}. Le destinataire n'a rien reçu : écrivez-lui depuis le dossier. <a href="#mails">Voir le journal</a></p>` : '';
    el.innerHTML = cadre(`${alerteMails}${(() => { const n = liste.dossiers.filter(x => actif(x) && x.aFaire).length, m = liste.dossiers.filter(x => actif(x) && x.aRelire).length; return n || m ? `<p class="carte" style="margin:0 0 14px;font-size:14px;border-color:#0A2FB0">${n ? `<b style="font-weight:500">${n} dossier${n > 1 ? 's' : ''} pour Claude.</b> Dans l'app Claude, projet Bon Permis, écrivez : « nouveau dossier ». ` : ''}${m ? `<b style="font-weight:500">${m} analyse${m > 1 ? 's' : ''} à relire</b> ci-dessous.` : ''}</p>` : ''; })()}<div class="rang ecart"><h1>Dossiers</h1>
        <label class="field" style="margin:0"><span class="sr-only">Rechercher</span><input type="search" id="rq" value="${esc(recherche)}" placeholder="Référence, client, ville" aria-label="Rechercher" style="width:260px"></label></div>
      <div class="kpis">${[['tous', k.actifs != null ? k.actifs : liste.dossiers.length, 'Dossiers en cours'], ['attente', k.attente, 'En attente du client'], ['verifier', k.verifier, 'À vérifier'], ['preparation', k.preparation, 'En préparation'], ['retard', k.retard, 'En retard'], ['livres', k.livres, 'Livrés ce mois'], ['nonpayes', k.nonPayes || 0, 'Non payés'], ['archives', k.archives || 0, 'Archivés']]
        .map(([id, n, t]) => `<button class="kpi" type="button" data-f="${id}" aria-pressed="${filtre === id}"${id === 'retard' && n ? ' style="border-color:#E6A3A3"' : ''}><b>${n}</b><span>${t}</span></button>`).join('')}</div>
      <p class="note" style="margin:10px 0 12px">Relances automatiques des dossiers pas finalisés : <b style="font-weight:500;color:${liste.relancesAuto ? '#3E5A38' : '#8A1C1C'}">${liste.relancesAuto ? 'activées' : 'désactivées'}</b> · <a href="#relances">Régler et lire les textes</a></p>
      <div class="tbl"><table><thead><tr>${TH('ref', 'Réf.')}${TH('client', 'Client · projet')}${TH('commune', 'Commune')}${TH('pieces', 'Pièces')}${TH('statut', 'Statut')}${TH('echeance', 'Échéance')}${TH('paiement', 'Paiement')}</tr></thead><tbody>
      ${L.length ? L.map(x => `<tr${x.retard ? ' style="background:#FFF5F5"' : x.statut === 'verification' ? ' style="background:#FFFBF0"' : ''}>
        <td><a href="#${x.ref}">${x.ref}</a></td><td><b style="font-weight:500">${esc(x.client)}</b><br><small>${esc(x.nom)}</small></td><td>${esc(x.commune)}</td>
        <td><span class="barre"><i style="width:${x.recues.sur ? Math.round(x.recues.n / x.recues.sur * 100) : 0}%"></i></span>${x.recues.n} / ${x.recues.sur}${x.aVerifier ? `<br><small>${x.aVerifier} à vérifier</small>` : ''}${x.plusTard ? `<br><small>${x.plusTard} on en reparle</small>` : ''}</td>
        <td><span class="pill st-${STC[x.statut]}">${ST[x.statut]}</span>${x.aFaire ? `<br><small style="color:#0A2FB0;font-weight:500">Claude : ${esc(x.aFaire.toLowerCase())}</small>` : x.aRelire ? '<br><small style="color:#8A1C1C;font-weight:500">Analyse à relire</small>' : ''}${x.relances ? `<br><small>${x.relances} relance${x.relances > 1 ? 's' : ''}</small>` : ''}${x.relanceStop ? '<br><small>ne veut plus de rappel</small>' : ''}</td>
        <td>${x.retard ? `<b style="color:#8A1C1C;font-weight:500">Dépassée (${jour(x.echeance)})</b>` : x.echeance && ['verification', 'preparation'].includes(x.statut) ? jour(x.echeance) : '-'}</td>
        <td>${euro(x.total)}<br><small>${{solde: 'soldé', acompte: 'acompte payé', apercu: 'paiement après aperçu', offert: 'offert (code promo)', aucun: 'rien payé'}[x.paiement] || ''}</small></td></tr>`).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:30px">Aucun dossier.</td></tr>'}
      </tbody></table></div><p class="note" style="margin-top:12px">Qui rappeler, et ce qui s'est dit au dernier appel : <a class="lien" href="#suivi">Suivi des prospects</a></p>`, 'liste');
    brancherCadre();
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { filtre = b.dataset.f; dessinerListe(); }));
    el.querySelectorAll('[data-tri]').forEach(b => b.addEventListener('click', () => { tri = {col: b.dataset.tri, sens: tri.col === b.dataset.tri ? -tri.sens : 1}; dessinerListe(); }));
    const rqi = el.querySelector('#rq'); rqi.addEventListener('input', () => { recherche = rqi.value; const p = rqi.selectionStart; dessinerListe(); const n = el.querySelector('#rq'); n.focus(); n.setSelectionRange(p, p); });
  }

  // ---------- dossier ----------
  async function vueDossier(ref) {
    const r = await api('GET', '/dossier?ref=' + ref);
    if (r.s === 401) return connexion();
    if (!r.ok) { el.innerHTML = cadre(`<p>${esc(r.j.erreur || 'Introuvable')}</p><a href="#">← Tous les dossiers</a>`); brancherCadre(); return; }
    if (!d || d.ref !== r.j.ref) { sel = null; zoom = 1; rot = 0; }
    d = r.j; dessinerDossier();
  }
  const R = () => encodeURIComponent(d.ref);
  const maj = j => { if (j && j.ref) d = Object.assign(d, j); dessinerDossier(); };

  function visionneuse() {
    const items = [...d.fichiers.map(f => ({k: 'f', id: f.id, f})), ...d.livrables.map(l => ({k: 'l', id: l.id, l}))];
    if (!sel || !items.some(x => x.k === sel.k && x.id === sel.id)) sel = items[0] ? {k: items[0].k, id: items[0].id, n: 1} : null;
    const strip = d.fichiers.map(f => `<button class="vig${sel && sel.k === 'f' && sel.id === f.id ? ' sel' : ''}" type="button" data-s="f:${f.id}" title="${esc(f.nom)}" aria-label="${esc(f.nom)}">${f.vue ? `<img src="/api/admin/voir?ref=${R()}&id=${f.id}&taille=mini" alt="" loading="lazy">` : f.type.toUpperCase()}</button>`).join('')
      + d.livrables.map(l => `<button class="vig${sel && sel.k === 'l' && sel.id === l.id ? ' sel' : ''}" type="button" data-s="l:${l.id}" title="${esc(l.code)}" style="background:#EAEDFB;color:#2340D9">${esc(l.code)}</button>`).join('');
    if (!sel) return '<p class="note" style="margin:0 0 4px">Aucun fichier envoyé pour l\'instant.</p>';
    let tete = '', centre = '', pied = '';
    if (sel.k === 'f') {
      const f = d.fichiers.find(x => x.id === sel.id), p = d.pieces.find(x => x.id === f.piece) || {nom: f.piece};
      tete = `<span><b style="font-weight:500">${esc(f.nom)}</b> <small class="note" style="display:inline">· ${esc(p.nom)} · ${mo(f.taille)} · ${f.par === 'equipe' ? 'ajouté par l\'équipe' : court(f.date)}</small></span>`;
      centre = f.type === 'pdf' ? `<iframe src="/api/admin/voir?ref=${R()}&id=${f.id}&taille=original#view=FitH" title="${esc(f.nom)}"></iframe>`
        : f.vue || f.type !== 'heic' ? `<img src="/api/admin/voir?ref=${R()}&id=${f.id}" alt="${esc(f.nom)}" style="transform:scale(${zoom}) rotate(${rot}deg)">` : '<p class="vis-vide">Aperçu HEIC indisponible sur ce serveur : téléchargez l\'original.</p>';
      const etat = p.etat || '';
      pied = `<div class="rang"><label class="field" style="margin:0;flex:1;min-width:200px"><span>Classer dans</span><select id="classer">${d.pieces.filter(x => x.type !== 'texte').map(x => `<option value="${x.id}"${x.id === f.piece ? ' selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></label></div>
        <div class="rang" style="align-items:flex-end"><label class="field" style="margin:0;flex:1;min-width:220px"><span>Motif si à refaire (le client le lira)</span><input id="motif" value="${esc(p.motif || '')}" placeholder="Ex. : prenez du recul, toute la maison doit être visible"></label></div>
        <div class="rang"><span>Pièce « ${esc(p.nom)} » : <span class="pill st-${etat}">${EP[etat] || ''}</span></span>
          <button class="btn petit" type="button" data-pst="valide" style="background:var(--good);border-color:var(--good)">Valider la pièce</button>
          <button class="btn petit danger" type="button" data-pst="a_refaire">À refaire</button></div>`;
    } else {
      const l = d.livrables.find(x => x.id === sel.id), n = Math.min(sel.n || 1, Math.max(l.pages, 1));
      tete = `<span><b style="font-weight:500">${esc(l.code)}</b> ${esc(l.nom)} <small class="note" style="display:inline">· ${l.pages ? `aperçu page ${n} / ${l.pages}` : 'pas d\'aperçu image'} · ${mo(l.taille)}</small></span>`;
      centre = l.pages ? `<img src="/api/admin/voir?ref=${R()}&l=${l.id}&n=${n}" alt="${esc(l.code)} page ${n}" style="transform:scale(${zoom})">` : `<iframe src="/api/admin/voir?ref=${R()}&livrable=${l.id}#view=FitH" title="${esc(l.code)}"></iframe>`;
      pied = `<div class="rang">${l.pages > 1 ? `<button class="btn petit ghost" type="button" data-pg="-1">Page précédente</button><button class="btn petit ghost" type="button" data-pg="1">Page suivante</button>` : ''}
        <a class="btn petit ghost" href="/api/admin/voir?ref=${R()}&livrable=${l.id}" target="_blank" rel="noopener">Ouvrir le PDF original</a>
        ${d.statut !== 'livre' ? `<button class="btn petit danger" type="button" data-dl="${l.id}">Retirer cette pièce</button>` : ''}</div>`;
    }
    return `<div class="vis"><div class="vis-h">${tete}<span class="rang">
        <button class="tb" type="button" data-z="-1" aria-label="Zoom arrière">−</button><button class="tb" type="button" data-z="1" aria-label="Zoom avant">+</button>
        <button class="tb" type="button" data-rot aria-label="Pivoter">⟳</button>
        ${sel.k === 'f' ? `<a class="tb" href="/api/admin/voir?ref=${R()}&id=${sel.id}&taille=original" aria-label="Télécharger l'original" download>↓</a>` : ''}</span></div>
      <div class="vis-c">${centre}<button class="lis-b lis-prev" type="button" data-nav="-1" aria-label="Précédent">‹</button><button class="lis-b lis-next" type="button" data-nav="1" aria-label="Suivant">›</button></div>
      <div class="strip">${strip}</div><div class="vis-f">${pied}</div></div>`;
  }

  // Fiche terrain (données IGN) à partir du point choisi par le client dans les suggestions d'adresse.
  let terr = {ref: null, v: null, plu: undefined};
  function ficheTerrain() {
    if (!d.lieu) return '<p class="note" style="margin:6px 0 0">Adresse saisie sans suggestion : pas de fiche terrain automatique.</p>';
    const t = terr.ref === d.ref ? terr.v : null; if (!t) return '<p class="note" style="margin:6px 0 0">Lecture du terrain…</p>';
    if (t.erreur) return `<p class="note">${esc(t.erreur)}</p>`;
    const li = [];
    if (t.parcelle) li.push(['Parcelle', `${esc(t.parcelle.section)} ${esc(t.parcelle.numero)} · ${t.parcelle.contenance || t.parcelle.surfaceCalculee} m² · ${esc(t.parcelle.commune)}`]);
    if (t.zone) li.push(['PLU', `${esc(t.zone.libelle)} · ${esc(t.zone.libelleLong)}${t.zone.reglement ? ' · ' + esc(t.zone.reglement) : ''}`]);
    else if (t.commune) li.push(['PLU', t.commune.rnu ? 'Commune au RNU (règles nationales)' : 'Zone non trouvée']);
    if (t.zone) li.push(['Fiche PLU', fichePlu()]);
    li.push(['Protection', t.protections.length ? t.protections.map(p => `${esc(p.libelle)} : ${esc(p.nom)}${p.detail ? ' (' + esc(p.detail) + ')' : ''}`).join('<br>') : (t.secteurProtege === false ? 'Aucune dans les données publiques (à confirmer)' : 'Non vérifiée')]);
    if (Array.isArray(t.prescriptions)) li.push(['Prescriptions PLU', t.prescriptions.length ? t.prescriptions.map(p => `<span style="${p.alerte ? 'color:#8A1C1C;font-weight:500' : ''}">${esc(p.libelle)}${p.texte ? ' (' + esc(p.texte) + ')' : ''}</span>`).join('<br>') + (t.prescriptions.some(p => p.alerte) ? '<br><small class="note">En rouge : règle à lire dans le règlement avant de dessiner.</small>' : '') : 'Aucune sur la parcelle']);
    if (Array.isArray(t.risques)) li.push(['Risques', t.risques.length ? t.risques.map(r => esc(r.libelle) + (r.niveau ? ' (' + esc(r.niveau) + ')' : '') + (r.detail ? ' · ' + esc(r.detail) : '')).join('<br>') + (t.georisques ? `<br><a href="${esc(t.georisques)}" target="_blank" rel="noopener">Rapport Géorisques</a>` : '') : 'Aucun risque majeur à l\'adresse']);
    const bs = t.batiments.filter(b => b.surParcelle);
    li.push(['Bâtiments', bs.length ? bs.map(b => `${b.emprise} m² au sol${b.hauteur != null ? ', ' + String(b.hauteur).replace('.', ',') + ' m à la gouttière' : ''}${b.etages ? ', ' + b.etages + ' niv.' : ''}${b.usage ? ' · ' + esc(b.usage) : ''}`).join('<br>') : 'Aucun sur la parcelle']);
    if (t.erreurs && t.erreurs.length) li.push(['Non lu', esc(t.erreurs.join(', '))]);
    return `<dl class="dl" style="margin-top:8px">${li.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl><p class="note" style="margin:6px 0 0">Données IGN (cadastre, BD TOPO, Géoportail de l'urbanisme). Précision métrique, à vérifier.</p>`;
  }
  // Fiche PLU de la zone : règles chiffrées retenues pour le secteur, pages du règlement, points de vigilance. Brouillon : à vérifier.
  const ROUI = {oui: 'oui', non: 'non', conditions: 'sous conditions', autorise: 'autorisé', interdit: 'interdit'};
  function fichePlu() {
    const p = terr.plu;
    if (p === undefined) return 'Lecture…';
    if (!p) return 'Pas de fiche.';
    if (!p.fiche) return `<span style="color:#8A1C1C">${esc(p.raison || 'Pas encore de fiche pour cette zone.')}</span> Lire le règlement.`;
    const f = p.fiche, r = p.regles || {}, m = x => String(x).replace('.', ',') + ' m';
    const pg = k => { const v = (r.pages || {})[k]; return Array.isArray(v) && v.length ? ` <small class="note" style="display:inline">p.${v.join(', ')}</small>` : ''; };
    const plan = k => (r.valeurs_au_plan || []).includes(k) ? ' <small style="color:#8A1C1C">(au plan)</small>' : '';
    const L = [];
    const ajout = (nom, k, val) => { if (val != null && val !== '') L.push(`<li><b>${nom}</b> : ${val}${plan(k)}${pg(k)}</li>`); };
    ajout('Logement neuf', 'habitation_neuve', ROUI[r.habitation_neuve]);
    ajout('Extension d\'habitation', 'extension_habitation', ROUI[r.extension_habitation]);
    ajout('Emprise au sol', 'emprise_max_pct', r.emprise_max_pct != null ? r.emprise_max_pct + ' % au plus' : null);
    ajout('Hauteur', 'hauteur_max_m', r.hauteur_max_m != null ? m(r.hauteur_max_m) + (r.hauteur_point ? ' (' + ({faitage: 'au faîtage', point_haut: 'au point le plus haut', egout: 'à l\'égout', acrotere: 'à l\'acrotère'}[r.hauteur_point] || r.hauteur_point) + ')' : '') + (r.hauteur_egout_max_m != null ? ', ' + m(r.hauteur_egout_max_m) + ' à l\'égout ou l\'acrotère' : '') : r.hauteur_niveaux || null);
    ajout('Hauteur des annexes', 'annexe_hauteur_max_m', r.annexe_hauteur_max_m != null ? m(r.annexe_hauteur_max_m) : null);
    ajout('Recul sur rue', 'recul_voie_min_m', r.recul_voie_min_m != null ? m(r.recul_voie_min_m) + ' au moins' + (r.recul_voie ? ' · ' + esc(r.recul_voie) : '') : r.recul_voie ? esc(r.recul_voie) : null);
    ajout('Limites séparatives', 'limites_retrait_min_m', r.limites ? esc(r.limites) : r.limites_retrait_min_m != null ? m(r.limites_retrait_min_m) + ' au moins' : null);
    ajout('Entre deux bâtiments', 'entre_constructions_min_m', r.entre_constructions_min_m != null ? m(r.entre_constructions_min_m) : null);
    ajout('Pleine terre', 'pleine_terre_min_pct', r.pleine_terre_min_pct != null ? r.pleine_terre_min_pct + ' % au moins' : null);
    ajout('Clôture', 'cloture_voie_max_m', [r.cloture_voie_max_m != null ? 'sur rue ' + m(r.cloture_voie_max_m) : '', r.cloture_limite_max_m != null ? 'en limite ' + m(r.cloture_limite_max_m) : '', r.mur_plein_max_m != null ? 'mur plein ' + m(r.mur_plein_max_m) : ''].filter(Boolean).join(', ') || null);
    ajout('Piscine', 'piscine_limite_min_m', r.piscine_limite_min_m != null ? m(r.piscine_limite_min_m) + ' des limites' : null);
    ajout('Toit plat', 'toit_plat', ROUI[r.toit_plat]);
    ajout('Pente du toit', 'pente_toit', r.pente_toit ? esc(r.pente_toit) : null);
    ajout('Stationnement', 'stationnement_logement', r.stationnement_logement ? esc(r.stationnement_logement) : null);
    for (const [k, nom] of [['emprise_texte', 'Emprise (détail)'], ['hauteur_texte', 'Hauteur (détail)'], ['pleine_terre', 'Pleine terre (détail)'], ['precisions', 'Précisions']]) if (r[k]) ajout(nom, k, esc(typeof r[k] === 'string' ? r[k] : Object.entries(r[k]).map(([a, b]) => a + ' : ' + (typeof b === 'string' ? b : JSON.stringify(b))).join(' ; ')));
    const etat = [`fiche ${esc(p.fichier)}${p.secteur ? ', secteur ' + esc(p.secteur) : ''}`, f.analyse && f.analyse.statut === 'verifie' ? 'vérifiée' : 'brouillon',
      p.aJour === false ? '<span style="color:#8A1C1C">PLU modifié depuis la fiche</span>' : p.aJour ? 'PLU à jour' : '',
      p.correspondance === 'approchee' ? '<span style="color:#8A1C1C">secteur rattaché par son nom</span>' : '',
      p.horsCommune ? `<span style="color:#8A1C1C">${esc(p.raison)}</span>` : ''].filter(Boolean).join(' · ');
    const vig = Array.isArray(f.vigilance) ? f.vigilance : [];
    return `${etat}${r.habitation_neuve === undefined && !L.length ? '<br><small class="note">Règles chiffrées pas encore extraites : voir le détail.</small>' : `<ul style="margin:4px 0;padding-left:18px">${L.join('')}</ul>`}`
      + (vig.length ? `<details><summary>Vigilance (${vig.length})</summary><ul style="margin:4px 0;padding-left:18px">${vig.map(v => `<li>${esc(typeof v === 'string' ? v : JSON.stringify(v))}</li>`).join('')}</ul></details>` : '')
      + `<details><summary>Fiche complète</summary><pre style="white-space:pre-wrap;font-size:12px;max-height:420px;overflow:auto">${esc(JSON.stringify(f, null, 1))}</pre></details>`
      + (p.reglement ? `<a href="${esc(p.reglement)}" target="_blank" rel="noopener">Texte du règlement</a> · ` : '') + '<small class="note" style="display:inline">Fiche rédigée par Claude : vérifier dans le règlement avant de s\'y fier.</small>';
  }
  function chargerTerrain() {
    if (!d.lieu || terr.ref === d.ref) return;
    const ref = d.ref; terr = {ref, v: null, plu: undefined};
    const maj = () => { const z = el.querySelector('[data-tq]'); if (z) z.innerHTML = ficheTerrain(); const c = el.querySelector('[data-ctl]'); if (c) c.innerHTML = blocControles(); const k = el.querySelector('[data-ct]'); if (k) k.innerHTML = cartouche(); };
    fetch(`/api/terrain?lon=${d.lieu.lon}&lat=${d.lieu.lat}`).then(r => r.json()).catch(() => ({erreur: 'Service terrain indisponible.'}))
      .then(v => { if (terr.ref !== ref) return; terr.v = v; maj(); });
    // Fiche PLU de la zone (src/plu), avec le secteur et les règles retenues : réservée à l'équipe.
    fetch(`/api/admin/plu?lon=${d.lieu.lon}&lat=${d.lieu.lat}`).then(r => r.ok ? r.json() : null).catch(() => null)
      .then(v => { if (terr.ref !== ref) return; terr.plu = v ? v.plu : null; maj(); });
  }

  // Contrôles de cohérence entre le simulateur, le plan du client et ses textes : à lire avant de lancer les plans.
  const KIND = {dp: 'déclaration préalable', pc: 'permis de construire', pd: 'permis de démolir', svc: 'service', none: 'aucune démarche'};
  const nb = x => (Math.round(x * 10) / 10).toLocaleString('fr-FR');
  function controlesN() { const t = terr.ref === d.ref && terr.v && !terr.v.erreur ? terr.v : null; return window.BPControles(d, t, t ? terr.plu : undefined); }
  function controles() { return controlesN().map(x => x.texte); }
  // Analyse faite par Claude depuis l'app : l'équipe la relit, corrige le message si besoin et applique en un clic.
  const NV = {bloquant: 'Bloquant', attention: 'À voir', ok: 'Conforme'};
  const Maj = t => t ? t[0].toUpperCase() + t.slice(1) : '';
  function blocAnalyse() {
    const a = d.analyse;
    if (!a) return d.aFaire ? `<section class="ana ana-vide"><h2 class="ana-v">Ce dossier attend Claude.</h2><p class="ana-r">Dans l'app Claude, projet Bon Permis, écrivez « nouveau dossier ». L'analyse s'affichera ici, avec le message à envoyer au client.</p></section>` : '';
    const n = a.demandes.length + a.refaire.length, chg = a.dossier && (a.dossier.kind !== d.kind || (a.dossier.total && a.dossier.total !== d.total));
    const G = k => a.points.filter(p => p.niveau === k), nbB = G('bloquant').length;
    const verdict = `${Maj(KIND[(a.dossier && a.dossier.kind) || d.kind] || 'Dossier')}. ${nbB ? `${nbB} point${nbB > 1 ? 's' : ''} bloquant${nbB > 1 ? 's' : ''} avant de dessiner.` : 'Rien ne bloque.'}`;
    const groupe = k => G(k).length ? `<div class="grp grp-${k}"><h4>${NV[k]} <span>${G(k).length}</span></h4>${G(k).map(p => `<div class="pt"><p>${esc(p.texte)}</p>${p.source ? `<small>${esc(p.source)}</small>` : ''}</div>`).join('')}</div>` : '';
    return `<section class="ana${a.appliquee ? ' ana-faite' : ''}">
      <header class="ana-h"><p class="ana-qui">Analyse de ${esc(a.par)}, ${court(a.date)}${a.appliquee ? `. Envoyée au client le ${court(a.appliquee)}` : ''}</p>
        ${d.aFaire ? `<p class="ana-alerte">${esc(d.aFaire)}. Dans l'app Claude, écrivez « nouveau dossier ».</p>` : ''}
        <h2 class="ana-v">${esc(verdict)}</h2>
        ${a.resume ? `<p class="ana-r">${esc(a.resume)}</p>` : ''}</header>
      <div class="${a.appliquee ? '' : 'ana-g'}"><div class="pts">${groupe('bloquant')}${groupe('attention')}${groupe('ok')}</div>
      ${a.appliquee ? '' : `<form id="fana" class="lettre"><h3>${n ? 'À envoyer au client' : 'À valider'}</h3>
        ${chg ? `<label class="coche"><input type="checkbox" name="commande" checked><span>Passer la commande en <b>${esc(KIND[a.dossier.kind])}</b>${a.dossier.total ? ' à <b>' + euro(a.dossier.total) + '</b>' : ''}${a.dossier.motif ? '. ' + esc(a.dossier.motif) : ''}</span></label>` : ''}
        ${n ? `<ul class="dem">${[...a.demandes.map(q => `<li>${esc(q.nom)}<small>${q.type === 'fichier' ? 'fichier' : 'réponse écrite'}</small></li>`), ...a.refaire.map(r => `<li>${esc((d.pieces.find(p => p.id === r.piece) || {}).nom || r.piece)}<small>à refaire</small></li>`)].join('')}</ul>` : ''}
        <label class="field" style="margin:0"><span>Message, modifiable</span><textarea name="message" rows="${Math.min(22, Math.max(5, Math.ceil((a.message || '').length / 38)))}">${esc(a.message)}</textarea></label>
        <button class="btn blue-btn" type="submit">${n ? 'Envoyer au client' : 'Valider l\'analyse'}</button>
        <small class="note" style="margin:0">${n ? `Un seul e-mail part à ${esc(d.email)}.${d.statut === 'preparation' ? ' Le dossier repasse en attente et le délai est suspendu.' : ''}` : 'Rien n\'est envoyé au client.'}</small></form>`}</div></section>`;
  }
  // Cartouche du dossier, comme en bas d'une planche : qui, quoi, où, quel dossier, combien, pour quand.
  function cartouche() {
    const t = terr.ref === d.ref && terr.v && !terr.v.erreur ? terr.v : null;
    const C = (k, v, s) => `<div class="ct-c"><span>${k}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
    return `<div class="ct-ref"><span>${esc(d.ref)}</span><b>${esc(d.client || d.email)}</b><i class="pill st-${STC[d.statut]}">${ST[d.statut]}</i></div>
      ${C('Projet', esc(d.nom), d.regul === 'true' ? 'Régularisation' : '')}
      ${C('Terrain', esc(d.adresse), t && t.parcelle ? `Parcelle ${esc(t.parcelle.section)} ${esc(String(t.parcelle.numero).replace(/^0+/, ''))}, ${t.parcelle.contenance || t.parcelle.surfaceCalculee} m²${t.zone ? ', zone ' + esc(t.zone.libelle) : ''}` : '')}
      ${C('Dossier', esc(Maj(KIND[d.kind] || d.kind || '-')), `${d.delai === 1 ? '24 h' : d.delai === 2 ? '48 h' : d.delai + ' jours'} ouvrés`)}
      ${C('Prix', euro(d.total), d.paiements.solde ? 'Soldé' : !d.paiements.acompte ? 'Rien payé pour l\'instant' : d.solde > 0 ? `Reste ${euro(d.solde)} à l'aperçu` : 'Offert' + (d.promo ? ' (code ' + esc(d.promo) + ')' : ''))}
      ${C('Échéance', ['apercu', 'corrections', 'livre'].includes(d.statut) ? (d.statut === 'livre' ? 'Livré' : 'Aperçu envoyé') : d.echeance ? jour(d.echeance) : 'Pas lancée', d.echeance ? '' : d.statut === 'elements' ? 'En attente du client' : d.statut === 'brouillon' ? 'Dossier non payé' : '')}`;
  }
  function blocControles() {
    const c = controlesN(); if (!c.length || d.analyse) return '';
    const g = k => c.filter(x => x.niveau === k).length ? `<div class="grp grp-${k}">${c.filter(x => x.niveau === k).map(x => `<div class="pt"><p>${esc(x.texte)}</p></div>`).join('')}</div>` : '';
    return `<section class="ana-auto"><h3>Contrôles automatiques <span class="cpt">${c.length}</span></h3><div class="pts">${g('bloquant')}${g('attention')}</div></section>`;
  }

  function dessinerDossier() {
    const textes = d.pieces.filter(p => p.type === 'texte');
    const lancer = ['elements', 'verification'].includes(d.statut), envoyer = d.livrables.length && !['livre'].includes(d.statut);
    el.innerHTML = cadre(`<div class="rang ecart"><a href="#" style="font-size:13px">‹ Tous les dossiers</a>
        <div class="rang"><a class="btn petit ghost" href="/api/admin/dossier.zip?ref=${R()}">Tout télécharger (zip)</a>
        ${d.relances ? `<button class="btn petit ghost" type="button" data-relancer>Relancer le client${d.relances.envoyees ? ' (' + d.relances.envoyees + ' déjà)' : ''}</button>` : ''}
        <button class="btn petit ghost" type="button" data-archiver>${d.archive ? 'Sortir des archives' : 'Archiver'}</button>
        ${lancer ? '<button class="btn petit blue-btn" type="button" data-lancer>Pièces complètes, lancer les plans</button>' : ''}
        ${envoyer ? `<button class="btn petit blue-btn" type="button" data-apercu>${d.statut === 'apercu' ? 'Renvoyer l\'aperçu' : 'Envoyer l\'aperçu au client'}</button>` : ''}</div></div>
      <div class="ct" data-ct>${cartouche()}</div>
      <nav class="bo-som" aria-label="Dans ce dossier">${[['z-ana', 'Analyse'], ['z-vis', 'Réponses'], ['z-rep', 'Fichiers'], ['z-cmd', 'Commande'], ['z-ter', 'Terrain'], ['z-liv', 'À livrer'], ['z-msg', 'Messages'], ['z-his', 'Historique']].map(([z, t]) => `<button type="button" data-aller="${z}">${t}</button>`).join('')}</nav>
      ${!d.outils.images || !d.outils.pdf ? `<p class="form-err" style="margin-top:10px">Outils d'images absents sur le serveur : ${!d.outils.pdf ? 'pas d\'aperçu des PDF livrés' : ''}${!d.outils.images ? ' pas de conversion des photos HEIC ni de filigrane' : ''}.</p>` : ''}
      <div class="bo-g">
        <div class="z-ana">${blocAnalyse()}<div data-ctl>${blocControles()}</div></div>
        <div class="z-vis pile">${visionneuse()}
          <section class="carte"><h3>Réponses du client <span class="cpt">${textes.filter(p => p.texte).length} sur ${textes.length}</span></h3><div class="rep-g">
            ${textes.map(p => `<div class="rep"><small class="note">${esc(p.nom)} <span class="pill st-${p.etat}">${EP[p.etat]}</span></small><p>${esc(p.texte) || '<span class="note">(vide)</span>'}</p>
            ${p.texte ? `<span class="rang" style="gap:12px"><button class="lien" type="button" data-tv="${p.id}">Valider</button><button class="lien" type="button" data-tr="${p.id}" style="color:#8A1C1C">À refaire</button></span>` : ''}</div>`).join('')}</div></section>
        </div>
        <div class="z-rep pile">
          <section class="carte"><h3>Photos et fichiers <span class="cpt">${d.pieces.filter(p => p.type !== 'texte' && !p.facultatif && p.etat !== 'manquant').length} sur ${d.pieces.filter(p => p.type !== 'texte' && !p.facultatif).length}</span></h3>
            ${d.pieces.filter(p => p.type !== 'texte').map(p => { const n = d.fichiers.filter(f => f.piece === p.id).length; const cur = sel && sel.k === 'f' && (d.fichiers.find(f => f.id === sel.id) || {}).piece === p.id;
              return `<div class="pl${cur ? ' sel' : ''}"><button class="nm" type="button" data-pp="${p.id}">${esc(p.nom)}${n ? ` · ${n}` : ''}${p.facultatif ? ' <small class="note" style="display:inline">(facult.)</small>' : ''}</button><span class="pill st-${p.etat}">${p.plusTard ? 'On en reparle' : EP[p.etat]}</span></div>`; }).join('')}
            <details style="margin-top:10px"><summary class="lien" style="display:inline">+ Demander une pièce</summary>
              <form id="fpiece" class="pile" style="margin-top:8px"><label class="field" style="margin:0"><span>Nom</span><input name="nom" placeholder="Ex. : Accord de la copropriété"></label>
              <label class="field" style="margin:0"><span>Explication pour le client</span><input name="aide"></label>
              <label class="field" style="margin:0"><span>Réponse attendue</span><select name="type"><option value="texte">Texte (mesures, réponse écrite)</option><option value="fichier">Fichier (photo, PDF)</option></select></label>
              <label style="font-size:13px"><input type="checkbox" name="prevenir" checked> E-mail au client maintenant</label>
              <small class="note">Plusieurs demandes ? Décochez, puis écrivez un seul message au client.</small>
              <button class="btn petit" type="submit">Demander</button></form></details>
            <label class="ajout" style="width:100%;box-sizing:border-box">Ajouter un fichier reçu par e-mail<input type="file" multiple id="upeq" accept="image/*,application/pdf"></label><div id="progeq"></div></section>
          ${d.pieces.filter(p => p.type === 'plan').map(p => `<section class="carte"><h3>${esc(p.nom)} <span class="pill st-${p.etat}" style="text-transform:none;letter-spacing:0">${EP[p.etat]}</span></h3>${p.plan ? `<div class="plan-mini" data-plan-ap="${p.id}"></div><p style="margin:8px 0 0;font-size:13px;white-space:pre-wrap">${esc(p.texte)}</p><div class="rang" style="margin-top:8px"><button class="lien" type="button" data-tv="${p.id}">Valider</button><button class="lien" type="button" data-tr="${p.id}" style="color:#8A1C1C">À refaire</button></div>` : `<p class="note" style="margin:0">${p.plusTard ? 'Le client demande qu\'on le place pour lui : l\'appeler, puis le placer ici.' : 'Pas encore placé par le client.'}</p>`}<div class="rang" style="margin-top:8px"><button class="btn ghost" type="button" data-plan-eq="${p.id}">${p.plan ? 'Modifier le plan' : 'Placer le projet pour le client'}</button></div></section>`).join('')}
        </div>
        <div class="z-cmd pile">
          <section class="carte"><h3>Commande</h3><dl class="dl">
            <dt>Projet</dt><dd>${esc(d.nom)}</dd><dt>Client</dt><dd>${esc(d.client)}<br><a href="mailto:${esc(d.email)}">${esc(d.email)}</a>${d.tel ? `<br><a href="tel:${esc(d.tel.replace(/[^\d+]/g, ''))}">${esc(d.tel)}</a>` : ''}</dd>${d.origine && (d.origine.source || d.origine.campagne) ? `<dt>Venu par</dt><dd>${esc(d.origine.source || 'Inconnu')}${d.origine.campagne ? ', campagne « ' + esc(d.origine.campagne) + ' »' : ''}${d.origine.entree ? '<br><span class="note">Arrivé sur ' + esc(d.origine.entree) + '</span>' : ''}</dd>` : ''}
            <dt>Options</dt><dd>${esc((d.options || '').replace('plus1', '1 PROJET EN PLUS (demander lequel)').replace('plus2', '2 PROJETS EN PLUS (demander lesquels)').replace(/,/g, ', '))}</dd>
            ${d.depot ? (() => { const m = d.pieces.find(x => x.id === 'cerfa-mandat'), f = d.depot.fait; return `<dt>Dépôt</dt><dd><b style="color:${f ? '#3E5A38' : '#B3261E'}">${f ? 'Déposé le ' + jour(f.date) + ', numéro ' + esc(f.numero) : 'À faire par nous'}</b><br><small class="note">Accord du client : ${m && m.texte ? '« ' + esc(m.texte) + ' »' : f ? 'non enregistré' : 'pas encore donné, ne pas déposer'}</small>${f ? '' : '<br><button class="btn petit ghost" type="button" data-depot style="margin-top:6px">Dossier déposé, prévenir le client</button>'}</dd>`; })() : ''}
            <dt>Dossier</dt><dd>${esc(KIND[d.kind] || d.kind || '-')}</dd>
            <dt>Prix</dt><dd>${euro(d.total)}${d.promo ? `<br><small class="note">code promo ${esc(d.promo)}</small>` : ''}</dd><dt>Acompte</dt><dd style="color:#3E5A38">${d.paiements.acompte ? (d.paiements.acompte.offre ? 'Aucun : offre de lancement, paiement après l\'aperçu' : euro(d.paiements.acompte.montant) + ' le ' + jour(d.paiements.acompte.date)) : '-'}</dd>
            <dt>Solde</dt><dd>${d.paiements.solde ? `<span style="color:#3E5A38">payé le ${jour(d.paiements.solde.date)}</span>` : euro(d.solde) + ' à l\'aperçu'}</dd>
            <dt>Échéance</dt><dd>${d.echeance ? jour(d.echeance) : `${d.delai === 1 ? '24 h' : d.delai === 2 ? '48 h' : d.delai + ' jours'} ouvrés après validation`}</dd></dl>
            ${d.paiements.solde ? '' : `<details style="margin-top:8px"><summary class="lien" style="display:inline">Changer le type de dossier ou le prix</summary>
              <form id="fcmd" class="pile" style="margin-top:8px">
              <div class="rang"><label class="field" style="margin:0;flex:1"><span>Dossier</span><select name="kind">${Object.entries(KIND).filter(([k]) => k !== 'none').map(([k, v]) => `<option value="${k}"${k === d.kind ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
              <label class="field" style="margin:0;width:110px"><span>Prix total (€)</span><input name="total" inputmode="decimal" value="${d.total}"></label></div>
              <label class="field" style="margin:0"><span>Raison, lue par le client</span><input name="motif" placeholder="Ex. : l'abri fait 24 m², au-delà de 20 m² la loi impose un permis"></label>
              <label style="font-size:13px"><input type="checkbox" name="prevenir" checked> Prévenir le client (message et e-mail)</label>
              <button class="btn petit" type="submit">Enregistrer</button></form></details>`}
            ${d.liensStripe.map(pi => `<a class="note" style="display:block" href="https://dashboard.stripe.com/payments/${esc(pi)}" target="_blank" rel="noopener">Paiement Stripe ${esc(pi.slice(-6))}</a>`).join('')}</section>
          <section class="carte"><h3>Réponses au simulateur</h3>${(d.reponsesLisibles || []).map(([k, v]) => `<p style="margin:0 0 8px;font-size:13px"><span class="note" style="display:block;margin:0">${esc(k)}</span><b style="font-weight:500">${esc(v)}</b></p>`).join('') || '<p class="note">-</p>'}${d.regul === 'true' ? '<p class="note">Travaux déjà réalisés (régularisation)</p>' : ''}</section>
        </div>
        <div class="z-ter pile">
          <section class="carte"><h3>Terrain</h3><p style="margin:0 0 8px;font-size:14px">${esc(d.adresse)}</p>
            <p class="rang" style="font-size:13px;gap:12px"><a href="https://www.geoportail.gouv.fr/carte?q=${encodeURIComponent(d.adresse)}" target="_blank" rel="noopener">Géoportail</a><a href="https://cadastre.data.gouv.fr/" target="_blank" rel="noopener">Cadastre</a><a href="https://www.geoportail-urbanisme.gouv.fr/map/" target="_blank" rel="noopener">PLU</a></p><div data-tq>${ficheTerrain()}</div></section>
        </div>
        <div class="z-liv pile">
          <section class="carte"><h3>Pièces à livrer <span class="cpt">${d.livrables.length}</span></h3>
            ${d.livrables.map(l => `<div class="pl"><button class="nm" type="button" data-s="l:${l.id}"><b>${esc(l.code)}</b> ${esc(l.nom)}</button><small class="note">${l.pages ? l.pages + ' p.' : 'sans aperçu'}</small></div>`).join('') || '<p class="note" style="margin:0">Aucun PDF déposé.</p>'}
            ${d.statut !== 'livre' && d.autoPossible ? `<button class="btn petit blue-btn" type="button" id="bauto" style="margin-top:10px;width:100%">${d.auto ? 'Refabriquer les plans' : 'Fabriquer les plans automatiquement'}</button><p class="note" id="bauto-msg" style="margin:6px 0 0"></p>` : ''}
            ${d.auto && d.auto.aVerifier && d.auto.aVerifier.length ? `<div class="note" style="margin:10px 0 0;padding:10px 12px;background:#FFF7E6;border-radius:8px"><b>À vérifier à la relecture</b><ul style="margin:6px 0 0;padding-left:18px">${d.auto.aVerifier.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
            ${d.statut !== 'livre' && window.BPCerfa ? '<button class="btn petit ghost" type="button" id="bcerfa" style="margin-top:10px;width:100%">Pré-remplir le formulaire Cerfa</button>' : ''}
            ${d.statut !== 'livre' ? `<form id="flivr" class="pile" style="margin-top:10px">
              <div class="rang"><label class="field" style="margin:0;flex:1;min-width:110px"><span>Pièce</span><select name="code">${CODES.map(c => `<option>${c}</option>`).join('')}</select></label>
              <label class="field" style="margin:0;flex:2"><span>Intitulé</span><input name="nom" value="${esc(NOMS.CERFA)}"></label></div>
              <label class="ajout" style="margin:0">Choisir le PDF et déposer<input type="file" name="pdf" accept="application/pdf"></label><div id="proglivr"></div></form>
              <p class="note">Le client voit un aperçu en image avec filigrane. Il télécharge les PDF après le solde.</p>` : '<p class="note">Dossier livré : le client télécharge les PDF.</p>'}</section>
        </div>
        <div class="z-msg pile">
          <section class="carte"><h3>Messages</h3>
            <div class="fil">${d.messages.map(m => `<div class="msg ${m.de === 'client' ? 'equipe' : 'client'}${m.type === 'correction' ? ' correction' : ''}"><small>${m.de === 'client' ? 'Client' : 'Équipe'} · ${court(m.date)}${m.type === 'correction' ? ' · correction' : ''}</small>${esc(m.texte)}</div>`).join('') || '<p class="note" style="margin:0">Aucun message.</p>'}</div>
            <form id="fmsg"><label class="field" style="margin:0"><span class="sr-only">Message au client</span><textarea name="t" rows="3" aria-label="Message au client" placeholder="Message au client (envoyé aussi par e-mail)"></textarea></label>
            <div class="rang fin" style="margin-top:8px"><button class="btn petit" type="submit">Envoyer</button></div></form></section>
        </div>
        <div class="z-his pile">
          <section class="carte"><h3>Historique</h3><ol class="histo">${d.historique.map(h => `<li><b>${court(h.date)}</b> · ${esc(h.texte)}</li>`).join('')}</ol></section>
        </div></div>`, 'dossier');
    brancherCadre(); brancher(); chargerTerrain();
    // L'équipe place le projet à la place du client, avec le même outil que lui.
    el.querySelectorAll('[data-plan-eq]').forEach(b => b.addEventListener('click', () => {
      const p = d.pieces.find(x => x.id === b.dataset.planEq); if (!p || !window.BPPlan || !window.BPPlan.ouvrir) return alert('Outil de plan indisponible sur cette page.');
      window.BPPlan.ouvrir({mode: p.mode, projet: d.projet, lieu: d.lieu, adresse: d.adresse, plan: p.plan, titre: d.nom,
        enregistrer: async (plan, resume) => { const r = await api('POST', '/plan?ref=' + R(), {plan, resume}); if (r.ok) maj(r.j); else alert((r.j && r.j.erreur) || 'Plan non enregistré.'); return r.ok; }});
    }));
    if (window.BPPlan) el.querySelectorAll('[data-plan-ap]').forEach(c => { const p = d.pieces.find(x => x.id === c.dataset.planAp); if (p && p.plan) window.BPPlan.apercu(c, p.plan, d.projet); });
  }

  function brancher() {
    const $ = s => el.querySelector(s);
    const items = [...d.fichiers.map(f => ({k: 'f', id: f.id})), ...d.livrables.map(l => ({k: 'l', id: l.id}))];
    el.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { const [k, id] = b.dataset.s.split(':'); sel = {k, id, n: 1}; zoom = 1; rot = 0; dessinerDossier(); }));
    // Fabrication automatique des planches à partir des réponses du client (abri, annexe) : une à deux minutes sur le serveur.
    const bauto = el.querySelector('#bauto');
    if (bauto) bauto.addEventListener('click', async () => {
      const msg = el.querySelector('#bauto-msg'); bauto.disabled = true; msg.textContent = 'Fabrication en cours, une à deux minutes…';
      const r = await api('POST', '/auto?ref=' + encodeURIComponent(d.ref));
      if (r.ok) { d = Object.assign(d, r.j); const l = d.livrables.find(x => x.pages); if (l) sel = {k: 'l', id: l.id, n: 1}; dessinerDossier(); return; }
      bauto.disabled = false;
      msg.innerHTML = '<b>' + esc(r.j.erreur || 'La fabrication a échoué.') + '</b>' + ((r.j.manques || []).length ? '<ul style="margin:6px 0 0;padding-left:18px">' + r.j.manques.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + (r.j.detail ? '<br><small>' + esc(String(r.j.detail).slice(-300)) + '</small>' : '');
    });
    el.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => {
      const i = items.findIndex(x => x.k === sel.k && x.id === sel.id); const n = items[(i + +b.dataset.nav + items.length) % items.length]; sel = {...n, n: 1}; zoom = 1; rot = 0; dessinerDossier();
    }));
    el.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => { zoom = Math.min(4, Math.max(.5, zoom + (+b.dataset.z) * .25)); const im = $('.vis-c img'); if (im) im.style.transform = `scale(${zoom}) rotate(${rot}deg)`; }));
    const rb = $('[data-rot]'); if (rb) rb.addEventListener('click', () => { rot = (rot + 90) % 360; const im = $('.vis-c img'); if (im) im.style.transform = `scale(${zoom}) rotate(${rot}deg)`; });
    el.querySelectorAll('[data-pg]').forEach(b => b.addEventListener('click', () => { const l = d.livrables.find(x => x.id === sel.id); sel.n = Math.min(l.pages, Math.max(1, (sel.n || 1) + +b.dataset.pg)); dessinerDossier(); }));
    el.querySelectorAll('[data-pp]').forEach(b => b.addEventListener('click', () => { const f = d.fichiers.find(x => x.piece === b.dataset.pp); if (f) { sel = {k: 'f', id: f.id}; dessinerDossier(); } }));
    const cl = $('#classer'); if (cl) cl.addEventListener('change', async () => { const r = await api('POST', '/classer?ref=' + R(), {fichier: sel.id, piece: cl.value}); maj(r.j); });
    el.querySelectorAll('[data-pst]').forEach(b => b.addEventListener('click', async () => {
      const f = d.fichiers.find(x => x.id === sel.id), motif = ($('#motif') || {}).value || '';
      const r = await api('POST', '/piece?ref=' + R(), {piece: f.piece, statut: b.dataset.pst, motif});
      if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    }));
    el.querySelectorAll('[data-tv],[data-tr]').forEach(b => b.addEventListener('click', async () => {
      const piece = b.dataset.tv || b.dataset.tr, refaire = !!b.dataset.tr;
      const motif = refaire ? prompt('Ce qu\'il faut compléter (le client le lira) :') : ''; if (refaire && !motif) return;
      const r = await api('POST', '/piece?ref=' + R(), {piece, statut: refaire ? 'a_refaire' : 'valide', motif}); if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    }));
    const dp = $('[data-depot]'); if (dp) dp.addEventListener('click', async () => {
      const m = d.pieces.find(x => x.id === 'cerfa-mandat');
      if (!(m && m.texte) && !confirm('Le client n\'a pas encore donné son accord écrit. Continuer quand même ?')) return;
      const numero = prompt('Numéro d\'enregistrement donné par la mairie (ex. DP 056 241 26 X0042) :', ''); if (!numero) return;
      const guichet = prompt('Adresse du guichet en ligne utilisé (facultatif) :', ''); if (guichet === null) return;
      const r = await api('POST', '/depot?ref=' + R(), {numero, guichet}); if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    });
    el.querySelectorAll('[data-aller]').forEach(b => b.addEventListener('click', () => { const z = el.querySelector('.' + b.dataset.aller); if (z) z.scrollIntoView({behavior: 'smooth', block: 'start'}); }));
    const rl = $('[data-relancer]'); if (rl) rl.addEventListener('click', async () => {
      const r0 = d.relances || {};
      if (!confirm(`Envoyer maintenant un e-mail de relance à ${d.email} ?\n\n${r0.phase === 'paiement' ? 'Motif : dossier créé mais pas validé (acompte non réglé).' : 'Motif : pièces manquantes.'}${r0.dernier ? '\nDernière relance : ' + jour(r0.dernier) + '.' : ''}${r0.stop ? '\nAttention : ce client a demandé à ne plus être relancé.' : ''}`)) return;
      rl.disabled = true; const r = await api('POST', '/relancer?ref=' + R()); rl.disabled = false;
      if (!r.ok) return alert((r.j || {}).erreur || 'Erreur.'); maj(r.j);
    });
    const ar = $('[data-archiver]'); if (ar) ar.addEventListener('click', async () => {
      if (!d.archive && !confirm('Archiver ce dossier ? Il sort de la liste, rien n\'est supprimé, le client garde son accès.')) return;
      const r = await api('POST', '/archiver?ref=' + R(), {archive: !d.archive}); if (!r.ok) return alert((r.j || {}).erreur || 'Erreur.'); maj(r.j);
    });
    const lc = $('[data-lancer]'); if (lc) lc.addEventListener('click', async () => {
      const c = d.analyse ? d.analyse.points.filter(p => p.niveau === 'bloquant').map(p => p.texte) : controles();
      if (!d.analyse && d.aFaire) c.unshift('Dossier pas encore analysé par Claude.');
      if (!confirm((c.length ? `${c.length} point${c.length > 1 ? 's' : ''} à vérifier :\n- ${c.join('\n- ')}\n\n` : '') + 'Valider les pièces reçues et lancer les plans ? Le client est prévenu et l\'échéance démarre.')) return;
      const r = await api('POST', '/lancer?ref=' + R()); if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    });
    const ap = $('[data-apercu]'); if (ap) ap.addEventListener('click', async () => {
      // Garde-fous avant d'envoyer des plans au client : dossier incomplet ou analyse avec points bloquants.
      const al = [];
      if (!d.livrables.some(l => l.code === 'CERFA')) al.push('Aucun formulaire Cerfa parmi les pièces à livrer.');
      const mq = d.pieces.filter(p => !p.facultatif && p.etat === 'manquant');
      if (mq.length) al.push(`${mq.length} élément${mq.length > 1 ? 's' : ''} obligatoire${mq.length > 1 ? 's' : ''} jamais reçu${mq.length > 1 ? 's' : ''} : ${mq.map(p => p.nom).join(', ')}.`);
      const bl = d.analyse ? d.analyse.points.filter(p => p.niveau === 'bloquant') : [];
      if (bl.length && !d.analyse.appliquee) al.push(`L'analyse signale ${bl.length} point${bl.length > 1 ? 's' : ''} bloquant${bl.length > 1 ? 's' : ''} pas encore traité${bl.length > 1 ? 's' : ''}.`);
      if (d.livrables.length < 3) al.push(`Seulement ${d.livrables.length} pièce${d.livrables.length > 1 ? 's' : ''} déposée${d.livrables.length > 1 ? 's' : ''}.`);
      if (al.length && !confirm('Avant d\'envoyer l\'aperçu au client :\n- ' + al.join('\n- ') + '\n\nEnvoyer quand même ?')) return;
      const t = prompt('Message joint pour le client (facultatif) :', ''); if (t === null) return;
      const r = await api('POST', '/apercu?ref=' + R(), {texte: t}); if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    });
    el.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Retirer ce PDF du dossier ?')) return;
      const r = await api('DELETE', `/livrable?ref=${R()}&id=${b.dataset.dl}`); sel = null; maj(r.j);
    }));
    const fp = $('#fpiece'); if (fp) fp.addEventListener('submit', async e => { e.preventDefault(); const r = await api('POST', '/piece?ref=' + R(), {ajouter: true, nom: fp.nom.value, aide: fp.aide.value, type: fp.type.value, prevenir: fp.prevenir.checked}); if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j); });
    const fa = $('#fana'); if (fa) fa.addEventListener('submit', async e => {
      e.preventDefault();
      const r = await api('POST', '/appliquer?ref=' + R(), {message: fa.message.value, commande: fa.commande ? fa.commande.checked : true});
      if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    });
    const fc = $('#fcmd'); if (fc) fc.addEventListener('submit', async e => {
      e.preventDefault();
      const total = parseFloat(String(fc.total.value).replace(',', '.'));
      if (!confirm(`Passer la commande en ${KIND[fc.kind.value]} à ${euro(total)} ?${fc.prevenir.checked ? ' Le client est prévenu.' : ''}`)) return;
      const r = await api('POST', '/commande?ref=' + R(), {kind: fc.kind.value, total, motif: fc.motif.value, prevenir: fc.prevenir.checked});
      if (!r.ok) return alert(r.j.erreur || 'Erreur.'); maj(r.j);
    });
    const fm = $('#fmsg'); fm.addEventListener('submit', async e => { e.preventDefault(); if (!fm.t.value.trim()) return; const r = await api('POST', '/message?ref=' + R(), {texte: fm.t.value}); if (!r.ok) return alert(r.j.erreur || 'Erreur.'); vueDossier(d.ref); });
    const fl = $('#flivr');
    if (fl) {
      fl.code.addEventListener('change', () => { fl.nom.value = NOMS[fl.code.value] || ''; });
      fl.pdf.addEventListener('change', async () => {
        const f = fl.pdf.files[0]; if (!f) return;
        const z = $('#proglivr'); z.innerHTML = `<div class="up"><span>${esc(f.name)} : envoi et préparation de l'aperçu…</span><i><b></b></i></div>`;
        const r = await envoyer(`/api/admin/livrable?ref=${R()}&code=${encodeURIComponent(fl.code.value)}&nom=${encodeURIComponent(fl.nom.value)}`, f, z.querySelector('.up'));
        if (!r.ok) { z.innerHTML = `<div class="up"><em>${esc(r.erreur)}</em></div>`; return; }
        if (r.j.avertissement) alert(r.j.avertissement);
        const nouveau = r.j.livrables[r.j.livrables.length - 1]; d = Object.assign(d, r.j); sel = {k: 'l', id: (r.j.livrables.find(l => !items.some(x => x.id === l.id)) || nouveau).id, n: 1}; dessinerDossier();
      });
    }
    const bc = $('#bcerfa'); if (bc) bc.addEventListener('click', () => window.BPCerfa.ouvrir({dossier: d, terrain: terr.ref === d.ref ? terr.v : null, deposer: async f => {
      const r = await envoyer(`/api/admin/livrable?ref=${R()}&code=CERFA&nom=${encodeURIComponent(NOMS.CERFA)}`, f, null);
      if (!r.ok) return false;
      d = Object.assign(d, r.j); const l = r.j.livrables[r.j.livrables.length - 1]; sel = {k: 'l', id: l.id, n: 1}; dessinerDossier(); return true;
    }}));
    const ue = $('#upeq'); if (ue) ue.addEventListener('change', async () => {
      const z = $('#progeq');
      for (const f of [...ue.files]) { const lg = document.createElement('div'); lg.className = 'up'; lg.innerHTML = `<span>${esc(f.name)}</span><i><b></b></i>`; z.appendChild(lg);
        const r = await envoyer(`/api/admin/fichier?ref=${R()}&piece=autre`, f, lg); if (!r.ok) lg.innerHTML = `<em>${esc(r.erreur)}</em>`; else lg.remove(); }
      vueDossier(d.ref);
    });
  }
  const envoyer = (url, f, ligne) => new Promise(ok => {
    const x = new XMLHttpRequest(); x.open('POST', url);
    x.setRequestHeader('Content-Type', 'application/octet-stream'); x.setRequestHeader('X-Nom-Fichier', encodeURIComponent(f.name));
    x.upload.onprogress = e => { const b = ligne && ligne.querySelector('b'); if (b && e.lengthComputable) b.style.width = Math.round(e.loaded / e.total * 100) + '%'; };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} ok(x.status === 200 ? {ok: true, j} : {erreur: j.erreur || 'Envoi refusé.'}); };
    x.onerror = () => ok({erreur: 'Connexion perdue.'}); x.send(f);
  });

  // ---------- journal des e-mails ----------
  async function vueMails(msg) {
    const r = await api('GET', '/mails');
    if (r.s === 401) return connexion();
    const d = r.j || {}, L = d.mails || [];
    const dt = s => new Date(s).toLocaleString('fr-FR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'});
    el.innerHTML = cadre(`<h1>E-mails envoyés</h1>
      <p class="note">Chaque envoi depuis le site, avec la réponse du serveur d'envoi (${esc((d.smtp || {}).hote || '?')}, expéditeur ${esc((d.smtp || {}).expediteur || '?')}).
      « Remis au serveur » veut dire que le serveur d'envoi a accepté l'e-mail : s'il n'arrive pas, c'est la boîte du destinataire qui l'a écarté (regarder alors la boîte contact@bonpermis.fr pour un e-mail de non-remise).</p>
      <form class="carte rang" id="ft" style="margin:16px 0" novalidate>
        <label class="field" style="margin:0;flex:1;min-width:220px"><span>Envoyer un e-mail de test à</span><input name="a" type="email" required placeholder="adresse@exemple.fr"></label>
        <button class="btn blue-btn petit" type="submit" style="align-self:flex-end">Envoyer le test</button>
      </form>
      ${msg ? `<p class="${msg.ok ? 'ok-msg' : 'form-err'}">${esc(msg.t)}</p>` : ''}
      <div class="tbl"><table><thead><tr><th>Date</th><th>Destinataire</th><th>Sujet</th><th>Résultat</th><th>Réponse du serveur</th></tr></thead><tbody>
      ${L.length ? L.map(m => `<tr><td><small>${dt(m.date)}</small></td><td>${esc(m.a)}</td><td>${esc(m.sujet).replace(/BP-[A-Z0-9]{6}/, r => `<a href="#${r}">${r}</a>`)}</td>
        <td><span class="pill ${m.ok ? 'st-valide' : 'st-a_refaire'}">${m.ok ? 'Remis au serveur' : 'Échec : ' + esc(m.etape)}</span></td>
        <td><small style="word-break:break-word">${esc(m.reponse)}</small></td></tr>`).join('') : '<tr><td colspan="5">Aucun envoi enregistré depuis la mise en place du journal.</td></tr>'}
      </tbody></table></div>`, 'mails');
    brancherCadre();
    const ft = el.querySelector('#ft');
    ft.addEventListener('submit', async e => {
      e.preventDefault(); const b = ft.querySelector('button'); b.disabled = true; b.textContent = 'Envoi…';
      const t = await api('POST', '/mail-test', {a: ft.a.value.trim()});
      const m = t.j || {};
      vueMails(t.ok ? {ok: m.ok, t: m.ok ? `Accepté par le serveur d'envoi : ${(m.dernier || {}).reponse || ''}. Vérifiez la réception.` : `Refusé (${(m.dernier || {}).etape || '?'}) : ${(m.dernier || {}).reponse || ''}`} : {ok: false, t: m.erreur || 'Erreur.'});
    });
  }

  // ---------- relances ----------
  async function vueRelances(msg) {
    const r = await api('GET', '/reglages');
    if (r.s === 401) return connexion();
    const g = r.j || {}, T = g.textes || [];
    el.innerHTML = cadre(`<h1>Relances</h1>
      <p class="note">Pour les dossiers pas finalisés : créés mais pas validés (acompte non réglé), ou validés mais avec des pièces manquantes. Envois du lundi au vendredi, entre 9 h et 19 h. Jamais pour un dossier archivé, ni pour un client qui a cliqué « ne plus me relancer », ni pour un dossier resté plus de 15 jours sans suite. Le bouton « Relancer le client » d'une fiche envoie la relance suivante tout de suite, que l'automatique soit activé ou non.</p>
      <div class="carte" style="margin:16px 0"><div class="rang ecart"><span>Relances automatiques : <b style="font-weight:500;color:${g.relancesAuto ? '#3E5A38' : '#8A1C1C'}">${g.relancesAuto ? 'activées' : 'désactivées'}</b></span>
        <button class="btn petit ${g.relancesAuto ? 'ghost' : 'blue-btn'}" type="button" data-auto="${g.relancesAuto ? '0' : '1'}">${g.relancesAuto ? 'Désactiver' : 'Activer'}</button></div></div>
      ${msg ? `<p class="${msg.ok ? 'ok-msg' : 'form-err'}">${esc(msg.t)}</p>` : ''}
      <h2 style="font-size:17px;margin:22px 0 8px">Les e-mails envoyés</h2>
      ${T.map(t => `<details class="carte" style="margin:0 0 10px"><summary style="cursor:pointer"><b style="font-weight:500">${esc(t.quand)}</b> · ${esc(t.sujet)}</summary><pre style="white-space:pre-wrap;font:inherit;font-size:14px;margin:12px 0 0">${esc(t.corps)}</pre></details>`).join('')}`, 'relances');
    brancherCadre();
    const b = el.querySelector('[data-auto]');
    if (b) b.addEventListener('click', async () => {
      const on = b.dataset.auto === '1';
      if (on && !confirm('Activer les relances automatiques ? Les dossiers concernés recevront leur premier e-mail dès la prochaine passe (dans les 30 minutes, aux heures ouvrées). Archivez d\'abord les dossiers de test.')) return;
      const t = await api('POST', '/reglages', {relancesAuto: on});
      vueRelances(t.ok ? {ok: true, t: on ? 'Relances automatiques activées.' : 'Relances automatiques désactivées.'} : {ok: false, t: (t.j || {}).erreur || 'Erreur.'});
    });
  }

  // ---------- tableau de bord ----------
  let bordJours = 30;
  const nbf = n => Number(n || 0).toLocaleString('fr-FR');
  async function vueBord() {
    const r = await api('GET', '/bord?jours=' + bordJours);
    if (r.s === 401) return connexion();
    if (!r.ok) { el.innerHTML = cadre('<h1>Tableau de bord</h1><p class="form-err">Le service ne répond pas.</p>', 'bord'); brancherCadre(); return; }
    const b = r.j, P = b.periode, A = b.avant, F = b.aFaire;
    // Évolution par rapport à la période précédente de même durée.
    const evo = (x, y) => { if (!y) return x ? '<em class="vis-up">nouveau</em>' : ''; const d = Math.round((x - y) / y * 100); return d ? `<em class="${d > 0 ? 'vis-up' : 'vis-down'}">${d > 0 ? '+' : ''}${d} %</em>` : '<em>stable</em>'; };
    const max = Math.max(1, ...b.serie.map(x => x.encaisse));
    const jc = j => new Date(j + 'T12:00:00').toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
    const barres = b.serie.map(x => `<div class="vis-b" title="${jc(x.jour)} : ${euro(x.encaisse)} encaissés${x.commandes ? ', ' + x.commandes + ' nouvelle' + (x.commandes > 1 ? 's' : '') + ' commande' + (x.commandes > 1 ? 's' : '') : ''}"><i style="height:${Math.round(x.encaisse / max * 100)}%"></i></div>`).join('');
    const faire = [[F.messages, 'message', 'messages', 'de client sans réponse', '#'], [F.verifier, 'dossier', 'dossiers', 'à vérifier', '#'], [F.retard, 'dossier', 'dossiers', 'en retard', '#'], [F.corrections, 'correction', 'corrections', 'demandées', '#'],
      [F.rappels, 'prospect', 'prospects', 'à appeler aujourd\'hui', '#suivi'], [F.mailsEchec, 'e-mail', 'e-mails', 'en échec', '#mails'], [F.apercu, 'dossier prêt', 'dossiers prêts', 'en attente du solde', '#'], [F.pieces, 'dossier', 'dossiers', 'en attente de pièces du client', '#']].filter(x => x[0]);
    const tab = (titre, L, vide, col) => `<div class="carte"><h2 class="vis-h">${titre}</h2>${L.length ? `<table class="vis-t"><tbody>${L.map(col).join('')}</tbody></table>` : `<p class="note" style="margin:0">${vide}</p>`}</div>`;
    el.innerHTML = cadre(`<div class="rang ecart"><h1>Tableau de bord</h1><div class="rang">${[7, 30, 90, 365].map(n => `<button class="btn petit ${n === bordJours ? 'blue-btn' : 'ghost'}" type="button" data-bj="${n}">${n === 365 ? '1 an' : n + ' jours'}</button>`).join('')}</div></div>
      <p class="note" style="margin:8px 0 16px">Les ${b.jours} derniers jours, comparés aux ${b.jours} jours d'avant. Montants TTC réellement encaissés (acomptes, soldes, plans à l'unité), dossiers offerts exclus.</p>
      <div class="vis-k">
        <div class="carte"><span>Encaissé</span><b>${euro(P.encaisse)}</b><small>${evo(P.encaisse, A.encaisse)} ${A.encaisse ? 'contre ' + euro(A.encaisse) : ''}</small></div>
        <div class="carte"><span>Nouvelles commandes</span><b>${nbf(P.commandes)}</b><small>${evo(P.commandes, A.commandes)} dossiers payés (acompte, ou paiement après aperçu)</small></div>
        <div class="carte"><span>Panier moyen</span><b>${P.commandes ? euro(P.panier) : '-'}</b><small>${evo(P.panier, A.panier)} prix total du dossier</small></div>
        <div class="carte"><span>Taux de conversion</span><b>${P.conversion == null ? '-' : String(P.conversion).replace('.', ',') + ' %'}</b><small>${nbf(P.visiteurs)} visiteur${P.visiteurs > 1 ? 's' : ''} <a class="lien" href="#visites">détail</a></small></div>
        <div class="carte"><span>Soldes à venir</span><b>${euro(b.aEncaisser.montant)}</b><small>${b.aEncaisser.n} dossier${b.aEncaisser.n > 1 ? 's' : ''} en cours (acompte payé, ou pièces complètes en offre de lancement)</small></div>
        <div class="carte"><span>Paniers abandonnés</span><b>${euro(b.abandons.montant)}</b><small>${b.abandons.n} dossier${b.abandons.n > 1 ? 's' : ''} créé${b.abandons.n > 1 ? 's' : ''}, pas payé${b.abandons.n > 1 ? 's' : ''}</small></div>
      </div>
      <div class="vis-2" style="grid-template-columns:2fr 1fr">
        <div class="carte"><h2 class="vis-h">Encaissé par jour</h2><div class="vis-g">${barres}</div>
          <div class="rang ecart note" style="margin-top:6px"><span>${jc(b.serie[0].jour)}</span><span>Passez la souris sur une barre pour le détail.</span><span>${jc(b.serie[b.serie.length - 1].jour)}</span></div></div>
        <div class="carte"><h2 class="vis-h">À faire</h2>${faire.length ? `<ul class="bord-f">${faire.map(x => `<li><a href="${x[4]}"><b>${x[0]}</b> ${x[0] > 1 ? x[2] : x[1]} ${x[3]}</a></li>`).join('')}</ul>` : '<p class="note" style="margin:0">Rien en attente.</p>'}</div>
      </div>
      <div class="vis-2">
        ${tab('Derniers encaissements', b.derniers, 'Aucun encaissement pour l\'instant.', x => `<tr><td>${/^BP-/.test(x.ref) ? `<a class="lien" href="#${esc(x.ref)}">${esc(x.ref)}</a>` : esc(x.ref)} · ${esc(x.type)}<br><span class="note">${esc(x.client || '')} · ${court(x.date)}</span></td><td>${euro(x.montant)}</td></tr>`)}
        ${tab('Paniers abandonnés', b.abandons.liste, 'Aucun dossier en attente de paiement.', x => `<tr><td><a class="lien" href="#${esc(x.ref)}">${esc(x.ref)}</a> · ${esc(x.nom || '')}<br><span class="note">${esc(x.client || '')} · créé le ${jour(x.date)} · ${x.relances} relance${x.relances > 1 ? 's' : ''}</span></td><td>${euro(x.total)}</td></tr>`)}
        ${tab('Ventes par projet', b.parProjet, 'Aucune commande payée sur la période.', x => `<tr><td>${esc(x.nom || '')}</td><td>${x.n}</td><td>${euro(x.total)}</td></tr>`)}
        ${tab('Commandes par origine', b.parSource, 'Aucune commande payée sur la période.', x => `<tr><td>${esc(x.nom)}</td><td>${x.n}</td><td>${euro(x.total)}</td></tr>`)}
        ${tab('Codes promo utilisés', b.parCode, 'Aucun code utilisé sur la période.', x => `<tr><td>${esc(x.nom)}</td><td>${x.n}</td><td>${euro(x.total)}</td></tr>`)}
        <div class="carte"><h2 class="vis-h">Exports (tableur, comptable)</h2><div class="pile" style="gap:8px">
          <a class="btn petit ghost" href="/api/admin/export.csv?quoi=encaissements">Encaissements (CSV)</a>
          <a class="btn petit ghost" href="/api/admin/export.csv?quoi=dossiers">Dossiers (CSV)</a>
          <a class="btn petit ghost" href="/api/admin/export.csv?quoi=clients">Clients (CSV)</a></div>
          <p class="note" style="margin:10px 0 0">Fichiers lisibles par Excel et Numbers. Les montants sont TTC : le relevé Stripe reste la référence pour la comptabilité.</p></div>
      </div>
      <p class="note" style="margin-top:14px">« Commandes par origine » : d'où venait le visiteur le jour où il a créé son dossier. Connu seulement pour les dossiers créés à partir du 26 novembre 2026, et si la visite a été comptée.</p>`, 'bord');
    brancherCadre();
    el.querySelectorAll('[data-bj]').forEach(x => x.addEventListener('click', () => { bordJours = +x.dataset.bj; vueBord(); }));
  }

  // ---------- clients ----------
  let clientsQ = '';
  async function vueClients() {
    const r = await api('GET', '/clients');
    if (r.s === 401) return connexion();
    const c = r.j || {clients: [], total: {}};
    const dessiner = () => {
      const q = clientsQ.toLowerCase(), L = c.clients.filter(x => !q || (x.email + ' ' + x.nom + ' ' + x.commune + ' ' + x.refs.join(' ')).toLowerCase().includes(q));
      el.querySelector('[data-cl]').innerHTML = L.length ? L.map(x => `<tr><td><b style="font-weight:500">${esc(x.nom || x.email)}</b>${x.nom ? `<br><span class="note">${esc(x.email)}</span>` : ''}</td><td>${esc(x.commune || '')}</td>
        <td>${x.refs.map(ref => `<a class="lien" href="#${esc(ref)}">${esc(ref)}</a>`).join(' ') || '<span class="note">aucun</span>'}${x.projets ? `<br><span class="note">${x.projets} projet${x.projets > 1 ? 's' : ''} enregistré${x.projets > 1 ? 's' : ''}</span>` : ''}</td>
        <td>${x.valides}</td><td>${euro(x.encaisse)}</td><td>${jour(x.dernier || x.cree)}</td><td><a class="lien" href="mailto:${esc(x.email)}">Écrire</a></td></tr>`).join('') : '<tr><td colspan="7" class="note">Aucun client ne correspond.</td></tr>';
    };
    el.innerHTML = cadre(`<div class="rang ecart"><h1>Clients</h1><a class="btn petit ghost" href="/api/admin/export.csv?quoi=clients">Exporter (CSV)</a></div>
      <p class="note" style="margin:8px 0 14px">${nbf(c.total.n)} compte${c.total.n > 1 ? 's' : ''}, dont ${nbf(c.total.acheteurs)} qui ${c.total.acheteurs > 1 ? 'ont' : 'a'} payé et ${nbf(c.total.prospects)} sans dossier validé. Classés par montant encaissé.</p>
      <div class="field" style="max-width:360px;margin-bottom:12px"><input type="search" placeholder="Nom, e-mail, commune, référence" value="${esc(clientsQ)}" data-clq aria-label="Chercher un client"></div>
      <div class="tbl"><table><thead><tr><th>Client</th><th>Commune</th><th>Dossiers</th><th>Validés</th><th>Encaissé</th><th>Dernière activité</th><th></th></tr></thead><tbody data-cl></tbody></table></div>`, 'clients');
    brancherCadre(); dessiner();
    el.querySelector('[data-clq]').addEventListener('input', e => { clientsQ = e.target.value; dessiner(); });
  }

  // ---------- plans vendus à l'unité ----------
  async function vuePlans() {
    const r = await api('GET', '/plans');
    if (r.s === 401) return connexion();
    const p = r.j || {plans: []};
    el.innerHTML = cadre(`<h1>Plans vendus</h1>
      <p class="note" style="margin:8px 0 14px">Plans de masse et études vendus à l'unité, hors dossiers complets. Sur 30 jours : ${nbf(p.apercus30)} aperçu${p.apercus30 > 1 ? 's' : ''} gratuit${p.apercus30 > 1 ? 's' : ''} généré${p.apercus30 > 1 ? 's' : ''}, ${nbf(p.payes30)} acheté${p.payes30 > 1 ? 's' : ''}${p.apercus30 ? ' (' + (Math.round(p.payes30 / p.apercus30 * 1000) / 10).toLocaleString('fr-FR') + ' %)' : ''}.</p>
      <div class="tbl"><table><thead><tr><th>Date</th><th>Client</th><th>Adresse</th><th>Projet</th><th>Formule</th><th>Code</th><th>Montant</th></tr></thead><tbody>
      ${p.plans.length ? p.plans.map(x => `<tr><td>${court(x.date)}</td><td>${esc(x.email || '')}</td><td>${esc(x.adresse || '')}</td><td>${esc(x.projet || '')}</td><td>${x.formule === 'etude' ? 'Étude' + (x.etude && !x.etude.livree ? ' <span class="st st-verification">à livrer</span>' : '') : 'Plan de masse'}</td><td>${esc(x.code || '')}</td><td>${euro(x.total || 0)}</td></tr>`).join('') : '<tr><td colspan="7" class="note">Aucun plan vendu pour l\'instant.</td></tr>'}
      </tbody></table></div>`, 'plans');
    brancherCadre();
  }

  // ---------- suivi des prospects ----------
  // Une ligne par personne : ses demandes de rappel et ses dossiers pas encore payés, avec un état, une note et une date de rappel.
  const SE = {a_appeler: 'À appeler', sans_reponse: 'Pas de réponse', en_cours: 'Intéressé, en cours', gagne: 'Gagné', perdu: 'Perdu', ecarte: 'Classé'};
  const SEC = {a_appeler: 'a_refaire', sans_reponse: 'a_verifier', en_cours: 'preparation', gagne: 'valide', perdu: 'simulation', ecarte: 'simulation'};
  let suiviFiltre = 'faire', suiviOuvert = null, suiviAjout = false;
  const ouvrable = (j, n) => { const d = new Date(j + 'T12:00:00'); while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; } return d.toLocaleDateString('fr-CA'); };
  async function vueSuivi(msg) {
    const r = await api('GET', '/suivi');
    if (r.s === 401) return connexion();
    if (!r.ok) { el.innerHTML = cadre('<h1>Suivi des prospects</h1><p class="form-err">Le service ne répond pas.</p>', 'suivi'); brancherCadre(); return; }
    const T = r.j.prospects || [], k = r.j.compteurs || {}, auj = r.j.aujourdhui;
    const F = {faire: x => x.du, en_cours: x => x.etat === 'en_cours', sans_reponse: x => x.etat === 'sans_reponse', gagne: x => x.etat === 'gagne', perdu: x => x.etat === 'perdu', ecarte: x => x.etat === 'ecarte', tous: () => true};
    const L = T.filter(F[suiviFiltre]);
    const telLien = t => `<a class="lien" href="tel:${esc(String(t).replace(/[^\d+]/g, ''))}">${esc(t)}</a>`;
    const item = i => i.type === 'dossier'
      ? `<a href="#${i.ref}">${i.ref}</a> ${esc(i.projet)}${i.commune ? ', ' + esc(i.commune) : ''} · ${euro(i.prix)}${i.paye ? ' · <b style="font-weight:500;color:#3E5A38">payé</b>' : ` · ${i.pieces.n} pièce${i.pieces.n > 1 ? 's' : ''} sur ${i.pieces.sur}`}`
      : i.type === 'rappel' ? `Demande de rappel : ${esc(i.projet || 'projet non précisé')}${i.commune ? ', ' + esc(i.commune) : ''}${i.abf ? ' · près d\'un monument' : ''}${i.motif && i.motif !== 'dp' ? ' · ' + esc(i.motif) : ''}`
        : `Ajouté à la main${i.projet ? ' : ' + esc(i.projet) : ''}`;
    const quand = x => x.rappelLe ? `<br><small style="${x.rappelLe <= auj ? 'color:#8A1C1C;font-weight:500' : ''}">à rappeler ${x.rappelLe === auj ? 'aujourd\'hui' : x.rappelLe < auj ? 'depuis le ' + jour(x.rappelLe + 'T12:00:00') : 'le ' + jour(x.rappelLe + 'T12:00:00')}</small>` : '';
    const ligne = x => `<tr${x.du ? ' style="background:#FFFBF0"' : ['perdu', 'ecarte'].includes(x.etat) ? ' style="opacity:.6"' : ''}>
        <td>${x.nom ? `<b style="font-weight:500">${esc(x.nom)}</b><br>` : ''}${x.tel ? telLien(x.tel) : x.nom ? '' : `<b style="font-weight:500">${esc(x.email || 'Sans coordonnées')}</b>`}${x.email && (x.nom || x.tel) ? `<br><small>${esc(x.email)}</small>` : ''}${!x.tel && x.email ? '<br><small>pas de téléphone</small>' : ''}</td>
        <td>${x.items.map(item).join('<br>')}<br><small>depuis le ${jour(x.depuis)}</small></td>
        <td><span class="pill st-${SEC[x.etat]}">${SE[x.etat]}</span>${quand(x)}</td>
        <td style="max-width:300px">${x.note ? esc(x.note) : x.auto ? `<small>${esc(x.auto)}</small>` : '<small>Aucune note</small>'}${x.maj ? `<br><small>${court(x.maj)}, ${esc(String(x.par || '').split('@')[0])}</small>` : ''}</td>
        <td><div class="rang" style="gap:6px;flex-wrap:nowrap">${x.etat === 'gagne' && x.auto ? '' : `<button class="btn petit ghost" style="white-space:nowrap" type="button" data-sr="${x.cle}" title="Pas de réponse : à rappeler le prochain jour ouvré">Pas de réponse</button><button class="btn petit blue-btn" style="white-space:nowrap" type="button" data-so="${x.cle}">Noter l'appel</button>`}</div></td></tr>
      ${suiviOuvert === x.cle ? `<tr><td colspan="5" style="background:var(--surface-2,#F7F7F9)"><form data-sf="${x.cle}" class="rang" style="align-items:flex-start;gap:14px">
        <label class="field" style="margin:0;min-width:200px"><span>Résultat</span><select name="etat">${['en_cours', 'sans_reponse', 'a_appeler', 'gagne', 'perdu', 'ecarte'].map(e => `<option value="${e}"${e === (x.etat === 'a_appeler' ? 'en_cours' : x.etat) ? ' selected' : ''}>${SE[e]}${e === 'ecarte' ? ' (test, doublon, erreur)' : ''}</option>`).join('')}</select></label>
        <label class="field" style="margin:0;flex:1;min-width:260px"><span>Ce qui s'est dit</span><textarea name="note" rows="2" style="min-height:60px" placeholder="Ex. : envoie ses photos cette semaine, veut aussi une piscine">${esc(x.note)}</textarea></label>
        <label class="field" style="margin:0"><span>À rappeler le</span><input type="date" name="rappelLe" value="${esc(x.rappelLe || '')}" min="${auj}"></label>
        <div class="rang" style="align-self:flex-end"><button class="btn petit blue-btn" type="submit">Enregistrer</button><button class="btn petit ghost" type="button" data-sx>Fermer</button></div></form>
        ${x.journal.length ? `<ul class="histo" style="margin-top:12px">${x.journal.map(j => `<li><b style="font-weight:500">${court(j.date)}</b> · ${SE[j.etat] || ''}${j.note ? ' · ' + esc(j.note) : ''}${j.rappelLe ? ' · à rappeler le ' + jour(j.rappelLe + 'T12:00:00') : ''} <small>(${esc(String(j.par || '').split('@')[0])})</small></li>`).join('')}</ul>` : ''}</td></tr>` : ''}`;
    el.innerHTML = cadre(`<div class="rang ecart"><h1>Suivi des prospects</h1><button class="btn petit ghost" type="button" data-sa>Ajouter un prospect</button></div>
      <p class="note" style="margin:8px 0 0">Une ligne par personne : ses demandes de rappel et ses dossiers pas encore payés. Après chaque appel, notez le résultat : la ligne sort de la liste « À faire » et y revient à la date de rappel.</p>
      ${msg ? `<p class="${msg.ok ? 'note' : 'form-err'}" role="status">${esc(msg.t)}</p>` : ''}
      ${suiviAjout ? `<form data-saf class="carte rang" style="margin-top:14px;align-items:flex-end;gap:12px">
        <label class="field" style="margin:0"><span>Nom</span><input name="nom" maxlength="80"></label><label class="field" style="margin:0"><span>Téléphone</span><input name="tel" type="tel" maxlength="24"></label>
        <label class="field" style="margin:0"><span>E-mail</span><input name="email" type="email" maxlength="120"></label><label class="field" style="margin:0"><span>Projet</span><input name="projet" maxlength="120"></label>
        <label class="field" style="margin:0;flex:1;min-width:220px"><span>Note</span><input name="note" maxlength="1000"></label>
        <button class="btn petit blue-btn" type="submit">Ajouter</button></form>` : ''}
      <div class="kpis">${[['faire', k.faire, 'À faire aujourd\'hui'], ['en_cours', k.en_cours, 'Intéressés, en cours'], ['sans_reponse', k.sans_reponse, 'Pas de réponse'], ['gagne', k.gagne, 'Gagnés'], ['perdu', k.perdu, 'Perdus'], ['ecarte', k.ecarte, 'Classés'], ['tous', k.tous, 'Tous']]
        .map(([id, n, t]) => `<button class="kpi" type="button" data-sk="${id}" aria-pressed="${suiviFiltre === id}"${id === 'faire' && n ? ' style="border-color:#E6A3A3"' : ''}><b>${n || 0}</b><span>${t}</span></button>`).join('')}</div>
      <div class="tbl"><table><thead><tr><th>Prospect</th><th>Projet</th><th>État</th><th>Dernière note</th><th></th></tr></thead><tbody>
      ${L.length ? L.map(ligne).join('') : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:30px">${suiviFiltre === 'faire' ? 'Personne à appeler aujourd\'hui.' : 'Aucun prospect ici.'}</td></tr>`}
      </tbody></table></div>`, 'suivi');
    brancherCadre();
    const noter = async corps => { const p = await api('POST', '/suivi', corps); suiviOuvert = null; vueSuivi(p.ok ? null : {t: p.j.erreur || 'Enregistrement impossible.'}); };
    el.querySelectorAll('[data-sk]').forEach(b => b.addEventListener('click', () => { suiviFiltre = b.dataset.sk; suiviOuvert = null; vueSuivi(); }));
    el.querySelectorAll('[data-so]').forEach(b => b.addEventListener('click', () => { suiviOuvert = suiviOuvert === b.dataset.so ? null : b.dataset.so; vueSuivi(); }));
    el.querySelectorAll('[data-sr]').forEach(b => b.addEventListener('click', () => { b.disabled = true; noter({cle: b.dataset.sr, etat: 'sans_reponse', note: 'Pas de réponse', rappelLe: ouvrable(auj, 1)}); }));
    el.querySelectorAll('[data-sx]').forEach(b => b.addEventListener('click', () => { suiviOuvert = null; vueSuivi(); }));
    el.querySelectorAll('[data-sf]').forEach(f => f.addEventListener('submit', e => { e.preventDefault(); noter({cle: f.dataset.sf, etat: f.etat.value, note: f.note.value, rappelLe: f.rappelLe.value}); }));
    el.querySelector('[data-sa]').addEventListener('click', () => { suiviAjout = !suiviAjout; vueSuivi(); });
    const fa = el.querySelector('[data-saf]');
    if (fa) fa.addEventListener('submit', async e => { e.preventDefault(); const p = await api('POST', '/suivi/ajouter', {nom: fa.nom.value, tel: fa.tel.value, email: fa.email.value, projet: fa.projet.value, note: fa.note.value}); if (p.ok) { suiviAjout = false; suiviFiltre = 'faire'; } vueSuivi(p.ok ? {ok: true, t: 'Prospect ajouté.'} : {t: p.j.erreur || 'Ajout impossible.'}); });
  }

  // ---------- suivi des visites ----------
  let visJours = 30, visMinuterie = null;
  // Bloc « En direct » : en ce moment (signal depuis moins de 5 min), dernière heure, aujourd'hui. Rafraîchi toutes les 30 s.
  function blocDirect(d) {
    const nb = n => Number(n || 0).toLocaleString('fr-FR');
    if (!d) return '<p class="note" style="margin:0">Le direct ne répond pas pour l\'instant.</p>';
    const h = new Date(d.heure).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Paris'});
    const mn = m => m == null ? '' : m < 1 ? 'arrivé à l\'instant' : `depuis ${m} min`;
    const liste = d.presents.length ? `<table class="vis-t"><tbody>${d.presents.map(x => `<tr><td>${esc(x.page || '-')}</td><td>${esc(x.source || '-')}</td><td>${mn(x.depuis)} · ${x.vues} page${x.vues > 1 ? 's' : ''}${x.etapes ? ' · simulateur' : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="note" style="margin:0">Personne sur le site en ce moment.</p>';
    return `<div class="vis-k">
        <div class="carte"><span>En ce moment</span><b>${nb(d.maintenant)}</b><small>visiteur${d.maintenant > 1 ? 's' : ''} actif${d.maintenant > 1 ? 's' : ''} ces 5 dernières minutes</small></div>
        <div class="carte"><span>Dernière heure</span><b>${nb(d.derniereHeure)}</b><small>visiteur${d.derniereHeure > 1 ? 's' : ''} vu${d.derniereHeure > 1 ? 's' : ''} depuis 60 min</small></div>
        <div class="carte"><span>Aujourd'hui</span><b>${nb(d.jour.visiteurs)}</b><small>${nb(d.jour.vues)} pages vues depuis minuit</small></div>
      </div>
      <div class="carte" style="margin-top:12px"><h2 class="vis-h">Qui est sur le site</h2>${liste}
        <p class="note" style="margin:10px 0 0">Mis à jour à ${h}, toutes les 30 secondes. Une page ouverte et visible donne signe de vie chaque minute (30 min au plus). Les visiteurs qui refusent d'être comptés n'apparaissent pas.</p></div>`;
  }
  async function majDirect() {
    const z = el.querySelector('[data-direct]');
    if (!z || location.hash !== '#visites') { clearInterval(visMinuterie); visMinuterie = null; return; }
    const r = await api('GET', '/visites/direct');
    if (r.ok && el.contains(z)) z.innerHTML = blocDirect(r.j);
  }
  async function vueVisites() {
    const [r, rd] = await Promise.all([api('GET', '/visites?jours=' + visJours), api('GET', '/visites/direct')]);
    if (r.s === 401) return connexion();
    if (!r.ok) { el.innerHTML = cadre('<h1>Visites</h1><p class="form-err">Le service ne répond pas.</p>', 'visites'); brancherCadre(); return; }
    const v = r.j, T = v.total, nb = n => Number(n || 0).toLocaleString('fr-FR');
    const pct = (a, b) => b ? (Math.round(a / b * 1000) / 10).toLocaleString('fr-FR') + ' %' : '-';
    const max = Math.max(1, ...v.serie.map(x => x.visiteurs));
    const jc = j => new Date(j + 'T12:00:00').toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
    const barres = v.serie.map(x => `<div class="vis-b" title="${jc(x.jour)} : ${x.visiteurs} visiteur${x.visiteurs > 1 ? 's' : ''}, ${x.vues} page${x.vues > 1 ? 's' : ''} vue${x.vues > 1 ? 's' : ''}${x.crees ? ', ' + x.crees + ' dossier' + (x.crees > 1 ? 's' : '') + ' créé' + (x.crees > 1 ? 's' : '') : ''}${x.payes ? ', ' + x.payes + ' payé' + (x.payes > 1 ? 's' : '') : ''}"><i style="height:${Math.round(x.visiteurs / max * 100)}%"></i>${x.payes ? '<u></u>' : ''}</div>`).join('');
    const tab = (titre, L, vide, total) => `<div class="carte"><h2 class="vis-h">${titre}</h2>${L.length ? `<table class="vis-t"><tbody>${L.map(x => `<tr><td>${esc(x.nom)}</td><td>${nb(x.n)}</td><td>${pct(x.n, total)}</td></tr>`).join('')}</tbody></table>` : `<p class="note" style="margin:0">${vide}</p>`}</div>`;
    const E = v.etapes || {};
    const tunnel = [['Visiteurs', T.visiteurs], ['Moitié de la page parcourue', E.defile || 0], ['Adresse commencée', E.adr || 0], ['Simulateur ouvert', E.simu || 0], ['Prix affiché', E.prix || 0], ['Clic sur « Créer mon dossier » ou « Continuer »', E.continuer || 0], ['Dossier créé', T.crees], ['Acompte payé', T.payes]];
    el.innerHTML = cadre(`<div class="rang ecart"><h1>Visites</h1><div class="rang">${[7, 30, 90].map(n => `<button class="btn petit ${n === visJours ? 'blue-btn' : 'ghost'}" type="button" data-vj="${n}">${n} jours</button>`).join('')}</div></div>
      <p class="note" style="margin:8px 0 16px">${v.premier ? `Comptage en place depuis le ${jc(v.premier).replace(/\.$/, '')}.` : 'Aucune visite comptée pour l\'instant : le comptage vient de démarrer.'} Sans cookie, totaux par jour. Un visiteur est compté une fois par jour. Ne sont pas comptés : l'équipe connectée à cet espace, les robots, les navigateurs qui demandent à ne pas être suivis.</p>
      <h2 class="vis-h" style="margin:4px 0 8px">En direct</h2>
      <div data-direct>${blocDirect(rd.ok ? rd.j : null)}</div>
      <h2 class="vis-h" style="margin:22px 0 8px">Sur ${visJours} jours</h2>
      ${E['ck-vu'] ? `<p class="note" style="margin:0 0 10px">Bandeau cookies : affiché à ${E['ck-vu']} visiteur${E['ck-vu'] > 1 ? 's' : ''}, accepté par ${E['ck-oui'] || 0} (${Math.round(100 * (E['ck-oui'] || 0) / E['ck-vu'])} %), refusé par ${E['ck-non'] || 0}. Google Ads ne voit que ceux qui acceptent. Compté depuis le 9 décembre 2026.</p>` : ''}
      <div class="vis-k">
        <div class="carte"><span>Visiteurs</span><b>${nb(T.visiteurs)}</b><small>${pct(T.mobile, T.visiteurs)} sur téléphone</small></div>
        <div class="carte"><span>Pages vues</span><b>${nb(T.vues)}</b><small>${T.visiteurs ? (Math.round(T.vues / T.visiteurs * 10) / 10).toLocaleString('fr-FR') : '-'} par visiteur</small></div>
        <div class="carte"><span>Dossiers créés</span><b>${nb(T.crees)}</b><small>${pct(T.crees, T.visiteurs)} des visiteurs</small></div>
        <div class="carte"><span>Dossiers payés</span><b>${nb(T.payes)}</b><small>${pct(T.payes, T.visiteurs)} des visiteurs · ${nb(Math.round(T.ca))} € de commandes</small></div>
        <div class="carte"><span>Plans vendus à l'unité</span><b>${nb(T.plans)}</b><small>plan de masse, étude</small></div>
      </div>
      <div class="carte" style="margin-top:12px"><h2 class="vis-h">Visiteurs par jour</h2><div class="vis-g">${barres}</div>
        <div class="rang ecart note" style="margin-top:6px"><span>${jc(v.serie[0].jour)}</span><span>Le point bleu marque un jour avec un dossier payé. Passez la souris sur une barre pour le détail.</span><span>${jc(v.serie[v.serie.length - 1].jour)}</span></div></div>
      <div class="vis-2">
        <div class="carte"><h2 class="vis-h">Du visiteur au paiement</h2><table class="vis-t"><tbody>${tunnel.map(([t, n]) => `<tr><td>${t}</td><td>${nb(n)}</td><td>${pct(n, T.visiteurs)}</td></tr>`).join('')}</tbody></table>
          <p class="note" style="margin:10px 0 0">Les lignes du parcours comptent chaque visiteur une fois par jour ; « moitié de la page » et « adresse commencée » sont comptées depuis le 30 novembre 2026. Les dossiers et les paiements viennent des dossiers eux-mêmes, codes gratuits exclus.</p></div>
        <div class="carte"><h2 class="vis-h">Parcours par page d'arrivée</h2>${(v.parEntree || []).length ? `<div style="overflow-x:auto"><table class="vis-t vis-pe"><thead><tr><th>Page</th><th>Visiteurs</th><th>Simulateur</th><th>Prix vu</th><th>Créer mon dossier</th></tr></thead><tbody>${v.parEntree.map(x => `<tr><td>${esc(x.nom)}</td><td>${nb(x.n)}</td><td>${nb(x.simu || 0)} · ${pct(x.simu || 0, x.n)}</td><td>${nb(x.prix || 0)}</td><td>${nb(x.continuer || 0)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note" style="margin:0">Pas encore de données.</p>'}
          <p class="note" style="margin:10px 0 0">Compté depuis le ${v.parEntreeDepuis ? jc(v.parEntreeDepuis).replace(/\.$/, '') : '3 déc.'} seulement. Chaque visiteur est rangé sous la première page qu'il a ouverte ce jour-là.</p></div>
        ${tab('D\'où viennent les visiteurs', v.sources, 'Rien pour l\'instant.', T.visiteurs)}
        ${tab('Pages d\'arrivée', v.entrees, 'Rien pour l\'instant.', T.visiteurs)}
        ${tab('Pages les plus vues', v.pages, 'Rien pour l\'instant.', T.vues)}
        ${tab('Campagnes (utm_campaign)', v.campagnes, 'Aucune visite avec un nom de campagne dans le lien.', T.visiteurs)}
      </div>`, 'visites');
    brancherCadre();
    el.querySelectorAll('[data-vj]').forEach(b => b.addEventListener('click', () => { visJours = +b.dataset.vj; vueVisites(); }));
    clearInterval(visMinuterie); visMinuterie = setInterval(majDirect, 30000);
  }

  // ---------- codes promo ----------
  async function vuePromos(msg) {
    const r = await api('GET', '/promos');
    if (r.s === 401) return connexion();
    const L = (r.j || {}).codes || [];
    const TY = {pourcent: v => `-${v} %`, montant: v => `-${euro(v)}`, prix: v => `Prix final ${euro(v)}`};
    el.innerHTML = cadre(`<h1>Codes promo</h1>
      <p class="note">Le client saisit le code au moment de payer (« J'ai un code promo »). Le prix est recalculé par le serveur. Prix minimum après remise : 1 € (payé 0,50 € d'acompte + 0,50 € de solde). Pour un dossier 100 % gratuit : « Prix final fixe » à 0 (ou remise de 100 %) ; le client valide alors son dossier sans paiement, depuis son espace. Un code est compté comme utilisé quand l'acompte est payé.</p>
      <form class="carte" id="fp" style="margin:16px 0" novalidate>
        <div class="rang" style="align-items:flex-end">
          <label class="field" style="margin:0;flex:1;min-width:140px"><span>Code</span><input name="code" required placeholder="TEST1" style="text-transform:uppercase"></label>
          <label class="field" style="margin:0;min-width:170px"><span>Type</span><select name="type"><option value="prix">Prix final fixe</option><option value="pourcent">Remise en %</option><option value="montant">Remise en €</option></select></label>
          <label class="field" style="margin:0;width:110px"><span>Valeur</span><input name="valeur" type="number" min="0" step="0.01" required value="1"></label>
          <label class="field" style="margin:0;width:120px"><span>Utilisations max</span><input name="max" type="number" min="0" step="1" placeholder="illimité"></label>
          <label class="field" style="margin:0;width:160px"><span>Valable jusqu'au</span><input name="expire" type="date"></label>
        </div>
        <label class="field"><span>Note (interne)</span><input name="note" placeholder="Test paiement réel par JP"></label>
        <button class="btn blue-btn petit" type="submit" style="margin-top:12px">Créer ou mettre à jour le code</button>
      </form>
      ${msg ? `<p class="${msg.ok ? 'ok-msg' : 'form-err'}">${esc(msg.t)}</p>` : ''}
      <div class="tbl"><table><thead><tr><th>Code</th><th>Effet</th><th>Utilisé</th><th>Fin</th><th>Note</th><th>État</th></tr></thead><tbody>
      ${L.length ? L.map(p => `<tr><td><b>${esc(p.code)}</b></td><td>${(TY[p.type] || String)(p.valeur)}</td><td>${p.utilises || 0}${p.max ? ' / ' + p.max : ''}</td><td>${p.expire ? esc(p.expire) : '<small>aucune</small>'}</td><td><small>${esc(p.note || '')}</small></td>
        <td><button class="lien" type="button" data-bascule="${esc(p.code)}" data-actif="${p.actif ? '0' : '1'}">${p.actif ? 'Actif · désactiver' : 'Inactif · activer'}</button> · <button class="lien" type="button" data-suppr="${esc(p.code)}" style="color:#8A1C1C">Supprimer</button></td></tr>`).join('') : '<tr><td colspan="6">Aucun code pour l\'instant.</td></tr>'}
      </tbody></table></div>`, 'promos');
    brancherCadre();
    const fp = el.querySelector('#fp');
    fp.addEventListener('submit', async e => {
      e.preventDefault();
      const t = await api('POST', '/promos', {code: fp.code.value, type: fp.type.value, valeur: fp.valeur.value, max: fp.max.value, expire: fp.expire.value, note: fp.note.value});
      vuePromos(t.ok ? {ok: true, t: 'Code enregistré.'} : {ok: false, t: (t.j || {}).erreur || 'Erreur.'});
    });
    el.querySelectorAll('[data-suppr]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm(`Supprimer le code ${b.dataset.suppr} ? Il ne pourra plus être utilisé. Les dossiers qui l'ont déjà utilisé ne changent pas.`)) return;
      const t = await api('POST', '/promos/supprimer', {code: b.dataset.suppr});
      vuePromos(t.ok ? {ok: true, t: `Code ${b.dataset.suppr} supprimé.`} : {ok: false, t: (t.j || {}).erreur || 'Erreur.'});
    }));
    el.querySelectorAll('[data-bascule]').forEach(b => b.addEventListener('click', async () => {
      await api('POST', '/promos/actif', {code: b.dataset.bascule, actif: b.dataset.actif === '1'}); vuePromos();
    }));
  }

  // ---------- clés de lecture (accès sans navigateur, lecture seule) ----------
  async function vueCles(nouvelle, msg) {
    const r = await api('GET', '/cles');
    if (r.s === 401) return connexion();
    const d = r.j || {}, L = d.cles || [];
    const dt = s => s ? new Date(s).toLocaleString('fr-FR', {day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'}) : 'jamais';
    el.innerHTML = cadre(`<h1>Accès par clé</h1>
      <p class="note">Une clé permet de consulter l'espace équipe sans navigateur : liste des dossiers, fiche d'un dossier, tableau de bord, demandes de rappel, visites, fiches PLU.
      Elle est en lecture seule : elle ne peut rien envoyer, rien modifier, rien supprimer. Elle est valable ${esc(d.jours || 90)} jours. Qui a la clé voit les coordonnées des clients : ne la donnez qu'à l'outil qui en a besoin, et supprimez-la au moindre doute.</p>
      ${nouvelle ? `<div class="carte" style="margin:16px 0;border-color:#1B7F4B;background:#F3FBF6"><p style="margin:0 0 8px"><b style="font-weight:500">Votre nouvelle clé. Copiez-la maintenant : elle ne sera plus jamais affichée.</b></p>
        <p style="margin:0;font-family:ui-monospace,Menlo,monospace;font-size:14px;word-break:break-all;user-select:all">${esc(nouvelle)}</p></div>` : ''}
      ${msg ? `<p class="${msg.ok ? 'ok-msg' : 'form-err'}">${esc(msg.t)}</p>` : ''}
      <p style="margin:16px 0"><button class="btn blue-btn petit" type="button" id="kc">Créer une clé</button></p>
      <div class="tbl"><table><thead><tr><th>Clé</th><th>Créée le</th><th>Par</th><th>Expire le</th><th>Dernier usage</th><th></th></tr></thead><tbody>
      ${L.length ? L.map(k => `<tr><td>${esc(k.id)}</td><td><small>${dt(k.cree)}</small></td><td>${esc(k.par)}</td><td><small>${dt(k.exp)}</small></td><td><small>${dt(k.dernier)}</small></td>
        <td><button class="btn petit" type="button" data-ks="${esc(k.id)}">Supprimer</button></td></tr>`).join('') : '<tr><td colspan="6">Aucune clé active.</td></tr>'}
      </tbody></table></div>`, 'cles');
    brancherCadre();
    el.querySelector('#kc').addEventListener('click', async () => {
      const c = await api('POST', '/cles', {});
      vueCles(c.ok ? c.j.cle : null, c.ok ? null : {ok: false, t: (c.j && c.j.erreur) || 'La clé n\'a pas pu être créée.'});
    });
    el.querySelectorAll('[data-ks]').forEach(b => b.addEventListener('click', async () => {
      const c = await api('POST', '/cles/supprimer', {id: b.dataset.ks});
      vueCles(null, c.ok ? {ok: true, t: 'Clé supprimée : elle ne fonctionne plus.'} : {ok: false, t: (c.j && c.j.erreur) || 'Suppression impossible.'});
    }));
  }

  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h === 'promos') vuePromos(); else if (h === 'relances') vueRelances(); else if (h === 'visites') vueVisites(); else if (h === 'bord') vueBord(); else if (h === 'clients') vueClients(); else if (h === 'plans') vuePlans(); else if (h === 'suivi' || h === 'rappels') vueSuivi(); else if (h === 'mails') vueMails(); else if (h === 'cles') vueCles(); else if (/^BP-[A-Z0-9]{6}$/.test(h)) vueDossier(h); else vueListe();
  }
  window.addEventListener('hashchange', route);
  route();
})();
