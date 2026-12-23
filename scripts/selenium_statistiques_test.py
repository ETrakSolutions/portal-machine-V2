# -*- coding: utf-8 -*-
"""« Mes utilisateurs » avec statistiques d'utilisation (2026-12-22), serveur simule.

Verifie : tuiles, vues (boutons), periode, filtre texte, clients des autres vendeurs sans
chiffres, clic = edition de SES clients seulement, compte desactive signale, anglais, largeur
telephone, console propre.   python scripts/selenium_statistiques_test.py [--capture x.png]
"""
import sys, os, json, time, threading, http.server, socketserver
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(REPO); PORT = 8841


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
socketserver.ThreadingTCPServer.daemon_threads = True
threading.Thread(target=socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Q).serve_forever, daemon=True).start()

MOI = {'username': 'v1@e.ca', 'email': 'v1@e.ca', 'name': 'Vendeur Un', 'role': 'vente_externe', 'token': 'T', 'consentVersion': 99,
       'permissions': {'addUsers': True, 'soumissionAccess': True, 'machineAccess': True}}
STUB = """(function(){var MOI=%s,v=window.fetch.bind(window);
function j(n){return n===null?null:new Date(Date.now()-n*86400000).toISOString();}
function s(n,a,b){return {last:j(n),p30:{jours:0,soum:4,mach:7},j30:{jours:a[0],soum:a[1],mach:a[2]},j90:{jours:b[0],soum:b[1],mach:b[2]}};}
var D=[['Alain Bergeron','a@x.ca','dealer',1,1,s(0,[9,6,11],[24,15,27])],['Béatrice Côté','b@x.ca','dealer',1,1,s(1,[5,2,2],[11,6,8])],
['Carl Dubois','c@x.ca','dealer',1,1,s(47,[0,0,0],[4,1,1])],['Diane <i>Fortin','d@x.ca','distributeur',1,1,s(30,[1,0,0],[3,2,2])],
['Éric Gagné','e@x.ca','dealer',1,0,s(null,[0,0,0],[0,0,0])],['Louis Roy','l@x.ca','dealer',0,1,null]];
var U=D.map(function(d){var u={name:d[0],email:d[1],username:d[1],role:d[2],mine:!!d[3],active:!!d[4],vendeurEmail:d[3]?'v1@e.ca':'v2@e.ca'};if(d[5])u.stats=d[5];return u;});
window.fetch=function(u,o){var b=o&&typeof o.body==='string'?o.body:'',r=null;u=String(u);
if(b.indexOf('"listmyusers"')>=0)r={users:U};else if(b.indexOf('"whoami"')>=0)r={ok:true,user:MOI};
else if(u.indexOf('key=vendeurs_list')>=0)r={value:JSON.stringify([{name:'Vendeur Un',email:'v1@e.ca'},{name:'Vendeur Deux',email:'v2@e.ca'}])};
else if(u.indexOf('script.google.com')>=0)r={value:''};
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
    js("document.querySelector('[data-vue=%s]').click()" % v); time.sleep(.1)


noms = lambda: js("return [...document.querySelectorAll('#mu-tbody tr strong')].map(e=>e.textContent)")
kpi = lambda: js("return [...document.querySelectorAll('#mu-resume b')].map(e=>e.textContent)")
try:
    dv.get('http://127.0.0.1:%d/index.html' % PORT)
    js("localStorage.setItem('portal_user',arguments[0]);localStorage.setItem('portal_lang','fr')", json.dumps(MOI))
    dv.refresh(); time.sleep(2)
    js("document.getElementById('hub-tile-mesusagers').click()"); time.sleep(1.5)
    vis = lambda s: js("var e=document.querySelector(arguments[0]);return !!e && e.offsetParent!==null", s)
    clic = lambda: js("document.querySelector('[data-plier=mu-detail]').click()")
    lib = lambda: js("return document.querySelector('[data-plier=mu-detail]').textContent")
    check('a l arrivee : stats et periode visibles, reste ferme', vis('#mu-resume b') and vis('#mu-periode') and not vis('#mu-vues') and not vis('#mu-filter') and not vis('#mu-tbody') and lib() == '▸ Voir la liste des noms', lib())
    if '--ferme' in sys.argv:
        js("document.getElementById('mu-resume').scrollIntoView({block:'center'})"); time.sleep(.5); dv.save_screenshot(sys.argv[sys.argv.index('--ferme') + 1])
    clic(); check('ouverture', vis('#mu-vues') and vis('#mu-filter') and vis('#mu-tbody') and lib() == '▾ Fermer la liste', lib())
    js("muCharger()"); time.sleep(.6); check('reste ouverte apres une mise a jour', vis('#mu-tbody'))
    check('tuiles du mois', kpi() == ['3 / 5', '1', '8', '13'], kpi())
    check('boutons et comptes', js("return [...document.querySelectorAll('#mu-vues button')].map(e=>e.textContent)") == ['Tous mes clients (5)', 'Actifs (30 jours) (3)', 'Inactifs depuis 30 jours (1)', 'Jamais venus (1)', 'Clients des autres vendeurs (1)'])
    check('vue par defaut : ses clients seulement', len(noms()) == 5 and 'Louis Roy' not in noms(), noms())
    lig = js("return [...document.querySelectorAll('#mu-tbody tr')].map(t=>[...t.cells].slice(2).map(c=>c.textContent).join('|'))")
    check('chiffres et dates en clair', lig[0] == "Aujourd'hui|9|6|11" and lig[1].startswith('Hier|5|2|2') and lig[2] == 'Il y a 47 jours|0|0|0' and lig[4].startswith('Jamais venu'), lig)
    check('nom avec balise affiche tel quel (pas de HTML injecte)', 'Diane <i>Fortin' in noms())
    check('compte desactive signale', 'Désactivé' in js("return document.querySelectorAll('#mu-tbody tr')[4].innerText"))
    if '--capture' in sys.argv:
        dv.save_screenshot(sys.argv[sys.argv.index('--capture') + 1])
    vue('inactifs'); check('inactifs', noms() == ['Carl Dubois'], noms())
    vue('jamais'); check('jamais venus', noms() == ['Éric Gagné'], noms())
    vue('actifs'); check('actifs, 30 jours pile compris', noms() == ['Alain Bergeron', 'Béatrice Côté', 'Diane <i>Fortin'], noms())
    vue('autres'); t = js("return document.querySelector('#mu-tbody tr').innerText")
    check('autre vendeur : aucun chiffre, vendeur nomme', 'Réservé à son vendeur' in t and 'Vendeur Deux' in t and t.count('—') == 3, t)
    js("document.querySelector('#mu-tbody tr').click()"); check('client d un autre : pas d edition', not js("return document.getElementById('mu-edit-modal')"))
    vue('tous'); js("var p=document.getElementById('mu-periode');p.value='j90';p.dispatchEvent(new Event('change'))")
    check('90 derniers jours', kpi() == ['3 / 5', '1', '24', '38'], kpi())
    js("var f=document.getElementById('mu-filter');f.value='cote';f.dispatchEvent(new Event('input'))")
    check('filtre sans accent + compteur', noms() == ['Béatrice Côté'] and js("return document.getElementById('mu-count').textContent") == '1 sur 5')
    js("document.querySelector('#mu-tbody tr').click()"); check('son client : edition ouverte', js("return document.getElementById('mu-edit-name').value") == 'Béatrice Côté')
    js("document.getElementById('mu-edit-close').click();var f=document.getElementById('mu-filter');f.value='';f.dispatchEvent(new Event('input'))")
    js("[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim()==='EN').click()"); time.sleep(.6)
    t = js("return document.getElementById('mes-usagers-content').innerText")
    check('anglais : boutons, tableau, note, periode', all(x in t for x in ('All my customers (5)', 'Yesterday', 'Never visited', 'quotes generated', 'Last 90 days', 'counted since December 22')) and not any(x in t for x in ('Jamais', 'Tous mes', 'générées')), t[-900:])
    dv.set_window_size(500, 1200); time.sleep(.4)
    js("showMesUsagersSection()"); time.sleep(.8); check('retour dans la section : fermee, bouton en anglais', not vis('#mu-tbody') and lib() == '▸ Show the list of names', lib())
    js("muMontrerErreur('permission denied')"); check('refus visible meme ferme', vis('#mu-resume p'))
    check('telephone : la page ne deborde pas', js("return document.documentElement.scrollWidth - window.innerWidth") <= 1, js("return document.documentElement.scrollWidth - window.innerWidth"))
    err = [e['message'][:200] for e in dv.get_log('browser') if e['level'] == 'SEVERE']
    check('aucune erreur de console', not err, err)
finally:
    dv.quit()
print('RESULTAT:', 'OK' if not fails else 'ECHEC (%d)' % len(fails)); sys.exit(1 if fails else 0)
