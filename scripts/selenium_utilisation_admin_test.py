# -*- coding: utf-8 -*-
"""Administration : carte « Qui se sert du portail ? » (2026-12-22), serveur simule.

Verifie : tuiles, 4 vues, regroupement par vendeur, ordre, compte recent signale, comptes
desactives exclus, copie des noms, refus du serveur dit clairement, anglais, telephone, console.
python scripts/selenium_utilisation_admin_test.py [--capture x.png]
"""
import sys, os, json, time, threading, http.server, socketserver
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(REPO); PORT = 8845


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
socketserver.ThreadingTCPServer.daemon_threads = True
threading.Thread(target=socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Q).serve_forever, daemon=True).start()

MOI = {'username': 'adm@e.ca', 'email': 'adm@e.ca', 'name': 'Admin Test', 'role': 'administrateur', 'token': 'T', 'consentVersion': 99,
       'permissions': {'modifAccounts': True, 'addUsers': True}}
STUB = """(function(){var MOI=%s,v=window.fetch.bind(window);window.__refus=false;
function j(n){return n===null?null:new Date(Date.now()-n*86400000).toISOString();}
function c(n,e,vd,l,m,t,cree,off){return {name:n,email:e,role:'dealer',active:!off,createdAt:cree===undefined?null:j(cree),client:true,vendeur:vd,stats:{last:j(l),p30:{jours:0,soum:4,mach:7},j30:{jours:m,soum:m,mach:m},j90:{jours:t,soum:t,mach:t}}};}
function q(n,r,l){return {name:n,email:n[0]+'@e.ca',role:r,active:true,createdAt:null,client:false,vendeur:'',stats:{last:j(l)}};}
var U=[c('Ann Actif','a@x.ca','Vendeur Un',2,3,5),c('Bob Absent','b@x.ca','Vendeur Un',45,0,1),c('Cid Jamais','c@x.ca','Vendeur Un',null,0,0),c('Dan <i>Neuf','d@x.ca','Vendeur Deux',null,0,0,1),
c('Eve Sans','e@x.ca','',31,0,2),c('Fred Ferme','f@x.ca','Vendeur Un',null,0,0,undefined,true),q('Technicien Un','technicien',null),q('Vente Active','vente_externe',0)];
window.__copie=null;Object.defineProperty(navigator,'clipboard',{value:{write:function(x){return Promise.all(['text/html','text/plain'].map(function(k){return x[0].getType(k).then(function(b){return b.text();});})).then(function(r){window.__copie=r;});}}});
window.fetch=function(u,o){var b=o&&typeof o.body==='string'?o.body:'',r=null;u=String(u);
if(b.indexOf('"getusage"')>=0)r=window.__refus?{error:'permission denied'}:{users:U};else if(b.indexOf('"whoami"')>=0)r={ok:true,user:MOI};
else if(b.indexOf('"listusers"')>=0)r={users:[]};else if(u.indexOf('script.google.com')>=0)r={value:''};
return r?Promise.resolve(new Response(JSON.stringify(r),{headers:{'Content-Type':'application/json'}})):v(u,o);};})();""" % json.dumps(MOI)
o = Options()
for a in ('--headless=new', '--window-size=1300,1500', '--hide-scrollbars'):
    o.add_argument(a)
o.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
dv = webdriver.Chrome(options=o); js = dv.execute_script; fails = []
dv.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument', {'source': STUB})


def check(l, c, d=None):
    print(('  [OK] ' if c else '  [X ] ') + l + ('' if c else '  -> %r' % (d,)))
    if not c:
        fails.append(l)


def vue(v):
    js("document.querySelector('#ut-vues [data-vue=%s]').click()" % v); time.sleep(.1)


noms = lambda: js("return [...document.querySelectorAll('#ut-liste tbody strong')].map(e=>e.textContent)")
groupes = lambda: js("return [...document.querySelectorAll('.ut-groupe')].map(e=>e.querySelector('h3').textContent+'|'+e.querySelector('span').textContent)")
try:
    dv.get('http://127.0.0.1:%d/index.html' % PORT)
    js("localStorage.setItem('portal_user',arguments[0]);localStorage.setItem('portal_lang','fr')", json.dumps(MOI))
    dv.refresh(); time.sleep(2); js("showAdminSection()"); time.sleep(1)
    k = js("return [...document.querySelectorAll('#ut-resume b')].map(e=>e.textContent)")
    check('tuiles, compte desactive exclu', k == ['1 / 5', '2', '2', '3'], k)
    vis = lambda s: js("var e=document.querySelector(arguments[0]);return !!e && e.offsetParent!==null", s)
    clic = lambda: js("document.querySelector('[data-plier=ut-detail]').click()")
    lib = lambda: js("return document.querySelector('[data-plier=ut-detail]').textContent")
    check('a l arrivee : stats visibles, tout le reste ferme', vis('#ut-resume b') and not vis('#ut-vues') and not vis('#ut-liste') and lib() == '▸ Voir la liste des noms', lib())
    if '--ferme' in sys.argv:
        js("document.getElementById('admin-usage-card').scrollIntoView()"); time.sleep(1); dv.save_screenshot(sys.argv[sys.argv.index('--ferme') + 1])
    clic(); check('ouverture', vis('#ut-vues') and vis('#ut-liste tbody') and lib() == '▾ Fermer la liste', lib())
    clic(); check('refermeture', not vis('#ut-liste') and vis('#ut-resume b')); clic()
    b = js("return [...document.querySelectorAll('#ut-vues button')].map(e=>e.textContent)")
    check('4 vues et comptes', b == ["Clients qui ne s'en servent pas (4)", "Clients qui s'en servent (1)", "Équipe qui ne s'en sert pas (1)", "Équipe qui s'en sert (1)"], b)
    check('groupes par vendeur, le plus a relancer d abord', groupes() == ['Vendeur Un|2 sur 3', 'Sans vendeur associé|1 sur 1', 'Vendeur Deux|1 sur 1'], groupes())
    check('jamais venus d abord, nom non interprete', noms() == ['Cid Jamais', 'Bob Absent', 'Eve Sans', 'Dan <i>Neuf'], noms())
    n = js("return [...document.querySelectorAll('.ut-nouveau')].map(e=>e.closest('tr').innerText)")
    check('compte recent signale, et lui seul', len(n) == 1 and 'Neuf' in n[0] and 'compte créé le 20' in n[0], n)
    js("document.querySelector('.ut-groupe button').click()"); time.sleep(.2)
    h, x = js("return window.__copie")
    lu = js("var d=new DOMParser().parseFromString(arguments[0],'text/html');return [d.querySelector('p').textContent,[...d.querySelectorAll('tr')].map(t=>[...t.cells].map(c=>c.textContent).join('|')),[...d.querySelectorAll('th,td')].every(c=>c.style.border.indexOf('1px solid')===0)]", h)
    check('copie : vrai tableau avec cases', lu == ["Vendeur Un — Clients qui ne s'en servent pas", ['Nom|Courriel|Dernière activité', 'Cid Jamais|c@x.ca|Jamais venu', 'Bob Absent|b@x.ca|Il y a 45 jours'], True], lu)
    li = x.split('\r\n')
    check('copie en texte : colonnes alignees', li[2].index('Courriel') == li[4].index('c@x.ca') == li[5].index('b@x.ca') and li[2].index('Dernière') == li[4].index('Jamais venu') == li[5].index('Il y a'), li)
    js("document.querySelectorAll('.ut-groupe button')[2].click()"); time.sleep(.2); h2 = js("return window.__copie[0]")
    check('copie : balise dans un nom neutralisee, compte recent dit', '<i>' not in h2 and 'compte créé le' in h2, h2)
    if '--copie' in sys.argv:
        open(sys.argv[sys.argv.index('--copie') + 1], 'w', encoding='utf-8').write('<meta charset=utf-8>' + h + '<br>' + h2)
    if '--capture' in sys.argv:
        js("document.getElementById('admin-usage-card').scrollIntoView()"); time.sleep(4); dv.save_screenshot(sys.argv[sys.argv.index('--capture') + 1])
    check('decembre 2026 : date de depart du compteur affichee', 'depuis le 22 décembre' in js("return document.getElementById('ut-resume').innerText") or time.strftime('%Y-%m') > '2026-12')
    b = js("var V=Date,r=[];[['2027-01-19','j30'],['2027-01-20','j30'],['2027-03-20','j90'],['2027-03-21','j90']].forEach(function(x){window.Date=function(){return new V(x[0]+'T12:00:00');};window.Date.UTC=V.UTC;r.push(muDebut(x[1]));});window.Date=V;return r")
    check('libelle normal des que la periode est complete', b == ['_debut', '', '_debut', ''], b)
    b = js("var V=Date,r=[],U=[{stats:{p30:{soum:4}}},{stats:{p30:{soum:2}}}];['2027-02-18','2027-02-19'].forEach(function(x){window.Date=function(){return new V(x+'T12:00:00');};window.Date.UTC=V.UTC;r.push(muTendance(U,'j30','soum'));});window.Date=V;return r")
    check('tendance : seulement quand les 30 jours precedents sont complets', b == ['', '<em>30 jours précédents : 6</em>'], b)
    vue('coui'); check('clients actifs', noms() == ['Ann Actif'], noms())
    vue('enon'); check('equipe : par role, sans colonne de soumissions', groupes() == ['Technicien|1 sur 1'] and js("return document.querySelectorAll('#ut-liste th').length") == 2, groupes())
    vue('eoui'); check('equipe active', noms() == ['Vente Active'], noms())
    vue('cnon'); js("i18n.setLang('en')"); time.sleep(.5); t = js("return document.getElementById('admin-usage-card').innerText")
    check('anglais', all(x in t for x in ('Who uses the portal?', 'Customers not using it (4)', 'No salesperson assigned', '2 of 3', 'Copy names')) and not any(x in t for x in ('Jamais venu', 'Clients', 'sur 3', 'créé')), t)
    dv.set_window_size(500, 1200); time.sleep(.4); d = js("var r=document.getElementById('admin-usage-card').getBoundingClientRect();return Math.round(r.right-window.innerWidth)")
    check('telephone : la carte ne deborde pas', d <= 0, d)
    js("window.__refus=true; chargerUtilisation()"); time.sleep(.4)
    check('refus du serveur : dit clairement', 'could not be loaded' in js("return document.getElementById('ut-resume').innerText") and not vis('#ut-liste'))
    err = [e['message'][:200] for e in dv.get_log('browser') if e['level'] == 'SEVERE']
    check('aucune erreur de console', not err, err)
finally:
    dv.quit()
print('RESULTAT:', 'OK' if not fails else 'ECHEC (%d)' % len(fails)); sys.exit(1 if fails else 0)
