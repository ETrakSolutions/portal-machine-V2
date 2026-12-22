// Banc des rappels d'inactivite aux vendeurs : pause des Fetes et copie a Steve (2026-12-22).
// Code.gs + RappelsInactivite.gs, horloge simulee, envois interceptes.
const fs = require('fs'), vm = require('vm'), path = require('path');
const lire = f => fs.readFileSync(path.join(__dirname, '..', '..', 'apps-script', f), 'utf8');
let store = {}, maintenant = 0, envois = [], journal = [];
class Horloge extends Date { constructor(...a) { if (a.length) super(...a); else super(maintenant); } static now() { return maintenant; } }
const ctx = { Date: Horloge,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in store ? store[k] : null),
    setProperty: (k, v) => { store[k] = String(v); }, deleteProperty: k => { delete store[k]; }, getProperties: () => ({ ...store }) }) },
  Utilities: { formatDate: (d, tz, f) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d.getTime())).slice(0, f.length) },
  MailApp: { sendEmail: (a, sujet, texte, o) => envois.push({ a, sujet, texte, o }) },
  Logger: { log: x => journal.push(String(x)) }, LockService: {}, ContentService: {}, UrlFetchApp: {}, Session: {}, ScriptApp: {}, console };
vm.createContext(ctx); vm.runInContext(lire('Code.gs'), ctx); vm.runInContext(lire('RappelsInactivite.gs'), ctx);
let ok = 0, ko = 0;
const check = (n, c) => { c ? ok++ : ko++; console.log((c ? 'OK    ' : 'ECHEC ') + n); };
const matin = j => { maintenant = Date.parse(j + 'T13:05:00Z'); envois = []; journal = []; ctx.rappelsInactiviteQuotidien(); };   // 8 h 05 a Toronto
const c = (e, v) => ({ username: e, email: e, name: e, role: 'dealer', active: true, vendeurEmail: v });
const actif = (e, j) => { store['user_active_' + e.replace(/[^a-z0-9]/g, '_')] = JSON.stringify({ lastPing: j, lastActivity: j }); };
store = { vendeurs_list: JSON.stringify([{ name: 'Simon', email: 's@e.ca' }, { name: 'Robert', email: 'r@e.ca' }]), inactivite_deploiement: '2026-09-28T16:00:00Z',
  authorized_users_v2: JSON.stringify([c('a@x.ca', 's@e.ca'), c('b@x.ca', 'r@e.ca'), c('d@x.ca', 's@e.ca')]) };
actif('a@x.ca', '2026-10-01T15:00:00Z'); actif('b@x.ca', '2026-10-01T15:00:00Z'); actif('d@x.ca', '2026-12-20T15:00:00Z');

matin('2026-12-22');
check('avant la pause : 1 courriel par vendeur', envois.length === 2 && envois.map(e => e.a).sort().join() === 'r@e.ca,s@e.ca');
check('Steve en copie des deux', envois.every(e => e.o.cc === 'steve@gryb.ca'));
check('palier de 60 jours note', JSON.parse(store.inactivity_notice_a_x_ca).palier === 60);
const avant = JSON.stringify(store); let n = 0;
for (let i = 23; i <= 34; i++) { matin(new Date(Date.UTC(2026, 11, i)).toISOString().slice(0, 10)); n += envois.length; }
check('du 23 decembre au 3 janvier : 0 envoi, rien de note', n === 0 && JSON.stringify(store) === avant);
check('pause ecrite au journal', /en pause du 2026-12-23 au 2027-01-03/.test(journal.join()));
journal = []; ctx.apercuRappelsInactivite();
check('apercu : dit la pause et la copie, n envoie rien', /EN PAUSE/.test(journal.join()) && /steve@gryb\.ca/.test(journal.join()) && envois.length === 0);
matin('2027-01-04');
check('4 janvier : les rappels dus pendant la pause partent, une fois', envois.length === 2 && /94 jours/.test(envois[0].texte) && /3e rappel/.test(envois[0].texte));
check('client encore recent : pas nomme', !envois.some(e => /d@x\.ca/.test(e.texte)));
matin('2027-01-05'); check('5 janvier : pas de doublon', envois.length === 0);
matin('2027-12-24'); check('Fetes suivantes : pas de pause heritee', envois.length > 0);
console.log('\n' + ok + ' OK, ' + ko + ' ECHEC');
process.exit(ko ? 1 : 0);
