/**
 * e-Trak Portal Machine V2 — API backend (Apps Script)
 *
 * RESPONSABILITES :
 * - Endpoints HTTP appeles par le portail (database.html, edit-machine.html, machine.html)
 * - Lecture/ecriture du fichier data/machines.json sur GitHub (source master)
 * - Gestion des cles auxiliaires (notes, drapeaux, codes produit, changelog) — stockees en Script Properties
 *
 * DEPLOIEMENT :
 * - Project Settings -> Script Properties doit contenir :
 *     PIN, GITHUB_TOKEN, GITHUB_REPO, GITHUB_BRANCH, GITHUB_FILE_PATH
 * - Deploy as Web App : "Execute as: Me", "Who has access: Anyone"
 *
 * ENDPOINTS LECTURE (GET) :
 *   ?action=get&key=<key>           -> { value: <stored value> }   (cles sensibles bloquees)
 *   ?action=list&prefix=<prefix>    -> { keys: [...] }             (cles sensibles/sessions exclues)
 *   ?action=getMachineJson          -> { content, sha, size }  (lit machines.json depuis GitHub)
 *
 * AUTHENTIFICATION :
 *   { action:'login', username, password }        -> { ok, token, user }  (user SANS password)
 *   { action:'logout', token }                    -> { ok }
 *   { action:'changepassword', username, oldPassword, newPassword } -> { ok, token, user }
 *   { action:'listusers', token }                 -> { users: [...] }  (passwords inclus SEULEMENT si role modifAccounts)
 *   Le mot de passe de chaque utilisateur ne quitte JAMAIS le serveur vers un client non-admin.
 *   Sessions : Script Properties 'session_<token>' = { u, role, exp } — 90 jours glissants.
 *
 * ENDPOINTS ECRITURE (POST, requiert token de session OU pin) :
 *   { action:'save',   key, value, token|pin }    (cle authorized_users_v2 : reserve aux admins)
 *   { action:'delete', key, token|pin }
 *   { action:'updateMachineBom',   type, fab, modele, annee, bomOverride, harnais?, token|pin }
 *   { action:'updateMachineSpecs', type, fab, modele, annee, specs, token|pin }
 *   { action:'updateMachineNotes', type, fab, modele, annee, notes, warning,
 *     notes_en, warning_en, token|pin }
 *   { action:'deleteMachine',      type, fab, modele, annee, token|pin }
 *   Le PIN (Script Property PIN) reste accepte pour les scripts d'automatisation (valeur secrete,
 *   jamais dans le code frontend).
 */

var PROPS = PropertiesService.getScriptProperties();

function _prop(name, fallback) {
  var v = PROPS.getProperty(name);
  return (v === null || v === undefined || v === '') ? fallback : v;
}

/* ============================ ROUTING ============================ */

function doGet(e) {
  try {
    var action = (e.parameter.action || 'get').toLowerCase();
    if (action === 'get')             return jsonOut({ value: kvGet(e.parameter.key) });
    if (action === 'list')            return jsonOut({ keys: _publicList(e.parameter.prefix || '') });
    if (action === 'getmachinejson')  return jsonOut(ghReadFile());
    return jsonOut({ error: 'unknown action: ' + action });
  } catch (err) {
    Logger.log('API error: ' + err + (err && err.stack ? ' | ' + err.stack : ''));
    return jsonOut({ error: 'server error' });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    var action = (body.action || '').toLowerCase();

    // ---- Authentification (pas de pin requis : c'est le login lui-meme) ----
    if (action === 'login')          return jsonOut(authLogin(body));
    if (action === 'logout')         return jsonOut(authLogout(body));
    if (action === 'whoami')         return jsonOut(authWhoami(body));
    if (action === 'changepassword') return jsonOut(authChangePassword(body));
    if (action === 'resetrequest')   return jsonOut(authResetRequest(body));
    if (action === 'resetconfirm')   return jsonOut(authResetConfirm(body));
    if (action === 'listusers')      return jsonOut(authListUsers(body));
    if (action === 'acceptconsent')  return jsonOut(authAcceptConsent(body));
    if (action === 'getinventory')   return jsonOut(getInventory(body));
    if (action === 'getprices')      return jsonOut(getPrices(body));
    if (action === 'setprices')      return jsonOut(setPrices(body));
    if (action === 'getpriceslog')   return jsonOut(getPricesLog(body));
    if (action === 'getcedule')      return jsonOut(getCedule(body));
    if (action === 'getprepjobs')    return jsonOut(getPrepJobs(body));
    if (action === 'getreinst')      return jsonOut(getReinst(body));
    if (action === 'setreinst')      return jsonOut(setReinst(body));
    if (action === 'getsav')         return jsonOut(getSav(body));
    if (action === 'setsav')         return jsonOut(setSav(body));
    if (action === 'sendsav')        return jsonOut(sendSav(body));
    if (action === 'getdiag')        return jsonOut(getDiag(body));
    if (action === 'savediag')       return jsonOut(saveDiag(body));
    if (action === 'validediag')     return jsonOut(valideDiag(body));
    if (action === 'deletediag')     return jsonOut(deleteDiag(body));
    if (action === 'getinst')        return jsonOut(getInst(body));
    if (action === 'saveinst')       return jsonOut(saveInst(body));
    if (action === 'validateinst')   return jsonOut(valideInst(body));
    if (action === 'deleteinst')     return jsonOut(deleteInst(body));
    if (action === 'uploadinstphoto') return jsonOut(uploadInstPhoto(body));
    if (action === 'getinstphoto')   return jsonOut(getInstPhoto(body));
    if (action === 'adduser')        return jsonOut(userAdd(body));
    if (action === 'listmyusers')    return jsonOut(userListMine(body));
    if (action === 'updatemyuser')   return jsonOut(userUpdateMine(body));
    if (action === 'logsoumission')  return jsonOut(logSoumission(body));
    if (action === 'getusage')       return jsonOut(getUsage(body));
    if (action === 'getprivate')     return jsonOut(getPrivate(body));
    if (action === 'listkeys')       return jsonOut(listKeys(body));
    if (action === 'quota')          return jsonOut(getQuota(body));
    if (action === 'syncroutes')     return jsonOut(syncRoutes(body));
    if (action === 'getroutesequipe') return jsonOut(getRoutesEquipe(body));
    if (action === 'setroutesdata')  return jsonOut(setRoutesData(body));
    if (action === 'getroutesdata')  return jsonOut(getRoutesData(body));
    if (action === 'synccorrections') return jsonOut(syncCorrections(body));
    if (action === 'getcorrections')  return jsonOut(getCorrections(body));
    if (action === 'setcorrections')  return jsonOut(setCorrections(body));
    if (action === 'syncnotes')       return jsonOut(syncNotes(body));
    if (action === 'getnotes')        return jsonOut(getNotes(body));
    if (action === 'setnotes')        return jsonOut(setNotes(body));

    // Token de session valide OU PIN (scripts d'automatisation) pour toute ecriture
    var writeActions = ['save','delete','updatemachinebom','updatemachinebombulk','updatemachinespecs','updatemachinenotes','deletemachine','updatebomlabels','sendsoumission'];
    if (writeActions.indexOf(action) >= 0) {
      var auth = _authCheck(body);
      if (!auth.ok) return jsonOut({ error: 'invalid PIN' });   // meme message qu'avant (compat frontend)
      // Liste des utilisateurs, permissions des roles et configuration de l'admin :
      // reecriture reservee a un admin (ou au PIN)
      if ((action === 'save' || action === 'delete') && _isAdminOnlyKey(body.key) && !auth.admin) {
        return jsonOut({ error: 'admin role required' });
      }
      // #3 : autorisation par role pour les ecritures machine (le PIN = admin, bypasse ce controle)
      if (!auth.admin && !_canDo(auth.perms, action)) {
        return jsonOut({ error: 'permission denied for role' });
      }
    }

    // Liste des comptes : jamais effacee d'un bloc, et les comptes proteges
    // (Super Admin, proprietaire) sont reimposes par le serveur (_guardUsersSave).
    if (action === 'delete' && body.key === USERS_KEY) return jsonOut({ error: 'users list cannot be deleted' });
    if (action === 'save' && body.key === USERS_KEY) {
      var g = _guardUsersSave(auth, body.value);
      if (g.error) return jsonOut({ error: g.error });
      return jsonOut({ ok: _writeUsers(g.users), restored: g.restored });
    }
    // Le battement de presence des pages sert aussi a compter les jours d'utilisation.
    if (action === 'save' && String(body.key).indexOf('user_active_') === 0) _noterVisite(auth.user, body.value);
    if (action === 'save')               return jsonOut({ ok: kvSave(body.key, body.value) });
    if (action === 'delete')             return jsonOut({ ok: kvDelete(body.key) });
    if (action === 'list')               return jsonOut({ keys: _publicList(body.prefix || '') });
    if (action === 'getmachinejson')     return jsonOut(ghReadFile());
    if (action === 'updatemachinebom')   return jsonOut(updateMachineBom(body));
    if (action === 'updatemachinebombulk') return jsonOut(updateMachineBomBulk(body));
    if (action === 'updatemachinespecs') return jsonOut(updateMachineSpecs(body));
    if (action === 'updatemachinenotes') return jsonOut(updateMachineNotes(body));
    if (action === 'deletemachine')      return jsonOut(deleteMachine(body));
    if (action === 'updatebomlabels')    return jsonOut(updateBomLabels(body));
    if (action === 'sendsoumission')     return jsonOut(sendSoumission(body));
    return jsonOut({ error: 'unknown action: ' + action });
  } catch (err) {
    Logger.log('API error: ' + err + (err && err.stack ? ' | ' + err.stack : ''));
    return jsonOut({ error: 'server error' });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================ AUTHENTIFICATION ============================ */
// Les mots de passe vivent UNIQUEMENT cote serveur (Script Property authorized_users_v2).
// Le frontend recoit un token de session apres login ; les ecritures exigent ce token
// (ou le PIN secret, reserve aux scripts). Duree de session : 90 jours glissants.

// Cles jamais exposees par le GET public ni par kvList :
//  - secrets backend (PIN d'ecriture, jeton GitHub, config du depot)
//  - liste des comptes (mots de passe) — lisible seulement via 'listusers' admin
// L'ecriture (save/delete) de ces cles exige un token admin (voir doPost).
var SENSITIVE_KEYS = ['authorized_users_v2', 'PIN', 'GITHUB_TOKEN',
                      'GITHUB_REPO', 'GITHUB_BRANCH', 'GITHUB_FILE_PATH',
                      'inventory_etrak', 'PROGRESSIONLIVE_API_KEY', 'PREP_JOBS_USERS',
                      'GRAPH_TENANT_ID', 'GRAPH_CLIENT_ID', 'GRAPH_CLIENT_SECRET', 'GRAPH_SENDER',
                      'DIAG_SHEET_ID', 'INST_SHEET_ID', 'INST_FOLDER_ID', 'ROUTES_SHEET_ID', 'ROUTES_DATA_FOLDER_ID', 'ROUTES_ACCES', 'CORR_SHEET_ID', 'NOTES_SHEET_ID',
                      'reinst_prix', 'REINST_USERS'];
// Cles LISIBLES par le GET public (le portail en a besoin avant login) mais dont
// l'ecriture exige un token admin. Sans ca, n'importe quel compte connecte (dealer
// compris) pouvait reecrire roles_permissions, s'accorder modifAccounts, devenir
// admin aux yeux de _isAdminRole() et lire les mots de passe via 'listusers' ;
// ou detourner les courriels de soumission vers sa propre adresse.
// Toutes ces cles ne sont ecrites que depuis la page Administration (modifAccounts).
var ADMIN_WRITE_KEYS = ['roles_permissions', 'target_emails', 'sales_emails',
                        'kit_emails', 'notes_emails', 'machine_request_emails',
                        'vendeurs_list', 'soumission_allowed_types', 'install_emails', 'sav_emails'];

function _isAdminOnlyKey(key) {
  return SENSITIVE_KEYS.indexOf(key) >= 0 || ADMIN_WRITE_KEYS.indexOf(key) >= 0;
}

// ---- LECTURE AUTHENTIFIEE (2026-10-06) --------------------------------------------
// Le GET public (?action=get / ?action=list, et le POST 'list') repondait SANS connexion
// pour toute cle hors SENSITIVE_KEYS : 143 cles listables, dont les courriels des
// utilisateurs et des clients DANS le nom des cles user_active_<courriel> et
// inactivity_notice_<courriel>, les demandes de machines et les listes de courriels
// internes. Correctif en trois mises en ligne, chacune reversible :
//   1. ce code avec LECTURE_PUBLIQUE_FERMEE = false : ajoute getprivate / listkeys,
//      ne ferme rien (les pages actuelles continuent de marcher) ;
//   2. les pages lisent ces cles par getprivate (le jeton est deja dans le navigateur),
//      la sauvegarde hebdo liste par listkeys avec le PIN ;
//   3. LECTURE_PUBLIQUE_FERMEE = true : le GET public ne rend plus ces cles et la liste
//      publique est vide.
// sales_emails et vendeurs_list restent PUBLIQUES : l'invite (?guest=1) n'a pas de jeton
// serveur et en a besoin pour router sa soumission (decision Jacquot 2026-10-06).
var LECTURE_PUBLIQUE_FERMEE = true;   // etape 3 : fermee le 2026-10-06 (version 39)
var PRIVATE_READ_KEYS = ['machine_requests', 'machine_request_emails', 'notes_emails',
                         'target_emails', 'kit_emails', 'db_changelog', 'install_emails', 'sav_emails'];
// Le nom de ces cles porte un courriel : lecture reservee a un admin (ecran Administration).
var ADMIN_READ_PREFIXES = ['user_active_', 'inactivity_notice_'];

function _isAdminReadKey(key) {
  for (var i = 0; i < ADMIN_READ_PREFIXES.length; i++) {
    if (String(key).indexOf(ADMIN_READ_PREFIXES[i]) === 0) return true;
  }
  return false;
}
function _isPrivateReadKey(key) {
  return PRIVATE_READ_KEYS.indexOf(key) >= 0 || _isAdminReadKey(key);
}

// action 'getprivate' { key, token|pin } : lecture d'une cle avec une session valide.
// Les cles secretes, de session et reservees restent illisibles, comme par le GET public.
function getPrivate(body) {
  var auth = _authCheck(body);
  if (!auth.ok) return { error: 'authentication required' };
  var key = body.key;
  if (!key) return { error: 'key required' };
  if (SENSITIVE_KEYS.indexOf(key) >= 0 || key.indexOf(SESSION_PREFIX) === 0 || _isReservedKey(key)) return { value: '' };
  if (_isAdminReadKey(key) && !auth.admin) return { error: 'admin role required' };
  return { value: PROPS.getProperty(key) || '' };
}

// action 'listkeys' { prefix, pin|token } : liste des cles, admin ou PIN (sauvegarde hebdo).
function listKeys(body) {
  var auth = _authCheck(body);
  if (!auth.ok) return { error: 'authentication required' };
  if (!auth.admin) return { error: 'admin role required' };
  return { keys: kvList(body.prefix || '') };
}

// { action:'quota', pin|token } -> { ok, total, plafond, libre, cles, familles:[{famille, cles, octets}] }
// Mesure du quota des proprietes du script (500 Ko pour TOUT le portail) — 2026-10-07,
// apres le 404 de setsav a 70 Ko : on ne savait pas qui occupait la place. Admin ou PIN.
// Ne sort AUCUNE valeur, et aucun nom de cle : seulement des familles (le nom d'une cle
// peut porter un courriel ou un jeton de session). Octets = cle + valeur en UTF-8.
var QUOTA_PROPRIETES = 500 * 1024;
// Familles a prefixe connu : le reste du nom est un courriel (« @ » et « . » remplaces
// par « _ ») ou une machine — regroupes sous le prefixe (mesure v40 : les courriels
// sortaient dans les noms de famille).
var QUOTA_PREFIXES = ['session_', 'user_active_', 'inactivity_notice_', 'product_codes_',
                      'notes_', 'deleted_', 'changelog_', 'user_', 'usage_'];
function _familleCle(k) {
  for (var i = 0; i < QUOTA_PREFIXES.length; i++) {
    if (k.indexOf(QUOTA_PREFIXES[i]) === 0) return QUOTA_PREFIXES[i] + '*';
  }
  if (k.indexOf('@') >= 0) return '<courriel>';
  return k.replace(/\d+$/, '#');
}
function getQuota(body) {
  var auth = _authCheck(body);
  if (!auth.ok) return { error: 'authentication required' };
  if (!auth.admin) return { error: 'admin role required' };
  var all = PROPS.getProperties(), fam = {}, total = 0, n = 0;
  Object.keys(all).forEach(function (k) {
    var o = Utilities.newBlob(k).getBytes().length + Utilities.newBlob(String(all[k])).getBytes().length;
    var f = _familleCle(k);
    if (!fam[f]) fam[f] = { famille: f, cles: 0, octets: 0 };
    fam[f].cles++; fam[f].octets += o; total += o; n++;
  });
  var familles = Object.keys(fam).map(function (f) { return fam[f]; })
    .sort(function (a, b) { return b.octets - a.octets; });
  return { ok: true, total: total, plafond: QUOTA_PROPRIETES, libre: QUOTA_PROPRIETES - total,
           cles: n, familles: familles };
}

// Liste par les portes publiques (GET 'list', POST 'list' sans authentification).
function _publicList(prefix) {
  return LECTURE_PUBLIQUE_FERMEE ? [] : kvList(prefix);
}
var SESSION_PREFIX = 'session_';
var SESSION_TTL_MS  = 90 * 24 * 3600 * 1000;       // 90 jours
var SESSION_RENEW_MS = 45 * 24 * 3600 * 1000;      // renouvele si < 45 jours restants

// LISTE DES COMPTES — stockee compressee (gzip + base64) en tranches de 8 Ko, comme le SAV.
// Incident du 2026-10-01 : une seule propriete est limitee a 9 Ko, soit ~35 comptes.
// Deux emplacements (A / B) : la nouvelle liste est ecrite EN ENTIER dans l'emplacement
// libre, puis le pointeur users_gz_cur bascule en une seule ecriture. Une ecriture
// interrompue (quota, delai) laisse donc toujours l'ancienne liste intacte et lisible.
// L'ancienne cle authorized_users_v2 n'est plus lue que tant que le pointeur n'existe pas :
// la premiere ecriture fait la migration et l'efface.
var USERS_GZ_PREFIX = 'users_gz_';
var USERS_GZ_CHUNK = 8000;
function _isUsersGzKey(key) { return String(key || '').indexOf(USERS_GZ_PREFIX) === 0; }

function _users() {
  var cur = PROPS.getProperty(USERS_GZ_PREFIX + 'cur');      // ex. 'A:2' (emplacement:tranches)
  var raw;
  if (cur) {
    var p = cur.split(':'), slot = p[0], n = parseInt(p[1] || '0', 10), b64 = '';
    for (var i = 0; i < n; i++) {
      var part = PROPS.getProperty(USERS_GZ_PREFIX + slot + '_' + i);
      if (part === null) throw new Error('users list unreadable (missing chunk)');
      b64 += part;
    }
    raw = _ungzB64(b64);
  } else {
    raw = PROPS.getProperty(USERS_KEY) || '[]';
  }
  // Jamais de liste vide « par defaut » sur une erreur de lecture : une liste vide renvoyee
  // a une page Admin puis resauvee effacerait tous les comptes. On echoue plutot.
  var list = JSON.parse(raw);
  if (!Array.isArray(list)) throw new Error('users list unreadable');
  return list;
}

// Seule ecriture de la liste des comptes. Lever une exception = rien n'a change.
function _writeUsers(list) {
  if (!Array.isArray(list)) throw new Error('invalid users list');
  var b64 = _gzB64(JSON.stringify(list));
  var cur = PROPS.getProperty(USERS_GZ_PREFIX + 'cur');
  var oldSlot = cur ? cur.split(':')[0] : '', oldN = cur ? parseInt(cur.split(':')[1] || '0', 10) : 0;
  var slot = oldSlot === 'A' ? 'B' : 'A';
  var n = Math.max(1, Math.ceil(b64.length / USERS_GZ_CHUNK));
  // Restes d'une ecriture interrompue dans l'emplacement libre
  for (var r = 0; r < 64; r++) {
    if (PROPS.getProperty(USERS_GZ_PREFIX + slot + '_' + r) === null) break;
    PROPS.deleteProperty(USERS_GZ_PREFIX + slot + '_' + r);
  }
  for (var i = 0; i < n; i++) PROPS.setProperty(USERS_GZ_PREFIX + slot + '_' + i, b64.substr(i * USERS_GZ_CHUNK, USERS_GZ_CHUNK));
  PROPS.setProperty(USERS_GZ_PREFIX + 'cur', slot + ':' + n);            // bascule atomique
  for (var j = 0; j < oldN; j++) PROPS.deleteProperty(USERS_GZ_PREFIX + oldSlot + '_' + j);
  if (PROPS.getProperty(USERS_KEY) !== null) PROPS.deleteProperty(USERS_KEY);   // migration faite
  return true;
}

function _findUser(username) {
  var uname = String(username || '').trim().toLowerCase();
  if (!uname) return null;
  var users = _users();
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if ((u.username && String(u.username).toLowerCase() === uname) ||
        (u.email && String(u.email).toLowerCase() === uname)) return u;
  }
  return null;
}

// Roles avec gestion de comptes : lit roles_permissions (modifiable via l'UI admin),
// repli sur les deux roles admin connus.
function _isAdminRole(role) {
  // Un Super Admin reste admin quoi que dise roles_permissions (modifiable par un
  // simple administrateur depuis l'UI) : sinon on pourrait lui retirer ses droits.
  if (role === 'super_admin') return true;
  try {
    var roles = JSON.parse(PROPS.getProperty('roles_permissions') || '{}');
    if (roles[role] && roles[role].modifAccounts !== undefined) return !!roles[role].modifAccounts;
  } catch (e) {}
  return role === 'super_admin' || role === 'administrateur';
}

function _publicUser(u) {
  // Copie SANS mot de passe (ce qui part vers un client non-admin)
  var out = {};
  for (var k in u) if (k !== 'password') out[k] = u[k];
  return out;
}

function _newSession(user) {
  var token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  PROPS.setProperty(SESSION_PREFIX + token,
    JSON.stringify({ u: user.username, role: user.role, exp: Date.now() + SESSION_TTL_MS }));
  return token;
}

function _getSession(token) {
  if (!token) return null;
  var raw = PROPS.getProperty(SESSION_PREFIX + token);
  if (!raw) return null;
  var sess;
  try { sess = JSON.parse(raw); } catch (e) { return null; }
  if (!sess.exp || sess.exp < Date.now()) {
    PROPS.deleteProperty(SESSION_PREFIX + token);
    return null;
  }
  // Renouvellement glissant
  if (sess.exp - Date.now() < SESSION_RENEW_MS) {
    sess.exp = Date.now() + SESSION_TTL_MS;
    PROPS.setProperty(SESSION_PREFIX + token, JSON.stringify(sess));
  }
  return sess;
}

// Nettoyage paresseux des sessions expirees (appele au login)
function _pruneSessions() {
  var all = PROPS.getProperties();
  var now = Date.now();
  for (var k in all) {
    if (k.indexOf(SESSION_PREFIX) !== 0) continue;
    try { if (JSON.parse(all[k]).exp < now) PROPS.deleteProperty(k); }
    catch (e) { PROPS.deleteProperty(k); }
  }
}

// Verifie l'autorisation d'ecriture : token de session valide OU PIN exact.
// Retourne { ok, admin } — admin = role avec modifAccounts (le PIN compte comme admin).
// NOTE transition : repli '1400' tant que la Script Property PIN n'est pas changee.
// ETAPE FINALE du correctif : mettre PIN = <nouvelle valeur secrete> dans Script Properties.
function _authCheck(body) {
  // #4 : plus de repli '1400'. Le PIN DOIT etre defini en Script Property ; sinon le chemin PIN est desactive.
  var pin = _prop('PIN', '');
  if (body.pin && pin && body.pin === pin) return { ok: true, admin: true, perms: null };
  // Le token de session peut arriver dans body.token OU body.pin (le frontend remplace
  // simplement l'ancienne valeur du PIN par le token -> diff minimal, zero cle oubliee).
  var sess = _getSession(body.token) || _getSession(body.pin);
  if (sess) {
    // Role relu dans authorized_users_v2 a chaque appel (pas celui fige dans la
    // session) : un changement de role ou une desactivation prend effet tout de suite.
    var u = _findUser(sess.u);
    if (!u || u.active === false) return { ok: false, admin: false };
    return { ok: true, admin: _isAdminRole(u.role), role: u.role, perms: _permsForRole(u.role), user: u };
  }
  return { ok: false, admin: false };
}

// #3 : permissions effectives d'un role. Lit roles_permissions (modifiable via l'UI admin),
// repli sur des valeurs par defaut = miroir du frontend admin.js ROLES.
function _permsForRole(role) {
  try {
    var roles = JSON.parse(PROPS.getProperty('roles_permissions') || '{}');
    if (roles[role]) return roles[role];
  } catch (e) {}
  var DEFAULT = {
    super_admin:    { modifBom:true,  flagBom:true,  writeNotes:true,  modifAccounts:true },
    administrateur: { modifBom:true,  flagBom:true,  writeNotes:true,  modifAccounts:true },
    vente_interne:  { modifBom:false, flagBom:false, writeNotes:false, modifAccounts:false },
    vente_externe:  { modifBom:false, flagBom:false, writeNotes:false, modifAccounts:false, addUsers:true },
    technicien:     { modifBom:false, flagBom:false, writeNotes:true,  modifAccounts:false },
    // Installateur (Steve, 2026-10-29) : sous-traitant EXTERNE (ROLES_EXTERNES) ; outils comme
    // le technicien regle en ligne, mais jamais Cedule, SAV ni Valider diag.
    installateur:   { modifBom:false, flagBom:true,  writeNotes:true,  modifAccounts:false },
    distributeur:   { modifBom:false, flagBom:false, writeNotes:false, modifAccounts:false },
    dealer:         { modifBom:false, flagBom:false, writeNotes:false, modifAccounts:false },
    ingenierie:     { modifBom:true,  flagBom:true,  writeNotes:true,  modifAccounts:false }
  };
  return DEFAULT[role] || {};
}

// #3 : le role a-t-il le droit d'effectuer cette action d'ecriture machine ?
// (le PIN d'automatisation a auth.admin === true et bypasse ce controle.)
function _canDo(perms, action) {
  if (!perms) return false;
  switch (action) {
    case 'updatemachinebom':
    case 'updatemachinebombulk':
    case 'updatemachinespecs':
    case 'updatebomlabels':
    case 'deletemachine':
      return !!perms.modifBom;
    case 'updatemachinenotes':
      return !!(perms.writeNotes || perms.modifBom);
    default:
      return true;  // save/delete KV + sendsoumission : token suffit (controle SENSITIVE_KEYS deja fait au-dessus)
  }
}

function authLogin(body) {
  var user = _findUser(body.username);
  if (!user || user.active === false || String(user.password) !== String(body.password || '')) {
    Utilities.sleep(500);   // freine le brute-force
    return { error: 'invalid credentials' };
  }
  _pruneSessions();
  return { ok: true, token: _newSession(user), user: _publicUser(user) };
}

function authLogout(body) {
  if (body.token) PROPS.deleteProperty(SESSION_PREFIX + body.token);
  return { ok: true };
}

// Changement de mot de passe par l'utilisateur lui-meme (flux mustChangePassword inclus).
// Valide l'ancien mot de passe, ecrit le nouveau, retire le drapeau, retourne une session.
function authChangePassword(body) {
  // Sous verrou : sans lui, un ajout de client fait au meme moment pouvait etre ecrase.
  return _avecVerrou(function () { return _changePassword(body); });
}
function _changePassword(body) {
  var uname = String(body.username || '').trim().toLowerCase();
  var users = _users();
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    var match = (u.username && String(u.username).toLowerCase() === uname) ||
                (u.email && String(u.email).toLowerCase() === uname);
    if (!match) continue;
    if (u.active === false || String(u.password) !== String(body.oldPassword || '')) {
      Utilities.sleep(500);
      return { error: 'invalid credentials' };
    }
    if (!body.newPassword || String(body.newPassword).length < 4) return { error: 'password too short' };
    u.password = String(body.newPassword);
    delete u.mustChangePassword;
    _writeUsers(users);
    return { ok: true, token: _newSession(u), user: _publicUser(u) };
  }
  Utilities.sleep(500);
  return { error: 'invalid credentials' };
}

/* ============ PREMIERE CONNEXION / MOT DE PASSE OUBLIE (decision Steve, 2026-10-01) ============ */
// Le client entre son courriel -> code a 6 chiffres envoye a CE courriel, valable 30 min ->
// il entre le code + son nouveau mot de passe -> connecte. Personne chez e-Trak n'a a
// transmettre de mot de passe. Regles :
//  - l'ancien mot de passe reste valide tant que le code n'est pas utilise (taper le courriel
//    d'un autre ne bloque ni ne change son compte) ;
//  - meme reponse que le compte existe ou non (pas de sondage des courriels) ;
//  - 1 envoi par courriel par 15 min ; 5 essais de code au plus, puis le code est detruit ;
//  - compte desactive : jamais de code. Le vendeur n'est pas avise (decision Steve).
// Code garde dans CacheService (prive au script, expire seul) : rien dans le quota des proprietes.
var RESET_TTL_S = 1800, RESET_RATE_S = 900, RESET_MAX_TRIES = 5;
function _resetCle(email) { return 'pwreset_' + String(email).replace(/[^a-z0-9]/g, '_'); }

// { action:'resetrequest', email, lang:'fr'|'en' } -> { ok:true } toujours (sauf courriel invalide)
function authResetRequest(body) {
  var email = String(body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'valid email required' };
  var cache = CacheService.getScriptCache(), cle = _resetCle(email);
  if (cache.get(cle + '_rl')) return { ok: true };                 // deja envoye recemment : silence
  cache.put(cle + '_rl', '1', RESET_RATE_S);
  var u = _findUser(email);
  if (!u || u.active === false) { Utilities.sleep(300); return { ok: true }; }
  var hex = Utilities.getUuid().replace(/[^0-9a-f]/gi, '');
  var code = ('000000' + (parseInt(hex.substr(0, 8), 16) % 1000000)).slice(-6);
  cache.put(cle, JSON.stringify({ c: code, t: 0 }), RESET_TTL_S);
  var m = _courrielReset(u.name || '', code, body.lang === 'en');
  try {
    _envoyerCourriel(email, m.sujet, m.texte, m.html, 'Portail e-Trak');
  } catch (err) {
    Logger.log('authResetRequest : envoi impossible : ' + err);
    cache.remove(cle); cache.remove(cle + '_rl');
    return { error: 'send_failed' };
  }
  return { ok: true };
}

/* ============ ENVOI DES COURRIELS PAR noreply@e-trak.ca (Steve, 2026-10-20) ============ */
// Le Gmail gratuit etrak.portail@gmail.com garde ses envois MailApp dans les Envoyes sans les
// livrer (voir version 42). Expediteur authentifie : boite M365 noreply@e-trak.ca, application
// Entra ID avec la permission d'application Microsoft Graph Mail.Send limitee a cette boite
// (fournie par Rhesus). Les 4 Script Properties (sensibles, jamais dans le depot) :
//   GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET, GRAPH_SENDER (noreply@e-trak.ca).
// Tant qu'elles ne sont pas TOUTES posees, l'envoi reste sur MailApp comme avant : rien ne
// casse pendant la mise en place. Une fois posees, un echec Graph est une erreur (pas de
// repli silencieux sur le Gmail, qui ne livre pas). Le secret a une date d'expiration :
// un secret expire donne « graph token 401 » dans le journal.
function _graphConfig() {
  var c = { tenant: PROPS.getProperty('GRAPH_TENANT_ID'), client: PROPS.getProperty('GRAPH_CLIENT_ID'),
            secret: PROPS.getProperty('GRAPH_CLIENT_SECRET'), sender: PROPS.getProperty('GRAPH_SENDER') };
  return (c.tenant && c.client && c.secret && c.sender) ? c : null;
}

function _graphToken(c, neuf) {
  var cache = CacheService.getScriptCache(), cle = 'graph_token_' + c.client;
  if (!neuf) { var t = cache.get(cle); if (t) return t; }
  var r = UrlFetchApp.fetch('https://login.microsoftonline.com/' + encodeURIComponent(c.tenant) + '/oauth2/v2.0/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { client_id: c.client, client_secret: c.secret, grant_type: 'client_credentials',
               scope: 'https://graph.microsoft.com/.default' } });
  if (r.getResponseCode() !== 200) throw new Error('graph token ' + r.getResponseCode());
  var j = JSON.parse(r.getContentText());
  var duree = Math.max(60, Math.min(21600, (Number(j.expires_in) || 3600) - 300));
  cache.put(cle, j.access_token, duree);
  return j.access_token;
}

// Envoie un courriel HTML (+ texte brut pour MailApp). Leve une erreur si l'envoi echoue.
// opts (facultatif) : { cc, replyTo } — une adresse ou plusieurs separees par des virgules.
// Utilise par les codes de reset, les rappels d'inactivite et sendsoumission (2026-10-20).
function _envoyerCourriel(a, sujet, texte, html, nom, opts) {
  opts = opts || {};
  var c = _graphConfig();
  if (!c) {
    var o = { name: nom };
    if (html) o.htmlBody = html;
    if (opts.cc) o.cc = opts.cc;
    if (opts.replyTo) o.replyTo = opts.replyTo;
    MailApp.sendEmail(a, sujet, texte, o); return 'mailapp';
  }
  var liste = function (x) {
    return String(x || '').split(',').map(function (y) { return y.trim(); }).filter(Boolean)
      .map(function (y) { return { emailAddress: { address: y } }; });
  };
  var message = { subject: sujet, toRecipients: liste(a),
    body: html ? { contentType: 'HTML', content: html } : { contentType: 'Text', content: String(texte || '') } };
  if (opts.cc) message.ccRecipients = liste(opts.cc);
  if (opts.replyTo) message.replyTo = liste(opts.replyTo);
  var corps = JSON.stringify({ saveToSentItems: false, message: message });
  var url = 'https://graph.microsoft.com/v1.0/users/' + encodeURIComponent(c.sender) + '/sendMail';
  for (var essai = 0; essai < 2; essai++) {
    var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: corps,
      muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + _graphToken(c, essai > 0) } });
    var code = r.getResponseCode();
    if (code === 202) return 'graph';
    if (code !== 401) throw new Error('graph sendMail ' + code + ' ' + String(r.getContentText()).slice(0, 200));
  }
  throw new Error('graph sendMail 401');
}

// Courriel du code (Steve, 2026-10-08) : les codes partaient bien (« Envoyés » de
// etrak.portail@gmail.com) mais n'arrivaient pas, chez GRYB comme chez les concessionnaires,
// alors que les soumissions de la meme adresse arrivent. Un texte brut « votre code d'acces »
// avec un code et un lien ressemble a de l'hameconnage : mise en forme HTML comme les
// soumissions, sujet neutre, AUCUN lien ni adresse Web (la page du code reste ouverte).
function _courrielReset(nom, code, en) {
  var esc = function (t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  var L = en ? {
    sujet: 'e-Trak Portal — account activation',
    bonjour: 'Hello' + (nom ? ' ' + nom : '') + ',',
    intro: 'Here is the code to activate your e-Trak Portal account or choose a new password:',
    suite: 'Enter it on the portal screen where you asked for it, with the password of your choice. It is valid for 30 minutes.',
    pas: 'If you did not ask for it, you can ignore this message: your current password stays valid.',
    sig: 'The e-Trak team'
  } : {
    sujet: 'Portail e-Trak — activation de votre accès',
    bonjour: 'Bonjour' + (nom ? ' ' + nom : '') + ',',
    intro: 'Voici le code pour activer votre accès au Portail e-Trak ou choisir un nouveau mot de passe :',
    suite: 'Entrez-le dans l\'écran du portail où vous l\'avez demandé, avec le mot de passe de votre choix. Il est valable 30 minutes.',
    pas: 'Si vous n\'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valide.',
    sig: 'L\'équipe e-Trak'
  };
  var texte = L.bonjour + '\n\n' + L.intro + '\n\n' + code + '\n\n' + L.suite + '\n\n' + L.pas + '\n\n' + L.sig;
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;max-width:560px">' +
    '<div style="background:#0b5ba8;color:#fff;padding:12px 16px;font-size:16px;font-weight:bold">e-Trak</div>' +
    '<div style="padding:16px;border:1px solid #ddd;border-top:0">' +
    '<p>' + esc(L.bonjour) + '</p>' +
    '<p>' + esc(L.intro) + '</p>' +
    '<p style="font-size:26px;font-weight:bold;letter-spacing:6px;margin:18px 0">' + esc(code) + '</p>' +
    '<p>' + esc(L.suite) + '</p>' +
    '<p style="color:#666">' + esc(L.pas) + '</p>' +
    '<p>' + esc(L.sig) + '</p>' +
    '</div></div>';
  return { sujet: L.sujet, texte: texte, html: html };
}

// { action:'resetconfirm', email, code, newPassword } -> { ok, token, user } | { error }
function authResetConfirm(body) {
  var email = String(body.email || '').trim().toLowerCase();
  var cache = CacheService.getScriptCache(), cle = _resetCle(email);
  var brut = cache.get(cle), st = null;
  try { st = brut ? JSON.parse(brut) : null; } catch (e) { st = null; }
  if (!st) { Utilities.sleep(500); return { error: 'invalid code' }; }
  if (String(body.code || '').trim() !== st.c) {
    st.t++;
    if (st.t >= RESET_MAX_TRIES) cache.remove(cle); else cache.put(cle, JSON.stringify(st), RESET_TTL_S);
    Utilities.sleep(500);
    return { error: 'invalid code' };
  }
  if (!body.newPassword || String(body.newPassword).length < 4) return { error: 'password too short' };
  return _avecVerrou(function () {
    var users = _users();
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      if (_idsOf(u).indexOf(email) < 0) continue;
      if (u.active === false) return { error: 'invalid code' };
      u.password = String(body.newPassword);
      delete u.mustChangePassword;
      _writeUsers(users);
      cache.remove(cle);
      return { ok: true, token: _newSession(u), user: _publicUser(u) };
    }
    return { error: 'invalid code' };
  });
}

// Liste des utilisateurs pour un client authentifie.
// Roles admin (modifAccounts) : liste complete AVEC mots de passe (UI de gestion des comptes).
// Autres roles : liste SANS mots de passe (affichage noms/roles, vendeurEmail en soumission).
function authListUsers(body) {
  var auth = _authCheck(body);
  if (!auth.ok) return { error: 'authentication required' };
  var users = _users();
  return { users: auth.admin ? users : users.map(_publicUser) };
}

/* ===================== COMPTES PROTEGES (Super Admin, proprietaire) ===================== */
// Decision Jacquot, 2026-09-24/25. Le portail renvoie la liste COMPLETE des comptes a
// chaque sauvegarde ; l'interface cache et verrouille les comptes proteges, mais seul le
// serveur fait foi. Regles :
//  - Proprietaire (OWNER_EMAIL) : personne d'autre que lui ne le modifie ni ne le retire ;
//    lui-meme peut changer son nom et son mot de passe, jamais son role, son identifiant
//    ni son statut actif (pas de verrouillage par erreur).
//  - Super Admin : seul un Super Admin connecte (session, pas le PIN) peut en retirer un,
//    le retrograder, le modifier, ou promouvoir quelqu'un Super Admin.
// Un compte protege envoye par un appelant non autorise est remplace par la version
// stockee (restauration silencieuse : une page restee ouverte ne casse pas la sauvegarde
// d'un admin). Une promotion non autorisee est refusee.
var USERS_KEY = 'authorized_users_v2';
var OWNER_EMAIL = 'jcaron@gryb.com';

function _idsOf(u) {
  var ids = [];
  if (u && u.username) ids.push(String(u.username).toLowerCase());
  if (u && u.email) ids.push(String(u.email).toLowerCase());
  return ids;
}
function _isOwner(u) { return _idsOf(u).indexOf(OWNER_EMAIL) >= 0; }
function _copy(o) { return JSON.parse(JSON.stringify(o)); }

// auth = retour de _authCheck ; raw = liste envoyee (texte JSON ou tableau).
// -> { users, restored } | { error }
function _guardUsersSave(auth, raw) {
  var incoming;
  try { incoming = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch (e) { incoming = null; }
  if (!Array.isArray(incoming)) return { error: 'invalid users list' };

  var caller = auth && auth.user;
  var callerSuper = !!caller && caller.role === 'super_admin';
  var callerOwner = !!caller && _isOwner(caller);
  var stored = _users();
  var restored = 0;

  // Promotion Super Admin : reservee a un Super Admin
  if (!callerSuper) {
    var wasSuper = {};
    stored.forEach(function (s) { if (s.role === 'super_admin') _idsOf(s).forEach(function (id) { wasSuper[id] = true; }); });
    for (var i = 0; i < incoming.length; i++) {
      var u = incoming[i];
      if (u && u.role === 'super_admin' && !_idsOf(u).some(function (id) { return wasSuper[id]; })) {
        return { error: 'super_admin required' };
      }
    }
  }

  var out = incoming.slice();
  stored.forEach(function (s) {
    var owner = _isOwner(s);
    if (!owner && s.role !== 'super_admin') return;          // compte ordinaire
    if (!owner && callerSuper) return;                        // Super Admin gere par un Super Admin

    // Retire TOUTES les entrees qui portent son identifiant (aussi un doublon glisse
    // devant lui : _findUser prend la premiere correspondance au login).
    var ids = _idsOf(s), pos = -1, sent = null;
    for (var j = out.length - 1; j >= 0; j--) {
      var hit = _idsOf(out[j]).some(function (id) { return ids.indexOf(id) >= 0; });
      if (hit) { if (!sent) sent = out[j]; pos = j; out.splice(j, 1); }
    }
    var keep;
    if (owner && callerOwner && sent) {
      keep = _copy(sent);                                     // ses propres retouches
      keep.username = s.username; keep.email = s.email; keep.role = s.role;
      if (s.active === undefined) delete keep.active; else keep.active = s.active;
    } else {
      keep = _copy(s);
    }
    if (JSON.stringify(keep) !== JSON.stringify(sent)) restored++;
    if (pos < 0) out.push(keep); else out.splice(pos, 0, keep);
  });
  if (restored) Logger.log('_guardUsersSave : ' + restored + ' compte(s) protege(s) restaure(s)');

  // Jamais plus d'un compte retire par sauvegarde (incident du 2026-10-01 : une page Admin
  // dont la liste n'avait pas charge a renvoye un seul compte et efface tous les autres).
  // La page supprime un compte a la fois ; une liste qui en perd davantage est tronquee.
  var restants = {};
  out.forEach(function (u) { _idsOf(u).forEach(function (id) { restants[id] = true; }); });
  var perdus = stored.filter(function (s) {
    return !_idsOf(s).some(function (id) { return restants[id]; });
  });
  if (perdus.length > 1) {
    Logger.log('_guardUsersSave : refus, la liste retirerait ' + perdus.length + ' comptes');
    return { error: 'users list would remove ' + perdus.length + ' accounts' };
  }
  return { users: out, restored: restored };
}

/* ===================== AJOUT D'USAGERS DELEGUE (hors admins) ===================== */
// Permission « Ajout usagers » (addUsers) : un role non admin peut CREER des comptes
// Dealer / Distributeur, puis gerer UNIQUEMENT les comptes qu'il a lui-meme crees
// (createdBy). Il ne touche jamais aux autres comptes, ni au sien, et ne peut
// attribuer aucun autre role. Tout est verifie ici : la page n'est pas une barriere.
// Decision Steve, 2026-09-24 : roles Dealer + Distributeur, vendeur choisi dans la
// liste des vendeurs, gestion (modifier / desactiver / reinitialiser) de ses comptes.
var DELEGATED_ROLES = ['dealer', 'distributeur'];
var ADDUSERS_DEFAULT_ROLES = ['vente_externe'];   // tant que la permission n'a pas ete touchee dans l'UI

function _canAddUsers(role) {
  if (_isAdminRole(role)) return true;
  var perms = _permsForRole(role);
  if (perms && perms.addUsers !== undefined) return !!perms.addUsers;
  return ADDUSERS_DEFAULT_ROLES.indexOf(role) >= 0;
}

// Session -> compte appelant (role relu dans authorized_users_v2), ou null
function _delegCaller(body) {
  var sess = _getSession(body.token) || _getSession(body.pin);
  if (!sess) return null;
  var u = _findUser(sess.u);
  if (!u || u.active === false || !_canAddUsers(u.role)) return null;
  return u;
}

function _uname(u) { return String((u && (u.username || u.email)) || '').toLowerCase(); }

// Meme jeu de caracteres que le frontend (sans O/0/I/l/1), aleatoire via UUID
function _tempPassword() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var out = '';
  for (var i = 0; i < 10; i++) out += chars.charAt(parseInt(hex.substr(i * 2, 2), 16) % chars.length);
  return out;
}

function _vendeurValide(email) {
  if (!email) return true;
  try {
    var list = JSON.parse(PROPS.getProperty('vendeurs_list') || '[]');
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].email || '').toLowerCase() === String(email).toLowerCase()) return true;
    }
  } catch (e) {}
  return false;
}

function _avecVerrou(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// { action:'adduser', token, name, email, role, vendeurEmail } -> { ok, user, tempPassword }
function userAdd(body) {
  var me = _delegCaller(body);
  if (!me) return { error: 'permission denied' };
  var name = String(body.name || '').trim();
  var email = String(body.email || '').trim().toLowerCase();
  var role = String(body.role || '');
  var vend = String(body.vendeurEmail || '').trim().toLowerCase();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'name and valid email required' };
  if (DELEGATED_ROLES.indexOf(role) < 0) return { error: 'role not allowed' };
  // Vendeur associe obligatoire pour tout client (decision Steve, 2026-09-24)
  if (!vend) return { error: 'vendeur required' };
  if (!_vendeurValide(vend)) return { error: 'unknown vendeur' };
  return _avecVerrou(function () {
    if (_findUser(email)) return { error: 'user exists' };
    var users = _users();
    var pwd = _tempPassword();
    var nu = { username: email, email: email, password: pwd, role: role, name: name, active: true,
               mustChangePassword: true, createdBy: _uname(me), createdAt: new Date().toISOString() };
    if (vend) nu.vendeurEmail = vend;
    users.push(nu);
    _writeUsers(users);
    return { ok: true, user: _publicUser(nu), tempPassword: pwd };
  });
}

// Un vendeur gere un client qu'il a cree OU dont il est le vendeur associe (vendeurEmail
// = son courriel de connexion). Decision Steve, 2026-09-24.
function _clientGerable(u, moi) {
  return String(u.createdBy || '').toLowerCase() === moi ||
         String(u.vendeurEmail || '').toLowerCase() === moi;
}

/* ---- Statistiques d'utilisation (demande de Steve, accord de Jacquot, 2026-12-22) ----
 * Par CLIENT (dealer, distributeur) et par mois : jours d'utilisation, soumissions generees,
 * machines soumissionnees. Rien sur les comptes internes ; aucun nom de client final, aucune
 * machine, aucun montant. Un vendeur ne recoit que les chiffres de SES clients (userListMine).
 * Cle usage_<courriel nettoye> = { "2026-12": [jours, soumissions, machines, detail] }, ou
 * « jours » est un masque de bits (bit 0 = le 1er du mois) et « detail » = { "22": [soumissions,
 * machines] } par jour, garde 5 mois pour les periodes glissantes (30 et 90 derniers jours,
 * Steve 2026-12-22 : un mois civil repartait de zero chaque 1er). 13 mois gardes : compact,
 * pour menager le quota de 500 Ko. Cles reservees : ni lisibles ni modifiables par get / save. */
var USAGE_PREFIX = 'usage_';
var USAGE_MOIS = 13;
function _isUsageKey(key) { return String(key || '').indexOf(USAGE_PREFIX) === 0; }
function _courrielCle(u) { return _uname(u).replace(/[^a-z0-9]/g, '_'); }

// Detail par jour d'un mois. Entree d'avant le detail (22 decembre 2026) : son total est
// attribue a son dernier jour d'utilisation.
function _detailUsage(e) {
  if (e[3]) return e[3];
  var d = {};
  if (e[1]) { var j = 31; while (j > 1 && !(e[0] & (1 << (j - 1)))) j--; d[j] = [e[1], e[2]]; }
  return d;
}

function _noterUsage(u, champ, n, jour) {
  var cle = USAGE_PREFIX + _courrielCle(u);
  var d = Utilities.formatDate(new Date(), 'America/Toronto', 'yyyy-MM-dd'), mois = d.slice(0, 7);
  var bit = 1 << (parseInt(d.slice(8, 10), 10) - 1);
  var lire = function () { try { return JSON.parse(PROPS.getProperty(cle) || '{}') || {}; } catch (e) { return {}; } };
  // Journee deja comptee : rien a ecrire (un battement arrive toutes les 10 minutes)
  if (jour) { var deja = lire()[mois]; if (deja && (deja[0] & bit)) return; }
  _avecVerrou(function () {
    var log = lire(), e = log[mois] || [0, 0, 0];
    if (champ) {
      var det = _detailUsage(e), j = parseInt(d.slice(8, 10), 10), x = det[j] || [0, 0];
      det[j] = [x[0] + 1, x[1] + n]; e[3] = det;
      e[1] += 1; e[2] += n;
    }
    e[0] |= bit;
    log[mois] = e;
    var cles = Object.keys(log).sort().reverse();
    cles.slice(USAGE_MOIS).forEach(function (k) { delete log[k]; });
    cles.slice(5, USAGE_MOIS).forEach(function (k) { log[k] = log[k].slice(0, 3); });
    PROPS.setProperty(cle, JSON.stringify(log));
  });
}

// Un onglet laisse ouvert bat toute la nuit : la journee ne compte que s'il y a eu une
// vraie interaction depuis le battement precedent (10 min, plus 5 min de marge).
function _noterVisite(u, valeur) {
  try {
    if (!u || DELEGATED_ROLES.indexOf(u.role) < 0) return;
    var t = new Date(JSON.parse(valeur).lastActivity).getTime();
    if (isNaN(t) || Math.abs(Date.now() - t) > 15 * 60 * 1000) return;
    _noterUsage(u, false, 0, true);
  } catch (e) { Logger.log('_noterVisite : ' + e); }   // jamais bloquant pour la page
}

// { action:'logsoumission', token, machines } -> { ok }
// La page le signale quand une demande est preparee. Le courriel part de la boite du client :
// le portail ne sait pas s'il a ete envoye, d'ou « soumissions GENEREES ».
function logSoumission(body) {
  var sess = _getSession(body.token);
  var u = sess ? _findUser(sess.u) : null;
  if (!u || u.active === false) return { error: 'authentication required' };
  if (DELEGATED_ROLES.indexOf(u.role) < 0) return { ok: true, compte: false };
  var n = Math.floor(Number(body.machines));
  _noterUsage(u, true, n >= 1 ? Math.min(n, 999) : 1, false);
  return { ok: true, compte: true };
}

// Chiffres d'un compte : 30 derniers jours, les 30 d'avant (tendance), 90 derniers jours.
function _statsUsage(u, all) {
  var last = null, log = {};
  try {
    var a = all['user_active_' + _courrielCle(u)];
    if (a) { var o = null; try { o = JSON.parse(a); } catch (e) {} last = (o && typeof o === 'object') ? (o.lastActivity || o.lastPing || null) : a; }
  } catch (e2) {}
  try { log = JSON.parse(all[USAGE_PREFIX + _courrielCle(u)] || '{}') || {}; } catch (e3) {}
  // Jours de calendrier a Toronto, aujourd'hui compris ; de = 0 -> aujourd'hui
  var auj = Date.parse(Utilities.formatDate(new Date(), 'America/Toronto', 'yyyy-MM-dd') + 'T12:00:00Z');
  var somme = function (de, a) {
    var r = { jours: 0, soum: 0, mach: 0 };
    for (var i = de; i < a; i++) {
      var d = new Date(auj - i * 86400000).toISOString(), e = log[d.slice(0, 7)], j = parseInt(d.slice(8, 10), 10);
      if (!e) continue;
      if (e[0] & (1 << (j - 1))) r.jours++;
      var x = _detailUsage(e)[j];
      if (x) { r.soum += x[0]; r.mach += x[1]; }
    }
    return r;
  };
  var j30 = somme(0, 30), j90 = somme(0, 90);
  // mois / trois : memes valeurs, pour les pages restees ouvertes sur l'ancienne version
  return { last: last, j30: j30, p30: somme(30, 60), j90: j90, mois: j30, trois: j90 };
}

// { action:'listmyusers', token } -> { users: [ tous les Dealers / Distributeurs, sans mot de passe ] }
// Decision Steve, 2026-09-24 : liste complete des clients en consultation ; « mine » = gerable
// par l'appelant (_clientGerable), seuls ceux-la sont modifiables (verifie dans userUpdateMine).
function userListMine(body) {
  var me = _delegCaller(body);
  if (!me) return { error: 'permission denied' };
  var moi = _uname(me), admin = _isAdminRole(me.role), all = PROPS.getProperties();
  return { users: _users().filter(function (u) { return DELEGATED_ROLES.indexOf(u.role) >= 0; }).map(function (u) {
    var p = _publicUser(u);
    p.mine = _clientGerable(u, moi);
    // Statistiques : ses clients seulement (decision Steve, 2026-12-22) ; un admin voit tout.
    if (p.mine || admin) p.stats = _statsUsage(u, all);
    return p;
  }) };
}

// { action:'getusage', token } -> { users: [{ name, email, role, active, createdAt, client,
//   vendeur, stats }] } — ADMIN seulement (page Administration, demande de Steve 2026-12-22).
// Tous les comptes ; pour l'equipe, la derniere activite seulement (deja visible dans la
// liste des comptes), ses jours et soumissions ne sont pas comptes.
function getUsage(body) {
  var sess = _getSession(body.token);
  var me = sess ? _findUser(sess.u) : null;
  if (!me || me.active === false) return { error: 'authentication required' };
  if (!_isAdminRole(me.role)) return { error: 'permission denied' };
  var all = PROPS.getProperties(), noms = {};
  try { (JSON.parse(all['vendeurs_list'] || '[]') || []).forEach(function (v) { noms[String(v.email || '').toLowerCase()] = v.name; }); } catch (e) {}
  return { users: _users().filter(function (u) {
    return u.role !== 'super_admin' || me.role === 'super_admin';   // meme regle que la liste des comptes
  }).map(function (u) {
    var client = DELEGATED_ROLES.indexOf(u.role) >= 0, s = _statsUsage(u, all);
    var v = String(u.vendeurEmail || '').toLowerCase();
    return { name: u.name || '', email: u.email || u.username || '', role: u.role, active: u.active !== false,
             createdAt: u.createdAt || null, client: client, vendeur: client ? (noms[v] || v) : '',
             stats: client ? s : { last: s.last } };
  }) };
}

// { action:'updatemyuser', token, email, name?, role?, vendeurEmail?, active?, resetPassword? }
function userUpdateMine(body) {
  var me = _delegCaller(body);
  if (!me) return { error: 'permission denied' };
  var moi = _uname(me);
  var cible = String(body.email || '').trim().toLowerCase();
  return _avecVerrou(function () {
    var users = _users(), u = null;
    for (var i = 0; i < users.length; i++) { if (_uname(users[i]) === cible) { u = users[i]; break; } }
    if (!u) return { error: 'user not found' };
    if (!_clientGerable(u, moi) || _uname(u) === moi) return { error: 'not your user' };
    if (DELEGATED_ROLES.indexOf(u.role) < 0) return { error: 'role not allowed' };
    if (body.name !== undefined) {
      var n = String(body.name).trim(); if (!n) return { error: 'name required' }; u.name = n;
    }
    if (body.role !== undefined) {
      if (DELEGATED_ROLES.indexOf(String(body.role)) < 0) return { error: 'role not allowed' };
      u.role = String(body.role);
    }
    if (body.vendeurEmail !== undefined) {
      var v = String(body.vendeurEmail || '').trim().toLowerCase();
      if (!_vendeurValide(v)) return { error: 'unknown vendeur' };
      if (v) u.vendeurEmail = v; else delete u.vendeurEmail;
    }
    // Vendeur associe obligatoire : un client sans vendeur doit en recevoir un pour etre
    // enregistre (rien n'est ecrit tant que ce n'est pas le cas)
    if (!u.vendeurEmail) return { error: 'vendeur required' };
    if (body.active !== undefined) u.active = !!body.active;
    var pwd = null;
    if (body.resetPassword) { pwd = _tempPassword(); u.password = pwd; u.mustChangePassword = true; }
    u.updatedBy = moi; u.updatedAt = new Date().toISOString();
    _writeUsers(users);
    var out = { ok: true, user: _publicUser(u) };
    if (pwd) out.tempPassword = pwd;
    return out;
  });
}

/* ============================ INVENTAIRE (Epicor) ============================ */
// Photo de la quantite en main (Epicor, societe ETRAK, entrepot ETRAK) des pieces
// du portail. Ecrite par scripts/sync_inventaire_epicor.py via
// { action:'save', key:'inventory_etrak', value, pin } — cle dans SENSITIVE_KEYS :
// jamais lisible par le GET public, ecriture admin/PIN seulement.
// Valeur : { updated: ISO, company, warehouse, qty: { "<PN>": <quantite en main> } }
var INVENTORY_KEY = 'inventory_etrak';
// Roles autorises tant que la permission n'a jamais ete touchee dans l'UI admin
// (roles_permissions sans inventoryAccess). Decision Steve, 2026-09-23.
var INVENTORY_DEFAULT_ROLES = ['administrateur', 'vente_interne', 'vente_externe'];

function _canSeeInventory(role) {
  if (role === 'super_admin') return true;
  var perms = _permsForRole(role);
  if (perms && perms.inventoryAccess !== undefined) return !!perms.inventoryAccess;
  return INVENTORY_DEFAULT_ROLES.indexOf(role) >= 0;
}

// { action:'getinventory', token } -> { ok, inventory } | { error }
// Le role est relu dans authorized_users_v2 (pas celui fige dans la session) :
// un compte retrograde perd l'acces tout de suite.
function getInventory(body) {
  var sess = _getSession(body.token) || _getSession(body.pin);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_canSeeInventory(user.role)) return { error: 'forbidden' };
  var raw = PROPS.getProperty(INVENTORY_KEY);
  if (!raw) return { ok: true, inventory: null };
  try { return { ok: true, inventory: JSON.parse(raw) }; }
  catch (e) { return { error: 'inventory unreadable' }; }
}

/* ============================ LISTE DE PRIX ============================ */
// Decision Jacquot, 2026-09-25 : les prix ne sont plus publies sur le site (l'ancien
// data/prices.json se telechargeait sans connexion, et l'acces invite ?guest=1 les
// montrait sans mot de passe). Ils vivent ici, en Script Properties, et ne sortent
// que vers une VRAIE session dont le role a acces a la Soumission. L'invite du code
// QR n'a pas de session serveur : il ne recoit jamais un prix.
// Liste maitresse : SharePoint E-Trak Production > General > _Portail e-Trak.
// Publiee par scripts/publier_prix.py (PIN). Valeur = { "<PN>": { item, install,
// installCode } } ; decoupee en tranches (limite de 9 Ko par propriete).
// Chaque remise est comptee par compte (prices_log) : si une liste circule, on sait
// qui l'a obtenue et quand.
var PRICES_PREFIX = 'price_list_';          // price_list_n = nb de tranches, price_list_0..
var PRICES_LOG_KEY = 'price_list_log';
var PRICES_CHUNK = 8000;
var SOUMISSION_DEFAULT_ROLES = ['administrateur', 'vente_interne', 'vente_externe',
                                'distributeur', 'dealer'];

function _isPriceKey(key) { return String(key || '').indexOf(PRICES_PREFIX) === 0; }

function _canSeePrices(role) {
  if (role === 'super_admin') return true;
  var perms = _permsForRole(role);
  if (perms && perms.soumissionAccess !== undefined) return !!perms.soumissionAccess;
  return SOUMISSION_DEFAULT_ROLES.indexOf(role) >= 0;
}

function _readPrices() {
  var n = parseInt(PROPS.getProperty(PRICES_PREFIX + 'n') || '0', 10);
  if (!n) return null;
  var raw = '';
  for (var i = 0; i < n; i++) raw += (PROPS.getProperty(PRICES_PREFIX + i) || '');
  return JSON.parse(raw);
}

// Compte par utilisateur : { "<courriel>": { n, first, last } }. Borne a 150 comptes
// (les plus anciens sortent) pour rester sous la limite d'une propriete.
function _logPrices(uname) {
  try {
    var log = JSON.parse(PROPS.getProperty(PRICES_LOG_KEY) || '{}');
    var now = new Date().toISOString();
    var e = log[uname] || { n: 0, first: now };
    e.n++; e.last = now; log[uname] = e;
    var keys = Object.keys(log);
    if (keys.length > 150) {
      keys.sort(function (a, b) { return String(log[a].last).localeCompare(String(log[b].last)); });
      for (var i = 0; i < keys.length - 150; i++) delete log[keys[i]];
    }
    PROPS.setProperty(PRICES_LOG_KEY, JSON.stringify(log));
  } catch (err) { Logger.log('_logPrices : ' + err); }
}

// { action:'getprices', token } -> { ok, prices } | { error }
// Role relu dans authorized_users_v2 a chaque appel (un compte retrograde ou
// desactive perd l'acces tout de suite). Le PIN ne donne PAS les prix : les scripts
// qui ont besoin des codes lisent data/price-codes.json (sans montants).
function getPrices(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_canSeePrices(user.role)) return { error: 'forbidden' };
  var prices;
  try { prices = _readPrices(); } catch (e) { return { error: 'prices unreadable' }; }
  _avecVerrou(function () { _logPrices(_uname(user)); });
  return { ok: true, prices: prices || {} };
}

// { action:'setprices', prices, pin|token admin } -> { ok, codes, chunks }
function setPrices(body) {
  var auth = _authCheck(body);
  if (!auth.ok || !auth.admin) return { error: 'admin role required' };
  var p = body.prices;
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = null; } }
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { error: 'invalid prices' };
  var codes = Object.keys(p);
  if (!codes.length) return { error: 'invalid prices' };
  for (var i = 0; i < codes.length; i++) {
    var v = p[codes[i]];
    if (!v || typeof v !== 'object') return { error: 'invalid price for ' + codes[i] };
    var okNum = function (x) { return x === null || x === undefined || typeof x === 'number'; };
    if (!okNum(v.item) || !okNum(v.install)) return { error: 'invalid price for ' + codes[i] };
  }
  var raw = JSON.stringify(p);
  return _avecVerrou(function () {
    var old = parseInt(PROPS.getProperty(PRICES_PREFIX + 'n') || '0', 10);
    var n = Math.ceil(raw.length / PRICES_CHUNK);
    for (var j = 0; j < n; j++) PROPS.setProperty(PRICES_PREFIX + j, raw.substr(j * PRICES_CHUNK, PRICES_CHUNK));
    for (var k = n; k < old; k++) PROPS.deleteProperty(PRICES_PREFIX + k);
    PROPS.setProperty(PRICES_PREFIX + 'n', String(n));
    PROPS.setProperty(PRICES_PREFIX + 'updated', new Date().toISOString());
    return { ok: true, codes: codes.length, chunks: n };
  });
}

// { action:'getpriceslog', pin|token admin } -> { ok, log, updated }
function getPricesLog(body) {
  var auth = _authCheck(body);
  if (!auth.ok || !auth.admin) return { error: 'admin role required' };
  var log = {};
  try { log = JSON.parse(PROPS.getProperty(PRICES_LOG_KEY) || '{}'); } catch (e) {}
  return { ok: true, log: log, updated: PROPS.getProperty(PRICES_PREFIX + 'updated') || null };
}

/* ============================ CEDULE DES TECHNICIENS ============================ */
// Decision Jacquot, 2026-09-25. Grille Ouvert / Ferme par demi-journee (AM 7 h 30-12 h,
// PM 12 h-16 h 30), lundi a vendredi, 4 semaines, lue dans ProgressionLive. AUCUN client,
// aucune ville, aucun detail de tache : la reponse ne porte que des booleens.
//  - Techniciens : ressources humaines actives dont le nom ne commence PAS par « _ »
//    (convention ProgressionLive : « _A Planifier », « _HOLD »... sont des files
//    d'attente), moins CEDULE_EXCLUS. Le type ProgressionLive n'est pas fiable (Michel
//    Landry est « Employe », « _HOLD » est « Technicien »).
//  - Ferme une case : toute tache du technicien (ou dont il est aide) qui chevauche la
//    demi-journee, sauf les taches annulees et les feuilles de temps. Un conge est une
//    tache : il ferme ses cases. La duree n'est jamais prolongee au-dela de l'inscrit.
//  - Visible par les roles internes seulement (pas dealer, distributeur ni invite).
// Cle : Script Property PROGRESSIONLIVE_API_KEY (cle de Jacquot, droits admin dans
// ProgressionLive). ⚠️ Cette fonction ne fait QUE deux lectures fixes (hr/list,
// task/list) : rien de ce qu'envoie le portail n'est relaye a ProgressionLive.
var PL_BASE = 'https://ecotrakindustrie.progressionlive.com/server/rest';
var CEDULE_ROLES = ['super_admin', 'administrateur', 'vente_interne', 'vente_externe',
                    'technicien', 'ingenierie'];
// Depuis le 2026-09-30 (decision Jacquot), l'acces se regle dans le tableau des
// permissions (ceduleAccess, savAccess) : CEDULE_ROLES n'est plus que la liste par
// defaut, tant que la permission n'a jamais ete reglee pour un role.
// Les roles externes n'y ont JAMAIS acces, meme coches : la cedule nomme les techniciens,
// la liste SAV porte les clients et les courriels internes.
// Installateur = sous-traitant externe (Steve, 2026-10-29) : verrouille comme dealer et
// distributeur (Cedule, SAV, Valider diag, Preparation des jobs) ; Soutien technique selon
// sa case, signale « compte externe » dans les avis.
var ROLES_EXTERNES = ['dealer', 'distributeur', 'installateur'];
function _roleHasAccess(role, perm, defaults) {
  if (role === 'super_admin') return true;
  if (ROLES_EXTERNES.indexOf(role) >= 0) return false;
  var perms = _permsForRole(role);
  if (perms && perms[perm] !== undefined) return !!perms[perm];
  return defaults.indexOf(role) >= 0;
}
var CEDULE_EXCLUS = ['autre tech'];                  // noms (minuscules) a ne pas afficher
var CEDULE_TYPES_IGNORES = ['feuille de temps'];
var CEDULE_ETATS_IGNORES = ['annulé', 'annule'];
var CEDULE_TZ = 'America/Toronto';
var CEDULE_AM = [450, 720], CEDULE_PM = [720, 990];  // minutes depuis minuit
var CEDULE_JOURS = 28;
var CEDULE_CACHE_S = 900;                            // 15 min
// ProgressionLive filtre task/list sur le DEBUT de la tache (rv). Un conge d'une semaine
// commence lundi n'etait donc plus lu des le mercredi : Michel paraissait libre alors qu'il
// etait en conge (CONGE024659, lundi 2026-11-09 7 h, PT120H ; vu par Steve le 2026-11-12).
// On relit les taches commencees jusqu'a 31 jours avant aujourd'hui.
var CEDULE_RECUL_JOURS = 31;

function _plGet(path, params) {
  var key = PROPS.getProperty('PROGRESSIONLIVE_API_KEY');
  if (!key) throw new Error('cle ProgressionLive absente');
  var q = [];
  for (var k in params) q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
  var r = UrlFetchApp.fetch(PL_BASE + path + (q.length ? '?' + q.join('&') : ''), {
    method: 'get', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }
  });
  if (r.getResponseCode() !== 200) throw new Error('ProgressionLive HTTP ' + r.getResponseCode());
  var d = JSON.parse(r.getContentText());
  return Array.isArray(d) ? d : (d.list || d.items || d.data || []);
}

// Toutes les pages (500 par appel)
function _plListe(path, params) {
  var out = [], start = 0;
  for (var guard = 0; guard < 20; guard++) {
    params.maxResults = 500; params.startResult = start;
    var page = _plGet(path, params);
    out = out.concat(page);
    if (page.length < 500) break;
    start += 500;
  }
  return out;
}

// « 2026-10-03T07:30:00-04 » -> Date (le decalage sans minutes n'est pas ISO)
function _plDate(s) {
  if (!s) return null;
  var t = String(s).replace(/([+-]\d{2})$/, '$1:00');
  var d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

// « PT4H30M », « P1DT2H » -> millisecondes
function _plDuree(s) {
  var m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(s || ''));
  if (!m) return 0;
  return ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) * 1000;
}

function _norm(s) { return String(s || '').toLowerCase().trim(); }
function _labelDe(o) { return o && typeof o === 'object' ? (o.label || '') : String(o || ''); }

// Jour local « yyyy-MM-dd » et minutes depuis minuit, dans le fuseau de l'entreprise
function _local(d) {
  var s = Utilities.formatDate(d, CEDULE_TZ, "yyyy-MM-dd HH:mm");
  return { jour: s.slice(0, 10), min: parseInt(s.slice(11, 13), 10) * 60 + parseInt(s.slice(14, 16), 10) };
}

function _jourSuivant(j) {
  var d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function _calculCedule(maintenant) {
  // Samedi et dimanche inclus depuis le 2026-10-27 (demande de Jacquot). Avant, les deux
  // jours etaient filtres ici : une tache planifiee la fin de semaine tombait dans le vide
  // (voir « hors periode » plus bas) et le technicien paraissait disponible le lundi sans
  // que rien ne signale qu'il avait travaille. CEDULE_JOURS compte des jours CIVILS, donc
  // passer de 5/7 a 7/7 ne reduit pas le nombre de semaines couvertes : 28 jours = 4 semaines.
  var j0 = _local(maintenant).jour, jours = [], j = j0;
  for (var i = 0; i < CEDULE_JOURS; i++) { jours.push(j); j = _jourSuivant(j); }
  var jFin = j;                                       // exclu

  var techs = [], parId = {};
  _plListe('/hr/list', { removed: 'false', onlyFieldsToInclude: 'id,label' }).forEach(function (h) {
    var nom = String(h.label || '').trim();
    if (!nom || nom.charAt(0) === '_' || CEDULE_EXCLUS.indexOf(_norm(nom)) >= 0) return;
    var t = { nom: nom, cases: {} };
    jours.forEach(function (jj) { t.cases[jj] = [false, false]; });
    techs.push(t); parId[String(h.id)] = t;
  });

  // On remonte de CEDULE_RECUL_JOURS : une tache commencee avant aujourd'hui (conge d'une
  // semaine, depart de plusieurs jours) peut deborder sur la periode affichee.
  var debut = Utilities.formatDate(new Date(maintenant.getTime() - CEDULE_RECUL_JOURS * 86400000), CEDULE_TZ, 'yyyy-MM-dd');
  var taches = _plListe('/task/list', { rv: debut + ',' + jFin,
    onlyFieldsToInclude: 'rv,duration,humanResource,helpers,currentState,type' });

  taches.forEach(function (t) {
    if (CEDULE_TYPES_IGNORES.indexOf(_norm(_labelDe(t.type))) >= 0) return;
    if (CEDULE_ETATS_IGNORES.indexOf(_norm(_labelDe(t.currentState))) >= 0) return;
    var s = _plDate(t.rv);
    var dur = _plDuree(t.duration);
    if (!s || dur <= 0) return;
    var qui = [];
    if (t.humanResource && parId[String(t.humanResource.id)]) qui.push(parId[String(t.humanResource.id)]);
    (t.helpers || []).forEach(function (h) { if (h && parId[String(h.id)]) qui.push(parId[String(h.id)]); });
    if (!qui.length) return;
    var a = _local(s), z = _local(new Date(s.getTime() + dur));
    for (var jj = a.jour, n = 0; jj <= z.jour && n < 60; jj = _jourSuivant(jj), n++) {
      var m0 = (jj === a.jour) ? a.min : 0, m1 = (jj === z.jour) ? z.min : 1440;
      var am = m0 < CEDULE_AM[1] && m1 > CEDULE_AM[0];
      var pm = m0 < CEDULE_PM[1] && m1 > CEDULE_PM[0];
      qui.forEach(function (tech) {
        var c = tech.cases[jj];
        if (!c) return;                               // hors periode
        if (am) c[0] = true;
        if (pm) c[1] = true;
      });
    }
  });

  techs.sort(function (x, y) { return x.nom.localeCompare(y.nom, 'fr'); });
  // Les bornes AM/PM partent avec la cedule (2026-11-04). Avant, la legende de la page
  // les ecrivait en dur dans la traduction ced.legend_hours pendant que le serveur les
  // decidait ici : deux sources de verite, et une legende qui aurait menti en silence le
  // jour ou on ajuste CEDULE_AM ou CEDULE_PM. En minutes depuis minuit ; c'est la page
  // qui met en forme, parce que le format differe en francais et en anglais.
  return { genere: maintenant.toISOString(), jours: jours, techs: techs,
           heures: { am: CEDULE_AM, pm: CEDULE_PM } };
}

// { action:'getcedule', token } -> { ok, cedule:{ genere, jours[], techs[{nom, cases{jour:[AM,PM]}}] } }
// true = FERME. Role relu a chaque appel ; resultat en cache 15 min pour tout le monde
// (il ne depend pas de l'appelant).
function getCedule(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_roleHasAccess(user.role, 'ceduleAccess', CEDULE_ROLES)) return { error: 'forbidden' };
  // Cle bumpee a _v4 le 2026-11-12 (recul de 31 jours), a _v3 le 2026-11-04 (bornes AM/PM dans la cedule), _v2 le 2026-10-27
  // avec l'ajout du samedi et du dimanche. La regle est la meme a chaque fois : sinon le
  // cache de 15 min aurait continue a servir l'ancienne cedule, sans les deux colonnes,
  // apres le redeploiement.
  var cache = CacheService.getScriptCache();
  var hit = cache.get('cedule_v4');
  if (hit) { try { return { ok: true, cedule: JSON.parse(hit) }; } catch (e) {} }
  var ced;
  try { ced = _calculCedule(new Date()); }
  catch (err) { Logger.log('getCedule : ' + err); return { error: 'cedule unavailable' }; }
  try { cache.put('cedule_v4', JSON.stringify(ced), CEDULE_CACHE_S); } catch (e) {}
  return { ok: true, cedule: ced };
}

/* ============================ PREPARATION DES JOBS (ProgressionLive) ============================ */
// Decision Jacquot, 2026-10-15 : aider Luna (coordination ventes / techniciens) a completer
// les jobs dans ProgressionLive avant le depart du technicien. Pour chaque Installation et
// chaque SAV a venir et non terminee, trois controles :
//   - commande    : au moins un PDF joint a la job (la commande officielle) ;
//   - contact     : « Contact sur place » porte un nom ET un telephone de 10 chiffres
//                   (l'equipe y ecrit « Prenom Nom 819-555-1234 ». Le champ « Numero
//                   contact » n'est PAS un telephone : il porte « 43854 - 12539 ») ;
//   - noCommande  : # de commande e-Trak, le 2e numero de « Numero contact » (12539 dans
//                   « 43854 - 12539 », comme le PDF O12539.pdf). Demande de Luna, choix de
//                   Jacquot 2026-10-15 : notre commande, pas le bon de commande du client.
//   - confirme    : case « Confirmer client » cochee (« true »). Sert au rappel de la veille
//                   (scripts/recap_prep_jobs.py, decision Jacquot 2026-10-15) ; pas un
//                   verdict de completude.
//   - aCorriger   : champs mal remplis (voyant, decision Jacquot 2026-10-15) : codes
//                   seulement, jamais le contenu. 'bc_tel' = « Bon de commande » contient
//                   un telephone ecrit avec separateurs (un # de bon de 10 chiffres colles
//                   n'est pas vise) ; 'bc_texte' = « Bon de commande » sans aucun chiffre
//                   (un nom) ; 'nc_texte' = « Numero contact » contient des lettres
//                   (« SANS FRAIS ») ; 'nc_absent' = Installation sans # de commande e-Trak
//                   dans « Numero contact » (normal sur un SAV, donc pas signale).
//   - emplacement : champ Emplacement (onglet General) rempli.
//   - lignes      : l'onglet Facture (itemList) porte au moins une ligne (decision Jacquot,
//                   2026-10-20). Un booleen seulement : jamais un montant ni le libelle
//                   d'une ligne. Un SAV n'est pas juge (regle cote page, comme la commande) :
//                   sur 90 jours, aucun SAV facture n'avait de ligne.
// Acces : QUATRE personnes nommees, pas un role (Jacquot, Luna, Kevin Berube, Steve
// Martineau). La Script Property PREP_JOBS_USERS (courriels separes par des virgules)
// remplace la liste par defaut sans redeploiement. Dealers et distributeurs : jamais.
// Sortie (liste blanche) : code, type, date, technicien, client, emplacement et ville, etat,
// # de commande e-Trak, verdicts. JAMAIS le telephone, l'adresse, le GPS ni le contenu des pieces jointes.
// Une seule lecture fixe (task/list), en GET : rien de ce qu'envoie le portail n'est relaye.
var PREP_JOBS_DEFAUT = ['jcaron@gryb.com', 'dluna@e-trak.ca', 'k.berube@e-trak.ca', 'steve@gryb.ca'];
var PREP_JOBS_TYPES = ['installation', 'sav'];
var PREP_JOBS_JOURS = 30;
var PREP_JOBS_CACHE_S = 600;                          // 10 min

function _prepJobsAdmis(user) {
  if (!user || ROLES_EXTERNES.indexOf(user.role) >= 0) return false;
  // Colonne « Prep. jobs » du tableau des permissions (2026-11-03) : un role coche y a acces,
  // en plus des personnes nommees. Defaut : aucun role (Super Admin toujours).
  if (_roleHasAccess(user.role, 'prepJobsAccess', [])) return true;
  var liste = String(PROPS.getProperty('PREP_JOBS_USERS') || PREP_JOBS_DEFAUT.join(','))
    .toLowerCase().split(',').map(function (s) { return s.trim(); });
  return _idsOf(user).some(function (id) { return liste.indexOf(id) >= 0; });
}

// Champ personnalise : la liste le rend « bloc.champ » a plat ; on accepte aussi l'imbrique.
function _plProp(P, bloc, champ) {
  if (!P) return '';
  var v = P[bloc + '.' + champ];
  if (v === undefined && P[bloc] && typeof P[bloc] === 'object') v = P[bloc][champ];
  return v === null || v === undefined ? '' : String(v);
}

// « 43854 - 12539 » -> « 12539 » ; « 43959 », « 44373 - », « SANS FRAIS » -> ''
function _noCommandeEtrak(s) {
  var m = /\d\s*-\s*(\d{3,7})\s*$/.exec(String(s || ''));
  return m ? m[1] : '';
}

function _champsACorriger(P, type) {
  var out = [];
  var bc = _plProp(P, 'informations_generales', 'bon_commande').trim();
  var nc = _plProp(P, 'informations_generales', 'numero_contact').trim();
  if (bc) {
    if (/\(?\d{3}\)?[\s.\-]{1,3}\d{3}[\s.\-]{1,3}\d{4}/.test(bc)) out.push('bc_tel');
    else if (!/\d/.test(bc)) out.push('bc_texte');
  }
  if (/[^\W\d_]{2,}/.test(nc)) out.push('nc_texte');
  else if (_norm(type) === 'installation' && !_noCommandeEtrak(nc)) out.push('nc_absent');
  return out;
}

// Information client d'une installation (decision Jacquot, 2026-11-03) : Luna colle dans la
// description le gabarit « Numéro d'ordre: … Information de la personne responsable… » et le
// remplit avec le client. Chaque ligne doit porter une valeur sur la meme ligne, apres le
// deux-points ; si l'info ne s'applique pas (ex. pas de code de demarrage), Luna ecrit « N/A ».
// Variantes admises (2026-11-23, INS024801/802) : « Nom du client », « Personne responsable sur place ».
// Sortie : les CODES des lignes vides ou absentes, jamais leur contenu. Un SAV n'a pas de gabarit.
var PREP_INFO_CLIENT = [
  ['ordre', /^num[ée]ro d['’]ordre(?![a-z])[^:\n]*:(.*)$/im],
  ['machine', /^machine(?![a-z])[^:\n]*:(.*)$/im],
  ['modele', /^mod[èe]le(?![a-z])[^:\n]*:(.*)$/im],
  ['annee', /^ann[ée]e(?![a-z])[^:\n]*:(.*)$/im],
  ['serie', /^num[ée]ro de s[ée]rie(?![a-z])[^:\n]*:(.*)$/im],
  ['unite', /^num[ée]ro d['’]unit[ée](?![a-z])[^:\n]*:(.*)$/im],
  ['demarrage', /^code de d[ée]marrage(?![a-z])[^:\n]*:(.*)$/im],
  ['adresse', /^adresse de l['’]installation(?![a-z])[^:\n]*:(.*)$/im],
  ['client', /^nom (?:de votre|du) client(?![a-z])[^:\n]*:(.*)$/im],
  ['responsable', /^(?:information de la )?personne responsable(?![a-z])[^:\n]*:(.*)$/im]
];
function _infoClientManquante(description) {
  var txt = String(description || '')
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, '&')
    .replace(/\r/g, '').split('\n').map(function (l) { return l.replace(/^[\s*\-•]+/, '').trim(); }).join('\n');
  return PREP_INFO_CLIENT.filter(function (x) {
    var re = new RegExp(x[1].source, 'gim'), m, ok = false;
    while ((m = re.exec(txt))) { if (m[1].replace(/[\s:]+/g, '')) { ok = true; break; } }
    return !ok;
  }).map(function (x) { return x[0]; });
}

// 10 chiffres d'un seul numero (indicatif 1 et poste tolérés), pas 10 chiffres au total
function _telDixChiffres(s) {
  return /(^|\D)(1\D{0,2})?\d{3}\D{0,3}\d{3}\D{0,3}\d{4}(\D|$)/.test(String(s || ''));
}

function _calculPrepJobs(maintenant) {
  var j0 = _local(maintenant).jour, jFin = j0;
  for (var i = 0; i < PREP_JOBS_JOURS; i++) jFin = _jourSuivant(jFin);
  // Pas de onlyFieldsToInclude : il retire les sous-champs (logicId de l'etat, type et
  // nom des pieces jointes) et toutes les jobs paraissaient sans PDF (2026-10-15).
  var taches = _plListe('/task/list', { rv: j0 + ',' + jFin });
  var jobs = [];
  taches.forEach(function (t) {
    if (PREP_JOBS_TYPES.indexOf(_norm(_labelDe(t.type))) < 0) return;
    var etat = t.currentState || {};
    if ((+etat.logicId || 0) >= 600) return;            // travaux termines, pret a facturer...
    if (CEDULE_ETATS_IGNORES.indexOf(_norm(_labelDe(etat))) >= 0) return;
    var P = t.properties || {};
    var contact = _plProp(P, 'informations_generales', 'contact_sur_place');
    var pdf = (t.attachments || []).filter(function (a) {
      return a && (/pdf/i.test(a.contentType || '') || /\.pdf$/i.test(a.name || ''));
    }).length;
    var d = _plDate(t.rv);
    jobs.push({
      code: String(t.code || ''),
      type: _labelDe(t.type),
      rv: d ? d.toISOString() : '',
      tech: _labelDe(t.humanResource),
      client: _labelDe(t.client),
      lieu: _labelDe(t.location),
      ville: String((t.locationAddress || {}).city || ''),
      etat: _labelDe(etat),
      noCommande: _noCommandeEtrak(_plProp(P, 'informations_generales', 'numero_contact')),
      confirme: _plProp(P, 'confirmer_client', 'confirmer_client') === 'true',
      aCorriger: _champsACorriger(P, _labelDe(t.type)),
      commande: pdf > 0,
      contactNom: /[^\W\d_]{2,}/.test(contact),        // au moins un mot (lettres)
      telOk: _telDixChiffres(contact),
      telChiffres: contact.replace(/\D/g, '').length,
      emplacement: !!(t.location && (t.location.id || _labelDe(t.location))),
      lignes: !!(t.itemList && t.itemList.items && t.itemList.items.length),
      // N° d'ordre = bon de commande du client : le champ « Bon de commande » rempli suffit (Jacquot, 2026-11-23)
      infoClient: _norm(_labelDe(t.type)) !== 'installation' ? [] : _infoClientManquante(t.description).filter(function (c) {
        return !(c === 'ordre' && String(_plProp(P, 'informations_generales', 'bon_commande') || '').trim());
      })
    });
  });
  jobs.sort(function (a, b) { return (a.rv || '9') < (b.rv || '9') ? -1 : (a.rv || '9') > (b.rv || '9') ? 1 : 0; });
  return { genere: maintenant.toISOString(), du: j0, au: jFin, jobs: jobs };
}

// { action:'getprepjobs', token } -> { ok, prep:{ genere, du, au, jobs[] } } | { error }
// Le PIN ne donne PAS la liste (elle nomme des clients) : une vraie session d'une des
// personnes admises seulement. Resultat en cache 10 min pour tous les admis.
function getPrepJobs(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_prepJobsAdmis(user)) return { error: 'forbidden' };
  var cache = CacheService.getScriptCache();
  var hit = cache.get('prepjobs_v2');
  if (hit) { try { return { ok: true, prep: JSON.parse(hit) }; } catch (e) {} }
  var prep;
  try { prep = _calculPrepJobs(new Date()); }
  catch (err) { Logger.log('getPrepJobs : ' + err); return { error: 'prepjobs unavailable' }; }
  try { cache.put('prepjobs_v2', JSON.stringify(prep), PREP_JOBS_CACHE_S); } catch (e) {}
  return { ok: true, prep: prep };
}

/* ============================ REINSTALLATION ============================ */
// Decision Jacquot, 2026-10-29 : tuile « Reinstallation » (soumission de desinstallation,
// reinstallation, reinstallation seule) pour QUATRE personnes nommees, comme la
// Preparation des jobs (Jacquot, Luna, Kevin Berube, Steve Martineau). La Script Property
// REINST_USERS (courriels separes par des virgules) remplace la liste sans redeploiement.
// Dealers et distributeurs : jamais, meme nommes. Le PIN ne lit pas les montants.
// Montants : cle sensible 'reinst_prix' = { prix:{ CODE: nombre }, vigueur, updated },
// poussee par scripts/publier_reinst.py depuis prix-reinstallation.json (SharePoint,
// _Portail e-Trak). Jamais dans le depot : le site est public. Ce n'est PAS la liste de
// prix (getprices), que dealers et distributeurs recoivent.
var REINST_KEY = 'reinst_prix';
var REINST_DEFAUT = ['jcaron@gryb.com', 'dluna@e-trak.ca', 'k.berube@e-trak.ca', 'steve@gryb.ca'];

function _reinstAdmis(user) {
  if (!user || ROLES_EXTERNES.indexOf(user.role) >= 0) return false;
  // Colonne « Reinstallation » du tableau des permissions (2026-11-03) : un role coche y a
  // acces, en plus des personnes nommees. Defaut : aucun role (Super Admin toujours).
  if (_roleHasAccess(user.role, 'reinstAccess', [])) return true;
  var liste = String(PROPS.getProperty('REINST_USERS') || REINST_DEFAUT.join(','))
    .toLowerCase().split(',').map(function (s) { return s.trim(); });
  return _idsOf(user).some(function (id) { return liste.indexOf(id) >= 0; });
}

// { action:'getreinst', token } -> { ok, reinst:{ prix, vigueur, updated } } | { error }
function getReinst(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_reinstAdmis(user)) return { error: 'forbidden' };
  var raw = PROPS.getProperty(REINST_KEY);
  if (!raw) return { error: 'reinst unavailable' };
  var r;
  try { r = JSON.parse(raw); } catch (e) { return { error: 'reinst unreadable' }; }
  try { r.catalogue = _readReinstCatalogue(); } catch (e2) { r.catalogue = null; }
  return { ok: true, reinst: r };
}

// Catalogue des pieces de la liste de l'annee, pour l'ajout manuel de pieces (decision
// Jacquot, 2026-10-30) : { CODE: [description, prix] }. Pieces actives d'Epicor seulement
// (filtre fait par publier_reinst.py). Stocke en gzip + base64, tranches de 8 Ko, sous le
// prefixe reserve 'reinst_pc_' (jamais lisible, modifiable ni liste par get/save/delete).
var REINST_PC_PREFIX = 'reinst_pc_';
var REINST_PC_CHUNK = 8000;
function _isReinstPcKey(key) { return String(key || '').indexOf(REINST_PC_PREFIX) === 0; }
function _readReinstCatalogue() {
  var n = parseInt(PROPS.getProperty(REINST_PC_PREFIX + 'n') || '0', 10);
  if (!n) return null;
  var raw = '';
  for (var i = 0; i < n; i++) raw += (PROPS.getProperty(REINST_PC_PREFIX + i) || '');
  return JSON.parse(_ungzB64(raw));
}

// { action:'setreinst', reinst:{ prix:{ CODE: nombre }, vigueur:'AAAA-MM-JJ' }, pin|token admin }
//   -> { ok, codes } ; liste blanche : codes [A-Z0-9_-], montants numeriques de 0 a 100 000.
function setReinst(body) {
  var auth = _authCheck(body);
  if (!auth.ok || !auth.admin) return { error: 'admin role required' };
  var r = body.reinst;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { r = null; } }
  if (!r || typeof r !== 'object' || Array.isArray(r) ||
      !r.prix || typeof r.prix !== 'object' || Array.isArray(r.prix)) return { error: 'invalid reinst' };
  var codes = Object.keys(r.prix);
  if (!codes.length || codes.length > 80) return { error: 'invalid reinst' };
  var prix = {};
  for (var i = 0; i < codes.length; i++) {
    var c = codes[i], v = r.prix[c];
    if (!/^[A-Z0-9_-]{2,40}$/.test(c)) return { error: 'invalid code' };
    if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > 100000) return { error: 'invalid price for ' + c };
    prix[c] = v;
  }
  var vig = /^\d{4}-\d{2}-\d{2}$/.test(String(r.vigueur || '')) ? String(r.vigueur) : '';
  var raw = JSON.stringify({ prix: prix, vigueur: vig, updated: new Date().toISOString() });
  if (raw.length > 8500) return { error: 'reinst too large' };
  // Catalogue facultatif. Liste blanche : code [A-Za-z0-9_.+-], description texte
  // tronquee a 90 caracteres, prix numerique de 0 a 100 000 ; 600 pieces au plus.
  var catB64 = null, nCat = 0;
  if (body.catalogueGz !== undefined) {
    var cat;
    try { cat = JSON.parse(_ungzB64(String(body.catalogueGz))); } catch (e) { return { error: 'invalid catalogueGz' }; }
    if (!cat || typeof cat !== 'object' || Array.isArray(cat)) return { error: 'invalid catalogue' };
    var cc = Object.keys(cat), propre = {};
    if (!cc.length || cc.length > 600) return { error: 'invalid catalogue' };
    for (var j = 0; j < cc.length; j++) {
      var e = cat[cc[j]];
      if (!/^[A-Za-z0-9_.+-]{2,40}$/.test(cc[j]) || !Array.isArray(e)) return { error: 'invalid catalogue code' };
      var px = e[1];
      if (typeof px !== 'number' || !isFinite(px) || px < 0 || px > 100000) return { error: 'invalid catalogue price for ' + cc[j] };
      propre[cc[j]] = [String(e[0] === null || e[0] === undefined ? '' : e[0]).slice(0, 90), px];
    }
    catB64 = _gzB64(JSON.stringify(propre)); nCat = cc.length;
    if (catB64.length > REINST_PC_CHUNK * 6) return { error: 'catalogue too large' };
  }
  return _avecVerrou(function () {
    PROPS.setProperty(REINST_KEY, raw);
    if (catB64 !== null) {
      var old = parseInt(PROPS.getProperty(REINST_PC_PREFIX + 'n') || '0', 10);
      var n = Math.ceil(catB64.length / REINST_PC_CHUNK);
      for (var k = 0; k < n; k++) PROPS.setProperty(REINST_PC_PREFIX + k, catB64.substr(k * REINST_PC_CHUNK, REINST_PC_CHUNK));
      for (var d = n; d < old; d++) PROPS.deleteProperty(REINST_PC_PREFIX + d);
      PROPS.setProperty(REINST_PC_PREFIX + 'n', String(n));
    }
    return { ok: true, codes: codes.length, catalogue: nCat };
  });
}

/* ============================ SAV (demande de service apres-vente) ============================ */
// Decision Jacquot, 2026-09-29 : guide d'appel pour toute l'equipe interne (pas de
// stockage des demandes : la page ouvre un courriel Outlook pre-rempli). Le serveur ne
// sert que les listes de reference de la page :
//   { updated, clients:[[nom, ville, prov, type]], pieces:[[pn, description]],
//     produits:[...], routage:[{cle, nom, courriel, regle}], cc:[courriel],
//     contacts:{ "<nom client>": [[nom, fonction, telephone, courriel]] } }
// Contacts (ajout du 2026-09-29, demande de Jacquot) : vraies personnes seulement, au
// plus 5 par client, proposees a CHOISIR dans la page — jamais remplies seules.
// type = 'dealer' | 'direct' | 'interco' (groupe client Epicor). Aucun montant, aucune
// adresse complete, aucun telephone (decision : nom, ville, dealer/direct).
// Publie par scripts/publier_sav.py (PIN, action setsav) depuis le Master Booking et
// le fichier sav-reglages.json de SharePoint (_Portail e-Trak). Tranches de 8 Ko.
// Roles : les memes que la cedule (CEDULE_ROLES) — pas dealer, distributeur ni invite.
var SAV_PREFIX = 'sav_ref_';
var SAV_CHUNK = 8000;
var SAV_ROLES = CEDULE_ROLES;      // l'installateur (externe) n'y est jamais, meme coche

function _isSavKey(key) { return String(key || '').indexOf(SAV_PREFIX) === 0; }
// Cles jamais lisibles, modifiables ni listees par les actions generiques get/save/delete.
function _isReservedKey(key) { return _isPriceKey(key) || _isSavKey(key) || _isUsersGzKey(key) || _isReinstPcKey(key) || _isUsageKey(key); }

// ⚠️ QUOTA : les proprietes du script partagent 500 Ko pour TOUT le portail (comptes,
// prix, inventaire...). Mesure du 2026-09-29 : il restait ~80 Ko ; la liste brute en
// fait 86. Elle est donc stockee COMPRESSEE (gzip + base64 : 81 Ko -> 32 Ko).
function _gzB64(str) {
  return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(str, 'application/json')).getBytes());
}
function _ungzB64(b64) {
  return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString('UTF-8');
}

function _readSav() {
  var n = parseInt(PROPS.getProperty(SAV_PREFIX + 'n') || '0', 10);
  if (!n) return null;
  var raw = '';
  for (var i = 0; i < n; i++) raw += (PROPS.getProperty(SAV_PREFIX + i) || '');
  return JSON.parse(PROPS.getProperty(SAV_PREFIX + 'fmt') === 'gz' ? _ungzB64(raw) : raw);
}

// { action:'getsav', token } -> { ok, sav } | { error }
// Role relu dans authorized_users_v2 a chaque appel. Le PIN ne donne PAS la liste.
function getSav(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_roleHasAccess(user.role, 'savAccess', SAV_ROLES)) return { error: 'forbidden' };
  var sav;
  try { sav = _readSav(); } catch (e) { return { error: 'sav unreadable' }; }
  return { ok: true, sav: sav, dest: _savDestinataires(sav) };
}

// ---- ENVOI DE LA DEMANDE SAV PAR noreply@e-trak.ca (Steve, 2026-11-20) ----
// Avant : la page ouvrait un lien mailto. Au-dela de ~1 900 caracteres, Outlook le coupe :
// la fiche partait dans le presse-papiers et le courriel disait de la coller. Kevin, sur
// iPhone, a envoye sans coller : courriel URGENT sans la fiche. Le serveur envoie
// maintenant la fiche complete, sans limite de longueur.
// Destinataires : cle sav_emails (carte « Courriels demande SAV » de l'Administration,
// admin seulement, comme install_emails). Tant qu'elle n'a JAMAIS ete enregistree : les
// courriels du routage « kevin » et « luna » de la liste SAV (= l'ancien mailto). Liste
// enregistree vide -> no_recipients : la page repasse par Outlook.
// Memes comptes que getsav ; « Repondre a » = l'auteur, qui recoit une copie.
var SAV_EMAILS_KEY = 'sav_emails';
var SAV_DEST_DEFAUT = ['kevin', 'luna'];
var SAV_ENVOIS_MAX = 20;           // par compte et par heure : la page ne peut pas servir de relais
var SAV_TEXTE_MAX = 30000;

function _savCourrielValide(x) { return /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(String(x || '')); }

function _savDestinataires(sav) {
  var brut = PROPS.getProperty(SAV_EMAILS_KEY), liste = [];
  if (brut === null || brut === undefined || brut === '') {
    if (sav === undefined) { try { sav = _readSav(); } catch (e) { sav = null; } }
    var r = (sav && Array.isArray(sav.routage)) ? sav.routage : [];
    liste = SAV_DEST_DEFAUT.map(function (k) {
      var x = r.filter(function (y) { return y && y.cle === k; })[0];
      return x ? x.courriel : '';
    });
  } else {
    try { liste = JSON.parse(brut); } catch (e) { liste = []; }
    if (!Array.isArray(liste)) liste = [];
  }
  var vus = {};
  return liste.map(function (x) { return String(x || '').trim().toLowerCase(); })
    .filter(function (x) { if (!_savCourrielValide(x) || vus[x]) return false; vus[x] = 1; return true; });
}

// { action:'sendsav', token, sujet, texte } -> { ok, a, cc } | { error }
function sendSav(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { error: 'authentication required' };
  if (!_roleHasAccess(user.role, 'savAccess', SAV_ROLES)) return { error: 'forbidden' };
  var sujet = String(body.sujet || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
  var texte = String(body.texte || '');
  if (!sujet || !texte.trim()) return { error: 'invalid request' };
  if (texte.length > SAV_TEXTE_MAX) return { error: 'too long' };
  var dest = _savDestinataires();
  if (!dest.length) return { error: 'no_recipients' };
  var auteur = String(user.email || user.username || '').trim().toLowerCase();
  if (!_savCourrielValide(auteur)) auteur = '';
  var cache = CacheService.getScriptCache(), cle = 'sav_envois_' + (auteur || sess.u);
  var nb = parseInt(cache.get(cle) || '0', 10) || 0;
  if (nb >= SAV_ENVOIS_MAX) return { error: 'too many requests' };
  var cc = (auteur && dest.indexOf(auteur) < 0) ? auteur : '';
  var corps = 'Demande SAV envoyée depuis le Portail e-Trak par ' + (user.name || auteur || 'un utilisateur') +
              (auteur ? ' (' + auteur + ')' : '') + '.\nRépondre à ce courriel lui répond directement.\n\n' + texte;
  try {
    _envoyerCourriel(dest.join(','), sujet, corps, '', 'Portail e-Trak', { cc: cc, replyTo: auteur });
  } catch (err) {
    Logger.log('sendSav error: ' + err);
    return { error: 'send_failed' };
  }
  cache.put(cle, String(nb + 1), 3600);
  return { ok: true, a: dest, cc: cc };
}

// { action:'setsav', sav | savGz (base64 d'un gzip du JSON), pin|token admin }
//   -> { ok, clients, pieces, chunks, octets }
// Liste blanche stricte : seuls les champs prevus sont gardes, tout le reste est jete.
function setSav(body) {
  var auth = _authCheck(body);
  if (!auth.ok || !auth.admin) return { error: 'admin role required' };
  var s = body.sav;
  if (body.savGz) { try { s = JSON.parse(_ungzB64(String(body.savGz))); } catch (e) { return { error: 'invalid savGz' }; } }
  if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { s = null; } }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { error: 'invalid sav' };
  var str = function (x, n) { return String(x === null || x === undefined ? '' : x).slice(0, n); };
  var TYPES = { dealer: 1, direct: 1, interco: 1 };
  if (!Array.isArray(s.clients) || !Array.isArray(s.pieces)) return { error: 'invalid sav' };
  var clients = [], pieces = [], routage = [], produits = [], cc = [];
  for (var i = 0; i < s.clients.length; i++) {
    var c = s.clients[i];
    if (!Array.isArray(c) || !c[0]) return { error: 'invalid client ' + i };
    clients.push([str(c[0], 80), str(c[1], 50), str(c[2], 10), TYPES[c[3]] ? c[3] : '']);
  }
  for (var j = 0; j < s.pieces.length; j++) {
    var p = s.pieces[j];
    if (!Array.isArray(p) || !p[0]) return { error: 'invalid piece ' + j };
    pieces.push([str(p[0], 40), str(p[1], 90)]);
  }
  (Array.isArray(s.routage) ? s.routage : []).forEach(function (r) {
    if (r && r.cle && r.nom) routage.push({ cle: str(r.cle, 20), nom: str(r.nom, 60),
      courriel: str(r.courriel, 80), regle: str(r.regle, 160) });
  });
  (Array.isArray(s.produits) ? s.produits : []).forEach(function (x) { if (x) produits.push(str(x, 40)); });
  (Array.isArray(s.cc) ? s.cc : []).forEach(function (x) { if (x) cc.push(str(x, 80)); });
  var contacts = {};
  if (s.contacts && typeof s.contacts === 'object' && !Array.isArray(s.contacts)) {
    Object.keys(s.contacts).forEach(function (cli) {
      var l = s.contacts[cli];
      if (!cli || !Array.isArray(l)) return;
      var g = [];
      l.slice(0, 5).forEach(function (c) {
        if (Array.isArray(c) && (c[2] || c[3])) g.push([str(c[0], 60), str(c[1], 40), str(c[2], 30), str(c[3], 80)]);
      });
      if (g.length) contacts[str(cli, 80)] = g;
    });
  }
  var out = { updated: new Date().toISOString(), clients: clients, pieces: pieces,
              produits: produits, routage: routage, cc: cc, contacts: contacts };
  var raw = _gzB64(JSON.stringify(out));      // base64 : ASCII, 1 caractere = 1 octet
  return _avecVerrou(function () {
    // Ancienne liste effacee AVANT d'ecrire la nouvelle : le quota n'a jamais a porter
    // les deux a la fois (il restait ~80 Ko le 2026-09-29).
    // 2026-10-07 : une ecriture refusee (quota plein, 70 Ko) laissait la page SAV VIDE et
    // repondait un 404 opaque. L'ancienne liste est maintenant gardee en memoire et
    // REECRITE si la nouvelle ne passe pas ; la reponse dit pourquoi.
    var old = parseInt(PROPS.getProperty(SAV_PREFIX + 'n') || '0', 10);
    var oldFmt = PROPS.getProperty(SAV_PREFIX + 'fmt'), oldParts = [];
    for (var i0 = 0; i0 < old; i0++) oldParts.push(PROPS.getProperty(SAV_PREFIX + i0) || '');
    PROPS.setProperty(SAV_PREFIX + 'n', '0');
    for (var m = 0; m < old; m++) PROPS.deleteProperty(SAV_PREFIX + m);
    var n = Math.ceil(raw.length / SAV_CHUNK);
    try {
      for (var k = 0; k < n; k++) PROPS.setProperty(SAV_PREFIX + k, raw.substr(k * SAV_CHUNK, SAV_CHUNK));
    } catch (e) {
      for (var d = 0; d < n; d++) PROPS.deleteProperty(SAV_PREFIX + d);
      for (var r = 0; r < oldParts.length; r++) PROPS.setProperty(SAV_PREFIX + r, oldParts[r]);
      if (oldFmt) PROPS.setProperty(SAV_PREFIX + 'fmt', oldFmt);
      PROPS.setProperty(SAV_PREFIX + 'n', String(oldParts.length));
      return { error: 'storage full: ' + String(e && e.message || e).slice(0, 120),
               octets: raw.length, ancienneListe: oldParts.length ? 'restauree' : 'aucune' };
    }
    PROPS.setProperty(SAV_PREFIX + 'n', String(n));
    PROPS.setProperty(SAV_PREFIX + 'fmt', 'gz');
    return { ok: true, clients: clients.length, pieces: pieces.length, contacts: Object.keys(contacts).length,
             chunks: n, octets: raw.length };
  });
}

/* ============================ BASE DE DIAGNOSTIC SAV ============================ */
// Decision Steve, 2026-10-13 : base des pannes connues et de leurs solutions, remplie
// depuis le portail par l'equipe interne (techniciens sur la route compris), sans licence
// Claude. AUCUN historique d'intervention : seulement symptome -> causes -> solutions.
//  - Lecture et saisie : case « Soutien tech. » (soutienAccess, _soutienAcces), reglable
//    pour tous les roles depuis le 2026-10-29 (Steve ; defaut : internes + distributeur) ;
//    jamais l'invite ni le PIN seul (il faut une identite pour signer la fiche).
//    Avant : case SAV, internes seulement.
//  - Toute fiche soumise est un BROUILLON, visible de son auteur et des validateurs, tant
//    qu'un validateur ne l'a pas approuvee. Validateur = case « Valider diag »
//    (diagValidate) du tableau des permissions ; defaut : administrateur et ingenierie
//    (Kevin Berube, service). Une fiche ecrite par un validateur est validee d'office.
//  - Un non-validateur qui modifie une fiche validee cree une PROPOSITION (brouillon qui
//    porte remplace = id) ; a la validation, elle remplace le contenu de l'original.
// STOCKAGE : une Google Sheet privee du compte etrak.portail — PAS les proprietes du
// script (quota de 500 Ko pour tout le portail, incident du 2026-10-01) et PAS le depot
// GitHub (public). Creee au premier enregistrement (ou par _authDiag) ; son id est dans
// la propriete DIAG_SHEET_ID (SENSITIVE_KEYS). Une ligne par fiche. Le serveur ne lit
// QUE la colonne « donnees » (JSON) ; les autres colonnes sont une copie lisible pour
// qui ouvre la feuille (neutralisees si elles commencent par = + - @ : pas de formule).
// Aucun courriel ne sort : seuls les noms des auteurs et validateurs sont renvoyes.
var DIAG_ROLES_VALIDATION = ['administrateur', 'ingenierie'];
// Tuile « Soutien technique » (Steve, 2026-10-29) : base de diagnostic + banque d'installation,
// case « Soutien tech. » (soutienAccess) du tableau des permissions, REGLABLE pour tous les
// roles, externes compris (aucun verrou). Par defaut : roles internes + distributeur ; dealer
// decoche. Un compte externe admis lit, cree et propose ; il ne valide jamais
// (diagValidate reste verrouille) et n'a jamais la liste SAV. Avant le 2026-10-29,
// l'acces suivait la case SAV et excluait tous les comptes externes.
var SOUTIEN_ROLES = ['super_admin', 'administrateur', 'vente_interne', 'vente_externe', 'technicien', 'installateur', 'ingenierie', 'distributeur'];
function _soutienAcces(role) {
  if (role === 'super_admin') return true;
  var perms = _permsForRole(role);
  if (perms && perms.soutienAccess !== undefined) return !!perms.soutienAccess;
  return SOUTIEN_ROLES.indexOf(role) >= 0;
}
var DIAG_COLS = ['id', 'statut', 'produit', 'symptome', 'modifie_le', 'modifie_par', 'donnees'];
var DIAG_COL_DONNEES = 7;
var DIAG_MAX_CAUSES = 12;
var DIAG_MAX_FICHE = 40000;   // caracteres de JSON par fiche (une cellule en porte 50 000)

function _diagAppelant(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var u = _findUser(sess.u);
  if (!u || u.active === false) return { error: 'authentication required' };
  if (!_soutienAcces(u.role)) return { error: 'forbidden' };
  // valideur : _roleHasAccess refuse toujours un compte externe (dealer, distributeur).
  return { user: u, moi: String(u.email || u.username || '').toLowerCase(),
           nom: String(u.name || u.email || u.username || ''),
           externe: ROLES_EXTERNES.indexOf(u.role) >= 0,
           valideur: _roleHasAccess(u.role, 'diagValidate', DIAG_ROLES_VALIDATION) };
}

// Ouvre la feuille ; la cree seulement si creer est vrai (sous verrou : jamais deux feuilles).
function _diagFeuille(creer) {
  var id = PROPS.getProperty('DIAG_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  if (!creer) return null;
  var ss = SpreadsheetApp.create('Base de diagnostic SAV - Portail e-Trak');
  var sh = ss.getSheets()[0];
  sh.setName('Fiches');
  sh.appendRow(DIAG_COLS);
  sh.setFrozenRows(1);
  PROPS.setProperty('DIAG_SHEET_ID', ss.getId());
  return sh;
}

function _diagLire(sh) {
  var out = [];
  if (!sh) return out;
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    var f;
    try { f = JSON.parse(v[i][DIAG_COL_DONNEES - 1]); } catch (e) { continue; }
    if (f && f.id) { f._ligne = i + 1; out.push(f); }
  }
  return out;
}

function _diagCellule(s) {
  s = String(s === null || s === undefined ? '' : s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function _diagEcrire(sh, f) {
  var copie = {};
  Object.keys(f).forEach(function (k) { if (k !== '_ligne') copie[k] = f[k]; });
  var ligne = [f.id, f.statut, _diagCellule(_diagProduits(f).join(' / ')), _diagCellule(f.symptome), f.modifieLe,
               _diagCellule(f.modifieParNom), JSON.stringify(copie)];
  if (f._ligne) sh.getRange(f._ligne, 1, 1, ligne.length).setValues([ligne]);
  else sh.appendRow(ligne);
}

// Plusieurs produits par fiche (Steve, 2026-12-09) : un meme trouble peut toucher plusieurs
// systemes de la meme facon. f.produit reste le premier (produit principal, compatibilite) ;
// f.produits porte la liste complete. Une ancienne fiche sans f.produits = [f.produit].
var DIAG_MAX_PRODUITS = 10;
function _diagProduits(f) {
  return (f && Array.isArray(f.produits) && f.produits.length) ? f.produits : [f && f.produit ? f.produit : ''];
}

// Liste blanche de ce qui sort vers la page : jamais un courriel.
function _diagVue(f, a) {
  return { id: f.id, statut: f.statut, produit: f.produit, produits: _diagProduits(f), symptome: f.symptome, code: f.code || '',
           motsCles: f.motsCles || '', causes: (f.causes || []).map(function (c) {
             return { cause: c.cause, solution: c.solution, pieces: c.pieces || '' }; }),
           auteurNom: f.auteurNom || '', creeLe: f.creeLe || '', modifieParNom: f.modifieParNom || '',
           modifieLe: f.modifieLe || '', valideParNom: f.valideParNom || '', valideLe: f.valideLe || '',
           remplace: f.remplace || '', mien: f.auteur === a.moi, en: _diagEnVue(f),
           bilingue: _diagBilingue(f) };
}

// Contenu soumis par la page : champs prevus seulement, longueurs bornees.
// Bilingue (Steve, 2026-10-21) : chaque champ peut venir en francais OU en anglais (les
// techniciens de Val-trak ecrivent en anglais) ; il en faut au moins une des deux langues.
function _diagContenu(x) {
  if (!x || typeof x !== 'object') return { error: 'invalid fiche' };
  var str = function (v, n) { return String(v === null || v === undefined ? '' : v).trim().slice(0, n); };
  var en = (x.en && typeof x.en === 'object') ? x.en : {};
  var c = { produit: str(x.produit, 80), symptome: str(x.symptome, 300), code: str(x.code, 120),
            motsCles: str(x.motsCles, 200), causes: [],
            enSoumis: { symptome: str(en.symptome, 300), motsCles: str(en.motsCles, 200), causes: [] } };
  if (!c.produit) return { error: 'produit requis' };
  c.produits = [c.produit];
  (Array.isArray(x.produits) ? x.produits : []).forEach(function (p) {
    p = str(p, 80);
    if (p && c.produits.indexOf(p) < 0 && c.produits.length < DIAG_MAX_PRODUITS) c.produits.push(p);
  });
  if (!c.symptome && !c.enSoumis.symptome) return { error: 'symptome requis' };
  var l = Array.isArray(x.causes) ? x.causes : [], le = Array.isArray(en.causes) ? en.causes : [];
  for (var i = 0; i < Math.max(l.length, le.length) && c.causes.length < DIAG_MAX_CAUSES; i++) {
    var k = l[i] || {}, ke = le[i] || {};
    var cause = str(k.cause, 300), solution = str(k.solution, 4000), pieces = str(k.pieces, 300);
    var causeEn = str(ke.cause, 300), solutionEn = str(ke.solution, 4000);
    if (!cause && !solution && !pieces && !causeEn && !solutionEn) continue;
    if ((!cause && !causeEn) || (!solution && !solutionEn)) return { error: 'cause et solution requises (cause ' + (i + 1) + ')' };
    c.causes.push({ cause: cause, solution: solution, pieces: pieces });
    c.enSoumis.causes.push({ cause: causeEn, solution: solutionEn });
  }
  if (!c.causes.length) return { error: 'au moins une cause' };
  return c;
}
var DIAG_CHAMPS = ['produit', 'produits', 'symptome', 'code', 'motsCles', 'causes', 'en', 'src'];

// ---- Fiches bilingues (Steve, 2026-10-21) ----
// On ecrit dans SA langue ; le serveur traduit vers l'autre a l'enregistrement (LanguageApp,
// Google Translate integre a Apps Script : ni cle ni cout). f.src retient, champ par champ,
// la langue ORIGINALE ('fr' ou 'en'). Regles par champ :
//  - une seule langue remplie -> l'autre est traduite, la remplie devient l'originale ;
//  - l'originale modifiee (et pas l'autre) -> l'autre est retraduite ;
//  - la traduction modifiee a la main -> c'est une correction : gardee, rien n'est retraduit ;
//  - les deux modifiees -> les deux gardees.
// Une fiche ne peut PAS etre validee tant qu'un champ obligatoire manque dans une des deux
// langues (_diagBilingue) — le validateur revise la traduction.
function _diagTraduire(t, de, vers) {
  if (!t) return '';
  try { return String(LanguageApp.translate(t, de, vers) || ''); }
  catch (e) { Logger.log('diag : traduction impossible : ' + e); return ''; }
}
function _diagPaire(fr, en, afr, aen, asrc, trad) {
  var tr = trad || _diagTraduire;            // trad : traducteur particulier (temps d'installation)
  if (!fr && !en) return { fr: '', en: '', src: '' };
  if (fr && !en) return { fr: fr, en: tr(fr, 'fr', 'en'), src: 'fr' };
  if (en && !fr) return { fr: tr(en, 'en', 'fr'), en: en, src: 'en' };
  var src = asrc === 'en' ? 'en' : 'fr';
  var frCh = fr !== (afr || ''), enCh = en !== (aen || '');
  if (frCh && !enCh && src === 'fr') return { fr: fr, en: tr(fr, 'fr', 'en'), src: 'fr' };
  if (enCh && !frCh && src === 'en') return { fr: tr(en, 'en', 'fr'), en: en, src: 'en' };
  return { fr: fr, en: en, src: src };      // inchange, correction de la traduction, ou les deux a la main
}
function _diagTraduireFiche(c, avant) {
  avant = avant || {};
  var ae = avant.en || {}, as = avant.src || {}, ac = avant.causes || [], aec = ae.causes || [], asc = as.causes || [];
  var so = c.enSoumis || { causes: [] }, en = { causes: [] }, src = { causes: [] }, r;
  r = _diagPaire(c.symptome, so.symptome, avant.symptome, ae.symptome, as.symptome);
  c.symptome = r.fr; en.symptome = r.en; src.symptome = r.src;
  r = _diagPaire(c.motsCles, so.motsCles, avant.motsCles, ae.motsCles, as.motsCles);
  c.motsCles = r.fr; en.motsCles = r.en; src.motsCles = r.src;
  c.causes.forEach(function (k, i) {
    var sk = so.causes[i] || {}, ak = ac[i] || {}, aek = aec[i] || {}, ask = asc[i] || {};
    var rc = _diagPaire(k.cause, sk.cause, ak.cause, aek.cause, ask.cause);
    var rs = _diagPaire(k.solution, sk.solution, ak.solution, aek.solution, ask.solution);
    k.cause = rc.fr; k.solution = rs.fr;
    en.causes.push({ cause: rc.en, solution: rs.en });
    src.causes.push({ cause: rc.src, solution: rs.src });
  });
  c.en = en; c.src = src;
  delete c.enSoumis;
}
function _diagBilingue(f) {
  var en = f.en || {}, ec = en.causes || [], causes = f.causes || [];
  if (!f.symptome || !en.symptome) return false;
  for (var i = 0; i < causes.length; i++) {
    var k = ec[i] || {};
    if (!causes[i].cause || !causes[i].solution || !k.cause || !k.solution) return false;
  }
  return true;
}
function _diagEnVue(f) {
  var en = f.en || {};
  return { symptome: en.symptome || '', motsCles: en.motsCles || '',
           causes: (f.causes || []).map(function (c, i) { var k = (en.causes || [])[i] || {};
             return { cause: k.cause || '', solution: k.solution || '' }; }) };
}

// { action:'getdiag', token } -> { ok, fiches, produits, peutValider, nom } | { error }
// Validateur : tout. Autres : fiches validees + leurs propres brouillons.
function getDiag(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var fiches;
  try { fiches = _diagLire(_diagFeuille(false)); } catch (e) { return { error: 'diag unreadable' }; }
  var produits = [];
  try { var s = _readSav(); if (s && s.produits) produits = s.produits; } catch (e) {}
  return { ok: true, peutValider: a.valideur, nom: a.nom, produits: produits, multiProduits: true,
           fiches: fiches.filter(function (f) { return f.statut === 'valide' || a.valideur || f.auteur === a.moi; })
                         .map(function (f) { return _diagVue(f, a); }) };
}

// { action:'savediag', token, fiche:{ id?, produit, symptome, code, motsCles, causes:[{cause, solution, pieces}] } }
//   -> { ok, fiche, proposition? }
function saveDiag(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var c = _diagContenu(body.fiche);
  if (c.error) return c;
  if (JSON.stringify(c).length > DIAG_MAX_FICHE) return { error: 'fiche trop longue' };
  var id = String((body.fiche && body.fiche.id) || '');
  var maintenant = new Date().toISOString();
  return _avecVerrou(function () {
    var sh = _diagFeuille(true), toutes = _diagLire(sh), ex = null, prop = false;
    for (var i = 0; i < toutes.length; i++) if (toutes[i].id === id) ex = toutes[i];
    if (id && !ex) return { error: 'not found' };
    var f;
    if (ex && (a.valideur || (ex.statut === 'brouillon' && ex.auteur === a.moi))) {
      f = ex;                                       // modification en place
    } else if (ex && ex.statut === 'valide') {
      prop = true;                                  // proposition de modification
      f = null;
      for (var j = 0; j < toutes.length; j++) {
        var t = toutes[j];
        if (t.statut === 'brouillon' && t.remplace === ex.id && t.auteur === a.moi) f = t;
      }
      if (!f) f = { id: Utilities.getUuid(), statut: 'brouillon', remplace: ex.id,
                    auteur: a.moi, auteurNom: a.nom, creeLe: maintenant };
    } else if (ex) {
      return { error: 'forbidden' };                // brouillon d'un autre
    } else {
      f = { id: Utilities.getUuid(), statut: a.valideur ? 'valide' : 'brouillon',
            auteur: a.moi, auteurNom: a.nom, creeLe: maintenant };
      if (a.valideur) { f.valideParNom = a.nom; f.valideLe = maintenant; }
    }
    _diagTraduireFiche(c, (f.en ? f : ex) || null);
    // Une fiche validee (ou publiee d'office par un validateur) doit rester complete dans les deux langues.
    if (f.statut === 'valide' && !_diagBilingue(c)) {
      if (!ex) { f.statut = 'brouillon'; delete f.valideParNom; delete f.valideLe; }
      else return { error: 'traduction impossible' };
    }
    DIAG_CHAMPS.forEach(function (k) { f[k] = c[k]; });
    f.modifieParNom = a.nom; f.modifieLe = maintenant;
    _diagEcrire(sh, f);
    var r = { ok: true, fiche: _diagVue(f, a) };
    if (prop) r.proposition = true;
    return r;
  });
}

// { action:'validediag', token, id } -> { ok, fiche } — validateur seulement.
// Une proposition remplace le contenu de la fiche d'origine, puis disparait.
function valideDiag(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  if (!a.valideur) return { error: 'forbidden' };
  var id = String(body.id || '');
  var maintenant = new Date().toISOString();
  return _avecVerrou(function () {
    var sh = _diagFeuille(false), toutes = _diagLire(sh), f = null, cible = null;
    for (var i = 0; i < toutes.length; i++) if (toutes[i].id === id) f = toutes[i];
    if (!f) return { error: 'not found' };
    if (f.statut !== 'brouillon') return { error: 'deja validee' };
    if (!_diagBilingue(f)) return { error: 'traduction incomplete' };
    if (f.remplace) for (var j = 0; j < toutes.length; j++) if (toutes[j].id === f.remplace) cible = toutes[j];
    if (cible) {
      DIAG_CHAMPS.forEach(function (k) { cible[k] = f[k]; });
      cible.modifieParNom = f.auteurNom; cible.modifieLe = f.modifieLe;
      cible.valideParNom = a.nom; cible.valideLe = maintenant;
      _diagEcrire(sh, cible);
      sh.deleteRow(f._ligne);                      // en dernier : decale les lignes suivantes
      return { ok: true, fiche: _diagVue(cible, a), remplacee: cible.id };
    }
    delete f.remplace;                             // l'original a ete supprime entre-temps
    f.statut = 'valide'; f.valideParNom = a.nom; f.valideLe = maintenant;
    _diagEcrire(sh, f);
    return { ok: true, fiche: _diagVue(f, a) };
  });
}

// { action:'deletediag', token, id } -> { ok }
// Validateur : toute fiche. Autres : leurs propres brouillons seulement.
function deleteDiag(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var id = String(body.id || '');
  return _avecVerrou(function () {
    var sh = _diagFeuille(false), toutes = _diagLire(sh), f = null;
    for (var i = 0; i < toutes.length; i++) if (toutes[i].id === id) f = toutes[i];
    if (!f) return { error: 'not found' };
    if (!a.valideur && !(f.statut === 'brouillon' && f.auteur === a.moi)) return { error: 'forbidden' };
    sh.deleteRow(f._ligne);
    return { ok: true };
  });
}

/* A EXECUTER UNE FOIS dans l'editeur (menu Executer), AVANT de deployer la version qui
   porte la base de diagnostic : autorise Google Sheets (scope spreadsheets) et la traduction, et
   cree la feuille dans le Drive d'etrak.portail. Sans ca, le premier enregistrement
   depuis le portail echoue. Le journal affiche l'adresse de la feuille. */
function _authDiag() {
  // Autorise aussi la traduction automatique des fiches (LanguageApp), Steve 2026-10-21.
  Logger.log('Traduction : ' + LanguageApp.translate('Alarme de hauteur', 'fr', 'en'));
  var sh = _avecVerrou(function () { return _diagFeuille(true); });
  Logger.log('Base de diagnostic : ' + sh.getParent().getUrl() + ' (' + (sh.getLastRow() - 1) + ' fiche(s))');
  return sh.getParent().getUrl();
}

/* ========================== BANQUE D'INSTALLATION (v52) ========================== */
// Decision Steve, 2026-10-28/29 : notes d'installation par modele de machine ET par produit
// (ex. Limiteur sur une excavatrice Case CX19) : un grand champ d'informations, des photos,
// pieces et harnais, pieges connus, temps d'installation — aucune section obligatoire.
// Memes regles que la base de diagnostic, dont elle reprend l'appelant (_diagAppelant) :
//  - lecture et saisie : case SAV (savAccess) ; jamais dealer, distributeur, invite, PIN ;
//  - validateurs : case « Valider diag » (diagValidate) — leurs notes et modifications sont
//    publiees d'office (Steve, 2026-10-29) ; celles des autres restent en brouillon, et une
//    modification d'une note validee devient une PROPOSITION (remplace = id) ;
//  - bilingue : _diagPaire (LanguageApp), on n'ecrit que dans la langue de l'ecran.
// STOCKAGE : Google Sheet privee « Banque d'installation - Portail e-Trak » (INST_SHEET_ID)
// et photos dans un dossier Drive prive (INST_FOLDER_ID), les deux dans SENSITIVE_KEYS.
// Photos reduites par la page (1600 px, JPEG, ~350 Ko) ; getinstphoto ne rend QUE un
// fichier de ce dossier — jamais un autre fichier du Drive d'etrak.portail.
// COURRIEL (Steve, 2026-10-29) : a chaque nouvelle note et a chaque nouvelle proposition
// de modification, vers la liste install_emails (tuile Administrateur). Un echec d'envoi
// n'empeche jamais l'enregistrement.
var INST_COLS = ['id', 'statut', 'type', 'fabricant', 'modele', 'produit', 'modifie_le', 'modifie_par', 'donnees'];
var INST_COL_DONNEES = 9;
var INST_MAX_NOTE = 45000;     // caracteres de JSON par note (une cellule en porte 50 000)
var INST_MAX_PHOTO = 700000;   // caracteres base64 (~520 Ko) ; la page envoie ~350 Ko
var INST_PRODUITS = { limiteur: 'Limiteur de portée', godet_avant: 'Limiteur godet avant', idc: 'Indicateur de charge',
                      creusage: 'Guide de creusage', camera: 'Caméra', nacelle: 'Options nacelle',
                      // Balance separee en Scale Pro (loader, retrocaveuse) et Scale Lite (tracteur,
                      // telescopique) — Steve, 2026-12-09. La cle « balance » reste celle de la Scale Pro.
                      balance: 'Balance Scale Pro', balance_lite: 'Balance Scale Lite' };
var INST_SITE = 'https://etraksolutions.github.io/portal-machine-V2/';

function _instFeuille(creer) {
  var id = PROPS.getProperty('INST_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  if (!creer) return null;
  var ss = SpreadsheetApp.create("Banque d'installation - Portail e-Trak");
  var sh = ss.getSheets()[0];
  sh.setName('Notes');
  sh.appendRow(INST_COLS);
  sh.setFrozenRows(1);
  PROPS.setProperty('INST_SHEET_ID', ss.getId());
  return sh;
}
function _instDossier(creer) {
  var id = PROPS.getProperty('INST_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  if (!creer) return null;
  var d = DriveApp.createFolder("Banque d'installation - photos - Portail e-Trak");
  PROPS.setProperty('INST_FOLDER_ID', d.getId());
  return d;
}

function _instLire(sh) {
  var out = [];
  if (!sh) return out;
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    var n;
    try { n = JSON.parse(v[i][INST_COL_DONNEES - 1]); } catch (e) { continue; }
    if (n && n.id) { n._ligne = i + 1; out.push(n); }
  }
  return out;
}
function _instEcrire(sh, n) {
  var copie = {};
  Object.keys(n).forEach(function (k) { if (k !== '_ligne') copie[k] = n[k]; });
  var ligne = [n.id, n.statut, _diagCellule(n.type), _diagCellule(n.fabricant), _diagCellule(n.modele),
               _diagCellule(n.produit), n.modifieLe, _diagCellule(n.modifieParNom), JSON.stringify(copie)];
  if (n._ligne) sh.getRange(n._ligne, 1, 1, ligne.length).setValues([ligne]);
  else sh.appendRow(ligne);
}

function _instBilingue(n) {
  var en = n.en || {};
  return ['texte', 'pieges'].every(function (k) { return !(n[k] || en[k]) || !!(n[k] && en[k]); });
}
// Liste blanche de ce qui sort vers la page : jamais un courriel.
function _instVue(n, a) {
  var en = n.en || {};
  return { id: n.id, statut: n.statut, type: n.type, fabricant: n.fabricant, modele: n.modele,
           produit: n.produit, option: n.option || '', temps: n.temps || '', texte: n.texte || '',
           photos: n.photos || [], pieces: (n.pieces || []).map(function (p) { return { txt: p.txt, qte: p.qte }; }),
           pieges: n.pieges || '', en: { texte: en.texte || '', pieges: en.pieges || '', temps: en.temps || '' },
           auteurNom: n.auteurNom || '', creeLe: n.creeLe || '', modifieParNom: n.modifieParNom || '',
           modifieLe: n.modifieLe || '', valideParNom: n.valideParNom || '', valideLe: n.valideLe || '',
           remplace: n.remplace || '', mien: n.auteur === a.moi, bilingue: _instBilingue(n) };
}

// Contenu soumis par la page : champs prevus seulement, longueurs bornees.
function _instContenu(x) {
  if (!x || typeof x !== 'object') return { error: 'invalid note' };
  var str = function (v, n) { return String(v === null || v === undefined ? '' : v).trim().slice(0, n); };
  var en = (x.en && typeof x.en === 'object') ? x.en : {};
  var c = { type: str(x.type, 80), fabricant: str(x.fabricant, 80), modele: str(x.modele, 80),
            produit: str(x.produit, 40), option: str(x.option, 40), temps: str(x.temps, 120),   // 60 -> 120 (Steve, 2026-11-18)
            texte: str(x.texte, 10000), pieges: str(x.pieges, 3000), photos: [], pieces: [],
            enSoumis: { texte: str(en.texte, 10000), pieges: str(en.pieges, 3000), temps: str(en.temps, 120) } };
  if (!c.type || !c.fabricant || !c.modele || !c.produit) return { error: 'modele et produit requis' };
  if (!INST_PRODUITS[c.produit]) return { error: 'produit inconnu' };
  (Array.isArray(x.photos) ? x.photos : []).forEach(function (p) {
    p = String(p || '');
    if (/^[A-Za-z0-9_-]{10,100}$/.test(p) && c.photos.indexOf(p) < 0 && c.photos.length < 40) c.photos.push(p);
  });
  (Array.isArray(x.pieces) ? x.pieces : []).forEach(function (p) {
    if (!p || c.pieces.length >= 60) return;
    var t = str(p.txt, 200);
    if (t) c.pieces.push({ txt: t, qte: str(p.qte, 10) || '1' });
  });
  return c;
}
var INST_CHAMPS = ['type', 'fabricant', 'modele', 'produit', 'option', 'temps', 'texte', 'photos', 'pieces', 'pieges', 'en', 'src'];

function _instTraduire(c, avant) {
  avant = avant || {};
  var ae = avant.en || {}, as = avant.src || {}, so = c.enSoumis || {}, en = {}, src = {};
  // temps : traduit aussi (Steve, 2026-11-18), mais pas exige pour valider (_instBilingue).
  ['texte', 'pieges', 'temps'].forEach(function (k) {
    var r = _diagPaire(c[k], so[k], avant[k], ae[k], as[k], k === 'temps' ? _instTraduireTemps : null);
    c[k] = r.fr; en[k] = r.en; src[k] = r.src;
  });
  src.tempsV = 2;                             // traduit avec _instTraduireTemps (voir plus bas)
  c.en = en; c.src = src;
  delete c.enSoumis;
}

// Google lisait « 4 à 5 h » comme une heure de la journee (« 4 to 5 a.m. ») et « limiteur »
// comme « speed limiter » (34 notes, 2026-11-18). On lui envoie donc « 4 à 5 heures » et
// « limiteur de portée » ; le texte francais enregistre, lui, ne change pas.
function _instPreparerTemps(t) {
  return String(t || '').replace(/(\d)\s*h\b/g, '$1 heures')
                        .replace(/\blimiteurs?\b(?! de portée)/gi, function (m) { return m + ' de portée'; });
}
function _instTraduireTemps(t, de, vers) {
  return _diagTraduire(de === 'fr' ? _instPreparerTemps(t) : t, de, vers);
}

// A EXECUTER UNE FOIS dans l'editeur apres le deploiement (Steve, 2026-11-18) : traduit en
// anglais le « Temps d'installation » des notes enregistrees avant que ce champ soit traduit.
// Ne touche que les notes qui ont un temps en francais et pas encore d'anglais. Les traductions
// se font HORS verrou (une par valeur distincte), puis l'ecriture relit la feuille sous verrou.
// Relancable sans risque : une note deja traduite est sautee.
// Google refuse les rafales (« Trop d'appels effectues en peu de temps : translate ») : 1 s entre
// deux traductions, et arret apres ~4 min 30 (limite de 6 min d'Apps Script) — relancer pour la
// suite tant que « restantes » n'est pas 0 (Steve, 2026-11-18).
// 2e passe (v68) : refait aussi les temps traduits par l'ancienne methode (src.temps 'fr' sans
// src.tempsV = 2) — ceux du 1er rattrapage, dont les « a.m. ». Un temps ecrit en anglais
// (src.temps 'en') n'est jamais touche.
function _instTempsATraduire(n) {
  var t = String(n.temps || '').trim(), en = n.en || {}, s = n.src || {};
  if (!t) return false;
  if (!en.temps) return true;
  return s.temps === 'fr' && s.tempsV !== 2;
}
function traduireTempsInstallations() {
  var avant = _instLire(_instFeuille(false)), trad = {}, nb = 0, debut = Date.now(), coupe = false;
  avant.forEach(function (n) {
    var t = String(n.temps || '').trim();
    if (!_instTempsATraduire(n) || (t in trad) || coupe) return;
    if (Date.now() - debut > 270000) { coupe = true; return; }
    if (Object.keys(trad).length) Utilities.sleep(1000);
    trad[t] = _instTraduireTemps(t, 'fr', 'en');
  });
  var r = _avecVerrou(function () {
    var sh = _instFeuille(false), echecs = 0;
    _instLire(sh).forEach(function (n) {
      var t = String(n.temps || '').trim();
      if (!_instTempsATraduire(n)) return;
      if (!trad[t]) { echecs++; return; }
      n.en = n.en || {}; n.src = n.src || {};
      n.en.temps = trad[t]; n.src.temps = 'fr'; n.src.tempsV = 2;
      _instEcrire(sh, n); nb++;
    });
    return { traduites: nb, valeurs: Object.keys(trad).length, restantes: echecs };
  });
  Logger.log('Temps d\'installation traduits : ' + JSON.stringify(r));
  return r;
}

// Courriel d'avis — sujet different pour une proposition de modification (Steve, 2026-10-29).
function _instAvis(n, proposition) {
  var dest;
  try { dest = JSON.parse(PROPS.getProperty('install_emails') || '[]'); } catch (e) { dest = []; }
  dest = (Array.isArray(dest) ? dest : []).map(function (x) { return String(x || '').trim(); })
           .filter(function (x) { return /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(x); });
  if (!dest.length) return 'aucun destinataire';
  var esc = function (s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var prod = INST_PRODUITS[n.produit] || n.produit;
  var machine = n.fabricant + ' ' + n.modele;
  var sujet = "Banque d'installation — " + (proposition ? 'Modification proposée' : 'Nouvelle fiche') + ' : ' + prod + ' — ' + machine;
  var lien = INST_SITE + 'installation.html?type=' + encodeURIComponent(n.type) + '&fab=' + encodeURIComponent(n.fabricant) +
             '&modele=' + encodeURIComponent(n.modele) + '&produit=' + encodeURIComponent(n.produit);
  var etat = n.statut === 'valide' ? 'Publiée (écrite par un validateur)'
           : proposition ? 'Proposition en attente d’approbation — la fiche publiée reste inchangée d’ici là'
           : 'Brouillon en attente d’approbation';
  var lignes = [['Machine', n.type + ' — ' + machine], ['Produit', prod],
                ['Écrite par', n.auteurNom + (n.auteurExterne ? ' (' + n.auteurExterne + ', compte externe)' : '')], ['État', etat]];
  var texte = (proposition ? 'Une modification est proposée' : 'Une nouvelle fiche a été ajoutée') + " à la banque d'installation.\n\n" +
              lignes.map(function (l) { return l[0] + ' : ' + l[1]; }).join('\n') + '\n\nOuvrir la fiche : ' + lien + '\n';
  var html = '<p>' + (proposition ? 'Une modification est proposée' : 'Une nouvelle fiche a été ajoutée') + " à la banque d'installation.</p>" +
             '<table style="border-collapse:collapse">' + lignes.map(function (l) {
               return '<tr><td style="padding:2px 12px 2px 0;color:#555">' + esc(l[0]) + '</td><td style="padding:2px 0"><b>' + esc(l[1]) + '</b></td></tr>'; }).join('') +
             '</table><p><a href="' + esc(lien) + '">Ouvrir la fiche dans le portail</a></p>';
  try { return _envoyerCourriel(dest.join(','), sujet, texte, html, 'Portail e-Trak'); }
  catch (e) { Logger.log('installation : avis non envoye : ' + e); return 'echec'; }
}

// { action:'getinst', token } -> { ok, notes, peutValider, nom }
function getInst(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var notes;
  try { notes = _instLire(_instFeuille(false)); } catch (e) { return { error: 'inst unreadable' }; }
  return { ok: true, peutValider: a.valideur, nom: a.nom,
           notes: notes.filter(function (n) { return n.statut === 'valide' || a.valideur || n.auteur === a.moi; })
                       .map(function (n) { return _instVue(n, a); }) };
}

// { action:'saveinst', token, note:{ id?, type, fabricant, modele, produit, ... }, proposer? } -> { ok, note, proposition? }
// proposer:true (Steve, 2026-11-13) : un validateur enregistre comme un technicien — nouvelle note en
// brouillon, modification d'une note validee = proposition — pour qu'un autre validateur (Kevin)
// l'approuve. Sert a la tache hebdomadaire des fiches d'installation.
function saveInst(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var val = a.valideur && body.proposer !== true;   // validateur qui publie directement
  var c = _instContenu(body.note);
  if (c.error) return c;
  if (JSON.stringify(c).length * 2 > INST_MAX_NOTE) return { error: 'note trop longue' };   // x2 : la traduction
  var id = String((body.note && body.note.id) || '');
  var maintenant = new Date().toISOString();
  var avis = null;
  var r = _avecVerrou(function () {
    var sh = _instFeuille(true), toutes = _instLire(sh), ex = null, prop = false;
    for (var i = 0; i < toutes.length; i++) if (toutes[i].id === id) ex = toutes[i];
    if (id && !ex) return { error: 'not found' };
    var n;
    if (ex && (val || (ex.statut === 'brouillon' && ex.auteur === a.moi))) {
      n = ex;                                       // modification en place
    } else if (ex && ex.statut === 'valide') {
      prop = true;                                  // proposition de modification
      n = null;
      for (var j = 0; j < toutes.length; j++) {
        var t = toutes[j];
        if (t.statut === 'brouillon' && t.remplace === ex.id && t.auteur === a.moi) n = t;
      }
      if (!n) {
        n = { id: Utilities.getUuid(), statut: 'brouillon', remplace: ex.id, auteur: a.moi, auteurNom: a.nom, creeLe: maintenant };
        if (a.externe) n.auteurExterne = a.user.role;
        avis = 'proposition';                       // avis a la premiere proposition seulement
      }
    } else if (ex) {
      return { error: 'forbidden' };                // brouillon d'un autre
    } else {
      n = { id: Utilities.getUuid(), statut: val ? 'valide' : 'brouillon', auteur: a.moi, auteurNom: a.nom, creeLe: maintenant };
      if (val) { n.valideParNom = a.nom; n.valideLe = maintenant; }
      if (a.externe) n.auteurExterne = a.user.role;
      avis = 'nouvelle';
    }
    _instTraduire(c, (n.en ? n : ex) || null);
    if (n.statut === 'valide' && !_instBilingue(c)) {
      if (!ex) { n.statut = 'brouillon'; delete n.valideParNom; delete n.valideLe; }
      else return { error: 'traduction impossible' };
    }
    INST_CHAMPS.forEach(function (k) { n[k] = c[k]; });
    n.modifieParNom = a.nom; n.modifieLe = maintenant;
    if (JSON.stringify(n).length > INST_MAX_NOTE) return { error: 'note trop longue' };
    _instEcrire(sh, n);
    var out = { ok: true, note: _instVue(n, a), _n: n };
    if (prop) out.proposition = true;
    return out;
  });
  if (r && r._n) {
    if (avis) _instAvis(r._n, avis === 'proposition');   // hors verrou : Graph peut prendre 1-2 s
    delete r._n;
  }
  return r;
}

// { action:'validateinst', token, id } -> { ok, note } — validateur seulement.
function valideInst(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  if (!a.valideur) return { error: 'forbidden' };
  var id = String(body.id || '');
  var maintenant = new Date().toISOString();
  return _avecVerrou(function () {
    var sh = _instFeuille(false), toutes = _instLire(sh), n = null, cible = null;
    for (var i = 0; i < toutes.length; i++) if (toutes[i].id === id) n = toutes[i];
    if (!n) return { error: 'not found' };
    if (n.statut !== 'brouillon') return { error: 'deja validee' };
    if (!_instBilingue(n)) return { error: 'traduction incomplete' };
    if (n.remplace) for (var j = 0; j < toutes.length; j++) if (toutes[j].id === n.remplace) cible = toutes[j];
    if (cible) {
      INST_CHAMPS.forEach(function (k) { cible[k] = n[k]; });
      cible.modifieParNom = n.auteurNom; cible.modifieLe = n.modifieLe;
      cible.valideParNom = a.nom; cible.valideLe = maintenant;
      _instEcrire(sh, cible);
      sh.deleteRow(n._ligne);                      // en dernier : decale les lignes suivantes
      return { ok: true, note: _instVue(cible, a), remplacee: cible.id };
    }
    delete n.remplace;
    n.statut = 'valide'; n.valideParNom = a.nom; n.valideLe = maintenant;
    _instEcrire(sh, n);
    return { ok: true, note: _instVue(n, a) };
  });
}

// { action:'deleteinst', token, id } -> { ok } — validateur : toute note ; autres : leurs brouillons.
// Les photos restent dans le dossier (une proposition peut partager celles de l'original).
function deleteInst(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var id = String(body.id || '');
  return _avecVerrou(function () {
    var sh = _instFeuille(false), toutes = _instLire(sh), n = null;
    for (var i = 0; i < toutes.length; i++) if (toutes[i].id === id) n = toutes[i];
    if (!n) return { error: 'not found' };
    if (!a.valideur && !(n.statut === 'brouillon' && n.auteur === a.moi)) return { error: 'forbidden' };
    sh.deleteRow(n._ligne);
    return { ok: true };
  });
}

// { action:'uploadinstphoto', token, type:'image/jpeg', data:<base64> } -> { ok, id }
function uploadInstPhoto(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var data = String(body.data || '');
  if (!data || data.length > INST_MAX_PHOTO) return { error: 'photo trop grosse' };
  var octets;
  try { octets = Utilities.base64Decode(data); } catch (e) { return { error: 'photo illisible' }; }
  // JPEG seulement (la page convertit toujours) : signature FF D8 FF
  if (octets.length < 4 || (octets[0] & 255) !== 0xFF || (octets[1] & 255) !== 0xD8 || (octets[2] & 255) !== 0xFF) return { error: 'photo illisible' };
  var nom = 'inst_' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg';
  var f = _avecVerrou(function () { return _instDossier(true); }).createFile(Utilities.newBlob(octets, 'image/jpeg', nom));
  f.setDescription('Ajoutee par ' + a.nom);
  return { ok: true, id: f.getId() };
}

// { action:'getinstphoto', token, id } -> { ok, type, data } — fichier du dossier SEULEMENT.
function getInstPhoto(body) {
  var a = _diagAppelant(body);
  if (a.error) return a;
  var id = String(body.id || '');
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) return { error: 'not found' };
  var dossierId = PROPS.getProperty('INST_FOLDER_ID');
  if (!dossierId) return { error: 'not found' };
  var f;
  try { f = DriveApp.getFileById(id); } catch (e) { return { error: 'not found' }; }
  var dedans = false, parents = f.getParents();
  while (parents.hasNext()) if (parents.next().getId() === dossierId) dedans = true;
  if (!dedans || f.isTrashed()) return { error: 'not found' };
  var b = f.getBlob();
  return { ok: true, type: 'image/jpeg', data: Utilities.base64Encode(b.getBytes()) };
}

/* A EXECUTER UNE FOIS dans l'editeur (menu Executer), AVANT de deployer la version 52 :
   autorise Google Drive (dossier des photos), cree la feuille et le dossier dans le Drive
   d'etrak.portail. Le journal affiche l'adresse de la feuille. */
function _authInst() {
  var r = _avecVerrou(function () { return { sh: _instFeuille(true), d: _instDossier(true) }; });
  Logger.log("Banque d'installation : " + r.sh.getParent().getUrl() + ' (' + (r.sh.getLastRow() - 1) + ' note(s))');
  Logger.log('Dossier des photos : ' + r.d.getName() + ' (' + r.d.getFiles().hasNext() + ')');
  return r.sh.getParent().getUrl();
}

/* A EXECUTER UNE FOIS dans l'editeur (menu Executer) pour autoriser l'envoi
   de courriels (scope script.send_mail). Le courriel de test part a la personne
   qui execute la fonction.
   L'adresse etait ecrite EN DUR ici (robin@gryb.ca) : Robin n'est plus chez
   e-Trak et ne doit plus recevoir de courriel du portail (Jacquot, 2026-09-03).
   Session.getEffectiveUser() ne peut pas se perimer — c'est toujours celui qui
   lance la fonction, donc celui qui a besoin de voir le resultat. */
function _authMail() {
  var moi = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(moi, 'Autorisation e-Trak', 'Autorisation MailApp OK — l\'envoi de soumissions est maintenant actif.');
  return moi;
}

/* ============================ ENVOI SOUMISSION ============================ */
// Envoie la demande de soumission par courriel (vrai tableau HTML construit
// cote portail). Destinataires fournis par le portail puis valides ; le PIN
// est deja verifie en amont (writeActions). Courriel envoye depuis le compte
// proprietaire du script ; replyTo = la personne qui fait la demande.
function sendSoumission(body) {
  var RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  var to = String(body.to || '')
    .split(/[,;]+/)
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return RE.test(s); });
  if (!to.length) return { error: 'no_recipients' };

  var cc = (body.cc && RE.test(String(body.cc).trim())) ? String(body.cc).trim() : '';
  var replyTo = (body.replyTo && RE.test(String(body.replyTo).trim())) ? String(body.replyTo).trim() : '';
  var subject = String(body.subject || 'Demande de soumission e-Trak').slice(0, 200);
  var html = String(body.html || '');
  var text = String(body.text || 'Voir la version HTML de ce courriel.');

  try {
    _envoyerCourriel(to.join(','), subject, text, html, 'Portail e-Trak', { cc: cc, replyTo: replyTo });
  } catch (err) {
    Logger.log('sendSoumission error: ' + err);
    return { error: 'send_failed' };
  }
  return { ok: true, to: to.join(','), cc: cc };
}

/* ============================ KEY-VALUE STORE ============================ */
// Backwards-compatible avec les Script Properties existantes
// (kit_override_*, notes_*, db_flags, db_changelog, authorized_users_v2, etc.)

function kvGet(key) {
  if (!key) return '';
  // Cles sensibles (mots de passe) et sessions : jamais lisibles par le GET public.
  // Les clients authentifies passent par action=listusers.
  if (SENSITIVE_KEYS.indexOf(key) >= 0 || key.indexOf(SESSION_PREFIX) === 0 || _isReservedKey(key)) return '';
  // Etape 3 du correctif du 2026-10-06 : ces cles ne se lisent plus que par getprivate.
  if (LECTURE_PUBLIQUE_FERMEE && _isPrivateReadKey(key)) return '';
  return PROPS.getProperty(key) || '';
}
function kvSave(key, value) {
  if (!key) throw new Error('key required');
  if (key.indexOf(SESSION_PREFIX) === 0 || _isReservedKey(key)) throw new Error('reserved key');
  var v = (typeof value === 'string') ? value : JSON.stringify(value);
  PROPS.setProperty(key, v);
  return true;
}
function kvDelete(key) {
  if (!key) throw new Error('key required');
  if (key.indexOf(SESSION_PREFIX) === 0 || _isReservedKey(key)) throw new Error('reserved key');
  PROPS.deleteProperty(key);
  return true;
}
function kvList(prefix) {
  var all = PROPS.getProperties();
  var keys = [];
  for (var k in all) {
    if (k.indexOf(prefix) !== 0) continue;
    // Les tokens de session sont DANS le nom de cle -> exclus de tout listing
    if (k.indexOf(SESSION_PREFIX) === 0 || SENSITIVE_KEYS.indexOf(k) >= 0 || _isReservedKey(k)) continue;
    keys.push(k);
  }
  return keys.sort();
}

/* ============================ GITHUB API ============================ */

function ghHeaders() {
  var token = _prop('GITHUB_TOKEN', '');
  if (!token) throw new Error('GITHUB_TOKEN script property not set');
  return {
    'Authorization': 'Bearer ' + token,
    'Accept': 'application/vnd.github.v3+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

function ghReadFile() {
  var repo   = _prop('GITHUB_REPO', 'ETrakSolutions/portal-machine-V2');
  var branch = _prop('GITHUB_BRANCH', 'main');
  var path   = _prop('GITHUB_FILE_PATH', 'data/machines.json');
  var url = 'https://api.github.com/repos/' + repo + '/contents/' + path + '?ref=' + branch;
  var resp = UrlFetchApp.fetch(url, { method: 'get', headers: ghHeaders(), muteHttpExceptions: true });
  var code = resp.getResponseCode();
  if (code !== 200) throw new Error('GitHub read failed (' + code + '): ' + resp.getContentText());
  var info = JSON.parse(resp.getContentText());

  // L'API Contents ne renvoie PAS le contenu pour les fichiers > 1 Mo
  // (content:"" / encoding:"none"). machines.json fait ~12 Mo, on bascule donc
  // sur l'API Git Blobs (base64, jusqu'a 100 Mo) pour le contenu, en gardant le
  // sha de l'API Contents pour des ecritures conflict-safe.
  var b64;
  if (info.content && info.encoding === 'base64') {
    b64 = info.content;
  } else {
    var blobUrl = 'https://api.github.com/repos/' + repo + '/git/blobs/' + info.sha;
    var blobResp = UrlFetchApp.fetch(blobUrl, { method: 'get', headers: ghHeaders(), muteHttpExceptions: true });
    var blobCode = blobResp.getResponseCode();
    if (blobCode !== 200) throw new Error('GitHub blob read failed (' + blobCode + '): ' + blobResp.getContentText());
    var blob = JSON.parse(blobResp.getContentText());
    if (blob.encoding !== 'base64') throw new Error('Unexpected blob encoding: ' + blob.encoding);
    b64 = blob.content;
  }
  var content = Utilities.newBlob(Utilities.base64Decode(b64.replace(/\n/g, ''))).getDataAsString();
  return { content: content, sha: info.sha, size: info.size };
}

// Helpers REST GitHub (JSON in/out)
function ghApiBase() {
  return 'https://api.github.com/repos/' + _prop('GITHUB_REPO', 'ETrakSolutions/portal-machine-V2');
}
function ghGet_(url) {
  var resp = UrlFetchApp.fetch(url, { method: 'get', headers: ghHeaders(), muteHttpExceptions: true });
  var code = resp.getResponseCode();
  if (code !== 200) throw new Error('GitHub GET failed (' + code + ') ' + url + ': ' + resp.getContentText());
  return JSON.parse(resp.getContentText());
}
function ghSend_(url, payload, method) {
  var resp = UrlFetchApp.fetch(url, {
    method: method || 'post', headers: ghHeaders(),
    contentType: 'application/json',
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('GitHub ' + (method || 'post').toUpperCase() + ' failed (' + code + ') ' + url + ': ' + resp.getContentText());
  }
  return JSON.parse(resp.getContentText());
}

/**
 * Ecriture via l'API Git Data (blob -> tree -> commit -> ref).
 * Necessaire car machines.json fait ~12 Mo : l'API Contents (PUT) n'est pas fiable
 * au-dela de 1 Mo. La mise a jour de la ref se fait SANS force, donc un commit
 * concurrent fait echouer le PATCH (422 non-fast-forward) -> on retry.
 */
function ghCommitFile(newContent, commitMessage) {
  var base   = ghApiBase();
  var branch = _prop('GITHUB_BRANCH', 'main');
  var path   = _prop('GITHUB_FILE_PATH', 'data/machines.json');

  var ref = ghGet_(base + '/git/ref/heads/' + branch);   // { object: { sha } }
  var headSha = ref.object.sha;
  var headCommit = ghGet_(base + '/git/commits/' + headSha);
  var baseTree = headCommit.tree.sha;

  var blob = ghSend_(base + '/git/blobs', {
    content: Utilities.base64Encode(newContent, Utilities.Charset.UTF_8),
    encoding: 'base64'
  });
  var tree = ghSend_(base + '/git/trees', {
    base_tree: baseTree,
    tree: [{ path: path, mode: '100644', type: 'blob', sha: blob.sha }]
  });
  var commit = ghSend_(base + '/git/commits', {
    message: commitMessage || 'Auto: portail UI update',
    tree: tree.sha,
    parents: [headSha]
  });
  ghSend_(base + '/git/refs/heads/' + branch, { sha: commit.sha, force: false }, 'patch');
  return { ok: true, commit: commit.sha };
}

/**
 * Lecture transactionnelle : lit le JSON, applique modifyFn, ecrit via Git Data API.
 * Retry jusqu'a 3x si la ref a bouge entre read et write (422 non-fast-forward).
 */
function ghUpdateJson(modifyFn, commitMessage) {
  for (var attempt = 0; attempt < 3; attempt++) {
    var file = ghReadFile();
    var data;
    try { data = JSON.parse(file.content); }
    catch (e) { throw new Error('JSON parse error: ' + e); }
    modifyFn(data);
    var newContent = JSON.stringify(data);  // compact (machines.json 12 Mo ecrit rarement, mais autant ne pas gonfler)
    try {
      return ghCommitFile(newContent, commitMessage);
    } catch (e) {
      // 422 = non-fast-forward (ref a bouge), 409 = conflit : on retry
      if ((String(e).indexOf('422') >= 0 || String(e).indexOf('409') >= 0) && attempt < 2) {
        Utilities.sleep(500 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
  throw new Error('ghUpdateJson failed after 3 attempts');
}

/* ============================ OVERRIDES FILE (data/overrides.json) ============================ */
// Petit fichier (~1 Mo) qui contient UNIQUEMENT les _bom / _notes editables.
// Ecrit via l'API Contents (un seul PUT) -> rapide (~2-5 s), contrairement aux 12 Mo
// de machines.json. Structure miroir : { type:{ fab:{ annee:{ modele:{ _bom, _notes } } } } }.

// Table CANONIQUE type -> slug (identique cote frontend overrides-loader.js et migration).
var OV_TYPE_SLUGS = {
  'Excavatrice': 'excavatrice',
  'Pompe a Beton': 'pompe-a-beton',
  'Grue Mobile': 'grue-mobile',
  'Camion Girafe (Boom Truck)': 'camion-girafe',
  'Telehandler': 'telehandler',
  'Foreuse': 'foreuse',
  'Camion Vacuum': 'camion-vacuum',
  'Retrocaveuse': 'retrocaveuse',
  'Loader': 'loader',
  'Nacelle': 'nacelle',
  'Tracteur': 'tracteur'
};
// Chemin du fichier overrides pour un type. Decoupe par type -> chaque fichier reste petit,
// les ecritures sont isolees (editer une grue ne touche pas le fichier des excavatrices).
function _ovFilePath(type) {
  var slug = OV_TYPE_SLUGS[type];
  if (!slug) throw new Error('Type inconnu pour overrides: ' + type);
  return 'data/overrides/' + slug + '.json';
}

function ohReadFile(type) {
  var repo   = _prop('GITHUB_REPO', 'ETrakSolutions/portal-machine-V2');
  var branch = _prop('GITHUB_BRANCH', 'main');
  var path   = _ovFilePath(type);
  var url = 'https://api.github.com/repos/' + repo + '/contents/' + path + '?ref=' + branch;
  var resp = UrlFetchApp.fetch(url, { method: 'get', headers: ghHeaders(), muteHttpExceptions: true });
  var code = resp.getResponseCode();
  if (code === 404) return { content: '{}', sha: null };   // fichier pas encore cree
  if (code !== 200) throw new Error('overrides read failed (' + code + '): ' + resp.getContentText());
  var info = JSON.parse(resp.getContentText());
  var b64;
  if (info.content && info.encoding === 'base64') {
    b64 = info.content;
  } else {
    // Filet de securite si overrides.json depasse 1 Mo un jour (Contents API ne renvoie plus le contenu)
    var blobResp = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/git/blobs/' + info.sha,
      { method: 'get', headers: ghHeaders(), muteHttpExceptions: true });
    if (blobResp.getResponseCode() !== 200) throw new Error('overrides blob read failed: ' + blobResp.getContentText());
    b64 = JSON.parse(blobResp.getContentText()).content;
  }
  var content = Utilities.newBlob(Utilities.base64Decode(b64.replace(/\n/g, ''))).getDataAsString();
  return { content: content, sha: info.sha };
}

function ohWriteFile(newContent, commitMessage, sha, type) {
  var repo   = _prop('GITHUB_REPO', 'ETrakSolutions/portal-machine-V2');
  var branch = _prop('GITHUB_BRANCH', 'main');
  var path   = _ovFilePath(type);
  var url = 'https://api.github.com/repos/' + repo + '/contents/' + path;
  var payload = {
    message: commitMessage || 'UI: overrides update',
    content: Utilities.base64Encode(newContent, Utilities.Charset.UTF_8),
    branch: branch
  };
  if (sha) payload.sha = sha;   // omis => creation du fichier
  var resp = UrlFetchApp.fetch(url, {
    method: 'put', headers: ghHeaders(),
    contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  if (code !== 200 && code !== 201) throw new Error('overrides write failed (' + code + '): ' + resp.getContentText());
  var result = JSON.parse(resp.getContentText());
  return { ok: true, commit: result.commit && result.commit.sha };
}

function ohUpdateJson(type, modifyFn, commitMessage) {
  for (var attempt = 0; attempt < 4; attempt++) {
    var file = ohReadFile(type);
    var data;
    try { data = JSON.parse(file.content); }
    catch (e) { data = {}; }
    modifyFn(data);
    var newContent = JSON.stringify(data);  // compact : ~3x plus petit que pretty -> repousse le plafond 1 Mo
    try {
      return ohWriteFile(newContent, commitMessage, file.sha, type);
    } catch (e) {
      // 409 = sha perime (commit concurrent) : on relit et on reessaie
      if (String(e).indexOf('409') >= 0 && attempt < 3) { Utilities.sleep(400 * (attempt + 1)); continue; }
      throw e;
    }
  }
  throw new Error('ohUpdateJson failed after 4 attempts');
}

function _ovPath(data, type, fab, annee, modele) {
  if (!data[type])             data[type] = {};
  if (!data[type][fab])        data[type][fab] = {};
  if (!data[type][fab][annee]) data[type][fab][annee] = {};
  if (!data[type][fab][annee][modele]) data[type][fab][annee][modele] = {};
  return data[type][fab][annee][modele];
}

/* ============================ MACHINE OPERATIONS ============================ */

function _machinePath(data, type, fab, annee, modele) {
  if (!data[type])              data[type] = {};
  if (!data[type][fab])         data[type][fab] = {};
  if (!data[type][fab][annee])  data[type][fab][annee] = {};
  if (!data[type][fab][annee][modele]) data[type][fab][annee][modele] = { Image: '' };
  return data[type][fab][annee][modele];
}

function _validateMachineKeys(body) {
  if (!body.type)   throw new Error('type required');
  if (!body.fab)    throw new Error('fab required');
  if (!body.modele) throw new Error('modele required');
  if (!body.annee)  throw new Error('annee required');
}

function updateMachineBom(body) {
  _validateMachineKeys(body);
  var bomOverride = body.bomOverride || {};
  // Option B : ecrit dans data/overrides.json (rapide). Le harnais vit dans _bom.harnais.
  return ohUpdateJson(body.type, function (data) {
    var entry = _ovPath(data, body.type, body.fab, body.annee, body.modele);
    entry._bom = bomOverride;
  }, 'UI: BOM ' + body.fab + ' ' + body.modele + ' (' + body.annee + ')');
}

// Ecrit le _bom de PLUSIEURS annees d'un meme modele en UNE SEULE transaction
// (pour "Appliquer a toutes les annees") -> evite les conflits d'ecritures paralleles.
// body : { type, fab, modele, items: [ { annee, bomOverride }, ... ], pin }
function updateMachineBomBulk(body) {
  if (!body.type)   throw new Error('type required');
  if (!body.fab)    throw new Error('fab required');
  if (!body.modele) throw new Error('modele required');
  if (!Array.isArray(body.items) || !body.items.length) throw new Error('items required');
  return ohUpdateJson(body.type, function (data) {
    body.items.forEach(function (it) {
      if (!it || !it.annee) return;
      var entry = _ovPath(data, body.type, body.fab, it.annee, body.modele);
      entry._bom = it.bomOverride || {};
    });
  }, 'UI: BOM multi-annees ' + body.fab + ' ' + body.modele + ' (' + body.items.length + ' annees)');
}

function updateMachineSpecs(body) {
  _validateMachineKeys(body);
  var specs = body.specs || {};
  return ghUpdateJson(function (data) {
    var entry = _machinePath(data, body.type, body.fab, body.annee, body.modele);
    Object.keys(specs).forEach(function (k) { entry[k] = specs[k]; });
  }, 'UI: specs ' + body.fab + ' ' + body.modele + ' (' + body.annee + ')');
}

// Catalogue BOM global (PN + description longue) par type, dans machines.json[type]._bom_labels.
// Portee GLOBALE : affecte toutes les machines du type. La CLE ("<code> <nom court>") n'est PAS
// modifiee (on ne touche qu'a .pn et .desc) -> ordre preserve, pas de cascade sur les consommateurs.
// body : { type, code, pn?, desc?, pin }
function updateBomLabels(body) {
  if (!body.type) throw new Error('type required');
  if (!body.code) throw new Error('code required');
  var code = String(body.code);
  return ghUpdateJson(function (data) {
    var labels = data[body.type] && data[body.type]._bom_labels;
    if (!labels) throw new Error('pas de _bom_labels pour le type: ' + body.type);
    var key = null;
    for (var k in labels) { if (String(k).split(' ')[0] === code) { key = k; break; } }
    if (!key) throw new Error('code introuvable dans _bom_labels: ' + code);
    if (typeof labels[key] !== 'object' || labels[key] === null) labels[key] = {};
    if (body.pn   != null) labels[key].pn   = String(body.pn);
    if (body.desc != null) labels[key].desc = String(body.desc);
  }, 'UI: catalogue _bom_labels ' + body.type + ' ' + code);
}

function updateMachineNotes(body) {
  _validateMachineKeys(body);
  // Option B : ecrit dans data/overrides.json (rapide).
  return ohUpdateJson(body.type, function (data) {
    var entry = _ovPath(data, body.type, body.fab, body.annee, body.modele);
    if (!body.notes) delete entry._notes;
    else entry._notes = body.notes;
    if (body.warning !== undefined) {
        if (!body.warning) delete entry._warning;
        else entry._warning = body.warning;
      }
    // Version anglaise, facultative (decision Jacquot, 2026-09-02). Le portail
    // affiche _notes_en / _warning_en quand la page est en anglais ET que le champ
    // est rempli ; sinon il retombe sur le francais. Le garde « !== undefined » est
    // essentiel : machine.html n'envoie que `notes`, et sans lui chaque sauvegarde
    // depuis cette page effacerait la traduction sans que personne le voie.
    if (body.notes_en !== undefined) {
      if (!body.notes_en) delete entry._notes_en;
      else entry._notes_en = body.notes_en;
    }
    if (body.warning_en !== undefined) {
      if (!body.warning_en) delete entry._warning_en;
      else entry._warning_en = body.warning_en;
    }
    // Nettoie l'entree si plus rien dedans
    if (Object.keys(entry).length === 0) delete data[body.type][body.fab][body.annee][body.modele];
  }, 'UI: notes ' + body.fab + ' ' + body.modele + ' (' + body.annee + ')');
}

function deleteMachine(body) {
  _validateMachineKeys(body);
  // Nettoie d'abord l'override (rapide), puis retire la machine de machines.json (lent, mais rare).
  try {
    ohUpdateJson(body.type, function (data) {
      var t = body.type, f = body.fab, y = body.annee, m = body.modele;
      if (data[t] && data[t][f] && data[t][f][y] && data[t][f][y][m]) {
        delete data[t][f][y][m];
        if (Object.keys(data[t][f][y]).length === 0) delete data[t][f][y];
        if (Object.keys(data[t][f]).length === 0)    delete data[t][f];
      }
    }, 'UI: delete override ' + body.fab + ' ' + body.modele + ' (' + body.annee + ')');
  } catch (e) { /* override absent : on continue */ }

  return ghUpdateJson(function (data) {
    var t = body.type, f = body.fab, y = body.annee, m = body.modele;
    if (data[t] && data[t][f] && data[t][f][y] && data[t][f][y][m]) {
      delete data[t][f][y][m];
      if (Object.keys(data[t][f][y]).length === 0) delete data[t][f][y];
      if (Object.keys(data[t][f]).length === 0)    delete data[t][f];
    }
  }, 'UI: delete ' + body.fab + ' ' + body.modele + ' (' + body.annee + ')');
}

/* ============================ MIGRATION (manuel, une fois) ============================ */
// Migre les overrides existants (Script Properties) vers machines.json (_bom / _notes).
// A lancer UNE FOIS depuis l'editeur (Run > migrateOverridesToJson), avant de basculer
// les lectures du frontend. Idempotent : relancable sans dommage (re-ecrit les memes valeurs).
// Logique de cle identique au frontend :
//   bomKey   = 'kit_override_' + fab.replace(/[^a-zA-Z0-9]/g,'_') + '_' + model.replace(...) + '_' + year
//   notesKey = 'notes_' + fab + '_' + model + '_' + year   (fab/model NON sanitises)

function migrateOverridesToJson() {
  var all = PROPS.getProperties();
  var stats = { bom: 0, notes: 0, machines: 0 };

  ghUpdateJson(function (data) {
    Object.keys(data).forEach(function (type) {
      var byFab = data[type];
      Object.keys(byFab).forEach(function (fab) {
        var byYear = byFab[fab];
        Object.keys(byYear).forEach(function (year) {
          var byModel = byYear[year];
          Object.keys(byModel).forEach(function (model) {
            var entry = byModel[model];
            if (!entry || typeof entry !== 'object') return;
            stats.machines++;

            var bomK = 'kit_override_' + fab.replace(/[^a-zA-Z0-9]/g, '_') + '_' +
                       model.replace(/[^a-zA-Z0-9]/g, '_') + '_' + year;
            if (all[bomK] != null && all[bomK] !== '') {
              try { entry._bom = JSON.parse(all[bomK]); }
              catch (e) { entry._bom = all[bomK]; }
              stats.bom++;
            }

            var notesK = 'notes_' + fab + '_' + model + '_' + year;
            if (all[notesK] != null && all[notesK] !== '') {
              entry._notes = all[notesK];
              stats.notes++;
            }
          });
        });
      });
    });
  }, 'Migration: overrides Script Properties -> machines.json (_bom/_notes)');

  Logger.log('Migration terminee. Machines parcourues: ' + stats.machines +
             ' | _bom ecrits: ' + stats.bom + ' | _notes ecrits: ' + stats.notes);
  return stats;
}

/* ============================ SELF-TEST (manuel) ============================ */

function testGithubConnection() {
  try {
    var file = ghReadFile();
    Logger.log('OK - machines.json lu. Taille: ' + file.size + ' bytes, sha: ' + file.sha);
  } catch (e) {
    Logger.log('ERREUR: ' + e);
  }
}

function authWhoami(body) {
  var sess = _getSession(body.token);
  if (!sess) return { ok: false, error: 'invalid session' };
  var user = _findUser(sess.u);
  if (!user || user.active === false) return { ok: false, error: 'user not found' };
  if (user.role !== sess.role) {
    sess.role = user.role;
    PROPS.setProperty(SESSION_PREFIX + body.token, JSON.stringify(sess));
  }
  return { ok: true, user: _publicUser(user) };
}

// L'utilisateur accepte les Conditions d'utilisation + la clause de confidentialite.
// Enregistre la version acceptee + l'horodatage sur son compte (preuve serveur).
// Authentifie par le token de session (pas de PIN). _publicUser renvoie ensuite
// consentVersion dans login/whoami -> le portail sait qui a signe quoi et quand.
function authAcceptConsent(body) {
  var sess = _getSession(body.token);
  if (!sess) return { ok: false, error: 'invalid session' };
  return _avecVerrou(function () { return _acceptConsent(body, sess); });   // meme raison que le mot de passe
}
function _acceptConsent(body, sess) {
  var uname = String(sess.u || '').toLowerCase();
  var users = _users();
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if ((u.username && String(u.username).toLowerCase() === uname) ||
        (u.email && String(u.email).toLowerCase() === uname)) {
      u.consentVersion = Number(body.version) || 1;
      u.consentDate = new Date().toISOString();
      _writeUsers(users);
      return { ok: true, user: _publicUser(u) };
    }
  }
  return { ok: false, error: 'user not found' };
}

// Diagnostic d'envoi de courriel (repris de l'editeur Apps Script le 2026-09-25).
function _diagMail() {
  Logger.log('Quota restant: ' + MailApp.getRemainingDailyQuota());
  MailApp.sendEmail('jcaron@gryb.com', 'TEST diag portail', 'Test direct MailApp depuis Apps Script.');
  Logger.log('sendEmail termine sans erreur');
}

// ===================== ROUTES VENDEURS (Jacquot, 2026-11-09) =====================
// La page « Routes vendeurs e-Trak » (fichier HTML sur SharePoint, HORS du portail) garde
// ici les routes sauvegardees de chaque vendeur : il les retrouve sur tous ses appareils,
// et les administrateurs les consultent en lecture seule (« Routes de l'equipe »).
// Decisions Jacquot 2026-11-09 : comptes INTERNES seulement (ROLES_EXTERNES refuses) ;
// sont stockes le nom de la route, les cles, noms, villes et classes des clients de la
// route, JAMAIS un montant ; chacun ne lit et n'ecrit que SES routes.
// STOCKAGE : Google Sheet privee « Routes vendeurs - Portail e-Trak » (ROUTES_SHEET_ID,
// SENSITIVE_KEYS), une ligne par route — PAS les proprietes (quota 500 Ko). Une route
// supprimee reste une ligne « supprimee » (sinon l'autre appareil la recreerait). La plus
// recente gagne (ts = horodatage en ms pose par la page a chaque changement).
var ROUTES_COLS = ['utilisateur', 'id', 'territoire', 'nom', 'ts', 'supprimee', 'maj', 'donnees'];
var ROUTES_COL_DONNEES = 8;
var ROUTES_TERR = ['QC', 'CA', 'US'];
var ROUTES_MAX = 200;          // routes par vendeur, supprimees comprises
var ROUTES_MAX_ARRETS = 150;
var ROUTES_MAX_JSON = 40000;   // caracteres par route (une cellule en porte 50 000)

function _routesAppelant(body) {
  var sess = _getSession(body.token);
  if (!sess) return { error: 'authentication required' };
  var u = _findUser(sess.u);
  if (!u || u.active === false) return { error: 'authentication required' };
  if (!u.role || ROLES_EXTERNES.indexOf(u.role) >= 0) return { error: 'forbidden' };
  return { moi: _uname(u), nom: String(u.name || u.email || u.username || ''), admin: _isAdminRole(u.role) };
}

function _routesFeuille(creer) {
  var id = PROPS.getProperty('ROUTES_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  if (!creer) return null;
  var ss = SpreadsheetApp.create('Routes vendeurs - Portail e-Trak');
  var sh = ss.getSheets()[0];
  sh.setName('Routes');
  sh.appendRow(ROUTES_COLS);
  sh.setFrozenRows(1);
  PROPS.setProperty('ROUTES_SHEET_ID', ss.getId());
  return sh;
}

function _routesLire(sh) {
  var out = [];
  if (!sh) return out;
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    var r;
    try { r = JSON.parse(v[i][ROUTES_COL_DONNEES - 1]); } catch (e) { continue; }
    if (r && r.id) out.push({ ligne: i + 1, u: String(v[i][0] || '').replace(/^'/, '').toLowerCase(), r: r });
  }
  return out;
}

// Route envoyee par la page : champs prevus seulement, longueurs bornees ; null = refusee.
function _routeNette(x) {
  if (!x || typeof x !== 'object') return null;
  var str = function (v, n) { return String(v === null || v === undefined ? '' : v).trim().slice(0, n); };
  var id = str(x.id, 40), ts = Number(x.ts);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || ROUTES_TERR.indexOf(x.t) < 0 || !isFinite(ts) || ts <= 0) return null;
  if (x.supprimee) return { id: id, t: x.t, ts: ts, supprimee: true, nom: str(x.nom, 80) };
  var cle = function (k) { return str(k, 60); };
  var r = { id: id, t: x.t, ts: ts, nom: str(x.nom, 80) || 'Sans nom', cree: str(x.cree, 10), modif: str(x.modif, 10),
            k: (Array.isArray(x.k) ? x.k : []).slice(0, ROUTES_MAX_ARRETS).map(cle).filter(String),
            depart: str(x.depart, 200), arrivee: str(x.arrivee, 200),
            minv: Math.max(5, Math.min(480, Number(x.minv) || 45)),
            photo: (Array.isArray(x.photo) ? x.photo : []).slice(0, ROUTES_MAX_ARRETS + 50).map(function (p) {
              p = p || {};
              return { k: cle(p.k), nom: str(p.nom, 120), ville: str(p.ville, 80), st: str(p.st, 20), cl: str(p.cl, 8), sens: str(p.sens, 10) };
            }),
            ign: (Array.isArray(x.ign) ? x.ign : []).slice(0, 300).map(cle).filter(String) };
  return JSON.stringify(r).length > ROUTES_MAX_JSON ? null : r;
}

// { action:'syncroutes', token, routes:[...] } -> { ok, routes, ecrites, refusees, admin, nom }
// La page envoie TOUTES ses routes ; le serveur garde la plus recente de chaque id et
// renvoie la liste complete du vendeur (supprimees comprises), que la page adopte.
function syncRoutes(body) {
  var a = _routesAppelant(body);
  if (a.error) return a;
  var recues = Array.isArray(body.routes) ? body.routes : [];
  if (recues.length > ROUTES_MAX) return { error: 'too many routes' };
  return _avecVerrou(function () {
    var sh = _routesFeuille(recues.length > 0);
    var miennes = {}, n = 0, ecrites = 0, refusees = 0, maj = new Date().toISOString();
    _routesLire(sh).forEach(function (x) { if (x.u === a.moi) { miennes[x.r.id] = x; n++; } });
    recues.forEach(function (brut) {
      var r = _routeNette(brut);
      if (!r) { refusees++; return; }
      var ex = miennes[r.id];
      if (ex && Number(ex.r.ts) >= r.ts) return;
      if (!ex && n >= ROUTES_MAX) { refusees++; return; }
      var ligne = [_diagCellule(a.moi), r.id, r.t, _diagCellule(r.nom), r.ts, r.supprimee ? 'oui' : '', maj, JSON.stringify(r)];
      if (ex) sh.getRange(ex.ligne, 1, 1, ligne.length).setValues([ligne]);
      else { sh.appendRow(ligne); n++; }
      miennes[r.id] = { ligne: ex ? ex.ligne : sh.getLastRow(), u: a.moi, r: r };
      ecrites++;
    });
    return { ok: true, routes: Object.keys(miennes).map(function (id) { return miennes[id].r; }),
             ecrites: ecrites, refusees: refusees, admin: a.admin, nom: a.nom };
  });
}

// { action:'getroutesequipe', token } -> { ok, routes:[{vendeur, ...route}] } — administrateurs
// seulement, lecture seule, routes supprimees exclues ; le vendeur est designe par son nom.
function getRoutesEquipe(body) {
  var a = _routesAppelant(body);
  if (a.error) return a;
  if (!a.admin) return { error: 'forbidden' };
  var noms = {};
  _users().forEach(function (u) { noms[_uname(u)] = String(u.name || u.email || u.username || ''); });
  var out = [];
  _routesLire(_routesFeuille(false)).forEach(function (x) {
    if (x.r.supprimee) return;
    var r = { vendeur: noms[x.u] || x.u };
    Object.keys(x.r).forEach(function (k) { if (k !== 'ign') r[k] = x.r[k]; });
    out.push(r);
  });
  return { ok: true, routes: out };
}

// ===================== ROUTES VENDEURS DANS LE PORTAIL (Jacquot, 2026-11-09) =====================
// Tuile « Routes vendeurs » : la page vit dans le portail (routes-vendeurs.html, SANS donnees,
// le site est public) pour marcher sur le telephone. Les fiches clients arrivent du serveur
// apres connexion. Decisions Jacquot 2026-11-09 : AUCUN montant de vente (tendance en
// fleches seulement, seuil +/-10 %, montants dans Master e-Trak) ; contacts des clients
// inclus ; soumission ouverte = numero, date, objet, jamais le montant.
// Publication : construire.py (routes-vendeurs) envoie chaque lundi une charge « commun »
// et une par territoire (gzip + base64), avec le NIP. Le serveur REFUSE toute charge qui
// porte un champ hors liste blanche (ROUTES_CHAMPS_*) : un montant ajoute un jour par
// erreur dans construire.py ne peut pas arriver ici sans qu'on change ce code.
// Stockage : fichiers texte du dossier Drive prive « Routes vendeurs - donnees - Portail
// e-Trak » (ROUTES_DATA_FOLDER_ID, SENSITIVE_KEYS) — jamais les proprietes (quota 500 Ko).
// Acces : administrateurs = tous les territoires ; vendeur = le territoire dont il est le
// representant (nom du compte = nom inscrit dans « commun ».terr) ; ROUTES_ACCES (JSON
// { courriel: ['QC', ...] }) en ajoute sans redeploiement. Comptes externes : jamais.
var ROUTES_CHARGES = ['commun', 'QC', 'CA', 'US'];
var ROUTES_CHAMPS_FICHE = ['k', 'src', 'st', 'nom', 'i', 't', 'prov', 'reg', 'lat', 'lon', 'prec', 'ville', 'rue', 'cp',
  'tel', 'cat', 'ct', 'marques', 'id', 'rep', 'sf', 'sf_proprio', 'ancien', 'gryb', 'gryb_der', 'sf_act', 'der', 'mail',
  'cl', 'fam', 'net', 'pl', 'a1', 'pf', 'cyc', 'sq', 'sqn', 'retard', 'pl_v', 'sf_notes', 'tA', 'tY', 'rk',
  'clv'];   // clv : raison d'une classe ajustee (dealer A d'office, achat unique -> B), jamais un montant (2026-11-20)
var ROUTES_CHAMPS_COMMUN = ['genere', 'fy', 'ref', 'ans', 'der_ecriture', 'coupure_ly', 'terr', 'croisees',
  'sf_instance', 'sf_reps', 'noms_prov', 'stable'];
var ROUTES_CHAMPS_TERR = ['recs', 'lieux', 'lieux_reg', 'rythme'];
var ROUTES_DATA_MAX = 6000000;   // caracteres base64 par charge

function _routesDossier(creer) {
  var id = PROPS.getProperty('ROUTES_DATA_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  if (!creer) return null;
  var d = DriveApp.createFolder('Routes vendeurs - donnees - Portail e-Trak');
  PROPS.setProperty('ROUTES_DATA_FOLDER_ID', d.getId());
  return d;
}
function _routesFichier(dossier, nom) {
  if (!dossier) return null;
  var it = dossier.getFilesByName(nom + '.gz.b64');
  return it.hasNext() ? it.next() : null;
}
function _routesHors(obj, permis) {
  return Object.keys(obj).filter(function (k) { return permis.indexOf(k) < 0; });
}

// Controle de contenu : null = conforme, sinon la raison du refus.
function _routesChargeInvalide(nom, d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return 'invalid payload';
  if (nom === 'commun') {
    var h = _routesHors(d, ROUTES_CHAMPS_COMMUN);
    if (h.length) return 'field not allowed: ' + h.slice(0, 3).join(',');
    if (!d.terr || typeof d.terr !== 'object') return 'missing terr';
    return null;
  }
  var h2 = _routesHors(d, ROUTES_CHAMPS_TERR);
  if (h2.length) return 'field not allowed: ' + h2.slice(0, 3).join(',');
  if (!Array.isArray(d.recs)) return 'missing recs';
  if (d.rythme && _routesHors(d.rythme, ['n4', 'n13']).length) return 'field not allowed: rythme';
  for (var i = 0; i < d.recs.length; i++) {
    var r = d.recs[i];
    if (!r || typeof r !== 'object') return 'invalid record';
    if (r.t !== nom) return 'record outside territory';
    var hr = _routesHors(r, ROUTES_CHAMPS_FICHE);
    if (hr.length) return 'field not allowed: ' + hr.slice(0, 3).join(',');
    if (r.sq) {
      if (!Array.isArray(r.sq)) return 'invalid sq';
      for (var j = 0; j < r.sq.length; j++) if (!Array.isArray(r.sq[j]) || (r.sq[j][3] !== null && r.sq[j][3] !== undefined)) return 'amount in sq';
    }
  }
  return null;
}

// { action:'setroutesdata', pin|token admin, charge:'commun'|'QC'|'CA'|'US', gz } -> { ok, charge, fiches }
function setRoutesData(body) {
  var auth = _authCheck(body);
  if (!auth.ok || !auth.admin) return { error: 'admin role required' };
  var nom = String(body.charge || '');
  if (ROUTES_CHARGES.indexOf(nom) < 0) return { error: 'invalid charge' };
  var gz = String(body.gz || '');
  if (!gz || gz.length > ROUTES_DATA_MAX) return { error: 'invalid size' };
  var d;
  try { d = JSON.parse(_ungzB64(gz)); } catch (e) { return { error: 'invalid gz' }; }
  var pb = _routesChargeInvalide(nom, d);
  if (pb) return { error: pb };
  return _avecVerrou(function () {
    var dossier = _routesDossier(true);
    var f = _routesFichier(dossier, nom);
    if (f) f.setContent(gz); else dossier.createFile(nom + '.gz.b64', gz, 'text/plain');
    return { ok: true, charge: nom, fiches: d.recs ? d.recs.length : 0 };
  });
}

function _routesNorm(s) {
  // Sans String.normalize (moteur Apps Script ancien) : accents usuels du francais.
  var de = '\u00e0\u00e2\u00e4\u00e9\u00e8\u00ea\u00eb\u00ee\u00ef\u00f4\u00f6\u00f9\u00fb\u00fc\u00e7', en = 'aaaeeeeiioouuuc';
  var t = String(s || '').toLowerCase().replace(/[\u00e0\u00e2\u00e4\u00e9\u00e8\u00ea\u00eb\u00ee\u00ef\u00f4\u00f6\u00f9\u00fb\u00fc\u00e7]/g,
    function (c) { return en.charAt(de.indexOf(c)); });
  return t.replace(/\s+/g, ' ').trim();
}

// Territoires remis a un compte interne : tous pour un administrateur, sinon ceux dont il est
// le representant, plus ROUTES_ACCES.
function _routesTerritoires(u, admin, commun) {
  if (admin) return ['QC', 'CA', 'US'];
  var out = [], nom = _routesNorm(u.name);
  Object.keys((commun && commun.terr) || {}).forEach(function (t) {
    if (nom && _routesNorm(commun.terr[t].rep) === nom && ROUTES_CHARGES.indexOf(t) > 0) out.push(t);
  });
  try {
    var ext = JSON.parse(PROPS.getProperty('ROUTES_ACCES') || '{}');
    _idsOf(u).forEach(function (id) {
      (ext[id] || []).forEach(function (t) { if (ROUTES_CHARGES.indexOf(t) > 0 && out.indexOf(t) < 0) out.push(t); });
    });
  } catch (e) {}
  return out;
}

// { action:'getroutesdata', token, verif? } -> { ok, acces:[...], commun:gz, terr:{QC:gz,...} }
// verif:true = la tuile demande seulement si le compte a acces (rien de lourd).
function getRoutesData(body) {
  var a = _routesAppelant(body);
  if (a.error) return a;
  var u = _findUser(_getSession(body.token).u);
  var dossier = _routesDossier(false);
  var fc = _routesFichier(dossier, 'commun');
  if (!fc) return { error: 'routes unavailable' };
  var communGz = fc.getBlob().getDataAsString();
  var commun;
  try { commun = JSON.parse(_ungzB64(communGz)); } catch (e) { return { error: 'routes unreadable' }; }
  var acces = _routesTerritoires(u, a.admin, commun);
  if (!acces.length) return { error: 'forbidden' };
  if (body.verif) return { ok: true, acces: acces };
  var terr = {};
  acces.forEach(function (t) {
    var f = _routesFichier(dossier, t);
    if (f) terr[t] = f.getBlob().getDataAsString();
  });
  return { ok: true, acces: acces, commun: communGz, terr: terr, nom: a.nom, admin: a.admin };
}

// ===================== CORRECTIONS DE CONTACTS -> SALESFORCE (Jacquot, 2026-11-12) =====================
// Demande de Robert : ajouter ou corriger un contact depuis la fiche d'un client dans Routes
// vendeurs, et que Salesforce suive. Decision Jacquot : FILE D'ATTENTE, pas d'ecriture directe.
// La page depose la correction ici (compte interne connecte) ; un script sur le poste de
// Jacquot (routes-vendeurs/appliquer_corrections.py, avec le NIP) la lit, l'ecrit dans
// Salesforce avec ses propres verifications (comptes des vendeurs e-Trak seulement, jamais
// GRYB) et renvoie le resultat. Le serveur ne parle jamais a Salesforce : aucun identifiant
// Salesforce dans Google.
// Stockage : Google Sheet privee « Corrections Salesforce - Portail e-Trak » (CORR_SHEET_ID,
// SENSITIVE_KEYS), une ligne par correction. Une correction n'est modifiable par son auteur
// que tant qu'elle est « attente ».
var CORR_COLS = ['utilisateur', 'id', 'ts', 'etat', 'compte_sf', 'contact_sf', 'fiche', 'maj', 'donnees', 'resultat'];
var CORR_COL_ETAT = 4, CORR_COL_DONNEES = 9, CORR_COL_RESULTAT = 10, CORR_COL_MAJ = 8;
var CORR_ETATS = ['attente', 'faite', 'refusee', 'annulee'];
// v72 (Robert, 2026-12-08) : 'annulee' = retiree par son auteur tant qu'elle etait en attente ;
// jamais rendue au script du poste. quitte:true = le contact a quitte l'entreprise ; orig = signature
// du contact corrige (nom|courriel|tel), pour que la page remplace le contact au lieu d'en ajouter un.
var CORR_MAX = 300;   // par vendeur, toutes epoques confondues

function _corrFeuille(creer) {
  var id = PROPS.getProperty('CORR_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  if (!creer) return null;
  var ss = SpreadsheetApp.create('Corrections Salesforce - Portail e-Trak');
  var sh = ss.getSheets()[0];
  sh.setName('Corrections');
  sh.appendRow(CORR_COLS);
  sh.setFrozenRows(1);
  PROPS.setProperty('CORR_SHEET_ID', ss.getId());
  return sh;
}

function _corrLire(sh) {
  var out = [];
  if (!sh) return out;
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    var c;
    try { c = JSON.parse(v[i][CORR_COL_DONNEES - 1]); } catch (e) { continue; }
    if (!c || !c.id) continue;
    out.push({ ligne: i + 1, u: String(v[i][0] || '').replace(/^'/, '').toLowerCase(), c: c,
               etat: String(v[i][CORR_COL_ETAT - 1] || 'attente'), resultat: String(v[i][CORR_COL_RESULTAT - 1] || ''),
               maj: String(v[i][CORR_COL_MAJ - 1] || '') });
  }
  return out;
}

// Correction envoyee par la page : champs prevus seulement ; null = refusee.
function _corrNette(x) {
  if (!x || typeof x !== 'object') return null;
  var str = function (v, n) { return String(v === null || v === undefined ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, n); };
  var id = str(x.id, 40), ts = Number(x.ts);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || ROUTES_TERR.indexOf(x.t) < 0 || !isFinite(ts) || ts <= 0) return null;
  var sfa = str(x.sfa, 18), sfc = str(x.sfc, 18);
  // v62 (Jacquot 2026-11-12) : compte Salesforce facultatif. Sans compte, la fiche donne de quoi
  // le retrouver ou le creer (nom, adresse, telephone) ; le script du poste decide, pas le serveur.
  if (sfa && !/^001[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$/.test(sfa)) return null;   // compte Salesforce
  if (sfc && !/^003[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$/.test(sfc)) return null;   // contact Salesforce
  var c = { id: id, t: x.t, ts: ts, k: str(x.k, 60), fnom: str(x.fnom, 120), sfa: sfa, sfc: sfc,
            prenom: str(x.prenom, 40), nom: str(x.nom, 80), titre: str(x.titre, 128),
            tel: str(x.tel, 40), cell: str(x.cell, 40), courriel: str(x.courriel, 80).toLowerCase(),
            note: str(x.note, 300), quitte: x.quitte === true, orig: str(x.orig, 200) };
  if (!sfa) {
    var a = x.a || {};
    c.a = { rue: str(a.rue, 200), ville: str(a.ville, 80), prov: str(a.prov, 40), cp: str(a.cp, 20),
            tel: str(a.tel, 40), pays: str(a.pays, 40), epicor: str(a.epicor, 20), st: str(a.st, 20) };
    if (c.fnom.length < 2 || !(c.a.ville || c.a.tel)) return null;                 // de quoi retrouver le compte
  }
  if (!c.nom) return null;                                                          // Salesforce exige le nom
  if (c.courriel && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.courriel)) return null;
  if (!c.quitte && !(c.tel || c.cell || c.courriel || c.titre || c.prenom)) return null;   // rien a ecrire
  return c;
}

// { action:'synccorrections', token, corrections:[...] } -> { ok, corrections:[{...c, etat, resultat}] }
// Comptes internes (comme les routes). Renvoie toutes les corrections du vendeur avec leur etat.
function syncCorrections(body) {
  var a = _routesAppelant(body);
  if (a.error) return a;
  var recues = Array.isArray(body.corrections) ? body.corrections : [];
  if (recues.length > 50) return { error: 'too many corrections' };
  var annuler = Array.isArray(body.annuler) ? body.annuler.map(String) : [];
  if (annuler.length > 50) return { error: 'too many corrections' };
  return _avecVerrou(function () {
    var sh = _corrFeuille(recues.length > 0);
    var miennes = {}, n = 0, refusees = 0, maj = new Date().toISOString();
    _corrLire(sh).forEach(function (x) { if (x.u === a.moi) { miennes[x.c.id] = x; n++; } });
    recues.forEach(function (brut) {
      var c = _corrNette(brut);
      if (!c) { refusees++; return; }
      var ex = miennes[c.id];
      if (ex && (ex.etat !== 'attente' || Number(ex.c.ts) >= c.ts)) return;     // deja traitee ou plus ancienne
      if (!ex && n >= CORR_MAX) { refusees++; return; }
      var ligne = [_diagCellule(a.moi), c.id, c.ts, 'attente', c.sfa, c.sfc, _diagCellule(c.fnom), maj, JSON.stringify(c), ''];
      if (ex) sh.getRange(ex.ligne, 1, 1, ligne.length).setValues([ligne]);
      else { sh.appendRow(ligne); n++; }
      miennes[c.id] = { ligne: ex ? ex.ligne : sh.getLastRow(), u: a.moi, c: c, etat: 'attente', resultat: '', maj: maj };
    });
    // Annulation par l'auteur : seulement ses corrections encore en attente (deja traitee = trop tard).
    var annulees = 0;
    annuler.forEach(function (id) {
      var x = miennes[id];
      if (!x || x.etat !== 'attente' || !sh) return;
      sh.getRange(x.ligne, CORR_COL_ETAT, 1, 1).setValues([['annulee']]);
      sh.getRange(x.ligne, CORR_COL_MAJ, 1, 1).setValues([[maj]]);
      x.etat = 'annulee'; x.maj = maj; annulees++;
    });
    return { ok: true, refusees: refusees, annulees: annulees, corrections: Object.keys(miennes).map(function (id) {
      var x = miennes[id];
      return Object.assign({}, x.c, { etat: x.etat, resultat: x.resultat, maj: x.maj });
    }) };
  });
}

function _corrPin(body) {
  var pin = _prop('PIN', '');
  return !!(body.pin && pin && body.pin === pin);
}

// { action:'getcorrections', pin } -> { ok, corrections:[{...c, auteur, auteur_nom}] } — en attente seulement.
// Reserve au script du poste de Jacquot (NIP) : une session, meme admin, ne suffit pas.
function getCorrections(body) {
  if (!_corrPin(body)) return { error: 'authentication required' };
  var noms = {};
  _users().forEach(function (u) { noms[_uname(u)] = String(u.name || u.email || u.username || ''); });
  // Un « a quitte » n'est rendu qu'au script qui le comprend (quitte_ok:true) : un ancien script
  // le traiterait comme une correction ordinaire et creerait ou modifierait le contact.
  var quitteOk = body.quitte_ok === true;
  return { ok: true, corrections: _corrLire(_corrFeuille(false)).filter(function (x) { return x.etat === 'attente' && (quitteOk || !x.c.quitte); })
    .map(function (x) { return Object.assign({}, x.c, { auteur: x.u, auteur_nom: noms[x.u] || x.u }); }) };
}

// { action:'setcorrections', pin, resultats:[{id, auteur, etat:'faite'|'refusee', resultat}] } -> { ok, maj }
function setCorrections(body) {
  if (!_corrPin(body)) return { error: 'authentication required' };
  var res = Array.isArray(body.resultats) ? body.resultats.slice(0, 200) : [];
  return _avecVerrou(function () {
    var sh = _corrFeuille(false);
    if (!sh) return { ok: true, maj: 0 };
    var parCle = {}, n = 0, quand = new Date().toISOString();
    _corrLire(sh).forEach(function (x) { parCle[x.u + '|' + x.c.id] = x; });
    res.forEach(function (r) {
      r = r || {};
      var x = parCle[String(r.auteur || '').toLowerCase() + '|' + String(r.id || '')];
      if (!x || x.etat !== 'attente' || ['faite', 'refusee'].indexOf(r.etat) < 0) return;
      sh.getRange(x.ligne, CORR_COL_ETAT, 1, 1).setValues([[r.etat]]);
      sh.getRange(x.ligne, CORR_COL_MAJ, 1, 1).setValues([[quand]]);
      sh.getRange(x.ligne, CORR_COL_RESULTAT, 1, 1).setValues([[_diagCellule(String(r.resultat || '').slice(0, 300))]]);
      n++;
    });
    return { ok: true, maj: n };
  });
}

// ===================== NOTES ET ACTIVITES DES FICHES CLIENTS (Jacquot, 2026-11-16) =====================
// Demande de l'equipe de vente : une section de notes sur chaque fiche de Routes vendeurs
// (ex. « en baisse : Val-Trak a pris la releve ») qui sert aussi a inscrire les activites
// du compte (appel, visite, courriel, rencontre). Decisions Jacquot 2026-11-16 :
//  - la note vit ICI (la page est reconstruite chaque lundi) et toute l'equipe la voit tout
//    de suite (comptes internes connectes, tous territoires) ; auteur et date sur chaque note ;
//  - chacun ne modifie ou ne supprime que SES notes ;
//  - chaque note est aussi inscrite comme activite (Task) dans le compte Salesforce e-Trak,
//    par le script du poste de Jacquot (routes-vendeurs/appliquer_corrections.py, NIP) :
//    meme file que les corrections de contacts, le serveur ne parle jamais a Salesforce.
// Stockage : Google Sheet privee « Notes clients - Portail e-Trak » (NOTES_SHEET_ID,
// SENSITIVE_KEYS), une ligne par note. Une note supprimee reste une ligne « supprimee »
// (l'activite Salesforce est alors retiree par le script, et l'autre appareil ne la recree pas).
// sf_etat : attente (a inscrire / a mettre a jour / a retirer), faite, refusee.
var NOTES_COLS = ['utilisateur', 'id', 'ts', 'territoire', 'fiche', 'client', 'supprimee', 'maj', 'donnees',
                  'sf_etat', 'sf_resultat', 'sf_tache'];
var NOTES_COL_ETAT = 10;
var NOTES_GENRES = ['note', 'appel', 'visite', 'courriel', 'rencontre'];
var NOTES_MAX = 3000;        // par auteur, supprimees comprises
var NOTES_TEXTE_MAX = 1000;

function _notesFeuille(creer) {
  var id = PROPS.getProperty('NOTES_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  if (!creer) return null;
  var ss = SpreadsheetApp.create('Notes clients - Portail e-Trak');
  var sh = ss.getSheets()[0];
  sh.setName('Notes');
  sh.appendRow(NOTES_COLS);
  sh.setFrozenRows(1);
  PROPS.setProperty('NOTES_SHEET_ID', ss.getId());
  return sh;
}

function _notesLire(sh) {
  var out = [];
  if (!sh) return out;
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) {
    var n;
    try { n = JSON.parse(v[i][8]); } catch (e) { continue; }
    if (!n || !n.id) continue;
    out.push({ ligne: i + 1, u: String(v[i][0] || '').replace(/^'/, '').toLowerCase(), n: n,
               etat: String(v[i][NOTES_COL_ETAT - 1] || 'attente'), resultat: String(v[i][10] || ''),
               tache: String(v[i][11] || '').replace(/^'/, '') });
  }
  return out;
}

// Note envoyee par la page : champs prevus seulement, longueurs bornees ; null = refusee.
function _noteNette(x) {
  if (!x || typeof x !== 'object') return null;
  var str = function (v, n) { return String(v === null || v === undefined ? '' : v).replace(/[\t]+/g, ' ').trim().slice(0, n); };
  var ligne = function (v, n) { return str(v, n).replace(/[\r\n]+/g, ' '); };
  var id = str(x.id, 40), ts = Number(x.ts);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || ROUTES_TERR.indexOf(x.t) < 0 || !isFinite(ts) || ts <= 0) return null;
  var k = ligne(x.k, 60), fnom = ligne(x.fnom, 120);
  if (!k || fnom.length < 2) return null;
  if (x.supprimee) return { id: id, t: x.t, ts: ts, k: k, fnom: fnom, supprimee: true };
  var sfa = ligne(x.sfa, 18);
  if (sfa && !/^001[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$/.test(sfa)) return null;
  var date = ligne(x.date, 10);
  if (!/^20\d\d-[01]\d-[0-3]\d$/.test(date)) return null;
  var genre = NOTES_GENRES.indexOf(x.genre) >= 0 ? x.genre : null;
  if (!genre) return null;
  var texte = str(x.texte, NOTES_TEXTE_MAX).replace(/\r\n?/g, '\n');
  if (!texte) return null;
  var n = { id: id, t: x.t, ts: ts, k: k, fnom: fnom, sfa: sfa, date: date, genre: genre, texte: texte };
  if (!sfa) {   // de quoi retrouver ou creer le compte Salesforce (comme les corrections v62)
    var a = x.a || {};
    n.a = { rue: ligne(a.rue, 200), ville: ligne(a.ville, 80), prov: ligne(a.prov, 40), cp: ligne(a.cp, 20),
            tel: ligne(a.tel, 40), pays: ligne(a.pays, 40), epicor: ligne(a.epicor, 20), st: ligne(a.st, 20) };
  }
  return n;
}

// { action:'syncnotes', token, notes:[...SES notes nouvelles ou modifiees] }
//   -> { ok, notes:[toutes les notes de l'equipe, supprimees comprises (id seulement)], refusees, moi }
function syncNotes(body) {
  var a = _routesAppelant(body);
  if (a.error) return a;
  var recues = Array.isArray(body.notes) ? body.notes : [];
  if (recues.length > 100) return { error: 'too many notes' };
  var noms = {};
  _users().forEach(function (u) { noms[_uname(u)] = String(u.name || u.email || u.username || ''); });
  return _avecVerrou(function () {
    var sh = _notesFeuille(recues.length > 0);
    var toutes = _notesLire(sh), miennes = {}, n = 0, refusees = 0, maj = new Date().toISOString();
    toutes.forEach(function (x) { if (x.u === a.moi) { miennes[x.n.id] = x; n++; } });
    recues.forEach(function (brut) {
      var c = _noteNette(brut);
      if (!c) { refusees++; return; }
      var ex = miennes[c.id];
      if (ex && Number(ex.n.ts) >= c.ts) return;                       // plus ancienne
      if (ex && ex.n.supprimee) return;                                 // supprimee = definitif
      if (!ex && c.supprimee) return;                                   // jamais arrivee : rien a faire
      if (!ex && n >= NOTES_MAX) { refusees++; return; }
      if (ex && c.supprimee) c = Object.assign({}, ex.n, { ts: c.ts, supprimee: true });
      // Salesforce : a inscrire, a mettre a jour, ou a retirer s'il y a une activite ; sinon rien.
      var etat = c.supprimee && !(ex && ex.tache) ? 'faite' : 'attente';
      var res = c.supprimee && etat === 'faite' ? 'supprimee avant Salesforce' : '';
      var tache = ex ? ex.tache : '';
      var ligne = [_diagCellule(a.moi), c.id, c.ts, c.t, _diagCellule(c.k), _diagCellule(c.fnom), c.supprimee ? 'oui' : '',
                   maj, JSON.stringify(c), etat, res, tache];
      if (ex) sh.getRange(ex.ligne, 1, 1, ligne.length).setValues([ligne]);
      else { sh.appendRow(ligne); n++; }
      var x = { ligne: ex ? ex.ligne : sh.getLastRow(), u: a.moi, n: c, etat: etat, resultat: res, tache: tache };
      if (ex) toutes[toutes.indexOf(ex)] = x; else toutes.push(x);
      miennes[c.id] = x;
    });
    return { ok: true, refusees: refusees, moi: a.moi, notes: toutes.map(function (x) {
      if (x.n.supprimee) return { id: x.n.id, supprimee: true, ts: x.n.ts };
      var o = { id: x.n.id, t: x.n.t, ts: x.n.ts, k: x.n.k, fnom: x.n.fnom, date: x.n.date, genre: x.n.genre,
                texte: x.n.texte, auteur_nom: noms[x.u] || x.u, mienne: x.u === a.moi };
      if (x.u === a.moi) { o.sf_etat = x.etat; o.sf_resultat = x.resultat; }
      return o;
    }) };
  });
}

// { action:'getnotes', pin } -> { ok, notes:[{...note, auteur, auteur_nom, tache}] } — sf_etat « attente » seulement.
// Reserve au script du poste de Jacquot (NIP), comme getcorrections.
function getNotes(body) {
  if (!_corrPin(body)) return { error: 'authentication required' };
  var noms = {};
  _users().forEach(function (u) { noms[_uname(u)] = String(u.name || u.email || u.username || ''); });
  return { ok: true, notes: _notesLire(_notesFeuille(false)).filter(function (x) { return x.etat === 'attente'; })
    .map(function (x) { return Object.assign({}, x.n, { auteur: x.u, auteur_nom: noms[x.u] || x.u, tache: x.tache }); }) };
}

// { action:'setnotes', pin, resultats:[{id, auteur, ts, etat:'faite'|'refusee', resultat, tache}] } -> { ok, maj }
// ts = version de la note traitee : si l'auteur l'a modifiee entre-temps, elle reste « attente ».
function setNotes(body) {
  if (!_corrPin(body)) return { error: 'authentication required' };
  var res = Array.isArray(body.resultats) ? body.resultats.slice(0, 300) : [];
  return _avecVerrou(function () {
    var sh = _notesFeuille(false);
    if (!sh) return { ok: true, maj: 0 };
    var parCle = {}, n = 0;
    _notesLire(sh).forEach(function (x) { parCle[x.u + '|' + x.n.id] = x; });
    res.forEach(function (r) {
      r = r || {};
      var x = parCle[String(r.auteur || '').toLowerCase() + '|' + String(r.id || '')];
      if (!x || x.etat !== 'attente' || ['faite', 'refusee'].indexOf(r.etat) < 0) return;
      if (Number(r.ts) !== Number(x.n.ts)) return;
      var tache = String(r.tache === undefined ? x.tache : r.tache || '');
      if (tache && !/^00T[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$/.test(tache)) return;
      sh.getRange(x.ligne, NOTES_COL_ETAT, 1, 3).setValues([[r.etat, _diagCellule(String(r.resultat || '').slice(0, 300)), tache]]);
      n++;
    });
    return { ok: true, maj: n };
  });
}
