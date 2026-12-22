/**
 * e-Trak Portal Machine V2 — Rappels d'inactivite des clients (Apps Script)
 *
 * Chaque matin, repere les clients (Dealer / Distributeur, comptes actifs) inactifs
 * sur le portail et envoie UN courriel amical par vendeur associe (vendeurEmail)
 * listant ses clients rendus a un palier, avec le nombre de jours d'inactivite.
 * Demande de Steve et Jacquot, 2026-09-24.
 *
 * Paliers (INACTIVITE_PALIERS) : rappels a 30, 60 et 90 jours, puis un dernier a
 * 365 jours qui suggere de desactiver ou supprimer le profil (decision Steve,
 * 2026-09-28). Apres celui-la, plus rien tant que le client ne revient pas. Un client
 * qui atteint un palier sans avoir recu le precedent (ex. deja a 70 jours au premier
 * envoi) recoit seulement le rappel du palier atteint.
 *
 * Donnees utilisees (aucune nouvelle collecte) :
 *  - user_active_<courriel> : { lastPing, lastActivity } ecrit par js/heartbeat.js
 *    toutes les 10 min quand le client a une page du portail ouverte ;
 *  - createdAt du compte : un compte cree il y a plus de 30 jours et jamais connecte
 *    compte comme inactif ;
 *  - comptes anciens sans aucune trace (ni activite ni date de creation) : comptes a
 *    partir de la plus vieille date connue parmi les autres clients (decision Steve,
 *    2026-09-28). Cette date est figee a l'installation (inactivite_date_ancienne) :
 *    sans ca, elle bougerait quand le plus vieux client revient, et ces comptes
 *    repartiraient de zero.
 *
 * Suivi : inactivity_notice_<courriel> = { palier, date, depuis } — dernier palier
 * rappele pour l'absence qui a commence a « depuis ». Si le client revient, sa derniere
 * trace change : c'est une nouvelle absence, les paliers repartent de zero.
 *
 * Fichier autonome : s'ajoute au projet a cote de API.gs (memes _users, PROPS).
 * A executer depuis l'editeur :
 *  - apercuVendeurParDefaut() / appliquerVendeurParDefaut() : clients sans vendeur -> Simon Tartre
 *  - apercuRappelsInactivite()   : simulation, n'envoie RIEN (journal d'execution)
 *  - installerRappelsInactivite() : active l'envoi quotidien (8 h) ; le premier envoi
 *    (clients deja inactifs) est etale en 4 lots sur 14 jours (INACTIVITE_LOTS_JOURS)
 *  - retirerRappelsInactivite()   : desactive l'envoi quotidien
 */

var INACTIVITE_PALIERS = [30, 60, 90, 365];   // jours ; le dernier (1 an) suggere de desactiver le profil
var INACTIVITE_ROLES = ['dealer', 'distributeur'];
var INACTIVITE_HEURE = 8;   // heure de l'envoi quotidien (fuseau du projet Apps Script)
var INACTIVITE_LOTS_JOURS = [0, 5, 9, 14];   // premier envoi etale : 4 lots sur 14 jours
var VENDEUR_PAR_DEFAUT = 'startre@e-trak.ca';   // Simon Tartre : clients existants sans vendeur (decision Steve, 2026-09-24)

var INACTIVITE_COPIE = 'steve@gryb.ca';   // en copie de chaque rappel aux vendeurs (demande de Steve, 2026-12-22)
// Fermetures : aucun envoi du premier au dernier jour inclus. Rien n'est perdu : les rappels
// dus pendant la pause partent le premier matin suivant. (Fetes 2026 : retour le 4 janvier.)
var INACTIVITE_PAUSES = [['2026-12-23', '2027-01-03']];

// Pause en cours a cette date (fuseau de Toronto), ou null
function _pauseRappels(d) {
  var j = Utilities.formatDate(d || new Date(), 'America/Toronto', 'yyyy-MM-dd');
  return INACTIVITE_PAUSES.filter(function (p) { return j >= p[0] && j <= p[1]; })[0] || null;
}

// Plus vieille trace connue parmi les clients (activite ou creation) : date de reference
// des comptes anciens sans aucune trace. Figee a l'installation ; calculee sinon (apercu).
function _dateAncienne() {
  var v = PROPS.getProperty('inactivite_date_ancienne');
  if (v) { var f = new Date(v); if (!isNaN(f)) return f; }
  var min = null;
  _users().forEach(function (u) {
    if (INACTIVITE_ROLES.indexOf(u.role) < 0) return;
    var t = _derniereTrace(u);
    if (t && (!min || t.date < min)) min = t.date;
  });
  return min;
}

// Date de mise en service (posee par installerRappelsInactivite), ou null
function _debutDeploiement() {
  var v = PROPS.getProperty('inactivite_deploiement');
  var d = v ? new Date(v) : null;
  return (d && !isNaN(d)) ? d : null;
}

function _cleCourriel(email) {
  return String(email || '').toLowerCase().replace(/[^a-zA-Z0-9]/g, '_');
}

function _dateMax(a, b) {
  if (!a) return b; if (!b) return a;
  return a > b ? a : b;
}

// Derniere trace d'un client : activite du portail, sinon date de creation du compte
function _derniereTrace(u) {
  var email = String(u.email || u.username || '').toLowerCase();
  var act = null;
  try {
    var hb = JSON.parse(PROPS.getProperty('user_active_' + _cleCourriel(email)) || 'null');
    if (hb) act = _dateMax(hb.lastActivity ? new Date(hb.lastActivity) : null, hb.lastPing ? new Date(hb.lastPing) : null);
  } catch (e) {}
  if (act && !isNaN(act)) return { date: act, jamaisConnecte: false };
  if (u.createdAt) {
    var c = new Date(u.createdAt);
    if (!isNaN(c)) return { date: c, jamaisConnecte: true };
  }
  return null;   // aucune trace datable
}

// Palier le plus eleve atteint pour un nombre de jours (0 = aucun)
function _palierAtteint(jours) {
  var p = 0;
  INACTIVITE_PALIERS.forEach(function (s) { if (jours >= s) p = s; });
  return p;
}

// Libelle du rappel : 1er, 2e, ... dernier
function _libelleRappel(palier) {
  var i = INACTIVITE_PALIERS.indexOf(palier);
  if (i === INACTIVITE_PALIERS.length - 1) return 'Inactif depuis 1 an';
  return (i === 0 ? '1er' : (i + 1) + 'e') + ' rappel';
}

function _fmtDate(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function _html(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Coeur du traitement. envoyer=false : simulation (rien n'est envoye ni note).
 * Retourne un resume : { vendeurs:[{vendeur, courriel, clients:[...]}], sansVendeur:[...], sansTrace:n, envoyes:n }
 */
function rappelsInactivite(envoyer, maintenant, debutSimule) {
  var now = maintenant || new Date();
  var vendeurs = {};
  try { JSON.parse(PROPS.getProperty('vendeurs_list') || '[]').forEach(function (v) { vendeurs[String(v.email || '').toLowerCase()] = v.name; }); } catch (e) {}

  var candidats = [], sansTrace = 0, anciens = 0;
  var dateAncienne = _dateAncienne();
  _users().forEach(function (u) {
    if (INACTIVITE_ROLES.indexOf(u.role) < 0 || u.active === false) return;
    var t = _derniereTrace(u);
    if (!t && dateAncienne) { t = { date: dateAncienne, jamaisConnecte: false, ancien: true }; anciens++; }
    if (!t) { sansTrace++; return; }
    var jours = Math.floor((now.getTime() - t.date.getTime()) / (24 * 3600 * 1000));
    var palier = _palierAtteint(jours);
    if (!palier) return;                                          // actif recemment
    var email = String(u.email || u.username || '').toLowerCase();
    var depuis = t.date.toISOString();
    var deja = 0;
    try {
      var n = JSON.parse(PROPS.getProperty('inactivity_notice_' + _cleCourriel(email)) || 'null');
      if (n && n.depuis === depuis) deja = n.palier || 0;         // meme absence
    } catch (e) {}
    // deja = ce palier a deja ete rappele : garde pour le calcul des lots, retire plus bas
    candidats.push({ deja: palier <= deja, nom: u.name, courriel: email, role: u.role, derniere: _fmtDate(t.date), jours: jours,
                     jamaisConnecte: t.jamaisConnecte, ancien: !!t.ancien, palier: palier, rappel: _libelleRappel(palier), depuis: depuis,
                     vend: String(u.vendeurEmail || '').toLowerCase(), _trace: t.date });
  });

  // Etalement du premier envoi (decision Steve, 2026-09-24) : les clients DEJA inactifs
  // (30 jours et plus) au demarrage sont repartis en lots (INACTIVITE_LOTS_JOURS) ; les
  // clients qui atteignent un palier plus tard suivent le rythme normal. Les lots sont
  // calcules sur TOUS ces clients, deja rappeles ou non, pour que chacun garde son lot.
  var reportes = [];
  var debut = debutSimule || _debutDeploiement();
  if (debut) {
    var finEtalement = debut.getTime() + INACTIVITE_LOTS_JOURS[INACTIVITE_LOTS_JOURS.length - 1] * 24 * 3600 * 1000;
    var arriere = candidats.filter(function (c) { return c._trace.getTime() <= debut.getTime() - INACTIVITE_PALIERS[0] * 24 * 3600 * 1000; })
                           .sort(function (a, b) { return a.courriel < b.courriel ? -1 : 1; });
    if (now.getTime() < finEtalement) {
      arriere.forEach(function (c, i) {
        var lot = i % INACTIVITE_LOTS_JOURS.length;
        var dateLot = new Date(debut.getTime() + INACTIVITE_LOTS_JOURS[lot] * 24 * 3600 * 1000);
        if (now.getTime() < dateLot.getTime()) { c.lot = lot + 1; c.dateLot = _fmtDate(dateLot); c.reporte = true; }
      });
    }
    reportes = candidats.filter(function (c) { return c.reporte && !c.deja; });
    candidats = candidats.filter(function (c) { return !c.reporte; });
  }
  candidats = candidats.filter(function (c) { return !c.deja; });

  var parVendeur = {}, sansVendeur = [];
  candidats.forEach(function (c) {
    if (!c.vend) { sansVendeur.push(c); return; }
    (parVendeur[c.vend] = parVendeur[c.vend] || []).push(c);
  });

  var resume = { vendeurs: [], sansVendeur: sansVendeur, sansTrace: sansTrace, anciens: anciens,
                 dateAncienne: dateAncienne, reportes: reportes, envoyes: 0 };
  Object.keys(parVendeur).sort().forEach(function (vend) {
    var clients = parVendeur[vend].sort(function (a, b) { return b.jours - a.jours; });
    var nomVendeur = vendeurs[vend] || vend;
    resume.vendeurs.push({ vendeur: nomVendeur, courriel: vend, clients: clients });
    if (!envoyer) return;
    var m = _courrielRappel(nomVendeur, clients);
    try {
      _envoyerCourriel(vend, m.sujet, m.texte, m.html, 'Portail e-Trak', { cc: INACTIVITE_COPIE });   // noreply@e-trak.ca (2026-10-20)
      resume.envoyes++;
      var iso = now.toISOString();
      clients.forEach(function (c) {
        PROPS.setProperty('inactivity_notice_' + _cleCourriel(c.courriel), JSON.stringify({ palier: c.palier, date: iso, depuis: c.depuis }));
      });
    } catch (err) {
      Logger.log('Rappel inactivite : echec vers ' + vend + ' : ' + err);
    }
  });
  return resume;
}

function _courrielRappel(nomVendeur, clients) {
  var prenom = String(nomVendeur || '').split(' ')[0] || 'Bonjour';
  var n = clients.length;
  var min = clients.reduce(function (m, c) { return Math.min(m, c.jours); }, Infinity);
  var sujet = 'Portail e-Trak — ' + (n > 1 ? n + ' de vos clients sont inactifs' : 'un de vos clients est inactif') +
              ' depuis ' + (n > 1 ? min + ' jours ou plus' : min + ' jours');
  var dernier = clients.some(function (c) { return c.palier === INACTIVITE_PALIERS[INACTIVITE_PALIERS.length - 1]; });
  var td = '<td style="padding:5px 8px;border:1px solid #d9d9d9">';
  var lignes = clients.map(function (c) {
    var final = c.palier === INACTIVITE_PALIERS[INACTIVITE_PALIERS.length - 1];
    var derniere = c.ancien ? 'Aucune activité connue (compte ancien, compté depuis le ' + c.derniere + ')'
                 : c.jamaisConnecte ? 'Jamais connecté (compte créé le ' + c.derniere + ')' : c.derniere;
    return '<tr>' + td + '<b>' + _html(c.nom) + '</b></td>' +
           td + (c.role === 'dealer' ? 'Dealer' : 'Distributeur') + '</td>' +
           td + _html(c.courriel) + '</td>' +
           td + '<b>' + c.jours + ' jours</b></td>' +
           td + _html(derniere) + '</td>' +
           td + (final ? '<b style="color:#F41C22">' : '') + _html(c.rappel) + (final ? '</b>' : '') + '</td></tr>';
  }).join('');
  var th = '<th style="background:#145090;color:#fff;padding:5px 8px;text-align:left;border:1px solid #145090">';
  // « 30, 60 et 90 jours d'inactivité, puis à 1 an »
  var paliers = INACTIVITE_PALIERS.slice(0, -1).join(', ').replace(/, (\d+)$/, ' et $1') + ' jours d\'inactivité, puis à 1 an';
  var html = '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1A1A1A">' +
    '<p>Bonjour ' + _html(prenom) + ',</p>' +
    '<p>Petit rappel amical : ' + (n > 1 ? 'ces clients, dont vous êtes le vendeur associé, ne se sont pas connectés'
                                        : 'ce client, dont vous êtes le vendeur associé, ne s\'est pas connecté') +
    ' au Portail e-Trak depuis un bon moment. C\'est peut-être une bonne occasion de prendre de leurs nouvelles.</p>' +
    '<table style="border-collapse:collapse;font-size:10pt"><tr>' + th + 'Client</th>' + th + 'Rôle</th>' + th + 'Courriel</th>' +
    th + 'Inactif depuis</th>' + th + 'Dernière activité</th>' + th + 'Rappel</th></tr>' + lignes + '</table>' +
    (dernier ? '<p>Pour les clients marqués <b style="color:#F41C22">Inactif depuis 1 an</b>, nous suggérons de <b>désactiver leur profil</b>, ' +
               'ou de demander sa suppression à un administrateur s\'il n\'est plus client. Vous pouvez le désactiver vous-même dans ' +
               '<b>Portail e-Trak › Mes utilisateurs</b> (cliquez sur le client, puis décochez « Compte actif »). ' +
               'C\'est le dernier courriel automatique à leur sujet.</p>' : '') +
    '<p style="color:#464646;font-size:9pt">Rappels envoyés à ' + paliers + ', puis plus rien tant que le client ne revient pas sur le portail. ' +
    'Portail e-Trak : https://etraksolutions.github.io/portal-machine-V2/</p></div>';
  var texte = 'Bonjour ' + prenom + ',\n\nPetit rappel amical : ' + n + ' client(s) dont vous êtes le vendeur associé ne se sont pas connectés au Portail e-Trak depuis un bon moment :\n\n' +
    clients.map(function (c) {
      return '- ' + c.nom + ' (' + c.courriel + ') : inactif depuis ' + c.jours + ' jours' +
             (c.ancien ? ' (aucune activité connue, compte ancien, compté depuis le ' + c.derniere + ')'
                       : c.jamaisConnecte ? ' (jamais connecté, compte créé le ' + c.derniere + ')' : ' (dernière activité le ' + c.derniere + ')') + ' — ' + c.rappel;
    }).join('\n') +
    (dernier ? '\n\nClients inactifs depuis 1 an : nous suggérons de désactiver leur profil (Portail e-Trak > Mes utilisateurs), ou de demander sa suppression à un administrateur.' : '') +
    '\n\nRappels envoyés à ' + paliers + '.\nPortail e-Trak : https://etraksolutions.github.io/portal-machine-V2/';
  return { sujet: sujet, html: html, texte: texte };
}

/* ---------- A lancer depuis l'editeur Apps Script ---------- */

// Simulation : qui recevrait quoi aujourd'hui. N'envoie rien, ne note rien.
// Avant la mise en service, montre aussi le plan d'etalement comme si on demarrait aujourd'hui.
function apercuRappelsInactivite() {
  var debut = _debutDeploiement();
  var r = rappelsInactivite(false, new Date(), debut || new Date());
  Logger.log((debut ? 'Mise en service le ' + _fmtDate(debut) : 'PAS ENCORE EN SERVICE — plan si on demarre aujourd\'hui') +
             ' | vendeurs a prevenir aujourd\'hui : ' + r.vendeurs.length + ' | clients reportes (lots suivants) : ' + r.reportes.length +
             ' | clients sans vendeur associe : ' + r.sansVendeur.length + ' | comptes anciens sans trace, comptes depuis le ' +
             (r.dateAncienne ? _fmtDate(r.dateAncienne) : '?') + ' : ' + r.anciens + ' | ignores (aucune date de reference) : ' + r.sansTrace);
  var pause = _pauseRappels();
  Logger.log('Copie de chaque rappel : ' + INACTIVITE_COPIE + ' | ' + (pause ? 'EN PAUSE du ' + pause[0] + ' au ' + pause[1] + ' inclus : rien ne part avant' : 'pas de pause en cours'));
  r.vendeurs.forEach(function (v) {
    Logger.log('> AUJOURD\'HUI ' + v.vendeur + ' <' + v.courriel + '> : ' + v.clients.length + ' client(s)');
    v.clients.forEach(function (c) { Logger.log('    - ' + c.nom + ' (' + c.courriel + ') : ' + c.jours + ' j — ' + c.rappel + (c.jamaisConnecte ? ' (jamais connecte)' : '') + (c.ancien ? ' (compte ancien)' : '')); });
  });
  var lots = {};
  r.reportes.forEach(function (c) { (lots[c.lot] = lots[c.lot] || []).push(c); });
  Object.keys(lots).sort().forEach(function (k) {
    Logger.log('> LOT ' + k + ' le ' + lots[k][0].dateLot + ' : ' + lots[k].length + ' client(s)');
    lots[k].forEach(function (c) { Logger.log('    - ' + c.nom + ' (' + c.courriel + ') vendeur ' + (c.vend || 'AUCUN') + ' : ' + c.jours + ' j aujourd\'hui' + (c.ancien ? ' (compte ancien)' : '')); });
  });
  r.sansVendeur.forEach(function (c) { Logger.log('  [sans vendeur] ' + c.nom + ' (' + c.courriel + ') : ' + c.jours + ' j — ' + c.rappel); });
  return r;
}

// Declenche par le minuteur quotidien
function rappelsInactiviteQuotidien() {
  var pause = _pauseRappels();
  if (pause) { Logger.log('Rappels inactivite : en pause du ' + pause[0] + ' au ' + pause[1] + ' inclus, rien envoye.'); return; }
  var r = rappelsInactivite(true);
  Logger.log('Rappels inactivite : ' + r.envoyes + ' courriel(s) envoye(s), ' + r.reportes.length + ' client(s) reporte(s) aux lots suivants.');
}

// Active l'envoi quotidien (remplace un minuteur existant). La date de mise en service
// (depart de l'etalement en lots) n'est posee qu'a la premiere installation.
function installerRappelsInactivite() {
  retirerRappelsInactivite();
  if (!_debutDeploiement()) PROPS.setProperty('inactivite_deploiement', new Date().toISOString());
  if (!PROPS.getProperty('inactivite_date_ancienne')) {
    var da = _dateAncienne();
    if (da) PROPS.setProperty('inactivite_date_ancienne', da.toISOString());
  }
  ScriptApp.newTrigger('rappelsInactiviteQuotidien').timeBased().everyDays(1).atHour(INACTIVITE_HEURE).create();
  Logger.log('Rappels d\'inactivite actives : chaque jour vers ' + INACTIVITE_HEURE + ' h. Mise en service : ' + _fmtDate(_debutDeploiement()) +
             ' (premier envoi etale sur ' + INACTIVITE_LOTS_JOURS[INACTIVITE_LOTS_JOURS.length - 1] + ' jours).');
}

function retirerRappelsInactivite() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'rappelsInactiviteQuotidien') ScriptApp.deleteTrigger(t);
  });
}

/* ---------- Mise a niveau ponctuelle : vendeur associe obligatoire ---------- */
// Tout Dealer / Distributeur sans vendeur associe recoit VENDEUR_PAR_DEFAUT (Simon Tartre).
// apercuVendeurParDefaut() : liste les comptes concernes, ne modifie rien.
// appliquerVendeurParDefaut() : fait la modification (une seule fois suffit).
function _vendeurParDefaut(appliquer) {
  var ok = false;
  try { ok = JSON.parse(PROPS.getProperty('vendeurs_list') || '[]').some(function (v) { return String(v.email || '').toLowerCase() === VENDEUR_PAR_DEFAUT; }); } catch (e) {}
  if (!ok) throw new Error('Vendeur par defaut absent de la liste des vendeurs : ' + VENDEUR_PAR_DEFAUT);
  var lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    var users = _users(), touches = [];
    users.forEach(function (u) {
      if (INACTIVITE_ROLES.indexOf(u.role) >= 0 && !String(u.vendeurEmail || '').trim()) {
        touches.push(u.name + ' <' + (u.email || u.username) + '>' + (u.active === false ? ' (desactive)' : ''));
        if (appliquer) u.vendeurEmail = VENDEUR_PAR_DEFAUT;
      }
    });
    if (appliquer && touches.length) _writeUsers(users);
    return touches;
  } finally { lock.releaseLock(); }
}

function apercuVendeurParDefaut() {
  var t = _vendeurParDefaut(false);
  Logger.log(t.length + ' client(s) sans vendeur associe recevraient ' + VENDEUR_PAR_DEFAUT + ' :');
  t.forEach(function (x) { Logger.log('  - ' + x); });
  return t;
}

function appliquerVendeurParDefaut() {
  var t = _vendeurParDefaut(true);
  Logger.log(t.length + ' client(s) associe(s) a ' + VENDEUR_PAR_DEFAUT + '.');
  t.forEach(function (x) { Logger.log('  - ' + x); });
  return t;
}
