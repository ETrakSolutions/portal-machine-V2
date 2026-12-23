# -*- coding: utf-8 -*-
"""Support Z01A-0307 lie au drain 1500-0009 (option « Avec le drain »), Steve 2026-12-23.
Toutes les variantes Case 145/245 et Link-Belt 145/245, toutes les annees :
drain + support, support juste sous le drain, une seule fois ; il suit le drain.
    py -3.12 scripts/selenium_support_drain_test.py [--live]
"""
import sys, io, os, re, json, threading, http.server, socketserver, time
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LIVE = 'https://etraksolutions.github.io/portal-machine-V2'
BASE = LIVE if '--live' in sys.argv else 'http://127.0.0.1:8783'
if BASE != LIVE:
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    socketserver.ThreadingTCPServer.daemon_threads = True
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    h = socketserver.ThreadingTCPServer(('127.0.0.1', 8783), Q)
    threading.Thread(target=h.serve_forever, daemon=True).start()
print('CIBLE :', BASE)
o = Options()
for a in ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1400,1100']: o.add_argument(a)
o.set_capability('goog:loggingPrefs', {'browser': 'ALL'})
dv = webdriver.Chrome(options=o)
fails = []
def check(l, c, det=''):
    print(('  [OK] ' if c else '  [X ] ') + l + ('' if c else '  -> ' + str(det)[:400]))
    if not c: fails.append(l)
CH = ("var s=document.getElementById(arguments[0]);for(var i=0;i<s.options.length;i++){if(s.options[i].value===arguments[1]){"
      "s.selectedIndex=i;s.dispatchEvent(new Event('change',{bubbles:true}));return true;}}return false;")
def choisir(*vals):
    for sid, v in zip(('select-type', 'select-fabricant', 'select-annee', 'select-modele'), vals):
        WebDriverWait(dv, 25).until(lambda x: x.execute_script(CH, sid, v))
    time.sleep(1.5)
KIT = """var t='Excavatrice',f=arguments[0],a=arguments[1],m=arguments[2],e=machinesData[t][f][a][m];
var av=window.currentBomOverrides;window.currentBomOverrides=arguments[3]||e._bom;
var c=document.querySelector('#toggle-limiteur input[value="'+arguments[4]+'"]');if(c)c.checked=true;
var k=getKitSummary(t,f,m,e);if(c)c.checked=false;window.currentBomOverrides=av;
return k.map(function(i){return [i.code,i.status,!!i.optExplicit,i.name];});"""
def kit(f, a, m, ov=None, lim='Hauteur'): return dv.execute_script(KIT, f, a, m, ov, lim)
try:
    dv.get(BASE + '/index.html')
    dv.execute_script("localStorage.setItem('portal_user',JSON.stringify({role:'super_admin',email:'t@e',name:'T',permissions:{modifBom:true}}));localStorage.setItem('lang','fr');")
    dv.get(BASE + '/soumission.html')
    WebDriverWait(dv, 60).until(lambda x: x.execute_script("return typeof getKitSummary==='function' && !!(machinesData.Excavatrice||{}).Case;"))
    time.sleep(3)
    fiches = dv.execute_script("""var o=[],E=machinesData.Excavatrice;['Case','Link-Belt'].forEach(function(f){for(var a in E[f])for(var m in E[f][a])
      if(/(^|[^0-9])(145|245)([^0-9]|$)/.test(m))o.push([f,a,m]);});return o;""")
    mal = []
    for f, a, m in fiches:
        k = kit(f, a, m); c = [i[0] for i in k]
        ok = c.count('1500-0009') == 1 and c.count('Z01A-0307') == 1 and c.index('Z01A-0307') == c.index('1500-0009') + 1
        ok = ok and all(i[1] == 'Obligatoire' for i in k if i[0] in ('1500-0009', 'Z01A-0307'))
        if not ok: mal.append((f, a, m, c))
    check('%d fiches (attendu 109), %d modeles (attendu 15) : drain + support obligatoires' % (len(fiches), len({(f, m) for f, a, m in fiches})),
          len(fiches) == 109 and len({(f, m) for f, a, m in fiches}) == 15 and not mal, mal)
    n = dv.execute_script("""var n=0,D=machinesData;for(var t in D)for(var f in D[t]){if(f==='_bom_labels')continue;for(var a in D[t][f])for(var m in D[t][f][a]){
      if(JSON.stringify((D[t][f][a][m]||{})._bom||{}).indexOf('Z01A-0307')>=0)n++;}}return n;""")
    check('support nulle part ailleurs', n == 109, n)
    S = [{'code': 'Z01A-0307', 'desc': 'X', 'pn': 'Z01A-0307', 'status': 'r', 'opt': 'drain'}]
    cod = lambda ov, lim: [i[0] for i in kit('Case', '2024', 'CX145D', ov, lim)]
    check('sans drain : pas de support', 'Z01A-0307' not in cod({'0009': 'na', '_custom': S}, 'Hauteur'))
    R = {'_opt': {'0009': 'lim_rotation'}, '_custom': S}
    check('drain Rotation seulement + Hauteur : ni drain ni support', not {'1500-0009', 'Z01A-0307'} & set(cod(R, 'Hauteur')))
    check('drain Rotation seulement + Rotation : les deux', {'1500-0009', 'Z01A-0307'} <= set(cod(R, 'Rotation')))
    print('--- vraie page Soumission')
    RES = "return document.body.innerText;"
    for f, a, m in (('Link-Belt', '2026', '245 X4S'), ('Case', '2026', 'CX145C SR'), ('Link-Belt', '2024', '145 X3 SR')):
        choisir('Excavatrice', f, a, m)
        t0 = dv.execute_script("return document.body.innerText")
        dv.execute_script("var c=document.querySelector('#lim-hauteur');c.checked=false;c.click();c.dispatchEvent(new Event('change',{bubbles:true}));")
        time.sleep(1.2)
        r = dv.execute_script("return document.body.innerText")
        i, j = r.find('1500-0009'), r.find('Z01A-0307')
        check('%s %s : absent avant le limiteur' % (f, m), 'Z01A-0307' not in t0)
        check('%s %s : drain puis support affiches avec le limiteur' % (f, m), 0 <= i < j, (i, j))
        if m == '245 X4S': print('     ', repr(r[max(0, i - 40):j + 70])); dv.save_screenshot(os.environ.get('CAPT', os.devnull))
        dv.execute_script("var c=document.querySelector('#lim-hauteur');if(c.checked)c.click();")
        # camera seule : rien du limiteur
    print('--- fiche machine (FR puis EN)')
    dv.get(BASE + '/machine.html'); time.sleep(3)
    choisir('Excavatrice', 'Link-Belt', '2026', '245 X4S')
    t = dv.execute_script("return document.body.innerText")
    check('fiche : drain et support visibles, « avec le drain »', all(x in t for x in ('1500-0009', 'Z01A-0307', 'avec le drain 1500-0009')), t[-900:])
    dv.execute_script("i18n.setLang('en')"); time.sleep(1)
    check('fiche EN : with drain 1500-0009', 'Hydraulic Valve Bracket - Stainless — with drain 1500-0009' in dv.execute_script("return document.body.innerText"))
    dv.execute_script("i18n.setLang('fr')")
    print('--- editeur')
    dv.get(BASE + '/edit-machine.html?type=Excavatrice&fab=Link-Belt&year=2026&model=245%20X4S')
    WebDriverWait(dv, 40).until(lambda x: x.execute_script("return !!document.querySelector('.bom-table select[data-optcode=\"0009\"]')")); time.sleep(1)
    check('ligne ajoutee avec badge « Avec le drain »', 'Avec le drain (1500-0009)' in dv.execute_script("return document.querySelector('.bom-table').innerText"))
    check('le drain ne peut pas dependre de lui-meme', not dv.execute_script("return [].some.call(document.querySelector('select[data-optcode=\"0009\"]').options,function(o){return o.value==='drain';})"))
    dv.execute_script("document.querySelector('button.row-edit[data-kind=\"custom\"]').click();"); time.sleep(.6)
    check('edition de la ligne : option « drain » choisie', dv.execute_script("return [].some.call(document.querySelectorAll('.bom-table select'),function(s){return s.value==='drain';})"))
    sev = [l['message'][:200] for l in dv.get_log('browser') if l['level'] == 'SEVERE' and 'favicon' not in l['message'] and 'script.google' not in l['message']]
    check('aucune erreur JS', not sev, sev)
    print('\nRESULTAT:', 'OK' if not fails else 'ECHEC (%d) : %s' % (len(fails), fails))
finally:
    dv.quit()
