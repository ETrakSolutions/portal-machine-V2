// ============================================
// e-Trak Portal — Soumission Page Logic
// ============================================

const API_URL = window.PORTAL_API_URL;  // #32 : centralise dans js/config.js (charge avant)
let salesEmails = [];
let machinesData = {};
let currentUser = null;
let vendeursList = [];

// Codes produits par option/combinaison
var OPTION_CODES = {
    // Limiteur seul
    'Limiteur Hauteur': '1500-0000 / 1500-0001',
    'Limiteur Rotation': '1500-0000 / 1500-0002',
    'Limiteur Hauteur + Rotation': '1500-0000 / 1500-0001 / 1500-0002',
    'Limiteur Multi-axe': '1500-0005',
    // IDC seul
    'IDC': '1000-0400',
    // Limiteur + IDC
    'Limiteur Hauteur / IDC': '1500-0000 / 1500-0001 / 1000-0004',
    'Limiteur Rotation / IDC': '1500-0000 / 1500-0002 / 1000-0004',
    'Limiteur Hauteur + Rotation / IDC': '1500-0000 / 1500-0001 / 1500-0002 / 1000-0004',
    'Limiteur Multi-axe / IDC': '1500-0005 / 1000-0004',
    // Creusage
    'Systeme de creusage 2D': '1100-0007',
    // Camera
    'Camera Recul': '1300-0001',
    'Camera Recul + capteur': '1300-0012',
    'Camera Quad': '1300-0003',
    'Camera 360': '1300-0004',
    'Camera 360 (6 cameras)': '1300-0005'
};

// Balance : produits derriere chaque sous-option. Deux groupes exclusifs — le
// modele de balance, puis l'imprimante. La Scale Lite est reservee au tracteur
// et n'a pas d'imprimante : avec cabine 1200-0020, sans cabine 1200-0023
// (ajoutee par Jacquot le 2026-10-16).
// Balance Scale Pro (ancien nom : ST-7) : on ne vend plus que la balance loader 1200-0010. La balance en
// valise 1200-0011 est retiree du portail (decision de Steve, 2026-09-30).
var BALANCE_PRODUITS = {
    'Balance loader':       { code: '1200-0010', desc: 'Balance loader' },
    'Imprimante thermique': { code: '1200-0014', desc: 'Imprimante thermique' },
    'Imprimante carbone':   { code: '1200-0015', desc: 'Imprimante carbone' },
    'Scale Lite avec cabine': { code: '1200-0020', desc: 'Balance Scale-Lite pour tracteur avec cabine' },
    'Scale Lite sans cabine': { code: '1200-0023', desc: 'Balance Scale-Lite pour tracteur sans cabine' }
};
// Loader HITACHI : l'imprimante thermique est la Z01B-0072 (support tablette et imprimante
// pour loader Hitachi), au meme prix, et non la 1200-0014 (Steve, 2026-12-01).
var IMP_THERM_HITACHI = { code: 'Z01B-0072', desc: 'Support tablette et imprimante thermique (loader Hitachi)' };
function produitBalance(nom) {
    if (nom === 'Imprimante thermique' && typeof selectType !== 'undefined' && selectType && selectType.value === 'Loader' &&
        typeof selectFabricant !== 'undefined' && selectFabricant && /hitachi/i.test(selectFabricant.value || '')) return IMP_THERM_HITACHI;
    return BALANCE_PRODUITS[nom];
}

// Load option codes from API (override defaults)
(function() {
    fetch(API_URL + '?action=get&key=soumission_option_codes')
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (data && data.value) {
                var arr = null;
                try { arr = JSON.parse(data.value); } catch (e) { arr = null; }
                if (Array.isArray(arr)) {
                    arr.forEach(function(item) {
                        if (item.name && item.codes) OPTION_CODES[item.name] = item.codes;
                    });
                }
            }
        })
        .catch(function() {}); // Keep defaults on error
})();

// Valeur sentinelle du type « sans machine ». Volontairement impossible a
// confondre avec un vrai type : elle ne doit jamais servir de cle dans
// machinesData, et tout code qui indexe la base doit sortir avant.
const SANS_MACHINE = '__sans_machine__';
// Fabricant absent de la BD : ouvre la demande d'ajout (voir doFabChange).
const OTHER_FAB = '__OTHER_FAB__';
// Type « Chariot élévateur » (Steve, 2026-11-12, APERÇU) : comme « Autre machine », sans
// fabricant, modèle ni année ; seule la caméra de lift (js/camera-chariot.js) est offerte.
const CHARIOT = '__chariot__';
function estChariot() { return !!selectType && selectType.value === CHARIOT; }
function estSansMachine() { return !!selectType && (selectType.value === SANS_MACHINE || selectType.value === CHARIOT); }
// APERÇU (Steve, 2026-11-11) : comptes qui voient les nouveautés pas encore lancées
// (ex. « Équipement : Chariot élévateur / Grue » de la caméra sans machine). Pour
// lancer une nouveauté à tous, retirer sa condition estApercu(), pas vider cette liste.
var APERCU_COMPTES = ['steve@gryb.ca', 'jcaron@gryb.com'];  // Jacquot ajoute le 2026-11-12 (Steve)
function estApercu() { return APERCU_COMPTES.indexOf(courrielUtilisateur()) !== -1; }

const selectType = document.getElementById('select-type');
const selectFabricant = document.getElementById('select-fabricant');
const selectAnnee = document.getElementById('select-annee');
const selectModele = document.getElementById('select-modele');
const btnReset = document.getElementById('btn-reset');
const optionsSection = document.getElementById('options-section');
const emptyState = document.getElementById('empty-state');
// Panier multi-machines : machines deja ajoutees a la soumission (voir PANIER plus bas).
// Charge ici, avant le reste, parce que showOptions() le consulte des le premier affichage.
var PANIER_CLE = 'soumission_panier_v1';
var panier = (function () {
    try { var p = JSON.parse(sessionStorage.getItem(PANIER_CLE)); return Array.isArray(p) ? p : []; }
    catch (e) { return []; }
})();
function panierActif() { return panier.length > 0; }

// Restore user session
var saved = localStorage.getItem('portal_user');
if (saved) {
    try { currentUser = JSON.parse(saved); } catch(e) {}
}
// Load full user profile from API (to get vendeurEmail)
// Action authentifiee 'listusers' (token de session) : retourne la liste sans mots de passe.
fetch(API_URL, {
    method: 'POST',
    headers: {'Content-Type': 'text/plain'},
    body: JSON.stringify({ action: 'listusers', token: (currentUser && currentUser.token) || '' })
})
    .then(function(r) { return r.json(); })
    .then(function(data) {
        if (Array.isArray(data.users) && currentUser) {
            var fullUser = data.users.find(function(u) { return u.email && currentUser.username && u.email.toLowerCase() === currentUser.username.toLowerCase(); });
            if (fullUser && fullUser.vendeurEmail) {
                currentUser.vendeurEmail = fullUser.vendeurEmail;
            }
            // Devise du compte (Administrateur > Modifier) : relue au serveur, la session
            // locale peut dater d'avant le reglage.
            if (fullUser && String(fullUser.devise || '') !== String(currentUser.devise || '')) {
                currentUser.devise = fullUser.devise || '';
                try { localStorage.setItem('portal_user', JSON.stringify(currentUser)); } catch (e) {}
                if (!panierActif() && typeof initDevise === 'function') {
                    initDevise();
                    try { updateSelectedSummary(); } catch (e) {}
                }
            }
        }
    })
    .catch(function() {});

// ---- INVENTAIRE (quantite en main, Epicor ETRAK / entrepot ETRAK) ----
// Le serveur decide qui le voit (permission « Inventaire » par role) : un role non
// autorise recoit 'forbidden' et n'a jamais les chiffres dans son navigateur.
// Photo { updated, company, warehouse, qty:{ PN: quantite } } ecrite par
// scripts/sync_inventaire_epicor.py. null = pas d'acces ou pas encore de photo.
var INVENTAIRE = null;

function fmtQteInventaire(q) {
    var n = Math.round(q * 100) / 100;
    return n.toLocaleString(i18n.getLang && i18n.getLang() === 'en' ? 'en-CA' : 'fr-CA');
}

function escAttrInv(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Pastille : vert = en stock (quantite reelle), rouge = pas en stock (0).
function badgeInventaire(q, titre) {
    var enStock = q > 0;
    var fg = enStock ? '#3ddc84' : '#ff6b6b';
    var bg = enStock ? 'rgba(46,204,113,0.16)' : 'rgba(231,76,60,0.18)';
    return '<span class="inv-badge ' + (enStock ? 'inv-ok' : 'inv-zero') + '"' +
        (titre ? ' title="' + escAttrInv(titre) + '"' : '') +
        ' style="display:inline-flex;align-items:center;gap:4px;padding:1px 9px;border-radius:999px;' +
        'background:' + bg + ';color:' + fg + ';font-weight:600;font-size:0.8rem;line-height:1.5">' +
        '<span style="font-size:0.6rem">&#9679;</span>' + fmtQteInventaire(enStock ? q : 0) + '</span>';
}

function libelleMajInventaire() {
    var d = INVENTAIRE && INVENTAIRE.updated ? new Date(INVENTAIRE.updated) : null;
    var quand = (d && !isNaN(d)) ? d.toLocaleString(i18n.getLang && i18n.getLang() === 'en' ? 'en-CA' : 'fr-CA',
        { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '?';
    return i18n.t('soum.inv_updated', { date: quand, wh: (INVENTAIRE && INVENTAIRE.warehouse) || 'ETRAK' });
}

function chargerInventaire() {
    if (!currentUser || !currentUser.token) return;
    fetch(API_URL, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain'},
        body: JSON.stringify({ action: 'getinventory', token: currentUser.token })
    })
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (!data || !data.ok || !data.inventory || !data.inventory.qty) return;
            INVENTAIRE = data.inventory;
            try { updateSelectedSummary(); } catch (e) {}
        })
        .catch(function() {});
}
chargerInventaire();

// Load emails
fetch(API_URL + '?action=get&key=sales_emails')
    .then(function(r) { return r.json(); })
    .then(function(data) {
        if (data.value) {
            try { salesEmails = JSON.parse(data.value); } catch(e) {}
        }
    })
    .catch(function() {});

// Load vendeurs list
fetch(API_URL + '?action=get&key=vendeurs_list')
    .then(function(r) { return r.json(); })
    .then(function(data) {
        if (data.value) {
            try { vendeursList = JSON.parse(data.value); } catch(e) {}
        }
        var sel = document.getElementById('soumission-vendeur');
        if (sel) {
            vendeursList.forEach(function(v) {
                var opt = document.createElement('option');
                opt.value = v.email;
                opt.textContent = v.name;
                sel.appendChild(opt);
            });
        }
        poserBoiteVendeur();
    })
    .catch(function() {});

// Load machines data immediately — don't wait for API
var allowedTypes = null; // null = all types allowed

// Option B : machines.json (specs de base) + overrides.json (_bom/_notes), fusionnes en memoire.
function applyOverrides(machines, ov) {
    if (!ov) return machines;
    for (var t in ov) { for (var f in ov[t]) { for (var y in ov[t][f]) { for (var m in ov[t][f][y]) {
        var o = ov[t][f][y][m];
        var e = machines[t] && machines[t][f] && machines[t][f][y] && machines[t][f][y][m];
        if (e && o) { if (o._bom !== undefined) e._bom = o._bom; if (o._notes !== undefined) e._notes = o._notes; if (o._warning !== undefined) e._warning = o._warning;
                      if (o._notes_en !== undefined) e._notes_en = o._notes_en; if (o._warning_en !== undefined) e._warning_en = o._warning_en; }
    }}}}
    return machines;
}
Promise.all([
    fetch('data/machines.json', { cache: 'no-cache' }).then(function(res) { return res.json(); }),
    window.loadMergedOverrides()   // 8 fichiers par type + repli data/overrides.json
])
    .then(function(res) {
        machinesData = applyOverrides(res[0], res[1]);
        populateTypes(); // Show all types right away
    })
    .catch(function(err) { console.error('Erreur chargement donnees:', err); });

// Prix (price list) : code produit -> { item, install, installCode }.
// Remis par le SERVEUR a une vraie session dont le role a acces a la Soumission
// (decision Jacquot, 2026-09-25) : l'ancien data/prices.json etait public. L'invite
// du code QR n'a pas de session serveur -> aucun prix, et la mention du compte.
var priceData = {};
var prixRecus = false;
function chargerPrix() {
    if (!currentUser || !currentUser.token || currentUser.isGuest) return;
    fetch(API_URL, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain'},
        body: JSON.stringify({ action: 'getprices', token: currentUser.token })
    })
        .then(function(r) { return r.json(); })
        .then(function(d) {
            if (!d || !d.ok || !d.prices) return;
            priceData = d.prices; prixRecus = true;
            try { majDevise(); } catch (e) {}
            majPrixCameras();
            try { updateSelectedSummary(); } catch (e) {}
        })
        .catch(function() {});
}
chargerPrix();
document.addEventListener('DOMContentLoaded', function () { try { initDevise(); } catch (e) {} });
if (document.readyState !== 'loading') { try { initDevise(); } catch (e) {} }
// Codes tarifes SANS montants (public) : dit seulement quels codes ont une pose.
// Sert a poser la question « Installation par e-Trak ? » meme sans prix (invite).
var PRICE_CODES = {};
fetch('data/price-codes.json', { cache: 'no-cache' }).then(function(r) { return r.json(); })
    .then(function(d) { PRICE_CODES = d || {}; try { updateSelectedSummary(); } catch (e) {} })
    .catch(function() {});
function sansAccesPrix() { return !currentUser || !currentUser.token || !!currentUser.isGuest; }
// DEVISE (Jacquot, 2026-11-16) : soumission en CAD ou en USD.
//  - USD = colonne « Retail price (US $) » de la liste (champ itemUS remis par le serveur) ;
//    la liste US n'a AUCUN prix d'installation : en USD, e-Trak n'installe pas (le
//    distributeur installe), donc ni question d'installation ni ligne de pose.
//  - Un code sans itemUS n'est pas offert en USD (aucun depuis le 2026-11-17) ; tarifUSEleve =
//    note « droits de douane US eleves » (cameras converties au taux de la liste).
//  - Compte marque devise:'USD' (Administrateur > Modifier) = USD par defaut ; un dealer
//    ou distributeur ne voit pas le bouton et reste dans la devise de son compte.
//  - Le panier garde des montants deja calcules : on ne change pas de devise tant
//    qu'il contient une machine (le bouton est grise).
var DEVISE = 'CAD';
function deviseUSD() { return DEVISE === 'USD'; }
function deviseCompte() { return (currentUser && String(currentUser.devise || '').toUpperCase() === 'USD') ? 'USD' : 'CAD'; }
function deviseChoixLibre() {
    return !!(currentUser && currentUser.token && !currentUser.isGuest &&
              ['dealer', 'distributeur'].indexOf(currentUser.role) < 0);
}
function priceFor(code) {
    var p = priceData[code] || { item: null, install: null };
    if (!deviseUSD()) return p;
    var us = (typeof p.itemUS === 'number') ? p.itemUS : (p.item === 0 ? 0 : null);
    return { item: us, install: null, installCode: null, tarifUSEleve: !!p.tarifUSEleve,
             horsUSD: typeof p.item === 'number' && p.item !== 0 && us === null };
}
// Montants : toujours 2 decimales (1 320,00 $, 1 032,50 $ ; Steve, 2026-11-12).
function fmtPrice(v) {
    if (v === null || v === undefined) return '—';
    var n = Number(v);
    // Toujours les cents (Steve, 2026-11-12) : « 511,00 $ » et non « 511 $ ».
    return n.toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (deviseUSD() ? ' $ US' : ' $');
}
// Codes des lignes soumis a des droits de douane US eleves (note en USD seulement).
function codesTarifUS(lignes) {
    if (!deviseUSD()) return [];
    var vus = {};
    (lignes || []).forEach(function (l) { if (l.code && priceFor(l.code).tarifUSEleve) vus[l.code] = 1; });
    return Object.keys(vus);
}
// Texte du courriel : devise et notes US. Vide en CAD (courriel inchange).
function texteDevise(lignes, devise) {
    if (devise !== 'USD') return '';
    var t = i18n.t('devise.email_usd') + '\n';
    var c = codesTarifUS(lignes);
    if (c.length) t += i18n.t('devise.tarif_eleve', { codes: c.join(', ') }) + '\n';
    return t;
}
// Bouton CAD / USD en tete de page. Rafraichit tout ce qui affiche un prix.
function majDevise() {
    var box = document.getElementById('devise-box');
    if (!box) return;
    var prix = !sansAccesPrix();
    box.style.display = prix ? '' : 'none';
    var libre = deviseChoixLibre();
    var verrou = panierActif();
    box.querySelectorAll('button[data-devise]').forEach(function (b) {
        var actif = b.getAttribute('data-devise') === DEVISE;
        b.classList.toggle('actif', actif);
        b.setAttribute('aria-pressed', actif ? 'true' : 'false');
        b.style.display = (libre || actif) ? '' : 'none';
        b.disabled = !libre || (verrou && !actif);
        b.title = (libre && verrou && !actif) ? i18n.t('devise.verrou_panier') : '';
    });
    var note = document.getElementById('devise-note');
    if (note) note.hidden = !deviseUSD();
}
function changerDevise(d) {
    if (d !== 'CAD' && d !== 'USD') return;
    if (!deviseChoixLibre() || panierActif() || d === DEVISE) return;
    DEVISE = d;
    // La reponse a « Installation par e-Trak ? » ne vaut plus : on la retire en USD.
    if (deviseUSD()) document.querySelectorAll('input[name="install-etrak"]').forEach(function (r) { r.checked = false; });
    majDevise();
    try { updateSelectedSummary(); } catch (e) {}
    majPrixCameras();
}
document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('#devise-box button[data-devise]');
    if (b) changerDevise(b.getAttribute('data-devise'));
});
// Prix et options des cameras (grue, chariot) : l'option aimants n'existe pas en USD.
function majPrixCameras() {
    try { if (window.grueMajPrix) window.grueMajPrix(); } catch (e) {}
    try { if (window.chariotMaj) window.chariotMaj(); } catch (e) {}
}
function initDevise() {
    // Panier deja rempli (retour sur la page) : sa devise l'emporte.
    var dp = panier.length && panier[0].photo && panier[0].photo.devise;
    DEVISE = (dp === 'USD' || dp === 'CAD') ? dp : deviseCompte();
    majDevise();
}

// PRIX A VALIDER (Jacquot, 2026-10-08) : un code de nacelle (1500-09xx) dont le prix
// n'est pas encore fixe — le reel 15 m 1500-0915 d'abord, puis les codes que Steve cree
// dans Epicor. La ligne affiche « Prix a valider » et AUCUN total ne sort (ecran, panier,
// courriel) tant qu'une telle ligne est presente : un total partiel se lirait comme le
// prix complet. Limite aux nacelles (decision du meme jour) : ailleurs, une ligne sans
// prix (harnais Z03B, lignes _custom) garde son « — » et le total reste affiche.
// Caméra de grue (Steve, 2026-11-11) : meme regle pour ses codes (window.GRUE_CODES,
// js/camera-grue.js) tant que leur prix n'est pas dans la liste de prix.
function prixAValider(code) {
    var _grue = (window.GRUE_CODES || []).concat(window.CHARIOT_CODES || []).indexOf(String(code || '')) >= 0;
    if (!_grue && !/^1500-09\d\d$/.test(String(code || ''))) return false;
    if (PRICE_CODES[code]) return false;
    var p = priceFor(code);
    return typeof p.item !== 'number' && typeof p.install !== 'number';
}

// Filigrane anti-partage : le nom (+ courriel) du user connecte est repete en
// diagonale, en fond du tableau de prix. Dissuade la diffusion d'une capture
// d'ecran de nos prix : l'identite de la personne qui l'a prise reste visible.
function watermarkLabel() {
    // Source de verite = la session stockee a la connexion (robuste meme si la
    // variable currentUser n'a pas encore ete peuplee). Repli sur currentUser.
    var u = null;
    try { u = JSON.parse(localStorage.getItem('portal_user')); } catch (e) {}
    if (!u || (!u.name && !u.email && !u.username)) u = currentUser || {};
    var name = (u.name || '').trim();
    var mail = (u.email || u.username || '').trim();
    if (name && mail) return name + '  ·  ' + mail;
    return name || mail || i18n.t('common.confidential');
}
function watermarkBg() {
    var txt = watermarkLabel().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // Tuile resserree : le nom se repete plus souvent et reste lisible meme quand
    // le tableau ne compte qu'une ou deux lignes.
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="52">' +
        '<text x="4" y="34" transform="rotate(-22 150 26)" ' +
        'font-family="Inter, Arial, sans-serif" font-size="12" font-weight="600" ' +
        'fill="#ffffff" fill-opacity="0.16">' + txt + '</text></svg>';
    return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")';
}

// Rafraichissement transparent : data-refresh.js appelle ceci quand overrides.json change.
// Met a jour les donnees + l'override de la machine selectionnee SANS toucher au formulaire (options en cours).
window.__onOverridesChanged = function(ov) {
    applyOverrides(machinesData, ov);
    var t = selectType && selectType.value, f = selectFabricant && selectFabricant.value,
        a = selectAnnee && selectAnnee.value, m = selectModele && selectModele.value;
    if (t && f && a && m) {
        try {
            var e = machinesData[t] && machinesData[t][f] && machinesData[t][f][a] && machinesData[t][f][a][m];
            var o = (ov[t] && ov[t][f] && ov[t][f][a] && ov[t][f][a][m]) || {};
            if (e) { if (o._bom !== undefined) e._bom = o._bom; else delete e._bom;
                     if (o._notes !== undefined) e._notes = o._notes; else delete e._notes;
                     if (o._warning !== undefined) e._warning = o._warning; else delete e._warning;
                     if (o._notes_en !== undefined) e._notes_en = o._notes_en; else delete e._notes_en;
                     if (o._warning_en !== undefined) e._warning_en = o._warning_en; else delete e._warning_en; }
        } catch (err) {}
        try { loadBomOverrides(f, m, a); loadNotesForModel(f, m, a); } catch (e) {}  // rafraichit kit/notes, pas le formulaire
    }
};

// Load allowed types in parallel — re-filter if API returns restrictions
fetch(API_URL + '?action=get&key=soumission_allowed_types')
    .then(function(r) { return r.json(); })
    .then(function(data) {
        if (data.value) {
            try {
                var parsed = JSON.parse(data.value);
                if (parsed && parsed.length > 0) {
                    allowedTypes = parsed;
                    // Re-populate with filter applied — PRESERVE la selection en cours
                    // (sinon, si l'utilisateur a deja choisi un type avant le retour de ce fetch,
                    //  la reconstruction du menu effaçait sa selection -> cascade cassee)
                    var _prevType = selectType.value;
                    while (selectType.options.length > 1) selectType.remove(1);
                    populateTypes();
                    if (_prevType) {
                        selectType.value = _prevType;
                        if (selectType.value !== _prevType) {
                            // le type choisi n'est pas dans la liste autorisee -> on repart a zero proprement
                            try { resetFrom('fabricant'); } catch (e) {}
                        }
                    }
                }
            } catch(e) {}
        }
    })
    .catch(function() {});

function populateTypes() {
    // Meme ordre que la tuile Base de donnees : Excavatrice + Pompe a Beton en tete, reste alphabetique.
    const TYPE_ORDER_PRIORITY = ['Excavatrice', 'Pompe a Beton'];
    const _all = Object.keys(machinesData);
    const types = TYPE_ORDER_PRIORITY.filter(t => _all.indexOf(t) >= 0)
        .concat(_all.filter(t => TYPE_ORDER_PRIORITY.indexOf(t) < 0).sort());
    types.forEach(type => {
        // Filter by allowed types (if configured)
        if (allowedTypes && allowedTypes.length > 0 && allowedTypes.indexOf(type) === -1) return;
        const opt = document.createElement('option');
        opt.value = type;
        opt.textContent = (typeof i18n !== 'undefined') ? i18n.t('type.' + type) : type;
        selectType.appendChild(opt);
    });

    // « Sans machine », en DERNIER : c'est une sortie de secours, pas un type de
    // machine. Un distributeur qui achete une camera pour un lift, un camion benne
    // ou une betonniere n'a aucune machine a choisir ici — avant, il devait en
    // inventer une, ce qui salissait la soumission et la donnee.
    // Chariot élévateur : offert à tous depuis le 2026-11-16 (Steve) ; aperçu avant.
    {
        const optCh = document.createElement('option');
        optCh.value = CHARIOT;
        optCh.textContent = (typeof i18n !== 'undefined') ? i18n.t('type.' + CHARIOT) : 'Chariot élévateur';
        selectType.appendChild(optCh);
    }
    const optSM = document.createElement('option');
    optSM.value = SANS_MACHINE;
    optSM.textContent = (typeof i18n !== 'undefined')
        ? i18n.t('soumission.sans_machine') : 'Sans machine (autre equipement)';
    selectType.appendChild(optSM);
}

// Check if user has manually selected any options (not just auto-displayed obligatory items)
function hasActiveOptions() {
    var anyLim = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
    var anyIDC = document.querySelector('[data-option="Indicateur de charge"].active');
    var anyCreus = document.querySelector('#toggle-creusage input:checked');
    var anyCam = document.querySelector('#toggle-camera input:checked:not([name="camera-equip"])')
              || (window.grueActive && window.grueActive()) || (window.chariotActive && window.chariotActive());
    var anyGodet = document.querySelector('#toggle-godet-avant.active');
    return !!(anyLim || anyIDC || anyCreus || anyCam || anyGodet);
}

// Valeur de chaque selecteur au dernier changement ACCEPTE. Sert a « Annuler » :
// sans elle, le selecteur gardait le nouveau choix alors que la page restait sur
// l'ancienne machine (ecran S-65 XC, pieces de la Z-45 XC ; HIAB X-HiPro 362 avec
// la piece 1500-0321 du Hiab 192). Constate par Jacquot le 2026-09-28.
function memoriserSelection() {
    [selectType, selectFabricant, selectModele, selectAnnee].forEach(function (s) {
        if (s) s.dataset.prev = s.value;
    });
}
// Show HTML modal for reset confirmation, call onConfirm if accepted.
// selectEl : le selecteur qui a declenche la demande ; « Annuler » le remet a sa
// valeur precedente pour que l'ecran reste coherent avec la machine chargee.
function confirmReset(onConfirm, selectEl) {
    var modal = document.getElementById('modal-reset');
    if (!modal) { onConfirm(); memoriserSelection(); return; }
    modal.style.display = 'flex';
    document.getElementById('modal-reset-cancel').onclick = function() {
        modal.style.display = 'none';
        if (selectEl && selectEl.dataset.prev !== undefined) selectEl.value = selectEl.dataset.prev;
    };
    document.getElementById('modal-reset-confirm').onclick = function() { modal.style.display = 'none'; onConfirm(); memoriserSelection(); };
}

// Cascading selects
// Bascule l'affichage entre le mode machine (cascade a 4 selecteurs) et le mode
// sans machine (un champ libre). Une seule fonction pour les deux sens : deux
// fonctions symetriques finissent toujours par diverger.
function afficherModeSansMachine(actif) {
    ['select-fabricant', 'select-modele', 'select-annee'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && el.closest('.selector-group')) el.closest('.selector-group').style.display = actif ? 'none' : '';
    });
    var box = document.getElementById('sans-machine-box');
    if (box) box.style.display = actif ? '' : 'none';
    var qte = document.getElementById('cam-qte-box');
    if (qte) qte.style.display = actif ? '' : 'none';
    // UNE seule quantite a remplir sans machine (Jacquot, 2026-12-01) : le « Nombre
    // d'unites » ne multiplie rien ici (chaque camera porte sa quantite, decision de
    // Steve du 2026-09-29), mais il etait affiche ET obligatoire a cote de la
    // « Quantite » de la camera. Un vendeur qui mettait 3 unites et laissait la
    // quantite a 1 envoyait 1 camera a Epicor, alors que le panier et le courriel
    // annoncaient « 3 × ». On le cache et on le vide : unitesMachine() vaut alors 1.
    var nbBox = document.querySelector('.unites-machine');
    if (nbBox) nbBox.style.display = actif ? 'none' : '';
    var nbIn = document.getElementById('soumission-nb-systemes');
    if (nbIn && actif) { nbIn.value = ''; nbIn.style.borderColor = ''; }
    majCamEquip(selectType ? selectType.value : '');
    // Chariot élévateur : description facultative ; Autre machine : obligatoire.
    var eqLab = document.querySelector('label[for="soumission-equipement"]');
    var eqIn = document.getElementById('soumission-equipement');
    if (eqLab && typeof i18n !== 'undefined') {
        var kL = estChariot() ? 'soumission.equipement_chariot' : 'soumission.equipement';
        eqLab.setAttribute('data-i18n', kL); eqLab.textContent = i18n.t(kL);
    }
    if (eqIn && typeof i18n !== 'undefined') {
        var kP = estChariot() ? 'soumission.equipement_chariot_placeholder' : 'soumission.equipement_placeholder';
        eqIn.setAttribute('data-i18n-placeholder', kP); eqIn.placeholder = i18n.t(kP);
    }
    // La question « Installation par e-Trak ? » ne depend PLUS du mode : elle est
    // posee sur toute soumission (2026-09-02) et vit au-dessus du tableau de prix.
    // C'est updateSelectedSummary qui l'affiche, selon qu'il y ait ou non quelque
    // chose a installer dans la selection.
    var specs = document.getElementById('specs-section');
    if (specs && actif) specs.style.display = 'none';
    if (!actif) {
        var eq = document.getElementById('soumission-equipement');
        if (eq) eq.value = '';
        var q = document.getElementById('cam-qte');
        if (q) q.value = '1';
        // La reponse a « Installation par e-Trak ? » n'est PLUS remise a blanc ici :
        // la boite est visible en tout mode, donc une reponse ne peut plus agir en
        // cachette. L'effacer ferait perdre un choix deja pose a l'ecran.
    }
}

// La reponse et la quantite changent le PRIX : il faut redessiner le tableau,
// pas seulement retenir l'etat.
// ⚠️ NE PAS se fier a DOMContentLoaded seul : ce fichier est charge en FIN de page,
// donc l'evenement est deja passe quand il s'execute et l'ecouteur ne s'attachait
// jamais. Symptome observe le 2026-09-01 : cocher « Oui » ne rajoutait pas
// l'installation au tableau — et « Non » paraissait fonctionner, puisqu'il n'y
// avait jamais eu d'installation a retirer.
(function brancherRecalcul() {
    var poser = function () {
        var redessiner = function () {
            if (typeof updateSelectedSummary === 'function') updateSelectedSummary();
        };
        var q = document.getElementById('cam-qte');
        if (q) q.addEventListener('change', redessiner);
        document.querySelectorAll('input[name="install-etrak"]')
                .forEach(function (r) { r.addEventListener('change', redessiner); });
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', poser);
    } else {
        poser();
    }
})();

// ===========================================================================
// Courriel du client final (dealer / distributeur)
// ---------------------------------------------------------------------------
// Un distributeur vend a un client final qu'e-Trak ne connait pas. Le nom de
// l'entreprise etait deja demande; l'adresse manquait, donc personne chez e-Trak
// ne pouvait joindre ce client sans repasser par le distributeur.
//
// ⚠️ C'est une DONNEE de la demande, PAS un destinataire. Le courriel de
// soumission porte les totaux e-Trak (voir la ligne « email.total_parts ») :
// mettre le client du distributeur en copie lui montrerait la marge de son
// fournisseur. Et comme l'envoi passe par un mailto:, il n'y a qu'un seul corps
// de message — impossible d'en envoyer une version sans prix au client et une
// version avec prix a e-Trak. Le champ reste donc informatif.
// ===========================================================================
var COURRIEL_CLIENT_ROLES = ['dealer', 'distributeur'];

function estRoleAvecClientFinal() {
    var r = (currentUser && currentUser.role) ? String(currentUser.role).toLowerCase() : '';
    return COURRIEL_CLIENT_ROLES.indexOf(r) !== -1;
}

// Volontairement permissif : on ecarte les fautes de frappe evidentes, pas les
// adresses exotiques mais legitimes. Un filtre trop strict bloquerait un envoi
// pour une adresse qui marche.
function courrielClientValide() {
    var el = document.getElementById('soumission-client-email');
    var v = el ? (el.value || '').trim() : '';
    if (!v) return true;                       // facultatif
    return /^[^\s@,;]+@[^\s@,;.]+(\.[^\s@,;.]+)+$/.test(v);
}

function valeurCourrielClient() {
    if (!estRoleAvecClientFinal()) return '';
    var el = document.getElementById('soumission-client-email');
    return el ? (el.value || '').trim() : '';
}

// ===========================================================================
// Vendeur destinataire de la demande (decision Steve, 2026-09-28) : seul le
// vendeur CONCERNE recoit la demande, les autres vendeurs de la liste « Vendeurs »
// sont retires des destinataires. Les autres adresses de vente (non vendeurs)
// restent toujours.
//  - un vendeur fait la demande        -> lui-meme ;
//  - un client (dealer/distributeur)    -> son vendeur associe (sans vendeur :
//                                          liste inchangee, cas corrige par la
//                                          mise a niveau « vendeur par defaut ») ;
//  - un employe qui n'est pas vendeur   -> le vendeur qu'il choisit (obligatoire).
// ===========================================================================
function courrielUtilisateur() {
    return String((currentUser && (currentUser.email || currentUser.username)) || '').trim().toLowerCase();
}

function estVendeurListe(email) {
    var e = String(email || '').trim().toLowerCase();
    return !!e && vendeursList.some(function (v) { return String(v.email || '').trim().toLowerCase() === e; });
}

function doitChoisirVendeur() {
    return !!currentUser && !estRoleAvecClientFinal() && !estVendeurListe(courrielUtilisateur()) && vendeursList.length > 0;
}

// Courriel du vendeur concerne, ou '' si on ne filtre pas
function vendeurDestinataire() {
    var moi = courrielUtilisateur();
    if (estVendeurListe(moi)) return moi;
    if (estRoleAvecClientFinal()) return String((currentUser && currentUser.vendeurEmail) || '').trim().toLowerCase();
    var sel = document.getElementById('soumission-vendeur');
    return sel ? String(sel.value || '').trim().toLowerCase() : '';
}

// Retire des destinataires les vendeurs autres que « cible » (liste inchangee si cible vide)
function filtrerVendeurs(adresses, cible) {
    if (!cible) return adresses;
    return adresses.filter(function (a) {
        var e = String(a || '').trim().toLowerCase();
        return !estVendeurListe(e) || e === cible;
    });
}

function poserBoiteVendeur() {
    var box = document.getElementById('soumission-vendeur-box');
    if (box) box.style.display = doitChoisirVendeur() ? '' : 'none';
}

(function brancherCourrielClient() {
    var poser = function () {
        var box = document.getElementById('soumission-client-email-box');
        if (!box) return;
        box.style.display = estRoleAvecClientFinal() ? '' : 'none';
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', poser);
    } else {
        poser();
    }
})();

function doTypeChange() {
    resetFrom('fabricant');
    const type = selectType.value;

    // Sans machine : on court-circuite toute la cascade. Rien ici ne doit indexer
    // machinesData avec cette valeur — elle n'y existe pas.
    if (type === SANS_MACHINE || type === CHARIOT) {
        afficherModeSansMachine(true);
        applyTypeRestrictions(type);
        optionsSection.style.display = 'block';
        emptyState.style.display = 'none';
        var _sb = document.getElementById('soumission-submit'); if (_sb) _sb.style.display = '';
        var titleEl = document.getElementById('options-title');
        if (titleEl) titleEl.textContent = i18n.t(type === CHARIOT ? 'soumission.options_chariot' : 'soumission.options_sans_machine');
        var descEl = document.getElementById('options-machine-desc');
        if (descEl) descEl.textContent = i18n.t(type === CHARIOT ? 'soumission.options_chariot_desc' : 'soumission.options_sans_machine_desc');
        btnReset.style.display = 'inline-block';
        return;
    }

    afficherModeSansMachine(false);
    if (!type) return;
    const fabricants = Object.keys(machinesData[type]).filter(f => f.charAt(0) !== '_').sort();
    fabricants.forEach(fab => {
        const opt = document.createElement('option');
        opt.value = fab;
        opt.textContent = fab;
        selectFabricant.appendChild(opt);
    });
    // « Fabricant non repertorie » : sans lui, une machine d'un fabricant absent de
    // la BD ne pouvait meme pas etre demandee (Robert, 2026-09-25). Meme principe
    // que « Autre modele » plus bas : on n'invente pas de fiche, on DEMANDE l'ajout.
    const optAutreFab = document.createElement('option');
    optAutreFab.value = OTHER_FAB;
    optAutreFab.textContent = (typeof i18n !== 'undefined') ? i18n.t('soum.other_fab') : '\u2295 Ajout fabricant non repertorie';
    optAutreFab.style.fontStyle = 'italic';
    selectFabricant.appendChild(optAutreFab);
    selectFabricant.disabled = false;
    btnReset.style.display = 'inline-block';
}
selectType.addEventListener('change', () => {
    if (hasActiveOptions()) { confirmReset(doTypeChange, selectType); } else { doTypeChange(); memoriserSelection(); }
});

function doFabChange() {
    resetFrom('annee');
    const type = selectType.value;
    const fab = selectFabricant.value;
    if (!fab) return;
    if (fab === OTHER_FAB) {
        // Rien ici ne doit indexer machinesData avec cette valeur : elle n'y existe pas.
        hideOptions();
        showSoumissionCustomModelModal(type, null);
        return;
    }
    const annees = Object.keys(machinesData[type][fab]).sort().reverse();
    annees.forEach(annee => {
        const opt = document.createElement('option');
        opt.value = annee;
        opt.textContent = annee;
        selectAnnee.appendChild(opt);
    });
    selectAnnee.disabled = false;
    // Peuple aussi les modeles (toutes annees confondues) — la cascade nouvelle
    // permet de choisir Modele independamment de Annee
    populateModeles(type, fab, null);
}
selectFabricant.addEventListener('change', () => {
    if (hasActiveOptions()) { confirmReset(doFabChange, selectFabricant); } else { doFabChange(); memoriserSelection(); }
});

// Helper: peuple les modeles (filtre optionnellement par annee)
function populateModeles(type, fab, anneeFilter) {
    var sel_txt = (typeof i18n !== 'undefined') ? i18n.t('common.selectionnez') : '-- Selectionnez --';
    selectModele.innerHTML = '<option value="">' + sel_txt + '</option>';
    var modelesSet = {};
    var years = Object.keys(machinesData[type][fab]);
    if (anneeFilter) years = years.filter(function(y){ return y === anneeFilter; });
    years.forEach(function(y) {
        Object.keys(machinesData[type][fab][y]).forEach(function(m) {
            if (!modelesSet[m]) modelesSet[m] = machinesData[type][fab][y][m];
        });
    });
    // Tri alphabetique naturel (numerique) -- identique a app.js : CX17C avant CX130C,
    // tous les CX groupes puis les WX, etc. Aide a retrouver un modele.
    modelesListe = Object.keys(modelesSet).sort(function(a, b) {
        return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });
    construireOptionsModeles();
    selectModele.disabled = false;
}

// Menus Fabricant et Modele avec filtre : la case vient de js/combo-filtre.js (creerComboFiltre).
var modelesListe = [];

var comboModele = null, comboFabricant = null;
(function () {
    var im = document.getElementById('filtre-modele'), um = document.getElementById('filtre-modele-resultats');
    if (im && um) comboModele = creerComboFiltre(selectModele, im, um, { autre: '__OTHER__',
        compte: ['soum.filter_count', '{n} modèle(s) contenant « {f} »'], aucun: ['soum.filter_none', 'Aucun modèle ne contient « {f} »'] });
    var iff = document.getElementById('filtre-fabricant'), uf = document.getElementById('filtre-fabricant-resultats');
    if (iff && uf) comboFabricant = creerComboFiltre(selectFabricant, iff, uf, { autre: OTHER_FAB,
        compte: ['soum.filter_count_fab', '{n} fabricant(s) contenant « {f} »'], aucun: ['soum.filter_none_fab', 'Aucun fabricant ne contient « {f} »'] });
})();

// Recherche rapide marque + modele (Steve, 2026-12-03) : moteur commun dans js/recherche-machine.js.
// Ici : le choix remplit Type, Fabricant et Modele ; l'annee reste vide, le vendeur doit la choisir.
(function () {
    var deduit = document.getElementById('type-deduit');
    function appliquer(e) {
        selectType.value = e.t; doTypeChange();
        selectFabricant.value = e.f; doFabChange();
        selectModele.value = e.m;
        // Annee laissee vide (Steve, 2026-12-03) : le vendeur doit la choisir. Seules les annees
        // ou ce modele existe ; le choix de l'annee affiche les options (doAnneeChange).
        var ans = Object.keys(machinesData[e.t][e.f]).filter(function (y) { return machinesData[e.t][e.f][y] && machinesData[e.t][e.f][y][e.m]; }).sort().reverse();
        selectAnnee.innerHTML = '';
        var o0 = document.createElement('option'); o0.value = ''; o0.textContent = texteI18n('common.selectionnez', '-- Selectionnez --'); selectAnnee.appendChild(o0);
        ans.forEach(function (y) { var o = document.createElement('option'); o.value = y; o.textContent = y; selectAnnee.appendChild(o); });
        selectAnnee.value = '';
        selectAnnee.disabled = false;
        selectAnnee.classList.add('annee-a-choisir');
        hideOptions();
        memoriserSelection();
        if (deduit) deduit.hidden = false;
    }
    if (typeof creerRechercheMachine !== 'function') return;
    creerRechercheMachine({
        input: document.getElementById('recherche-machine'),
        ul: document.getElementById('recherche-machine-resultats'),
        donnees: function () { return machinesData; },
        typesPermis: function () { return allowedTypes; },
        choisir: function (e) {
            if (hasActiveOptions()) confirmReset(function () { appliquer(e); }, null);
            else appliquer(e);
        }
    });
    // Curseur dans la recherche rapide a l'ouverture (Steve, 2026-12-09) : ordinateur seulement,
    // et seulement si aucune machine n'est deja choisie.
    var champRech = document.getElementById('recherche-machine');
    if (champRech && !selectType.value && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
        try { champRech.focus({ preventScroll: true }); } catch (e) { champRech.focus(); }
    }
    selectAnnee.addEventListener('change', function () { selectAnnee.classList.remove('annee-a-choisir'); });
    // Le type choisi a la main n'est plus « deduit ».
    selectType.addEventListener('change', function () { if (deduit) deduit.hidden = true; selectAnnee.classList.remove('annee-a-choisir'); });
    if (btnReset) btnReset.addEventListener('click', function () { if (deduit) deduit.hidden = true; selectAnnee.classList.remove('annee-a-choisir'); });
})();

function construireOptionsModeles() {
    var courant = selectModele.value;
    selectModele.innerHTML = '';
    var o0 = document.createElement('option'); o0.value = ''; o0.textContent = texteI18n('common.selectionnez', '-- Selectionnez --');
    selectModele.appendChild(o0);
    modelesListe.forEach(function (modele) {
        var opt = document.createElement('option');
        opt.value = modele;
        opt.textContent = modele;
        selectModele.appendChild(opt);
    });
    // "Autre modele (pas dans la liste)" -> permet de DEMANDER l'ajout d'une machine absente
    // (meme principe que le Portail Machine). value '__OTHER__'.
    var optAutre = document.createElement('option');
    optAutre.value = '__OTHER__';
    optAutre.textContent = (typeof i18n !== 'undefined') ? i18n.t('js.other_model') : '⊕ Autre modele (pas dans la liste)';
    optAutre.style.fontStyle = 'italic';
    selectModele.appendChild(optAutre);
    if (courant && modelesListe.indexOf(courant) >= 0) selectModele.value = courant;
    if (comboModele) comboModele.afficher();
}
function viderFiltreModele() {
    if (comboModele) { comboModele.fermer(); comboModele.afficher(); }
}

function doAnneeChange() {
    // L'annee est un filtre optionnel — re-filtre les modeles, mais GARDE le modele courant s'il existe pour cette annee
    const type = selectType.value;
    const fab = selectFabricant.value;
    const annee = selectAnnee.value;
    if (!fab) return;
    const prevModele = selectModele.value;
    populateModeles(type, fab, annee || null);
    if (prevModele && prevModele !== '__OTHER__' &&
        selectModele.querySelector('option[value="' + CSS.escape(prevModele) + '"]')) {
        selectModele.value = prevModele;
        doModeleChange();   // reaffiche les options pour la nouvelle annee
    } else {
        selectModele.value = '';
        hideOptions();
    }
}
selectAnnee.addEventListener('change', () => {
    if (hasActiveOptions()) { confirmReset(doAnneeChange, selectAnnee); } else { doAnneeChange(); memoriserSelection(); }
});

function doModeleChange() {
    const modele = selectModele.value;
    if (!modele) { hideOptions(); return; }
    const type = selectType.value;
    const fab = selectFabricant.value;
    if (modele === '__OTHER__') {
        // Machine absente de la BD -> proposer de demander son ajout
        showSoumissionCustomModelModal(type, fab);
        return;
    }
    // N'afficher dans le menu Annee QUE les annees ou ce modele existe
    var modelYears = Object.keys(machinesData[type][fab]).filter(function(y){
        return machinesData[type][fab][y] && machinesData[type][fab][y][modele];
    }).sort().reverse();
    var annee = selectAnnee.value;
    if (modelYears.indexOf(annee) < 0) annee = modelYears[0];  // annee courante invalide -> plus recente dispo
    selectAnnee.innerHTML = '';
    modelYears.forEach(function(y){ var o = document.createElement('option'); o.value = y; o.textContent = y; selectAnnee.appendChild(o); });
    selectAnnee.value = annee;
    selectAnnee.disabled = false;
    showOptions();
}
selectModele.addEventListener('change', () => {
    if (hasActiveOptions()) { confirmReset(doModeleChange, selectModele); } else { doModeleChange(); memoriserSelection(); }
});

function resetFrom(level) {
    const levels = ['fabricant', 'annee', 'modele'];
    const startIdx = levels.indexOf(level);
    const selects = [selectFabricant, selectAnnee, selectModele];
    const sel_txt = (typeof i18n !== 'undefined') ? i18n.t('common.selectionnez') : '-- Selectionnez --';
    const defaults = [sel_txt, sel_txt, sel_txt];
    for (let i = startIdx; i < levels.length; i++) {
        const sel = selects[i];
        sel.innerHTML = '<option value="">' + defaults[i] + '</option>';
        sel.disabled = true;
    }
    // Nouveau type ou fabricant : le filtre du modele repart a vide.
    if (startIdx <= levels.indexOf('annee')) { modelesListe = []; viderFiltreModele(); }
    if (startIdx === 0 && comboFabricant) { comboFabricant.fermer(); comboFabricant.afficher(); }
    hideOptions();
}

btnReset.addEventListener('click', () => {
    selectType.value = '';
    resetFrom('fabricant');
    btnReset.style.display = 'none';
});

function showOptions() {
    removeRequestPanel();
    var _sb = document.getElementById('soumission-submit'); if (_sb) _sb.style.display = '';
    const type = selectType.value;
    const fab = selectFabricant.value;
    const annee = selectAnnee.value;
    const modele = selectModele.value;

    // Show specs section
    var specsSection = document.getElementById('specs-section');
    if (specsSection) specsSection.style.display = 'block';
    renderSpecsTable(type, fab, annee, modele);
    if (window.majOption2Booms) window.majOption2Booms();

    optionsSection.style.display = 'block';
    emptyState.style.display = 'none';

    // Update options title and description with machine info
    var titleEl = document.getElementById('options-title');
    if (titleEl) {
        titleEl.textContent = i18n.t('soumission.options_for', { fab: fab, modele: modele, annee: annee });
    }
    var descEl = document.getElementById('options-machine-desc');
    if (descEl) {
        descEl.textContent = i18n.t('soumission.options_desc');
    }

    var infoEl = document.getElementById('soumission-machine-info');
    if (infoEl) {
        infoEl.textContent = 'Machine : ' + fab + ' ' + modele + ' (' + annee + ') — ' + i18n.t('type.' + type);
    }

    // Reset all toggle boxes
    document.querySelectorAll('.toggle-box').forEach(function(box) {
        box.classList.remove('active', 'open');
        box.querySelector('.toggle-status').textContent = 'OFF';
    });
    // Hide IDC lock valve warning on reset
    var idcWarn = document.getElementById('idc-lockvalve-warning');
    if (idcWarn) idcWarn.style.display = 'none';
    var idcNote = document.getElementById('idc-hr-note');
    if (idcNote) idcNote.style.display = 'none';
    var avWarn = document.getElementById('bom-avalider-warning');
    if (avWarn) avWarn.style.display = 'none';
    var machineWarn = document.getElementById('machine-warning');
    if (machineWarn) machineWarn.style.display = 'none';
    // Reset limiteur checkboxes
    document.querySelectorAll('input[name="limiteur-type"]').forEach(function(r) { r.checked = false; });
    // Reset camera radios
    document.querySelectorAll('input[name="camera-type"]').forEach(function(r) { r.checked = false; });
    var _c360 = document.getElementById('cam-360-choix'); if (_c360) _c360.checked = false;
    if (window.couverture360Maj) window.couverture360Maj();
    document.querySelectorAll('input[name="camera-equip"]').forEach(function(r) { r.checked = false; });
    var _ceN = document.getElementById('cam-equip-note'); if (_ceN) _ceN.style.display = 'none';
    if (window.grueVider) window.grueVider();
    if (window.chariotVider) window.chariotVider();
    // Reset sous-options Balance (modele + imprimante)
    document.querySelectorAll('input[name="balance-type"], input[name="balance-imp"]')
            .forEach(function(r) { r.checked = false; });
    // Reset options secondaires nacelle
    document.querySelectorAll('input[name="nacelle-opt"]').forEach(function(r) { r.checked = false; });
    // Nouvelle machine : son nombre d'unites repart a vide. Les informations du client,
    // elles, restent TOUJOURS (decision de Steve, 2026-09-30) : un vendeur qui corrige
    // son choix de modele ne ressaisit plus le client. Elles sont videes apres l'envoi
    // (viderInfosClient), pour qu'une nouvelle soumission ne reparte pas avec l'ancien client.
    var _nb = document.getElementById('soumission-nb-systemes');
    if (_nb) _nb.value = '';

    // Load BOM overrides, notes, and product codes for this machine
    currentBomOverrides = null;
    currentProductCodes = [];
    loadBomOverrides(fab, modele, annee);
    loadNotesForModel(fab, modele, annee);
    loadProductCodes(fab, modele, annee);

    // Restreindre certaines options selon le type de machine
    applyTypeRestrictions(type);
    // Telehandler sans base rotative -> pas d'option Rotation
    applyRotationRestriction(type, fab, modele, annee);
    // Nacelle : options secondaires disponibles pour CETTE machine
    applyNacelleOptions();

    // Show kit obligatory items immediately
    updateSelectedSummary();
}

// Telehandler sans base rotative -> les sous-options "Rotation" et "Hauteur + Rotation"
// du limiteur ne sont pas disponibles (lues depuis la spec "Base rotative" du modele).
// Loader (chargeuse sur roues) : pas de rotation -> seule la limitation Hauteur est offerte.
function applyRotationRestriction(type, fab, modele, annee) {
    var rotCb = document.getElementById('lim-rotation');
    var hrCb = document.getElementById('lim-hr');
    var extCb = document.getElementById('lim-hauteur-ext');
    var isVac = (type === 'Camion Vacuum');
    var allowRot = true, allowHR = true;
    if (type === 'Telehandler') {
        var e = null;
        try { e = machinesData[type][fab][annee][modele]; } catch (ex) { e = null; }
        var base = e && (e['Base rotative'] || (e._specs && e._specs['Base rotative']));
        allowRot = (base === 'Oui'); allowHR = allowRot;
    } else if (type === 'Loader') {
        allowRot = false; allowHR = false;
    } else if (isVac) {
        // Camion Vacuum : choix = Hauteur / Hauteur + extension / Rotation (pas de Hauteur + Rotation)
        allowRot = true; allowHR = false;
    }
    function setVis(cb, show) {
        if (!cb) return;
        var label = cb.closest('.sub-option');
        if (label) label.style.display = show ? '' : 'none';
        if (!show) cb.checked = false;
    }
    setVis(rotCb, allowRot);
    setVis(hrCb, allowHR);
    // Hauteur + extension (1500-0505) : Camion Vacuum seulement
    setVis(extCb, isVac);
}

// Options secondaires de la nacelle (0903 a 0907) : elles s'ajoutent au kit de
// base 1500-0900 et se cumulent. Une option dont l'etat calcule vaut 'na' pour
// CETTE machine est masquee — « Nacelle articulee » n'a pas de sens sur une
// fleche telescopique. L'etat vient de kit-rules + override, donc un admin peut
// l'ouvrir ou la fermer machine par machine.
//
// Appelee DEUX fois : a la selection de la machine, puis a chaque
// updateSelectedSummary — car les overrides se chargent en asynchrone APRES la
// selection et changeraient sinon l'etat sans que l'affichage suive.
function applyNacelleOptions() {
    var box = document.getElementById('toggle-nacelle-opts');
    if (!box) return;
    var type = selectType ? selectType.value : '';
    if (type !== 'Nacelle') {
        box.style.display = 'none';
        box.classList.remove('active', 'open');
        var st0 = box.querySelector('.toggle-status');
        if (st0) st0.textContent = 'OFF';
        box.querySelectorAll('input[name="nacelle-opt"]').forEach(function (c) { c.checked = false; });
        return;
    }
    box.style.display = '';
    var specsN = null;
    try {
        specsN = machinesData[type][selectFabricant.value][selectAnnee.value][selectModele.value];
    } catch (ex) { specsN = null; }
    var KRn = window.KitRules || {};
    var defN = (KRn.nacelleDefaults && specsN) ? KRn.nacelleDefaults(specsN, recetteNacelle()) : {};
    var stN = KRn.applyOverride ? KRn.applyOverride(defN, currentBomOverrides || {}, false) : defN;
    var nbDispo = 0;
    (KRn.NACELLE_OPT_CODES || ['0904', '0905', '0906']).forEach(function (code) {
        var lab = document.getElementById('sub-nac-' + code);
        var cb = document.getElementById('nac-' + code);
        var state = specsN ? (stN[code] || 'na') : 'j';
        var dispo = state !== 'na';
        if (lab) lab.style.display = dispo ? '' : 'none';
        if (!cb) return;
        if (!dispo) { cb.checked = false; cb.disabled = false; return; }
        nbDispo++;
        // Option OBLIGATOIRE (r), posee par un admin : cochee d'office et verrouillee.
        if (state === 'r') { cb.checked = true; cb.disabled = true; }
        else { cb.disabled = false; }
    });
    // Depuis la refonte du 2026-11-11, la plupart des nacelles n'ont AUCUNE option
    // secondaire (0904 seulement si la recette le prevoit) : une tuile vide ne sert a rien.
    if (specsN && !nbDispo) {
        box.style.display = 'none';
        box.classList.remove('active', 'open');
    }
}

// ---- RECETTES DE HAUTEUR NACELLE (refonte du 2026-11-11) ----
// data/nacelle-recettes.json, construit par scripts/construire_recettes_nacelle.py depuis le
// classeur de Mathieu Robillard : {"Fabricant|Modele": {h:[codes], o:0904 offert, v:validee}}.
// Hauteur = un code par boom (0910-0915, un code peut revenir). Recette absente = hauteur
// non chiffree, le vendeur demande une analyse ; recette a v:0 = prix « sous reserve ».
var NACELLE_RECETTES = {};
fetch('data/nacelle-recettes.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })
    .then(function (d) {
        NACELLE_RECETTES = d || {};
        try { updateSelectedSummary(); } catch (e) {}
    })
    .catch(function () {});
function recetteNacelle() {
    if (!selectType || selectType.value !== 'Nacelle' || !selectModele || !selectModele.value) return null;
    return NACELLE_RECETTES[selectFabricant.value + '|' + selectModele.value] || null;
}
var COURRIEL_ANALYSE_NACELLE = { to: 'm.robillard@e-trak.ca', cc: 'steve@gryb.ca' };
// Hauteur demandee sur une nacelle sans recette validee -> avertissement + bouton d'analyse.
// Retourne null si rien a signaler, sinon { recette, titre, texte }.
function etatRecetteNacelle(limVal) {
    if (!selectType || selectType.value !== 'Nacelle' || !selectModele || !selectModele.value) return null;
    if (limVal !== 'Hauteur' && limVal !== 'Hauteur + Rotation') return null;
    var rec = recetteNacelle();
    if (rec && rec.v === 1) return null;
    return rec
        ? { recette: rec, titre: i18n.t('soumission.nac_rec_reserve_titre'), texte: i18n.t('soumission.nac_rec_reserve_texte') }
        : { recette: null, titre: i18n.t('soumission.nac_rec_absente_titre'), texte: i18n.t('soumission.nac_rec_absente_texte') };
}
function majAvertissementRecetteNacelle(limVal) {
    var w = document.getElementById('nacelle-recette-warning');
    if (!w) return;
    var et = etatRecetteNacelle(limVal);
    if (!et) { w.style.display = 'none'; return; }
    document.getElementById('nac-rec-titre').textContent = et.titre;
    document.getElementById('nac-rec-texte').textContent = et.texte;
    var vend = (currentUser && (currentUser.name || currentUser.username)) || '';
    var selV = document.getElementById('soumission-vendeur');
    if (selV && selV.value) vend = selV.value;
    var corps = [
        'Bonjour Mathieu,', '',
        'Peux-tu analyser la recette de hauteur de cette nacelle ?', '',
        'Fabricant : ' + selectFabricant.value,
        'Modèle : ' + selectModele.value,
        'Année : ' + (selectAnnee ? selectAnnee.value : ''),
        'N° de série : ',
        'Recette proposée : ' + (et.recette ? et.recette.h.join(' + ') : 'aucune'),
        'Vendeur : ' + vend, '',
        'Merci'
    ].join('\r\n');
    var sujet = 'Analyse de recette nacelle - ' + selectFabricant.value + ' ' + selectModele.value
        + (selectAnnee && selectAnnee.value ? ' (' + selectAnnee.value + ')' : '');
    document.getElementById('nac-rec-bouton').href = 'mailto:' + COURRIEL_ANALYSE_NACELLE.to
        + '?cc=' + encodeURIComponent(COURRIEL_ANALYSE_NACELLE.cc)
        + '&subject=' + encodeURIComponent(sujet) + '&body=' + encodeURIComponent(corps);
    w.style.display = 'flex';
}

// Restrictions d'options par type de machine (tuile Soumission) :
//  - "Indicateur de charge" + "Guide de creusage" (2D + Reference laser) : Excavatrice seulement
//  - sous-option "Multi-axe" du Limiteur : Excavatrice ou Retrocaveuse seulement
// Les options non admissibles sont masquees ET reinitialisees (donc non comptees dans la soumission).
function applyTypeRestrictions(type) {
    // SANS MACHINE : seule la tuile Camera reste. Les 5 cameras sont des codes
    // fixes (1300-0001/0012/0003/0004/0005) qui ne dependent d'aucune machine.
    // Tout le reste en depend d'une facon ou d'une autre : le limiteur tire son
    // drain de DRAIN_PREFIXES, son harnais du fabricant et son 1500-0004-Install de la
    // gamme. L'offrir sans machine produirait un kit que personne ne peut
    // valider — pire que le blocage qu'on corrige. On masque donc, et on
    // reinitialise, pour qu'aucune case laissee cochee ne parte dans la demande.
    if (type === SANS_MACHINE || type === CHARIOT) {
        document.querySelectorAll('.toggle-box').forEach(function (box) {
            var garder = (box.id === 'toggle-camera');
            box.style.display = garder ? '' : 'none';
            if (garder) return;
            box.classList.remove('active', 'open');
            var st = box.querySelector('.toggle-status');
            if (st) st.textContent = 'OFF';
            box.querySelectorAll('input[type="checkbox"], input[type="radio"]')
               .forEach(function (c) { c.checked = false; c.disabled = false; });
        });
        return;
    }
    majCamEquip(type);   // case « Caméra de grue » sur une grue mobile (aperçu)
    // Retour au mode machine : rendre les tuiles masquees par le mode sans
    // machine, avant que les regles par type ci-dessous ne rejouent.
    document.querySelectorAll('.toggle-box').forEach(function (box) { box.style.display = ''; });

    var isExc = (type === 'Excavatrice');
    var isExcOrBackhoe = (type === 'Excavatrice' || type === 'Retrocaveuse');

    // Balance Scale Pro : la balance loader 1200-0010 (la balance en valise 1200-0011
    // est retiree du portail par Steve le 2026-09-30) — plus UNE imprimante au
    // choix : 1200-0014 thermique ou 1200-0015 carbone.
    // Perimetre fixe par Jacquot le 2026-08-05 : LOADER seulement. Elargi par
    // Jacquot le 2026-09-25 a la RETROCAVEUSE, avec les memes choix que le Loader.
    // La balance Scale Lite (1200-0020) est reservee au tracteur, type
    // de machine qui reste a creer : elle n'est donc pas encore proposee ici,
    // et elle n'aura pas d'option imprimante.
    var isTracteur = (type === 'Tracteur');
    var isBalanceType = (type === 'Loader' || type === 'Retrocaveuse' || isTracteur);

    // Limiteur du godet avant : retrocaveuse seulement (decision Jacquot,
    // 2026-09-25). Systeme complet a lui seul (1500-0603), pris seul ou en plus
    // du limiteur arriere : il n'emporte ni la base 1500-0600 ni le kit arriere.
    var godetBox = document.getElementById('toggle-godet-avant');
    if (godetBox) {
        var isRetro = (type === 'Retrocaveuse');
        godetBox.style.display = isRetro ? '' : 'none';
        if (!isRetro) {
            godetBox.classList.remove('active');
            var gSt = godetBox.querySelector('.toggle-status'); if (gSt) gSt.textContent = 'OFF';
        }
    }
    var balBox = document.getElementById('toggle-balance');
    if (balBox) {
        balBox.style.display = isBalanceType ? '' : 'none';
        if (!isBalanceType) {
            balBox.classList.remove('active', 'open');
            var balSt = balBox.querySelector('.toggle-status'); if (balSt) balSt.textContent = 'OFF';
            balBox.querySelectorAll('input[name="balance-type"], input[name="balance-imp"]')
                  .forEach(function(c) { c.checked = false; });
        } else {
            // Tracteur : Scale Lite SEULEMENT (0020 avec cabine / 0023 sans
            // cabine), sans imprimante. Loader : la balance loader 0010 + le
            // choix d'imprimante.
            // L'ancien titre « Balance ST-7 » melait les vendeurs sur un tracteur
            // (demande de Jacquot, 2026-10-16) : il devient « Balance Scale Lite ».
            var balLab = balBox.querySelector('.toggle-label');
            if (balLab) {
                var balCle = isTracteur ? 'soumission.balance_tracteur' : 'soumission.balance';
                balLab.setAttribute('data-i18n', balCle);
                balLab.textContent = (typeof i18n !== 'undefined') ? i18n.t(balCle)
                                   : (isTracteur ? 'Balance Scale Lite' : 'Balance Scale Pro');
            }
            // La Scale-Lite n'a pas d'imprimante : la note ne parle que de la balance (Steve, 2026-12-08).
            var balNote = balBox.querySelector('.sub-note');
            if (balNote) {
                var noteCle = isTracteur ? 'soumission.bal_note_tracteur' : 'soumission.bal_note';
                balNote.setAttribute('data-i18n', noteCle);
                if (typeof i18n !== 'undefined') balNote.textContent = i18n.t(noteCle);
            }
            [['sub-bal-scalelite', 'bal-scalelite', isTracteur],
             ['sub-bal-scalelite-sc', 'bal-scalelite-sc', isTracteur]].concat(
                [['', 'bal-loader', !isTracteur],
                 ['', 'bal-imp-therm', !isTracteur], ['', 'bal-imp-carb', !isTracteur]]
            ).forEach(function(t) {
                var cb = document.getElementById(t[1]);
                if (!cb) return;
                var lab = t[0] ? document.getElementById(t[0]) : cb.closest('.sub-option');
                if (lab) lab.style.display = t[2] ? '' : 'none';
                if (!t[2]) cb.checked = false;
            });
        }
    }

    // Limiteur de portee : sans objet sur un tracteur (catalogue limite
    // a la balance Scale Lite). On masque la tuile pour eviter une selection qui
    // n'emettrait aucun produit.
    var limBoxT = document.getElementById('toggle-limiteur');
    if (limBoxT) {
        limBoxT.style.display = isTracteur ? 'none' : '';
        if (isTracteur) {
            limBoxT.classList.remove('active', 'open');
            var limStT = limBoxT.querySelector('.toggle-status'); if (limStT) limStT.textContent = 'OFF';
            limBoxT.querySelectorAll('input[name="limiteur-type"]').forEach(function(c) { c.checked = false; });
        }
    }

    // Point 1 — Indicateur de charge (excavatrice seulement)
    var idcBox = document.querySelector('[data-option="Indicateur de charge"]');
    if (idcBox) {
        idcBox.style.display = isExc ? '' : 'none';
        if (!isExc) {
            idcBox.classList.remove('active', 'open');
            var idcSt = idcBox.querySelector('.toggle-status'); if (idcSt) idcSt.textContent = 'OFF';
        }
    }
    var idcWarn = document.getElementById('idc-lockvalve-warning');
    if (idcWarn && !isExc) idcWarn.style.display = 'none';
    var idcNoteT = document.getElementById('idc-hr-note');
    if (idcNoteT && !isExc) idcNoteT.style.display = 'none';

    // Point 1 — Guide de creusage complet (2D + Reference laser), excavatrice seulement
    var creusBox = document.getElementById('toggle-creusage');
    if (creusBox) {
        creusBox.style.display = isExc ? '' : 'none';
        if (!isExc) {
            creusBox.classList.remove('active', 'open');
            var crSt = creusBox.querySelector('.toggle-status'); if (crSt) crSt.textContent = 'OFF';
            var c2d = document.getElementById('creus-2d'); if (c2d) c2d.checked = false;
            var cLaser = document.getElementById('creus-laser'); if (cLaser) cLaser.checked = false;
            var c2b = document.getElementById('creus-2booms'); if (c2b) c2b.checked = false;
            var cEx = document.getElementById('creus-limexist'); if (cEx) cEx.checked = false;
        }
    }

    // Point 2 — sous-option Multi-axe (excavatrice ou retrocaveuse seulement)
    var multiCb = document.getElementById('lim-multi');
    if (multiCb) {
        var multiLabel = multiCb.closest('.sub-option');
        if (multiLabel) multiLabel.style.display = isExcOrBackhoe ? '' : 'none';
        if (!isExcOrBackhoe) multiCb.checked = false;
    }
    var multiNote = document.querySelector('#limiteur-panel [data-i18n="soumission.multi_note"]');
    if (multiNote) multiNote.style.display = isExcOrBackhoe ? '' : 'none';
}

// BOM overrides, product codes, notes for current machine
var currentBomOverrides = null;
var currentProductCodes = [];
var currentNotes = '';
var currentWarning = '';
// Texte d'un avertissement machine (_warning) -> HTML. Une ligne qui commence par « !! » est
// mise en evidence : separee du reste, en gras, plus grande (Steve, 2026-12-03 : la consigne
// « contacter un admin » passait inapercue). Meme rendu dans l'encadre et dans le pop-up.
function htmlAvis(t) {
    var h = [], courant = [];
    var fin = function () { if (courant.length) { h.push('<div>' + courant.join('<br>') + '</div>'); courant = []; } };
    String(t || '').split('\n').forEach(function (l) {
        var e = l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        var m = /^\s*!!\s*(.*)$/.exec(e);
        if (m) { fin(); if (m[1]) h.push('<div class="avis-fort">' + m[1] + '</div>'); }
        else courant.push(e);
    });
    fin();
    return h.join('');
}
window.htmlAvis = htmlAvis;

// Load BOM overrides — BD = MAITRE : lus directement dans machines.json (entry._bom)
function loadBomOverrides(fab, modele, annee) {
    var type = selectType ? selectType.value : '';
    currentBomOverrides = null;
    var entry = null;
    try { entry = machinesData[type][fab][annee][modele]; } catch(e) { entry = null; }
    if (entry && entry._bom) currentBomOverrides = entry._bom;
    updateSelectedSummary();
    // Re-render specs if _specs override is present
    if (currentBomOverrides && currentBomOverrides._specs) {
        var fab2 = selectFabricant ? selectFabricant.value : '';
        var annee2 = selectAnnee ? selectAnnee.value : '';
        var modele2 = selectModele ? selectModele.value : '';
        if (type && fab2 && annee2 && modele2) renderSpecsTable(type, fab2, annee2, modele2);
    }
}

// Load product codes from API (manually added in BD)
function loadProductCodes(fab, modele, annee) {
    var key = 'product_codes_' + fab.replace(/[^a-zA-Z0-9]/g,'_') + '_' + modele.replace(/[^a-zA-Z0-9]/g,'_') + '_' + annee;
    portalFetchKey(key)
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (data.value) {
                try { currentProductCodes = JSON.parse(data.value); } catch(e) {}
            }
            updateSelectedSummary();
        })
        .catch(function() {});
}

// Render specs table for selected machine
function renderSpecsTable(type, fab, annee, modele) {
    var table = document.getElementById('soumission-specs-table');
    var title = document.getElementById('specs-title');
    if (!table) return;

    var specs = {};
    if (machinesData[type] && machinesData[type][fab] && machinesData[type][fab][annee] && machinesData[type][fab][annee][modele]) {
        // shallow copy so we don't mutate machinesData when applying overrides
        var base = machinesData[type][fab][annee][modele];
        for (var k in base) specs[k] = base[k];
    }
    // Apply _specs override (edit-machine.html is master)
    if (currentBomOverrides && currentBomOverrides._specs){
        Object.keys(currentBomOverrides._specs).forEach(function(k){
            specs[k] = currentBomOverrides._specs[k];
        });
    }

    if (title) title.textContent = fab + ' ' + modele + ' (' + annee + ')';

    var html = '';
    // Compute class
    var poidsStr = specs['Poids operationnel (kg / lbs)'] || '';
    var poidsMatch = poidsStr.match(/^(\d+)/);
    var poidsKg = poidsMatch ? parseInt(poidsMatch[1]) : 0;
    var classe = '', classeKey = '';
    if (poidsKg > 0) {
        if (poidsKg < 2000) { classe = 'Ultra-micro'; classeKey = 'class.ultra_micro'; }
        else if (poidsKg < 6000) { classe = 'Mini'; classeKey = 'class.mini'; }
        else if (poidsKg < 10000) { classe = 'Compact'; classeKey = 'class.compact'; }
        else if (poidsKg < 20000) { classe = 'Standard'; classeKey = 'class.standard'; }
        else if (poidsKg < 35000) { classe = 'Moyen'; classeKey = 'class.moyen'; }
        else if (poidsKg < 50000) { classe = 'Grand'; classeKey = 'class.grand'; }
        else if (poidsKg < 80000) { classe = 'Tres grand'; classeKey = 'class.tres_grand'; }
        else { classe = 'Mining'; classeKey = 'class.mining'; }
    }
    if (classe) html += '<tr><td>' + i18n.tSpec('Classe machine') + '</td><td><strong>' + i18n.t(classeKey) + '</strong></td></tr>';

    for (var key in specs) {
        var val = specs[key];
        if (key.charAt(0) === '_' || key === 'Flag') continue; // cacher les cles meta (_note_tech_*, _actif, _bom...)
        if (key === 'Image') continue;
        if (key === 'Classe machine') continue; // already computed above
        if (!val || val === 'A completer') continue;

        var highlight = false;
        if (key === 'Type de traction' && val === 'Roue') highlight = true;
        if (key === 'Type de boom' && String(val).includes('2 parties')) highlight = true;
        if (key === 'Swing boom' && val === 'Oui') highlight = true;
        if (key === 'Voltage machine (V/type)' && String(val).includes('12V')) highlight = true;

        var kLabel = i18n.tSpec(key);
        var vLabel = i18n.tVal(val);
        if (highlight) {
            html += '<tr><td>' + kLabel + '</td><td><span class="flash-yellow">' + vLabel + '</span></td></tr>';
        } else {
            html += '<tr><td>' + kLabel + '</td><td>' + vLabel + '</td></tr>';
        }
    }

    table.innerHTML = html || '<tr><td colspan="2" style="color:#666;">' + i18n.t('soumission.no_specs') + '</td></tr>';
}

// Texte libre de la BD : l'anglais s'il existe ET que la page est en anglais,
// sinon le francais. La BD n'a jamais eu qu'une langue (3 290 textes au
// 2026-09-02) : le repli est la regle, pas l'exception, et il vaut dans les deux
// sens — une note saisie seulement en anglais s'affiche aussi en francais,
// plutot que de laisser un vide la ou il y a une information.
function texteBD(fr, en) {
    var lang = (typeof i18n !== 'undefined' && i18n.getLang) ? i18n.getLang() : 'fr';
    fr = (typeof fr === 'string') ? fr : '';
    en = (typeof en === 'string') ? en : '';
    if (lang === 'en') return en || fr;
    return fr || en;
}
function loadNotesForModel(fab, modele, annee) {
    // BD = MAITRE : la note (_notes) et l'avertissement (_warning) sont lus directement dans machines.json.
    currentNotes = '';
    currentWarning = '';
    var type = selectType ? selectType.value : '';
    var entry = null;
    try { entry = machinesData[type][fab][annee][modele]; } catch(e) { entry = null; }
    currentNotes = texteBD(entry && entry._notes, entry && entry._notes_en);
    currentWarning = texteBD(entry && entry._warning, entry && entry._warning_en);
    // Bandeau d'avertissement par machine (donnee _warning, editable dans edit-machine).
    var mw = document.getElementById('machine-warning');
    if (mw) {
        if (currentWarning) {
            var txt = mw.querySelector('.idc-warning-text');
            if (txt) txt.innerHTML = htmlAvis(currentWarning);
            mw.style.display = 'flex';
        } else {
            mw.style.display = 'none';
        }
    }
}

// Rattachement des lignes custom (_custom) a une OPTION. Chaque ligne peut porter
// un champ c.opt = 'limiteur' | 'lim_hauteur' | 'lim_rotation' | 'camera' | 'balance' | 'creusage' | 'idc' | 'drain' (ou vide).
// Elle ne s'affiche en soumission que si son option est selectionnee (ou toujours
// si opt vide). Ainsi une meme machine peut avoir un fitting pour le limiteur, un
// autre pour la balance, un autre pour la camera, chacun visible avec SON option.
// « Tracteur » ajoute le 2026-09-03, par prevention : ce type n'a AUCUNE ligne
// custom aujourd'hui, donc aucun changement de comportement — mais le jour ou on
// y pose un fitting sans etiquette, il sortirait avec n'importe quelle option
// alors que le seul produit e-Trak du tracteur est la balance Scale Lite.
var BALANCE_TYPES = { 'Telehandler': true, 'Loader': true, 'Retrocaveuse': true, 'Tracteur': true };
// Une bascule d'option est "selectionnee" si elle porte la classe 'active' OU
// contient un input coche (radio/checkbox de sous-option).
function _boxSelected(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains('active')) return true;
    return !!el.querySelector('input:checked');
}
function optionIsSelected(optKey) {
    // « Avec le drain » (Steve, 2026-12-23) : la piece suit la ligne 1500-0009 du kit.
    // getKitSummary traite ses lignes 'drain' lui-meme (pas de recursion ici).
    if (optKey === 'drain') {
        return getKitAllItems().some(function (it) { return it.estDrain; });
    }
    // Sous-portee du limiteur : la piece ne s'affiche que si la HAUTEUR (resp. la
    // ROTATION) fait partie de la selection du limiteur. Permet d'attacher une gear
    // a "Rotation seulement" (elle ne sort pas si le client prend juste la Hauteur).
    if (optKey === 'lim_hauteur' || optKey === 'lim_rotation') {
        var vals = [];
        document.querySelectorAll('#toggle-limiteur input[name="limiteur-type"]:checked').forEach(function(c){ vals.push(c.value); });
        var hasH = vals.some(function(v){ return v === 'Hauteur' || v === 'Hauteur + Rotation' || v === 'Hauteur + extension' || v === 'Multi-axe'; });
        var hasR = vals.some(function(v){ return v === 'Rotation' || v === 'Hauteur + Rotation' || v === 'Multi-axe'; });
        return optKey === 'lim_hauteur' ? hasH : hasR;
    }
    var el;
    if (optKey === 'idc') el = document.querySelector('[data-option="Indicateur de charge"]');
    else el = document.getElementById('toggle-' + optKey);  // limiteur/camera/balance/creusage
    return _boxSelected(el);
}
// Visibilite d'une ligne custom :
//  - opt explicite -> visible seulement si cette option est cochee ;
//  - pas de opt + machine a balance -> RETROCOMPAT : traite comme un fitting balance
//    (ne casse pas les fittings deja en place, non encore etiquetes) ;
//  - pas de opt + autre type -> toujours visible.
function customItemVisible(c, type) {
    var opt = c && c.opt;
    if (opt) return optionIsSelected(opt);
    if (BALANCE_TYPES[type]) return optionIsSelected('balance');
    return true;
}
// Option rattachee a une ligne du CATALOGUE de base (_bom._opt = {code: cle}), posee dans
// l'editeur de machine (Steve, 2026-12-10). '' = pas d'option (comportement d'avant).
function catalogueOpt(code) {
    var o = currentBomOverrides && currentBomOverrides._opt;
    var v = (o && typeof o === 'object') ? o[code] : '';
    return v ? String(v).trim() : '';
}
// Nom d'un item custom avec sa quantite (ex. "Raccord hydraulique  ×2").
function customName(c) {
    var q = parseInt(c && c.qty);
    var d = texteBD(c && c.desc, c && c.desc_en) || (c && c.code) || '';
    return d + (q > 1 ? '  ×' + q : '');
}

// Determine kit machine options based on specs (same logic as app.js)
function getKitSummary(type, fab, modele, specs) {
    // Pompe a Beton : kit derive de la BD (pompeDefaults + override), PN/desc depuis _bom_labels.
    if (type === 'Pompe a Beton') {
        var kitP = [];
        var KRp = window.KitRules || {};
        var defP = (KRp.pompeDefaults ? KRp.pompeDefaults(specs) : {});
        var stP = (KRp.applyOverride ? KRp.applyOverride(defP, currentBomOverrides || {}, false) : defP);
        var POMPE_CODES = (KRp.POMPE_CODES) || ['0200','0203','0201','0202','0204','0205','0206','0207','0208','0209'];
        POMPE_CODES.forEach(function(code) {
            var st = stP[code] || 'na';
            if (st === 'na') return;
            var optP = catalogueOpt(code);
            if (optP && !optionIsSelected(optP)) return;
            var info = bomDescInfo(type, code);
            kitP.push({
                code: (info && info.pn) ? info.pn : ('1500-' + code),
                name: (info && info.desc) ? info.desc : code,
                status: st === 'v' ? 'À vérifier' : (st === 'r' ? 'Obligatoire' : 'Optionnel'),
                optExplicit: !!optP
            });
        });
        // Lignes custom ajoutees via edit-machine (_custom) — visibles selon leur option (c.opt)
        if (currentBomOverrides && Array.isArray(currentBomOverrides._custom)) {
            currentBomOverrides._custom.forEach(function(c) {
                if (c.status === 'na') return;
                if (!customItemVisible(c, type)) return;
                kitP.push({
                    code: c.pn || c.code,
                    name: customName(c),
                    status: c.status === 'r' ? 'Obligatoire' : (c.status === 'v' ? 'À vérifier' : 'Optionnel'),
                    optExplicit: !!(c.opt && String(c.opt).trim())
                });
            });
        }
        return kitP;
    }
    // Generique (BD maitre) : tout autre type ayant _bom_labels -> kit depuis la BD.
    // Statut = override par machine, sinon le defaut 'def' stocke dans _bom_labels, sinon 'na'.
    if (type !== 'Excavatrice') {
        var labelsG = machinesData[type] && machinesData[type]._bom_labels;
        if (!labelsG) return [];
        var kitG = [];
        var ovG = currentBomOverrides || {};
        Object.keys(labelsG).forEach(function(key) {
            var code = key.split(' ')[0];
            var v = labelsG[key] || {};
            var ovv = ovG[code];
            var st = (ovv !== undefined && ovv !== null && ovv !== '') ? ovv : (v.def || 'na');
            if (st === 'na') return;
            var optG = catalogueOpt(code);
            if (optG && !optionIsSelected(optG)) return;
            kitG.push({
                code: v.pn || ('1500-' + code),
                name: v.desc || key.replace(/^[0-9]+\s*/, ''),
                status: st === 'v' ? 'À vérifier' : (st === 'r' ? 'Obligatoire' : 'Optionnel'),
                optExplicit: !!optG
            });
        });
        if (Array.isArray(ovG._custom)) {
            var KRc = window.KitRules || {};
            ovG._custom.forEach(function(c) {
                if (c.status === 'na') return;
                if (!customItemVisible(c, type)) return;
                // Les 11 chargeuses dont la source n'avait aucun numero portent la ligne
                // « À CONFIRMER » (non commandable) : elle sort desormais en FIT-TBD, le
                // code Epicor de la note « fittings a determiner » (Steve, 2026-12-08).
                if ((c.pn || c.code) === KRc.CODE_A_CONFIRMER && KRc.ligneRaccordAConfirmer) {
                    var ft = KRc.ligneRaccordAConfirmer();
                    kitG.push({ code: ft.code, name: customName(ft), status: 'Obligatoire',
                                optExplicit: true, optBalance: true });
                    return;
                }
                kitG.push({
                    code: c.pn || c.code,
                    name: customName(c),
                    status: c.status === 'r' ? 'Obligatoire' : (c.status === 'v' ? 'À vérifier' : 'Optionnel'),
                    optExplicit: !!(c.opt && String(c.opt).trim()),
                    // marque les lignes rattachees a la balance : le filet de securite
                    // juste en dessous s'en sert pour savoir s'il doit intervenir.
                    optBalance: c.opt === 'balance'
                });
            });
        }
        // FILET DE SECURITE (Jacquot, 2026-09-03) : une balance ne s'installe pas
        // sans raccord hydraulique. Si la machine choisie n'en porte AUCUN au
        // dossier, la soumission doit le DIRE au lieu de rester muette — 1 906
        // chargeuses sur 2 022 (94 %) sont dans ce cas et n'affichaient rien.
        // Regle et libelles dans js/kit-rules.js, la source unique ; elle se retire
        // d'elle-meme des qu'un vrai numero est saisi pour la machine.
        var KRb = window.KitRules || {};
        // 2026-12-08 : seulement si une BALANCE (Scale-Pro / Scale-Lite) est choisie —
        // une imprimante seule ne demande pas de fitting.
        if (KRb.raccordBalanceRequis && KRb.raccordBalanceRequis(type)
            && document.querySelector('#toggle-balance input[name="balance-type"]:checked')
            && !kitG.some(function (it) { return it.optBalance; })) {
            var rc = KRb.ligneRaccordAConfirmer();
            kitG.push({
                code: rc.code,
                name: customName(rc),
                status: 'Obligatoire',
                optExplicit: true,
                optBalance: true
            });
        }
        return kitG;
    }

    var fabUp = fab.toUpperCase();

    // Excavatrice : etat reel (defaut + override) via la source unique js/kit-rules.js,
    // identique a la page machine / BD / export. Le statut derive de l'etat AFFICHE :
    //   'r' -> Obligatoire, 'j' -> Optionnel, 'v' -> A verifier, 'na' -> masque.
    // #12 : un override 'r' sur 0001/0002/0005/0008 s'affiche desormais Obligatoire
    //       (avant : statut fige sur une liste ALWAYS_OBLIG -> override rouge ignore).
    // #13 : applyOverride(isExc=true) applique "drain 0009 jamais jaune" + _removed.
    var excState = window.KitRules.applyOverride(
        window.KitRules.excDefaults(specs, modele),
        currentBomOverrides || {}, true);

    // BOM item names (fallback si _bom_labels absent)
    var BOM_NAMES = {
        '0000': 'Machine avec cabine (kit de base)',
        '0001': 'Option Hauteur',
        '0002': 'Option Rotation',
        '0004': 'Option mini excavatrice',
        '0005': 'Multi Axes complet',
        '0008': 'Gestion swing boom',
        '0009': 'Drain hydraulique',
        '0070': 'Boite (GC)',
        '0304': 'Option rotation cremaillere'
    };
    var bomCodePrefix = {'0000':'1500-','0001':'1500-','0002':'1500-','0004':'1500-','0005':'1500-','0008':'1500-','0009':'1500-','0070':'1000-','0304':'1500-'};

    var kit = [];
    window.KitRules.EXC_CODES.forEach(function(bCode){
        var st = excState[bCode] || 'na';
        if (st === 'na') return;
        var optE = catalogueOpt(bCode);
        if (bCode === '0009') optE = window.KitRules.drainOption(optE);   // drain = limiteur, toujours
        if (optE && !optionIsSelected(optE)) return;
        // BD maitre : PN + description longue depuis _bom_labels; fallback sur les constantes locales.
        var info = bomDescInfo(type, bCode);
        var fullCode = (info && info.pn) ? info.pn : ((bomCodePrefix[bCode] || '1500-') + bCode);
        var nm = (info && info.desc) ? info.desc : (BOM_NAMES[bCode] || bCode);
        kit.push({
            code: fullCode,
            name: nm,
            status: st === 'v' ? 'À vérifier' : (st === 'r' ? 'Obligatoire' : 'Optionnel'),
            optExplicit: !!optE,
            estDrain: bCode === '0009'
        });
    });

    // Harnais de coupure — obligatoire, defaut calcule par la source unique js/kit-rules.js
    var _h = window.KitRules.harnais(fabUp, modele);
    var hCode = _h.code; var hName = 'Harnais ' + _h.name;

    // Override eventuel (libelles : meme source unique)
    if (currentBomOverrides && currentBomOverrides.harnais) {
        var _ho = window.KitRules.harnaisOverride(currentBomOverrides.harnais);
        hCode = _ho.code; hName = 'Harnais ' + _ho.name;
    }
    kit.push({ code: hCode, name: hName, status: 'Obligatoire' });

    // Custom rows from edit-machine.html (_custom) — visibles selon leur option (c.opt)
    if (currentBomOverrides && Array.isArray(currentBomOverrides._custom)){
        currentBomOverrides._custom.forEach(function(c){
            if (c.status === 'na') return;
            // Piece liee au drain (ex. support Z01A-0307) : elle sort JUSTE SOUS la ligne
            // 1500-0009, aux memes conditions qu'elle (option du drain comprise).
            if (c.opt === 'drain') {
                var iDr = -1;
                kit.forEach(function (it, i) { if (it.estDrain || it.suitDrain) iDr = i; });
                if (iDr < 0) return;
                kit.splice(iDr + 1, 0, {
                    code: c.pn || c.code,
                    name: customName(c),
                    status: c.status === 'r' ? 'Obligatoire' : 'Optionnel',
                    optExplicit: kit[iDr].optExplicit,
                    suitDrain: true
                });
                return;
            }
            if (!customItemVisible(c, type)) return;
            kit.push({
                code: c.pn || c.code,
                name: customName(c),
                status: c.status === 'r' ? 'Obligatoire' : 'Optionnel',
                optExplicit: !!(c.opt && String(c.opt).trim())
            });
        });
    }

    return kit;
}

function hideOptions() {
    optionsSection.style.display = 'none';
    // Plus de machine choisie : ses specifications ne doivent pas rester a l'ecran (on
    // les voyait encore apres un ajout au panier, sous un modele vide).
    var _specs = document.getElementById('specs-section');
    if (_specs) _specs.style.display = 'none';
    emptyState.style.display = 'block';
    removeRequestPanel();
    var _sb = document.getElementById('soumission-submit'); if (_sb) _sb.style.display = '';
}

// ---- Demande d'ajout d'une machine absente de la BD (meme mecanisme que le Portail Machine) ----
function portalToken() {
    try { return (JSON.parse(localStorage.getItem('portal_user')) || {}).token || ''; } catch(e) { return ''; }
}
function removeRequestPanel() {
    var p = document.getElementById('soumission-request-panel');
    if (p) p.remove();
}
// fab === null : fabricant absent de la liste, saisi dans la fenetre.
function showSoumissionCustomModelModal(type, fab) {
    var t = function(k, fb){ return (typeof i18n !== 'undefined') ? i18n.t(k) : fb; };
    var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var fabLibre = (fab === null);
    var existing = document.getElementById('custom-model-modal');
    if (existing) existing.remove();
    var modal = document.createElement('div');
    modal.id = 'custom-model-modal';
    modal.className = 'custom-modal-overlay';
    modal.innerHTML =
        '<div class="custom-modal">' +
        '<h3>' + t('soum.req_title', 'Machine absente de la liste') + '</h3>' +
        '<p class="modal-desc">' + (fabLibre ? '' : esc(fab) + ' — ') + t('type.' + type, type) + '</p>' +
        (fabLibre ? '<input type="text" id="custom-fab-name" class="modal-input" placeholder="' + t('soum.req_fab_ph', 'Nom du fabricant') + '" autocomplete="off" style="margin-bottom:0.5rem">' : '') +
        '<input type="text" id="custom-model-name" class="modal-input" placeholder="' + t('soum.req_model_ph', 'Nom du modele') + '" autocomplete="off">' +
        '<input type="text" id="custom-model-year" class="modal-input" inputmode="numeric" placeholder="' + t('soum.req_year_ph', 'Annee (ex: 2026)') + '" autocomplete="off" style="margin-top:0.5rem">' +
        '<div class="modal-buttons">' +
        '<button id="modal-cancel" class="modal-btn modal-btn-cancel">' + t('common.annuler', 'Annuler') + '</button>' +
        '<button id="modal-create" class="modal-btn modal-btn-create">' + t('soum.req_continue', 'Continuer') + '</button>' +
        '</div></div>';
    document.body.appendChild(modal);
    var fabF = document.getElementById('custom-fab-name');
    var nameF = document.getElementById('custom-model-name');
    var yearF = document.getElementById('custom-model-year');
    (fabF || nameF).focus();
    document.getElementById('modal-cancel').addEventListener('click', function(){
        modal.remove();
        if (fabLibre) { selectFabricant.value = ''; resetFrom('annee'); }
        else selectModele.value = '';
        hideOptions();
    });
    document.getElementById('modal-create').addEventListener('click', function(){
        var fb = fabLibre ? fabF.value.trim() : fab;
        var nm = nameF.value.trim(); var yr = yearF.value.trim();
        if (fabLibre && !fb) { fabF.style.borderColor = 'red'; return; }
        if (fabLibre) {
            // Deja dans la liste sous une autre casse ou avec des espaces ? On prend
            // le fabricant existant plutot que de demander un doublon.
            var norm = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); };
            var connu = Object.keys(machinesData[type] || {}).filter(function (f) {
                return f.charAt(0) !== '_' && norm(f) === norm(fb);
            })[0];
            if (connu) {
                modal.remove();
                selectFabricant.value = connu;
                doFabChange();
                return;
            }
        }
        if (!nm) { nameF.style.borderColor = 'red'; return; }
        if (!/^\d{4}$/.test(yr)) { yearF.style.borderColor = 'red'; return; }
        var demander = function () { modal.remove(); showSoumissionRequestPanel(type, fb, nm, yr); };
        // La machine est-elle deja dans la base (autre casse, espaces, variante) ? (Steve, 2026-10-08)
        // Fabricant tapé (absent de ce type) : seule la vérification « autre type » s'applique.
        if (!window.machineMatch) { demander(); return; }
        machineMatch.verifierAvantDemande({
            data: machinesData, type: type, fab: fb, modele: nm, annee: yr, modal: modal,
            onContinuer: demander,
            onAnnuler: function () {
                modal.remove();
                if (fabLibre) { selectFabricant.value = ''; resetFrom('annee'); } else selectModele.value = '';
                hideOptions();
            },
            onChoisir: function (y, m) { modal.remove(); ouvrirMachineExistante(type, fb, y, m); },
            // Même modèle sous un autre type (Steve, 2026-11-24) : on bascule le type et on l'ouvre.
            onAutreType: function (ty, f, y, m) {
                modal.remove();
                selectType.value = ty; doTypeChange();
                selectFabricant.value = f; doFabChange();
                ouvrirMachineExistante(ty, f, y, m);
            },
            // Le modele existe dans un autre type, mais pas pour l'annee demandee (Steve, 2026-12-09) :
            // on bascule le type et le fabricant, puis on offre la demande d'ajout de cette annee.
            onDemanderAutreType: function (ty, f, m, y) {
                modal.remove();
                selectType.value = ty; doTypeChange();
                selectFabricant.value = f; doFabChange();
                showSoumissionRequestPanel(ty, f, m, y);
            }
        });
    });
    if (fabF) fabF.addEventListener('keydown', function(e){ if (e.key === 'Enter') nameF.focus(); if (e.key === 'Escape') document.getElementById('modal-cancel').click(); });
    nameF.addEventListener('keydown', function(e){ if (e.key === 'Enter') yearF.focus(); if (e.key === 'Escape') document.getElementById('modal-cancel').click(); });
    yearF.addEventListener('keydown', function(e){ if (e.key === 'Enter') document.getElementById('modal-create').click(); if (e.key === 'Escape') document.getElementById('modal-cancel').click(); });
}
// Ouvre une machine deja dans la base, proposee a la place d'une demande d'ajout.
function ouvrirMachineExistante(type, fab, annee, modele) {
    removeRequestPanel();
    viderFiltreModele();
    populateModeles(type, fab, null);
    selectModele.value = modele;
    doModeleChange();
    if (selectAnnee.value !== String(annee) &&
        selectAnnee.querySelector('option[value="' + CSS.escape(String(annee)) + '"]')) {
        selectAnnee.value = String(annee);
        doAnneeChange();
    }
    memoriserSelection();
}
function showSoumissionRequestPanel(type, fab, modele, annee) {
    var t = function(k, fb){ return (typeof i18n !== 'undefined') ? i18n.t(k) : fb; };
    var specsSection = document.getElementById('specs-section');
    if (specsSection) specsSection.style.display = 'none';
    optionsSection.style.display = 'none';
    emptyState.style.display = 'none';
    var _sb = document.getElementById('soumission-submit'); if (_sb) _sb.style.display = 'none';
    removeRequestPanel();
    var panel = document.createElement('section');
    panel.id = 'soumission-request-panel';
    panel.className = 'options-section';
    panel.innerHTML =
        '<div class="kit-request-box">' +
        '<p class="kit-request-text">⚠ ' + fab + ' ' + modele + ' (' + annee + ') ' + t('soum.req_absent', "n'est pas dans la base de donnees.") + '</p>' +
        '<button type="button" id="soum-db-request-btn" class="kit-request-btn kit-request-btn-db">' + t('js.req_add_to_db', "📋 Demander l'ajout a la BD") + '</button>' +
        '</div>';
    document.querySelector('main').appendChild(panel);
    document.getElementById('soum-db-request-btn').addEventListener('click', function(){
        submitMachineRequest({ type: type, fab: fab, modele: modele, annee: annee }, this);
    });
}
function submitMachineRequest(info, btnEl) {
    var t = function(k, fb){ return (typeof i18n !== 'undefined') ? i18n.t(k) : fb; };
    var prev = btnEl ? btnEl.textContent : '';
    if (btnEl) { btnEl.disabled = true; btnEl.textContent = t('js.req_sending', 'Envoi...'); }
    portalFetchKey('machine_requests')
        .then(function(r){ return r.json(); })
        .then(function(data){
            var list = [];
            if (data && data.value) { try { list = JSON.parse(data.value) || []; } catch(e){ list = []; } }
            if (!Array.isArray(list)) list = [];
            var dup = list.some(function(r){
                return r && r.status === 'active' && r.type === info.type &&
                    (r.fab || '') === (info.fab || '') && (r.modele || '') === (info.modele || '') &&
                    String(r.annee || '') === String(info.annee || '');
            });
            if (dup) { if (btnEl) btnEl.textContent = t('js.req_exists', '✓ Demande deja enregistree'); return null; }
            var u = currentUser || {};
            list.push({
                id: 'req_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
                type: info.type, fab: info.fab, modele: info.modele, annee: info.annee,
                requester: u.name || u.username || '', requesterEmail: u.username || '',
                date: new Date().toISOString().slice(0, 19).replace('T', ' '),
                note: '(via soumission)', status: 'active'
            });
            return fetch(API_URL, {
                method: 'POST', headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify({ action: 'save', key: 'machine_requests', value: JSON.stringify(list), pin: portalToken() })
            }).then(function(r){ return r.json(); }).then(function(){
                if (btnEl) btnEl.textContent = t('js.req_done', '✓ Demande enregistree');
                notifyMachineRequest(info, u.name || u.username || '');
            });
        })
        .catch(function(){ if (btnEl) { btnEl.disabled = false; btnEl.textContent = prev; } alert(t('js.req_error', "Erreur lors de l'envoi de la demande. Reessayez.")); });
}

// Notifie par courriel (envoi backend sendsoumission) les adresses de la liste
// 'machine_request_emails' quand une nouvelle demande de machine est enregistree
// depuis la soumission. Liste geree dans l'admin ; si vide, aucun courriel. Echec
// silencieux (la demande est deja enregistree cote KV).
function notifyMachineRequest(info, requesterName) {
    var tt = function(k, p) { return (typeof i18n !== 'undefined') ? i18n.t(k, p) : k; };
    portalFetchKey('machine_request_emails')
        .then(function(r) { return r.json(); })
        .then(function(data) {
            var emails = [];
            if (data && data.value) { try { emails = JSON.parse(data.value) || []; } catch(e) { emails = []; } }
            if (!Array.isArray(emails) || !emails.length) return;
            var typeLabel = (typeof i18n !== 'undefined') ? i18n.t('type.' + info.type) : info.type;
            var lines = [
                tt('email.machinereq_body_header'),
                '',
                tt('email.note_details'),
                tt('email.note_type', { type: typeLabel }),
                tt('email.note_fab', { fab: info.fab }),
                tt('email.note_modele', { modele: info.modele }),
                tt('email.note_annee', { annee: info.annee }),
                tt('email.machinereq_requester', { name: requesterName || '—' }),
                '',
                '---',
                tt('email.note_footer')
            ];
            var text = lines.join('\n');
            var html = '<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-line">' + lines.join('\n') + '</div>';
            var subject = tt('email.machinereq_subject', { fab: info.fab, modele: info.modele, annee: info.annee });
            fetch(API_URL, {
                method: 'POST', headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify({ action: 'sendsoumission', to: emails.join(','), subject: subject, html: html, text: text, pin: portalToken() })
            }).catch(function() {});
        })
        .catch(function() {});
}

// Submit
var submitBtn = document.getElementById('soumission-submit');
if (submitBtn) {
    submitBtn.addEventListener('click', function() {
        // Panier non vide : la demande porte sur TOUTES ses machines (envoyerPanier).
        if (panierActif()) { envoyerPanier(); return; }
        var type = selectType.value;
        var fab = selectFabricant.value;
        var annee = selectAnnee.value;
        var modele = selectModele.value;
        // Sans machine, fabricant/modele/annee sont vides PAR CONCEPTION : ce garde
        // renvoyait donc en silence et le bouton paraissait mort.
        if (!estSansMachine() && (!fab || !modele || !annee)) return;

        // La liste canonique (window.__selectionRows) doit refleter la selection
        // AVANT les garde-fous : c'est elle qui dit s'il y a une installation a
        // facturer, donc si la question doit avoir une reponse.
        try { updateSelectedSummary(); } catch (e) {}

        // Champs obligatoires : le courriel ne part pas si un seul est vide.
        // Chaque case vide passe en encadre rouge; redevient normale des qu'on la remplit.
        var REQUIRED_FIELDS = [
            { id: 'soumission-company',      reqKey: 'soumission.company_required', phKey: 'soumission.company_placeholder' },
            { id: 'soumission-nb-systemes',  reqKey: 'soumission.nb_required',       phKey: 'soumission.nb_systemes_placeholder' },
            { id: 'soumission-lieu',         reqKey: 'soumission.lieu_required',     phKey: 'soumission.lieu_placeholder' }
        ];
        // Sans machine, dire CE QU'EST l'equipement est obligatoire — c'est la seule
        // chose qui remplace les quatre selecteurs pour les ventes internes. Laisser
        // ce champ facultatif rendrait la soumission moins lisible qu'avant, alors
        // que le but est l'inverse.
        // Employe non vendeur : le vendeur responsable est obligatoire (seul lui recevra la demande)
        if (doitChoisirVendeur()) {
            REQUIRED_FIELDS.unshift({ id: 'soumission-vendeur', reqKey: 'soumission.vendeur_required', phKey: null });
        }
        // Sans machine : « Nombre d'unites » cache, donc pas exige (voir afficherModeSansMachine).
        if (estSansMachine()) {
            REQUIRED_FIELDS = REQUIRED_FIELDS.filter(function (f) { return f.id !== 'soumission-nb-systemes'; });
        }
        if (selectType.value === SANS_MACHINE) {
            REQUIRED_FIELDS.unshift({ id: 'soumission-equipement',
                                      reqKey: 'soumission.equipement_required',
                                      phKey: 'soumission.equipement_placeholder' });
        }
        // Le client installe : il n'y a plus de site e-Trak a declarer. Exiger un
        // lieu d'installation le forcerait a ecrire « n/a » — inventer une donnee
        // pour passer un champ. Vaut pour TOUT mode depuis le 2026-09-02, la
        // question etant desormais posee sur toute soumission. On exige le « non »
        // explicite : sans reponse, le lieu reste obligatoire (et le garde-fou
        // suivant arrete l'envoi de toute facon).
        if (reponseInstall() === 'non') {
            REQUIRED_FIELDS = REQUIRED_FIELDS.filter(function (f) {
                return f.id !== 'soumission-lieu';
            });
        }
        var _firstEmpty = marquerChampsVides(REQUIRED_FIELDS);
        // « Installation par e-Trak ? » n'a pas de valeur par defaut : sans reponse,
        // la soumission ne part pas. C'est ce qui garantit qu'aucun prix n'est
        // publie sans que le vendeur ait tranche — un defaut par defaut aurait
        // forcement ete faux pour la moitie des cas.
        // Depuis le 2026-09-02 la question est posee sur TOUTE soumission — mais
        // seulement quand il y a quelque chose a installer, sinon on bloquerait
        // l'envoi sur une boite que personne ne voit.
        if (selectionAInstallation() && !reponseInstall()) {
            signalerQuestionInstallation();
            return;
        }
        // « Camera 360 » cochee sans kit (4 ou 6) choisi : rien ne part (Steve, 2026-10-14).
        if (window.kit360Manquant && window.kit360Manquant()) return;
        if (window.grueManquant && window.grueManquant()) return;   // camera de grue incomplete
        if (window.chariotManquant && window.chariotManquant()) return;   // camera de chariot incomplete

        if (_firstEmpty) { _firstEmpty.focus(); return; }

        // Courriel du client : FACULTATIF, mais s'il est rempli il doit etre
        // plausible. Une adresse fautive ici ne fait pas rebondir un courriel
        // (le client n'est pas destinataire), elle donne a e-Trak un moyen de
        // rappel qui ne marche pas — le defaut se decouvrirait bien plus tard.
        if (courrielClientRefuse()) return;

        // No limiteur check — options obligatoires only shown when limiteur selected

        // Collect toggle box states with codes (same logic as summary)
        var optionsOn = [];
        var optionsOff = [];
        var accessoires = [];   // creusage / camera : codes a lister a la suite du Kit Machine

        // Limiteur (exclusive) + IDC combined
        var _limChecked = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
        var _limVal = _limChecked ? _limChecked.value : '';
        var _anyLim = !!_limVal;

        var _idcBox = document.querySelector('[data-option="Indicateur de charge"]');
        var _hasIDC = _idcBox && _idcBox.classList.contains('active');

        var _limPart = _limVal ? 'Limiteur ' + _limVal : '';

        if (_limPart && _hasIDC) {
            optionsOn.push(_limPart + ' / IDC');
        } else if (_limPart) {
            optionsOn.push(_limPart);
        } else if (_hasIDC) {
            optionsOn.push('IDC Complet');
        }
        if (!_anyLim) optionsOff.push('Limiteur de portee');
        if (!_hasIDC) optionsOff.push('Indicateur de charge');

        // Creusage (checkboxes — can select both)
        var _creus2d = document.getElementById('creus-2d');
        var _creusLaser = document.getElementById('creus-laser');
        if (_creus2d && _creus2d.checked) { var _c2d = creusage2dCode(); var _n2d = libelle2d(); optionsOn.push(_n2d); accessoires.push({ code: _c2d, name: _n2d }); }
        var _creusEx = document.getElementById('creus-limexist');
        if (_creus2d && _creus2d.checked && _creusEx && _creusEx.checked && !_creusEx.disabled) optionsOn.push('Limit-Pro deja installe sur la machine');
        if (_creusLaser && _creusLaser.checked) { optionsOn.push('Reference laser'); accessoires.push({ code: '1000-0009', name: 'Reference laser' }); }
        if (!(_creus2d && _creus2d.checked) && !(_creusLaser && _creusLaser.checked)) optionsOff.push('Guide de creusage');

        // Camera
        var _camBox = document.getElementById('toggle-camera');
        var _equipLignes = (window.grueActive && window.grueActive()) ? window.grueLignes()
                         : (window.chariotActive && window.chariotActive()) ? window.chariotLignes() : null;
        if (_equipLignes) {
            _equipLignes.forEach(function (g) {
                optionsOn.push(g.desc);
                accessoires.push({ code: g.code, name: g.desc });
            });
        } else if (_camBox && _camBox.classList.contains('active')) {
            var _camRadio = _camBox.querySelector('input[name="camera-type"]:checked');
            if (_camRadio) {
                var _camName = 'Camera ' + _camRadio.value;
                var _camCode = getCode(_camName);      // code cherche SANS le suffixe
                var _camAff = _camName + camQteSuffixe();
                optionsOn.push(_camAff);
                accessoires.push({ code: _camCode, name: _camAff });
            } else {
                optionsOn.push('Camera');
            }
        } else {
            optionsOff.push('Camera');
        }

        // Options secondaires nacelle (cumulables) — chacune part dans le courriel
        // avec son PN, sinon le vendeur recevrait une soumission incomplete.
        var _nacBoxE = document.getElementById('toggle-nacelle-opts');
        if (_nacBoxE && _nacBoxE.style.display !== 'none') {
            var _nacSel = _nacBoxE.querySelectorAll('input[name="nacelle-opt"]:checked');
            if (_nacSel.length) {
                _nacSel.forEach(function (cb) {
                    var info = bomDescInfo('Nacelle', cb.value);
                    var nom = (info && info.desc) ? info.desc : ('Option ' + cb.value);
                    optionsOn.push(nom);
                    accessoires.push({ code: (info && info.pn) ? info.pn : ('1500-' + cb.value), name: nom });
                });
            } else {
                optionsOff.push('Options nacelle');
            }
        }

        // Other toggles (skip handled ones)
        document.querySelectorAll('.toggle-box').forEach(function(box) {
            if (box.id === 'toggle-limiteur') return;
            if (box.id === 'toggle-camera') return;
            if (box.id === 'toggle-balance') return;
            if (box.id === 'toggle-godet-avant') return;   // traite juste en dessous
            // Nacelle : traite plus bas, sous-option par sous-option (cumulables).
            if (box.id === 'toggle-nacelle-opts') return;
            if (box.dataset.option === 'Indicateur de charge') return;
            if (box.dataset.option === 'Guide de creusage') return;
            var name = box.dataset.option;
            if (box.classList.contains('active')) {
                optionsOn.push(name);
                var od = INDIVIDUAL_CODES[name];
                if (od) accessoires.push({ code: od[0].code, name: name });
            } else {
                optionsOff.push(name);
            }
        });

        // Limiteur du godet avant : seulement sur retrocaveuse (tuile masquee ailleurs).
        var _godetE = godetAvantInfo();
        if (_godetE) {
            optionsOn.push(_godetE.desc);
            accessoires.push({ code: _godetE.pn, name: _godetE.desc });
        } else if (selectType.value === 'Retrocaveuse') {
            optionsOff.push('Limiteur godet avant');
        }

        // Balance : modele choisi + imprimante eventuelle, dans le courriel aussi.
        var _balBoxE = document.getElementById('toggle-balance');
        if (_balBoxE && _balBoxE.classList.contains('active')) {
            var _balSelE = _balBoxE.querySelector('input[name="balance-type"]:checked');
            if (_balSelE && BALANCE_PRODUITS[_balSelE.value]) {
                var _bE = BALANCE_PRODUITS[_balSelE.value];
                optionsOn.push(_bE.desc);
                accessoires.push({ code: _bE.code, name: _bE.desc });
            }
            var _impSelE = _balBoxE.querySelector('input[name="balance-imp"]:checked');
            if (_impSelE && produitBalance(_impSelE.value)) {
                var _iE = produitBalance(_impSelE.value);
                optionsOn.push(_iE.desc);
                accessoires.push({ code: _iE.code, name: _iE.desc });
            }
        } else {
            optionsOff.push('Balance');
        }

        var comment = (document.getElementById('soumission-comment').value || '').trim();
        function _fieldVal(id){ var el = document.getElementById(id); return el ? (el.value || '').trim() : ''; }
        var companyName = _fieldVal('soumission-company');
        // Vide si le role n'a pas de client final : le champ n'existe alors pas a
        // l'ecran, et une valeur restee en cache ne doit pas partir quand meme.
        var clientEmail = valeurCourrielClient();
        var nbSystemes = estSansMachine() ? '' : _fieldVal('soumission-nb-systemes');
        var lieuInstall = _fieldVal('soumission-lieu');
        var dateInstall = _fieldVal('soumission-date-install');
        var userName = currentUser ? currentUser.name : i18n.t('common.user_not_connected');
        var dest = destinatairesDemande();
        if (!dest) return;
        var vendeurEmail = dest.vendeurEmail, vendeurName = dest.vendeurName;
        var subject = i18n.t('email.soumission_subject', { fab: fab, modele: modele, annee: annee });
        // Tout ce qui decrit LA MACHINE (kit, prix, installation, Epicor) : voir
        // photoMachine(). Le reste du courriel (client, lieu, vendeur) est commun.
        var photo = photoMachine();

        // Le courriel part tout de suite. Les codes produit de la machine sont deja dans
        // la liste de l'ecran (loadProductCodes au choix de la machine, repris par
        // photoMachine depuis 449529b). La relecture serveur faite ici avant le
        // 2026-11-12 etait ignoree et retardait l'ouverture de 1 a 15 s, sans rien a
        // l'ecran : un 2e clic ouvrait alors deux courriels.
        var body = corpsDemandeMachine(photo, {
            company: companyName, clientEmail: clientEmail, nbSystemes: nbSystemes, lieu: lieuInstall,
            dateInstall: dateInstall, comment: comment, userName: userName
        }, dest);
        compterSoumission([{ photo: photo, unites: unitesMachine() }], body);
        lancerCourriel(dest.toAll, subject, body, texteEpicor(photo.epicor));
        viderInfosClient();
    });
}

// Corps du courriel d'UNE machine, sans rien envoyer : sert a l'envoi ET a « Copier la
// demande » (preparer une soumission sans s'envoyer de courriel, Steve 2026-09-30).
// c = champs communs (entreprise, courriel client, unites, lieu, date, commentaire,
// demandeur) ; dest = destinatairesDemande() (pour le vendeur).
function corpsDemandeMachine(photo, c, dest) {
        var companyName = c.company, clientEmail = c.clientEmail, nbSystemes = c.nbSystemes,
            lieuInstall = c.lieu, dateInstall = c.dateInstall, comment = c.comment, userName = c.userName;
        var vendeurName = dest.vendeurName, vendeurEmail = dest.vendeurEmail;
        var body =
            i18n.t('email.soumission_header') + '\n' +
            '================================\n\n';

        // Compagnie/dealer + installation + Notes (top of email)
        if (companyName) {
            body += i18n.t('email.company', { name: companyName }) + '\n';
        }
        // Juste sous le nom de l'entreprise : les deux se lisent ensemble.
        if (clientEmail) {
            body += i18n.t('email.client_email', { email: clientEmail }) + '\n';
        }
        if (nbSystemes) {
            body += i18n.t('email.nb_units', { n: nbSystemes }) + '\n';
        }
        if (lieuInstall) {
            body += i18n.t('email.location', { loc: lieuInstall }) + '\n';
        }
        if (dateInstall) {
            body += i18n.t('email.install_date', { date: dateInstall }) + '\n';
        }
        if (photo.notes) {
            body += i18n.t('email.notes_machine', { notes: photo.notes }) + '\n';
        }
        if (companyName || clientEmail || nbSystemes || lieuInstall || dateInstall || photo.notes) {
            body += '\n';
        }

        body += texteMachine(photo);

        // Bloc Epicor (point 1) : une ligne par item, deux colonnes separees par
        // une tabulation (Code / Qte). Luna le copie depuis le courriel et le
        // colle directement dans la grille de commande Epicor.
        var _epiBlock = texteEpicor(photo.epicor);
        if (_epiBlock) {
            body += '\n' + i18n.t('email.epicor_header') + '\n' + _epiBlock + '\n';
        }

        if (comment) {
            body += '\n' + i18n.t('email.additional_info') + '\n  ' + comment + '\n';
        }

        if (vendeurName) {
            body += '\n' + i18n.t('email.vendeur', { name: vendeurName, email: vendeurEmail }) + '\n';
        }

        body += '\n--------------------------------\n' +
            i18n.t('email.requested_by', { name: userName }) + '\n' +
            'Portail e-Trak\n' +
            'https://etraksolutions.github.io/portal-machine-V2/';
        return body;
}

// ===========================================================================
// PHOTO D'UNE MACHINE — tout ce que le courriel dit de LA machine configuree a
// l'ecran, fige dans un objet simple (aucune reference au DOM). Base du panier
// multi-machines (demande de Gord) : chaque machine ajoutee sera une photo, et le
// courriel empilera texteMachine() de chacune. Pour une seule machine, le courriel
// reste identique a celui d'avant le decoupage (selenium_photo_machine_test.py).
// ===========================================================================
// Specs reprises dans le courriel ; les valeurs inhabituelles sont mises en evidence.
var EMAIL_SPEC_FIELDS = ['Type de traction', 'Type de boom', 'Swing boom', 'Voltage machine (V/type)'];

function photoMachine() {
    var type = selectType.value, fab = selectFabricant.value,
        annee = selectAnnee.value, modele = selectModele.value;
    // Il y avait ici (dans le clic d'envoi) un `var kitItems = getKitSummary(...)`
    // jamais lu : les produits du courriel viennent des lignes A L'ECRAN
    // (window.__selectionRows), pas d'un second calcul. Retire le 2026-09-03.
    var fiche = (machinesData[type] && machinesData[type][fab] && machinesData[type][fab][annee] &&
                 machinesData[type][fab][annee][modele]) || {};
    var specs = {};
    EMAIL_SPEC_FIELDS.forEach(function (k) { if (fiche[k] !== undefined) specs[k] = fiche[k]; });
    // Produits : EXACTEMENT la meme selection que l'ecran, repli sur l'ancienne
    // liste plate si la version structuree manque.
    var produits = window.__selectionRows || [];
    if (produits.length === 0 && window.__selectionLines) {
        produits = window.__selectionLines.map(function (l) {
            var i = l.indexOf(' — ');
            return { code: i >= 0 ? l.slice(0, i).trim() : '', name: i >= 0 ? l.slice(i + 3) : l, oblig: false };
        });
    }
    var lim = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
    var eq = document.getElementById('soumission-equipement');
    var copie = function (o) { var c = {}; for (var k in o) c[k] = o[k]; return c; };
    var lignes = lignesFacturables();
    // Une ligne de main-d'oeuvre pure (1500-0004-Install) qui n'est PAS facturee — le
    // client installe — ne figure pas non plus dans « Produits demandes » : elle etait
    // listee comme produit obligatoire alors qu'elle n'est ni dans les totaux ni dans le
    // bloc Epicor (decision de Steve, 2026-09-30). Meme regle que lignesFacturables().
    produits = produits.filter(function (r) {
        if (!r.code || !estMainOeuvrePure(r.code)) return true;
        return lignes.some(function (l) { return l.seule && l.name === r.name; });
    });
    return {
        devise: DEVISE,
        sansMachine: estSansMachine(),
        equipement: eq ? (eq.value || '').trim() : '',
        type: type, fab: fab, modele: modele, annee: annee,
        specs: specs,
        notes: (currentNotes || '').trim(),
        installation: reponseInstall(),                 // 'oui' | 'non' | ''
        // + recette de hauteur nacelle absente ou non validee : la soumission le dit (« sous reserve »).
        aValider: aValiderItems().concat((function () {
            var et = etatRecetteNacelle(lim ? lim.value : '');
            return et ? [{ code: '', name: et.titre }] : [];
        })()),
        multiAxeRetro: !!(lim && lim.value === 'Multi-axe' && type === 'Retrocaveuse'),
        couverture360: window.couverture360Ligne ? window.couverture360Ligne() : '',   // js/couverture-360.js
        produits: produits.map(copie),                  // [{code, name, oblig}]
        lignes: lignes.map(copie),                      // tableau de prix a l'ecran
        epicor: buildEpicorRows()                       // [{code, qty}]
    };
}

// Texte du courriel propre a une machine : identification, avertissements, specs,
// produits et totaux. Les notes machine et le bloc Epicor sont poses par l'appelant
// (en tete du courriel et apres les totaux, comme avant le decoupage).
// dansPanier : la ligne « === Machine i de n : ... === » identifie deja la machine,
// on ne la repete pas.
function texteMachine(p, dansPanier) {
    var t = '';
    // UNE ligne d'identification (demande de Steve, 2026-09-29), au lieu du bloc
    // Type / Fabricant / Modele / Annee : « Machine : Excavatrice Caterpillar 320 (2024) ».
    // Sans machine, le champ libre la remplace : « __sans_machine__ » ne dirait rien
    // aux ventes internes.
    if (!dansPanier) {
        t += (p.type === CHARIOT)
            ? i18n.t('email.machine_ligne', { machine: libelleMachine(p) }) + '\n'
            : p.sansMachine
            ? i18n.t('email.equipement_ligne', { eq: p.equipement || '—' }) + '\n'
            : i18n.t('email.machine_ligne', { machine: i18n.t('type.' + p.type) + ' ' + libelleMachine(p) }) + '\n';
    }

    // Le dire explicitement, quel que soit le mode : sans cette ligne, une
    // soumission sans montant d'installation se lit comme un oubli de prix,
    // pas comme un choix du vendeur.
    if (p.installation === 'non') t += i18n.t('email.install_client') + '\n';

    // Warning : items du kit a valider
    if (p.aValider.length > 0) {
        t += (typeof i18n !== 'undefined') ? i18n.t('email.validate_items') : '\n*** ATTENTION - ITEMS A VALIDER (a confirmer avec e-Trak) ***\n';
        p.aValider.forEach(function (i) { t += '  /!\\ ' + i.name + (i.code ? ' (' + i.code + ')' : '') + '\n'; });
    }

    // Multi-axe sur retrocaveuse : analyse ingenierie requise avant soumission.
    if (p.multiAxeRetro) {
        t += (typeof i18n !== 'undefined') ? i18n.t('email.multiaxe_engineering') : '\n*** MULTI-AXE SUR RETROCAVEUSE : doit etre ANALYSE PAR L\'INGENIERIE avant la soumission. ***\n';
    }

    // Calcul « 4 ou 6 cameras » de la couverture 360, s'il a ete fait (Steve, 2026-10-14).
    if (p.couverture360) t += '\n' + p.couverture360 + '\n';

    // Plus de bloc « Specifications » dans le courriel : juge inutile par Steve
    // (2026-09-29). photo.specs reste dans la photo, au cas ou on le remettrait.

    if (p.produits.length > 0) {
        var anyOblig = false;
        t += '\n' + i18n.t('email.products_header') + '\n';
        p.produits.forEach(function (r) {
            if (r.oblig) anyOblig = true;
            var mark = r.oblig ? '* ' : '';
            t += '  - ' + mark + (r.code ? r.code + '  ' : '') + r.name + '\n';
        });
        if (anyOblig) t += i18n.t('email.kit_included') + '\n';
    }

    // Totaux calcules sur les MEMES lignes que le tableau a l'ecran et que le
    // bloc Epicor (lignesFacturables) — plus de calcul parallele ici.
    var tot = totauxLignes(p.lignes);
    // Une seule ligne de totaux en bas (prix indicatifs, hors taxes) — aucune si un
    // prix reste a valider : un total partiel se lirait comme le prix complet.
    if (tot.aValider.length) {
        t += '\n' + i18n.t('email.prix_a_valider', { codes: tot.aValider.join(', ') }) + '\n';
    } else if (tot.pieces > 0 || tot.installation > 0) {
        t += '\n' + i18n.t('email.total_parts') + ' : ' + fmtPrice(tot.pieces) +
             '   |   ' + i18n.t('email.total_install') + ' : ' + fmtPrice(tot.installation) +
             '   ' + i18n.t('email.total_indicative') + '\n';
    }
    var _dev = texteDevise(p.lignes, p.devise || 'CAD');
    if (_dev) t += _dev;
    return t;
}

function totauxLignes(lignes) {
    var tot = { pieces: 0, installation: 0, aValider: [] };
    lignes.forEach(function (l) {
        if (l.prixAValider && tot.aValider.indexOf(l.code) < 0) tot.aValider.push(l.code);
        if (typeof l.montant !== 'number') return;
        if (l.kind === 'install') tot.installation += l.montant; else tot.pieces += l.montant;
    });
    return tot;
}

// Bloc Epicor d'une liste [{code, qty}] : « code<TAB>qte » par ligne.
function texteEpicor(rows) {
    return rows.map(function (r) { return [r.code, r.qty].join('\t'); }).join('\n');
}

// ===========================================================================
// PANIER MULTI-MACHINES — demande de Gord ; decisions de Steve (2026-09-29) :
//  - chaque machine a son nombre d'unites, qui multiplie ses quantites et ses prix ;
//  - « Installation par e-Trak ? » se repond par machine ; le lieu reste commun ;
//  - le courriel porte UN SEUL BLOC EPICOR, au bas, qui repete les lignes de chaque
//    machine a la suite, sans les additionner (Steve, 2026-09-30 ; remplace le bloc
//    par machine du 2026-09-29) ;
//  - 10 machines au plus par soumission.
// Une machine du panier = sa photo (le texte du courriel) + l'etat de l'ecran (pour la
// remettre a l'ecran avec « Modifier » ou « Dupliquer ») + son nombre d'unites. Le
// panier vit dans l'onglet (sessionStorage) : un rechargement ne le perd pas ; il se
// vide apres l'envoi.
// ===========================================================================
var PANIER_MAX = 10;
var panierPosition = null;   // place d'une machine sortie par « Modifier » (y revient)

function unitesMachine() {
    if (estSansMachine()) return 1;     // champ cache sans machine (2026-12-01)
    var el = document.getElementById('soumission-nb-systemes');
    var n = el ? parseInt(el.value, 10) : NaN;
    return n > 0 ? n : 1;
}

function panierSauver() {
    try { sessionStorage.setItem(PANIER_CLE, JSON.stringify(panier)); } catch (e) {}
}

function libelleMachine(p) {
    if (p.type === CHARIOT) return i18n.t('type.' + CHARIOT) + (p.equipement ? ' — ' + p.equipement : '');
    if (p.sansMachine) return p.equipement || i18n.t('panier.sans_machine');
    return p.fab + ' ' + p.modele + ' (' + p.annee + ')';
}

// Etat de l'ecran : ce qu'il faut pour remettre la machine a l'ecran telle quelle.
function etatEcran() {
    var coches = [], actives = [];
    document.querySelectorAll('#options-section input[type=checkbox], #options-section input[type=radio]')
        .forEach(function (c) { if (c.checked && c.id) coches.push(c.id); });
    document.querySelectorAll('#options-section .toggle-box.active')
        .forEach(function (b) { if (b.id) actives.push(b.id); });
    var eq = document.getElementById('soumission-equipement'), cq = document.getElementById('cam-qte');
    return { type: selectType.value, fab: selectFabricant.value, annee: selectAnnee.value, modele: selectModele.value,
             equipement: eq ? eq.value : '', coches: coches, actives: actives,
             camQte: cq ? cq.value : '', unites: String(unitesMachine()),
             grue: window.grueEtat ? window.grueEtat() : null,
             chariot: window.chariotEtat ? window.chariotEtat() : null };
}

// Remet une machine a l'ecran : selecteurs (sans passer par la fenetre « Reinitialiser »),
// puis tuiles et sous-options dans l'ordre ou elles etaient cochees, puis reponses.
function restaurerEtat(e) {
    var SOUS_PANNEAU = ['toggle-limiteur', 'toggle-camera', 'toggle-creusage', 'toggle-balance'];
    selectType.value = e.type;
    doTypeChange();
    if (e.type === SANS_MACHINE || e.type === CHARIOT) {
        var eq = document.getElementById('soumission-equipement');
        if (eq) { eq.value = e.equipement || ''; eq.dispatchEvent(new Event('input', { bubbles: true })); }
    } else {
        selectFabricant.value = e.fab;
        doFabChange();
        selectAnnee.value = e.annee;
        selectModele.value = e.modele;
        doModeleChange();
    }
    memoriserSelection();
    // Tuiles simples (et limiteur maitre de la pompe a beton) : un clic les active. Les
    // tuiles a sous-options s'activent d'elles-memes quand on coche leurs sous-options.
    (e.actives || []).forEach(function (id) {
        var b = document.getElementById(id);
        if (!b || b.classList.contains('active')) return;
        if (SOUS_PANNEAU.indexOf(id) >= 0 && !(id === 'toggle-limiteur' && e.type === 'Pompe a Beton')) return;
        b.click();
    });
    (e.coches || []).forEach(function (id) {
        if (id.indexOf('install-etrak-') === 0) return;
        var c = document.getElementById(id);
        if (c && !c.checked) c.click();
    });
    var c2b = document.getElementById('creus-2booms');
    if (c2b && !c2b.disabled && c2b.checked !== ((e.coches || []).indexOf('creus-2booms') >= 0)) c2b.click();
    var cq = document.getElementById('cam-qte');
    if (cq && e.camQte) { cq.value = e.camQte; cq.dispatchEvent(new Event('change', { bubbles: true })); }
    if (e.grue && window.grueRestaurer) window.grueRestaurer(e.grue);
    if (e.chariot && window.chariotRestaurer) window.chariotRestaurer(e.chariot);
    var nb = document.getElementById('soumission-nb-systemes');
    if (nb) nb.value = e.unites || '';
    (e.coches || []).forEach(function (id) {
        if (id.indexOf('install-etrak-') !== 0) return;
        var c = document.getElementById(id);
        if (c && !c.checked) c.click();
    });
    try { updateSelectedSummary(); } catch (x) {}
}

// Une machine est configuree a l'ecran (au moins un produit dans la selection).
function machineEcranPrete() {
    return optionsSection.style.display !== 'none' && (window.__selectionRows || []).length > 0;
}

// Garde-fous propres a la machine avant de l'ajouter : memes regles que l'envoi d'une
// seule machine pour ce qui la concerne (equipement, unites, installation).
function machineEcranValide() {
    try { updateSelectedSummary(); } catch (e) {}
    if (!machineEcranPrete()) { alert(i18n.t('panier.rien_a_ajouter')); return false; }
    var champs = estSansMachine() ? [] :
                 [{ id: 'soumission-nb-systemes', reqKey: 'soumission.nb_required', phKey: 'soumission.nb_systemes_placeholder' }];
    if (selectType.value === SANS_MACHINE) {
        champs.unshift({ id: 'soumission-equipement', reqKey: 'soumission.equipement_required',
                         phKey: 'soumission.equipement_placeholder' });
    }
    var vide = marquerChampsVides(champs);
    if (vide) { vide.focus(); vide.scrollIntoView({ block: 'center' }); return false; }
    if (selectionAInstallation() && !reponseInstall()) { signalerQuestionInstallation(); return false; }
    if (window.kit360Manquant && window.kit360Manquant()) return false;   // « Camera 360 » sans kit 4 / 6
    if (window.grueManquant && window.grueManquant()) return false;       // camera de grue incomplete
    if (window.chariotManquant && window.chariotManquant()) return false; // camera de chariot incomplete
    return true;
}

// Vide la machine a l'ecran (pas les informations du client). Le TYPE et le FABRICANT
// restent choisis : un client qui a plusieurs machines les a souvent du meme type et du
// meme fabricant (demande de Steve, 2026-09-29). On repart du modele ; les selecteurs
// restent modifiables pour une machine differente.
function viderEcranMachine() {
    var type = selectType.value, fab = selectFabricant.value;
    // Options de la machine ajoutee : decochees. Restees cochees (meme cachees), elles
    // faisaient ouvrir la fenetre « Reinitialiser ? » au choix de la machine suivante.
    document.querySelectorAll('#options-section .toggle-box').forEach(function (box) {
        box.classList.remove('active', 'open');
        var st = box.querySelector('.toggle-status');
        if (st) st.textContent = 'OFF';
    });
    document.querySelectorAll('#options-section input[type=checkbox], #options-section input[type=radio]')
        .forEach(function (c) { c.checked = false; });
    if (window.couverture360Maj) window.couverture360Maj();
    ['soumission-nb-systemes', 'soumission-equipement'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.value = '';
    });
    if (type === SANS_MACHINE || type === CHARIOT) {
        doTypeChange();                 // reste en mode sans machine, equipement a ressaisir
    } else if (type && fab && machinesData[type] && machinesData[type][fab]) {
        doFabChange();                  // garde type + fabricant, vide annee / modele / options
    } else {
        afficherModeSansMachine(false);
        selectType.value = '';
        resetFrom('fabricant');
        btnReset.style.display = 'none';
    }
    memoriserSelection();
    try { updateSelectedSummary(); } catch (e) {}
}

function ajouterAuPanier() {
    if (panier.length >= PANIER_MAX) { alert(i18n.t('panier.max', { n: PANIER_MAX })); return false; }
    if (!machineEcranValide()) return false;
    var item = { photo: photoMachine(), etat: etatEcran(), unites: unitesMachine() };
    if (panierPosition !== null && panierPosition <= panier.length) panier.splice(panierPosition, 0, item);
    else panier.push(item);
    panierPosition = null;
    panierSauver();
    viderEcranMachine();
    rendrePanier();
    var sec = document.getElementById('panier-section');
    if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
}

function rendrePanier() {
    try { majDevise(); } catch (e) {}
    var sec = document.getElementById('panier-section'), liste = document.getElementById('panier-liste');
    if (!sec || !liste) return;
    sec.style.display = panierActif() ? '' : 'none';
    majSectionCommune();
    try { majEtiquetteLieu(); } catch (e) {}
    var esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    var compte = document.getElementById('panier-compte');
    if (compte) compte.textContent = panierActif() ? '(' + panier.length + ' / ' + PANIER_MAX + ')' : '';
    var prix = !sansAccesPrix(), totP = 0, totI = 0, incomplet = false;
    liste.innerHTML = panier.map(function (it, i) {
        var p = it.photo, t = totauxLignes(p.lignes);
        totP += t.pieces; totI += t.installation;
        if (t.aValider.length) incomplet = true;
        var detail = [i18n.t('panier.nb_produits', { n: p.produits.length })];
        if (p.installation === 'oui') detail.push(i18n.t('panier.install_oui'));
        if (p.installation === 'non') detail.push(i18n.t('panier.install_non'));
        if (prix && t.aValider.length) detail.push(i18n.t('panier.prix_a_valider'));
        else if (prix && (t.pieces || t.installation)) detail.push(i18n.t('panier.sous_total') + ' : ' + fmtPrice(t.pieces + t.installation));
        return '<div class="panier-item" data-i="' + i + '">' +
            '<div class="panier-item-texte">' +
              '<div class="panier-item-titre"><span class="panier-num">' + (i + 1) + '.</span> ' +
                esc(it.unites + ' × ' + libelleMachine(p)) + '</div>' +
              '<div class="panier-item-detail">' + esc(detail.join(' · ')) + '</div>' +
            '</div>' +
            '<div class="panier-item-actions">' +
              '<button type="button" class="panier-action" data-act="modifier">' + esc(i18n.t('panier.modifier')) + '</button>' +
              '<button type="button" class="panier-action" data-act="dupliquer">' + esc(i18n.t('panier.dupliquer')) + '</button>' +
              '<button type="button" class="panier-action panier-retirer" data-act="retirer">' + esc(i18n.t('panier.retirer')) + '</button>' +
            '</div></div>';
    }).join('');
    var tot = document.getElementById('panier-total');
    if (tot) tot.textContent = (prix && incomplet) ? i18n.t('soum.total_a_valider')
        : (prix && (totP || totI))
        ? i18n.t('panier.total_general', { pieces: fmtPrice(totP), install: fmtPrice(totI) }) : '';
    var sb = document.getElementById('soumission-submit');
    if (sb) sb.innerHTML = panierActif() ? i18n.t('panier.envoyer', { n: panier.length }) : i18n.t('soumission.submit');
}

// Clic sur Modifier / Dupliquer / Retirer d'une machine du panier.
function actionPanier(ev) {
    var btn = ev.target.closest && ev.target.closest('button[data-act]');
    if (!btn) return;
    var i = parseInt(btn.closest('.panier-item').getAttribute('data-i'), 10);
    var it = panier[i];
    if (!it) return;
    var act = btn.getAttribute('data-act');
    if (act === 'retirer') {
        if (!confirm(i18n.t('panier.confirmer_retirer', { machine: libelleMachine(it.photo) }))) return;
        panier.splice(i, 1);
        if (panierPosition !== null && panierPosition > i) panierPosition--;
        panierSauver();
        rendrePanier();
        return;
    }
    // Modifier / Dupliquer : la machine revient a l'ecran. Celle qui y est, si elle n'a
    // pas ete ajoutee, serait perdue : on demande.
    if (machineEcranPrete() && !confirm(i18n.t('panier.confirmer_remplacer'))) return;
    if (act === 'modifier') {
        panier.splice(i, 1);
        panierPosition = i;
        panierSauver();
    } else {
        panierPosition = null;
    }
    restaurerEtat(it.etat);
    rendrePanier();
    var sel = document.getElementById('select-type');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Informations communes et bouton d'envoi : visibles des qu'une machine est a l'ecran
// OU que le panier contient une machine (sinon on ne pourrait plus l'envoyer).
function majSectionCommune() {
    var c = document.getElementById('commun-section');
    if (c) c.style.display = (optionsSection.style.display !== 'none' || panierActif()) ? '' : 'none';
}

// Envoi de toutes les machines du panier, en un seul courriel.
function envoyerPanier() {
    if (machineEcranPrete()) {
        if (confirm(i18n.t('panier.ajouter_avant_envoi'))) { if (!ajouterAuPanier()) return; }
    }
    if (!panierActif()) return;
    var champs = [{ id: 'soumission-company', reqKey: 'soumission.company_required', phKey: 'soumission.company_placeholder' }];
    if (doitChoisirVendeur()) champs.unshift({ id: 'soumission-vendeur', reqKey: 'soumission.vendeur_required', phKey: null });
    // Le lieu d'installation n'est exige que si au moins une machine est installee par e-Trak.
    if (!panier.every(function (it) { return it.photo.installation === 'non'; })) {
        champs.push({ id: 'soumission-lieu', reqKey: 'soumission.lieu_required', phKey: 'soumission.lieu_placeholder' });
    }
    var vide = marquerChampsVides(champs);
    if (vide) { vide.focus(); return; }
    if (courrielClientRefuse()) return;
    var dest = destinatairesDemande();
    if (!dest) return;

    var envoyer = function (format) {
        var d = demandePanier(panier, champsCommuns(), dest, format);
        compterSoumission(panier, d.body);
        lancerCourriel(dest.toAll, d.subject, d.body, d.epicor);
        // Envoye : le panier se vide. Le texte complet reste dans le panneau « Copier la
        // demande » si le courriel ne s'ouvre pas.
        panier = [];
        panierPosition = null;
        panierSauver();
        rendrePanier();
        viderInfosClient();
    };
    // Plusieurs machines : une seule soumission ou une par machine ? La question est
    // posee a l'envoi, sans choix par defaut (Steve, 2026-10-06 ; vient de la question
    // posee a Gord).
    if (panier.length >= 2) demanderFormatSoumission(panier.length, envoyer);
    else envoyer('une');
}

// Fenetre « Format de la soumission » : appelle suite('une') ou suite('par_machine').
// « Annuler » ferme sans rien envoyer : le panier reste intact.
function demanderFormatSoumission(n, suite) {
    var modal = document.getElementById('modal-format');
    if (!modal) { suite('une'); return; }
    document.getElementById('modal-format-text').textContent = i18n.t('panier.format_text', { n: n });
    modal.style.display = 'flex';
    var fermer = function () { modal.style.display = 'none'; };
    document.getElementById('modal-format-cancel').onclick = fermer;
    document.getElementById('modal-format-une').onclick = function () { fermer(); suite('une'); };
    document.getElementById('modal-format-par-machine').onclick = function () { fermer(); suite('par_machine'); };
}

// Apres l'envoi d'une demande : les informations du client se vident, pour que la
// soumission suivante (souvent un autre client) ne reparte pas avec l'ancien nom
// (decision de Steve, 2026-09-30 ; avant, c'etait le changement de machine qui les
// effacait). Le vendeur choisi reste. Tant que rien n'est modifie ensuite,
// « Copier la demande » et « Copier pour Epicor » reprennent la demande ENVOYEE
// (window.__envoiRecent) : c'est le secours quand le courriel ne s'ouvre pas.
var CHAMPS_CLIENT = ['soumission-company', 'soumission-client-email', 'soumission-lieu',
                     'soumission-date-install', 'soumission-comment'];
function viderInfosClient() {
    CHAMPS_CLIENT.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.value = '';
    });
    window.__envoiRecent = true;
    try { majEtiquetteLieu(); } catch (e) {}
}
// Toute saisie ou tout choix fait apres l'envoi (tuiles d'options comprises, qui se
// cliquent) : c'est une nouvelle demande. Les clics dans le panneau de copie et sur
// « ? » ne comptent pas : ce sont eux qui doivent retrouver la demande envoyee.
['input', 'change', 'click'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
        var t = e.target;
        if (ev === 'click' && t && t.closest && t.closest('#soumission-fallback, #soumission-help-toggle')) return;
        window.__envoiRecent = false;
    }, true);
});

// Champs communs a toute la demande (client, lieu, date, commentaire, demandeur).
function champsCommuns() {
    var val = function (id) { var el = document.getElementById(id); return el ? (el.value || '').trim() : ''; };
    return {
        company: val('soumission-company'), clientEmail: valeurCourrielClient(), nbSystemes: val('soumission-nb-systemes'),
        lieu: val('soumission-lieu'), dateInstall: val('soumission-date-install'), comment: val('soumission-comment'),
        userName: currentUser ? currentUser.name : i18n.t('common.user_not_connected')
    };
}

// Objet, corps et bloc Epicor d'une demande a plusieurs machines, sans rien envoyer :
// sert a l'envoi du panier ET a « Copier la demande » (Steve, 2026-09-30).
// format (choisi a l'envoi, Steve 2026-10-06) :
//  - 'une'         : une seule soumission, total general et UN bloc Epicor au bas ;
//  - 'par_machine' : une soumission par machine, chaque machine suivie de SON bloc
//                    Epicor, sans total general ; Luna colle un bloc par soumission.
//  - absent        : comme 'une', sans la ligne « Format demande » (« Copier la demande »).
function demandePanier(items, c, dest, format) {
    var company = c.company, clientEmail = c.clientEmail, lieu = c.lieu,
        dateInstall = c.dateInstall, comment = c.comment, userName = c.userName;
    var n = items.length;
    var parMachine = format === 'par_machine' && n >= 2;
    var body = i18n.t('email.soumission_header') + '\n' + '================================\n\n';
    if (company) body += i18n.t('email.company', { name: company }) + '\n';
    if (clientEmail) body += i18n.t('email.client_email', { email: clientEmail }) + '\n';
    if (lieu) body += i18n.t('email.location', { loc: lieu }) + '\n';
    if (dateInstall) body += i18n.t('email.install_date', { date: dateInstall }) + '\n';
    body += i18n.t('email.panier_nb', { n: n }) + '\n';
    if (format && n >= 2) {
        body += i18n.t(parMachine ? 'email.format_par_machine' : 'email.format_une', { n: n }) + '\n';
    }
    var totP = 0, totI = 0, blocs = [], incompletP = false;
    items.forEach(function (it, i) {
        var p = it.photo;
        // Le type en minuscules devant la machine : « 1 × excavatrice Hitachi ZX135US-7H (2026) ».
        var ident = p.sansMachine ? libelleMachine(p) : i18n.t('type.' + p.type).toLowerCase() + ' ' + libelleMachine(p);
        body += '\n' + i18n.t(parMachine ? 'email.panier_soumission' : 'email.panier_machine',
                              { i: i + 1, n: n, q: it.unites, machine: ident }) + '\n';
        if (!p.sansMachine) body += i18n.t('email.nb_units', { n: it.unites }) + '\n';
        if (p.notes) body += i18n.t('email.notes_machine', { notes: p.notes }) + '\n';
        body += texteMachine(p, true);
        // Lignes Epicor de la machine : sous la machine (une soumission par machine),
        // sinon gardees pour LE bloc du bas du courriel.
        var epi = texteEpicor(p.epicor);
        if (epi) {
            blocs.push(epi);
            if (parMachine) body += '\n' + i18n.t('email.epicor_header_soumission', { i: i + 1 }) + '\n' + epi + '\n';
        }
        var t = totauxLignes(p.lignes);
        totP += t.pieces; totI += t.installation;
        if (t.aValider.length) incompletP = true;
    });
    if (!parMachine && incompletP) {
        body += '\n================================\n' + i18n.t('email.total_a_valider') + '\n';
    } else if (!parMachine && (totP > 0 || totI > 0)) {
        body += '\n================================\n' + i18n.t('email.panier_total') + '\n' +
                i18n.t('email.total_parts') + ' : ' + fmtPrice(totP) +
                '   |   ' + i18n.t('email.total_install') + ' : ' + fmtPrice(totI) +
                '   ' + i18n.t('email.total_indicative') + '\n';
    }
    if (comment) body += '\n' + i18n.t('email.additional_info') + '\n  ' + comment + '\n';
    if (dest.vendeurName) body += '\n' + i18n.t('email.vendeur', { name: dest.vendeurName, email: dest.vendeurEmail }) + '\n';
    // UN SEUL bloc Epicor, au bas du courriel (Steve, 2026-09-30) : les lignes de chaque
    // machine, a la suite, dans l'ordre du panier. Un code present sur deux machines
    // revient deux fois (pas d'addition). Aucune ligne vide : Luna colle tout le bloc
    // d'un coup dans la grille Epicor, et une ligne vide y ferait une rangee vide.
    var epicorPanier = blocs.join('\n');
    if (epicorPanier && !parMachine) body += '\n' + i18n.t('email.epicor_header') + '\n' + epicorPanier + '\n';
    body += '\n--------------------------------\n' +
        i18n.t('email.requested_by', { name: userName }) + '\n' +
        'Portail e-Trak\n' +
        'https://etraksolutions.github.io/portal-machine-V2/';
    var liste = items.map(function (it) { return libelleMachine(it.photo); }).join(', ');
    if (liste.length > 110) liste = liste.slice(0, 107) + '...';
    return { subject: i18n.t(parMachine ? 'email.panier_subject_par_machine' : 'email.panier_subject', { n: n, liste: liste }),
             body: body, epicor: epicorPanier };
}

// La demande EN COURS de preparation, sans rien envoyer : le panier (plus la machine
// prete a l'ecran, comme a l'envoi), sinon la machine a l'ecran. null s'il n'y a rien.
// Sert a « Copier la demande » : le vendeur prepare sa soumission sans s'envoyer de
// courriel (Steve, 2026-09-30). Aucun garde-fou d'envoi ici : on copie ce qui est saisi.
function demandeEnCours() {
    // Juste apres un envoi, rien de modifie : c'est la demande envoyee qu'on copie.
    if (window.__envoiRecent) return null;
    try { updateSelectedSummary(); } catch (e) {}
    var ecran = machineEcranPrete();
    if (!panierActif() && !ecran) return null;
    // Destinataires sans l'alerte de destinatairesDemande() si les courriels de vente ne
    // sont pas encore charges : une copie n'a pas a etre bloquee pour ca.
    var dest = (salesEmails.length > 0 && destinatairesDemande()) || { toAll: '', vendeurName: '', vendeurEmail: '' };
    var c = champsCommuns();
    if (panierActif()) {
        var items = panier.slice();
        if (ecran) items.push({ photo: photoMachine(), unites: unitesMachine() });
        var d = demandePanier(items, c, dest);
        return { to: dest.toAll, cc: '', subject: d.subject, body: d.body };
    }
    var photo = photoMachine();
    return {
        to: dest.toAll, cc: '',
        subject: i18n.t('email.soumission_subject', { fab: selectFabricant.value, modele: selectModele.value, annee: selectAnnee.value }),
        body: corpsDemandeMachine(photo, c, dest)
    };
}

(function () {
    var b = document.getElementById('panier-ajouter');
    if (b) b.addEventListener('click', ajouterAuPanier);
    var l = document.getElementById('panier-liste');
    if (l) l.addEventListener('click', actionPanier);
    // Le nombre d'unites multiplie le tableau : il se redessine a chaque changement.
    var nb = document.getElementById('soumission-nb-systemes');
    if (nb) nb.addEventListener('input', function () { try { updateSelectedSummary(); } catch (e) {} });
    // Toute apparition ou disparition de la section machine met a jour la section commune.
    if (window.MutationObserver) {
        new MutationObserver(majSectionCommune).observe(optionsSection, { attributes: true, attributeFilter: ['style'] });
    }
    window.addEventListener('langchange', rendrePanier);
    rendrePanier();
})();

// Encadre en rouge chaque champ obligatoire vide (message dans le placeholder), le
// remet normal des qu'on le remplit. Renvoie le premier champ vide, ou null.
function marquerChampsVides(fields) {
    var _firstEmpty = null;
    fields.forEach(function(f) {
        var el = document.getElementById(f.id);
        if (!el) return;
        if (!(el.value || '').trim()) {
            el.style.border = '2px solid #ff4444';
            if (!_firstEmpty) _firstEmpty = el;
            if (f.phKey) {
                var _msg = (typeof i18n !== 'undefined') ? i18n.t(f.reqKey) : '';
                if (_msg) el.setAttribute('placeholder', _msg);
            }
            var _clear = function() {
                el.style.border = '';
                if (f.phKey) {
                    var _p = (typeof i18n !== 'undefined') ? i18n.t(f.phKey) : '';
                    if (_p) el.setAttribute('placeholder', _p);
                }
                el.removeEventListener('input', _clear);
                el.removeEventListener('change', _clear);
            };
            el.addEventListener('input', _clear);
            el.addEventListener('change', _clear);
        }
    });
    return _firstEmpty;
}

// « Installation par e-Trak ? » sans reponse : encadre rouge et defilement jusqu'a la
// question ; l'encadre part a la premiere reponse.
function signalerQuestionInstallation() {
    var _boite = document.getElementById('install-question-box');
    if (_boite) {
        _boite.style.border = '2px solid #ff4444';
        _boite.style.borderRadius = '6px';
        _boite.style.padding = '.4rem .6rem';
        _boite.scrollIntoView({ block: 'center' });
        var _clr = function () {
            _boite.style.border = ''; _boite.style.padding = '';
            document.querySelectorAll('input[name="install-etrak"]')
                    .forEach(function (r) { r.removeEventListener('change', _clr); });
        };
        document.querySelectorAll('input[name="install-etrak"]')
                .forEach(function (r) { r.addEventListener('change', _clr); });
    }
}

// Courriel du client rempli mais invalide : on le signale et on refuse l'envoi (true).
function courrielClientRefuse() {
    var _elClient = document.getElementById('soumission-client-email');
    if (_elClient && !courrielClientValide()) {
        _elClient.classList.add('champ-invalide');
        _elClient.focus();
        alert((typeof i18n !== 'undefined')
              ? i18n.t('soumission.client_email_invalid')
              : "L'adresse courriel du client n'est pas valide.");
        var _clrCl = function () {
            _elClient.classList.remove('champ-invalide');
            _elClient.removeEventListener('input', _clrCl);
        };
        _elClient.addEventListener('input', _clrCl);
        return true;
    }
    return false;
}

// Destinataires de la demande : equipe des ventes + vendeur concerne. null si les
// courriels de vente ne sont pas encore charges (alerte, puis nouvel essai).
function destinatairesDemande() {
    // Get vendeur from user profile (dealer/distributeur have vendeurEmail)
    // Vendeur concerne : associe au client, le vendeur lui-meme, ou celui choisi par
    // un employe (vendeurDestinataire). Seul lui reste parmi les vendeurs destinataires.
    var vendeurEmail = vendeurDestinataire();
    var vendeurName = '';
    if (vendeurEmail) {
        var v = vendeursList.find(function(vv) { return String(vv.email || '').toLowerCase() === vendeurEmail; });
        vendeurName = v ? v.name : vendeurEmail;
    }

    if (salesEmails.length === 0) {
        alert((typeof i18n !== 'undefined') ? i18n.t('soumission.emails_not_loaded') : 'Les courriels de vente ne sont pas encore charges. Veuillez patienter quelques secondes et reessayer.');
        // Retry loading
        fetch(API_URL + '?action=get&key=sales_emails')
            .then(function(r) { return r.json(); })
            .then(function(data) { if (data.value) { try { salesEmails = JSON.parse(data.value); } catch(e) {} } });
        return null;
    }
    // Separateur point-virgule (Outlook ne separe PAS les adresses par virgule dans
    // un lien mailto -> il les met toutes dans un seul champ invalide et le courriel
    // ne part pas). Filtre aussi les entrees vides/espaces.
    var mailTo = filtrerVendeurs(salesEmails
        .map(function(e) { return (e || '').trim(); })
        .filter(function(e) { return e; }), vendeurEmail)
        .join(';');
    // Le vendeur attitre (dealer/distributeur) devient un DESTINATAIRE PRINCIPAL
    // (dans le "A", avec les ventes) plutot qu'une simple copie : ainsi il part
    // toujours avec la demande, y compris dans le texte du panneau "copier" si le
    // client courriel ne s'ouvre pas. Dedoublonne (au cas ou le vendeur serait deja
    // dans la liste de vente). Meme separateur ';' (Outlook).
    var toAll = mailTo;
    if (vendeurEmail) {
        var _already = mailTo.split(';').some(function(e) { return e.trim().toLowerCase() === vendeurEmail.toLowerCase(); });
        if (!_already) toAll = mailTo ? (mailTo + ';' + vendeurEmail) : vendeurEmail;
    }
    return { toAll: toAll, vendeurEmail: vendeurEmail, vendeurName: vendeurName };
}

// Statistiques d'utilisation (2026-12-22) : signale au serveur qu'une demande a ete preparee,
// avec le nombre de machines (unites comprises). Rien d'autre ne part. La MEME demande
// regeneree (courriel ferme par erreur) ne compte pas deux fois. Jamais bloquant.
function compterSoumission(items, body) {
    try {
        if (!currentUser || !currentUser.token || currentUser.isGuest) return;
        var h = 0;
        for (var i = 0; i < body.length; i++) h = (h * 31 + body.charCodeAt(i)) | 0;
        if (sessionStorage.getItem('soum_comptee') === String(h)) return;
        sessionStorage.setItem('soum_comptee', String(h));
        var n = items.reduce(function (t, it) { return t + (it.photo.sansMachine ? 1 : (parseInt(it.unites, 10) || 1)); }, 0);
        fetch(API_URL, {
            method: 'POST', headers: { 'Content-Type': 'text/plain' }, keepalive: true,
            body: JSON.stringify({ action: 'logsoumission', token: currentUser.token, machines: n })
        }).catch(function () {});
    } catch (e) {}
}

// Ouvre le courriel de la demande (ou le repli « demande longue ») et prepare le
// panneau « Copier la demande / Copier pour Epicor ».
function lancerCourriel(toAll, subject, body, epicor) {
    var mailUrl = 'mailto:' + toAll + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    // Memorise le contenu pour le bouton "Copier la demande" (panneau de secours) :
    // le vendeur est dans le "A", donc visible aussi dans la version copiee.
    window.__lastSoumissionEmail = { to: toAll, cc: '', subject: subject, body: body };
    window.__lastSoumissionEpicor = epicor;
    // Cache un eventuel panneau de secours d'un envoi precedent.
    hideSoumissionFallback();
    window.__soumissionLongue = null;
    // Demande trop longue pour un lien mailto : Outlook et Windows le coupent
    // sans prevenir (voir MAILTO_MAX). On copie le corps complet et on ouvre un
    // courriel avec seulement destinataires + objet, ou il reste a coller.
    if (mailUrl.length > MAILTO_MAX) {
        envoyerDemandeLongue(toAll, subject, body);
        return;
    }
    // Point 2 : le panneau de copie (Copier la demande / Copier pour Epicor) est
    // TOUJOURS affiche apres une generation, pas seulement si le courriel echoue.
    renderSoumissionFallback(false);
    // Detecte si le client courriel s'ouvre; sinon, bascule le panneau en mode "alerte".
    armMailtoFallback();
    // Envoi via le client courriel de l'utilisateur (part de sa propre adresse).
    ouvrirLienCourriel(mailUrl);
}

// Longueur maximale (lien ENCODE : espace et saut de ligne = 3 caracteres, accent
// = 6) sous laquelle le courriel s'ouvre directement. Mesure du 2026-09-28 sur le
// poste de Steve (navigateur + Outlook classique) : complet jusqu'a 28 266, rien
// ne s'ouvre a 56 468 (limite Windows ~32 000). Les dealers utilisent d'autres
// logiciels (Gmail web, nouvel Outlook, Mac) aux limites inconnues : seuil prudent
// choisi par Steve. Une soumission d'une machine avec prix fait ~3 000.
var MAILTO_MAX = 8000;

// Seul point qui ouvre le client courriel (les tests le remplacent pour lire le lien).
function ouvrirLienCourriel(url) { window.location.href = url; }

// Copie un texte ; ok() si c'est fait, ko() sinon. Sans alert : c'est l'appelant
// qui decide quoi dire.
function copierTexte(text, ok, ko) {
    var repli = function () {
        var fait = false;
        try {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            fait = document.execCommand('copy');
            document.body.removeChild(ta);
        } catch (e) { fait = false; }
        (fait ? ok : ko)();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok).catch(repli);
    } else {
        repli();
    }
}

// Demande longue : corps complet dans le presse-papiers, puis courriel avec les
// destinataires et l'objet deja remplis, et une ligne qui dit de coller. Si la
// copie echoue, on N'OUVRE PAS de courriel (il serait vide) : le panneau passe
// en alerte et le bouton « Copier la demande » prend le relais.
function envoyerDemandeLongue(to, subject, body) {
    var fr = soumissionLang() === 'fr';
    copierTexte(body, function () {
        window.__soumissionLongue = 'copiee';
        renderSoumissionFallback(false);
        armMailtoFallback();
        var invite = fr ? '[Colle ici la demande complète : Ctrl+V]\n\n'
                        : '[Paste the full request here: Ctrl+V]\n\n';
        ouvrirLienCourriel('mailto:' + to + '?subject=' + encodeURIComponent(subject) +
                           '&body=' + encodeURIComponent(invite));
    }, function () {
        window.__soumissionLongue = 'echec';
        renderSoumissionFallback(true);
    });
}

// ===========================================================================
// Panneau de secours "copier/coller" — si le client courriel ne s'ouvre pas.
// Le bouton "Envoyer" ouvre un lien mailto:. Sur un poste sans logiciel de
// courriel par defaut (webmail non configure, navigateur, mobile), rien ne se
// passe. On detecte ce cas et on offre : (1) copier la demande, (2) l'aide de
// configuration. Le bouton "?" permet aussi d'ouvrir ce panneau manuellement.
// ===========================================================================
function soumissionLang() {
    try { return localStorage.getItem('portal_lang') || 'fr'; } catch (e) { return 'fr'; }
}

function hideSoumissionFallback() {
    var box = document.getElementById('soumission-fallback');
    if (box) { box.style.display = 'none'; box.classList.remove('is-auto'); }
}

// Ouvre un brouillon PRE-REMPLI dans le webmail de l'utilisateur (Outlook 365
// web ou Gmail), a partir de la derniere demande generee. Le courriel part alors
// de SA PROPRE boite (donc livre) sans dependre d'un logiciel courriel installe
// -> depanne les postes sans client par defaut (cas de Gord). On evite l'envoi
// serveur (compte Gmail gratuit -> Google supprime les envois en silence, voir
// commit 027cc61). NB : l'URL a une limite de longueur; pour une tres longue
// demande, "Copier la demande" reste le repli sur.
function openWebmail(provider) {
    var m = window.__lastSoumissionEmail;
    var fr = soumissionLang() === 'fr';
    if (!m) {
        alert(fr ? 'Aucune demande a envoyer. Clique d\'abord sur "Envoyer la demande".'
                 : 'Nothing to send. Click "Send the request" first.');
        return;
    }
    var to = String(m.to || '').replace(/;/g, ',');   // webmail : separateur virgule
    var subj = encodeURIComponent(m.subject || '');
    var body = encodeURIComponent(m.body || '');
    var url = (provider === 'gmail')
        ? 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + '&su=' + subj + '&body=' + body
        : 'https://outlook.office.com/mail/deeplink/compose?to=' + encodeURIComponent(to) + '&subject=' + subj + '&body=' + body;
    window.open(url, '_blank');
}

// Rend le panneau. auto=true => le courriel ne s'est pas ouvert (ton "alerte").
function renderSoumissionFallback(auto) {
    var box = document.getElementById('soumission-fallback');
    if (!box) return;
    var fr = soumissionLang() === 'fr';
    var title = auto
        ? (fr ? '📭 Le courriel ne s\'est pas ouvert ?' : '📭 Email didn\'t open?')
        : (fr ? '📋 Envoyer autrement' : '📋 Send another way');
    var text = auto
        ? (fr ? 'Aucun logiciel de courriel par defaut sur cet appareil. Ouvre ta demande directement dans ton webmail (Outlook ou Gmail) avec les boutons ci-dessous — elle partira de ta propre boite. Ou copie-la pour la coller dans un courriel.'
              : 'No default email app on this device. Open your request directly in your webmail (Outlook or Gmail) with the buttons below — it will be sent from your own mailbox. Or copy it to paste into an email.')
        : (fr ? 'Envoie ta demande directement dans ton webmail (Outlook ou Gmail), ou copie-la pour la coller dans un courriel.'
              : 'Send your request directly in your webmail (Outlook or Gmail), or copy it to paste into an email.');
    var copyLabel = fr ? '📋 Copier la demande' : '📋 Copy the request';
    var epicorLabel = fr ? '📋 Copier pour Epicor' : '📋 Copy for Epicor';
    var outlookLabel = fr ? '📧 Ouvrir dans Outlook (web)' : '📧 Open in Outlook (web)';
    var gmailLabel = fr ? '📧 Ouvrir dans Gmail' : '📧 Open in Gmail';
    var helpSummary = fr ? 'Configurer mon courriel par defaut' : 'Set up my default email';
    var helpItems = fr ? [
        '<b>Windows</b> : Parametres → Applications → Applications par defaut → choisir Outlook (ou Courrier) pour le courriel.',
        '<b>Chrome + Gmail</b> : cliquer l\'icone en losange a droite de la barre d\'adresse, puis autoriser Gmail a ouvrir les liens courriel.',
        '<b>iPhone / Android</b> : installer et se connecter a l\'app Mail ou Gmail.',
        'Sinon, utilise simplement le bouton <b>Copier la demande</b> ci-dessus.'
    ] : [
        '<b>Windows</b>: Settings → Apps → Default apps → choose Outlook (or Mail) for email.',
        '<b>Chrome + Gmail</b>: click the diamond icon at the right of the address bar, then allow Gmail to open email links.',
        '<b>iPhone / Android</b>: install and sign in to the Mail or Gmail app.',
        'Otherwise, just use the <b>Copy the request</b> button above.'
    ];
    var itemsHtml = helpItems.map(function (i) { return '<li>' + i + '</li>'; }).join('');
    // Demande trop longue pour le lien courriel (envoyerDemandeLongue).
    var longue = window.__soumissionLongue;
    if (longue === 'copiee' && auto) {
        text += fr ? ' <b>Ta demande complète est déjà copiée</b> : il suffit de la coller (Ctrl+V).'
                   : ' <b>Your full request is already copied</b>: just paste it (Ctrl+V).';
    } else if (longue === 'copiee') {
        title = fr ? '📋 Demande longue : colle-la dans le courriel' : '📋 Long request: paste it into the email';
        text = fr ? 'Ta demande est trop longue pour s\'ouvrir directement dans le courriel. Elle a été <b>copiée au complet</b> : dans le courriel qui vient de s\'ouvrir, colle-la avec <b>Ctrl+V</b> à la place de la ligne entre crochets.'
                  : 'Your request is too long to open directly in the email. It has been <b>copied in full</b>: in the email that just opened, paste it with <b>Ctrl+V</b> in place of the line in brackets.';
    } else if (longue === 'echec') {
        title = fr ? '⚠️ Demande longue : copie-la avant d\'envoyer' : '⚠️ Long request: copy it before sending';
        text = fr ? 'Ta demande est trop longue pour s\'ouvrir directement dans le courriel, et la copie automatique n\'a pas fonctionné. Clique sur <b>Copier la demande</b>, puis colle-la dans un nouveau courriel.'
                  : 'Your request is too long to open directly in the email, and the automatic copy did not work. Click <b>Copy the request</b>, then paste it into a new email.';
    }
    box.className = 'soumission-fallback' + (auto ? ' is-auto' : '');
    box.innerHTML =
        '<p class="soumission-fallback-title">' + title + '</p>' +
        '<p class="soumission-fallback-text">' + text + '</p>' +
        '<button type="button" id="soumission-outlook-btn" class="soumission-copy-btn">' + outlookLabel + '</button>' +
        '<button type="button" id="soumission-gmail-btn" class="soumission-copy-btn" style="margin-top:8px;">' + gmailLabel + '</button>' +
        '<button type="button" id="soumission-copy-btn" class="soumission-copy-btn" style="margin-top:8px;">' + copyLabel + '</button>' +
        '<button type="button" id="soumission-copy-epicor-btn" class="soumission-copy-btn" style="margin-top:8px;">' + epicorLabel + '</button>' +
        '<details class="soumission-fallback-help"><summary>' + helpSummary + '</summary><ul>' + itemsHtml + '</ul></details>';
    box.style.display = 'block';
    var olBtn = document.getElementById('soumission-outlook-btn');
    if (olBtn) olBtn.addEventListener('click', function () { openWebmail('outlook'); });
    var gmBtn = document.getElementById('soumission-gmail-btn');
    if (gmBtn) gmBtn.addEventListener('click', function () { openWebmail('gmail'); });
    var copyBtn = document.getElementById('soumission-copy-btn');
    if (copyBtn) copyBtn.addEventListener('click', copySoumissionRequest);
    var epiBtn = document.getElementById('soumission-copy-epicor-btn');
    if (epiBtn) epiBtn.addEventListener('click', copyEpicorBlock);
}

// Ce panneau est construit en JS au moment du clic : il n a donc aucun attribut
// data-i18n, et translatePage() ne le voit pas. Sans ce reabonnement, un
// panneau ouvert en francais y restait apres une bascule vers l anglais
// (signale par Jacquot le 2026-08-06). On le reconstruit dans la nouvelle
// langue, en conservant son etat « auto » (declenche par un courriel qui ne
// s est pas ouvert) plutot que son etat « ouvert a la main ».
window.addEventListener('langchange', function () {
    var box = document.getElementById('soumission-fallback');
    if (!box || box.style.display === 'none' || !box.innerHTML) return;
    renderSoumissionFallback(box.classList.contains('is-auto'));
});

// Construit le texte complet (destinataires + objet + corps) et le copie.
function copySoumissionRequest() {
    // D'abord la demande en cours (panier ou ecran), sinon la derniere envoyee.
    var m = demandeEnCours() || window.__lastSoumissionEmail;
    var fr = soumissionLang() === 'fr';
    var btn = document.getElementById('soumission-copy-btn');
    if (!m) {
        alert(fr ? 'Aucune demande a copier. Configure une machine ou ajoute-la au panier.'
                 : 'Nothing to copy. Configure a machine or add it to the quote.');
        return;
    }
    var text =
        (fr ? 'A : ' : 'To: ') + (m.to || '').replace(/;/g, '; ') + '\n' +
        (m.cc ? (fr ? 'Cc : ' : 'Cc: ') + m.cc + '\n' : '') +
        (fr ? 'Objet : ' : 'Subject: ') + m.subject + '\n\n' +
        m.body;
    var done = function () {
        if (!btn) return;
        var prev = btn.textContent;
        btn.classList.add('is-copied');
        btn.textContent = fr ? '✓ Copie !' : '✓ Copied!';
        setTimeout(function () { btn.classList.remove('is-copied'); btn.textContent = prev; }, 2500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else {
        legacyCopy(text, done);
    }
}

function legacyCopy(text, cb) {
    try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        if (cb) cb();
    } catch (e) {
        alert((soumissionLang() === 'fr')
            ? 'Impossible de copier automatiquement. Selectionne le texte manuellement.'
            : 'Automatic copy failed. Please select the text manually.');
    }
}

// ===========================================================================
// Bloc "Epicor" (point 1) — Luna colle la soumission dans l'ERP Epicor.
// On produit une ligne par item, colonnes separees par une TABULATION :
//   CODE <tab> QTE
// DEUX COLONNES SEULEMENT, depuis le 2026-08-31 : verification faite par Steve,
// la grille de commande Epicor n'attend que le code et la quantite. La
// description et le prix qu'on envoyait avant decalaient le collage d'autant de
// colonnes. Le courriel continue d'afficher la liste complete des items, avec
// descriptions et prix, juste au-dessus de ce bloc — ce n'est donc pas une perte
// d'information pour le lecteur, seulement un artefact de collage remis droit.
// La quantite est extraite du nom (ex. "... x2" / "... ×2").
// ===========================================================================
function _splitQty(name) {
    var m = String(name || '').match(/\s*[x×]\s*(\d+)\s*$/i);
    if (m) return { qty: parseInt(m[1], 10) || 1, desc: String(name).slice(0, m.index).trim() };
    return { qty: 1, desc: String(name || '').trim() };
}
// Suffixe 4 chiffres d'un code produit (ex. "1500-0208" -> "0208").
function _codeSuffix(c) { var m = String(c || '').match(/(\d{4})\s*$/); return m ? m[1] : ''; }
// Quantite d'une ligne : elle est encodee dans le nom par un suffixe « ×N ».
// Deux emetteurs aujourd'hui — l'inclinometre pompe (…0208), ou N = le nombre de
// sections, et la camera achetee sans machine, ou N = ce que le distributeur
// commande. La regle etait restreinte au code 0208 ; elle honore desormais le
// suffixe partout ou il est present, parce que restreindre par code obligeait a
// modifier cette fonction a chaque nouvel emetteur — et un oubli s'y serait vu
// comme une quantite 1 silencieuse dans Epicor.
// Aucun libelle du catalogue ne se termine par « xN » par accident : verifie sur
// INDIVIDUAL_CODES le 2026-09-01.
// Sert au prix etendu (ecran + courriel) ET a la colonne Qte du bloc Epicor.
function lineQty(code, name) {
    var q = _splitQty(name).qty;
    return q > 1 ? q : 1;
}
// Reponse a « Installation par e-Trak ? » : 'oui', 'non', ou '' si le vendeur n'a
// pas encore repondu. La question vaut pour TOUTE soumission depuis le 2026-09-02
// (demande de Jacquot). Avant, le mode machine renvoyait 'oui' EN DUR : la pose
// etait facturee d'office et rien ne permettait de la retirer, meme quand le
// client installe lui-meme.
function reponseInstall() {
    var r = document.querySelector('input[name="install-etrak"]:checked');
    return r ? r.value : '';
}
// Liseré ambré + mention « reponse requise » sur la boite d'installation, poses
// DES qu'elle apparait et retires au premier clic. La question etait deja
// bloquante a l'envoi (encadre rouge + defilement), mais elle ne se signalait
// qu'au clic sur « Envoyer » : le vendeur remplissait tout le formulaire avant
// d'apprendre qu'il lui manquait une reponse. Le rouge de l'envoi refuse reste
// pose en style inline, donc il l'emporte sur la classe ambre — et l'ambre
// revient de lui-meme quand le rouge est retire, tant que rien n'est repondu.
// offsetParent : la boite peut garder display:flex alors que tout le panneau
// « Options selectionnees » est masque — on ne signale que ce qui est a l'ecran.
function majLisereInstall() {
    var box = document.getElementById('install-question-box');
    if (!box) return;
    var manque = (box.offsetParent !== null) && !reponseInstall();
    box.classList.toggle('install-q-required', manque);
    var hint = document.getElementById('install-q-hint');
    if (hint) hint.hidden = !manque;
}
// Le client installe lui-meme. Tant que la question est sans reponse, on ne
// facture PAS l'installation : afficher un prix que le vendeur n'a pas choisi
// serait pire que d'en afficher un incomplet, et le garde-fou d'envoi l'oblige
// de toute facon a repondre avant que la soumission parte.
function installParClient() {
    return reponseInstall() !== 'oui';
}
// Prix d'une ligne, installation neutralisee si le client installe. Un seul point
// de passage : l'ecran, le courriel et les totaux doivent dire le meme prix, et
// deux calculs paralleles auraient fini par diverger.
function prixLigne(code) {
    var pr = priceFor(code);
    if (installParClient()) return { item: pr.item, install: null, installCode: null };
    return { item: pr.item, install: pr.install, installCode: pr.installCode || null };
}
// Y a-t-il quelque chose a installer dans la selection ? Lu sur la liste de prix
// BRUTE, pas via prixLigne : celle-ci neutralise la pose des que la reponse n'est
// pas « oui », donc s'en servir ici ferait disparaitre la question a l'instant
// meme ou on repond « non ». Sert a n'afficher la question que si elle a un objet,
// et a ne bloquer l'envoi que dans ce cas.
// « Lieu d'installation (obligatoire) » ment des que le client installe lui-meme :
// le champ n'est alors plus exige. L'etiquette suit la reponse. On change aussi
// l'attribut data-i18n, sinon la prochaine bascule de langue remettrait
// « obligatoire » par-dessus (translatePage relit l'attribut, pas le texte).
// Avec un panier, le lieu reste exige tant qu'UNE machine (du panier ou a l'ecran) est
// installee par e-Trak : il est commun a toute la soumission.
function lieuFacultatif() {
    if (deviseUSD()) return true;           // pas de pose e-Trak en USD
    var ecranNon = reponseInstall() === 'non';
    if (!panierActif()) return ecranNon;
    var panierNon = panier.every(function (it) { return it.photo.installation === 'non'; });
    return panierNon && (ecranNon || !machineEcranPrete());
}
function majEtiquetteLieu() {
    var lbl = document.querySelector('label[for="soumission-lieu"]');
    if (!lbl) return;
    var cle = lieuFacultatif() ? 'soumission.lieu_optionnel' : 'soumission.lieu';
    lbl.setAttribute('data-i18n', cle);
    lbl.textContent = i18n.t(cle);
}
function selectionAInstallation() {
    if (deviseUSD()) return false;          // liste US : pas de pose e-Trak
    return (window.__selectionRows || []).some(function (r) {
        var pr = priceFor(r.code);
        if (typeof pr.install === 'number') return pr.install !== 0;
        return !!PRICE_CODES[r.code];    // pas de prix (invite) : drapeau public
    });
}
// LIGNES FACTURABLES — une par chose vendue, produit ET installation. UN SEUL
// point de verite, consomme par le tableau a l'ecran, les totaux du courriel et le
// bloc Epicor. Son absence est exactement ce qui a fait que les installations
// s'affichaient a l'ecran mais ne partaient JAMAIS dans le collage Epicor (signale
// par Jacquot le 2026-09-02) : le bloc etait bati a part, depuis les seuls codes
// produits. Une ligne sans code produit (ligne custom d'un kit) reste affichee
// mais ne descend pas dans Epicor : il n'y a rien a y coller.
// Main-d'oeuvre pure : aucun prix piece, seulement un temps de pose (1500-0004-Install).
function estMainOeuvrePure(code) {
    var brut = priceFor(code);
    return brut.item === null && typeof brut.install === 'number' && brut.install !== 0;
}
function lignesFacturables() {
    var out = [];
    (window.__selectionRows || []).forEach(function (r) {
        var pr = prixLigne(r.code);     // pose neutralisee si le client installe
        var brut = priceFor(r.code);    // liste de prix telle quelle
        // x unites de la machine (decision de Steve, 2026-09-29) : « 2 x CAT 320 » veut
        // dire deux kits, dans le tableau, les totaux ET le bloc Epicor. Pas en mode sans
        // machine : la quantite de cameras y est deja saisie, le nombre d'unites n'est
        // qu'une information (decision de Steve, meme jour).
        var q = lineQty(r.code, r.name) * (estSansMachine() ? 1 : unitesMachine());
        var itemExt = (typeof pr.item === 'number') ? pr.item * q : pr.item;
        var instExt = (typeof pr.install === 'number') ? pr.install * q : pr.install;
        // MAIN-D'OEUVRE PURE — le 1500-0004-Install « option mini » : aucun prix piece,
        // seulement du temps de pose plus long. La ligne EST l'installation, donc
        // elle sort sous le code d'installation, et elle n'existe pas du tout si
        // e-Trak n'installe pas : il n'y a alors aucun temps a facturer.
        if (estMainOeuvrePure(r.code)) {
            if (typeof instExt === 'number' && instExt !== 0) {
                out.push({ code: pr.installCode || r.code, name: r.name, qty: q,
                           montant: instExt, kind: 'install', oblig: r.oblig, seule: true });
            }
            return;
        }
        out.push({ code: r.code, name: r.name, qty: q, montant: itemExt,
                   kind: 'item', oblig: r.oblig, seule: false,
                   prixAValider: prixAValider(r.code) });
        if (typeof instExt === 'number' && instExt !== 0) {
            out.push({ code: pr.installCode || '', name: r.name, qty: q,
                       montant: instExt, kind: 'install', oblig: r.oblig, seule: false });
        }
    });
    return out;
}
// Suffixe « ×N » a coller au libelle de la camera, en mode sans machine seulement.
// Rien au-dessus de 1 ne doit pouvoir sortir du mode machine : c'est la seule
// garantie que les soumissions existantes gardent exactement le comportement
// qu'elles avaient.
function camQteSuffixe() {
    if (!estSansMachine()) return '';
    var el = document.getElementById('cam-qte');
    var n = el ? parseInt(el.value, 10) : 1;
    if (!isFinite(n) || n < 1) n = 1;
    return n > 1 ? ' ×' + n : '';
}
// Installations COMPRISES depuis le 2026-09-02 : Jacquot ne les voyait pas dans le
// collage alors qu'elles etaient au tableau. Chaque pose part sous SON code
// (`installCode`) avec la meme quantite que le produit pose. Une ligne sans code
// est ecartee : elle produisait avant une ligne « <tab>1 » que rien ne pouvait
// coller dans la grille.
// Une ligne sans code — et depuis le 2026-09-03 une ligne dont le code n'est pas
// COMMANDABLE (voir KitRules.estCommandable) — est ecartee du bloc : elle
// produisait une ligne que rien ne pouvait coller dans la grille Epicor. Elle
// reste au tableau et dans le courriel, ou elle doit justement etre vue.
function buildEpicorRows() {
    var commandable = (window.KitRules && window.KitRules.estCommandable)
        ? window.KitRules.estCommandable
        : function (c) { return !!c; };
    return lignesFacturables()
        .filter(function (l) { return commandable(l.code); })
        .map(function (l) { return { code: l.code, qty: l.qty }; });
}
function epicorBlockText() {
    return texteEpicor(buildEpicorRows());
}
// Ce que copie « Copier pour Epicor ». Le vendeur doit pouvoir preparer sa soumission
// dans Epicor SANS s'envoyer de courriel (Steve, 2026-09-30) : on prend donc d'abord ce
// qui est en cours (panier, puis machine a l'ecran), et seulement a defaut la derniere
// demande envoyee (cas juste apres l'envoi d'un panier : ecran et panier sont vides).
// Avant, la derniere demande envoyee passait en premier et le panier etait ignore :
// avec des machines au panier et l'ecran vide, le bouton disait « Aucun item a copier ».
function epicorACopier() {
    if (window.__envoiRecent && window.__lastSoumissionEpicor) return window.__lastSoumissionEpicor;
    if (panierActif()) {
        var blocs = panier.map(function (it) { return texteEpicor(it.photo.epicor); });
        // Machine configuree a l'ecran mais pas encore ajoutee : l'envoi la proposerait,
        // on la met a la suite (meme ordre que le bloc du bas du courriel).
        if (machineEcranPrete()) blocs.push(epicorBlockText());
        return blocs.filter(function (b) { return b && b.trim(); }).join('\n');
    }
    var ecran = epicorBlockText();
    if (ecran && ecran.trim()) return ecran;
    return window.__lastSoumissionEpicor || '';
}
function copyEpicorBlock() {
    var fr = soumissionLang() === 'fr';
    var btn = document.getElementById('soumission-copy-epicor-btn');
    var text = epicorACopier();
    if (!text || !text.trim()) {
        alert(fr ? 'Aucun item a copier. Selectionne au moins une option.'
                 : 'Nothing to copy. Select at least one option.');
        return;
    }
    var prev = btn ? btn.textContent : '';
    var done = function () {
        if (!btn) return;
        btn.classList.add('is-copied');
        btn.textContent = fr ? '✓ Copie !' : '✓ Copied!';
        setTimeout(function () { btn.classList.remove('is-copied'); btn.textContent = prev; }, 2500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else {
        legacyCopy(text, done);
    }
}

// Detecte si le lien mailto a ouvert le client courriel. Si la fenetre ne perd
// pas le focus dans le delai, c'est qu'aucun logiciel n'a pris le relais.
function armMailtoFallback() {
    var opened = false;
    var onBlur = function () { opened = true; };
    var onHide = function () { if (document.hidden) opened = true; };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onHide);
    setTimeout(function () {
        window.removeEventListener('blur', onBlur);
        document.removeEventListener('visibilitychange', onHide);
        if (!opened) { renderSoumissionFallback(true); }
    }, 1500);
}

// Bouton "?" a cote de "Envoyer" : ouvre/ferme le panneau de secours.
(function () {
    var help = document.getElementById('soumission-help-toggle');
    if (!help) return;
    help.addEventListener('click', function () {
        var box = document.getElementById('soumission-fallback');
        if (box && box.style.display !== 'none') { hideSoumissionFallback(); }
        else { renderSoumissionFallback(false); }
    });
})();

// Build combined text for Limiteur/IDC/Creusage based on truth table
function buildLimIdcCreusageText() {
    var limChecked = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
    var limVal = limChecked ? limChecked.value : '';

    var idcBox = document.querySelector('[data-option="Indicateur de charge"]');
    var hasIDC = idcBox && idcBox.classList.contains('active');

    var creusBox = document.getElementById('toggle-creusage');
    var hasCR = creusBox && creusBox.classList.contains('active');

    var parts = [];
    if (limVal) parts.push('Limiteur ' + limVal);
    if (hasIDC) parts.push('IDC');
    if (hasCR) parts.push('Systeme de creusage 2D');

    return parts.join(' / ');
}

// Helper: get code for a named option
function getCode(name) {
    return OPTION_CODES[name] || '';
}

// Format item: code before description
// Assemble « code — description ». La description est traduite via i18n.tBom :
// les libellés codes en dur (creusage, laser, IDC, camera, balance...) etaient
// sinon laisses en francais dans un courriel/ecran en anglais. tBom renvoie le
// texte tel quel en FR et pour toute chaine sans traduction -> sans effet de bord.
function fmtItem(code, desc) {
    var d = (typeof i18n !== 'undefined' && i18n.tBom) ? i18n.tBom(desc) : desc;
    return code ? code + ' — ' + d : d;
}

// Code du creusage 2D — REGLE FIXE excavatrice (non-overridable). UNE seule ligne 2D par
// machine : la case « 2 booms + 1 stick » REMPLACE le code, elle ne s'ajoute pas (Jacquot,
// 2026-10-02). La reference laser 1000-0009 reste offerte dans tous les cas.
//                                                    1 boom + 1 stick   2 booms + 1 stick
//   Limiteur Hauteur / Hauteur+Rotation / Multi-axe     1000-0007          1000-0011
//   ou case « Limit-Pro deja installe sur la machine »
//   sinon (aucun limiteur, ou Rotation seule)           1100-0007          1100-0011
function creusage2dCode() {
    var c = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
    var v = c ? c.value : '';
    var avecLimiteur = (v === 'Hauteur' || v === 'Hauteur + Rotation' || v === 'Multi-axe');
    // Limit-Pro deja installe sur la machine du client : meme code que 2D + limiteur,
    // sans vendre de limiteur (Jacquot, 2026-10-02 — la 2D seulement, pas l'IDC).
    var ex = document.getElementById('creus-limexist');
    if (ex && ex.checked && !ex.disabled) avecLimiteur = true;
    var b = document.getElementById('creus-2booms');
    var suffixe = (b && b.checked) ? '0011' : '0007';
    return (avecLimiteur ? '1000-' : '1100-') + suffixe;
}

// Libelle de la ligne 2D (traduit par i18n.tBom).
function libelle2d() {
    var b = document.getElementById('creus-2booms');
    return (b && b.checked) ? 'Systeme de creusage 2D (2 booms + 1 stick)' : 'Systeme de creusage 2D';
}

// Configuration de boom de la machine a l'ecran, lue dans « Type de boom » (BD + override
// _specs) : 'deux' = boom 2 parties seulement -> option cochee d'avance avec la 2D ;
// 'choix' = le fabricant offre 1 ou 2 parties -> pas cochee, avertissement ;
// 'un' = boom 1 partie -> option fermee ; 'inconnu' = « A completer » ou vide -> option
// fermee + message (Jacquot, 2026-10-05 : eviter les erreurs de soumission) ; '' = pas une excavatrice.
function configBoom() {
    var t = selectType ? selectType.value : '';
    if (t !== 'Excavatrice') return '';
    var f = selectFabricant.value, a = selectAnnee.value, m = selectModele.value;
    var v = '';
    try { v = machinesData[t][f][a][m]['Type de boom'] || ''; } catch (e) {}
    if (currentBomOverrides && currentBomOverrides._specs && currentBomOverrides._specs['Type de boom'])
        v = currentBomOverrides._specs['Type de boom'];
    v = String(v);
    if (v.indexOf('au choix') >= 0) return 'choix';
    if (v.indexOf('2 parties') >= 0) return 'deux';
    if (v.indexOf('1 partie') >= 0) return 'un';
    return 'inconnu';
}

// Individual code mappings (one code per item)
var INDIVIDUAL_CODES = {
    'Limiteur Hauteur': [{code: '1500-0001', desc: 'Limiteur Hauteur'}],
    'Limiteur Rotation': [{code: '1500-0002', desc: 'Limiteur Rotation'}],
    'Limiteur Multi-axe': [{code: '1500-0005', desc: 'Limiteur Multi-axe'}],
    'IDC': [{code: '1000-0400', desc: 'IDC Complet'}],
    'IDC ajout': [{code: '1000-0004', desc: 'IDC en ajout au limiteur'}],
    'Base limiteur': [{code: '1500-0000', desc: 'Base limiteur'}],
    'Systeme de creusage 2D': [{code: '1100-0007', desc: 'Systeme de creusage 2D'}],
    'Camera Recul': [{code: '1300-0001', desc: 'Camera de recul'}],
    'Camera Recul + capteur': [{code: '1300-0012', desc: 'Camera recul + capteur proximite'}],
    'Camera Quad': [{code: '1300-0003', desc: 'Camera Quad'}],
    'Camera 360': [{code: '1300-0004', desc: 'Camera 360 (4 cameras)'}],
    'Camera 360 (6 cameras)': [{code: '1300-0005', desc: 'Camera 360 (set de 6 cameras)'}],
    'Balance loader': [{code: '1200-0010', desc: 'Balance loader'}],
    'Imprimante thermique': [{code: '1200-0014', desc: 'Imprimante thermique'}],
    'Imprimante carbone': [{code: '1200-0015', desc: 'Imprimante carbone'}]
};

// Update selected options summary list — each code on its own line
// Codes du limiteur (base/hauteur/rotation/multi) propres au TYPE de machine, depuis _bom_labels.
// Excavatrice -> 0000/0001/0002/0005 ; Pompe -> 0200/0201/0202 ; chaque type -> ses propres numeros.
function limiteurRoleInfo(type, role) {
    var labels = machinesData[type] && machinesData[type]._bom_labels;
    if (!labels) return null;
    for (var k in labels) {
        var code = k.split(' ')[0];
        var nom = k.slice(code.length).trim().toLowerCase();
        var v = labels[k] || {};
        var pn = v.pn || ('1500-' + code), desc = v.desc || k.slice(code.length).trim();
        if (role === 'base') {
            if (/(cabine|coffre|base)/.test(nom) && nom.indexOf('sans') < 0) return { pn: pn, desc: desc };
        } else if (role === 'hauteur') {
            if (nom.indexOf('hauteur') >= 0 && !/(cabine|coffre|base)/.test(nom)) return { pn: pn, desc: desc };
        } else if (role === 'rotation') {
            if (nom.indexOf('rotation') >= 0 && !/(cremaill|pignon|cylindre)/.test(nom)) return { pn: pn, desc: desc };
        } else if (role === 'multi') {
            if (nom.indexOf('multi') >= 0) return { pn: pn, desc: desc };
        }
    }
    return null;
}

// Etat d'un code du limiteur sur la machine choisie : la configuration de la machine
// (overrides, y compris _removed) d'abord, sinon la valeur par defaut du catalogue
// (_bom_labels .def) -- meme regle que le kit obligatoire (kitG plus haut).
function limiteurCodeNA(type, pn) {
    var code = String(pn).replace(/^\d+-/, '');
    var ov = currentBomOverrides || {};
    if (Array.isArray(ov._removed) && ov._removed.indexOf(code) >= 0) return true;
    var o = ov[code];
    if (o !== undefined && o !== null && o !== '') return o === 'na';
    var labels = machinesData[type] && machinesData[type]._bom_labels;
    if (!labels) return false;
    for (var k in labels) {
        if (k.split(' ')[0] === code) return ((labels[k] && labels[k].def) || '') === 'na';
    }
    return false;
}

function updateSelectedSummary() {
    try { updateAValiderWarning(); } catch (e) {}
    try { if (window.majLimExistant) window.majLimExistant(); } catch (e) {}
    // Les overrides arrivent en asynchrone : on reevalue ici la disponibilite
    // des options nacelle, sinon un override recu apres la selection ne serait
    // pas reflete a l'ecran.
    try { applyNacelleOptions(); } catch (e) {}
    var wrap = document.getElementById('selected-options-summary');
    var list = document.getElementById('selected-options-list');
    if (!wrap || !list) return;

    var items = [];

    // Limiteur (exclusive checkbox) + IDC logic
    var limChecked = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
    var limVal = limChecked ? limChecked.value : '';
    var anyLim = !!limVal;

    var idcBox = document.querySelector('[data-option="Indicateur de charge"]');
    var hasIDC = idcBox && idcBox.classList.contains('active');

    // Limiteur codes based on selection — codes PROPRES AU TYPE (depuis _bom_labels)
    var _selT = selectType.value;
    var _liBase = limiteurRoleInfo(_selT, 'base');
    var _liH = limiteurRoleInfo(_selT, 'hauteur');
    var _liR = limiteurRoleInfo(_selT, 'rotation');
    var _liM = limiteurRoleInfo(_selT, 'multi');
    var _selHasLabels = !!(machinesData[_selT] && machinesData[_selT]._bom_labels);
    // Pompe a Beton : le limiteur est un ON/OFF maitre (base + sections obligatoires),
    // Hauteur/Rotation etant des options. "Limiteur present" = la tuile est active,
    // pas une sous-option cochee (un client peut vouloir seulement la camera).
    var _isPompe0 = (_selT === 'Pompe a Beton');
    var _limBox0 = document.getElementById('toggle-limiteur');
    // "Limiteur present" = la tuile Limiteur est active. Signal universel (tous types) :
    //  - Pompe : bascule ON/OFF via le header (base + sections obligatoires).
    //  - Excavatrice / Vacuum / autres : active des qu'une sous-option (Hauteur/Rotation) est cochee.
    var limiterOn = !!(_limBox0 && _limBox0.classList.contains('active'));
    // Regle universelle (tout type) : ne rien afficher dans "Options selectionnees" tant que
    // le client n'a coche AUCUNE option. Toute tuile active (limiteur, camera, balance, creusage,
    // IDC, produits) porte la classe .active -> signal unique et fiable.
    var hasUserSelection = document.querySelectorAll('.toggle-box.active').length > 0;
    // Avertissement : Multi-axe sur retrocaveuse -> doit etre approuve par l'ingenierie.
    var _maw = document.getElementById('multiaxe-retro-warning');
    if (_maw) _maw.style.display = (limVal === 'Multi-axe' && _selT === 'Retrocaveuse') ? 'flex' : 'none';
    // Nacelle : recette de hauteur absente ou non validee -> avertissement + bouton d'analyse.
    try { majAvertissementRecetteNacelle(limVal); } catch (e) {}
    // Avertissement par machine : pilote par la donnee _warning (voir loadNotesForModel / #machine-warning).
    function pushLi(info, fbCode, fbDesc) {
        // Un code du limiteur N/A sur la machine n'est pas emis, pour TOUS les types (Steve,
        // 2026-11-05 ; avant : Nacelle seulement, cas Star 26 J / VJR 26 du 2026-10-08).
        // Ex. camion girafe sans cabine : la base « avec cabine » 1500-0300 est N/A, le kit
        // obligatoire porte deja 1500-0303 ; la soumission ajoutait quand meme 0300.
        if (info && limiteurCodeNA(_selT, info.pn)) return;
        if (info) { items.push(fmtItem(info.pn, i18n.tBom(info.desc))); return; }
        // Repli sur les codes excavatrice UNIQUEMENT pour l'Excavatrice (ou type sans _bom_labels).
        // Pour un type connu sans ce role (ex. Telehandler sans hauteur dediee) : ne rien emettre
        // -> evite la fuite de codes excavatrice.
        if (fbCode && (_selT === 'Excavatrice' || !_selHasLabels)) items.push(fmtItem(fbCode, fbDesc));
    }
    if (_selT === 'Camion Vacuum') {
        // Vacuum : groupe hauteur exclusif (Hauteur OU Hauteur + extension) + Rotation independante.
        // La base (1500-0503) vient du kit obligatoire, pas du limiteur. Plusieurs cases possibles.
        var _vHE = document.getElementById('lim-hauteur-ext');
        var _vH = document.getElementById('lim-hauteur');
        var _vR = document.getElementById('lim-rotation');
        if (_vHE && _vHE.checked) items.push(fmtItem('1500-0505', 'Limitation Hauteur + extension'));
        else if (_vH && _vH.checked) items.push(fmtItem('1500-0501', 'Limitation Hauteur camion vac'));
        if (_vR && _vR.checked) items.push(fmtItem('1500-0502', 'Limitation Rotation camion vac'));
    } else if (_isPompe0) {
        // Pompe : la base (0200/0203) + les options de sections viennent du kit obligatoire
        // (plus bas), uniquement si le limiteur est ON. Ici, on ajoute seulement les options
        // Hauteur (0201) / Rotation (0202) que le client a choisies.
        if (limiterOn) {
            if ((limVal === 'Hauteur' || limVal === 'Hauteur + Rotation') && _liH) items.push(fmtItem(_liH.pn, i18n.tBom(_liH.desc)));
            if ((limVal === 'Rotation' || limVal === 'Hauteur + Rotation') && _liR) items.push(fmtItem(_liR.pn, i18n.tBom(_liR.desc)));
        }
    } else if (_selT === 'Nacelle') {
        // Nacelle (refonte du 2026-11-11) : base 0900 + Hauteur = la RECETTE de la machine
        // (un code par boom, en quantites : 0912 + 0912 + 0910 -> 0912 x2, 0910) + Rotation 0902.
        // Sans recette, la hauteur n'est pas chiffree (avertissement + bouton d'analyse).
        // Un code de hauteur deja OBLIGATOIRE par override (ex. 0915 des mats verticaux
        // Star 26 J / VJR 26, pose le 2026-10-08) part deja avec le kit : pas de doublon.
        if (limVal) pushLi(_liBase, '', '');
        if ((limVal === 'Hauteur' || limVal === 'Hauteur + Rotation') && window.KitRules && window.KitRules.nacelleHauteur) {
            var _ovN = currentBomOverrides || {};
            window.KitRules.nacelleHauteur(recetteNacelle()).forEach(function (hc) {
                if (_ovN[hc.code] === 'r') return;
                var infoH = bomDescInfo('Nacelle', hc.code);
                items.push(fmtItem((infoH && infoH.pn) ? infoH.pn : ('1500-' + hc.code),
                                   i18n.tBom((infoH && infoH.desc) ? infoH.desc : hc.code)) + (hc.qty > 1 ? ' x' + hc.qty : ''));
            });
        }
        if (limVal === 'Rotation' || limVal === 'Hauteur + Rotation') pushLi(_liR, '', '');
    } else if (limVal === 'Hauteur') {
        pushLi(_liBase, '1500-0000', 'Base limiteur');
        pushLi(_liH, '1500-0001', 'Limiteur Hauteur');
    } else if (limVal === 'Rotation') {
        pushLi(_liBase, '1500-0000', 'Base limiteur');
        pushLi(_liR, '1500-0002', 'Limiteur Rotation');
    } else if (limVal === 'Hauteur + Rotation') {
        pushLi(_liBase, '1500-0000', 'Base limiteur');
        pushLi(_liH, '1500-0001', 'Limiteur Hauteur');
        pushLi(_liR, '1500-0002', 'Limiteur Rotation');
    } else if (limVal === 'Multi-axe') {
        // Multi-axe : meme produit que l'excavatrice (1500-0005), partage avec la retrocaveuse.
        if (_liM) {
            items.push(fmtItem(_liM.pn, _liM.desc));
        } else if (_selT === 'Excavatrice' || _selT === 'Retrocaveuse' || !_selHasLabels) {
            items.push(fmtItem('1500-0005', 'Limiteur Multi-axe'));
        }
    }

    // Camion girafe Atlas : 1 valve hydraulique double H01B-0006 par limitation choisie
    // (Hauteur -> 1, Rotation -> 1, Hauteur + Rotation -> 2). Steve, 2026-11-05.
    if (_selT === 'Camion Girafe (Boom Truck)' && selectFabricant.value === 'Atlas') {
        var nbValves = (limVal === 'Hauteur' || limVal === 'Hauteur + Rotation' ? 1 : 0)
                     + (limVal === 'Rotation' || limVal === 'Hauteur + Rotation' ? 1 : 0);
        if (nbValves) items.push(fmtItem('H01B-0006', 'Valve hydraulique double pour limiteur boom-truck - Coupure mécanique' + (nbValves > 1 ? ' x' + nbValves : '')));
    }

    // Options secondaires de la nacelle : cases independantes, montants cumules.
    // PN et libelle viennent de _bom_labels (BD = maitre), jamais codes en dur.
    if (_selT === 'Nacelle') {
        var nacBoxS = document.getElementById('toggle-nacelle-opts');
        if (nacBoxS && nacBoxS.style.display !== 'none') {
            nacBoxS.querySelectorAll('input[name="nacelle-opt"]:checked').forEach(function (cb) {
                var info = bomDescInfo('Nacelle', cb.value);
                items.push(fmtItem((info && info.pn) ? info.pn : ('1500-' + cb.value),
                                   i18n.tBom((info && info.desc) ? info.desc : cb.value)));
            });
        }
    }

    // IDC
    if (hasIDC && anyLim) {
        items.push(fmtItem('1000-0004', 'IDC en ajout au limiteur'));
    } else if (hasIDC) {
        items.push(fmtItem('1000-0400', 'IDC Complet'));
    }

    // Guide de creusage (checkboxes — can select both)
    var creus2d = document.getElementById('creus-2d');
    var creusLaser = document.getElementById('creus-laser');
    if (creus2d && creus2d.checked) items.push(fmtItem(creusage2dCode(), libelle2d()));
    if (creusLaser && creusLaser.checked) items.push(fmtItem('1000-0009', 'Reference laser'));

    // Camera with sub-option
    var camBox = document.getElementById('toggle-camera');
    if (window.grueMajPrix) { try { window.grueMajPrix(); } catch (e) {} }
    if (window.chariotMajPrix) { try { window.chariotMajPrix(); } catch (e) {} }
    var _equipL = (window.grueActive && window.grueActive()) ? window.grueLignes()
                : (window.chariotActive && window.chariotActive()) ? window.chariotLignes() : null;
    if (_equipL) {
        // Camera de grue ou de chariot : une ligne par piece choisie (js/camera-grue.js, js/camera-chariot.js).
        _equipL.forEach(function (g) { items.push(fmtItem(g.code, g.aff || g.desc)); });   // aff : libellé dans la langue choisie
    } else if (camBox && camBox.classList.contains('active')) {
        var camRadio = camBox.querySelector('input[name="camera-type"]:checked');
        if (camRadio) {
            var camKey = 'Camera ' + camRadio.value;
            var camData = INDIVIDUAL_CODES[camKey];
            // Quantite : seulement en mode sans machine. Sur une machine donnee, la
            // camera va sur CETTE machine — la quantite est 1 et le champ est masque.
            var _sfx = camQteSuffixe();
            if (camData) {
                items.push(fmtItem(camData[0].code, camData[0].desc + _sfx));
            } else {
                items.push(fmtItem('', camRadio.value + _sfx));   // repli : passe par tBom (pas de fuite FR)
            }
        }
    }

    // Other toggles (skip handled ones)
    document.querySelectorAll('.toggle-box').forEach(function(box) {
        if (box.id === 'toggle-limiteur') return;
        if (box.id === 'toggle-camera') return;
        if (box.id === 'toggle-creusage') return;
        if (box.id === 'toggle-balance') return;
        if (box.id === 'toggle-godet-avant') return;   // traite juste en dessous (1500-0603)
        if (box.dataset.option === 'Indicateur de charge') return;
        if (box.classList.contains('active')) {
            var od = INDIVIDUAL_CODES[box.dataset.option];
            if (od) items.push(fmtItem(od[0].code, od[0].desc));
            else items.push(fmtItem('', box.dataset.option));   // repli : passe par tBom
        }
    });

    // Limiteur du godet avant (retrocaveuse) : PN et libelle lus dans _bom_labels.
    var _godet = godetAvantInfo();
    if (_godet) items.push(fmtItem(_godet.pn, i18n.tBom(_godet.desc)));

    // Balance : le modele choisi (0010 loader ; Scale Lite au tracteur) + l'imprimante
    // eventuelle (0014 thermique / 0015 carbone), chacune en choix exclusif.
    var _balBoxS = document.getElementById('toggle-balance');
    if (_balBoxS && _balBoxS.classList.contains('active')) {
        var _balSelS = _balBoxS.querySelector('input[name="balance-type"]:checked');
        if (_balSelS) {
            var _b = BALANCE_PRODUITS[_balSelS.value];
            if (_b) items.push(fmtItem(_b.code, _b.desc));
        }
        var _impSelS = _balBoxS.querySelector('input[name="balance-imp"]:checked');
        if (_impSelS) {
            var _i = produitBalance(_impSelS.value);
            if (_i) items.push(fmtItem(_i.code, _i.desc));
        }
    }

    // Add kit machine items.
    // Regle standard : le kit obligatoire est la base du LIMITEUR e-Trak -> il ne s'affiche
    // QUE si le limiteur est ON (pour TOUS les types). Ainsi "camera seule" (ou toute autre
    // option seule) n'entraine jamais la base de limiteur. Ceci couvre aussi les lignes custom
    // LEGACY sans option (retrocompat) : elles gardent EXACTEMENT leur comportement historique.
    // EXCEPTION : une ligne custom rattachee a une OPTION EXPLICITE (item.optExplicit, ex.
    // opt:"balance") est deja filtree par customItemVisible dans getKitSummary -> elle doit
    // sortir avec SON option meme si le limiteur est OFF (ex. fittings de balance sur un loader
    // sans limiteur). Bornee a hasUserSelection pour ne rien afficher avant toute selection.
    var obligItems = [];
    var kitAll = getKitAllItems();
    // Pompe a Beton : l'inclinometre magnetique (…0208) se pose UN par section de
    // fleche. Le nombre de sections = le PLUS GRAND code section present
    // (0203=3, 0204=4, 0205=5, 0206=6). On l'encode via "×N" dans le nom -> repris
    // par l'ecran, le courriel, le prix (etendu via lineQty) et le bloc Epicor.
    // Regle confirmee (Steve/Jacquot, 2026-08).
    var _pompeSecN = null;
    if (_selT === 'Pompe a Beton') {
        var _SECVAL = { '0203': 3, '0204': 4, '0205': 5, '0206': 6 };
        kitAll.forEach(function (it) {
            var v = _SECVAL[_codeSuffix(it.code)];
            if (v && (_pompeSecN === null || v > _pompeSecN)) _pompeSecN = v;
        });
    }
    kitAll.forEach(function(item) {
        if (item.optExplicit) { if (!hasUserSelection) return; }
        else { if (!limiterOn) return; }
        // Multi-axe remplace la base limiteur du type -> on masque la base.
        // Excavatrice : 1500-0000 ; Retrocaveuse : 1500-0600 (via _liBase) ; etc.
        var _baseSkip = (_liBase && _liBase.pn) || '';
        if (limVal === 'Multi-axe' && (item.code === '1500-0000' || (_baseSkip && item.code === _baseSkip))) return;
        var alreadyListed = items.some(function(i) { return i.indexOf(item.code) !== -1; });
        if (!alreadyListed && item.status === 'Obligatoire') {
            var _nm = i18n.tBom(item.name);
            // Inclinometre pompe : quantite = nombre de sections. Idempotent -> pas de doublon.
            if (_pompeSecN && _codeSuffix(item.code) === '0208' && !/[x×]\s*\d+\s*$/i.test(_nm)) {
                _nm = _nm + ' ×' + _pompeSecN;
            }
            obligItems.push(fmtItem(item.code, _nm));
        }
    });

    // Product codes from BD (manually added) — skip if code already listed.
    // Gate sur hasUserSelection : ne rien afficher avant qu'une option soit cochee.
    var pcItems = [];
    var allListedSoFar = items.concat(obligItems);
    if (hasUserSelection && currentProductCodes && currentProductCodes.length > 0) {
        currentProductCodes.forEach(function(pc) {
            var alreadyIn = allListedSoFar.some(function(i) { return i.indexOf(pc.code) !== -1; });
            if (alreadyIn) return;
            var desc = pc.desc || '';
            var qty = pc.qty && pc.qty > 1 ? ' x' + pc.qty : '';
            pcItems.push(fmtItem(pc.code, desc + qty));
        });
    }

    // Notes from BD — affichees seulement une fois qu'une option est cochee (jamais avant).
    var noteHtml = '';
    if (hasUserSelection && currentNotes) {
        noteHtml = '<li class="oblig note-item">Note: ' + currentNotes + '</li>';
    }

    // Camion Vacuum : 1500-0505 (Hauteur + extension) remplace 1500-0501 (Hauteur).
    // Si 0505 est present dans la selection, on retire 0501 (peu importe sa source).
    if (selectType.value === 'Camion Vacuum') {
        var _hasExt = items.concat(obligItems, pcItems).some(function (l) { return l.indexOf('1500-0505') !== -1; });
        if (_hasExt) {
            var _noH = function (arr) { return arr.filter(function (l) { return l.indexOf('1500-0501') === -1; }); };
            items = _noH(items); obligItems = _noH(obligItems); pcItems = _noH(pcItems);
        }
    }

    // Liste canonique de la selection (memes lignes que l'ecran) — reutilisee par le courriel.
    window.__selectionLines = items.concat(obligItems, pcItems);
    // Version structuree (code/nom/obligatoire) — le courriel s'en sert pour grouper proprement.
    var _mkRow = function (lineStr, oblig) {
        var idx = lineStr.indexOf(' — ');
        return {
            code: idx >= 0 ? lineStr.slice(0, idx).trim() : '',
            name: idx >= 0 ? lineStr.slice(idx + 3) : lineStr,
            oblig: !!oblig
        };
    };
    window.__selectionRows = items.map(function (l) { return _mkRow(l, false); })
        .concat(obligItems.map(function (l) { return _mkRow(l, true); }))
        .concat(pcItems.map(function (l) { return _mkRow(l, true); }));

    var allItems = items.length + obligItems.length + pcItems.length;
    if (allItems > 0 || noteHtml) {
        // Le tableau se dessine desormais depuis lignesFacturables() : la MEME
        // liste que les totaux du courriel et que le bloc Epicor. Deux
        // constructions paralleles avaient fini par dire deux choses differentes
        // — les poses au tableau, absentes du collage Epicor.
        var _lignes = lignesFacturables();
        var anyPrice = _lignes.some(function (l) { return typeof l.montant === 'number'; });
        var incomplet = _lignes.some(function (l) { return l.prixAValider; });
        var total = 0;
        _lignes.forEach(function (l) { if (typeof l.montant === 'number') total += l.montant; });
        var AV = {};   // sentinelle : prix pas encore fixe (voir prixAValider)
        var cell = function (v) {
            if (v === AV) return '<span style="color:#FF8C00;font-style:italic">' + i18n.t('soum.prix_a_valider') + '</span>';
            return (v === null || v === undefined) ? '—' : fmtPrice(v);
        };
        var mono = function (c) {
            return '<span style="font-family:\'JetBrains Mono\',monospace;color:#9fb4c8">'
                   + c + '</span> ';
        };
        // Colonne « Inventaire » (a gauche) : seulement si le serveur a remis
        // l'inventaire (roles autorises). invCode = PN de la ligne produit ;
        // false = pose/service (tiret) ; null = case vide (total).
        // Deux couleurs seulement : vert = en stock, rouge = pas en stock. Une piece
        // absente de l'entrepot ETRAK n'y est pas en stock -> rouge 0.
        var showInv = !!(INVENTAIRE && INVENTAIRE.qty);
        var invTd = function (invCode) {
            if (!showInv) return '';
            var inner = '';
            if (invCode === false) {
                inner = '<span style="color:#6b7785">—</span>';
            } else if (invCode) {
                var q = INVENTAIRE.qty[invCode];
                if (typeof q !== 'number') q = 0;
                inner = badgeInventaire(q, libelleMajInventaire());
            }
            return '<td style="padding:4px 12px 4px 0;text-align:center;white-space:nowrap;vertical-align:top">' + inner + '</td>';
        };
        var sansPrix = sansAccesPrix();
        var ligne = function (libelle, montant, invCode) {
            return '<tr>' +
                invTd(invCode) +
                '<td style="padding:4px 10px 4px 0;vertical-align:top">' + libelle + '</td>' +
                (sansPrix ? '' : '<td style="padding:4px 0 4px 8px;text-align:right;white-space:nowrap">'
                + cell(montant) + '</td>') +
                '</tr>';
        };
        // UNE LIGNE PAR CHOSE VENDUE, un seul prix au bout (demande de Jacquot,
        // 2026-09-01). L'installation est une ligne facturable a part entiere, avec
        // son propre code produit (`installCode`, repris de la liste de prix
        // maitresse). Le point rouge du kit obligatoire reste sur la ligne PRODUIT,
        // et sur une ligne de pose seulement quand elle est seule (main-d'oeuvre
        // pure : le 1500-0004-Install), sinon il paraitrait deux fois pour un seul item.
        var rows = _lignes.map(function (l) {
            var dot = (l.oblig && (l.kind === 'item' || l.seule))
                      ? '<span style="color:#FF4444">&#9679; </span>' : '';
            var code = l.code ? mono(l.code) : '';
            if (l.kind === 'install') {
                return ligne('<span style="color:#9aa7b2">' + dot + code
                             + i18n.t('soum.tbl_install_line', { name: l.name }) + '</span>',
                             l.montant, false);
            }
            return ligne(dot + code + l.name, l.prixAValider ? AV : l.montant, l.code || null);
        }).join('');

        // UN SEUL total, sous le trait, en face de la colonne de prix. Le « combine »
        // entre parentheses n'a plus lieu d'etre : produit et installation sont
        // maintenant des lignes du meme tableau, donc leur somme EST le total.
        var totalRow = '';
        if (incomplet && !sansPrix) {
            totalRow = '<tr style="border-top:2px solid #555">' +
                invTd(null) +
                '<td colspan="2" style="padding:8px 0 4px;color:#FF8C00;font-weight:700">'
                + i18n.t('soum.total_a_valider') + '</td>' +
                '</tr>';
        } else if (anyPrice) {
            totalRow = '<tr style="border-top:2px solid #555;font-weight:700">' +
                invTd(null) +
                '<td style="padding:8px 10px 4px 0">' + i18n.t('soum.tbl_total') + '</td>' +
                '<td style="padding:8px 0 4px 8px;text-align:right;color:#FF8C00">'
                + fmtPrice(total) + '</td>' +
                '</tr>';
        }
        if (deviseUSD() && !sansPrix) {
            var _cTar = codesTarifUS(_lignes);
            totalRow += '<tr><td colspan="' + (showInv ? 3 : 2) + '" style="padding:8px 0 0;color:#9aa7b2;font-size:0.8rem">'
                + i18n.t('devise.tbl_usd') + '</td></tr>';
            if (_cTar.length) totalRow += '<tr><td colspan="' + (showInv ? 3 : 2) + '" style="padding:4px 0 0;color:#FF8C00;font-size:0.8rem">'
                + i18n.t('devise.tarif_eleve', { codes: _cTar.join(', ') }) + '</td></tr>';
        }
        var noteRow = currentNotes
            ? '<tr><td colspan="' + ((showInv ? 3 : 2) - (sansPrix ? 1 : 0)) + '" style="padding:8px 0 0;color:#9fe0a0;font-style:italic">' + i18n.t('soum.tbl_note', { note: currentNotes }) + '</td></tr>'
            : '';
        var invTh = showInv
            ? '<th style="text-align:center;padding:0 12px 5px 0;white-space:nowrap" title="' + escAttrInv(i18n.t('soum.tbl_onhand_title')) + '">' + i18n.t('soum.tbl_onhand') + '</th>'
            : '';
        // Legende sous le tableau ; l'heure du dernier import est au survol des pastilles.
        var invNote = showInv
            ? '<div class="inv-legende" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;font-size:0.74rem;color:#9aa7b2">' +
                  '<span>' + badgeInventaire(12, '') + ' ' + i18n.t('soum.inv_leg_stock') + '</span>' +
                  '<span>' + badgeInventaire(0, '') + ' ' + i18n.t('soum.inv_leg_none') + '</span>' +
                  '<span><span style="color:#6b7785">—</span> ' + i18n.t('soum.inv_leg_service') + '</span>' +
              '</div>'
            : '';

        list.innerHTML =
            '<table style="width:100%;border-collapse:collapse;font-size:0.9rem">' +
            '<thead><tr style="border-bottom:1px solid #555;color:#9fb4c8;font-size:0.78rem;text-transform:uppercase;letter-spacing:0.03em">' +
            invTh +
            '<th style="text-align:left;padding:0 10px 5px 0">' + i18n.t('soum.tbl_product') + '</th>' +
            (sansPrix ? '' : '<th style="text-align:right;padding:0 0 5px 8px">' + i18n.t('soum.tbl_price') + '</th>') +
            '</tr></thead><tbody>' + rows + totalRow + noteRow + '</tbody></table>' + invNote +
            (sansPrix ? '<div class="prix-compte-requis" style="margin-top:12px;padding:10px 12px;border:1px solid #FF8C00;border-radius:8px;background:rgba(255,140,0,0.08);color:#ffd9a8;font-size:0.85rem">'
                        + i18n.t('soum.prices_need_account') + '</div>' : '');
        // Filigrane du nom du user en fond du tableau de prix (dissuasion capture d'ecran).
        // Applique seulement si des prix sont reellement affiches.
        list.style.backgroundImage = '';   // ancienne approche (fond direct) retiree
        if (anyPrice) {
            list.style.position = 'relative';
            list.style.minHeight = '104px'; // garantit >= 2 lignes de filigrane meme si peu d'options
            // Filigrane sur une couche dediee DERRIERE le tableau. Un masque vide le
            // premier tiers (gauche) pour ne pas empieter sur les descriptions de
            // produits ; le nom apparait dans les espaces, cote prix (droite).
            var wm = document.createElement('div');
            wm.setAttribute('aria-hidden', 'true');
            var mask = 'linear-gradient(to right, transparent 0, transparent 36%, #000 50%, #000 100%)';
            wm.style.cssText = 'position:absolute;inset:0;z-index:0;pointer-events:none;' +
                'background-image:' + watermarkBg() + ';background-repeat:repeat;' +
                '-webkit-mask-image:' + mask + ';mask-image:' + mask + ';';
            list.appendChild(wm);
            var tbl = list.querySelector('table');
            if (tbl) { tbl.style.position = 'relative'; tbl.style.zIndex = '1'; }
        } else {
            list.style.minHeight = '';
        }
        // La question « Installation par e-Trak ? » ne s'affiche que s'il y a
        // quelque chose a installer dans la selection : sinon elle n'a pas d'objet.
        // Et une question invisible qui bloque l'envoi est precisement le defaut
        // paye le 2026-09-01.
        var _qBox = document.getElementById('install-question-box');
        if (_qBox) _qBox.style.display = selectionAInstallation() ? 'flex' : 'none';
        majEtiquetteLieu();
        wrap.style.display = 'block';
    } else {
        list.innerHTML = '';
        list.style.backgroundImage = '';
        list.style.minHeight = '';
        wrap.style.display = 'none';
    }
    // APRES l'affichage du panneau, jamais avant : majLisereInstall se fie a
    // offsetParent, et la boite d'installation est fille de ce panneau — appele
    // plus haut, il concluait « invisible » sur une boite qui allait paraitre.
    majLisereInstall();
}

// Get all kit machine items for current selection
function getKitAllItems() {
    var type = selectType.value;
    var fab = selectFabricant.value;
    var annee = selectAnnee.value;
    var modele = selectModele.value;
    if (!type || !fab || !modele) return [];

    var specs = {};
    if (machinesData[type] && machinesData[type][fab] && machinesData[type][fab][annee] && machinesData[type][fab][annee][modele]) {
        specs = machinesData[type][fab][annee][modele];
    }
    return getKitSummary(type, fab, modele, specs);
}

// Toggle boxes click handler
document.querySelectorAll('.toggle-box').forEach(function(box) {
    // Limiteur, Camera, Creusage et Balance ont des sous-options — handler ouverture/fermeture
    if (box.id === 'toggle-limiteur' || box.id === 'toggle-camera' || box.id === 'toggle-creusage' || box.id === 'toggle-balance') {
        box.addEventListener('click', function(e) {
            // Don't toggle open/close when clicking inside sub-panel (checkboxes, labels)
            if (e.target.closest('.toggle-sub-panel') || e.target.closest('.sub-option') || e.target.tagName === 'INPUT' || e.target.tagName === 'LABEL') return;
            // Pompe a Beton : le limiteur est un ON/OFF maitre (base + sections). Le header
            // bascule l'etat actif ET ouvre/ferme le panneau des sous-options (Hauteur/Rotation).
            if (this.id === 'toggle-limiteur' && selectType.value === 'Pompe a Beton') {
                var willActive = !this.classList.contains('active');
                this.classList.toggle('active', willActive);
                this.classList.toggle('open', willActive);
                var st = this.querySelector('.toggle-status');
                if (st) st.textContent = willActive ? 'ON' : 'OFF';
                if (!willActive) {
                    // OFF : on decoche les sous-options Hauteur/Rotation.
                    this.querySelectorAll('input[name="limiteur-type"]').forEach(function(c){ c.checked = false; });
                }
                updateSelectedSummary();
                return;
            }
            this.classList.toggle('open');
        });
    } else {
        box.addEventListener('click', function() {
            this.classList.toggle('active');
            var status = this.querySelector('.toggle-status');
            if (this.classList.contains('active')) {
                status.textContent = 'ON';
            } else {
                status.textContent = 'OFF';
            }
            // Show/hide lock valve warning for IDC on Excavatrice
            if (this.dataset.option === 'Indicateur de charge') {
                appliquerRegleIdc('idc');
                updateIdcLockValveWarning();
            }
            updateSelectedSummary();
        });
    }
});

// Regle de Mathieu Robillard (2026-10-01) : l'IDC ne s'installe JAMAIS avec la hauteur
// seule ni avec la rotation seule. Decision Jacquot : l'IDC n'existe qu'avec le limiteur
// Hauteur + Rotation (ni IDC seul, ni Multi-axe / IDC). Bascule automatique :
//  - IDC active (source 'idc') -> le limiteur passe a Hauteur + Rotation ;
//  - Hauteur ou Rotation cochee avec l'IDC -> passe a Hauteur + Rotation ;
//  - limiteur decoche ou Multi-axe choisi avec l'IDC -> l'IDC est retire (le choix
//    explicite du limiteur est respecte).
// La page dit toujours ce qu'elle a fait. L'IDC n'est offert que sur l'Excavatrice.
function appliquerRegleIdc(source) {
    var note = document.getElementById('idc-hr-note');
    var noteTxt = document.getElementById('idc-hr-note-text');
    var idcBox = document.querySelector('[data-option="Indicateur de charge"]');
    var limBox = document.getElementById('toggle-limiteur');
    var hr = document.getElementById('lim-hr');
    if (!idcBox || !limBox || !hr) return;
    var msg = '';
    if (selectType.value === 'Excavatrice' && idcBox.classList.contains('active')) {
        var c = limBox.querySelector('input[name="limiteur-type"]:checked');
        var v = c ? c.value : '';
        if (v === 'Hauteur + Rotation') {
            msg = i18n.t('soumission.idc_hr_regle');
        } else if (source === 'idc' || v === 'Hauteur' || v === 'Rotation') {
            limBox.querySelectorAll('input[name="limiteur-type"]').forEach(function (x) { x.checked = (x === hr); });
            limBox.classList.add('active');
            var st = limBox.querySelector('.toggle-status');
            if (st) st.textContent = hr.value;
            msg = i18n.t('soumission.idc_hr_bascule');
        } else {
            idcBox.classList.remove('active');
            var sti = idcBox.querySelector('.toggle-status');
            if (sti) sti.textContent = 'OFF';
            updateIdcLockValveWarning();
            msg = i18n.t('soumission.idc_hr_retire');
        }
    }
    if (note && noteTxt) {
        noteTxt.textContent = msg;
        note.style.display = msg ? 'flex' : 'none';
    }
}

// IDC Lock Valve warning — visible only when type=Excavatrice and IDC is ON
function updateIdcLockValveWarning() {
    var warning = document.getElementById('idc-lockvalve-warning');
    if (!warning) return;
    var type = selectType.value;
    var idcBox = document.querySelector('[data-option="Indicateur de charge"]');
    var isExcavatrice = type === 'Excavatrice';
    var isActive = idcBox && idcBox.classList.contains('active');
    warning.style.display = (isExcavatrice && isActive) ? 'flex' : 'none';
}

// Items du kit "a valider" (etat 'v') de la machine selectionnee.
// 'v' ne vient que des corrections (overrides) -> on lit currentBomOverrides (type-agnostique).
// BD maitre : retourne {pn, desc} (description LONGUE) depuis _bom_labels, ou null si absent.
// Limiteur du godet avant choisi ? -> { pn, desc } du code 0603 de la retrocaveuse
// (BD maitre : _bom_labels), sinon null. Une seule lecture pour l'ecran et le courriel.
function godetAvantInfo() {
    var box = document.getElementById('toggle-godet-avant');
    if (!box || box.style.display === 'none' || !box.classList.contains('active')) return null;
    if (!selectType || selectType.value !== 'Retrocaveuse') return null;
    var info = bomDescInfo('Retrocaveuse', '0603');
    return (info && info.pn) ? info : { pn: '1500-0603', desc: 'Limiteur de portee godet avant (Front loader)' };
}
function bomDescInfo(type, code) {
    try {
        var labels = machinesData[type]._bom_labels;
        for (var k in labels) {
            if (k.split(' ')[0] === code) {
                return { pn: (labels[k] && labels[k].pn) || '', desc: (labels[k] && labels[k].desc) || '' };
            }
        }
    } catch (e) {}
    return null;
}
// Retourne le CODE PRODUIT (pn de _bom_labels, ex. 0009 -> 1500-0009) + le libelle sans le code BOM.
function bomLabelInfo(type, code) {
    try {
        var labels = machinesData[type]._bom_labels;
        for (var k in labels) {
            if (k.split(' ')[0] === code) {
                return { pn: (labels[k] && labels[k].pn) || code, label: k.replace(/^[0-9]+\s*/, '') || k };
            }
        }
    } catch (e) {}
    return { pn: code, label: code };
}
function aValiderItems() {
    var out = [], ov = currentBomOverrides, type = selectType ? selectType.value : '';
    if (!ov) return out;
    for (var code in ov) {
        if (code.charAt(0) === '_' || code === 'rows' || code === 'customRows' || code === 'undefined' || code === 'harnais') continue;
        if (String(ov[code]).toLowerCase() === 'v') { var info = bomLabelInfo(type, code); out.push({ code: info.pn, name: info.label }); }
    }
    // Fittings (_custom) : soumis a la regle d'option (c.opt) comme le reste du kit.
    if (Array.isArray(ov._custom)) ov._custom.forEach(function (c) {
        if (!customItemVisible(c, type)) return;
        if (String(c.status || '').toLowerCase() === 'v') out.push({ code: c.pn || c.code || '', name: customName(c) || c.code || 'Item custom' });
    });
    return out;
}
// Affiche/masque la tuile warning "a valider" (meme style que indicateur de charge)
function updateAValiderWarning() {
    var warn = document.getElementById('bom-avalider-warning');
    if (!warn) return;
    var items = aValiderItems();
    if (items.length) {
        var listEl = document.getElementById('bom-avalider-list');
        if (listEl) listEl.textContent = items.map(function (i) { return (window.i18n && i18n.tBom ? i18n.tBom(i.name) : i.name) + (i.code ? ' (' + i.code + ')' : ''); }).join('  ;  ');
        warn.style.display = 'flex';
    } else {
        warn.style.display = 'none';
    }
}

// Limiteur de portee sub-options logic (exclusive checkboxes — same as camera)
(function() {
    var limBox = document.getElementById('toggle-limiteur');
    if (!limBox) return;
    var cbs = limBox.querySelectorAll('input[name="limiteur-type"]');
    var status = limBox.querySelector('.toggle-status');

    var HEIGHT_IDS = ['lim-hauteur', 'lim-hauteur-ext'];
    cbs.forEach(function(cb) {
        cb.addEventListener('change', function() {
            if (this.checked) {
                var isVac = (selectType.value === 'Camion Vacuum');
                if (isVac) {
                    // Vacuum : les 2 hauteurs s'excluent entre elles; Rotation reste independante.
                    if (HEIGHT_IDS.indexOf(this.id) >= 0) {
                        cbs.forEach(function(other) {
                            if (other !== cb && HEIGHT_IDS.indexOf(other.id) >= 0) other.checked = false;
                        });
                    }
                } else {
                    // Autres types : choix exclusif unique.
                    cbs.forEach(function(other) { if (other !== cb) other.checked = false; });
                }
            }
            appliquerRegleIdc('lim');
            // Recalcule etat + libelle a partir de toutes les cases cochees (visibles).
            var checked = [].filter.call(cbs, function(c) { return c.checked; });
            if (checked.length) {
                limBox.classList.add('active');
                status.textContent = checked.map(function(c) { return c.value; }).join(' + ');
            } else if (selectType.value === 'Pompe a Beton' && limBox.classList.contains('active')) {
                // Pompe : le limiteur reste ON (base + sections) meme sans Hauteur/Rotation.
                // L'etat maitre est gere par le header ; on ne l'eteint pas ici.
                status.textContent = 'ON';
            } else {
                limBox.classList.remove('active');
                status.textContent = 'OFF';
            }
            updateSelectedSummary();
        });
    });
})();

// Balance : DEUX groupes exclusifs dans le meme bloc — le modele de balance
// (0010 loader ; Scale Lite au tracteur) et l'imprimante (0014 thermique / 0015
// carbone). Exclusif A L'INTERIEUR de chaque groupe, mais on peut prendre une
// balance ET une imprimante. Le bloc reste actif tant qu'une case est cochee.
(function() {
    var balBox = document.getElementById('toggle-balance');
    if (!balBox) return;
    var status = balBox.querySelector('.toggle-status');
    var toutes = balBox.querySelectorAll('input[name="balance-type"], input[name="balance-imp"]');

    function rafraichir() {
        var bal = balBox.querySelector('input[name="balance-type"]:checked');
        var imp = balBox.querySelector('input[name="balance-imp"]:checked');
        if (bal || imp) {
            balBox.classList.add('active');
            // Scale-Lite : le libelle affiche (« ... pour tracteur avec cabine », Steve 2026-12-08),
            // pas la valeur interne « Scale Lite avec cabine », qui reste la cle des produits.
            var _lbS = bal && /^bal-scalelite/.test(bal.id) && bal.parentNode.querySelector('span');
            status.textContent = bal ? (_lbS ? _lbS.textContent : bal.value).toUpperCase() : imp.value.toUpperCase();
        } else {
            balBox.classList.remove('active');
            status.textContent = 'OFF';
        }
        updateSelectedSummary();
    }

    toutes.forEach(function(cb) {
        cb.addEventListener('change', function() {
            if (this.checked) {
                // exclusivite limitee au groupe de la case cochee
                balBox.querySelectorAll('input[name="' + this.name + '"]').forEach(function(o) {
                    if (o !== cb) o.checked = false;
                });
            }
            rafraichir();
        });
    });
})();

// Options secondaires de la nacelle : cases CUMULATIVES (contrairement a la
// camera et a la balance qui sont exclusives). Le client peut en prendre
// plusieurs, les montants s'additionnent. Le statut affiche le nombre choisi.
(function() {
    var nacBox = document.getElementById('toggle-nacelle-opts');
    if (!nacBox) return;
    var cbs = nacBox.querySelectorAll('input[name="nacelle-opt"]');
    var status = nacBox.querySelector('.toggle-status');
    cbs.forEach(function(cb) {
        cb.addEventListener('change', function() {
            var n = 0;
            cbs.forEach(function(c) { if (c.checked) n++; });
            if (n) {
                nacBox.classList.add('active');
                status.textContent = (n === 1) ? '1 OPTION' : (n + ' OPTIONS');
            } else {
                nacBox.classList.remove('active');
                status.textContent = 'OFF';
            }
            updateSelectedSummary();
        });
    });
})();

// APERÇU « Équipement » de la caméra sans machine (Steve, 2026-11-11) : Chariot élévateur
// ou Grue, l'un ou l'autre. Ne coche pas la tuile et n'émet aucun code pour l'instant :
// les codes suggérés et les options viendront ensuite.
function majCamEquip(type) {
    // Caméras de chariot et de grue offertes à tous depuis le 2026-11-16 (Steve) ; aperçu avant.
    var estCh = type === CHARIOT;
    var grueOk = type === 'Grue Mobile';
    var ch = document.getElementById('cam-equip-chariot');
    var gr = document.getElementById('cam-equip-grue');
    var grLab = document.getElementById('cam-equip-grue-lab');
    if (grLab) grLab.style.display = grueOk ? '' : 'none';
    if (gr && !grueOk && gr.checked) { gr.checked = false; if (window.grueVider) window.grueVider(); }
    // Caméra sans fil : type « Autre machine » seulement (Steve, 2026-11-20), fenêtre de js/camera-chariot.js.
    // Offerte à tous depuis le 2026-11-20 (Steve) ; aperçu le même jour.
    var sfOk = type === SANS_MACHINE;
    var sf = document.getElementById('cam-sansfil');
    var sfLab = document.getElementById('cam-sansfil-lab');
    if (sfLab) sfLab.style.display = sfOk ? '' : 'none';
    if (sf && !sfOk && sf.checked) { sf.checked = false; if (window.chariotVider) window.chariotVider(); }
    if (ch && ch.checked !== estCh) {
        ch.checked = estCh;
        if (!estCh && window.chariotVider) window.chariotVider();
    }
    // Chariot élévateur : seules les étapes du lift ; les autres caméras sont masquées (CSS).
    var panel = document.getElementById('camera-panel');
    if (panel) panel.classList.toggle('mode-chariot', estCh);
    var camBox = document.getElementById('toggle-camera');
    if (camBox && estCh) camBox.classList.add('open');
    if (window.grueMaj) window.grueMaj();
    if (window.chariotMaj) window.chariotMaj();
}

// Camera sub-options logic (exclusive checkboxes — one at a time, but can uncheck)
(function() {
    var camBox = document.getElementById('toggle-camera');
    if (!camBox) return;
    var cbs = camBox.querySelectorAll('input[name="camera-type"]');
    var status = camBox.querySelector('.toggle-status');

    cbs.forEach(function(cb) {
        cb.addEventListener('change', function() {
            if (this.checked) {
                // Uncheck others (exclusive)
                cbs.forEach(function(other) {
                    if (other !== cb) other.checked = false;
                });
                camBox.classList.add('active');
                status.textContent = this.value;
            } else {
                // Unchecked — if nothing else checked, deactivate
                var anyChecked = false;
                cbs.forEach(function(c) { if (c.checked) anyChecked = true; });
                if (!anyChecked) {
                    camBox.classList.remove('active');
                    status.textContent = 'OFF';
                }
            }
            updateSelectedSummary();
        });
    });
})();

// Avis en pop-up (Steve, 2026-12-03) : une note importante s'affiche en premier plan et ne se
// ferme qu'en cochant « OK, c'est note ». Vue une fois par machine et par note dans la
// soumission : si la meme note revient pour une autre machine, le pop-up revient aussi.
// window.avisPopup(note, texteFn, contexte, opts) ; opts.titreFn (bandeau), opts.sousFn (ligne
// en gras), opts.valide (encore d'actualite ?). Plusieurs avis a la fois : file d'attente.
(function () {
    var vus = {};
    var ouvert = null;     // { cle, mach, texteFn, contexte, opts }
    var file = [];
    function machineCle() {
        try { return [selectType.value, selectFabricant.value, selectAnnee.value, selectModele.value].join('|'); }
        catch (e) { return ''; }
    }
    function bloquerEchap(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); } }
    function retirer() {
        var v = document.getElementById('avis-popup');
        if (v) v.parentNode.removeChild(v);
        document.removeEventListener('keydown', bloquerEchap, true);
        ouvert = null;
    }
    function actuel(a) {
        return a.mach === machineCle() && !vus[a.cle] && (!a.opts.valide || a.opts.valide());
    }
    function suivant() {
        retirer();
        while (file.length) {
            var a = file.shift();
            if (actuel(a)) { ouvert = a; dessiner(); return; }
        }
    }
    function dessiner() {
        var v = document.getElementById('avis-popup');
        if (!v) {
            v = document.createElement('div');
            v.id = 'avis-popup';
            v.className = 'avis-voile';
            v.setAttribute('role', 'dialog');
            v.setAttribute('aria-modal', 'true');
            document.body.appendChild(v);
            document.addEventListener('keydown', bloquerEchap, true);
        }
        var o = ouvert.opts;
        v.innerHTML = '<div class="avis-pop">' +
            '<div class="avis-tete"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1A1A1A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5"/><path d="M12 18h.01"/></svg><span></span></div>' +
            '<div class="avis-corps"><div class="avis-contexte"></div><div class="avis-sous"></div><div class="avis-texte"></div></div>' +
            '<div class="avis-pied"><label class="avis-ok"><input type="checkbox" id="avis-ok"> <span></span></label></div></div>';
        v.querySelector('.avis-tete span').textContent = o.titreFn ? o.titreFn() : i18n.t('soumission.avis_titre');
        v.querySelector('.avis-contexte').textContent = ouvert.contexte || '';
        var sous = o.sousFn ? o.sousFn() : '';
        var se = v.querySelector('.avis-sous'); se.textContent = sous; se.style.display = sous ? '' : 'none';
        var tx = v.querySelector('.avis-texte');
        if (o.htmlFn) { tx.classList.add('avis-html'); tx.innerHTML = o.htmlFn(); } else tx.textContent = ouvert.texteFn();
        v.querySelector('.avis-ok span').textContent = i18n.t('soumission.avis_ok');
        var cb = document.getElementById('avis-ok');
        cb.addEventListener('change', function () {
            if (!cb.checked || !ouvert) return;
            var c = ouvert.cle;
            vus[c] = true;
            setTimeout(function () {
                if (ouvert && ouvert.cle === c) suivant();
                document.dispatchEvent(new CustomEvent('avisvu', { detail: c }));
            }, 200);
        });
        cb.focus();
    }
    window.avisPopup = function (note, texteFn, contexte, opts) {
        var mach = machineCle(), cle = mach + '#' + note;
        if (vus[cle]) return false;
        var a = { cle: cle, mach: mach, texteFn: texteFn, contexte: contexte, opts: opts || {} };
        if (ouvert && ouvert.cle === cle) { ouvert = a; return true; }
        // Un avis reste a l'ecran tant qu'il est d'actualite ; sinon (autre machine, note
        // disparue) il cede la place.
        if (ouvert && actuel(ouvert)) {
            if (!file.some(function (f) { return f.cle === cle; })) file.push(a);
            return true;
        }
        retirer();
        ouvert = a;
        dessiner();
        return true;
    };
    window.avisVu = function (note) { return !!vus[machineCle() + '#' + note]; };
    // Retire un avis (ouvert ou en attente) qui n'est plus d'actualite ; note = cle exacte ou
    // fonction de test sur la note.
    window.avisFermer = function (note) {
        var test = typeof note === 'function' ? note : function (n) { return !note || n === note; };
        var pre = machineCle() + '#';
        file = file.filter(function (f) { return !(f.cle.indexOf(pre) === 0 && test(f.cle.slice(pre.length))); });
        if (ouvert && ouvert.cle.indexOf(pre) === 0 && test(ouvert.cle.slice(pre.length))) suivant();
        else if (ouvert && ouvert.mach !== machineCle()) suivant();
    };
    window.addEventListener('langchange', function () { setTimeout(function () { if (ouvert) dessiner(); }, 0); });
})();

// Avertissements des tuiles passes en pop-up (Steve, 2026-12-03, selon l'inventaire) :
// chaque encadre surveille est lu au moment ou il devient visible. Le texte fait partie de la
// cle : un autre texte (autre item a valider, autre note machine) redonne un pop-up.
(function () {
    function texteDe(el) {
        var zone = el.querySelector('.idc-warning-text, .idc-note-text') || el;
        var fort = zone.querySelector('strong');
        var t = (zone.innerText || zone.textContent || '');
        zone.querySelectorAll('a').forEach(function (a) { t = t.replace(a.innerText || a.textContent, ''); });
        if (fort) t = t.replace(fort.innerText || fort.textContent, '');
        return { sous: fort ? (fort.innerText || fort.textContent).trim() : '', texte: t.replace(/\n{2,}/g, '\n').trim() };
    }
    var SURVEILLES = [
        { id: 'idc-lockvalve-warning' },
        { id: 'multiaxe-retro-warning' },
        { id: 'bom-avalider-warning' },
        { id: 'machine-warning' },
        // Nacelle : seulement quand la hauteur n'est pas chiffree (pas « sous reserve »).
        { id: 'nacelle-recette-warning', si: function (x) { return x.sous === i18n.t('soumission.nac_rec_absente_titre'); } },
        // IDC : seulement quand le portail a change le choix tout seul.
        { id: 'idc-hr-note', si: function (x) { return x.texte === i18n.t('soumission.idc_hr_bascule') || x.texte === i18n.t('soumission.idc_hr_retire'); } }
    ];
    function machineTxt() {
        try { return [selectFabricant.value, selectModele.value].join(' ').trim(); } catch (e) { return ''; }
    }
    function visible(el) { return el.style.display !== 'none' && !el.hidden; }
    function verifier(s) {
        var el = document.getElementById(s.id);
        if (!el) return;
        var x = visible(el) ? texteDe(el) : null;
        var ok = !!(x && (x.texte || x.sous) && (!s.si || s.si(x)));
        var note = ok ? s.id + '|' + x.sous + '|' + x.texte : '';
        // L'ancien avis de cet encadre n'est plus d'actualite (masque ou texte change).
        if (window.avisFermer) window.avisFermer(function (n) { return n.indexOf(s.id + '|') === 0 && n !== note; });
        if (!ok || !window.avisPopup) return;
        window.avisPopup(note, function () { return texteDe(el).texte; }, machineTxt(), {
            titreFn: function () { return i18n.t('soumission.avis_important'); },
            sousFn: function () { return texteDe(el).sous; },
            htmlFn: s.id === 'machine-warning' ? function () { return htmlAvis(currentWarning); } : null,
            valide: function () { return visible(el) && texteDe(el).texte === x.texte; }
        });
    }
    SURVEILLES.forEach(function (s) {
        var el = document.getElementById(s.id);
        if (!el) return;
        var minuterie = null;
        new MutationObserver(function () {
            clearTimeout(minuterie);
            minuterie = setTimeout(function () { verifier(s); }, 80);
        }).observe(el, { attributes: true, attributeFilter: ['style', 'hidden'], childList: true, characterData: true, subtree: true });
    });
})();

// Guide de creusage sub-options logic (checkboxes — can select both)
(function() {
    var creusBox = document.getElementById('toggle-creusage');
    if (!creusBox) return;
    var cb2d = document.getElementById('creus-2d');
    var cbLaser = document.getElementById('creus-laser');
    var status = creusBox.querySelector('.toggle-status');

    var cb2b = document.getElementById('creus-2booms');
    var note2b = document.getElementById('creus-2booms-note');
    var cbEx = document.getElementById('creus-limexist');

    // « Limit-Pro deja installe » : utilisable seulement avec la 2D et si aucun limiteur
    // Hauteur / Hauteur+Rotation / Multi-axe n'est coche dans la soumission. Reevalue a
    // chaque mise a jour du resume (les limiteurs sont parfois remis a zero par code).
    window.majLimExistant = function () {
        if (!cbEx) return;
        var c = document.querySelector('#toggle-limiteur input[name="limiteur-type"]:checked');
        var v = c ? c.value : '';
        var limVendu = (v === 'Hauteur' || v === 'Hauteur + Rotation' || v === 'Multi-axe');
        var actif = !!(cb2d && cb2d.checked) && !limVendu;
        cbEx.disabled = !actif;
        if (!actif) cbEx.checked = false;
        var lbl = cbEx.closest('.sub-option');
        if (lbl) lbl.style.opacity = actif ? '' : '0.5';
    };

    // Laser only available when 2D is checked
    if (cbLaser) cbLaser.disabled = true;
    if (cb2b) cb2b.disabled = true;

    // preCocher : la 2D vient d'etre cochee ou la machine a change -> la case
    // « 2 booms » suit la configuration de la machine (boom 2 parties = cochee).
    function updateCreusage(preCocher) {
        // Laser requires 2D
        if (cb2d && cbLaser) {
            cbLaser.disabled = !cb2d.checked;
            if (!cb2d.checked && cbLaser.checked) {
                cbLaser.checked = false;
            }
        }
        // 2 booms + 1 stick : exige la 2D ET une machine qui existe en boom 2 parties
        // ('deux' ou 'choix'); cochee d'avance sur un boom 2 parties seulement.
        var cfg = configBoom();
        var boomOk = (cfg === 'deux' || cfg === 'choix');
        if (cb2d && cb2b) {
            var ouvert = cb2d.checked && boomOk;
            cb2b.disabled = !ouvert;
            if (!ouvert) cb2b.checked = false;
            else if (preCocher === true) cb2b.checked = (cfg === 'deux');
            var lbl2b = cb2b.closest('.sub-option');
            if (lbl2b) lbl2b.style.opacity = ouvert ? '' : '0.5';
        }
        if (note2b) {
            var msg = '';
            if (cb2d && cb2d.checked && cfg === 'deux') msg = i18n.t(cb2b && cb2b.checked ? 'soumission.deux_booms_auto' : 'soumission.deux_booms_retire');
            else if (cb2d && cb2d.checked && cfg === 'choix') msg = i18n.t('soumission.deux_booms_choix');
            else if (cb2d && cb2d.checked && cfg === 'un') msg = i18n.t('soumission.deux_booms_un');
            else if (cb2d && cb2d.checked && cfg === 'inconnu') msg = i18n.t('soumission.deux_booms_inconnu');
            note2b.textContent = msg;
            note2b.style.display = msg ? '' : 'none';
            // Notes qui demandent une action : pop-up en premier plan (une fois par machine).
            var cleNote = '';
            if (cb2d && cb2d.checked) {
                if (cfg === 'choix') cleNote = 'deux_booms_choix';
                else if (cfg === 'inconnu') cleNote = 'deux_booms_inconnu';
                else if (cfg === 'deux' && cb2b && !cb2b.checked) cleNote = 'deux_booms_retire';
            }
            note2b.classList.toggle('note-avis', !!cleNote);
            note2b.classList.toggle('note-vue', !!cleNote && window.avisVu && window.avisVu(cleNote));
            if (cleNote && window.avisPopup) {
                var ctx = i18n.t('soumission.creusage') + ' · ' + [selectFabricant.value, selectModele.value].join(' ');
                window.avisPopup(cleNote, function () { return i18n.t('soumission.' + cleNote); }, ctx);
            } else if (window.avisFermer) {
                ['deux_booms_choix', 'deux_booms_inconnu', 'deux_booms_retire'].forEach(function (k) { window.avisFermer(k); });
            }
        }
        var parts = [];
        if (cb2d && cb2d.checked) parts.push('2D');
        if (cbLaser && cbLaser.checked) parts.push('Laser');
        if (cb2b && cb2b.checked) parts.push('2 booms');
        if (parts.length > 0) {
            creusBox.classList.add('active');
            status.textContent = parts.join(' + ');
        } else {
            creusBox.classList.remove('active');
            status.textContent = 'OFF';
        }
        updateSelectedSummary();
    }

    if (cb2d) cb2d.addEventListener('change', function () { updateCreusage(true); });
    if (cb2b) cb2b.addEventListener('change', function () { updateCreusage(false); });
    // Appele par showOptions() a chaque changement de machine.
    window.majOption2Booms = function () { updateCreusage(true); };
    // Le message sous la case est genere en JS : le retraduire a la bascule FR/EN.
    window.addEventListener('langchange', function () { updateCreusage(false); });
    document.addEventListener('avisvu', function () { updateCreusage(false); });

// Re-translate dynamic dropdown content on language change
window.addEventListener('langchange', function() {
    Array.from(selectType.options).forEach(function(opt) {
        if (opt.value) opt.textContent = (typeof i18n !== 'undefined') ? i18n.t('type.' + opt.value) : opt.value;
    });
    var sel_txt = (typeof i18n !== 'undefined') ? i18n.t('common.selectionnez') : '-- Selectionnez --';
    [selectFabricant, selectAnnee, selectModele].forEach(function(sel) {
        var first = sel.options[0];
        if (first && first.value === '') first.textContent = sel_txt;
    });
    // Si une machine est deja affichee, re-render le contenu genere en JS
    // (titre options, tableau de specs, resume/prix) dans la nouvelle langue.
    if (selectType.value && selectFabricant.value && selectAnnee.value && selectModele.value) {
        var _type = selectType.value, _fab = selectFabricant.value, _an = selectAnnee.value, _mod = selectModele.value;
        var titleEl = document.getElementById('options-title');
        if (titleEl) titleEl.textContent = i18n.t('soumission.options_for', { fab: _fab, modele: _mod, annee: _an });
        var descEl = document.getElementById('options-machine-desc');
        if (descEl) descEl.textContent = i18n.t('soumission.options_desc');
        var infoEl = document.getElementById('soumission-machine-info');
        if (infoEl) infoEl.textContent = 'Machine : ' + _fab + ' ' + _mod + ' (' + _an + ') — ' + i18n.t('type.' + _type);
        try { renderSpecsTable(_type, _fab, _an, _mod); } catch (e) {}
        // La note et l'avertissement ont eux aussi une version anglaise : les
        // relire ici, sinon ils restent dans la langue d'avant la bascule.
        try { loadNotesForModel(_fab, _mod, _an); } catch (e) {}
        try { updateSelectedSummary(); } catch (e) {}
    }
});
    if (cbLaser) cbLaser.addEventListener('change', function () { updateCreusage(false); });
    if (cbEx) cbEx.addEventListener('change', function () { updateCreusage(false); });
})();