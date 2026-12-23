// Courriel « machine ajoutee » TOUJOURS bilingue, francais puis anglais : des demandeurs
// sont anglophones et la langue de l'ecran de l'admin n'est pas la leur (Steve, 2026-10-29).
// Jumelle : notifyRequester de js/machine-requests.js.
function courrielMachineAjoutee(p, typeCle) {
    var T = window.TRANSLATIONS || {};
    var tr = function (lang, cle, q) {
        var v = (T[lang] && T[lang][cle]) || (T.fr && T.fr[cle]) || cle;
        Object.keys(q || {}).forEach(function (k) { v = v.split('{' + k + '}').join(q[k]); });
        return v;
    };
    var q = function (lang) { var x = {}; Object.keys(p).forEach(function (k) { x[k] = p[k]; });
        x.type = tr(lang, 'type.' + typeCle, {}) === 'type.' + typeCle ? typeCle : tr(lang, 'type.' + typeCle, {}); return x; };
    return { sujet: 'Portail e-Trak : machine ajoutée / Machine added — ' + p.fab + ' ' + p.model + ' (' + p.year + ')',
             corps: tr('fr', 'edit.notify_body', q('fr')) + '\n\n--------------------------------\n\n' + tr('en', 'edit.notify_body', q('en')) };
}

(function(){
  var API_URL = window.PORTAL_API_URL;  // #32 : js/config.js
  // Token de session du login (le backend accepte token ou PIN script dans le champ 'pin')
  var PIN = (function(){ try { return (JSON.parse(localStorage.getItem('portal_user')) || {}).token || ''; } catch(e) { return ''; } })();
  // Lit le jeton FRAIS a chaque ecriture (apres une reconnexion en place, pas besoin de recharger).
  function getPin(){ try { return (JSON.parse(localStorage.getItem('portal_user')) || {}).token || ''; } catch(e) { return ''; } }
  // Reconnexion EN PLACE quand une sauvegarde est refusee (session expiree) : ouvre une mini-fenetre
  // login -> met a jour le jeton -> relance automatiquement l'action (retryFn) sans perdre les modifs.
  function promptReloginThenRetry(retryFn){
    var ex = document.getElementById('relogin-modal'); if (ex) ex.remove();
    var u = {}; try { u = JSON.parse(localStorage.getItem('portal_user')) || {}; } catch(e){}
    var m = document.createElement('div'); m.id = 'relogin-modal';
    m.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,0.6);display:flex;align-items:center;justify-content:center';
    var inS = 'width:100%;box-sizing:border-box;padding:0.55rem 0.7rem;margin-top:0.5rem;border:1px solid #cbd5e1;border-radius:7px;font-size:0.95rem';
    var btS = 'padding:0.55rem 1rem;border:none;border-radius:7px;font-weight:700;cursor:pointer';
    m.innerHTML = '<div style="background:#fff;color:#1e293b;border-radius:12px;padding:1.4rem 1.6rem;max-width:360px;width:90%;box-shadow:0 12px 40px rgba(0,0,0,0.4)">' +
      '<h3 style="margin:0 0 0.3rem">' + i18n.t('edit.relogin_title') + '</h3>' +
      '<p style="margin:0;color:#64748b;font-size:0.88rem">' + i18n.t('edit.relogin_desc') + '</p>' +
      '<input type="email" id="relogin-user" style="' + inS + '" placeholder="' + i18n.t('edit.relogin_email') + '" value="' + String(u.username||'').replace(/"/g,'&quot;') + '" autocomplete="username">' +
      '<input type="password" id="relogin-pass" style="' + inS + '" placeholder="' + i18n.t('edit.relogin_pass') + '" autocomplete="current-password">' +
      '<p id="relogin-err" style="color:#dc2626;display:none;margin:0.5rem 0 0;font-size:0.85rem"></p>' +
      '<div style="display:flex;gap:0.5rem;justify-content:flex-end;margin-top:1rem">' +
      '<button id="relogin-cancel" style="' + btS + ';background:#e2e8f0;color:#334">' + i18n.t('common.annuler') + '</button>' +
      '<button id="relogin-submit" style="' + btS + ';background:#0062CC;color:#fff">' + i18n.t('edit.relogin_btn') + '</button>' +
      '</div></div>';
    document.body.appendChild(m);
    var pass = document.getElementById('relogin-pass'); pass.focus();
    document.getElementById('relogin-cancel').onclick = function(){ m.remove(); };
    function doLogin(){
      var un = (document.getElementById('relogin-user').value||'').trim(); var pw = pass.value;
      var err = document.getElementById('relogin-err');
      if (!un || !pw){ err.textContent = i18n.t('edit.relogin_missing'); err.style.display='block'; return; }
      var b = document.getElementById('relogin-submit'); b.disabled = true; b.textContent = '...';
      fetch(API_URL, { method:'POST', headers:{'Content-Type':'text/plain'}, body: JSON.stringify({ action:'login', username:un, password:pw }) })
        .then(function(r){ return r.json(); })
        .then(function(data){
          if (data && data.ok && data.token){
            var prev = {}; try { prev = JSON.parse(localStorage.getItem('portal_user')) || {}; } catch(e){}
            var nu = data.user || {};
            localStorage.setItem('portal_user', JSON.stringify(Object.assign({}, prev, {
              username: nu.username||un, name: nu.name||prev.name, role: nu.role||prev.role,
              email: nu.email||nu.username||un, token: data.token })));
            m.remove(); showToast(i18n.t('edit.relogin_ok'));
            if (typeof retryFn === 'function') retryFn();
          } else {
            b.disabled=false; b.textContent=i18n.t('edit.relogin_btn');
            err.textContent = i18n.t('edit.relogin_failed'); err.style.display='block';
          }
        })
        .catch(function(){ b.disabled=false; b.textContent=i18n.t('edit.relogin_btn'); err.textContent=i18n.t('edit.relogin_failed'); err.style.display='block'; });
    }
    document.getElementById('relogin-submit').onclick = doLogin;
    pass.addEventListener('keydown', function(e){ if(e.key==='Enter') doLogin(); if(e.key==='Escape') m.remove(); });
  }

  var EXC_BOM_CODES = ['0000','0001','0002','0004','0005','0008','0009','0070','0304'];
  var POMPE_BOM_CODES = ['0200','0203','0201','0202','0204','0205','0206','0207','0208','0209'];

  var BOM_NAMES = {
    '0000':'Cabine','0001':'Hauteur','0002':'Rotation','0004':'Mini exc',
    '0005':'Multi Axes','0008':'Swing boom','0009':'Drain hyd','0070':'Boite GC',
    '0304':'Rotation cremaillere',
    '0200':'Avec coffre','0203':'Sans coffre','0201':'Hauteur','0202':'Rotation',
    '0204':'4 sections','0205':'5 sections','0206':'6 sections',
    '0207':'Rot. cylindre','0208':'Inclinometre','0209':'Reel 15M'
  };
  var BOM_PN = {
    '0000':'1500-0000','0001':'1500-0001','0002':'1500-0002',
    '0004':'1500-0004-Install','0005':'1500-0005',
    '0008':'1500-0008','0009':'1500-0009',
    '0070':'1000-0070','0304':'1500-0304',
    '0200':'1500-0200','0203':'1500-0203','0201':'1500-0201','0202':'1500-0202',
    '0204':'1500-0204','0205':'1500-0205','0206':'1500-0206',
    '0207':'1500-0207','0208':'1500-0208','0209':'1500-0209'
  };

  // _bom_labels (machines.json) = source unique du catalogue : "<code> <nom court>" -> {pn, desc}
  // La BD est maitre : on l'utilise pour PN + Description; les constantes ci-dessus = fallback.
  function parseBomLabels(labels){
    var byCode = {};
    if (!labels) return byCode;
    Object.keys(labels).forEach(function(key){
      var code = key.split(' ')[0];
      var nom = key.slice(code.length).trim();
      var v = labels[key] || {};
      byCode[code] = { code: code, nom: nom, pn: v.pn || '', desc: v.desc || '', def: v.def || '' };
    });
    return byCode;
  }
  // Etat d'edition inline d'une ligne du tableau BOM : {kind:'std'|'custom', key:code|idx} ou null
  var EDITING = null;

  var HARNAIS_OPTIONS = [
    {v:'',  l:'(aucun)'},
    {v:'H0031', l:'0031 — Hitachi-5/6 / John Deere'},
    {v:'H0032', l:'0032 — Komatsu'},
    {v:'H0033', l:'0033 — Doosan/Develon'},
    {v:'H0034', l:'0034 — Volvo'},
    {v:'H0041', l:'0041 — Link-Belt / Case'},
    {v:'H0080', l:'0080 — Caterpillar'},
    {v:'H0100', l:'0100 — Caterpillar (ECU)'},
    {v:'H0121', l:'0121 — Hitachi-7'},
    {v:'H0142', l:'0142 — Komatsu -12 / Caterpillar (ECU)'},
    {v:'H0043', l:'0043 — Generique'}
  ];

  // Regles de pre-remplissage : source unique = js/kit-rules.js
  var DRAIN_PREFIXES = (window.KitRules && window.KitRules.DRAIN_PREFIXES) || [];

  // Auth
  var DB_ROLES = { super_admin:true, administrateur:true, ingenierie:true };
  var EDIT_ROLES = { super_admin:true, administrateur:true };
  var FLAG_ROLES = { super_admin:true, administrateur:true, ingenierie:true };
  var user = null;
  try { user = JSON.parse(localStorage.getItem('portal_user')); } catch(e){}
  var hasAccess = user && user.role && DB_ROLES[user.role];
  var canEdit = user && user.role && EDIT_ROLES[user.role];
  var canFlag = user && (user.permissions && user.permissions.flagBom || FLAG_ROLES[user.role]);
  var canDelete = user && user.role === 'super_admin';

  var qs = new URLSearchParams(location.search);
  var TYPE = qs.get('type') || '';
  var FAB  = qs.get('fab')  || '';
  var YEAR = qs.get('year') || '';
  var MODEL= qs.get('model')|| '';

  // Ces deux ecrans sortent avant que render() n existe : ils sont construits
  // en JS, donc sans data-i18n, et translatePage() ne les voit pas. Sans le
  // reabonnement ci-dessous ils restaient dans la langue d origine apres une
  // bascule (audit du 2026-08-07).
  function ecranFige(icone, cle){
    var peindre = function(){
      document.getElementById('root').innerHTML =
        '<div class="empty"><div class="big">' + icone + '</div><div>' + i18n.t(cle) + '</div></div>';
    };
    peindre();
    window.addEventListener('langchange', peindre);
  }

  if (!hasAccess){
    ecranFige('&#128274;', 'edit.unauthorized');
    return;
  }
  if (!TYPE || !FAB || !YEAR || !MODEL){
    ecranFige('!', 'edit.missing_params');
    return;
  }

  // State
  var MACHINE = null;
  var BOM_CODES = [];
  var BOM_DEFAULTS = {}, BOM_INITIAL = {}, BOM_CURRENT = {};
  var HARNAIS_DEFAULT = '', HARNAIS_INITIAL = '', HARNAIS_CURRENT = '';
  var NOTES_INITIAL = '', NOTES_CURRENT = '';
  var WARNING_INITIAL = '', WARNING_CURRENT = '';
  // Versions anglaises, facultatives : vides, c'est le francais qui s'affiche
  // aux clients anglophones — le texte libre de la BD n'a jamais eu qu'une langue.
  var NOTES_EN_INITIAL = '', NOTES_EN_CURRENT = '';
  var WARNING_EN_INITIAL = '', WARNING_EN_CURRENT = '';
  var FLAG = null;     // { active, flaggedBy, flaggedAt, note, resolvedBy, resolvedAt }
  var PRODUCT_CODES = [];   // [{code, desc, qty}]
  var ALL_YEARS_FOR_MODEL = [];  // for "apply to all years" checkbox
  var STICKY_ALL_YEARS = false;  // memorise le choix "toutes les annees" entre 2 sauvegardes (saisie en lot)

  // Rattachement d'une ligne custom a une OPTION (stocke dans c.opt). L'item ne
  // s'affichera en soumission que si cette option est cochee ('' = toujours).
  // La liste depend du type (options reellement disponibles pour la machine).
  // avecDrain : lignes ajoutees seulement (le drain ne peut pas dependre de lui-meme).
  function optionsForType(type, avecDrain){
    var o = [{key:'', label:i18n.t('edit.opt_toujours')}, {key:'limiteur', label:i18n.t('edit.opt_limiteur')}, {key:'lim_hauteur', label:i18n.t('edit.opt_lim_hauteur')}, {key:'lim_rotation', label:i18n.t('edit.opt_lim_rotation')}, {key:'camera', label:i18n.t('edit.opt_camera')}];
    if (type === 'Telehandler' || type === 'Loader' || type === 'Retrocaveuse') o.push({key:'balance', label:i18n.t('edit.opt_balance')});
    if (type === 'Excavatrice'){ o.push({key:'idc', label:i18n.t('edit.opt_idc')}); o.push({key:'creusage', label:i18n.t('edit.opt_creusage')}); if (avecDrain) o.push({key:'drain', label:i18n.t('edit.opt_drain')}); }
    return o;
  }
  function optLabel(key){
    var f = optionsForType(TYPE, true).filter(function(o){ return o.key === (key||''); });
    return f.length ? f[0].label : key;
  }
  function optSelectHtml(id, selected){
    return '<select id="' + id + '" style="padding:0.25rem 0.45rem;font-size:0.82rem">' +
      optionsForType(TYPE, true).map(function(o){
        return '<option value="' + o.key + '"' + ((o.key === (selected||'')) ? ' selected' : '') + '>' + o.label + '</option>';
      }).join('') + '</select>';
  }
  // Bloc de controles secondaires d'une ligne custom (Option + Quantite), presente
  // proprement sous la description en edition/ajout.
  function customExtraControls(optId, optSel, qtyId, qtyVal){
    return '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding:6px 10px;background:rgba(255,255,255,0.045);border-radius:6px">' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:0.72rem;color:#9fb4c8;margin:0;font-weight:600;letter-spacing:0.02em">' + i18n.t('edit.custom_opt_label') + ' ' + optSelectHtml(optId, optSel) + '</label>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:0.72rem;color:#9fb4c8;margin:0;font-weight:600;letter-spacing:0.02em">' + i18n.t('edit.custom_qty_label') + ' <input type="number" id="' + qtyId + '" min="1" step="1" value="' + (parseInt(qtyVal) > 0 ? parseInt(qtyVal) : 1) + '" style="width:56px;padding:0.25rem 0.4rem;font-size:0.85rem;text-align:center"></label>' +
    '</div>';
  }
  // Badges compacts affiches sur une ligne custom (quantite + option rattachee).
  function customBadges(row){
    var out = '';
    if (row.qty && parseInt(row.qty) > 1) {
      out += ' <span style="font-size:0.68rem;font-weight:700;background:#243a2a;color:#8fe0a0;padding:1px 7px;border-radius:8px;margin-left:5px;white-space:nowrap">×' + parseInt(row.qty) + '</span>';
    }
    if (row.opt) {
      out += ' <span style="font-size:0.65rem;background:#22333f;color:#8fd6ff;padding:1px 7px;border-radius:8px;margin-left:5px;white-space:nowrap" title="' + i18n.t('edit.opt_show_only_title') + '">' + optLabel(row.opt) + '</span>';
    }
    return out;
  }
  var REMOVED_INITIAL = [], REMOVED_CURRENT = [];   // codes catalogue masques pour cette machine
  var CUSTOM_INITIAL = [], CUSTOM_CURRENT = [];     // lignes custom: [{code, pn, desc, status}]
  // Option rattachee a une ligne du CATALOGUE de base (stockee dans _bom._opt = {code: cle}).
  // Meme menu que les lignes custom : la ligne ne sort en soumission que si l'option est
  // choisie (ex. drain 0009 avec 'lim_rotation' = seulement si la rotation est vendue).
  // Steve, 2026-12-10.
  var OPT_INITIAL = {}, OPT_CURRENT = {};
  var ADDING_LINE = false;                          // true quand le formulaire d'ajout est ouvert
  var SCOPE_ALL_CODES = {};                          // {code: true} — codes dont le changement s'applique a toutes les annees
  var OTHER_OVERRIDES = {};                          // {year: overrideObj} — overrides des autres annees (pour merge sur save)
  var SPECS_BASE = {};                               // specs originales depuis machines.json
  var SPECS_INITIAL = {};                            // specs apres override API charge
  var SPECS_CURRENT = {};                            // specs en cours d'edition
  var REQUESTER = null;                               // demande machine_requests correspondante (pour "Prevenir le demandeur")

  // Retrouve la demande (machine_requests) qui correspond a cette machine, tolerante aux
  // tirets/casse (ex. "GTH1544" == "GTH-1544"). On ignore le statut (active/done) et on
  // prend la plus recente ayant un requesterEmail.
  function normReqKey(s){ return (s||'').toString().toLowerCase().replace(/[^a-z0-9]/g,''); }
  function findRequester(list){
    if (!Array.isArray(list)) return null;
    var tk = normReqKey(TYPE), fk = normReqKey(FAB), mk = normReqKey(MODEL);
    var match = null;
    list.forEach(function(r){
      if (!r || !r.requesterEmail) return;
      if (normReqKey(r.type) === tk && normReqKey(r.fab) === fk && normReqKey(r.modele) === mk){
        if (!match || (r.date||'') >= (match.date||'')) match = r;
      }
    });
    return match;
  }

  function bomKey(yr){ return 'kit_override_' + FAB.replace(/[^a-zA-Z0-9]/g,'_') + '_' + MODEL.replace(/[^a-zA-Z0-9]/g,'_') + '_' + (yr||YEAR); }
  function notesKey(yr){ return 'notes_' + FAB + '_' + MODEL + '_' + (yr||YEAR); }
  function specsKey(yr){ return 'specs_override_' + FAB.replace(/[^a-zA-Z0-9]/g,'_') + '_' + MODEL.replace(/[^a-zA-Z0-9]/g,'_') + '_' + (yr||YEAR); }
  function pcKey(year){ return 'product_codes_' + FAB.replace(/[^a-zA-Z0-9]/g,'_') + '_' + MODEL.replace(/[^a-zA-Z0-9]/g,'_') + '_' + (year||YEAR); }
  function flagKey(){ return [TYPE, FAB, MODEL, YEAR].join('|'); }
  function deletedKey(){ return 'deleted_' + FAB.replace(/[^a-zA-Z0-9]/g,'_') + '_' + MODEL.replace(/[^a-zA-Z0-9]/g,'_') + '_' + YEAR; }

  function stateLabel(s){ return s==='r'?'Obligatoire':s==='j'?'Optionnel':s==='v'?'À vérifier':'N/A'; }
  function showToast(msg, color){
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.style.background = color || 'var(--vert)';
    t.classList.add('show');
    setTimeout(function(){ t.classList.remove('show'); }, 2000);
  }

  function parseWeight(d){
    var s = d['Poids operationnel (kg / lbs)'] || '';
    var m = s.match(/(\d[\d\s]*)/);
    return m ? parseInt(m[1].replace(/\s/g,'')) : 0;
  }

  function computeDefaultsExc(d){
    // Defauts BOM + harnais : source unique = js/kit-rules.js
    var bom = window.KitRules.excDefaults(d, MODEL);
    return { bom:bom, harnais: window.KitRules.harnaisDefaultH(FAB, MODEL) };
  }

  function computeDefaultsPompe(d){
    // Defauts BOM : source unique = js/kit-rules.js
    return { bom: window.KitRules.pompeDefaults(d), harnais:'' };
  }

  // Legacy format (old machine.html) → modern format normalization
  var KIT_ID_TO_CODE = {
    'cabine':'0000','sans-cabine':'0003','hauteur':'0001','rotation':'0002',
    'cremaillere':'0304','mini':'0004','gc':'0070','swing':'0008','drain':'0009','multi':'0005',
    'pompe-coffre':'0200','pompe-sans-coffre':'0203','pompe-hauteur':'0201','pompe-rotation':'0202',
    'pompe-4sec':'0204','pompe-5sec':'0205','pompe-6sec':'0206',
    'pompe-rot-cylindre':'0207','pompe-inclinometre':'0208','pompe-reel':'0209'
  };
  var STATUS_LEGACY_TO_RJN = { 'red':'r', 'yellow':'j', 'na':'na' };

  function normalizeOverride(ov){
    if (!ov || typeof ov !== 'object') return ov;
    if (!ov.rows && !ov.customRows) return ov;
    var out = {};
    if (ov.rows){
      Object.keys(ov.rows).forEach(function(kitId){
        var code = KIT_ID_TO_CODE[kitId];
        if (code) out[code] = STATUS_LEGACY_TO_RJN[ov.rows[kitId]] || 'na';
      });
    }
    if (Array.isArray(ov.customRows)){
      out._custom = ov.customRows.map(function(c){
        return { code:c.id||c.code, pn:c.code||'', desc:c.label||'', status: STATUS_LEGACY_TO_RJN[c.status] || 'na' };
      });
    }
    if (ov.harnais) out.harnais = ov.harnais;
    return out;
  }

  // ===== API =====
  function apiGet(key){
    return portalFetchKey(key)
      .then(function(r){return r.json()})
      .then(function(data){
        if (!data.value) return null;
        try {
          var parsed = JSON.parse(data.value);
          // Only normalize kit_override_* keys (those that may have legacy format)
          if (key.indexOf('kit_override_') === 0) return normalizeOverride(parsed);
          return parsed;
        } catch(e){ return data.value; }
      })
      .catch(function(){ return null; });
  }

  // apiSave : cles auxiliaires (db_flags, db_changelog, product_codes_) -> Script Properties (legacy)
  function apiSave(key, value){
    return fetch(API_URL, {
      method:'POST', headers:{'Content-Type':'text/plain'},
      body: JSON.stringify({action:'save', key:key, value: (typeof value === 'string' ? value : JSON.stringify(value)), pin:getPin()})
    });
  }

  // ===== Saves machine -> data/machines.json (GitHub via Apps Script) =====
  // Le BOM (override complet : codes + harnais + _removed + _custom + _specs), les notes
  // et la suppression sont ecrits directement dans machines.json, plus dans Script Properties.
  function apiMachine(action, extra){
    var body = Object.assign({ action:action, type:TYPE, fab:FAB, modele:MODEL, pin:getPin() }, extra);
    return fetch(API_URL, {
      method:'POST', headers:{'Content-Type':'text/plain'},
      body: JSON.stringify(body)
    }).then(function(r){ return r.json().catch(function(){ return {}; }); })
      .then(function(d){ if (d && d.error) throw new Error(d.error); return d; });
  }
  // Ecrit le catalogue global (PN + description longue) dans machines.json (_bom_labels du type).
  // Portee GLOBALE : affecte toutes les machines de ce type. Backend: action 'updateBomLabels'.
  function saveBomLabels(code, pn, desc){
    return fetch(API_URL, {
      method:'POST', headers:{'Content-Type':'text/plain'},
      body: JSON.stringify({ action:'updateBomLabels', type:TYPE, code:code, pn:pn, desc:desc, pin:getPin() })
    }).then(function(r){ return r.json().catch(function(){ return null; }); });
  }
  function saveBomOverride(annee, payload){
    payload = payload || {};
    return apiMachine('updateMachineBom', {
      annee: annee || YEAR,
      bomOverride: payload,
      harnais: payload.harnais || ''   // '' => le backend retire entry._harnais
    });
  }
  // Ecrit le _bom de PLUSIEURS annees en UNE transaction (pour "Appliquer a toutes les annees")
  // items = [{annee, bomOverride}, ...]  -> evite les conflits d'ecritures paralleles sur overrides.json
  function saveBomOverrideBulk(items){
    return fetch(API_URL, {
      method:'POST', headers:{'Content-Type':'text/plain'},
      body: JSON.stringify({ action:'updateMachineBomBulk', type:TYPE, fab:FAB, modele:MODEL, items:items, pin:getPin() })
    }).then(function(r){ return r.json().catch(function(){ return {}; }); })
      .then(function(d){ if (d && d.error) throw new Error(d.error); return d; });
  }
  function saveNotes(notes, warning, notesEn, warningEn){
    return apiMachine('updateMachineNotes', { annee: YEAR, notes: notes || '',
                                              warning: warning || '',
                                              notes_en: notesEn || '',
                                              warning_en: warningEn || '' });
  }
  function deleteMachineEntry(){
    return apiMachine('deleteMachine', { annee: YEAR });
  }

  function logChange(nature, prev){
    var LOG_KEY = 'db_changelog';
    var userName = (user && user.name) ? user.name : 'Inconnu';
    var ts = new Date().toISOString().slice(0,19).replace('T',' ');
    var entry = { ts:ts, user:userName, type:TYPE, fab:FAB, modele:MODEL, annee:YEAR, nature:nature, prev:prev||'—' };
    apiGet('db_changelog').then(function(log){
      log = Array.isArray(log) ? log : [];
      log.unshift(entry);
      log = log.slice(0, 200);
      return apiSave(LOG_KEY, log);
    });
  }

  // ===== Diff / commit (BOM + harnais + notes) =====
  function arrSame(a, b){
    if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
    if (a.length !== b.length) return false;
    var sa = JSON.stringify(a.slice().sort());
    var sb = JSON.stringify(b.slice().sort());
    return sa === sb;
  }
  function customSame(a, b){
    if (a.length !== b.length) return false;
    return JSON.stringify(a) === JSON.stringify(b);
  }
  // {code: cle} sans les valeurs vides, cles triees -> comparaison stable
  function optClean(o){
    var out = {};
    Object.keys(o || {}).sort().forEach(function(k){ if (o[k]) out[k] = o[k]; });
    return out;
  }
  function optSame(a, b){ return JSON.stringify(optClean(a)) === JSON.stringify(optClean(b)); }
  // Menu OPTION d'une ligne du catalogue (data-optcode : ne pas confondre avec select[data-code])
  // Drain d'une excavatrice : seulement les choix du limiteur (regle dans kit-rules.js).
  function stdOptEffective(code, opt){
    return (TYPE === 'Excavatrice' && code === '0009') ? window.KitRules.drainOption(opt) : (opt || '');
  }
  function stdOptSelectHtml(code, selected){
    selected = stdOptEffective(code, selected);
    return '<select data-optcode="' + code + '" style="padding:0.25rem 0.45rem;font-size:0.82rem">' +
      optionsForType(TYPE).filter(function(o){
        return !(TYPE === 'Excavatrice' && code === '0009') || window.KitRules.DRAIN_OPTIONS.indexOf(o.key) >= 0;
      }).map(function(o){
        return '<option value="' + o.key + '"' + ((o.key === (selected||'')) ? ' selected' : '') + '>' + o.label + '</option>';
      }).join('') + '</select>';
  }
  function stdOptControls(code, selected){
    return '<div style="margin-top:6px;display:inline-flex;gap:6px;align-items:center;padding:4px 10px;background:rgba(255,255,255,0.045);border-radius:6px">' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:0.72rem;color:#9fb4c8;margin:0;font-weight:600;letter-spacing:0.02em">' + i18n.t('edit.custom_opt_label') + ' ' + stdOptSelectHtml(code, selected) + '</label></div>';
  }

  function countChanges(){
    var n = 0;
    BOM_CODES.forEach(function(c){ if (BOM_CURRENT[c] !== BOM_INITIAL[c]) n++; });
    if (HARNAIS_CURRENT !== HARNAIS_INITIAL) n++;
    if (NOTES_CURRENT !== NOTES_INITIAL) n++;
    if (WARNING_CURRENT !== WARNING_INITIAL) n++;
    if (NOTES_EN_CURRENT !== NOTES_EN_INITIAL) n++;
    if (WARNING_EN_CURRENT !== WARNING_EN_INITIAL) n++;
    if (!arrSame(REMOVED_CURRENT, REMOVED_INITIAL)) n++;
    if (!customSame(CUSTOM_CURRENT, CUSTOM_INITIAL)) n++;
    if (!optSame(OPT_CURRENT, OPT_INITIAL)) n++;
    Object.keys(SPECS_CURRENT).forEach(function(k){
      if (SPECS_CURRENT[k] !== SPECS_INITIAL[k]) n++;
    });
    // Chaque code en mode "Toutes annees" = 1 modification a propager
    Object.keys(SCOPE_ALL_CODES).forEach(function(k){
      if (SCOPE_ALL_CODES[k]) n++;
    });
    return n;
  }

  // Modal custom pour navigation INTERNE (clic sur un lien de la page)
  // Permet 'Sauvegarder puis quitter' / 'Quitter sans sauvegarder' / 'Rester'
  var __pendingNavUrl = null;
  var __bypassUnload = false;

  function showUnsavedModal(destinationUrl) {
    var modal = document.getElementById('modal-unsaved');
    if (!modal) return false;
    document.getElementById('unsaved-count').textContent = countChanges();
    __pendingNavUrl = destinationUrl;
    modal.classList.add('show');
    return true;
  }
  function hideUnsavedModal() {
    var modal = document.getElementById('modal-unsaved');
    if (modal) modal.classList.remove('show');
    __pendingNavUrl = null;
  }
  function doPendingNav() {
    var dest = __pendingNavUrl;
    __pendingNavUrl = null;
    __bypassUnload = true; // empeche le beforeunload natif
    if (dest === '__BACK__') history.back();
    else if (dest) location.href = dest;
  }

  // beforeunload natif: utilise SEULEMENT pour fermeture d'onglet/navigateur
  // (les navigateurs ne permettent pas un modal custom dans ce cas — seulement le popup natif)
  // Pour la navigation interne (liens), c'est le modal custom #modal-unsaved qui prend le relais.
  window.addEventListener('beforeunload', function(e) {
    if (__bypassUnload) return;
    // Si une navigation interne est en cours via le modal custom, ne pas afficher le natif
    if (document.getElementById('modal-unsaved') && document.getElementById('modal-unsaved').classList.contains('show')) return;
    if (countChanges() > 0) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

  // Intercepte les clics sur les liens INTERNES
  document.addEventListener('click', function(e) {
    var link = e.target.closest('a[href]');
    if (!link) return;
    var href = link.getAttribute('href');
    if (!href || href === '#' || href.startsWith('javascript:')) return;
    if (countChanges() === 0) return; // laisser passer
    e.preventDefault();
    e.stopPropagation();
    var willGoBack = link.onclick && /history\.back/.test(String(link.onclick));
    showUnsavedModal(willGoBack ? '__BACK__' : link.href);
  }, true);

  // Wire up modal buttons
  function attachUnsavedHandlers() {
    var saveBtn = document.getElementById('unsaved-save-leave');
    var leaveBtn = document.getElementById('unsaved-leave');
    var cancelBtn = document.getElementById('unsaved-cancel');
    if (saveBtn) saveBtn.onclick = function() {
      var dest = __pendingNavUrl;          // CAPTURER avant hideUnsavedModal() qui remet a null
      hideUnsavedModal();
      __bypassUnload = true;
      showSavingOverlay(i18n.t('edit.saving'));
      // Attend la VRAIE fin de la sauvegarde (promesse) avant de naviguer.
      var p;
      try { p = commitChanges(); } catch(e){ p = Promise.resolve(false); }
      Promise.resolve(p).then(function(ok){
        if (ok === false){ hideSavingOverlay(); __bypassUnload = false; return; }   // echec : on reste sur la page
        if (dest === '__BACK__') history.back();
        else if (dest) location.href = dest;
        else { hideSavingOverlay(); __bypassUnload = false; }   // securite : pas de destination -> on masque quand meme
      });
    };
    if (leaveBtn) leaveBtn.onclick = function() { doPendingNav(); };
    if (cancelBtn) cancelBtn.onclick = function() { hideUnsavedModal(); };
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachUnsavedHandlers);
  } else {
    attachUnsavedHandlers();
  }

  function buildOverridePayload(){
    var payload = {};
    BOM_CODES.forEach(function(c){
      if (BOM_CURRENT[c] != null && BOM_CURRENT[c] !== BOM_DEFAULTS[c]) payload[c] = BOM_CURRENT[c];
    });
    if (HARNAIS_CURRENT && HARNAIS_CURRENT !== HARNAIS_DEFAULT) payload.harnais = HARNAIS_CURRENT;
    if (REMOVED_CURRENT.length > 0) payload._removed = REMOVED_CURRENT.slice();
    if (CUSTOM_CURRENT.length > 0) payload._custom = CUSTOM_CURRENT.slice();
    var optP = {};
    Object.keys(optClean(OPT_CURRENT)).forEach(function(c){ if (BOM_CODES.indexOf(c) >= 0) optP[c] = OPT_CURRENT[c]; });
    if (Object.keys(optP).length > 0) payload._opt = optP;
    // Specs override (only the diffs from machines.json base)
    var specsDiff = {};
    Object.keys(SPECS_CURRENT).forEach(function(k){
      if (SPECS_CURRENT[k] !== SPECS_BASE[k]) specsDiff[k] = SPECS_CURRENT[k];
    });
    if (Object.keys(specsDiff).length > 0) payload._specs = specsDiff;
    return payload;
  }

  function previewChanges(){
    var changes = { machine: TYPE + ' > ' + FAB + ' > ' + YEAR + ' > ' + MODEL, bom_changes:{}, harnais_change:null, notes_change:null, lignes_retirees:null, lignes_ajoutees:null, specs_changes:{} };
    if (!arrSame(REMOVED_CURRENT, REMOVED_INITIAL)) changes.lignes_retirees = { from: REMOVED_INITIAL, to: REMOVED_CURRENT };
    if (!customSame(CUSTOM_CURRENT, CUSTOM_INITIAL)) changes.lignes_ajoutees = { from: CUSTOM_INITIAL, to: CUSTOM_CURRENT };
    if (!optSame(OPT_CURRENT, OPT_INITIAL)) changes.options_catalogue = { from: optClean(OPT_INITIAL), to: optClean(OPT_CURRENT) };
    Object.keys(SPECS_CURRENT).forEach(function(k){
      if (SPECS_CURRENT[k] !== SPECS_INITIAL[k]){
        changes.specs_changes[k] = { from: SPECS_INITIAL[k]||'(vide)', to: SPECS_CURRENT[k]||'(vide)' };
      }
    });
    BOM_CODES.forEach(function(c){
      if (BOM_CURRENT[c] !== BOM_INITIAL[c]){
        changes.bom_changes[c + ' ' + (BOM_NAMES[c]||'')] = { from: stateLabel(BOM_INITIAL[c]), to: stateLabel(BOM_CURRENT[c]) };
      }
    });
    if (HARNAIS_CURRENT !== HARNAIS_INITIAL){
      changes.harnais_change = { from: HARNAIS_INITIAL||'(aucun)', to: HARNAIS_CURRENT||'(aucun)' };
    }
    if (NOTES_CURRENT !== NOTES_INITIAL){
      changes.notes_change = { from: NOTES_INITIAL ? NOTES_INITIAL.slice(0,60)+(NOTES_INITIAL.length>60?'...':'') : '(vide)',
                               to:   NOTES_CURRENT ? NOTES_CURRENT.slice(0,60)+(NOTES_CURRENT.length>60?'...':'') : '(vide)' };
    }
    if (WARNING_CURRENT !== WARNING_INITIAL){
      changes.warning_change = { from: WARNING_INITIAL ? WARNING_INITIAL.slice(0,60)+(WARNING_INITIAL.length>60?'...':'') : '(vide)',
                                 to:   WARNING_CURRENT ? WARNING_CURRENT.slice(0,60)+(WARNING_CURRENT.length>60?'...':'') : '(vide)' };
    }
    if (NOTES_EN_CURRENT !== NOTES_EN_INITIAL){
      changes.notes_en_change = { from: NOTES_EN_INITIAL ? NOTES_EN_INITIAL.slice(0,60)+(NOTES_EN_INITIAL.length>60?'...':'') : '(vide)',
                                  to:   NOTES_EN_CURRENT ? NOTES_EN_CURRENT.slice(0,60)+(NOTES_EN_CURRENT.length>60?'...':'') : '(vide)' };
    }
    if (WARNING_EN_CURRENT !== WARNING_EN_INITIAL){
      changes.warning_en_change = { from: WARNING_EN_INITIAL ? WARNING_EN_INITIAL.slice(0,60)+(WARNING_EN_INITIAL.length>60?'...':'') : '(vide)',
                                    to:   WARNING_EN_CURRENT ? WARNING_EN_CURRENT.slice(0,60)+(WARNING_EN_CURRENT.length>60?'...':'') : '(vide)' };
    }
    var scopedCount = Object.keys(SCOPE_ALL_CODES).filter(function(k){ return SCOPE_ALL_CODES[k]; }).length;
    var scope = scopedCount > 0
      ? i18n.t('edit.save_info_scoped', {n: scopedCount, years: (ALL_YEARS_FOR_MODEL.length - 1)})
      : i18n.t('edit.save_info_year_only', {year: YEAR});
    document.getElementById('modal-save-info').innerHTML =
      i18n.t('edit.save_info_count', {n: countChanges()}) + scope + '.';
    document.getElementById('modal-save-content').textContent = JSON.stringify(changes, null, 2);
    // Case maitresse "appliquer toute la config a toutes les annees" (visible si plusieurs annees)
    var saveAllLabel = document.getElementById('save-allyears-label');
    var saveAllCb = document.getElementById('save-allyears');
    if (saveAllLabel && saveAllCb){
      if (ALL_YEARS_FOR_MODEL.length > 1){
        document.getElementById('save-allyears-count').textContent = (ALL_YEARS_FOR_MODEL.length - 1);
        saveAllLabel.style.display = 'flex';
      } else {
        saveAllLabel.style.display = 'none';
      }
      // Case COLLANTE : on restaure le dernier choix au lieu de toujours decocher,
      // pour la saisie en lot (Steve n'a plus a recocher a chaque sauvegarde).
      // Elle reste cochee jusqu'a ce qu'il la decoche lui-meme.
      saveAllCb.checked = STICKY_ALL_YEARS;
      saveAllCb.onchange = function(){ STICKY_ALL_YEARS = saveAllCb.checked; };
    }
    document.getElementById('modal-save').classList.add('show');
  }

  window.commitChanges = function(){
    var promises = [];
    var bomChanged = false, harnaisChanged = HARNAIS_CURRENT !== HARNAIS_INITIAL;
    var removedChanged = !arrSame(REMOVED_CURRENT, REMOVED_INITIAL);
    var customChanged = !customSame(CUSTOM_CURRENT, CUSTOM_INITIAL);
    var optChanged = !optSame(OPT_CURRENT, OPT_INITIAL);
    BOM_CODES.forEach(function(c){ if (BOM_CURRENT[c] !== BOM_INITIAL[c]) bomChanged = true; });

    var scopedCodes = Object.keys(SCOPE_ALL_CODES).filter(function(k){ return SCOPE_ALL_CODES[k]; });
    // Case maitresse "appliquer toute la config a toutes les annees" (modale de sauvegarde)
    var saveAllCb = document.getElementById('save-allyears');
    var masterAllYears = !!(saveAllCb && saveAllCb.checked) && ALL_YEARS_FOR_MODEL.length > 1;

    // Les ecritures BOM (annee courante + annees "Toutes annees") sont collectees ici
    // puis envoyees en UNE seule requete (bulk) pour eviter les conflits sur overrides.json.
    var bomItems = [];

    // 1) Current year: save full override (all changes apply to this year)
    //    Aussi sauvegarder si seul SCOPE est actif (assure que l'override de cette annee est aussi a jour)
    if (bomChanged || harnaisChanged || removedChanged || customChanged || optChanged || scopedCodes.length > 0 || masterAllYears){
      bomItems.push({ annee: YEAR, bomOverride: buildOverridePayload() });
    }

    // 2a) Case maitresse: copie IDENTIQUE de la config courante a TOUTES les autres annees
    if (masterAllYears){
      var fullPayload = buildOverridePayload();
      ALL_YEARS_FOR_MODEL.filter(function(y){ return y !== YEAR; }).forEach(function(yr){
        var clone = JSON.parse(JSON.stringify(fullPayload));
        OTHER_OVERRIDES[yr] = clone;
        bomItems.push({ annee: yr, bomOverride: clone });
      });
      logChange('Config complete appliquee a toutes les annees (' + (ALL_YEARS_FOR_MODEL.length - 1) + ' autres)', 'Toutes annees');
    }
    // 2b) Sinon, mode granulaire: pour chaque code coche "Toutes annees", propager sa valeur actuelle
    else if (scopedCodes.length > 0 && ALL_YEARS_FOR_MODEL.length > 1){
      ALL_YEARS_FOR_MODEL.filter(function(y){ return y !== YEAR; }).forEach(function(yr){
        // Deep clone to avoid mutating cached OTHER_OVERRIDES
        var ov = JSON.parse(JSON.stringify(OTHER_OVERRIDES[yr] || {}));
        scopedCodes.forEach(function(code){
          // Cas special: harnais
          if (code === '__harnais__'){
            if (HARNAIS_CURRENT && HARNAIS_CURRENT !== HARNAIS_DEFAULT) ov.harnais = HARNAIS_CURRENT;
            else delete ov.harnais;
            return;
          }
          // Standard BOM code: propager la valeur actuelle (BOM_CURRENT[code])
          if (BOM_CODES.indexOf(code) >= 0){
            if (BOM_CURRENT[code] === BOM_DEFAULTS[code]) delete ov[code];
            else ov[code] = BOM_CURRENT[code];
            // Option rattachee a la ligne : suit la meme portee
            ov._opt = ov._opt || {};
            if (OPT_CURRENT[code]) ov._opt[code] = OPT_CURRENT[code];
            else delete ov._opt[code];
            if (!Object.keys(ov._opt).length) delete ov._opt;
          }
          // Removed standard code
          var wasRemoved = REMOVED_INITIAL.indexOf(code) >= 0;
          var isRemoved = REMOVED_CURRENT.indexOf(code) >= 0;
          if (wasRemoved !== isRemoved){
            ov._removed = ov._removed || [];
            if (isRemoved && ov._removed.indexOf(code) < 0) ov._removed.push(code);
            else if (!isRemoved) ov._removed = ov._removed.filter(function(c){ return c !== code; });
            if (ov._removed.length === 0) delete ov._removed;
          }
          // Custom row (add/update/remove by code)
          var customNow = CUSTOM_CURRENT.find(function(r){ return r.code === code; });
          var customBefore = CUSTOM_INITIAL.find(function(r){ return r.code === code; });
          if (customNow && JSON.stringify(customNow) !== JSON.stringify(customBefore)){
            ov._custom = ov._custom || [];
            var idx = ov._custom.findIndex(function(r){ return r.code === code; });
            if (idx >= 0) ov._custom[idx] = Object.assign({}, customNow);
            else ov._custom.push(Object.assign({}, customNow));
          }
          if (!customNow && customBefore){
            ov._custom = (ov._custom || []).filter(function(r){ return r.code !== code; });
            if (ov._custom.length === 0) delete ov._custom;
          }
        });
        OTHER_OVERRIDES[yr] = ov;
        bomItems.push({ annee: yr, bomOverride: ov });
      });
    }

    // 3) Logging
    var scopeSuffix = scopedCodes.length > 0 ? ' [+' + (ALL_YEARS_FOR_MODEL.length - 1) + ' autres annees pour ' + scopedCodes.length + ' code(s)]' : '';
    BOM_CODES.forEach(function(c){
      if (BOM_CURRENT[c] !== BOM_INITIAL[c]){
        var sfx = SCOPE_ALL_CODES[c] ? scopeSuffix : '';
        logChange('BOM ' + c + ' → ' + stateLabel(BOM_CURRENT[c]) + sfx, stateLabel(BOM_INITIAL[c]));
      }
    });
    if (optChanged){
      BOM_CODES.forEach(function(c){
        if ((OPT_CURRENT[c]||'') !== (OPT_INITIAL[c]||'')){
          logChange('Option ligne ' + c + ' → ' + optLabel(OPT_CURRENT[c]||''), optLabel(OPT_INITIAL[c]||''));
        }
      });
    }
    if (harnaisChanged) logChange('Harnais → ' + (HARNAIS_CURRENT||'(aucun)'), HARNAIS_INITIAL||'(aucun)');
    if (removedChanged){
      var added = REMOVED_CURRENT.filter(function(c){return REMOVED_INITIAL.indexOf(c)<0;});
      var restored = REMOVED_INITIAL.filter(function(c){return REMOVED_CURRENT.indexOf(c)<0;});
      if (added.length) logChange('Lignes retirees : ' + added.join(', '), '—');
      if (restored.length) logChange('Lignes restaurees : ' + restored.join(', '), '—');
    }
    if (customChanged){
      // Log par PIECE : description claire + colonne "Avant" = ancienne valeur ("Ajout" si nouvelle piece)
      var ckey = function(r){ return r.code || r.pn || r.desc; };
      var clabel = function(r){ return (r.desc || r.code || r.pn || 'Piece') + (r.pn ? ' (' + r.pn + ')' : ''); };
      var initByKey = {}; CUSTOM_INITIAL.forEach(function(r){ initByKey[ckey(r)] = r; });
      var curByKey = {};  CUSTOM_CURRENT.forEach(function(r){ curByKey[ckey(r)] = r; });
      CUSTOM_CURRENT.forEach(function(r){
        var before = initByKey[ckey(r)];
        if (!before){
          logChange('Piece ajoutee : ' + clabel(r) + ' [' + stateLabel(r.status) + ']', 'Ajout');
        } else if (before.status !== r.status){
          logChange('Piece ' + clabel(r) + ' → ' + stateLabel(r.status), stateLabel(before.status));
        }
      });
      CUSTOM_INITIAL.forEach(function(r){
        if (!curByKey[ckey(r)]) logChange('Piece retiree : ' + clabel(r), stateLabel(r.status));
      });
    }

    // 4) Notes + Avertissement (current year only — pas de scope par ligne)
    //    Sauves ensemble via updateMachineNotes (qui ecrit _notes et _warning).
    if (NOTES_CURRENT !== NOTES_INITIAL || WARNING_CURRENT !== WARNING_INITIAL ||
        NOTES_EN_CURRENT !== NOTES_EN_INITIAL || WARNING_EN_CURRENT !== WARNING_EN_INITIAL){
      promises.push(saveNotes(NOTES_CURRENT, WARNING_CURRENT,
                              NOTES_EN_CURRENT, WARNING_EN_CURRENT).then(function(){
        if (NOTES_CURRENT !== NOTES_INITIAL) logChange('Note modifiee', NOTES_INITIAL ? NOTES_INITIAL.slice(0,60) : '(vide)');
        if (WARNING_CURRENT !== WARNING_INITIAL) logChange('Avertissement modifie', WARNING_INITIAL ? WARNING_INITIAL.slice(0,60) : '(vide)');
        if (NOTES_EN_CURRENT !== NOTES_EN_INITIAL) logChange('Note anglaise modifiee', NOTES_EN_INITIAL ? NOTES_EN_INITIAL.slice(0,60) : '(vide)');
        if (WARNING_EN_CURRENT !== WARNING_EN_INITIAL) logChange('Avertissement anglais modifie', WARNING_EN_INITIAL ? WARNING_EN_INITIAL.slice(0,60) : '(vide)');
      }));
    }

    // 5) Specs override — stocke maintenant dans kit_override_*._specs (deja inclus dans buildOverridePayload)
    var specsChanged = false;
    Object.keys(SPECS_CURRENT).forEach(function(k){
      if (SPECS_CURRENT[k] !== SPECS_INITIAL[k]){
        specsChanged = true;
        logChange('Spec "' + k + '" → ' + SPECS_CURRENT[k], SPECS_INITIAL[k] || '(vide)');
      }
    });
    if (specsChanged && !bomItems.some(function(it){ return it.annee === YEAR; })){
      // Si seulement les specs ont change, il faut quand meme sauvegarder le _bom (qui contient les specs)
      bomItems.push({ annee: YEAR, bomOverride: buildOverridePayload() });
    }

    // Dispatch des ecritures BOM : 1 seule requete (bulk si plusieurs annees -> atomique, pas de conflit)
    if (bomItems.length === 1){
      promises.push(saveBomOverride(bomItems[0].annee, bomItems[0].bomOverride));
    } else if (bomItems.length > 1){
      promises.push(saveBomOverrideBulk(bomItems));
    }
    if (!promises.length){ document.getElementById('modal-save').classList.remove('show'); return Promise.resolve(true); }

    setSavingState(true);
    return Promise.all(promises).then(function(){
      BOM_CODES.forEach(function(c){ BOM_INITIAL[c] = BOM_CURRENT[c]; });
      HARNAIS_INITIAL = HARNAIS_CURRENT;
      NOTES_INITIAL = NOTES_CURRENT;
      WARNING_INITIAL = WARNING_CURRENT;
      NOTES_EN_INITIAL = NOTES_EN_CURRENT;
      WARNING_EN_INITIAL = WARNING_EN_CURRENT;
      REMOVED_INITIAL = REMOVED_CURRENT.slice();
      CUSTOM_INITIAL = CUSTOM_CURRENT.map(function(r){ return Object.assign({}, r); });
      OPT_INITIAL = optClean(OPT_CURRENT);
      Object.keys(SPECS_CURRENT).forEach(function(k){ SPECS_INITIAL[k] = SPECS_CURRENT[k]; });
      SCOPE_ALL_CODES = {};
      setSavingState(false);
      document.getElementById('modal-save').classList.remove('show');
      showToast(i18n.t('edit.save_complete'));
      render();
      return true;
    }).catch(function(err){ setSavingState(false); var m=String((err&&err.message)||err||''); var auth=/pin|invalid|session|unauthor/i.test(m); if (auth){ promptReloginThenRetry(commitChanges); return false; } showToast(i18n.t('edit.save_error'), 'var(--rouge)'); return false; });
  };

  function ensureSpinStyle(){
    if (document.getElementById('etrak-spin-style')) return;
    var st = document.createElement('style');
    st.id = 'etrak-spin-style';
    st.textContent = '@keyframes etrak-spin{to{transform:rotate(360deg)}} .etrak-spin{display:inline-block;animation:etrak-spin 1.1s linear infinite}';
    document.head.appendChild(st);
  }

  // Overlay plein ecran avec sablier qui tourne (utilise par "Enregistrer et quitter")
  function showSavingOverlay(msg){
    ensureSpinStyle();
    var ov = document.getElementById('saving-overlay');
    if (!ov){
      ov = document.createElement('div');
      ov.id = 'saving-overlay';
      ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center';
      ov.innerHTML = '<div style="background:#fff;border-radius:12px;padding:1.6rem 2rem;box-shadow:0 8px 32px rgba(0,0,0,0.35);text-align:center;min-width:240px">' +
        '<div style="font-size:2.6rem;line-height:1"><span class="etrak-spin">⏳</span></div>' +
        '<div id="saving-overlay-msg" style="margin-top:0.7rem;color:#334;font-size:0.95rem;font-weight:600"></div></div>';
      document.body.appendChild(ov);
    }
    document.getElementById('saving-overlay-msg').textContent = msg || i18n.t('edit.saving');
    ov.style.display = 'flex';
  }
  function hideSavingOverlay(){
    var ov = document.getElementById('saving-overlay');
    if (ov) ov.style.display = 'none';
  }

  // Indicateur visuel pendant l'ecriture (~6 s vers overrides.json) — sablier qui tourne
  function setSavingState(on){
    ensureSpinStyle();
    var spin = '<span class="etrak-spin">⏳</span>';
    var btn = document.getElementById('save-confirm-btn');
    var cancel = document.getElementById('save-cancel-btn');
    var info = document.getElementById('modal-save-info');
    if (btn){
      btn.disabled = on;
      btn.style.opacity = on ? '0.7' : '';
      btn.style.cursor = on ? 'wait' : '';
      btn.innerHTML = on ? (spin + ' ' + i18n.t('edit.saving')) : i18n.t('edit.confirm_save');
    }
    if (cancel) cancel.disabled = on;
    if (on && info) info.innerHTML += '<div id="save-spinner-note" style="margin-top:0.6rem;color:#888;font-size:0.85rem">' + spin + ' ' + i18n.t('edit.saving_note') + '</div>';
    else { var sn = document.getElementById('save-spinner-note'); if (sn) sn.remove(); }
  }

  function resetAll(){
    BOM_CODES.forEach(function(c){ BOM_CURRENT[c] = BOM_INITIAL[c]; });
    HARNAIS_CURRENT = HARNAIS_INITIAL;
    NOTES_CURRENT = NOTES_INITIAL;
    WARNING_CURRENT = WARNING_INITIAL;
    NOTES_EN_CURRENT = NOTES_EN_INITIAL;
    WARNING_EN_CURRENT = WARNING_EN_INITIAL;
    REMOVED_CURRENT = REMOVED_INITIAL.slice();
    CUSTOM_CURRENT = CUSTOM_INITIAL.map(function(r){ return Object.assign({}, r); });
    OPT_CURRENT = optClean(OPT_INITIAL);
    Object.keys(SPECS_INITIAL).forEach(function(k){ SPECS_CURRENT[k] = SPECS_INITIAL[k]; });
    SCOPE_ALL_CODES = {};
    ADDING_LINE = false;
    render();
  }

  // ===== Flag =====
  // Previent le demandeur de la machine par courriel — meme methode que la soumission :
  // un mailto: qui s'ouvre dans le client (Outlook) de l'admin, donc envoye depuis son
  // compte (et non depuis le Gmail du backend, bloque par le M365 de gryb.ca).
  window.notifyRequester = function(){
    if (!REQUESTER || !REQUESTER.requesterEmail){ showToast(i18n.t('edit.notify_none'), '#E07B00'); return; }
    var link = 'https://etraksolutions.github.io/portal-machine-V2/machine.html';
    var c = courrielMachineAjoutee({ fab: FAB, model: MODEL, year: YEAR, link: link }, TYPE);
    var mailto = 'mailto:' + encodeURIComponent(REQUESTER.requesterEmail) +
      '?subject=' + encodeURIComponent(c.sujet) + '&body=' + encodeURIComponent(c.corps);
    window.location.href = mailto;
  };

  window.openFlagModal = function(){
    var isActive = FLAG && FLAG.active;
    document.getElementById('flag-modal-title').textContent = isActive ? i18n.t('edit.flag_active_title') : i18n.t('edit.flag_report_title');
    document.getElementById('flag-modal-meta').innerHTML = isActive
      ? i18n.t('edit.flag_posted_by', {by: '<strong>' + (FLAG.flaggedBy||'?') + '</strong>', at: (FLAG.flaggedAt||'?')})
      : '';
    document.getElementById('flag-note').value = (isActive && FLAG.note) ? FLAG.note : '';
    document.getElementById('flag-set-btn').style.display = isActive ? 'none' : '';
    document.getElementById('flag-set-btn').textContent = i18n.t('edit.flag_set_btn');
    document.getElementById('flag-resolve-btn').style.display = (isActive && canFlag) ? '' : 'none';
    document.getElementById('modal-flag').classList.add('show');
  };

  function setFlag(){
    var note = document.getElementById('flag-note').value.trim();
    var userName = (user && user.name) ? user.name : 'Inconnu';
    var ts = new Date().toISOString().slice(0,19).replace('T',' ');
    return apiGet('db_flags').then(function(cache){
      cache = cache || {};
      cache[flagKey()] = { flaggedBy:userName, flaggedAt:ts, note:note, active:true };
      return apiSave('db_flags', cache);
    }).then(function(){
      FLAG = { flaggedBy:userName, flaggedAt:ts, note:note, active:true };
      logChange('Drapeau pose', note || '—');
      document.getElementById('modal-flag').classList.remove('show');
      showToast(i18n.t('edit.flag_set_toast'));
      render();
    });
  }

  function resolveFlag(){
    var userName = (user && user.name) ? user.name : 'Inconnu';
    var ts = new Date().toISOString().slice(0,19).replace('T',' ');
    return apiGet('db_flags').then(function(cache){
      cache = cache || {};
      var fk = flagKey();
      if (cache[fk]){
        cache[fk].active = false;
        cache[fk].resolvedBy = userName;
        cache[fk].resolvedAt = ts;
      }
      return apiSave('db_flags', cache);
    }).then(function(){
      if (FLAG){ FLAG.active = false; FLAG.resolvedBy = userName; FLAG.resolvedAt = ts; }
      logChange('Drapeau resolu', '—');
      document.getElementById('modal-flag').classList.remove('show');
      showToast(i18n.t('edit.flag_resolved_toast'));
      render();
    });
  }

  // ===== Codes produit =====
  var pcEditIdx = -1;
  function pcEscAttr(s){ return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'); }
  function renderProductCodes(){
    var container = document.getElementById('pc-list');
    if (!container) return;
    if (!PRODUCT_CODES.length){
      pcEditIdx = -1;
      container.innerHTML = '<div class="pc-empty">' + i18n.t('edit.pc_empty') + '</div>';
      return;
    }
    container.innerHTML = PRODUCT_CODES.map(function(c, i){
      if (canEdit && i === pcEditIdx){
        return '<div class="pc-item pc-editing">' +
          '<div class="pc-edit-fields">' +
            '<input class="pc-edit-code" value="' + pcEscAttr(c.code||'') + '" placeholder="' + i18n.t('edit.ph_code') + '">' +
            '<input class="pc-edit-desc" value="' + pcEscAttr(c.desc||'') + '" placeholder="' + i18n.t('edit.ph_description') + '">' +
            '<input class="pc-edit-qty" type="number" min="1" value="' + (c.qty||1) + '">' +
          '</div>' +
          '<button class="pc-save" data-i="' + i + '" title="' + i18n.t('edit.t_save') + '">&#10003;</button>' +
          '<button class="pc-cancel" title="' + i18n.t('edit.t_cancel') + '">&times;</button>' +
        '</div>';
      }
      return '<div class="pc-item">' +
        '<div class="pc-info">' +
          '<span class="pc-code">' + (c.code||'') + '</span>' +
          '<span class="pc-desc">' + (c.desc||'') + '</span>' +
          '<span class="pc-qty">x' + (c.qty||1) + '</span>' +
        '</div>' +
        (canEdit ? '<button class="pc-edit" data-i="' + i + '" title="' + i18n.t('edit.t_edit') + '">&#9998;</button>' : '') +
        (canEdit ? '<button class="pc-del" data-i="' + i + '" title="' + i18n.t('edit.t_delete') + '">&times;</button>' : '') +
      '</div>';
    }).join('');
    container.querySelectorAll('.pc-del').forEach(function(btn){
      btn.addEventListener('click', function(){
        var i = parseInt(btn.dataset.i);
        var removed = PRODUCT_CODES[i];
        PRODUCT_CODES.splice(i, 1);
        if (pcEditIdx === i) pcEditIdx = -1;
        saveProductCodes('Code produit supprime', (removed.code + ' ' + (removed.desc||'')).trim());
        renderProductCodes();
      });
    });
    container.querySelectorAll('.pc-edit').forEach(function(btn){
      btn.addEventListener('click', function(){
        pcEditIdx = parseInt(btn.dataset.i);
        renderProductCodes();
        var inp = container.querySelector('.pc-edit-code');
        if (inp) inp.focus();
      });
    });
    container.querySelectorAll('.pc-cancel').forEach(function(btn){
      btn.addEventListener('click', function(){
        pcEditIdx = -1;
        renderProductCodes();
      });
    });
    container.querySelectorAll('.pc-save').forEach(function(btn){
      btn.addEventListener('click', function(){
        var i = parseInt(btn.dataset.i);
        var item = btn.closest('.pc-editing');
        var code = (item.querySelector('.pc-edit-code').value || '').trim();
        var desc = (item.querySelector('.pc-edit-desc').value || '').trim();
        var qty = parseInt(item.querySelector('.pc-edit-qty').value) || 1;
        if (!code){ item.querySelector('.pc-edit-code').focus(); return; }
        PRODUCT_CODES[i] = { code:code, desc:desc, qty:qty };
        pcEditIdx = -1;
        saveProductCodes('Code produit modifie', (code + ' ' + desc).trim());
        renderProductCodes();
      });
    });
  }

  function saveProductCodes(nature, prev){
    var applyAll = document.getElementById('pc-allyears');
    var doAll = applyAll && applyAll.checked;
    var ops = [];
    if (doAll && ALL_YEARS_FOR_MODEL.length > 1){
      ALL_YEARS_FOR_MODEL.forEach(function(y){
        ops.push(apiSave(pcKey(y), PRODUCT_CODES));
      });
    } else {
      ops.push(apiSave(pcKey(), PRODUCT_CODES));
    }
    return Promise.all(ops).then(function(){
      logChange(nature || 'Codes produit modifies', prev);
      showToast(i18n.t('edit.codes_saved'));
    }).catch(function(){ showToast(i18n.t('common.error'), 'var(--rouge)'); });
  }

  // ===== Delete =====
  window.openDeleteModal = function(){
    document.getElementById('del-modele-name').textContent = FAB + ' ' + MODEL;
    document.getElementById('del-annee-name').textContent = YEAR;
    document.getElementById('modal-delete').classList.add('show');
  };

  // Suppression : ecriture de machines.json en ligne, plusieurs secondes. Bouton bloque + sablier
  // pendant l'ecriture pour eviter les clics multiples (Steve, 2026-12-21).
  var suppressionEnCours = false;
  function setDeletingState(on){
    ensureSpinStyle();
    var spin = '<span class="etrak-spin">⏳</span>';
    var btn = document.getElementById('del-confirm-btn');
    var cancel = document.querySelector('#modal-delete button.secondary');
    var info = document.querySelector('#modal-delete .info');
    if (btn){
      btn.disabled = on;
      btn.style.opacity = on ? '0.7' : '';
      btn.style.cursor = on ? 'wait' : '';
      btn.innerHTML = on ? (spin + ' ' + i18n.t('edit.deleting')) : i18n.t('edit.delete_permanent');
    }
    if (cancel){ cancel.disabled = on; cancel.style.cursor = on ? 'not-allowed' : ''; }
    var note = document.getElementById('del-spinner-note');
    if (on && info && !note) info.insertAdjacentHTML('beforeend', '<div id="del-spinner-note" style="margin-top:0.6rem;color:#888;font-size:0.85rem">' + spin + ' ' + i18n.t('edit.deleting_note') + '</div>');
    else if (!on && note) note.remove();
  }
  function doDelete(){
    if (suppressionEnCours) return;
    suppressionEnCours = true;
    setDeletingState(true);
    return deleteMachineEntry().then(function(){
      logChange('Modele supprime', '—');
      showToast(i18n.t('db.deleted', {fab: FAB, modele: MODEL, annee: YEAR}));
      setTimeout(function(){ location.href = 'database.html'; }, 800);   // bouton reste bloque jusqu'au retour
    }).catch(function(){
      suppressionEnCours = false;
      setDeletingState(false);
      showToast(i18n.t('common.error'), 'var(--rouge)');
    });
  }

  // ===== Render =====
  function render(){
    var hasBom = BOM_CODES.length > 0;
    var hasHarnais = TYPE === 'Excavatrice';
    var dirtyCount = countChanges();
    var isFlagged = FLAG && FLAG.active;

    var bomRows = '';
    if (hasBom){
      // Harnais — premiere ligne, meme format que les autres BOM
      if (hasHarnais){
        var hCur = HARNAIS_CURRENT || '';
        var hInit = HARNAIS_INITIAL || '';
        var hChanged = hCur !== hInit;
        var hPN = hCur ? 'Z03B-' + hCur.replace(/^H/, '') : 'Z03B-—';
        var hLabelObj = HARNAIS_OPTIONS.find(function(o){return o.v===hCur;}) || {l:'(aucun)'};
        var hOpts = HARNAIS_OPTIONS.map(function(o){
          var oLabel = (o.v==='') ? i18n.t('edit.harnais_none') : (o.v==='H0043' ? '0043 — ' + i18n.t('edit.harnais_generic') : o.l);
          return '<option value="' + o.v + '"' + (o.v===hCur?' selected':'') + '>' + oLabel + '</option>';
        }).join('');
        bomRows += '<tr class="harnais-bom-row ' + (hChanged?'row-changed':'') + '">' +
          '<td class="pn">' + hPN + '</td>' +
          '<td>' + i18n.t('edit.harnais_label') + '</td>' +
          '<td>' +
            '<select id="harnais-sel" class="harnais-bom-select"' + (canEdit?'':' disabled') + '>' + hOpts + '</select>' +
          '</td>' +
          (canEdit && ALL_YEARS_FOR_MODEL.length > 1 ? '<td style="text-align:center"><label class="scope-cell" title="' + i18n.t('edit.t_apply_years', {n: (ALL_YEARS_FOR_MODEL.length-1)}) + '"><input type="checkbox" data-scope="__harnais__"' + (SCOPE_ALL_CODES['__harnais__']?' checked':'') + '><span></span></label></td>' : '') +
          '<td></td>' +  // pas de bouton supprimer pour harnais
        '</tr>';
      }

      // Standard catalog codes (not in REMOVED_CURRENT)
      BOM_CODES.forEach(function(code){
        if (REMOVED_CURRENT.indexOf(code) >= 0) return;
        var current = BOM_CURRENT[code] || 'na';
        var initial = BOM_INITIAL[code] || 'na';
        var optCur = OPT_CURRENT[code] || '';
        var changed = current !== initial || optCur !== (OPT_INITIAL[code] || '');
        var desc = BOM_NAMES[code] || i18n.t('edit.no_name');
        var pn = BOM_PN[code] || '';

        var stEditing = (canEdit && EDITING && EDITING.kind === 'std' && EDITING.key === code);
        // #13 : le drain (0009) en Excavatrice ne peut pas etre "Optionnel" (jaune) -> option masquee.
        var allowJ = !(TYPE === 'Excavatrice' && code === '0009');
        var stStatusSel = '<select class="status-' + current + '" data-code="' + code + '"' + (canEdit?'':' disabled') + '>' +
              '<option value="r"' + (current==='r'?' selected':'') + '>' + i18n.t('edit.status_r') + '</option>' +
              (allowJ ? '<option value="j"' + (current==='j'?' selected':'') + '>' + i18n.t('edit.status_j') + '</option>' : '') +
              '<option value="v"' + (current==='v'?' selected':'') + '>' + i18n.t('edit.status_v') + '</option>' +
              '<option value="na"' + (current==='na'?' selected':'') + '>' + i18n.t('edit.status_na') + '</option>' +
            '</select>';
        var stScopeCell = (canEdit && ALL_YEARS_FOR_MODEL.length > 1 ? '<td style="text-align:center"><label class="scope-cell" title="' + i18n.t('edit.t_apply_years', {n: (ALL_YEARS_FOR_MODEL.length-1)}) + '"><input type="checkbox" data-scope="' + code + '"' + (SCOPE_ALL_CODES[code]?' checked':'') + '><span></span></label></td>' : '');
        if (stEditing){
          bomRows += '<tr class="row-changed">' +
            '<td><input type="text" class="row-edit-pn" value="' + pcEscAttr(pn) + '" placeholder="' + i18n.t('edit.ph_part_number') + '" style="width:100%;padding:0.3rem 0.5rem;font-size:0.85rem"></td>' +
            '<td><input type="text" class="row-edit-desc" value="' + pcEscAttr(desc) + '" placeholder="' + i18n.t('edit.ph_description') + '" style="width:100%;padding:0.3rem 0.5rem;font-size:0.85rem">' + stdOptControls(code, optCur) + '</td>' +
            '<td>' + stStatusSel + '</td>' +
            stScopeCell +
            '<td style="text-align:center;white-space:nowrap"><button class="row-save" data-code="' + code + '" data-kind="std" title="' + i18n.t('edit.t_save_all_machines') + '" style="padding:0.3rem 0.5rem">✓</button> <button class="row-cancel" title="' + i18n.t('edit.t_cancel') + '" style="padding:0.3rem 0.5rem">✗</button></td>' +
          '</tr>';
        } else {
          bomRows += '<tr class="' + (changed?'row-changed':'') + '">' +
            '<td class="pn">' + (pn || '—') + '</td>' +
            '<td>' + desc + (canEdit ? '<div>' + stdOptControls(code, optCur) + '</div>' : customBadges({opt: stdOptEffective(code, optCur)})) + '</td>' +
            '<td>' + stStatusSel + '</td>' +
            stScopeCell +
            (canEdit ? '<td style="text-align:center;white-space:nowrap"><button class="row-edit" data-code="' + code + '" data-kind="std" title="' + i18n.t('edit.t_edit_pn') + '">✏️</button> <button class="row-del" data-code="' + code + '" data-kind="std" title="' + i18n.t('edit.t_remove_line') + '">🗑</button></td>' : '<td></td>') +
          '</tr>';
        }
      });

      // Custom rows
      CUSTOM_CURRENT.forEach(function(row, idx){
        var status = row.status || 'na';
        var cuEditing = (canEdit && EDITING && EDITING.kind === 'custom' && EDITING.key === idx);
        var cuStatusSel = '<select class="status-' + status + '" data-custom="' + idx + '"' + (canEdit?'':' disabled') + '>' +
              '<option value="r"' + (status==='r'?' selected':'') + '>' + i18n.t('edit.status_r') + '</option>' +
              '<option value="j"' + (status==='j'?' selected':'') + '>' + i18n.t('edit.status_j') + '</option>' +
              '<option value="v"' + (status==='v'?' selected':'') + '>' + i18n.t('edit.status_v') + '</option>' +
              '<option value="na"' + (status==='na'?' selected':'') + '>' + i18n.t('edit.status_na') + '</option>' +
            '</select>';
        var cuScopeCell = (canEdit && ALL_YEARS_FOR_MODEL.length > 1 ? '<td style="text-align:center"><label class="scope-cell" title="' + i18n.t('edit.t_apply_years', {n: (ALL_YEARS_FOR_MODEL.length-1)}) + '"><input type="checkbox" data-scope="' + (row.code||'') + '"' + (SCOPE_ALL_CODES[row.code]?' checked':'') + '><span></span></label></td>' : '');
        if (cuEditing){
          bomRows += '<tr class="custom-row row-changed">' +
            '<td><input type="text" class="row-edit-pn" value="' + pcEscAttr(row.pn||'') + '" placeholder="' + i18n.t('edit.ph_part_number') + '" style="width:100%;padding:0.3rem 0.5rem;font-size:0.85rem"></td>' +
            '<td><input type="text" class="row-edit-desc" value="' + pcEscAttr(row.desc||'') + '" placeholder="' + i18n.t('edit.ph_description') + '" style="width:100%;padding:0.3rem 0.5rem;font-size:0.85rem">' +
              '<input type="text" class="row-edit-desc-en" value="' + pcEscAttr(row.desc_en||'') + '" placeholder="' + i18n.t('edit.ph_description_en') + '" style="width:100%;margin-top:0.25rem;padding:0.3rem 0.5rem;font-size:0.85rem">' +
              customExtraControls('edit-opt', row.opt||'', 'edit-qty', row.qty||1) + '</td>' +
            '<td>' + cuStatusSel + '</td>' +
            cuScopeCell +
            '<td style="text-align:center;white-space:nowrap"><button class="row-save" data-custom="' + idx + '" data-kind="custom" title="' + i18n.t('edit.t_apply') + '" style="padding:0.3rem 0.5rem">✓</button> <button class="row-cancel" title="' + i18n.t('edit.t_cancel') + '" style="padding:0.3rem 0.5rem">✗</button></td>' +
          '</tr>';
        } else {
          bomRows += '<tr class="custom-row">' +
            '<td class="pn">' + (row.pn || '—') + '</td>' +
            '<td><span style="color:var(--vert);margin-right:0.3rem">+</span>' + (row.desc||'') + customBadges(row) + '</td>' +
            '<td>' + cuStatusSel + '</td>' +
            cuScopeCell +
            (canEdit ? '<td style="text-align:center;white-space:nowrap"><button class="row-edit" data-custom="' + idx + '" data-kind="custom" title="' + i18n.t('edit.t_edit_line') + '">✏️</button> <button class="row-del" data-custom="' + idx + '" data-kind="custom" title="' + i18n.t('edit.t_delete_custom') + '">🗑</button></td>' : '<td></td>') +
          '</tr>';
        }
      });

      // Add line form (inline) — Code (sera affiche en Part Number) + Description
      if (canEdit && ADDING_LINE){
        bomRows += '<tr class="add-row">' +
          '<td>' +
            '<input type="text" id="add-code" placeholder="' + i18n.t('edit.ph_code') + '" style="width:100%;padding:0.3rem 0.5rem;font-size:0.85rem">' +
          '</td>' +
          '<td>' +
            '<input type="text" id="add-desc" placeholder="' + i18n.t('edit.ph_description') + '" style="width:100%;padding:0.3rem 0.5rem;font-size:0.85rem">' +
            '<input type="text" id="add-desc-en" placeholder="' + i18n.t('edit.ph_description_en') + '" style="width:100%;margin-top:0.25rem;padding:0.3rem 0.5rem;font-size:0.85rem">' +
            customExtraControls('add-opt', '', 'add-qty', 1) +
          '</td>' +
          '<td>' +
            '<select id="add-status" style="padding:0.3rem 0.5rem;font-size:0.85rem;width:100%">' +
              '<option value="r">' + i18n.t('edit.status_r') + '</option>' +
              '<option value="j" selected>' + i18n.t('edit.status_j') + '</option>' +
              '<option value="na">' + i18n.t('edit.status_na') + '</option>' +
            '</select>' +
          '</td>' +
          '<td style="text-align:center;white-space:nowrap">' +
            '<button id="add-confirm" class="small" style="padding:0.3rem 0.55rem">✓</button> ' +
            '<button id="add-cancel" class="secondary small" style="padding:0.3rem 0.55rem">✗</button>' +
          '</td>' +
        '</tr>';
      }
    }

    // (Le harnais est maintenant integre comme premiere ligne du tableau BOM — voir plus haut)

    var specRows = '';
    var specKeys = Object.keys(MACHINE).filter(function(k){ return !k.startsWith('_') && k !== 'Flag' && k !== 'Image'; });
    specKeys.forEach(function(k){
      var v = SPECS_CURRENT[k] != null ? SPECS_CURRENT[k] : '';
      var changed = SPECS_CURRENT[k] !== SPECS_INITIAL[k];
      var safeId = 'spec-' + k.replace(/[^a-zA-Z0-9]/g,'_');
      specRows += '<div class="spec-edit' + (changed?' changed':'') + '">' +
        '<label for="' + safeId + '">' + k + '</label>' +
        '<input id="' + safeId + '" type="text" data-spec-key="' + k.replace(/"/g,'&quot;') + '" value="' + (v||'').replace(/"/g,'&quot;') + '"' + (canEdit?'':' disabled') + '>' +
      '</div>';
    });

    var actions = '';
    if (canFlag){
      actions += '<button class="warn ' + (isFlagged?'active':'') + ' small" onclick="openFlagModal()">' + (isFlagged ? i18n.t('edit.flag_btn_active') : i18n.t('edit.flag_btn')) + '</button>';
    }
    if (canDelete){
      actions += '<button class="danger small" onclick="openDeleteModal()">' + i18n.t('edit.delete_btn') + '</button>';
    }
    if (canEdit && REQUESTER && REQUESTER.requesterEmail){
      actions += '<button class="secondary small" onclick="notifyRequester()" title="' + i18n.t('edit.notify_requester_title') + '">' + i18n.t('edit.notify_requester_btn') + '</button>';
    }

    // Type icon
    var typeIcons = {
      'Excavatrice':'⛏️','Pompe a Beton':'🏗️','Camion Girafe (Boom Truck)':'🚛',
      'Telehandler':'🦒','Camion Vacuum':'💨','Retrocaveuse':'🔧',
      'Foreuse':'⚙️','Grue Mobile':'🏗️','Loader':'🚜','Nacelle':'🛗',
      'Tracteur':'🚜'
    };
    var typeIcon = typeIcons[TYPE] || '🏭';

    // Status stats (BOM + custom)
    var cntR=0, cntJ=0, cntNA=0;
    BOM_CODES.forEach(function(c){
      if (REMOVED_CURRENT.indexOf(c) >= 0) return;
      var s = BOM_CURRENT[c] || 'na';
      if (s==='r') cntR++; else if (s==='j') cntJ++; else cntNA++;
    });
    CUSTOM_CURRENT.forEach(function(r){
      var s = r.status || 'na';
      if (s==='r') cntR++; else if (s==='j') cntJ++; else cntNA++;
    });

    // Side specs (top 6)
    var topSpecKeys = Object.keys(MACHINE).filter(function(k){ return !k.startsWith('_') && k !== 'Flag' && k !== 'Image'; });
    var sideSpecsHtml = topSpecKeys.map(function(k){
      return '<div class="row"><span class="k">' + k.replace(/\(.*$/,'').trim() + '</span><span class="v">' + (MACHINE[k] || '—') + '</span></div>';
    }).join('');

    var readonlyBanner = canEdit ? '' :
      '<div class="readonly-banner">' + i18n.t('edit.readonly_banner') + '</div>';

    var flagBanner = isFlagged
      ? '<div class="flag-banner"><div>' + i18n.t('edit.flag_banner_active', {by: (FLAG.flaggedBy||'?'), at: (FLAG.flaggedAt||'?')}) +
        (FLAG.note ? '<br><span style="color:var(--text);margin-left:1.5rem">"' + FLAG.note + '"</span>' : '') +
        '</div>' + (canFlag ? '<button class="secondary small" onclick="openFlagModal()">' + i18n.t('edit.flag_view_resolve') + '</button>' : '') + '</div>'
      : '';

    var yearCount = ALL_YEARS_FOR_MODEL.length;

    var scopeCountForTop = Object.keys(SCOPE_ALL_CODES).filter(function(k){return SCOPE_ALL_CODES[k];}).length;
    var saveButtonsInline = canEdit ?
      '<div class="tabs-save-group">' +
        '<button id="btn-save-top" ' + (dirtyCount===0?'disabled':'') + '>' + i18n.t('edit.save_btn', {n: dirtyCount}) + (scopeCountForTop > 0 ? i18n.t('edit.multi_an_suffix', {n: scopeCountForTop}) : '') + '</button>' +
        '<button class="secondary" id="btn-reset-top" ' + (dirtyCount===0?'disabled':'') + '>' + i18n.t('edit.reset_btn') + '</button>' +
      '</div>' : '';

    document.getElementById('root').innerHTML =
      '<div class="card">' +
        '<div class="card-head">' +
          '<h2>' + FAB + ' ' + MODEL + ' <span class="meta">(' + YEAR + ' &middot; ' + TYPE + ')</span></h2>' +
          '<div class="head-actions">' + actions + '</div>' +
        '</div>' +
        readonlyBanner + flagBanner +
        '<div class="tabs tabs-with-save">' +
          '<div class="tabs-buttons">' +
            '<button class="tab active" data-tab="bom">' + i18n.t('edit.tab_bom') + '</button>' +
            '<button class="tab" data-tab="specs">' + i18n.t('edit.tab_specs') + '</button>' +
          '</div>' +
          saveButtonsInline +
        '</div>' +

        '<div id="tab-bom">' +
          (hasBom
            ? '<table class="bom-table">' +
                '<thead><tr><th style="width:130px">' + i18n.t('edit.th_part_number') + '</th><th>' + i18n.t('edit.th_description') + '</th><th style="width:200px">' + i18n.t('edit.th_status') + '</th>' +
                (canEdit && ALL_YEARS_FOR_MODEL.length > 1 ? '<th style="width:100px;text-align:center" title="' + i18n.t('edit.t_apply_change_years') + '">' + i18n.t('edit.th_all_years') + '</th>' : '') +
                (canEdit ? '<th style="width:88px"></th>' : '') + '</tr></thead>' +
                '<tbody>' + bomRows + '</tbody>' +
              '</table>' +
              (canEdit && !ADDING_LINE ? '<button class="secondary small" id="add-line-btn" style="margin-top:0.75rem">' + i18n.t('edit.add_line') + '</button>' : '') +
              (REMOVED_CURRENT.length > 0
                ? '<div style="margin-top:0.75rem;color:var(--text-3);font-size:0.78rem">' + i18n.t('edit.removed_lines') + ' ' + REMOVED_CURRENT.join(', ') +
                  (canEdit ? ' <button class="secondary small" id="restore-all" style="margin-left:0.5rem;padding:0.25rem 0.6rem;font-size:0.75rem">' + i18n.t('edit.restore_all') + '</button>' : '') +
                  '</div>'
                : '')
            : '<p style="color:var(--text-3);padding:1rem 0">' + i18n.t('edit.no_bom_type') + '</p>') +
          '<div style="margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--border)">' +
            '<label style="display:block;font-size:0.75rem;color:var(--text-2);margin-bottom:0.5rem;text-transform:uppercase;letter-spacing:0.05em">' + i18n.t('edit.notes_label') + '</label>' +
            '<textarea id="notes-area" class="notes-area"' + (canEdit?'':' readonly') + '>' + (NOTES_CURRENT||'').replace(/</g,'&lt;') + '</textarea>' +
            '<label style="display:block;font-size:0.75rem;color:#E07B00;margin:1rem 0 0.5rem;text-transform:uppercase;letter-spacing:0.05em">' + i18n.t('edit.warning_label') + ' <span style="text-transform:none;color:var(--text-3)">' + i18n.t('edit.warning_label_sub') + '</span></label>' +
            '<textarea id="warning-area" class="notes-area"' + (canEdit?'':' readonly') + ' placeholder="' + i18n.t('edit.warning_placeholder') + '">' + (WARNING_CURRENT||'').replace(/</g,'&lt;') + '</textarea>' +
            '<label style="display:block;font-size:0.75rem;color:var(--text-2);margin:1rem 0 0.5rem;text-transform:uppercase;letter-spacing:0.05em">' + i18n.t('edit.notes_label_en') + ' <span style="text-transform:none;color:var(--text-3)">' + i18n.t('edit.en_hint') + '</span></label>' +
            '<textarea id="notes-area-en" class="notes-area"' + (canEdit?'':' readonly') + '>' + (NOTES_EN_CURRENT||'').replace(/</g,'&lt;') + '</textarea>' +
            '<label style="display:block;font-size:0.75rem;color:#E07B00;margin:1rem 0 0.5rem;text-transform:uppercase;letter-spacing:0.05em">' + i18n.t('edit.warning_label_en') + ' <span style="text-transform:none;color:var(--text-3)">' + i18n.t('edit.en_hint') + '</span></label>' +
            '<textarea id="warning-area-en" class="notes-area"' + (canEdit?'':' readonly') + '>' + (WARNING_EN_CURRENT||'').replace(/</g,'&lt;') + '</textarea>' +
          '</div>' +
          (canEdit ? (
            (function(){
              var scopeCount = Object.keys(SCOPE_ALL_CODES).filter(function(k){return SCOPE_ALL_CODES[k];}).length;
              return '<div class="btn-row">' +
                '<button id="btn-save" ' + (dirtyCount===0?'disabled':'') + '>' + i18n.t('edit.save_btn', {n: dirtyCount}) + (scopeCount > 0 ? i18n.t('edit.multi_an_suffix', {n: scopeCount}) : '') + '</button>' +
                '<button class="secondary" id="btn-reset" ' + (dirtyCount===0?'disabled':'') + '>' + i18n.t('edit.reset_changes_btn') + '</button>' +
              '</div>';
            })()
          ) : '') +
        '</div>' +

        '<div id="tab-specs" style="display:none">' +
          '<div class="specs-edit">' + specRows + '</div>' +
        '</div>' +

      '</div>';

    // Tabs
    document.querySelectorAll('.tab').forEach(function(btn){
      btn.addEventListener('click', function(){
        document.querySelectorAll('.tab').forEach(function(b){b.classList.remove('active');});
        btn.classList.add('active');
        var t = btn.dataset.tab;
        document.getElementById('tab-bom').style.display = t==='bom'?'block':'none';
        document.getElementById('tab-specs').style.display = t==='specs'?'block':'none';
      });
    });

    // BOM selects (standard codes)
    if (canEdit){
      document.querySelectorAll('.bom-table select[data-code]').forEach(function(sel){
        sel.addEventListener('change', function(){
          var v = sel.value;
          // #13 : drain (0009) jamais jaune en Excavatrice — meme regle qu'a l'affichage (kit-rules.js)
          if (TYPE === 'Excavatrice') v = window.KitRules.coerceExcState(sel.dataset.code, v);
          BOM_CURRENT[sel.dataset.code] = v;
          render();
        });
      });
      // Menu OPTION des lignes du catalogue
      document.querySelectorAll('.bom-table select[data-optcode]').forEach(function(sel){
        sel.addEventListener('change', function(){
          var c = sel.dataset.optcode;
          if (sel.value) OPT_CURRENT[c] = sel.value; else delete OPT_CURRENT[c];
          render();
        });
      });
      // BOM selects (custom rows)
      document.querySelectorAll('.bom-table select[data-custom]').forEach(function(sel){
        sel.addEventListener('change', function(){
          var idx = parseInt(sel.dataset.custom);
          if (CUSTOM_CURRENT[idx]) CUSTOM_CURRENT[idx].status = sel.value;
          render();
        });
      });
      // Delete row buttons — ouvre le modal custom centre avec checkbox portee
      document.querySelectorAll('.row-del').forEach(function(btn){
        btn.addEventListener('click', function(){
          var kind = btn.dataset.kind;
          var code = btn.dataset.code; // pour std
          var customIdx = btn.dataset.custom; // pour custom

          // Nom affiche dans le modal
          var displayName = '';
          if (kind === 'std' && code){
            displayName = (BOM_NAMES[code] || code) + ' (' + (BOM_PN[code] || code) + ')';
          } else if (kind === 'custom' && customIdx != null){
            var c = CUSTOM_CURRENT[parseInt(customIdx)];
            displayName = c ? ((c.desc || '') + ' (' + (c.pn || c.code) + ')') : i18n.t('edit.this_line');
          }
          document.getElementById('del-line-name').textContent = displayName || i18n.t('edit.this_line');

          // Affiche la case 'toutes annees' uniquement si modele multi-annees
          var nYears = ALL_YEARS_FOR_MODEL.length;
          var label = document.getElementById('del-line-allyears-label');
          var cb = document.getElementById('del-line-allyears');
          if (nYears > 1) {
            label.style.display = 'flex';
            document.getElementById('del-line-year-count').textContent = nYears;
            cb.checked = false;
          } else {
            label.style.display = 'none';
            cb.checked = false;
          }

          // Configure le bouton Confirmer pour cette suppression
          var confirmBtn = document.getElementById('del-line-confirm');
          var cancelBtn = document.getElementById('del-line-cancel');
          var modal = document.getElementById('modal-del-line');

          function close(){ modal.classList.remove('show'); confirmBtn.onclick = null; cancelBtn.onclick = null; }

          confirmBtn.onclick = function(){
            var applyAllYears = cb.checked;
            if (kind === 'std' && code){
              if (REMOVED_CURRENT.indexOf(code) < 0) REMOVED_CURRENT.push(code);
              if (applyAllYears) SCOPE_ALL_CODES[code] = true;
            } else if (kind === 'custom' && customIdx != null){
              var idx = parseInt(customIdx);
              var customCode = CUSTOM_CURRENT[idx] ? CUSTOM_CURRENT[idx].code : null;
              CUSTOM_CURRENT.splice(idx, 1);
              if (applyAllYears && customCode) SCOPE_ALL_CODES[customCode] = true;
            }
            close();
            render();
          };
          cancelBtn.onclick = close;

          modal.classList.add('show');
        });
      });
      // Bouton crayon : passe une ligne en edition inline
      document.querySelectorAll('.row-edit').forEach(function(btn){
        btn.addEventListener('click', function(){
          if (btn.dataset.kind === 'custom') EDITING = { kind:'custom', key: parseInt(btn.dataset.custom) };
          else EDITING = { kind:'std', key: btn.dataset.code };
          render();
          var inp = document.querySelector('.row-edit-pn');
          if (inp) inp.focus();
        });
      });
      // Annuler l'edition inline
      document.querySelectorAll('.row-cancel').forEach(function(btn){
        btn.addEventListener('click', function(){ EDITING = null; render(); });
      });
      // Enregistrer l'edition inline
      document.querySelectorAll('.row-save').forEach(function(btn){
        btn.addEventListener('click', function(){
          var pnInp = document.querySelector('.row-edit-pn');
          var descInp = document.querySelector('.row-edit-desc');
          var descEnInp = document.querySelector('.row-edit-desc-en');
          var pn = (pnInp ? pnInp.value : '').trim();
          var desc = (descInp ? descInp.value : '').trim();
          if (!desc){ if (descInp) descInp.focus(); return; }
          if (btn.dataset.kind === 'custom'){
            // Ligne custom : per-machine, devient "dirty" (sauve par le flux Save existant)
            var idx = parseInt(btn.dataset.custom);
            var optSel = document.getElementById('edit-opt');
            var qtyInp = document.getElementById('edit-qty');
            if (CUSTOM_CURRENT[idx]){
              CUSTOM_CURRENT[idx].pn = pn; CUSTOM_CURRENT[idx].desc = desc;
              // Vide = pas de cle du tout : on ne salit pas la BD avec des champs vides.
              var descEn = (descEnInp ? descEnInp.value : '').trim();
              if (descEn) CUSTOM_CURRENT[idx].desc_en = descEn; else delete CUSTOM_CURRENT[idx].desc_en;
              if (optSel) CUSTOM_CURRENT[idx].opt = optSel.value;
              if (qtyInp){ var q = parseInt(qtyInp.value) || 1; CUSTOM_CURRENT[idx].qty = q < 1 ? 1 : q; }
            }
            EDITING = null;
            render();
            return;
          }
          // Ligne standard : catalogue GLOBAL (machines.json _bom_labels) -> ecriture immediate
          var code = btn.dataset.code;
          var prev = (BOM_PN[code]||'') + ' / ' + (BOM_NAMES[code]||'');
          btn.disabled = true;
          saveBomLabels(code, pn, desc).then(function(res){
            if (!res || res.ok !== true) throw new Error((res && res.error) || 'echec');
            BOM_PN[code] = pn;
            BOM_NAMES[code] = desc;
            EDITING = null;
            logChange('Catalogue ' + code + ' -> ' + pn + ' / ' + desc, prev);
            showToast(i18n.t('edit.catalog_updated'));
            render();
          }).catch(function(){
            btn.disabled = false;
            showToast(i18n.t('edit.catalog_error'), 'var(--rouge)');
          });
        });
      });
      // Add line button
      var addBtn = document.getElementById('add-line-btn');
      if (addBtn) addBtn.addEventListener('click', function(){ ADDING_LINE = true; render(); });
      var addConfirm = document.getElementById('add-confirm');
      if (addConfirm) addConfirm.addEventListener('click', function(){
        var code = (document.getElementById('add-code').value||'').trim();
        var desc = (document.getElementById('add-desc').value||'').trim();
        var status = document.getElementById('add-status').value;
        if (!code){ document.getElementById('add-code').focus(); return; }
        var opt = (document.getElementById('add-opt') || {}).value || '';
        var qty = parseInt((document.getElementById('add-qty') || {}).value) || 1;
        if (qty < 1) qty = 1;
        // pn = code (le Code saisi sert aussi de Part Number affiche)
        var descEn = ((document.getElementById('add-desc-en')||{}).value || '').trim();
        var ligne = {code:code, desc:desc, pn:code, status:status, opt:opt, qty:qty};
        if (descEn) ligne.desc_en = descEn;
        CUSTOM_CURRENT.push(ligne);
        ADDING_LINE = false;
        render();
      });
      var addCancel = document.getElementById('add-cancel');
      if (addCancel) addCancel.addEventListener('click', function(){ ADDING_LINE = false; render(); });
      var restoreAll = document.getElementById('restore-all');
      if (restoreAll) restoreAll.addEventListener('click', function(){ REMOVED_CURRENT = []; render(); });
      var hsel = document.getElementById('harnais-sel');
      if (hsel) hsel.addEventListener('change', function(){ HARNAIS_CURRENT = hsel.value; render(); });
      var notesArea = document.getElementById('notes-area');
      if (notesArea){
        notesArea.addEventListener('input', function(){
          NOTES_CURRENT = notesArea.value;
          updateSaveButtons();
        });
      }
      var warningArea = document.getElementById('warning-area');
      if (warningArea){
        warningArea.addEventListener('input', function(){
          WARNING_CURRENT = warningArea.value;
          updateSaveButtons();
        });
      }
      var notesAreaEn = document.getElementById('notes-area-en');
      if (notesAreaEn){
        notesAreaEn.addEventListener('input', function(){
          NOTES_EN_CURRENT = notesAreaEn.value;
          updateSaveButtons();
        });
      }
      var warningAreaEn = document.getElementById('warning-area-en');
      if (warningAreaEn){
        warningAreaEn.addEventListener('input', function(){
          WARNING_EN_CURRENT = warningAreaEn.value;
          updateSaveButtons();
        });
      }
      // Helper: met a jour les boutons Save/Reset (haut + bas)
      function updateSaveButtons() {
        var dc = countChanges();
        var scopeCount = Object.keys(SCOPE_ALL_CODES).filter(function(k){return SCOPE_ALL_CODES[k];}).length;
        var label = i18n.t('edit.save_btn', {n: dc}) + (scopeCount > 0 ? i18n.t('edit.multi_an_suffix', {n: scopeCount}) : '');
        ['btn-save', 'btn-save-top'].forEach(function(id){
          var b = document.getElementById(id);
          if (b){ b.disabled = dc===0; b.innerHTML = label; }
        });
        ['btn-reset', 'btn-reset-top'].forEach(function(id){
          var b = document.getElementById(id);
          if (b) b.disabled = dc===0;
        });
      }
      window.__updateSaveButtons = updateSaveButtons;
      var saveBtn = document.getElementById('btn-save');
      if (saveBtn) saveBtn.addEventListener('click', previewChanges);
      var resetBtn = document.getElementById('btn-reset');
      if (resetBtn) resetBtn.addEventListener('click', resetAll);
      // Boutons sticky en haut (mêmes actions)
      var saveBtnTop = document.getElementById('btn-save-top');
      if (saveBtnTop) saveBtnTop.addEventListener('click', previewChanges);
      var resetBtnTop = document.getElementById('btn-reset-top');
      if (resetBtnTop) resetBtnTop.addEventListener('click', resetAll);
      // Specs editing
      document.querySelectorAll('input[data-spec-key]').forEach(function(inp){
        inp.addEventListener('input', function(){
          var k = inp.dataset.specKey;
          SPECS_CURRENT[k] = inp.value;
          if (window.__updateSaveButtons) window.__updateSaveButtons();
          var changed = SPECS_CURRENT[k] !== SPECS_INITIAL[k];
          var parent = inp.parentNode;
          if (parent){ if (changed) parent.classList.add('changed'); else parent.classList.remove('changed'); }
        });
      });

      // Per-row "Toutes annees" checkboxes
      document.querySelectorAll('input[data-scope]').forEach(function(cb){
        cb.addEventListener('change', function(){
          var code = cb.dataset.scope;
          if (cb.checked) SCOPE_ALL_CODES[code] = true;
          else delete SCOPE_ALL_CODES[code];
          if (window.__updateSaveButtons) window.__updateSaveButtons();
        });
      });

      // Product codes add
      var pcAddBtn = document.getElementById('pc-add-btn');
      if (pcAddBtn){
        pcAddBtn.addEventListener('click', function(){
          var code = (document.getElementById('pc-new-code').value || '').trim();
          var desc = (document.getElementById('pc-new-desc').value || '').trim();
          var qty = parseInt(document.getElementById('pc-new-qty').value) || 1;
          if (!code){ document.getElementById('pc-new-code').focus(); return; }
          PRODUCT_CODES.push({code:code, desc:desc, qty:qty});
          document.getElementById('pc-new-code').value = '';
          document.getElementById('pc-new-desc').value = '';
          document.getElementById('pc-new-qty').value = '1';
          saveProductCodes('Code produit ajoute', (code + ' ' + desc).trim());
          renderProductCodes();
        });
      }
    }

    renderProductCodes();

    // Flag modal buttons
    var flagSetBtn = document.getElementById('flag-set-btn');
    if (flagSetBtn) flagSetBtn.onclick = setFlag;
    var flagResBtn = document.getElementById('flag-resolve-btn');
    if (flagResBtn) flagResBtn.onclick = resolveFlag;

    // Delete confirm
    var delBtn = document.getElementById('del-confirm-btn');
    if (delBtn) delBtn.onclick = doDelete;
  }

  // ===== Boot =====
  // Option B : machines.json (specs de base) + overrides.json (_bom/_notes), fusionnes en memoire.
  function applyOverrides(machines, ov){
    if (!ov) return machines;
    for (var t in ov){ for (var f in ov[t]){ for (var y in ov[t][f]){ for (var m in ov[t][f][y]){
      var o = ov[t][f][y][m];
      var e = machines[t] && machines[t][f] && machines[t][f][y] && machines[t][f][y][m];
      if (e && o){ if (o._bom !== undefined) e._bom = o._bom; if (o._notes !== undefined) e._notes = o._notes; if (o._warning !== undefined) e._warning = o._warning;
                   if (o._notes_en !== undefined) e._notes_en = o._notes_en; if (o._warning_en !== undefined) e._warning_en = o._warning_en; }
    }}}}
    return machines;
  }
  Promise.all([
    fetch('data/machines.json', { cache: 'no-cache' }).then(function(r){return r.json()}),
    window.loadMergedOverrides()   // 8 fichiers par type + repli data/overrides.json
  ])
    .then(function(res){
      var data = applyOverrides(res[0], res[1]);
      try{ MACHINE = data[TYPE][FAB][YEAR][MODEL]; }catch(e){}
      if (!MACHINE){
        // Machine fraichement creee (arrivee depuis "Generer" / ajout manuel -> param fresh=1) :
        // GitHub Pages peut mettre ~1 min a publier le nouveau machines.json. Au lieu d'afficher
        // "introuvable" tout de suite, on reessaie automatiquement quelques fois.
        var _fresh = qs.get('fresh');
        var _try = parseInt(qs.get('try') || '0', 10);
        if (_fresh && _try < 6){
          document.getElementById('root').innerHTML =
            '<div class="empty"><div class="big">&#8987;</div><div>' + i18n.t('edit.publishing') + '</div></div>';
          setTimeout(function(){
            var u = new URL(window.location.href);
            u.searchParams.set('try', _try + 1);
            u.searchParams.set('_cb', Date.now());
            window.location.replace(u.toString());
          }, 12000);
          return;
        }
        document.getElementById('root').innerHTML =
          '<div class="empty"><div class="big">!</div><div>' + i18n.t('edit.machine_not_found', {info: TYPE + ' / ' + FAB + ' / ' + YEAR + ' / ' + MODEL}) + '</div></div>';
        return;
      }

      // Find all years for this fab+modele (for "all years" checkbox)
      try {
        ALL_YEARS_FOR_MODEL = Object.keys(data[TYPE][FAB]).filter(function(y){
          return data[TYPE][FAB][y] && data[TYPE][FAB][y][MODEL];
        });
      } catch(e){ ALL_YEARS_FOR_MODEL = [YEAR]; }

      if (TYPE === 'Excavatrice') BOM_CODES = EXC_BOM_CODES;
      else if (TYPE === 'Pompe a Beton') BOM_CODES = POMPE_BOM_CODES;
      else BOM_CODES = Object.keys((data[TYPE] && data[TYPE]._bom_labels) || {}).map(function(k){ return k.split(' ')[0]; });

      // BD maitre : PN + Description (longue) lus depuis _bom_labels du type.
      // L'ordre d'affichage reste celui de *_BOM_CODES; les constantes restent en fallback.
      var BOM_LABELS = parseBomLabels(data[TYPE] && data[TYPE]._bom_labels);
      BOM_CODES.forEach(function(code){
        var lab = BOM_LABELS[code];
        if (lab){
          if (lab.desc) BOM_NAMES[code] = lab.desc;
          if (lab.pn)   BOM_PN[code]    = lab.pn;
        }
      });

      var d;
      if (TYPE === 'Excavatrice') d = computeDefaultsExc(MACHINE);
      else if (TYPE === 'Pompe a Beton') d = computeDefaultsPompe(MACHINE);
      else {
        // BD maitre : defaut 'def' stocke dans _bom_labels du type
        var gbom = {};
        BOM_CODES.forEach(function(c){ gbom[c] = (BOM_LABELS[c] && BOM_LABELS[c].def) || 'na'; });
        // Nacelle : base selon la categorie (articulee -> 0903, sinon 0900)
        if (TYPE === 'Nacelle' && window.KitRules && window.KitRules.nacelleDefaults){
          var nd = window.KitRules.nacelleDefaults(MACHINE);
          Object.keys(nd).forEach(function(c){ gbom[c] = nd[c]; });
        }
        d = { bom: gbom, harnais: '' };
      }
      BOM_DEFAULTS = d.bom;
      HARNAIS_DEFAULT = d.harnais;
      BOM_CODES.forEach(function(c){ BOM_INITIAL[c] = BOM_DEFAULTS[c] || 'na'; });
      HARNAIS_INITIAL = HARNAIS_DEFAULT;

      // Overrides des AUTRES annees : lus directement depuis machines.json (entry._bom)
      var otherYears = ALL_YEARS_FOR_MODEL.filter(function(y){ return y !== YEAR; });
      otherYears.forEach(function(y){
        var oentry = null;
        try { oentry = data[TYPE][FAB][y][MODEL]; } catch(e){ oentry = null; }
        OTHER_OVERRIDES[y] = (oentry && normalizeOverride(oentry._bom)) || {};
      });

      // BOM override + notes : lus depuis machines.json (entry._bom / entry._notes)
      // Drapeaux + codes produit : restent en Script Properties (cles auxiliaires)
      var ov = MACHINE._bom ? normalizeOverride(MACHINE._bom) : null;
      var notes = (typeof MACHINE._notes === 'string') ? MACHINE._notes : '';
      var warning = (typeof MACHINE._warning === 'string') ? MACHINE._warning : '';
      var notesEn = (typeof MACHINE._notes_en === 'string') ? MACHINE._notes_en : '';
      var warningEn = (typeof MACHINE._warning_en === 'string') ? MACHINE._warning_en : '';

      Promise.all([
        apiGet('db_flags'),
        apiGet(pcKey()),
        apiGet('machine_requests')
      ]).then(function(results){
        var flags = results[0];
        var pc = results[1];
        REQUESTER = findRequester(results[2]);
        // _specs vit a l'interieur du payload _bom
        var specsOv = (ov && ov._specs) || null;

        // Init specs base + overrides
        Object.keys(MACHINE).filter(function(k){ return !k.startsWith('_') && k !== 'Flag' && k !== 'Image'; }).forEach(function(k){
          SPECS_BASE[k] = MACHINE[k] || '';
          SPECS_INITIAL[k] = (specsOv && specsOv[k] != null) ? specsOv[k] : SPECS_BASE[k];
          SPECS_CURRENT[k] = SPECS_INITIAL[k];
        });

        if (ov){
          Object.keys(ov).forEach(function(k){
            if (k === 'harnais') HARNAIS_INITIAL = ov.harnais;
            else if (k === '_removed' && Array.isArray(ov._removed)) REMOVED_INITIAL = ov._removed.slice();
            else if (k === '_custom' && Array.isArray(ov._custom)) CUSTOM_INITIAL = ov._custom.slice();
            else if (k === '_opt' && ov._opt && typeof ov._opt === 'object') OPT_INITIAL = optClean(ov._opt);
            else if (BOM_CODES.indexOf(k) >= 0) BOM_INITIAL[k] = ov[k];
          });
        }
        // #13 : drain (0009) jamais jaune en Excavatrice (regle kit-rules.js) — l'editeur
        // affiche ainsi le meme etat (rouge) que la page machine / BD / export.
        if (TYPE === 'Excavatrice') BOM_INITIAL['0009'] = window.KitRules.coerceExcState('0009', BOM_INITIAL['0009']);
        BOM_CODES.forEach(function(c){ BOM_CURRENT[c] = BOM_INITIAL[c]; });
        HARNAIS_CURRENT = HARNAIS_INITIAL;
        REMOVED_CURRENT = REMOVED_INITIAL.slice();
        CUSTOM_CURRENT = CUSTOM_INITIAL.map(function(r){ return Object.assign({}, r); });
        OPT_CURRENT = optClean(OPT_INITIAL);
        NOTES_INITIAL = (typeof notes === 'string') ? notes : (notes || '');
        NOTES_CURRENT = NOTES_INITIAL;
        WARNING_INITIAL = (typeof warning === 'string') ? warning : (warning || '');
        WARNING_CURRENT = WARNING_INITIAL;
        NOTES_EN_INITIAL = notesEn; NOTES_EN_CURRENT = notesEn;
        WARNING_EN_INITIAL = warningEn; WARNING_EN_CURRENT = warningEn;
        FLAG = (flags && flags[flagKey()]) || null;
        PRODUCT_CODES = Array.isArray(pc) ? pc : [];
        render();
        // Re-rendu du contenu dynamique au changement de langue (FR/EN)
        window.addEventListener('langchange', function(){ if (MACHINE) render(); });
      });
    })
    .catch(function(){
      document.getElementById('root').innerHTML =
        '<div class="empty"><div class="big">!</div><div>' + i18n.t('edit.load_error') + '</div></div>';
    });
})();
