// Banc des statistiques d'utilisation (2026-12-22) : jours, soumissions, machines par client ;
// un vendeur ne recoit que les chiffres de SES clients. Horloge simulee.
const fs = require('fs'), vm = require('vm'), path = require('path'), zlib = require('zlib');
const blob = buf => ({ buf, getBytes: () => buf, getDataAsString: () => buf.toString('utf8') });
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'apps-script', 'Code.gs'), 'utf8');
let store = {}, ecritures = 0, maintenant = 0;
class Horloge extends Date { constructor(...a) { if (a.length) super(...a); else super(maintenant); } static now() { return maintenant; } }
const ctx = {
  Date: Horloge,
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in store ? store[k] : null),
    setProperty: (k, v) => { if (k.indexOf('usage_') === 0) ecritures++; store[k] = String(v); },
    deleteProperty: k => { delete store[k]; }, getProperties: () => ({ ...store }) }) },
  Utilities: { getUuid: () => Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2) + '-aaaa-bbbb', sleep: () => {},
    newBlob: d => blob(Buffer.isBuffer(d) ? d : Buffer.from(String(d), 'utf8')),
    gzip: b => blob(zlib.gzipSync(b.buf)), ungzip: b => blob(zlib.gunzipSync(b.buf)),
    base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: s => Buffer.from(s, 'base64'),
    formatDate: (d, tz, f) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d.getTime())).slice(0, f.length) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { createTextOutput: s => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
  Logger: { log: () => {} }, Session: {}, MailApp: {}, UrlFetchApp: {}, console,
};
vm.createContext(ctx); vm.runInContext(src, ctx);
const post = b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }).s);
const get = p => JSON.parse(ctx.doGet({ parameter: p }).s);
const a = iso => { maintenant = Date.parse(iso); };
const u = (e, role, x) => Object.assign({ username: e, email: e, password: 'p', role, name: e, active: true }, x);
const tok = e => post({ action: 'login', username: e, password: 'p' }).token;
const ping = (t, e, activite) => post({ action: 'save', key: 'user_active_' + e.replace(/[^a-z0-9]/g, '_'), pin: t,
  value: JSON.stringify({ lastPing: new Date(maintenant).toISOString(), lastActivity: activite || new Date(maintenant).toISOString() }) });
let ok = 0, ko = 0;
const check = (nom, cond) => { cond ? ok++ : ko++; console.log((cond ? 'OK    ' : 'ECHEC ') + nom); };

a('2026-12-22T15:00:00Z');
store = { PIN: 'PINSECRET', vendeurs_list: JSON.stringify([{ name: 'V1', email: 'v1@e.ca' }, { name: 'V2', email: 'v2@e.ca' }]),
  authorized_users_v2: JSON.stringify([ u('v1@e.ca', 'vente_externe'), u('v2@e.ca', 'vente_externe'), u('adm@e.ca', 'administrateur'), u('tech@e.ca', 'technicien'),
    u('c1@x.ca', 'dealer', { vendeurEmail: 'v1@e.ca' }), u('c2@x.ca', 'dealer', { vendeurEmail: 'v2@e.ca' }), u('c3@x.ca', 'distributeur', { vendeurEmail: 'v1@e.ca' }) ]) };
const v1 = tok('v1@e.ca'), v2 = tok('v2@e.ca'), adm = tok('adm@e.ca'), c1 = tok('c1@x.ca'), c2 = tok('c2@x.ca'), tech = tok('tech@e.ca');
const st = (t, e) => post({ action: 'listmyusers', token: t }).users.find(x => x.email === e).stats;

check('client jamais venu : last null, zeros', st(v1, 'c3@x.ca').last === null && st(v1, 'c3@x.ca').j90.jours === 0);
check('battement accepte', ping(c1, 'c1@x.ca').ok === true);
check('1 jour compte, derniere activite rendue', st(v1, 'c1@x.ca').j30.jours === 1 && st(v1, 'c1@x.ca').last.slice(0, 10) === '2026-12-22');
let e0 = ecritures; a('2026-12-22T18:00:00Z'); ping(c1, 'c1@x.ca'); ping(c1, 'c1@x.ca');
check('meme jour : aucune nouvelle ecriture', ecritures === e0 && st(v1, 'c1@x.ca').j30.jours === 1);
a('2026-12-23T04:30:00Z'); ping(c1, 'c1@x.ca');
check('23 h 30 a Toronto = encore le 22 (pas UTC)', st(v1, 'c1@x.ca').j30.jours === 1);
a('2026-12-23T15:00:00Z'); ping(c1, 'c1@x.ca', '2026-12-23T04:30:00Z');
check('onglet oublie ouvert, sans interaction : journee non comptee', st(v1, 'c1@x.ca').j30.jours === 1);
ping(c1, 'c1@x.ca');
check('vraie interaction le 23 : 2 jours', st(v1, 'c1@x.ca').j30.jours === 2);
check('battement illisible : page jamais bloquee', post({ action: 'save', key: 'user_active_c1_x_ca', pin: c1, value: 'zzz' }).ok === true);

check('soumission 3 machines', post({ action: 'logsoumission', token: c1, machines: 3 }).compte === true);
post({ action: 'logsoumission', token: c1 }); post({ action: 'logsoumission', token: c1, machines: 'x' }); post({ action: 'logsoumission', token: c1, machines: 1e9 });
let s = st(v1, 'c1@x.ca');
check('nombre absent ou invalide = 1, borne a 999', s.j30.soum === 4 && s.j30.mach === 3 + 1 + 1 + 999);
check('sans session : refus', post({ action: 'logsoumission', machines: 1 }).error === 'authentication required');
check('NIP seul : refus', post({ action: 'logsoumission', pin: 'PINSECRET', machines: 1 }).error === 'authentication required');
check('compte interne : non compte', post({ action: 'logsoumission', token: tech, machines: 1 }).compte === false && !('usage_tech_e_ca' in store));
ping(tech, 'tech@e.ca'); check('visite interne : non comptee', !('usage_tech_e_ca' in store));

a('2027-01-05T15:00:00Z'); ping(c1, 'c1@x.ca'); post({ action: 'logsoumission', token: c1, machines: 2 }); s = st(v1, 'c1@x.ca');
check('1er du mois passe : rien ne repart a zero (30 jours)', s.j30.jours === 3 && s.j30.soum === 5 && s.p30.soum === 0);
a('2027-01-21T15:00:00Z'); check('30e jour : le 23 decembre compte encore', st(v1, 'c1@x.ca').j30.soum === 5);
a('2027-01-22T15:00:00Z'); s = st(v1, 'c1@x.ca');
check('31e jour : passe dans les 30 jours precedents', s.j30.soum === 1 && s.j30.mach === 2 && s.p30.soum === 4 && s.j90.soum === 5);
a('2027-03-22T15:00:00Z'); check('90e jour compte', st(v1, 'c1@x.ca').j90.soum === 5);
a('2027-03-24T15:00:00Z'); check('au-dela de 90 jours : sorti', st(v1, 'c1@x.ca').j90.soum === 1);
a('2027-01-05T15:00:00Z'); store.usage_c3_x_ca = JSON.stringify({ '2026-12': [(1 << 21) | (1 << 27), 2, 7] }); s = st(v1, 'c3@x.ca');
check('entree sans detail (deja en service) : total conserve', s.j30.soum === 2 && s.j30.mach === 7 && s.j30.jours === 2);
a('2026-12-29T15:00:00Z'); const c3 = tok('c3@x.ca'); post({ action: 'logsoumission', token: c3, machines: 1 }); s = st(v1, 'c3@x.ca');
check('entree sans detail completee sans rien perdre', s.j30.soum === 3 && s.j30.mach === 8 && JSON.stringify(JSON.parse(store.usage_c3_x_ca)['2026-12'][3]) === '{"28":[2,7],"29":[1,1]}');
check('anciennes pages ouvertes : mois / trois encore rendus', s.mois.soum === 3 && s.trois.soum === 3);
a('2027-01-31T15:00:00Z'); const c1b = tok('c1@x.ca'); ping(c1b, 'c1@x.ca'); check('31 du mois compte', st(v1, 'c1@x.ca').j30.jours === 2 && (JSON.parse(store.usage_c1_x_ca)['2027-01'][0] >>> 30) === 1);
for (let i = 0; i < 20; i++) { a(new Date(Date.UTC(2027, 1 + i, 10, 15)).toISOString()); const t = tok('c1@x.ca'); ping(t, 'c1@x.ca'); post({ action: 'logsoumission', token: t, machines: 2 }); }
check('detail par jour : 5 mois seulement', Object.values(JSON.parse(store.usage_c1_x_ca)).filter(e => e[3]).length === 5);
check('13 mois gardes au plus, cle < 500 octets', Object.keys(JSON.parse(store.usage_c1_x_ca)).length === 13 && store.usage_c1_x_ca.length < 500);

const V1 = tok('v1@e.ca'), V2 = tok('v2@e.ca'), A = tok('adm@e.ca'), C1 = tok('c1@x.ca');
let l = post({ action: 'listmyusers', token: V1 }).users;
check('vendeur 1 : chiffres de ses 2 clients seulement', l.length === 3 && l.filter(x => x.stats).map(x => x.email).sort().join() === 'c1@x.ca,c3@x.ca');
check('vendeur 2 : rien sur le client du vendeur 1', st(V2, 'c1@x.ca') === undefined && !!st(V2, 'c2@x.ca'));
check('admin : chiffres de tous', post({ action: 'listmyusers', token: A }).users.every(x => x.stats));
check('aucun mot de passe ne sort', !JSON.stringify(l).includes('password'));
check('client : liste refusee', post({ action: 'listmyusers', token: C1 }).error === 'permission denied');
check('usage_ illisible par le GET public', get({ action: 'get', key: 'usage_c1_x_ca' }).value === '');
check('usage_ illisible par getprivate, meme admin', post({ action: 'getprivate', key: 'usage_c1_x_ca', token: A }).value === '');
check('usage_ absent des listes', !JSON.stringify(post({ action: 'listkeys', token: A })).includes('usage_'));
const gu = t => post({ action: 'getusage', token: t });
l = gu(A).users;
check('getusage admin : tous les comptes, equipe comprise', l.length === 7 && l.filter(x => x.client).length === 3);
check('getusage : vendeur nomme', l.find(x => x.email === 'c1@x.ca').vendeur === 'V1');
check('getusage : equipe = derniere activite seulement', Object.keys(l.find(x => x.email === 'tech@e.ca').stats).join() === 'last' && !!l.find(x => x.email === 'tech@e.ca').stats.last);
check('getusage : champs en liste blanche', l.every(x => Object.keys(x).join() === 'name,email,role,active,createdAt,client,vendeur,stats'));
check('getusage : vendeur, client et technicien refuses', [V1, C1, tok('tech@e.ca')].every(t => gu(t).error === 'permission denied'));
check('getusage : sans session et avec NIP seul, refus', gu().error === 'authentication required' && post({ action: 'getusage', pin: 'PINSECRET' }).error === 'authentication required');
const avant = store.usage_c1_x_ca; post({ action: 'save', key: 'usage_c1_x_ca', value: '{}', token: C1 }); post({ action: 'delete', key: 'usage_c1_x_ca', token: A });
check('usage_ ni modifiable ni effacable par save / delete', store.usage_c1_x_ca === avant);
check('quota : famille sans courriel', !JSON.stringify(post({ action: 'quota', token: A }).familles.map(f => f.famille)).includes('c1_x'));
store.usage_c1_x_ca = 'abime'; check('cle abimee : zeros, liste intacte', st(V1, 'c1@x.ca').j30.jours === 0);
console.log('\n' + ok + ' OK, ' + ko + ' ECHEC');
process.exit(ko ? 1 : 0);
