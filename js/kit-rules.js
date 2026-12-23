/*
 * kit-rules.js — SOURCE UNIQUE des regles de pre-remplissage du kit BOM e-Trak.
 *
 * Chargee par : edit-machine.html, machine.html (app.js), database.html,
 *               soumission.html (soumission.js), export.html.
 *
 * >>> Toute modification de regle (ajout d'un modele a la liste DRAIN, changement
 *     d'un defaut, harnais, etc.) se fait ICI et UNIQUEMENT ici. <<<
 *
 * Les regles ne sont qu'un PRE-REMPLISSAGE. Les corrections manuelles (overrides
 * par machine) passent par-dessus. Le jeton affiche = defauts + overrides, et doit
 * etre identique dans toutes les tuiles ET l'export.
 *
 * Etats : 'r' = obligatoire (rouge), 'j' = option (jaune), 'v' = a verifier (orange),
 *         'na' = non applicable (gris).
 */
(function () {
  'use strict';

  // Un modele dont le nom COMMENCE par un de ces prefixes -> Drain hyd obligatoire.
  var DRAIN_PREFIXES = [
    'CX80', 'CX145', 'CX170', 'CX210', 'CX220', 'CX245', 'CX300', 'CX350', 'CX380', 'CX490', '145 D',
    '308', '315', '316', '320', '336', '440', '450', 'M318',
    'DX190', 'DX235', 'BX190',
    'ZX210LC', 'EX200', 'ZX130-6', 'ZX190', 'ZX350', 'ZX490', 'ZX50U', 'ZX75US', 'ZX245',
    '245X',
    '135', '200CLC', '210G', '210P', '210 P', '245 P', '245P', '330X', '350', '410', '470G', '490D', '130P',
    'SK210',
    // Komatsu : JAMAIS de drain (Steve, 2026-12-01). PC78, PC138, PC200 et PC290 retires
    // (PC200 attrapait aussi le PC2000-11).
    'R 920 K', 'R920', 'R 936', 'R936',
    '145 X4', '145X4', '160 X4', '160X4', '170X4', '190', '245X4', '300 X4', '300X4', '350 X4', '350X4', '355 X4', '355X4', '490 X4', '490X4',
    'TB210', 'TW65',
    'EC160', 'EC330', 'EC360', 'EC550', '235',
    'EZ36'
  ];

  // Exceptions au prefixe : modeles qui commencent par un prefixe DRAIN mais dont la
  // version actuelle n'a PAS besoin de drain. Correspondance EXACTE sur le nom complet
  // (320 GC exclu, 320F L et 320LU gardent leur drain).
  // Caterpillar Next Gen : retour terrain de Kevin et de l'installateur en Ontario
  // (2026-11-06). Les annees d'ancienne generation inscrites sous ces noms (320 2017,
  // 336 2017-2018) gardent leur drain par override dans data/overrides/excavatrice.json.
  var DRAIN_EXCLUS = ['320', '320 GC', '336', '336 GC', '315', '315 GC', '308 CR'];

  var EXC_CODES = ['0000', '0001', '0002', '0004', '0005', '0008', '0009', '0070', '0304'];
  var POMPE_CODES = ['0200', '0203', '0201', '0202', '0204', '0205', '0206', '0207', '0208', '0209'];

  function poidsKg(specs) {
    var m = String((specs && specs['Poids operationnel (kg / lbs)']) || '').match(/(\d[\d\s]*)/);
    return m ? parseInt(m[1].replace(/\s/g, '')) : 0;
  }
  function isMini(specs) { var p = poidsKg(specs); return p > 0 && p <= 5000; }
  function isDrain(modele) {
    var u = String(modele || '').toUpperCase().trim();
    if (DRAIN_EXCLUS.some(function (x) { return x.toUpperCase() === u; })) return false;
    return DRAIN_PREFIXES.some(function (p) { return u.indexOf(p.toUpperCase()) === 0; });
  }
  // Boite GC (0070) obligatoire pour les modeles Caterpillar comportant "GC"
  // (313 GC, 315 GC, 320 GC, 330 GC). "GC" est un suffixe exclusif a Caterpillar
  // -> detecte par le nom du modele. Token isole (precede d'un non-lettre) pour
  // ne pas matcher "GC" au milieu d'un mot.
  function isGC(modele) {
    return /(^|[^A-Z])GC/.test(String(modele || '').toUpperCase());
  }

  // Boite GC (0070) obligatoire aussi sur les Komatsu de generation -12 (PC220LC-12,
  // PC220LCi-12, PC9000-12...) : decision de Steve, 2026-12-01. Komatsu est le seul
  // fabricant dont les excavatrices commencent par « PC ».
  function isKomatsu12(modele) {
    return /^PC.*-12$/.test(String(modele || '').toUpperCase().trim());
  }

  // Defauts Excavatrice -> { code: etat }
  function excDefaults(specs, modele) {
    var u = String(modele || '').toUpperCase();
    var swing = String((specs && specs['Swing boom']) || '').trim().toLowerCase() === 'oui';
    return {
      '0000': 'r', '0001': 'j', '0002': 'j',
      '0004': isMini(specs) ? 'r' : 'na',
      '0005': 'j',
      '0008': swing ? 'j' : 'na',   // swing boom = option (jaune) si la spec 'Swing boom' = Oui
      '0009': isDrain(modele) ? 'r' : 'na',
      '0070': (isGC(modele) || isKomatsu12(modele)) ? 'r' : 'na',   // Boite GC : Cat "GC" et Komatsu -12
      '0304': u === 'TB216' ? 'r' : 'na'
    };
  }

  // Defauts Pompe a Beton -> { code: etat }
  function pompeDefaults(specs) {
    var sec = parseInt(specs && specs['Nombre de sections']) || 0;
    return {
      '0200': 'na', '0203': 'na', '0201': 'j', '0202': 'j',
      '0204': sec >= 4 ? 'r' : 'na', '0205': sec >= 5 ? 'r' : 'na', '0206': sec >= 6 ? 'r' : 'na',
      '0207': 'na', '0208': 'na', '0209': 'na'
    };
  }

  // Defauts Nacelle -> { code: etat }. Refonte du 2026-11-11 (recettes par boom de
  // Mathieu Robillard, decisions de Jacquot du 2026-10-29 et du 2026-11-11) :
  //   1. 0900 = KIT DE BASE, obligatoire sur toute nacelle ;
  //   2. le vendeur choisit Hauteur / Rotation / Hauteur + Rotation (tuile Limiteur) :
  //      Hauteur = la RECETTE de la machine (codes 0910 a 0915, un par boom, un code
  //      peut revenir : voir nacelleHauteur), Rotation = 0902 ;
  //   3. 0904 (gestion gauche-droite du jib rotatif) en option, SEULEMENT si la recette
  //      le prevoit ; 0905 / 0906 fermes par defaut (« sur modele designe », aucun connu :
  //      un admin les ouvre par override).
  // 0901 (hauteur reel), 0903 (articule) et 0907 (fleche) sont RETIRES : la recette par
  // boom les remplace. Avant le 2026-11-11, 0903 etait facture d'office sur une fleche
  // articulee et la hauteur etait un 0901 unique.
  // `recette` = entree de data/nacelle-recettes.json ({h, o, v}) ou null. Sans recette
  // connue (page qui ne charge pas le fichier), 0904 reste offert (comportement d'avant).
  function nacelleDefaults(specs, recette) {
    var o904 = recette ? (recette.o ? 'j' : 'na') : 'j';
    return { '0900': 'r', '0902': 'j', '0904': o904, '0905': 'na', '0906': 'na' };
  }

  // Codes de hauteur d'une recette, regroupes en quantites dans l'ordre des booms :
  // ['0912','0912','0910'] -> [{code:'0912', qty:2}, {code:'0910', qty:1}].
  function nacelleHauteur(recette) {
    var out = [], ix = {};
    ((recette && recette.h) || []).forEach(function (c) {
      if (ix[c] === undefined) { ix[c] = out.length; out.push({ code: c, qty: 0 }); }
      out[ix[c]].qty++;
    });
    return out;
  }

  // Options SECONDAIRES de la nacelle : elles s'ajoutent au kit de base et se
  // cumulent librement (plusieurs peuvent etre choisies sur la meme machine).
  var NACELLE_OPT_CODES = ['0904', '0905', '0906'];

  // Libelles canoniques du harnais par code d'override (H-code stocke dans _bom.harnais).
  // UNIQUE source pour TOUTES les tuiles + l'export. Ne pas dupliquer ailleurs.
  var HARNAIS_LABELS = {
    H0031: 'Hitachi/JD', H0032: 'Komatsu', H0033: 'Doosan', H0034: 'Volvo',
    H0041: 'Link-Belt/Case', H0080: 'Caterpillar', H0100: 'Caterpillar (ECU)',
    H0121: 'Hitachi -7', H0142: 'Komatsu -12 / Caterpillar (ECU)', H0043: 'Generique'
  };

  // 'H0080' -> 'Z03B-0080' (PN affiche). Tolere deja un Z03B-XXXX en entree.
  function harnaisPN(hCode) {
    var c = String(hCode || '');
    if (c.indexOf('Z03B-') === 0) return c;
    return 'Z03B-' + c.replace(/^H/, '');
  }

  // Harnais de coupure selon le fabricant -> { code: 'Z03B-XXXX', name }
  function harnais(fab, modele) {
    var f = String(fab || '').toUpperCase(), m = String(modele || '');
    if (f === 'HITACHI') {
      // Generation ancree : '-5'/'-6'/'-7' non suivis d'un chiffre (matche -5A/-5G/-5N, pas un futur -50).
      var is7 = /-7(?![0-9])/.test(m), is56 = /-[56](?![0-9])/.test(m);
      return (is7 && !is56) ? { code: 'Z03B-0121', name: 'Hitachi -7' } : { code: 'Z03B-0031', name: 'Hitachi -5/-6' };
    }
    if (f === 'JOHN DEERE') return { code: 'Z03B-0031', name: 'Hitachi/JD' };
    if (f === 'KOMATSU') return { code: 'Z03B-0032', name: 'Komatsu' };
    if (f.indexOf('DOOSAN') >= 0 || f.indexOf('DEVELON') >= 0) return { code: 'Z03B-0033', name: 'Doosan' };
    if (f.indexOf('VOLVO') >= 0) return { code: 'Z03B-0034', name: 'Volvo' };
    if (f.indexOf('LINK') >= 0 || f === 'CASE') return { code: 'Z03B-0041', name: 'Link-Belt/Case' };
    if (f.indexOf('CATERPILLAR') >= 0 || f === 'CAT') return { code: 'Z03B-0080', name: 'Caterpillar' };
    return { code: 'Z03B-0043', name: 'Generique' };
  }

  // Harnais par defaut sous forme de H-code ('H0031') — pour les vues qui stockent
  // le code interne (database.html, edit-machine.html).
  function harnaisDefaultH(fab, modele) {
    return harnais(fab, modele).code.replace(/^Z03B-/, 'H');
  }

  // Harnais resultant d'un override (H-code) -> { code: 'Z03B-XXXX', name canonique }.
  function harnaisOverride(hCode) {
    return { code: harnaisPN(hCode), name: HARNAIS_LABELS[hCode] || String(hCode) };
  }

  function isOptionCode(k) {
    if (!k || k === 'undefined') return false;
    if (k.charAt(0) === '_') return false;
    if (k === 'rows' || k === 'customRows') return false;
    return true;
  }

  // Coercition par code pour l'Excavatrice : le Drain hyd (0009) ne peut JAMAIS etre
  // jaune (option) — il est obligatoire ou absent. SOURCE UNIQUE de cette regle,
  // utilisee par applyOverride (affichage) ET par l'editeur (edit-machine.html).
  function coerceExcState(code, state) {
    if (code === '0009' && state === 'j') return 'r';
    return state;
  }

  // Le drain 0009 d'une excavatrice va TOUJOURS avec le limiteur, jamais avec un autre
  // produit (camera, IDC, creusage...) — Steve, 2026-12-23. Seules precisions permises :
  // Hauteur seulement / Rotation seulement. Vide ou autre valeur = 'limiteur'.
  var DRAIN_OPTIONS = ['limiteur', 'lim_hauteur', 'lim_rotation'];
  function drainOption(opt) { return DRAIN_OPTIONS.indexOf(opt) >= 0 ? opt : 'limiteur'; }

  // Applique les overrides + _removed sur les defauts -> etat final { code: etat }
  function applyOverride(defaults, bom, isExc) {
    var st = {}; for (var k in defaults) st[k] = defaults[k];
    if (bom) {
      for (var c in bom) { if (isOptionCode(c) && bom[c]) st[c] = bom[c]; }
      if (Array.isArray(bom._removed)) bom._removed.forEach(function (c) { st[c] = 'na'; });
    }
    if (isExc) st['0009'] = coerceExcState('0009', st['0009']);   // drain jamais jaune
    return st;
  }

  // Codes qui paraissent au tableau et au courriel mais qui ne sont PAS
  // commandables : Luna colle le bloc Epicor tel quel dans la grille de commande,
  // et un code inconnu y fait echouer le collage. Aujourd'hui un seul cas — la
  // ligne « Raccord a confirmer a la commande », posee sur les 11 chargeuses dont
  // le fichier source « liste fitting sur loader.xls » ne donnait aucun numero
  // (regle de Jacquot, 2026-09-03 : obligatoire, mais a confirmer). Elle doit
  // etre VUE, jamais collee.
  var CODE_A_CONFIRMER = 'À CONFIRMER';
  var CODES_NON_COMMANDABLES = {};
  CODES_NON_COMMANDABLES[CODE_A_CONFIRMER] = true;
  function estCommandable(code) {
    return !!code && !CODES_NON_COMMANDABLES[code];
  }

  // Une balance ne s'installe pas sans raccord hydraulique. Sur les types ci-dessous,
  // si la machine choisie ne porte AUCUN raccord au dossier, la soumission doit le
  // DIRE au lieu de rester muette : 1 906 chargeuses sur 2 022 sont dans ce cas
  // (94 %), et jusqu'au 2026-09-03 elles ne montraient rien du tout.
  // Demande de Jacquot : « je ne vois pas le commentaire a verifier a la commande
  // obligatoirement s'il n'y en a pas de prevu. »
  //
  // C'est une REGLE, pas une donnee : ecrire 1 906 lignes identiques dans
  // machines.json aurait gonfle le fichier, et une machine ajoutee demain n'en
  // aurait pas herite. La regle se retire d'elle-meme des qu'un vrai numero est
  // saisi pour la machine.
  //
  // Tracteur volontairement ABSENT : on ne sait pas si la Scale Lite demande un
  // raccord, et aucune des 8 708 entrees n'en documente un. A trancher par Jacquot
  // avant de l'ajouter — pas devine.
  // 2026-12-08 (Steve) : la regle vaut pour toute balance vendue — Scale-Pro (1200-0010,
  // loader et retrocaveuse) et Scale-Lite (1200-0020/0023, tracteur) —, et la ligne porte
  // le code Epicor FIT-TBD (« Fittings a determiner selon la machine », 0 $) pour partir
  // dans « Copier pour Epicor » et s'imprimer sur la soumission du client.
  var TYPES_RACCORD_BALANCE = { 'Loader': true, 'Retrocaveuse': true, 'Tracteur': true };
  var CODE_FIT_TBD = 'FIT-TBD';
  function raccordBalanceRequis(type) {
    return !!TYPES_RACCORD_BALANCE[type];
  }
  // La ligne a afficher quand rien n'est au dossier. Meme forme qu'une ligne
  // `_custom`, pour traverser l'affichage, le courriel et les prix a l'identique.
  function ligneRaccordAConfirmer() {
    return {
      code: CODE_FIT_TBD, pn: CODE_FIT_TBD,
      desc: 'Fittings à déterminer selon la machine',
      desc_en: 'Fittings to be determined based on the machine',
      status: 'r', opt: 'balance', qty: 1
    };
  }

  window.KitRules = {
    DRAIN_PREFIXES: DRAIN_PREFIXES,
    DRAIN_EXCLUS: DRAIN_EXCLUS,
    CODES_NON_COMMANDABLES: CODES_NON_COMMANDABLES,
    CODE_A_CONFIRMER: CODE_A_CONFIRMER,
    CODE_FIT_TBD: CODE_FIT_TBD,
    estCommandable: estCommandable,
    raccordBalanceRequis: raccordBalanceRequis,
    ligneRaccordAConfirmer: ligneRaccordAConfirmer,
    EXC_CODES: EXC_CODES,
    POMPE_CODES: POMPE_CODES,
    NACELLE_OPT_CODES: NACELLE_OPT_CODES,
    HARNAIS_LABELS: HARNAIS_LABELS,
    poidsKg: poidsKg, isMini: isMini, isDrain: isDrain, isGC: isGC, isKomatsu12: isKomatsu12,
    excDefaults: excDefaults, pompeDefaults: pompeDefaults, nacelleDefaults: nacelleDefaults, nacelleHauteur: nacelleHauteur,
    harnais: harnais, harnaisPN: harnaisPN, harnaisDefaultH: harnaisDefaultH,
    harnaisOverride: harnaisOverride,
    DRAIN_OPTIONS: DRAIN_OPTIONS, drainOption: drainOption,
    isOptionCode: isOptionCode, coerceExcState: coerceExcState, applyOverride: applyOverride
  };
})();
