/* Consentement aux cookies publicitaires (Google Ads).
   - Rien ne se passe si aucun identifiant Google Ads n'est configuré (attribut data-ads absent sur <html>).
   - Aucune balise Google n'est chargée avant un clic sur « Accepter » (mode de base).
   - Le choix, accepté ou refusé, est gardé 6 mois (recommandation CNIL), puis redemandé.
   - Un lien portant l'attribut data-cookies (pied de page) rouvre le bandeau à tout moment.
   - window.lbpAchat(valeur, identifiant, suite) envoie la vente à Google Ads après un paiement (merci.js, plan-masse.js).
   - window.lbpEtape(nom, suite) signale une étape avant paiement : dossier créé (app.js), aperçu du plan (plan-masse.js). */
(() => {
  const ID = document.documentElement.dataset.ads;
  if (!ID) return;
  const CLE = 'lbp-consentement', DUREE = 182 * 24 * 3600 * 1000;
  const lire = () => { try { const c = JSON.parse(localStorage.getItem(CLE)); return c && Date.now() - c.t < DUREE ? c.v : null; } catch (e) { return null; } };
  const ecrire = v => { try { localStorage.setItem(CLE, JSON.stringify({v, t: Date.now()})); } catch (e) {} };

  let charge = false;
  function chargerGoogle() {
    if (charge) return; charge = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('consent', 'default', {ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'denied', analytics_storage: 'denied'});
    gtag('js', new Date());
    gtag('config', ID);
    const s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ID);
    document.head.appendChild(s);
  }

  // Compteur maison, sans cookie (mesure.js) : bandeau affiché, accepté, refusé. Sert à savoir quelle part des visiteurs
  // Google Ads peut voir. mesure.js est chargé après ce fichier : on attend la fin du chargement s'il n'est pas encore là.
  const noter = e => { const f = () => { if (window.bpMesure) window.bpMesure(e); }; if (window.bpMesure) f(); else addEventListener('load', f); };
  let bandeau;
  function afficher() {
    if (bandeau) { bandeau.hidden = false; return; }
    noter('ck-vu');
    const base = document.documentElement.dataset.base || '';
    bandeau = document.createElement('div');
    bandeau.className = 'cookies'; bandeau.setAttribute('role', 'dialog'); bandeau.setAttribute('aria-label', 'Cookies');
    bandeau.innerHTML = `<p>On aimerait savoir quelles publicités Google vous ont amené ici, pour ne payer que celles qui servent. Cela dépose un cookie Google. Rien n'est déposé si vous refusez. <a href="${base}confidentialite/#cookies">En savoir plus</a></p>
      <div><button type="button" class="btn ghost" data-c="non">Refuser</button><button type="button" class="btn ghost" data-c="oui">Accepter</button></div>`;
    bandeau.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      ecrire(b.dataset.c); bandeau.hidden = true;
      noter(b.dataset.c === 'oui' ? 'ck-oui' : 'ck-non');
      if (b.dataset.c === 'oui') chargerGoogle();
      else {
        // Retrait ou refus : on efface les cookies Google déjà déposés, puis on recharge si la balise tournait.
        document.cookie.split(';').map(c => c.trim().split('=')[0]).filter(n => /^(_gcl|_ga|_gid)/.test(n))
          .forEach(n => { document.cookie = n + '=; Max-Age=0; path=/'; document.cookie = n + '=; Max-Age=0; path=/; domain=.' + location.hostname.replace(/^www\./, ''); });
        if (charge) location.reload();
      }
    });
    document.body.appendChild(bandeau);
  }

  document.addEventListener('click', e => { const l = e.target.closest('[data-cookies]'); if (l) { e.preventDefault(); afficher(); } });
  const choix = lire();

  // Vente : envoyée à Google Ads une seule fois par paiement, et seulement si le visiteur a accepté. « suite » est toujours appelée.
  window.lbpAchat = (valeur, id, suite) => {
    const fin = (() => { let f = false; return () => { if (!f) { f = true; if (suite) suite(); } }; })();
    const LIB = document.documentElement.dataset.achat, cle = 'lbp-achat-' + id;
    let deja = false; try { deja = !!localStorage.getItem(cle); } catch (e) {}
    if (!LIB || !id || !(valeur > 0) || deja || lire() !== 'oui') return fin();
    try { localStorage.setItem(cle, '1'); } catch (e) {}
    chargerGoogle();
    gtag('event', 'conversion', {send_to: ID + '/' + LIB, value: valeur, currency: 'EUR', transaction_id: String(id), event_callback: fin});
    setTimeout(fin, 2000);
  };

  // Étape avant le paiement (« dossier » créé, « apercu » du plan de masse) : conversion secondaire, sans montant,
  // seulement si le visiteur a accepté. « suite » est toujours appelée, même si rien n'est envoyé.
  window.lbpEtape = (nom, suite) => {
    const fin = (() => { let f = false; return () => { if (!f) { f = true; if (suite) suite(); } }; })();
    const LIB = document.documentElement.dataset['ads' + nom.charAt(0).toUpperCase() + nom.slice(1)];
    if (!LIB || lire() !== 'oui') return fin();
    chargerGoogle();
    gtag('event', 'conversion', {send_to: ID + '/' + LIB, event_callback: fin});
    setTimeout(fin, 1500);
  };

  // Page « Commande reçue » : on ne redemande rien à quelqu'un qui vient de payer.
  const merci = document.body && document.body.dataset.page === 'merci';
  if (choix === 'oui') chargerGoogle(); else if (choix === null && !merci) afficher();
})();
